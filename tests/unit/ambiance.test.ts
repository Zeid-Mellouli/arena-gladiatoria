// TECH §7 n° 2 (M0-13b): the game's lighting comes from data/config.json -> ambiance, a copy of
// art/palette.json -> ambiance (art director). Sun convention of the art bible §3.4: azimuth from
// north (-Z, top of the screen), positive towards east (+X), pointing to where the sun is.
// Expected values are read from the two JSON files, never written here.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import config from '../../data/config.json';
import palette from '../../art/palette.json';
import { STYLES, type StyleId } from '../../src/engine/styles';
import { SUN_DISTANCE, resolveAmbiance, sunOffset, type Ambiance } from '../../src/engine/renderer';

const amb: Ambiance = config.ambiance;
const check = palette.lighting.sunCheck;
const { elevationDeg, azimuthDeg } = config.ambiance.sun;

function expectNear(v: THREE.Vector3, ref: number[], tol: number): void {
  expect(Math.abs(v.x - ref[0]), `x ${v.x.toFixed(3)} vs ${ref[0]}`).toBeLessThanOrEqual(tol);
  expect(Math.abs(v.y - ref[1]), `y ${v.y.toFixed(3)} vs ${ref[1]}`).toBeLessThanOrEqual(tol);
  expect(Math.abs(v.z - ref[2]), `z ${v.z.toFixed(3)} vs ${ref[2]}`).toBeLessThanOrEqual(tol);
}

describe('config.json -> ambiance', () => {
  it('is palette.json -> ambiance copied as is (shadow block aside)', () => {
    const { shadow: _shadow, ...rest } = config.ambiance;
    expect(rest).toEqual(palette.ambiance);
  });

  it('has the fixed shadow box of ADR 005 (arena centre, 22 m half side)', () => {
    expect(config.ambiance.shadow).toEqual({ center: [0, 0], halfSize: 22 });
  });

  it('starts the fog beyond the deepest ground the camera can see (art bible §3.4)', () => {
    // Top edge of the image: pitch − fov/2 under the horizon; fog works on depth along the view axis.
    const cam = config.camera;
    const topRay = (cam.pitchDeg - cam.fovDeg / 2) * (Math.PI / 180);
    const depth = (d: number): number => ((d * Math.sin(cam.pitchDeg * (Math.PI / 180))) / Math.sin(topRay)) * Math.cos((cam.fovDeg / 2) * (Math.PI / 180));
    expect(depth(cam.distance)).toBeCloseTo(21.5, 1);
    expect(config.ambiance.fog.near).toBeGreaterThan(depth(cam.distanceMax));
    expect(config.ambiance.fog.far).toBeGreaterThan(config.ambiance.fog.near);
  });
});

describe('sunOffset()', () => {
  it('gives the art director\'s check offset at the check distance, within 0.1 m', () => {
    expectNear(sunOffset(elevationDeg, azimuthDeg, check.distanceM, new THREE.Vector3()), check.offset, 0.1);
  });

  it('gives the ADR 005 position at the default-rig distance (60 m), within 0.1 m', () => {
    expect(SUN_DISTANCE).toBe(60);
    expectNear(sunOffset(elevationDeg, azimuthDeg, SUN_DISTANCE, new THREE.Vector3()), check.offsetAt60m, 0.1);
  });

  it('points to the palette\'s unit direction within 1 degree', () => {
    const dir = sunOffset(elevationDeg, azimuthDeg, 1, new THREE.Vector3());
    const ref = new THREE.Vector3(check.unitToSun[0], check.unitToSun[1], check.unitToSun[2]).normalize();
    expect(THREE.MathUtils.radToDeg(dir.angleTo(ref))).toBeLessThan(1);
  });

  it('puts the sun up and to the top-left of the screen, so shadows fall to the bottom-right', () => {
    const o = sunOffset(elevationDeg, azimuthDeg, 1, new THREE.Vector3());
    expect(o.y).toBeGreaterThan(0);
    expect(o.x).toBeLessThan(0);
    expect(o.z).toBeLessThan(0);
    // A shadow goes away from the sun: towards +X (right) and +Z (bottom of the screen).
    expect(-o.x).toBeGreaterThan(0);
    expect(-o.z).toBeGreaterThan(0);
    // Ground azimuth of the shadow, same convention (from -Z towards +X).
    const shadowAz = THREE.MathUtils.radToDeg(Math.atan2(-o.x, o.z));
    expect(Math.abs(shadowAz - check.shadowAzimuthDeg)).toBeLessThan(1);
  });

  it('follows the convention: 0 = north (-Z), 90 = east (+X), 180 = south (+Z), -90 = west (-X), 90° up = zenith', () => {
    const v = new THREE.Vector3();
    expectNear(sunOffset(0, 0, 1, v), [0, 0, -1], 1e-9);
    expectNear(sunOffset(0, 90, 1, v), [1, 0, 0], 1e-9);
    expectNear(sunOffset(0, 180, 1, v), [0, 0, 1], 1e-9);
    expectNear(sunOffset(0, -90, 1, v), [-1, 0, 0], 1e-9);
    expectNear(sunOffset(90, 37, 1, v), [0, 1, 0], 1e-9);
  });

  it('writes into the given vector, at the given distance (no allocation)', () => {
    const out = new THREE.Vector3();
    expect(sunOffset(elevationDeg, azimuthDeg, 34.4, out)).toBe(out);
    expect(out.length()).toBeCloseTo(34.4, 9);
  });
});

describe('resolveAmbiance()', () => {
  it('keeps every preset untouched without an ambiance (the 9 styles do not change)', () => {
    for (const id of Object.keys(STYLES) as StyleId[]) {
      const st = STYLES[id];
      expect(resolveAmbiance(st)).toEqual({
        sky: st.sky,
        fog: { color: st.sky.bottom, near: st.fog.near, far: st.fog.far },
        hemi: st.hemi,
        sun: st.sun,
        sunAngles: null,
        shadow: null,
      });
    }
  });

  it('applies config.json -> ambiance over the game style', () => {
    const r = resolveAmbiance(STYLES[config.style as StyleId], amb);
    const a = config.ambiance;
    expect(r.sky).toEqual(a.sky);
    expect(r.fog).toEqual({ color: a.sky.bottom, near: a.fog.near, far: a.fog.far });
    expect(r.hemi).toEqual(a.hemi);
    expect(r.sun).toEqual({ color: a.sun.color, intensity: a.sun.intensity });
    expect(r.sunAngles).toEqual({ elevationDeg: a.sun.elevationDeg, azimuthDeg: a.sun.azimuthDeg });
    expect(r.shadow).toEqual({ x: a.shadow.center[0], z: a.shadow.center[1], halfSize: a.shadow.halfSize });
  });

  it('keeps the preset for a missing block', () => {
    const st = STYLES['stylized-pbr'];
    const r = resolveAmbiance(st, { fog: { near: 30, far: 120 } });
    expect(r.fog).toEqual({ color: st.sky.bottom, near: 30, far: 120 });
    expect(r.sun).toEqual(st.sun);
    expect(r.sunAngles).toBeNull();
    expect(r.shadow).toBeNull();
  });
});
