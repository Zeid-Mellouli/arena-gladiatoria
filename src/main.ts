// Entry point: wires the engine (graphics, loop, input, debug, test hook) to the game.
import config from '../data/config.json';
import { Graphics, type Quality } from './engine/renderer';
import { FixedLoop, STEP } from './engine/loop';
import { Input, browserTargets, type Axis2 } from './engine/input';
import { ArenaCamera, northBlend } from './engine/camera';
import { DebugOverlay, installErrorCapture } from './engine/debug';
import { getStyle } from './engine/styles';
import { install, manual, params, seedFrom, testMode } from './engine/hook';
import { AutoQuality } from './engine/autoquality';
import { ARENA } from '../shared/sim/data';
import { CLASSES, CLASS_IDS, DEFAULT_CLASS, isClassId } from '../shared/sim/weapons';
import { newIntent, newWorld, openSelect, pickUpgrade, restartRun, setScreen, startRun, startWave, stepWorld, togglePause, toTitle } from '../shared/sim/world';
import { spawnEnemy } from '../shared/sim/enemies';
import { damageEnemy, killEnemy } from '../shared/sim/combat';
import { CROWD_MAX, crowdGain } from '../shared/sim/crowd';
import { botIntent } from '../shared/sim/bot';
import { snapshot } from '../shared/sim/snapshot';
import { loadArt } from './game/assets';
import { buildArena } from './view/arena';
import { buildThumb } from './view/thumb';
import { IMPERIAL_BOX } from './view/tribune';
import { Actors } from './view/actors';
import { Hud } from './ui/hud';
import { Guide } from './ui/guide';
import { pageTitle, useTouchTexts } from './i18n';
import { TouchControls } from './ui/touch';
import { AutoAim } from './game/touch';
import { Effects } from './view/effects';
import { Sound } from './audio/sound';
import { loadingDone, loadingStarted, orExplain } from './ui/loading';
import { performanceChoice, tickPerformance } from './ui/settings';
import { mobileLayout } from './ui/mobile';
import { deviceTier, readDevice, startsLow } from './engine/device';

installErrorCapture();
loadingStarted();
pageTitle('title.name');

const style = getStyle(params.get('style') ?? config.style);
const quality = (params.get('quality') ?? config.quality) as Quality;
const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const gfx = orExplain(() => new Graphics(canvas, style, testMode ? 'medium' : quality, testMode, style.id === config.style ? { ...config.ambiance, ...config.lightingM3 } : undefined), 'loading.webgl');
const input = new Input(browserTargets(canvas));
const debug = new DebugOverlay();
const world = newWorld(seedFrom(config.seed), params.has('seed'));
// window.game is installed after this, so tests only start once the art is in (or has failed).
const art = await loadArt();
const arena = buildArena(gfx.scene, style, art.sand, art.decor);
const thumb = buildThumb(gfx.scene);
const actors = new Actors(gfx.scene, style, art.heroes, art.foes);
const camera = new ArenaCamera(gfx.camera, config.camera, ARENA.playable);
const sound = new Sound();
const tier = deviceTier(readDevice(), config.mobile);
useTouchTexts(tier === 'mobile');
const guide = new Guide(document.getElementById('hud')!, 'solo', tier === 'mobile');
const hud = new Hud(document.getElementById('hud')!, {
  start: () => openSelect(world),
  choose: (i) => { if (world.screen === 'select') startRun(world, CLASS_IDS[i]); },
  resume: () => togglePause(world),
  restart: () => restartRun(world),
  toTitle: () => toTitle(world),
  pick: (i) => { pickUpgrade(world, i); },
  volume: (channel, value) => sound.setVolume(channel, value),
  preview: (channel) => sound.preview(channel),
  performance: (on) => { if (on) lowQuality(); },
  help: () => guide.open(),
}, sound.volumes);
const touch = tier === 'mobile' ? new TouchControls(document.getElementById('hud')!, input, config.touch) : null;
const autoAim = new AutoAim(config.touch);
loadingDone();
guide.firstLaunch();

const effects = new Effects(gfx.scene, style);

