// Entry of the online game (online.html): lobby, then the arena drawn from the server's snapshots.
import config from '../../data/config.json';
import { Graphics, type Quality } from '../engine/renderer';
import { FixedLoop } from '../engine/loop';
import { Input, browserTargets, type Axis2 } from '../engine/input';
import { ArenaCamera } from '../engine/camera';
import { installErrorCapture } from '../engine/debug';
import { getStyle } from '../engine/styles';
import { params, testMode } from '../engine/hook';
import { AutoQuality } from '../engine/autoquality';
import { ARENA, CFG } from '../../shared/sim/data';
import { newIntent, newPlayer, type FxType, type Intent, type Player } from '../../shared/sim/state';
import { DEFAULT_PORT, type PackedEvent, type ServerMsg } from '../../shared/net/protocol';
import { loadArt, loadBeasts } from '../game/assets';
import { BeastView } from '../view/beast-view';
import { BEAST_ID } from '../../shared/sim/arena';
import { CLASSES, type ClassId } from '../../shared/sim/weapons';
import type { BeastView as BeastState } from '../../shared/net/protocol';
import { buildArena } from '../view/arena';
import { Effects } from '../view/effects';
import { GladiatorView } from '../view/gladiator-view';
import { Sound } from '../audio/sound';
import { pageTitle, useTouchTexts } from '../i18n';
import { TouchControls } from '../ui/touch';
import { AutoAim } from '../game/touch';
import { Connection } from '../net/connection';
import { Replica } from '../net/replica';
import { cleanName } from '../../shared/net/protocol';
import { loadingDone, loadingStarted, orExplain } from '../ui/loading';
import { performanceChoice, tickPerformance } from '../ui/settings';
import { mobileLayout } from '../ui/mobile';
import { deviceTier, readDevice, startsLow } from '../engine/device';
import { OnlineUi, ringOf, type RoomMsg, type View } from './ui';
import { NameTag } from './tags';
import { Guide } from '../ui/guide';

installErrorCapture();
loadingStarted();
pageTitle('title.name', 'online.title');

const NAME_KEY = 'arena.name';
const style = getStyle(config.style);
const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const gfx = orExplain(() => new Graphics(canvas, style, testMode ? 'medium' : (params.get('quality') ?? config.quality) as Quality, testMode, { ...config.ambiance, ...config.lightingM3 }), 'loading.webgl');
const input = new Input(browserTargets(canvas));
const [art, beastArt] = await Promise.all([loadArt(), loadBeasts(style)]);
const arena = buildArena(gfx.scene, style, art.sand, art.decor);
const camera = new ArenaCamera(gfx.camera, config.camera, ARENA.playable);
const effects = new Effects(gfx.scene, style);
// The whole arena, still, for those in the stands (spectators and eliminated gladiators).
const standCamera = new ArenaCamera(gfx.camera, { ...config.camera, overview: { ...config.camera.overview, ...config.online.spectatorView } }, ARENA.playable);
let eye = camera;
// Dust and shake advance even for one who has no gladiator.
const nobody = newPlayer('sword');
const beast = new BeastView(gfx.scene, style, beastArt);
let beastAction: BeastState['action'] | null = null;
const sound = new Sound();
for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, () => sound.unlock());
document.addEventListener('visibilitychange', () => sound.setHidden(document.hidden));

function lowQuality(): void {
  if (gfx.low) return;
  gfx.setLow(tier === 'mobile' ? config.mobile.pixelRatio : undefined);
  arena.lighten();
}
const tier = deviceTier(readDevice(), config.mobile);
const startLow = !params.has('quality') && startsLow(tier, performanceChoice(), testMode, config.mobile);
if (startLow || params.get('quality') === 'low') lowQuality();
const auto = testMode || params.has('quality') || startLow ? null : new AutoQuality();

let view: View = 'name';
let room: RoomMsg | null = null;
let replica: Replica | null = null;
/** Id of the watched room, '' while not a spectator. */
let watching = '';
/** One's own "leave" is on its way: the 'left' that follows is expected. */
let leaving = false;
/** Test hook only: orders that replace the keyboard and mouse. */
let override: Partial<Intent> | null = null;

