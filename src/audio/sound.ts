// WebAudio playback of the generated samples (see synth.ts, no audio files). The context is only
// created on the first user gesture; before that, and in headless tests, play() just keeps the journal.
//
// Buses:  effects, fanfare, ui -> sfx (effects slider) -> master -> soft clipper
//         murmur, excited, reactions -> crowd (crowd slider) -> master
import { CFG } from '../../shared/sim/data';
import type { FxType, Screen } from '../../shared/sim/state';
import type { BeastKind } from '../../shared/sim/vote';
import { RECIPES, SAMPLE_KEYS, generate, rand, type BeastSound, type CrowdLayer, type Reaction, type Sample, type SoundId, type SwordSound } from './synth';
import { loadMuted, saveMuted } from '../ui/settings';
import { loadVolumes, saveVolumes, sliderGain, type Channel, type Volumes } from './volumes';

const A = CFG.audio;
const gainOf = (db: number): number => Math.pow(10, db / 20);

type Bus = 'effects' | 'fanfare' | 'ui';
const BUS: Partial<Record<FxType, Bus>> = { favor: 'fanfare', victory: 'fanfare', defeat: 'fanfare', denied: 'ui' };

/** What the stands answer to an event: reaction, level, delay (s). */
const CROWD: Partial<Record<FxType, readonly [Reaction, number, number]>> = {
  kill: ['cheer', 0.55, 0.15], parry: ['ooh', 0.7, 0.08], dodge: ['ooh', 0.55, 0.08], hurt: ['aww', 0.35, 0.1],
  special: ['ooh', 0.4, 0.15], roar: ['ooh', 0.8, 0.5], clear: ['bigCheer', 0.85, 0.1], favor: ['bigCheer', 1, 0],
  victory: ['bigCheer', 1, 0], defeat: ['aww', 1, 0.2],
};
/** The blade is drawn once the opening gong of a wave has struck (s). */
const SHING_DELAY = 0.45;
const REACTION_GAP = 0.7; // s between two reactions of the same kind

/** What happens to a beast: it comes in, warns of a blow, is struck, dies. */
export type BeastCue = 'enter' | 'windup' | 'hurt' | 'death';
const CAT: Record<BeastCue, BeastSound> = { enter: 'catRoar', windup: 'catGrowl', hurt: 'catHurt', death: 'catDeath' };
const VOICES: Record<BeastKind, Record<BeastCue, BeastSound>> = {
  lion: CAT, tiger: CAT,
  elephant: { enter: 'trumpet', windup: 'trumpetShort', hurt: 'elephantHurt', death: 'elephantDeath' },
};

interface Graph {
  ctx: BaseAudioContext; master: GainNode; sfx: GainNode; crowd: GainNode;
  buses: Record<Bus, GainNode>; murmur: GainNode; excited: GainNode; reactions: GainNode;
}

export class Sound {
  muted = loadMuted();
  last = '';
  readonly counts: Partial<Record<SoundId, number>> = {};
  readonly volumes: Volumes = loadVolumes(A.volumes);
  private graph: Graph | null = null;
  private live: AudioContext | null = null;
  private pending = false; // the worker is still computing
  private level = -1;
  private screen: Screen = 'title';
  private readonly samples = new Map<string, AudioBuffer>();
  private readonly lastPlayed = new Map<string, number>();
  private readonly lastVariant = new Map<SoundId, number>();
  private readonly random = rand(5);

  /** Call from a keydown / pointerdown handler. */
  unlock(): void {
    if (typeof AudioContext === 'undefined') return;
    if (!this.live) {
      this.live = new AudioContext();
      this.attach(this.live);
      this.prepare();
    }
    if (this.live.state === 'suspended' && !document.hidden) void this.live.resume();
  }