/** Weak machine, the player's choice or ?quality=low. */
function lowQuality(): void {
  if (gfx.low) return;
  gfx.setLow(tier === 'mobile' ? config.mobile.pixelRatio : undefined);
  arena.lighten();
}
const low = !params.has('quality') && startsLow(tier, performanceChoice(), testMode, config.mobile);
if (low || params.get('quality') === 'low') lowQuality();
if (low) tickPerformance();
// Measured on real frames only: never in manual or test mode, never over a forced ?quality=.
const auto = testMode || params.has('quality') || low ? null : new AutoQuality();
// Browsers only let audio start from a real user gesture.
for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, () => sound.unlock());
document.addEventListener('visibilitychange', () => sound.setHidden(document.hidden));

const intent = newIntent();
const axis: Axis2 = { x: 0, y: 0 };
const ndc: Axis2 = { x: 0, y: 0 };
const ground = { x: 0, z: 0 };
let aimOverride: { x: number; z: number } | null = null;
let bot = false;
let runId = -1;

const CARDS = ['card1', 'card2', 'card3', 'card4', 'card5'] as const;

function readIntent(): void {
  input.moveAxis(axis);
  intent.moveX = axis.x;
  intent.moveZ = -axis.y; // the camera never turns: screen up is -Z
  input.ndc(ndc);
  if (aimOverride) { intent.aimX = aimOverride.x; intent.aimZ = aimOverride.z; }
  else if (touch) {
    // No cursor under a finger: the nearest foe is aimed at.
    const p = world.player;
    autoAim.begin(p.x, p.z, p.heading, intent.moveX, intent.moveZ);
    for (const e of world.enemies) if (e.active && e.action !== 'dead') autoAim.offer(e.x, e.z);
    autoAim.result(ground);
    intent.aimX = ground.x; intent.aimZ = ground.z;
  }
  else if (camera.groundPoint(ndc.x, ndc.y, ground)) { intent.aimX = ground.x; intent.aimZ = ground.z; }
  intent.attack = input.pressed('attack');
  intent.block = input.held('block');
  intent.dodge = input.pressed('dodge');
  intent.special = input.pressed('special');
  intent.pause = input.pressed('pause');
  intent.confirm = input.pressed('confirm');
  intent.card = CARDS.findIndex((a) => input.pressed(a));
  intent.nav = input.pressed('left') || input.pressed('forward') ? -1 : input.pressed('right') || input.pressed('back') ? 1 : 0;
}

/** Title and class selection: no run is going on. */
function inMenu(): boolean {
  return world.screen === 'title' || world.screen === 'select';
}

/** Hands the events of the simulation to the effects and the sound, then empties the queue. */
function drainEvents(): void {
  const q = world.fx;
  if (!inMenu()) {
    for (let k = 0; k < q.n; k++) {
      const e = q.list[k];
      effects.event(e.type, e.x, e.z, e.value);
      sound.play(e.type, e.armored);
    }
  }
  q.n = 0;
}

function update(dt: number): void {
  if (input.pressed('mute')) sound.toggleMute();
  if (input.pressed('debug')) debug.toggle();
  readIntent();
  if (bot && world.screen === 'play') botIntent(world, intent);
  stepWorld(world, intent, dt);
  const p = world.player;
  if (world.runId !== runId) { runId = world.runId; camera.snap(p.x, p.z); camera.setWide(true); effects.clear(); }
  drainEvents();
  if (world.screen !== 'pause') effects.step(world.player, dt);
  sound.update(world.crowd.excitement, world.screen);
  // Wide shot on the title and at wave intros, unless the player is too far south to stay in it.
  const over = world.screen === 'victory' || world.screen === 'defeat';
  const wide = inMenu() || over || (world.wave.phase === 'intro' && p.z <= config.camera.overview.maxPlayerZ);
  if (world.screen === 'play' || inMenu() || over) {
    // In combat, going north brings the whole imperial box into the frame instead of cutting it.
    const blend = wide ? 1 : northBlend(p.z, config.camera.overview.northRamp);
    camera.step(p.x, p.z, intent.aimX, intent.aimZ, dt, blend);
  }
  input.endStep();
}