// One view per seat and class, built the first time it is needed and kept.
const views = new Map<string, GladiatorView>();
const tags = Array.from({ length: config.online.maxPlayers }, (_, slot) => new NameTag(gfx.scene, ringOf(slot)));
const shown: (GladiatorView | null)[] = tags.map(() => null);

function dress(r: Replica | null): void {
  for (let slot = 0; slot < shown.length; slot++) {
    shown[slot]?.hide();
    shown[slot] = null;
    tags[slot].place(0, 0, false);
  }
  beast.update(null, 0, 0);
  beastAction = null;
  for (const peer of r?.peers ?? []) {
    const key = `${peer.slot}:${peer.cls}`;
    let v = views.get(key);
    if (!v) {
      v = new GladiatorView(gfx.scene, style, art.heroes, { classes: [peer.cls], ring: ringOf(peer.slot), copy: true });
      v.hide();
      views.set(key, v);
    }
    shown[peer.slot] = v;
    tags[peer.slot].set(peer.name);
  }
}

function show(next: View): void {
  view = next;
  ui.show(next);
  // A fight never starts behind the guide.
  if (next === 'fight' || next === 'result') guide.close(false);
  if (next === 'fight') return;
  if (next !== 'result') {
    replica = null;
    watching = '';
    dress(null);
    effects.clear();
    eye = camera;
    camera.setWide(true);
  }
}

function onMessage(msg: ServerMsg): void {
  switch (msg.t) {
    case 'welcome':
      room = null;
      leaving = false;
      show('menu');
      connection.send({ t: 'fights' });
      break;
    case 'rooms':
      ui.openRooms(msg.rooms);
      break;
    case 'room':
      room = msg;
      ui.room(msg);
      if (msg.phase === 'lobby' && view !== 'room') show('room');
      break;
    case 'left': {
      // Not asked for: the watched room is gone.
      const closed = watching !== '' && !leaving;
      room = null;
      leaving = false;
      show('menu');
      if (closed) ui.error('online.closed');
      connection.send({ t: 'fights' });
      break;
    }
    case 'fights':
      ui.runningFights(msg.fights);
      break;
    case 'watching':
      room = null;
      // The watched room went back to its lobby: the ranking stays up until the next fight.
      if (msg.phase === 'lobby' && view === 'result' && watching === msg.id) break;
      if (msg.phase === 'lobby') {
        // Nothing to draw yet: the fight takes this screen's place when it starts.
        ui.standLobby(msg);
        if (view !== 'stand') show('stand');
        watching = msg.id;
        break;
      }
      watching = msg.id;
      replica = new Replica(msg.players, -1);
      eye = standCamera;
      eye.setWide(true);
      dress(replica);
      effects.clear();
      ui.matchStart(replica, msg.host);
      show('fight');
      break;
    case 'bets':
      ui.betting(msg);
      break;
    case 'voted':
      ui.voted(msg.ballot, msg.option);
      break;
    case 'start':
      replica = new Replica(msg.players, room!.you);
      dress(replica);
      effects.clear();
      eye = camera;
      ui.matchStart(replica);
      show('fight');
      break;
    case 'snap': {
      if (!replica) break;
      const first = !replica.ready;
      replica.snapshot(msg, performance.now() / 1000);
      if (first && replica.me) {
        camera.snap(replica.me.p.x, replica.me.p.z);
        camera.setWide(false);
      }
      break;
    }
    case 'result':
      ui.result(msg.ranking, room?.you ?? -1);
      show('result');
      sound.play(watching || msg.ranking.some((r) => r.place === 1 && r.slot === room?.you) ? 'victory' : 'defeat');
      break;
    case 'error':
      if (msg.code === 'voted') ui.alreadyVoted();
      if (msg.code.startsWith('bet') || msg.code === 'tooFast') ui.betRefused();
      if (msg.code === 'noRoom') connection.send({ t: 'fights' });
      if (msg.code !== 'resume') ui.error(`online.error.${msg.code}`, { n: config.online.minPlayers });
      break;
    case 'pong':
      break;
  }
}