  /** Builds the mixing graph on a context (an OfflineAudioContext serves to measure the output). */
  attach(ctx: BaseAudioContext): void {
    const bus = (value: number, to: AudioNode): GainNode => {
      const g = ctx.createGain();
      g.gain.value = value;
      g.connect(to);
      return g;
    };
    // Safety net: linear up to 0.8, then rounded off, never above 0.98.
    const clip = ctx.createWaveShaper();
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
      const x = i / 1024 - 1, m = Math.abs(x);
      curve[i] = Math.sign(x) * (m < 0.8 ? m : 0.8 + 0.18 * Math.tanh((m - 0.8) / 0.18));
    }
    clip.curve = curve;
    clip.connect(ctx.destination);
    const master = bus(0, clip);
    const sfx = bus(0, master);
    const crowd = bus(0, master);
    this.graph = {
      ctx, master, sfx, crowd,
      buses: { effects: bus(gainOf(A.sfxDb), sfx), fanfare: bus(gainOf(A.fanfareDb), sfx), ui: bus(gainOf(A.uiDb), sfx) },
      murmur: bus(0, crowd), excited: bus(0, crowd), reactions: bus(1, crowd),
    };
    this.samples.clear();
    this.lastPlayed.clear();
    this.level = -1;
    this.applyVolumes(0);
  }

  get unlocked(): boolean { return this.live !== null; }

  /** Tab hidden: stop the audio clock altogether. */
  setHidden(hidden: boolean): void {
    if (!this.live) return;
    void (hidden ? this.live.suspend() : this.live.resume());
  }

  toggleMute(): void {
    this.muted = !this.muted;
    saveMuted(this.muted);
    this.applyVolumes(0.02);
  }

  setVolume(channel: Channel, value: number): void {
    this.volumes[channel] = Math.min(1, Math.max(0, value));
    saveVolumes(this.volumes);
    this.applyVolumes(0.02);
  }

  /** Lets the player hear the level just set (not counted in the journal). */
  preview(channel: Channel): void {
    if (!this.graph || this.muted) return;
    if (channel === 'crowd') this.react('cheer', 0.8, 0);
    else this.shot('block');
  }

  /** The murmur and the shouts follow the screen and the gauge (0..100). */
  update(excitement: number, screen: Screen): void {
    const level = Math.round(excitement);
    if (!this.graph || (level === this.level && screen === this.screen)) return;
    this.level = level;
    this.screen = screen;
    const { ctx, murmur, excited } = this.graph;
    const on = screen === 'pause' ? 0 : 1; // the arena falls silent on pause
    const x = level / 100;
    murmur.gain.setTargetAtTime(on * gainOf(A.murmurDb) * (0.7 + 0.6 * x), ctx.currentTime, 0.4);
    excited.gain.setTargetAtTime(on * gainOf(A.murmurDb) * 1.4 * x * x, ctx.currentTime, 0.6);
  }

  /**
   * An event of the simulation (read only). `armored`: the blow landed on armor.
   * Every wave opens with its gong: the sword is drawn right after it.
   */
  play(type: FxType, armored = false): void {
    this.last = type;
    this.count(type);
    const id: SoundId = type === 'hit' && armored ? 'hitArmor' : type;
    if (id !== type) this.count(id);
    if (type === 'gong') this.count('shing');
    if (!this.graph || this.muted) return;
    this.shot(id);
    if (type === 'gong') this.shot('shing', SHING_DELAY);
    const c = CROWD[type];
    if (c) this.react(c[0], c[1], c[2]);
  }

  /** A beast's cry; the blow itself and its crowd answer go through `play`. */
  beast(kind: BeastKind, cue: BeastCue): void {
    const id = VOICES[kind][cue];
    this.count(id);
    if (!this.graph || this.muted) return;
    // Several gladiators on it at once: one cry of pain now and then is enough.
    this.shot(id, 0, A.beast.pitch[kind], cue === 'hurt' ? A.beast.hurtGap : undefined);
    if (cue === 'enter') this.react('ooh', 0.8, 0.5);
  }

  /** Sound page only: plays one numbered candidate of a sword sound. */
  audition(id: SwordSound, variant: number): void {
    if (!this.graph || this.muted) return;
    const { buses } = this.graph;
    this.source(this.buffer(`try:${id}:${variant}`), buses.effects, 0.97 + this.random() * 0.06, 1, 0);
  }

  /** Starts one of the two endless crowd loops on its gain. */
  loop(layer: CrowdLayer): void {
    const g = this.graph!;
    const src = g.ctx.createBufferSource();
    src.buffer = this.buffer(`loop:${layer}`);
    src.loop = true;
    src.connect(g[layer]);
    src.start();
  }

  private count(id: SoundId): void {
    this.counts[id] = (this.counts[id] ?? 0) + 1;
  }

  private applyVolumes(smooth: number): void {
    const g = this.graph;
    if (!g) return;
    const set = (node: GainNode, value: number): void => {
      if (smooth > 0) node.gain.setTargetAtTime(value, g.ctx.currentTime, smooth);
      else node.gain.value = value;
    };
    set(g.master, this.muted ? 0 : gainOf(A.masterDb) * sliderGain(this.volumes.master));
    set(g.sfx, sliderGain(this.volumes.effects));
    set(g.crowd, gainOf(A.crowdDb) * sliderGain(this.volumes.crowd));
  }

  private shot(type: SoundId, delay = 0, pitch = 1, gap = 0.035): void {
    const g = this.graph!;
    // Several enemies struck in the same instant must not stack into one loud blast.
    const now = g.ctx.currentTime;
    if (now - (this.lastPlayed.get(type) ?? -9) < gap) return;
    this.lastPlayed.set(type, now);
    const n = RECIPES[type].variants;
    // Never the same take twice in a row.
    const previous = this.lastVariant.get(type) ?? 0;
    const variant = n > 1 ? (previous + 1 + Math.floor(this.random() * (n - 1))) % n : 0;
    this.lastVariant.set(type, variant);
    const vary = n > 1; // horns and gongs keep their pitch
    this.source(
      this.buffer(`${type}:${variant}`), g.buses[BUS[type as FxType] ?? 'effects'],
      pitch * (vary ? 0.94 + this.random() * 0.12 : 1), vary ? gainOf((this.random() - 0.5) * 3) : 1, delay,
    );
  }

  private react(kind: Reaction, level: number, delay: number): void {
    const g = this.graph!;
    const now = g.ctx.currentTime;
    const key = `crowd:${kind}`;
    if (now - (this.lastPlayed.get(key) ?? -9) < REACTION_GAP) return;
    if (this.pending && !this.samples.has(key)) return; // too long to compute here: skip it
    this.lastPlayed.set(key, now);
    this.source(this.buffer(key), g.reactions, 0.94 + this.random() * 0.12, level, delay);
  }

  private source(buffer: AudioBuffer, to: AudioNode, rate: number, level: number, delay: number): void {
    const { ctx } = this.graph!;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = level;
    src.connect(gain).connect(to);
    src.start(ctx.currentTime + delay);
  }

  /** The cached sample, computed on the spot if it is not there yet. */
  private buffer(key: string): AudioBuffer {
    return this.samples.get(key) ?? this.store(key, generate(key));
  }

  private store(key: string, s: Sample): AudioBuffer {
    const b = this.graph!.ctx.createBuffer(s.channels.length, s.channels[0].length, s.rate);
    for (let i = 0; i < s.channels.length; i++) b.getChannelData(i).set(s.channels[i]);
    this.samples.set(key, b);
    return b;
  }

  /** After the first gesture: a worker computes every sample, then the crowd loops start. */
  private prepare(): void {
    const started = new Set<string>();
    const ready = (key: string): void => {
      if (key.startsWith('loop:') && !started.has(key)) { started.add(key); this.loop(key.slice(5) as CrowdLayer); }
    };
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.pending = true;
    let received = 0;
    const done = (): void => { this.pending = false; worker.terminate(); };
    worker.onmessage = (ev: MessageEvent<{ key: string; sample: Sample }>) => {
      const { key, sample } = ev.data;
      if (!this.samples.has(key)) this.store(key, sample);
      ready(key);
      if (++received === SAMPLE_KEYS.length) done();
    };
    // No worker (blocked): the effects are computed when first played, only the loops are needed.
    worker.onerror = () => { done(); ready('loop:murmur'); ready('loop:excited'); };
  }
}
