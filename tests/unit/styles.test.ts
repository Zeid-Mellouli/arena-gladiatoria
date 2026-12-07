// TECH §7 n° 4 (M0-13a): vertex colours and opacity reach the 3 material factories in all 9
// styles, and restyleModel() keeps them when it rebuilds a GLB's materials for another style.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { STYLES, restyleModel, type StyleId } from '../../src/engine/styles';

const IDS = Object.keys(STYLES) as StyleId[];
const PBR: StyleId[] = ['realistic-pbr', 'stylized-pbr'];

/** A GLB-like model: one mesh coloured per vertex (COLOR_0, 3 components) with the given material. */
function model(mat: THREE.MeshStandardMaterial): { root: THREE.Group; mesh: THREE.Mesh } {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(0.5), 3));
  const mesh = new THREE.Mesh(geo, mat);
  const root = new THREE.Group();
  root.add(mesh);
  return { root, mesh };
}

describe('style.material() options', () => {
  it('covers the 9 styles of the engine', () => {
    expect(IDS).toHaveLength(9);
  });

  for (const id of IDS) {
    describe(id, () => {
      const style = STYLES[id];

      it('keeps the template defaults when no option is given (opaque, no vertex colours)', () => {
        const m = style.material('#d1aa66');
        expect(m.vertexColors).toBe(false);
        expect(m.opacity).toBe(1);
        expect(m.transparent).toBe(false);
        expect(m.depthWrite).toBe(true);
      });

      it('passes vertexColors', () => {
        expect(style.material('#ffffff', { vertexColors: true }).vertexColors).toBe(true);
        expect(style.material('#ffffff', { vertexColors: false }).vertexColors).toBe(false);
      });

      it('makes opacity below 1 transparent without depth writes, and opacity 1 opaque', () => {
        const glass = style.material('#ff7a1a', { opacity: 0.6 });
        expect(glass.opacity).toBeCloseTo(0.6, 6);
        expect(glass.transparent).toBe(true);
        expect(glass.depthWrite).toBe(false);
        const solid = style.material('#ff7a1a', { opacity: 1 });
        expect(solid.transparent).toBe(false);
        expect(solid.depthWrite).toBe(true);
      });

      it('accepts both options together with emission', () => {
        const m = style.material('#ffffff', { vertexColors: true, opacity: 0.35, emissive: '#ff7a1a', emissiveIntensity: 2 });
        expect(m.vertexColors).toBe(true);
        expect(m.opacity).toBeCloseTo(0.35, 6);
        expect(m.transparent).toBe(true);
        expect(m.depthWrite).toBe(false);
        expect((m as THREE.MeshStandardMaterial).emissiveIntensity).toBe(2);
      });

      it('clamps the opacity to [0, 1]', () => {
        expect(style.material('#ffffff', { opacity: 1.5 }).opacity).toBe(1);
        expect(style.material('#ffffff', { opacity: -1 }).opacity).toBe(0);
      });
    });
  }
});

describe('restyleModel()', () => {
  for (const id of IDS) {
    const style = STYLES[id];

    it(`${id}: keeps vertexColors, opacity and transparent of a blended source`, () => {
      const src = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, opacity: 0.6, transparent: true, depthWrite: false });
      const { root, mesh } = model(src);
      restyleModel(root, style);
      const out = mesh.material as THREE.Material;
      if (PBR.includes(id)) expect(out).toBe(src);
      else expect(out).not.toBe(src);
      expect(out.vertexColors).toBe(true);
      expect(out.opacity).toBeCloseTo(0.6, 6);
      expect(out.transparent).toBe(true);
      expect(out.depthWrite).toBe(false);
    });

    it(`${id}: an opaque vertex-coloured source stays opaque and coloured (not white)`, () => {
      const src = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true });
      const { root, mesh } = model(src);
      restyleModel(root, style);
      const out = mesh.material as THREE.Material;
      expect(out.vertexColors).toBe(true);
      expect(out.opacity).toBe(1);
      expect(out.transparent).toBe(false);
      expect(out.depthWrite).toBe(true);
    });

    it(`${id}: a source without vertex colours does not gain them`, () => {
      const src = new THREE.MeshStandardMaterial({ color: '#7a5434' });
      const { root, mesh } = model(src);
      restyleModel(root, style);
      const out = mesh.material as THREE.Material;
      expect(out.vertexColors).toBe(false);
      expect(out.transparent).toBe(false);
    });
  }

  it('converts a shared material once (one program, one material per source)', () => {
    const src = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true });
    const a = model(src), b = model(src);
    a.root.add(b.root);
    restyleModel(a.root, STYLES.toon);
    expect(a.mesh.material).toBe(b.mesh.material);
    expect((a.mesh.material as THREE.Material).vertexColors).toBe(true);
  });
});