// The built game is served by the game server itself (wss behind HTTPS); under `npm run dev:online`
// Vite serves the page and the server has its own port.
const sameOrigin = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
const url = params.get('server') ?? (import.meta.env.DEV ? `ws://${location.hostname || 'localhost'}:${DEFAULT_PORT}` : sameOrigin);
const connection = new Connection(url, onMessage, (state) => ui.link(state));
// Storage can throw (blocked cookies, sandboxed frame): the name is then simply not kept.
let name = '';
try { name = localStorage.getItem(NAME_KEY) ?? ''; } catch { /* not kept */ }

useTouchTexts(tier === 'mobile');
const guide = new Guide(document.getElementById('hud')!, 'online', tier === 'mobile');
const ui = new OnlineUi(document.getElementById('hud')!, {
  connect: (n) => {
    // The same cleaning as the server's, so the name kept is the name shown.
    name = n.trim() && cleanName(n);
    try { localStorage.setItem(NAME_KEY, name); } catch { /* not kept */ }
    connection.open(name);
  },
  create: (hidden) => connection.send({ t: 'create', private: hidden }),
  join: (code) => connection.send({ t: 'join', code }),
  refresh: () => { connection.send({ t: 'list' }); connection.send({ t: 'fights' }); },
  joinRoom: (id) => connection.send({ t: 'join', id }),
  watch: (id) => connection.send({ t: 'watch', id }),
  vote: (ballot, option) => connection.send({ t: 'vote', ballot, option }),
  cheer: () => connection.send({ t: 'cheer' }),
  bet: (slot, amount) => connection.send({ t: 'bet', slot, amount }),
  choose: (cls) => connection.send({ t: 'class', cls }),
  ready: (on) => connection.send({ t: 'ready', ready: on }),
  start: () => connection.send({ t: 'start' }),
  leave: () => { leaving = true; connection.send({ t: 'leave' }); },
  lobby: () => connection.send({ t: 'lobby' }),
  retry: () => connection.open(name),
  performance: (on) => { if (on) lowQuality(); },
  help: () => guide.open(),
}, name);
const touch = tier === 'mobile' ? new TouchControls(document.getElementById('hud')!, input, config.touch, ui.pauseHost) : null;
const autoAim = new AutoAim(config.touch);
if (startLow) tickPerformance();
mobileLayout(gfx, canvas, [camera, standCamera], config.mobile, document.getElementById('hud')!);
loadingDone();
guide.firstLaunch();

// The lists of open arenas and running fights stays fresh while one looks at it.
window.setInterval(() => {
  if (view !== 'menu') return;
  connection.send({ t: 'list' });
  connection.send({ t: 'fights' });
}, 2000);

const intent = newIntent();
const axis: Axis2 = { x: 0, y: 0 };
const ndc: Axis2 = { x: 0, y: 0 };
const ground = { x: 0, z: 0 };

function readIntent(): void {
  input.moveAxis(axis);
  intent.moveX = axis.x;
  intent.moveZ = -axis.y;
  input.ndc(ndc);
  const me = replica?.me;
  if (touch && me) {
    // No cursor under a finger: the nearest rival or the beast is aimed at.
    autoAim.begin(me.p.x, me.p.z, me.p.heading, intent.moveX, intent.moveZ);
    for (const other of replica!.peers) if (other !== me && other.alive) autoAim.offer(other.p.x, other.p.z);
    const foe = replica!.beast;
    if (foe && foe.action !== 'dead') autoAim.offer(foe.x, foe.z);
    autoAim.result(ground);
    intent.aimX = ground.x; intent.aimZ = ground.z;
  } else if (camera.groundPoint(ndc.x, ndc.y, ground)) { intent.aimX = ground.x; intent.aimZ = ground.z; }
  intent.attack = input.pressed('attack');
  intent.block = input.held('block');
  intent.dodge = input.pressed('dodge');
  intent.special = input.pressed('special');
  if (ui.paused) {
    intent.moveX = intent.moveZ = 0;
    intent.attack = intent.block = intent.dodge = intent.special = false;
  }
  if (override) Object.assign(intent, override);
}

