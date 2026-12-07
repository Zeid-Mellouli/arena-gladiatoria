// Static arena built from arena.json: sand, wall, gates, columns, stands, tribune. The painted decor
// files (ADR 006) replace the simple shapes when they load.
import * as THREE from 'three';
import { addOutline, type StylePreset } from '../engine/styles';
import { ARENA, CFG } from '../../shared/sim/data';
import { makeRng } from '../../shared/sim/rng';
import type { DecorArt } from '../game/assets';
import { buildColumns } from './columns';
import { buildCrowd, type Seat } from './crowd';
import { buildImperialBox } from './tribune';
import { buildWall } from './wall';

export interface ArenaView {
  gates: THREE.Group[];
  /** Decor animation, no allocation. time: simulation seconds; excitement 0..1; clock: for the flames. */
  update(time: number, excitement: number, clock: number): void;
  /** Low quality: no back tier of spectators. One way. (The outer wall stays: it is the backdrop.) */
  lighten(): void;
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, style: StylePreset): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  addOutline(m, style);
  return m;
}

function nearGate(x: number, z: number, margin: number): boolean {
  return ARENA.gates.some((g) => {
    const along = (x - g.x) * g.inward.x + (z - g.z) * g.inward.z;
    const side = Math.abs((x - g.x) * g.inward.z - (z - g.z) * g.inward.x);
    return along < 1.5 && side < g.openingWidth / 2 + margin;
  });
}

/** Size of one tile of the painted sand (m). */
const SAND_TILE = 12;