let lastFrame = -1;
let excitement = 0; // smoothed for the crowd's arms
function render(alpha: number): void {
  const playing = world.screen === 'play';
  const a = playing || world.screen === 'victory' || world.screen === 'defeat' ? alpha : 1;
  camera.apply(a);
  effects.applyShake(gfx.camera);
  actors.update(world, a);
  // The grilles are decoration only: their lift is smoothed on the render clock.
  const now = performance.now();
  const dt = lastFrame < 0 || manual ? 1 : Math.min(0.1, (now - lastFrame) / 1000);
  if (auto && playing && lastFrame >= 0 && auto.sample((now - lastFrame) / 1000)) lowQuality();
  lastFrame = now;
  const k = 1 - Math.exp(-8 * dt);
  for (let i = 0; i < arena.gates.length; i++) {
    const target = world.gates[i] > 0 ? ARENA.gates[i].openingHeight - 0.2 : 0;
    arena.gates[i].position.y += (target - arena.gates[i].position.y) * k;
  }
  excitement += ((world.crowd.favor ? 1 : world.crowd.excitement / 100) - excitement) * k;
  arena.update(world.time, excitement, manual ? world.time : now / 1000);
  thumb.update(world.screen);
  hud.update(world, sound.muted);
  if (touch) {
    const p = world.player;
    touch.show(playing);
    touch.special(p.cls, 1 - p.specialCooldown / (CLASSES[p.cls].special.cooldown * world.stats.specialCooldownMult));
  }
  gfx.follow(camera.renderFocus);
  gfx.render();
  debug.frame(gfx.renderer, debugText);
}

function debugText(): string {
  return `Style      ${style.id}\nPosition   ${world.player.x.toFixed(1)}, ${world.player.z.toFixed(1)}`;
}

mobileLayout(gfx, canvas, [camera], config.mobile);
camera.setWide(true); // the game opens on the title
const loop = new FixedLoop({ update, render });

install({
  ready: true,
  get scene() { return world.screen; },
  get state() {
    return { ...snapshot(world), style: style.id, art: {
      hero: art.heroes.sword !== null, heroModels: CLASS_IDS.filter((id) => art.heroes[id] !== art.heroes.sword), sand: art.sand !== null, retiarius: art.foes.retiarius[0] !== null,
      murmillo: art.foes.murmillo[0] !== null, boss: art.foes.boss !== null,
      spectator: art.decor.spectator !== null, tribune: art.decor.tribune !== null, wall: art.decor.wall !== null, column: art.decor.column !== null,
    }, imperialBox: IMPERIAL_BOX, sounds: { muted: sound.muted, unlocked: sound.unlocked, last: sound.last, counts: { ...sound.counts }, volumes: { ...sound.volumes } } };
  },
  press: (code) => input.tap(code),
  hold: (code, on = true) => input.setKey(code, on),
  release: (code) => input.release(code),
  step: (n = 1, draw = true) => loop.stepN(n, draw),
  aim: (x, z) => { aimOverride = x === null || z === undefined ? null : { x, z }; },
  seed: (n) => { world.seed = n >>> 0; world.fixedSeed = true; },
  start: (classId = DEFAULT_CLASS) => startRun(world, isClassId(classId) ? classId : DEFAULT_CLASS),
  select: () => openSelect(world),
  setWave: (n) => { if (world.screen !== 'play') setScreen(world, 'play'); startWave(world, n); },
  pick: (i) => pickUpgrade(world, i),
  god: (on) => { world.god = on; },
  spawn: (kind, x, z, variant = 0) => spawnEnemy(world, kind, x, z, variant)?.id ?? -1,
  kill: (id) => { for (const e of world.enemies) if (e.active && (id === undefined || e.id === id)) killEnemy(world, e); },
  bot: (on) => { bot = on; },
  crowd: (v) => {
    world.crowd.favor = false;
    world.crowd.excitement = Math.min(CROWD_MAX, Math.max(0, v));
    if (v >= CROWD_MAX) crowdGain(world, 0);
  },
  damage: (id, amount) => { for (const e of world.enemies) if (e.active && e.id === id) damageEnemy(world, e, amount, 0, true); },
  debug: {
    lightRig: (rig) => { gfx.setLightRig(rig); gfx.render(); },
    saturation: (s) => { canvas.style.filter = s >= 1 ? '' : `saturate(${Math.round(s * 100)}%)`; },
    info: () => ({ calls: gfx.renderer.info.render.calls, triangles: gfx.renderer.info.render.triangles, fps: debug.currentFps, low: gfx.low }),
  },
});

if (manual) loop.stepN(1);
else loop.start();
console.info(`[game] ${config.title} prêt (style ${style.id}, pas fixe ${STEP.toFixed(4)} s)`);