const ownEffect = (type: FxType): void => {
  const p = replica!.me!.p;
  effects.event(type, p.x, p.z, 0);
  sound.play(type);
};

function arenaEffect(e: PackedEvent): void {
  const [type, who, by, x, z, value] = e;
  const r = replica!;
  if (type === 'out') {
    const nameOf = (slot: number): string => r.peers.find((p) => p.slot === slot)?.name ?? '';
    ui.kill(nameOf(who), by < 0 ? null : nameOf(by), performance.now() / 1000, by === BEAST_ID);
    sound.play('kill');
    return;
  }
  // The beast comes through its gate in a cloud of sand.
  if (type === 'roar' && who === BEAST_ID) effects.burst(x, z, 24);
  // The beast has its own voice; its kind is in the last snapshot (it stays there while the corpse lies).
  const kind = who === BEAST_ID ? r.beast?.kind : undefined;
  // A blow on someone else reads as a hit; on oneself as a hurt.
  const fx: FxType = type === 'hurt' && who !== r.slot ? 'hit' : type;
  effects.event(fx, x, z, value);
  if (!kind) { sound.play(fx); return; }
  // Its entry and its warning replace the Champion's roar and the gear noise; blows keep theirs.
  if (type === 'roar') sound.beast(kind, 'enter');
  else if (type === 'windup') sound.beast(kind, 'windup');
  else {
    sound.play(fx);
    if (type === 'hit') sound.beast(kind, 'hurt');
    else if (type === 'kill') sound.beast(kind, 'death');
  }
}

/** The beast, its gate's grille and the sand its blow throws up. */
function drawBeast(dt: number): void {
  const state = replica?.beast ?? null;
  beast.update(state, clock, dt);
  if (state?.action === 'attack' && beastAction === 'windup') {
    const reach = CFG.beasts.kinds[state.kind].strikeOffset;
    effects.burst(state.x + Math.sin(state.heading) * reach, state.z + Math.cos(state.heading) * reach, 20);
  }
  beastAction = state?.action ?? null;
  const k = 1 - Math.exp(-4 * dt);
  for (let i = 0; i < arena.gates.length; i++) {
    const open = state?.action === 'enter' && state.gate === i;
    const target = open ? ARENA.gates[i].openingHeight - 0.2 : 0;
    arena.gates[i].position.y += (target - arena.gates[i].position.y) * k;
  }
}

/** Test hook only: beasts and a gladiator posed side by side, seen by the combat camera. */
interface Stage { beasts: BeastState[]; gladiator: { x: number; z: number; heading: number; cls: ClassId } }
let staged: { views: BeastView[]; states: BeastState[]; hero: GladiatorView; p: Player } | null = null;

async function stage(s: Stage): Promise<void> {
  const views: BeastView[] = [];
  // One view each, with its own copy of the files.
  for (let i = 0; i < s.beasts.length; i++) views.push(new BeastView(gfx.scene, style, await loadBeasts(style)));
  const { x, z, heading, cls } = s.gladiator;
  const hero = new GladiatorView(gfx.scene, style, art.heroes, { classes: [cls], ring: ringOf(0), copy: true });
  const p = newPlayer(cls);
  p.x = p.px = x;
  p.z = p.pz = z;
  p.heading = heading;
  staged = { views, states: s.beasts, hero, p };
  camera.snap(0, 0);
  camera.setWide(false);
}

function update(dt: number): void {
  if (input.pressed('mute')) sound.toggleMute();
  if (view === 'fight' && input.pressed('pause')) ui.pause(!ui.paused);
  const now = performance.now() / 1000;
  let excitement = 20;
  if (replica) {
    if (view === 'fight') {
      readIntent();
      const msg = replica.input(intent);
      if (msg) {
        connection.send(msg);
        // A test's single press must not be repeated.
        if (override) override.attack = override.dodge = override.special = false;
      }
      if (replica.me) replica.drainOwn(ownEffect);
    }
    replica.drain(now, arenaEffect);
    const me = replica.me;
    effects.step(me?.p ?? nobody, dt);
    // Fallen in this fight: glide from where one fought to the stands' view.
    if (me && !me.alive && replica.ready && eye === camera && view === 'fight') {
      eye = standCamera;
      eye.snap(me.p.x, me.p.z);
      eye.setWide(false);
    }
    if (eye === standCamera) eye.step(0, 0, 0, 0, dt, 1);
    else if (me?.alive && replica.ready) camera.step(me.p.x, me.p.z, intent.aimX, intent.aimZ, dt, 0);
    else camera.step(0, 0, 0, 0, dt, 1);
    if (view === 'fight') excitement = eye === standCamera ? 20 + (80 * replica.crowd) / CFG.online.gauge.max : 45;
  } else camera.step(0, 0, 0, 0, dt, staged ? 0 : 1);
  sound.update(excitement, 'play');
  input.endStep();
}

