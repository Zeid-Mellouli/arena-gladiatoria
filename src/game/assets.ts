// The game's art files (ADR 006), loaded once before the first frame. Each one is optional: when a
// file fails to load the view keeps its code-built shapes and the game runs the same.
import { loadModel, loadTexture, modelUrl, type LoadedModel } from '../engine/assets';
import type * as THREE from 'three';
import type { Object3D } from 'three';
import { CFG } from '../../shared/sim/data';
import { CLASSES, CLASS_IDS, DEFAULT_CLASS, type ClassId } from '../../shared/sim/weapons';
import { Group } from 'three';
import type { StylePreset } from '../engine/styles';
import type { BeastKind } from '../../shared/sim/vote';
import { beastShape } from '../view/beast-shape';

/** null (or a null entry): that enemy keeps its primitive figure. */
export interface FoeArt {
  retiarius: (LoadedModel | null)[];
  murmillo: (LoadedModel | null)[];
  boss: LoadedModel | null;
}

/** null: that piece of the decor keeps its code-built shapes. */
export interface DecorArt {
  spectator: Object3D | null;
  tribune: Object3D | null;
  wall: Object3D | null;
  column: Object3D | null;
}

export interface GameArt {
  decor: DecorArt;
  foes: FoeArt;
  /** One per class; a class without its own file wears the sword's. null: the primitive gladiator. */
  heroes: Record<ClassId, LoadedModel | null>;
  /** null: the plain sand colour and its grain marks stay. */
  sand: THREE.Texture | null;
}

async function model(file: string): Promise<LoadedModel | null> {
  const m = await loadModel(modelUrl(file), () => new Group());
  return m.fromFile ? m : null;
}

/** One independent clone per enemy slot (the file itself is fetched once). */
const pool = (file: string): Promise<(LoadedModel | null)[]> =>
  Promise.all(Array.from({ length: CFG.limits.maxEnemies }, () => model(file)));

/** The gladiator files that exist at build time: a missing one is never requested. */
const GLADIATORS = import.meta.glob('../../assets/models/gladiator*.glb', { eager: true, query: '?url', import: 'default' });

async function loadHeroes(): Promise<Record<ClassId, LoadedModel | null>> {
  const files = new Map<string, Promise<LoadedModel | null>>();
  const load = (file: string): Promise<LoadedModel | null> => {
    let m = files.get(file);
    if (!m) { m = model(file); files.set(file, m); }
    return m;
  };
  const base = await load(CLASSES[DEFAULT_CLASS].model);
  const list = await Promise.all(CLASS_IDS.map(async (id) => {
    const file = CLASSES[id].model;
    return (`../../assets/models/${file}` in GLADIATORS ? await load(file) : null) ?? base;
  }));
  return Object.fromEntries(CLASS_IDS.map((id, i) => [id, list[i]])) as Record<ClassId, LoadedModel | null>;
}

/** The crowd's beasts (online only). A file that fails to load gives the code-built shape. */
export async function loadBeasts(style: StylePreset): Promise<Record<BeastKind, LoadedModel>> {
  const load = (kind: BeastKind): Promise<LoadedModel> => loadModel(modelUrl(`${kind}.glb`), () => beastShape(style, kind));
  const [lion, tiger, elephant] = await Promise.all([load('lion'), load('tiger'), load('elephant')]);
  return { lion, tiger, elephant };
}

export async function loadArt(): Promise<GameArt> {
  const [heroes, sand, retiarius, murmillo, boss, spectator, tribune, wall, column] = await Promise.all([
    loadHeroes(),
    loadTexture(new URL('../../assets/textures/sand_floor.png', import.meta.url).href),
    pool('retiarius.glb'),
    pool('murmillo.glb'),
    model('boss.glb'),
    model('spectator.glb'),
    model('tribune.glb'),
    model('wall.glb'),
    model('column.glb'),
  ]);
  return { heroes, sand, foes: { retiarius, murmillo, boss }, decor: { spectator: spectator?.root ?? null, tribune: tribune?.root ?? null, wall: wall?.root ?? null, column: column?.root ?? null } };
}