export function buildArena(scene: THREE.Scene, style: StylePreset, sandMap: THREE.Texture | null, art: DecorArt): ArenaView {
  const boxed = buildImperialBox(scene, style, art.tribune);
  /** The painted box takes the place of the stands over the north gate. */
  const underBox = (x: number, z: number): boolean => boxed && z < -9 && Math.abs(x) < ARENA.tribune.width / 2 + 0.3;
  const ground = mesh(new THREE.CircleGeometry(60, 64).rotateX(-Math.PI / 2), style.material(art.wall ? '#a58a66' : '#6e5a45', { rough: 1 }), style);
  ground.position.y = -0.05;
  ground.castShadow = false;
  scene.add(ground);

  const sand = new THREE.Mesh(new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2), style.material(sandMap ? '#efe9e4' : '#d3ab6c', { rough: 1 }));
  if (sandMap) {
    // The disc's UVs span its diameter.
    sandMap.repeat.set((2 * ARENA.sand.halfX) / SAND_TILE, (2 * ARENA.sand.halfZ) / SAND_TILE);
    (sand.material as THREE.MeshStandardMaterial).map = sandMap;
  }
  sand.scale.set(ARENA.sand.halfX, 1, ARENA.sand.halfZ);
  sand.receiveShadow = true;
  scene.add(sand);

  // Playable edge: a darker line on the sand.
  const line = new THREE.Mesh(new THREE.RingGeometry(0.99, 1.005, 128).rotateX(-Math.PI / 2), style.material('#a98453', { rough: 1 }));
  line.scale.set(ARENA.playable.halfX, 1, ARENA.playable.halfZ);
  line.position.y = 0.01;
  scene.add(line);

  // Sand grain marks, placed once with a fixed seed.
  const rng = makeRng(12);
  const speckle = new THREE.InstancedMesh(new THREE.CircleGeometry(0.12, 6).rotateX(-Math.PI / 2), style.material('#bd965b', { rough: 1 }), 420);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  for (let i = 0; i < speckle.count; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 0.96;
    pos.set(Math.cos(a) * r * ARENA.sand.halfX, 0.008, Math.sin(a) * r * ARENA.sand.halfZ);
    const s = 0.4 + rng();
    speckle.setMatrixAt(i, m4.compose(pos, q, scl.set(s, 1, s * 0.6)));
  }
  speckle.receiveShadow = true;
  speckle.visible = !sandMap; // the painted texture has its own grain
  scene.add(speckle);

  const wallMat = style.material('#5c3f2e', { rough: 0.9 });
  const capMat = style.material('#e0cfae', { rough: 0.8 });
  const stepMats = ['#8d7a68', '#a08d78'].map((c) => style.material(c, { rough: 0.95 }));
  const segments = 72;
  const rx = ARENA.sand.halfX + ARENA.wall.thickness / 2, rz = ARENA.sand.halfZ + ARENA.wall.thickness / 2;
  const up = new THREE.Vector3(0, 1, 0);
  /** A ring of blocks around the sand, open in front of the gates. One draw call per ring. */
  const ring = (grow: number, height: number, depth: number, mat: THREE.Material, y: number, margin: number, skip?: (x: number, z: number) => boolean): void => {
    const matrices: THREE.Matrix4[] = [];
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
      const x0 = Math.cos(a0) * (rx + grow), z0 = Math.sin(a0) * (rz + grow);
      const x1 = Math.cos(a1) * (rx + grow), z1 = Math.sin(a1) * (rz + grow);
      const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
      if (nearGate(x, z, margin) || skip?.(x, z)) continue;
      matrices.push(new THREE.Matrix4().compose(
        new THREE.Vector3(x, y + height / 2, z), new THREE.Quaternion().setFromAxisAngle(up, -Math.atan2(z1 - z0, x1 - x0)),
        new THREE.Vector3(Math.hypot(x1 - x0, z1 - z0) + 0.05, 1, 1)));
    }
    const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, height, depth), mat, matrices.length);
    matrices.forEach((m, i) => blocks.setMatrixAt(i, m));
    blocks.castShadow = blocks.receiveShadow = true;
    scene.add(blocks);
  };
  const h = ARENA.wall.height;
  const wall = buildWall(scene, style, art.wall, {
    rx, rz,
    open: (x, z) => nearGate(x, z, 0.55),
    bare: (x, z) => z < -9 && Math.abs(x) < ARENA.tribune.width / 2 + 1,
    outerGrow: 5.5, outerScale: 1.85,
  });
  if (!wall) {
    ring(0, h - 0.25, ARENA.wall.thickness, wallMat, 0, 0.6);
    ring(0, 0.25, ARENA.wall.thickness + 0.25, capMat, h - 0.25, 0.6);
  }
  // The tiers bridge the gates: a gap would show the blocks' tall blank ends right next to the camera.
  const lintelTop = h + 0.2;
  for (let t = 0; t < 3; t++) {
    const top = h + 0.2 + t * 0.7;
    const overGate = (x: number, z: number): boolean => nearGate(x, z, 1.2);
    ring(1.3 + t * 1.4, top, 1.4, stepMats[t % 2], 0, -9, (x, z) => underBox(x, z) || overGate(x, z));
    if (t > 0) ring(1.3 + t * 1.4, top - lintelTop, 1.4, stepMats[t % 2], lintelTop, -9, (x, z) => underBox(x, z) || !overGate(x, z));
  }

  // Crowd on the tiers.
  const max = Math.min(420, CFG.limits.maxSpectators);
  const seats: Seat[] = [];
  for (let t = 0; t < 3; t++) {
    const count = 140;
    for (let i = 0; i < count && seats.length < max; i++) {
      const a = ((i + rng() * 0.5) / count) * Math.PI * 2;
      const x = Math.cos(a) * (rx + 1.3 + t * 1.4), z = Math.sin(a) * (rz + 1.3 + t * 1.4);
      if ((nearGate(x, z, 1.8) && z < -9) || (z < -9 && Math.abs(x) < ARENA.tribune.width / 2 + 0.5)) continue;
      seats.push({ x, y: h + 0.2 + t * 0.7, z });
    }
  }
  const crowd = buildCrowd(scene, style, seats, art.spectator, rng);

  // Columns.
  const stone = style.material('#e6dcc6', { rough: 0.7 });
  for (const c of buildColumns(scene, style, art.column) ? [] : ARENA.columns) {
    const shaft = mesh(new THREE.CylinderGeometry(c.radius * 0.82, c.radius, c.height, 14), stone, style);
    shaft.position.set(c.x, c.height / 2, c.z);
    const base = mesh(new THREE.CylinderGeometry(c.radius * 1.05, c.radius * 1.15, 0.2, 14), capMat, style);
    base.position.set(c.x, 0.1, c.z);
    scene.add(shaft, base);
  }

  // Gates: posts, lintel, dark passage, and a bronze grille that lifts.
  const bronze = style.material('#6f5328', { rough: 0.45, metal: 0.6 });
  const dark = style.material(art.wall ? '#57422f' : '#2a211b', { rough: 1 });
  const gates = ARENA.gates.map((g) => {
    const frame = new THREE.Group();
    frame.position.set(g.x - g.inward.x * 0.5, 0, g.z - g.inward.z * 0.5);
    frame.rotation.y = Math.atan2(g.inward.x, g.inward.z);
    const w = g.openingWidth;
    // Under the imperial box the box itself is the lintel.
    const covered = boxed && g.id === 'north';
    const postHeight = covered ? g.openingHeight : h + 0.3;
    for (const side of [-1, 1]) {
      const post = mesh(new THREE.BoxGeometry(0.6, postHeight, 1.2), capMat, style);
      post.position.set(side * (w / 2 + 0.3), postHeight / 2, 0);
      frame.add(post);
    }
    const lintel = mesh(new THREE.BoxGeometry(w + 1.2, 0.4, 1.2), capMat, style);
    lintel.position.y = h + 0.3;
    const floor = mesh(new THREE.BoxGeometry(w, 0.02, 6), dark, style);
    floor.position.set(0, 0, -3);
    const grille = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const bar = mesh(new THREE.CylinderGeometry(0.05, 0.05, g.openingHeight, 6), bronze, style);
      bar.position.set(-w / 2 + ((i + 0.5) * w) / 7, g.openingHeight / 2, 0.3);
      grille.add(bar);
    }
    for (const y of [0.5, 1.6]) {
      const bar = mesh(new THREE.BoxGeometry(w, 0.09, 0.09), bronze, style);
      bar.position.set(0, y, 0.3);
      grille.add(bar);
    }
    frame.add(floor, grille);
    if (!covered) frame.add(lintel);
    scene.add(frame);
    return grille;
  });

  // The grille under the box shrinks into it as it lifts, instead of rising through the floor.
  const northIndex = ARENA.gates.findIndex((g) => g.id === 'north');
  const north = boxed ? gates[northIndex] : null;
  const openingHeight = ARENA.gates[northIndex].openingHeight;

  // Plain imperial tribune, when the painted box is missing.
  if (!boxed) buildPlainTribune(scene, style, capMat, stone);

  return {
    gates,
    lighten: () => {
      crowd.thin();
    },
    update: (time, excitement, clock) => {
      wall?.update(clock);
      if (north) north.scale.y = (openingHeight - north.position.y) / openingHeight;
      crowd.update(time, excitement);
    },
  };
}

