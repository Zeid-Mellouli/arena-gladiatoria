// Renderer, sky, lights and post-processing, configured from the active style and quality.
// Colour management: sRGB output + ACES Filmic tone mapping. Textures that hold colour must be
// SRGBColorSpace (GLTFLoader does this for glTF files).
// The game's lighting (data/config.json -> ambiance, copied from art/palette.json) is an optional
// layer over the style preset (TECH §7 n° 2): without it, every style renders as in the template.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { StylePreset } from './styles';

export type Quality = 'low' | 'medium' | 'high';
const QUALITY: Record<Quality, { maxPixelRatio: number; shadowSize: number; post: boolean; samples: number }> = {
  low: { maxPixelRatio: 1, shadowSize: 1024, post: false, samples: 0 },
  medium: { maxPixelRatio: 1.5, shadowSize: 2048, post: true, samples: 2 },
  high: { maxPixelRatio: 2, shadowSize: 2048, post: true, samples: 4 },
};

export type LightRig = 'default' | 'front' | 'side' | 'rim';

/**
 * The game's lighting, read from data/config.json -> ambiance (art director's values). Every block
 * is optional; a missing block keeps the preset. Exposure and environment stay the preset's.
 * Pass it only for the game's own style: `?style=<other>` shows the raw preset.
 */
export interface Ambiance {
  /** elevationDeg: height above the horizon. azimuthDeg: where the sun is, seen from the shadow
   *  centre, from north (-Z, top of the screen), positive towards east (+X, right of the screen). */
  sun?: { color: string; intensity: number; elevationDeg: number; azimuthDeg: number };
  hemi?: { sky: string; ground: string; intensity: number };
  sky?: { top: string; bottom: string };
  /** Fog depth range in m; its colour is the sky's bottom colour. */
  fog?: { near: number; far: number };
  /** Fixed shadow box over the arena (ADR 005): centre [x, z] and half side in m. */
  shadow?: { center: readonly number[]; halfSize: number; softness?: number };
}

/** Preset and ambiance merged once at start-up. */
export interface ResolvedAmbiance {
  sky: { top: string; bottom: string };
  fog: { color: string; near: number; far: number };
  hemi: { sky: string; ground: string; intensity: number };
  sun: { color: string; intensity: number };
  /** null: the template's sun offset (18, 30, 12) from the followed point. */
  sunAngles: { elevationDeg: number; azimuthDeg: number } | null;
  /** null: the template's ±25 m box that follows the followed point. */
  shadow: { x: number; z: number; halfSize: number } | null;
}

/** Draw calls and triangles: main pass alone, and the whole frame (shadow + main + post). */
export interface PassCounts {
  main: { calls: number; triangles: number };
  total: { calls: number; triangles: number };
}

/** Distance from the shadow centre to the sun in the default rig when the ambiance sets it (ADR 005). */
export const SUN_DISTANCE = 60;
const TEMPLATE_SHADOW_HALF = 25;
const DEG = Math.PI / 180;

/**
 * Sun position relative to the point it lights, without allocation:
 * out = distance × (sin a · cos e, sin e, −cos a · cos e), e and a in radians (TECH §7 n° 2).
 */
export function sunOffset(elevationDeg: number, azimuthDeg: number, distance: number, out: THREE.Vector3): THREE.Vector3 {
  const e = elevationDeg * DEG, a = azimuthDeg * DEG;
  const c = Math.cos(e) * distance;
  return out.set(Math.sin(a) * c, Math.sin(e) * distance, -Math.cos(a) * c);
}

/** Merges the optional ambiance over the style preset (called once by Graphics, testable without WebGL). */
export function resolveAmbiance(style: StylePreset, a?: Ambiance): ResolvedAmbiance {
  const sky = a?.sky ?? style.sky;
  const fog = a?.fog ?? style.fog;
  const hemi = a?.hemi ?? style.hemi;
  const sun = a?.sun ?? style.sun;
  return {
    sky: { top: sky.top, bottom: sky.bottom },
    fog: { color: sky.bottom, near: fog.near, far: fog.far },
    hemi: { sky: hemi.sky, ground: hemi.ground, intensity: hemi.intensity },
    sun: { color: sun.color, intensity: sun.intensity },
    sunAngles: a?.sun ? { elevationDeg: a.sun.elevationDeg, azimuthDeg: a.sun.azimuthDeg } : null,
    shadow: a?.shadow ? { x: a.shadow.center[0] ?? 0, z: a.shadow.center[1] ?? 0, halfSize: a.shadow.halfSize } : null,
  };
}

export class Graphics {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly look: ResolvedAmbiance;
  /** Filled by measurePasses(); the same object every time (copy it to keep it). */
  readonly passes: PassCounts = { main: { calls: 0, triangles: 0 }, total: { calls: 0, triangles: 0 } };
  private composer: EffectComposer | null = null;
  private q: (typeof QUALITY)[Quality];
  /** True once setLow() has run: weak machine or ?quality=low. */
  low = false;
  private rig: LightRig = 'default';
  private readonly focus = new THREE.Vector3();
  /** Centre of the shadow box: fixed on the arena (ambiance.shadow) or the followed point. */
  private readonly center = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();

