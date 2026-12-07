// The imperial box stays in the frame of the wide shot (title, wave intros, player near the north wall).
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import { ARENA } from '../../shared/sim/data';
import { ArenaCamera, northBlend } from '../../src/engine/camera';
import { IMPERIAL_BOX } from '../../src/view/tribune';
import { THUMB } from '../../src/view/thumb';
import { entranceScale } from '../../src/view/foe';

/** Every vertex position of a GLB without node transforms (the decor scripts bake them in). */
function positions(file: string): THREE.Vector3[] {
  const buf = readFileSync(file);
  const jsonLength = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLength));
  const bin = 20 + jsonLength + 8;
  const out: THREE.Vector3[] = [];
  for (const mesh of gltf.meshes) {
    for (const prim of mesh.primitives) {
      const acc = gltf.accessors[prim.attributes.POSITION];
      const view = gltf.bufferViews[acc.bufferView];
      const start = bin + (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
      for (let i = 0; i < acc.count; i++) {
        const at = start + i * (view.byteStride ?? 12);
        out.push(new THREE.Vector3(buf.readFloatLE(at), buf.readFloatLE(at + 4), buf.readFloatLE(at + 8)));
      }
    }
  }
  return out;
}

describe('imperial box', () => {
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 1, 600);
  const arena = new ArenaCamera(camera, config.camera, ARENA.playable);
  arena.setWide(true);
  camera.updateMatrixWorld();

  it('fits a 16:9 frame, under its top 8 %', () => {
    const points = positions('assets/models/tribune.glb');
    expect(points.length).toBeGreaterThan(100);
    let top = -1, side = 0, bottom = 1;
    for (const p of points) {
      p.z += IMPERIAL_BOX.originZ;
      expect(p.y).toBeLessThanOrEqual(IMPERIAL_BOX.top);
      p.project(camera);
      top = Math.max(top, p.y);
      bottom = Math.min(bottom, p.y);
      side = Math.max(side, Math.abs(p.x));
    }
    expect(top).toBeLessThanOrEqual(1 - 2 * 0.08);
    expect(bottom).toBeGreaterThan(-1);
    expect(side).toBeLessThan(1);
  });

  it('projects its exported centre in the upper half of that frame', () => {
    const c = new THREE.Vector3(IMPERIAL_BOX.x, IMPERIAL_BOX.y, IMPERIAL_BOX.z).project(camera);
    expect(c.y).toBeGreaterThan(0);
    expect(c.y).toBeLessThan(0.84);
  });
});

describe('framing', () => {
  const view = (wide: boolean, x: number, z: number) => {
    const cam = new THREE.PerspectiveCamera(40, 16 / 9, 1, 600);
    const arena = new ArenaCamera(cam, config.camera, ARENA.playable);
    arena.snap(x, z);
    arena.setWide(wide);
    cam.updateMatrixWorld();
    return (px: number, py: number, pz: number) => new THREE.Vector3(px, py, pz).project(cam);
  };

  it('the wide shot shows the whole imperial box and the player', () => {
    for (const z of [config.camera.overview.maxPlayerZ, 0, -9]) {
      const see = view(true, 0, z);
      for (const side of [-1, 1]) {
        const corner = see((side * IMPERIAL_BOX.width) / 2, IMPERIAL_BOX.top, IMPERIAL_BOX.z);
        expect(corner.y).toBeLessThan(0.84);
        expect(Math.abs(corner.x)).toBeLessThan(1);
      }
      for (const y of [0, 2]) expect(Math.abs(see(0, y, z).y)).toBeLessThan(0.95);
    }
  });

  it('in combat, a player 3 m or more north sees the whole box with a margin and stays on screen', () => {
    expect(northBlend(0, config.camera.overview.northRamp)).toBe(0);
    for (const [x, z] of [[0, -3], [0, -9], [9, -6], [-13, -3]]) {
      expect(northBlend(z, config.camera.overview.northRamp)).toBe(1);
      const see = view(true, x, z);
      expect(see(0, IMPERIAL_BOX.top, IMPERIAL_BOX.z).y).toBeLessThan(0.84);
      expect(Math.abs(see(x, 1, z).x)).toBeLessThan(0.95);
      expect(Math.abs(see(x, 1, z).y)).toBeLessThan(0.75);
    }
  });

  it('in combat the player stays clear of the HUD anywhere on the sand', () => {
    for (const [x, z] of [[0, 0], [0, 9], [0, -9], [13, 0], [-13, 0]]) {
      const see = view(false, x, z);
      for (const y of [0, 2.2]) {
        const at = see(x, y, z);
        expect(Math.abs(at.x)).toBeLessThan(0.6);
        expect(Math.abs(at.y)).toBeLessThan(0.75);
      }
    }
  });
});

describe('verdict medallion', () => {
  it('is fully in the frame of the end screens, above the box', () => {
    const cam = new THREE.PerspectiveCamera(40, 16 / 9, 1, 600);
    const arena = new ArenaCamera(cam, config.camera, ARENA.playable);
    arena.setWide(true);
    cam.updateMatrixWorld();
    const centre = new THREE.Vector3(THUMB.x, THUMB.y, THUMB.z).project(cam);
    const top = new THREE.Vector3(THUMB.x, THUMB.y + THUMB.size / 2, THUMB.z).project(cam);
    expect(top.y).toBeLessThan(0.97);
    expect(centre.y).toBeGreaterThan(0.6);
    // Entirely above the emperor's head (the highest point of the middle of the box).
    const head = positions('assets/models/tribune.glb').filter((p) => Math.abs(p.x) < 0.5)
      .map((p) => p.setZ(p.z + IMPERIAL_BOX.originZ).project(cam).y);
    const bottom = new THREE.Vector3(THUMB.x, THUMB.y - THUMB.size / 2, THUMB.z).project(cam);
    expect(bottom.y).toBeGreaterThan(Math.max(...head));
  });
});

describe('champion entrance', () => {
  const north = ARENA.gates.findIndex((g) => g.id === 'north');
  it('fits under the imperial box, then is full size', () => {
    const boss = { kind: 'boss', action: 'enter', gate: north } as const;
    expect(3.66 * entranceScale(boss, -11)).toBeLessThan(2.9); // running height under the slab
    expect(entranceScale(boss, ARENA.gates[north].entry.z)).toBe(1);
    expect(entranceScale({ ...boss, action: 'walk' }, -11)).toBe(1);
  });
});