let lastFrame = -1;
let clock = 0;
function render(alpha: number): void {
  const now = performance.now() / 1000;
  const dt = lastFrame < 0 ? 0 : Math.min(0.1, now - lastFrame);
  if (auto && view === 'fight' && lastFrame >= 0 && auto.sample(now - lastFrame)) lowQuality();
  lastFrame = now;
  clock += dt;
  eye.apply(replica ? alpha : 1);
  effects.applyShake(gfx.camera);
  if (replica?.ready) {
    replica.sample(now);
    for (const peer of replica.peers) {
      const v = shown[peer.slot];
      if (!v) continue;
      const own = peer === replica.me && peer.alive;
      v.update(peer.p, clock, own ? alpha : 1, own ? replica.offsetX : 0, own ? replica.offsetZ : 0);
      tags[peer.slot].place(v.x, v.z, peer.alive);
    }
    ui.update(replica, connection.ping, now);
  }
  if (touch) {
    const me = view === 'fight' ? replica?.me : null;
    touch.show(!!me?.alive && !ui.paused, !!me && !ui.paused);
    if (me) touch.special(me.cls, 1 - me.p.specialCooldown / CLASSES[me.cls].special.cooldown);
  }
  drawBeast(dt);
  if (staged) {
    for (let i = 0; i < staged.views.length; i++) staged.views[i].update(staged.states[i], 0, 0);
    staged.hero.update(staged.p, 0, 1);
  }
  // The stands in the arena rise with the cheers.
  arena.update(clock, !replica ? 0.2 : eye === standCamera ? 0.2 + (0.8 * replica.crowd) / CFG.online.gauge.max : 0.45, now);
  gfx.follow(eye.renderFocus);
  gfx.render();
}

if (testMode) {
  // Playwright drives the fight through this; the lobby is clicked like a player would.
  window.online = {
    get state() {
      return {
        view, link: connection.state, ping: connection.ping, room: room?.code ?? null, roomId: room?.id ?? null, you: room?.you ?? -1,
        watching, crowd: replica?.crowd ?? 0, vote: replica?.vote ?? null, beast: replica?.beast ?? null,
        camera: gfx.camera.position.toArray(),
        countdown: replica?.countdown ?? 0, correction: replica?.correction ?? 0,
        peers: replica?.peers.map((p) => ({ slot: p.slot, name: p.name, x: p.p.x, z: p.p.z, hp: p.hp, alive: p.alive, action: p.p.action })) ?? [],
      };
    },
    orders: (o) => { override = o; },
    cut: () => connection.cut(),
    feed: (msg) => onMessage(msg),
    stage,
    get beast() { return beast.shown; },
    get sounds() { return { unlocked: sound.unlocked, muted: sound.muted, counts: { ...sound.counts } }; },
    get staged() { return staged?.views.map((v) => v.shown) ?? []; },
  };
}

declare global {
  interface Window {
    online?: {
      readonly state: unknown;
      readonly beast: unknown;
      readonly sounds: { unlocked: boolean; muted: boolean; counts: Partial<Record<string, number>> };
      readonly staged: unknown;
      orders(o: Partial<Intent> | null): void;
      cut(): void;
      /** As if the server had sent it. */
      feed(msg: ServerMsg): void;
      stage(s: Stage): Promise<void>;
    };
  }
}

camera.snap(0, 0);
camera.setWide(true);
ui.show(view);
new FixedLoop({ update, render }).start();