function buildPlainTribune(scene: THREE.Scene, style: StylePreset, capMat: THREE.Material, stone: THREE.Material): void {
  const tr = ARENA.tribune;
  const red = style.material('#8e2f2a', { rough: 0.8 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number): void => {
    const m = mesh(geo, mat, style);
    m.position.set(x, y, z);
    scene.add(m);
  };
  add(new THREE.BoxGeometry(tr.width, 0.3, 2.4), capMat, tr.centerX, tr.floorHeight + 0.3, tr.wallZ - 0.6);
  for (const side of [-1, -0.34, 0.34, 1]) {
    add(new THREE.CylinderGeometry(0.14, 0.16, 2.2, 10), stone, tr.centerX + side * (tr.width / 2 - 0.2), tr.floorHeight + 1.5, tr.wallZ - 1.4);
  }
  add(new THREE.BoxGeometry(tr.width + 0.4, 0.25, 1.6), red, tr.centerX, tr.floorHeight + 2.7, tr.wallZ - 1.4);
  add(new THREE.BoxGeometry(tr.width * 0.5, 0.7, 0.08), red, tr.centerX, tr.floorHeight + 0.15, tr.wallZ + 0.65);
  const e = ARENA.emperor;
  add(new THREE.CapsuleGeometry(0.35, 0.8, 4, 10), style.material('#6b2a6e'), e.x, e.floorHeight + 1.2, e.z - 0.5);
  add(new THREE.SphereGeometry(0.28, 10, 8), style.material('#d9a982'), e.x, e.floorHeight + 2.15, e.z - 0.5);
}