  constructor(
    readonly canvas: HTMLCanvasElement, readonly style: StylePreset, quality: Quality, testMode: boolean, ambiance?: Ambiance,
  ) {
    this.q = QUALITY[quality];
    this.look = resolveAmbiance(style, ambiance);
    const look = this.look;
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: style.antialias && !this.q.post, preserveDrawingBuffer: testMode, powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = style.exposure;
    this.renderer.shadowMap.enabled = true;
    // Soft since r182; PCFSoftShadowMap only falls back to it with a console warning.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // The composer renders each pass with renderer.render(), which would zero the counters every
    // pass: render() resets them once per frame instead, so info.render holds the whole frame.
    this.renderer.info.autoReset = false;

    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 600);

    // Sky: a big inverted sphere with a vertical gradient; the fog uses the horizon colour.
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(look.sky.top) }, bottom: { value: new THREE.Color(look.sky.bottom) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(vP.y*1.4+0.15,0.0,1.0); gl_FragColor = vec4(mix(bottom, top, h),1.0); }',
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMat);
    sky.name = 'sky';
    sky.renderOrder = -1;
    this.scene.add(sky);
    this.scene.fog = new THREE.Fog(look.fog.color, look.fog.near, look.fog.far);

    if (style.envIntensity > 0) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environmentIntensity = style.envIntensity;
      pmrem.dispose();
    }

    this.hemi = new THREE.HemisphereLight(look.hemi.sky, look.hemi.ground, look.hemi.intensity);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(look.sun.color, look.sun.intensity);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(this.q.shadowSize, this.q.shadowSize);
    const half = look.shadow ? look.shadow.halfSize : TEMPLATE_SHADOW_HALF;
    const s = this.sun.shadow.camera;
    s.left = -half; s.right = half; s.top = half; s.bottom = -half; s.near = 1; s.far = 120;
    s.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = ambiance?.shadow?.softness ?? 1;
    this.scene.add(this.sun, this.sun.target);
    this.placeSun();

    if (this.q.post && style.bloom) {
      const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      const target = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
        type: THREE.HalfFloatType, samples: this.q.samples,
      });
      this.composer = new EffectComposer(this.renderer, target);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), style.bloom.strength, style.bloom.radius, style.bloom.threshold));
      this.composer.addPass(new OutputPass());
    }
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const w = Math.max(1, this.canvas.clientWidth || innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || innerHeight);
    const ratio = Math.min(devicePixelRatio || 1, this.q.maxPixelRatio) * this.style.pixelScale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(ratio);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Cheapest rendering, one way: no shadow map, no post-processing, 80 % resolution (phones, whose
   *  pixels are dense, pass their own cap). */
  setLow(maxPixelRatio = 0.8): void {
    if (this.low) return;
    this.low = true;
    this.q = { ...QUALITY.low, maxPixelRatio };
    this.sun.castShadow = false;
    this.composer?.dispose();
    this.composer = null;
    this.resize();
  }

  /**
   * The point the player looks at. Without ambiance.shadow the sun's shadow box is centred on it
   * (template); with it the box stays on the arena and only the art-QA rigs use the camera.
   */
  follow(target: THREE.Vector3): void {
    this.focus.copy(target);
    this.placeSun();
  }

  /** Lighting rigs for art QA: front key, side key, rim only (see the qa-gates skill). */
  setLightRig(rig: LightRig): void {
    this.rig = rig;
    this.hemi.intensity = rig === 'rim' ? this.look.hemi.intensity * 0.25 : this.look.hemi.intensity;
    this.placeSun();
  }

  private placeSun(): void {
    const box = this.look.shadow;
    const c = box ? this.center.set(box.x, 0, box.z) : this.center.copy(this.focus);
    const angles = this.look.sunAngles;
    if (this.rig === 'default' && angles) {
      sunOffset(angles.elevationDeg, angles.azimuthDeg, SUN_DISTANCE, this.tmp);
      this.sun.position.copy(c).add(this.tmp);
    } else {
      const camDir = this.tmp.copy(this.camera.position).sub(c).setY(0).normalize();
      if (this.rig === 'front') camDir.multiplyScalar(30);
      else if (this.rig === 'side') camDir.set(-camDir.z, 0, camDir.x).multiplyScalar(30);
      else if (this.rig === 'rim') camDir.multiplyScalar(-30);
      else camDir.set(18, 0, 12);
      this.sun.position.set(c.x + camDir.x, c.y + 30, c.z + camDir.z);
    }
    this.sun.target.position.copy(c);
  }

  /** Draws one frame; renderer.info then holds its totals (all passes, TECH §7 n° 6). */
  render(): void {
    this.renderer.info.reset();
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /**
   * Debug only (debug.passes()): draws the main pass alone (no shadow map update, no composer),
   * then a full frame, and returns both counts. No allocation; the canvas ends on the full frame.
   */
  measurePasses(): PassCounts {
    const r = this.renderer, info = r.info.render;
    const autoUpdate = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.info.reset();
    r.render(this.scene, this.camera);
    this.passes.main.calls = info.calls;
    this.passes.main.triangles = info.triangles;
    r.shadowMap.autoUpdate = autoUpdate;
    this.render();
    this.passes.total.calls = info.calls;
    this.passes.total.triangles = info.triangles;
    return this.passes;
  }
}
