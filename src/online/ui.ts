// Screens and HUD of the online game. Player names only ever go through textContent.
import { t } from '../ui/hud';
import { performanceBox } from '../ui/settings';
import { CFG } from '../../shared/sim/data';
import { CLASS_IDS, type ClassId } from '../../shared/sim/weapons';
import type { VoteOption } from '../../shared/sim/vote';
import type { OpenRoom, Rank, ServerMsg } from '../../shared/net/protocol';
import { CODE_LENGTH, NAME_LENGTH } from '../../shared/net/protocol';
import type { LinkState } from '../net/connection';
import type { Replica } from '../net/replica';
import { Stands, STANDS_CSS, type StandsActions } from './stands';
import type { RunningFight } from '../../shared/net/protocol';

export type View = 'name' | 'menu' | 'room' | 'fight' | 'result';
export type RoomMsg = Extract<ServerMsg, { t: 'room' }>;

export interface UiActions extends StandsActions {
  watch(code: string): void;
  connect(name: string): void;
  create(): void;
  join(code: string): void;
  refresh(): void;
  choose(cls: ClassId): void;
  ready(on: boolean): void;
  start(): void;
  leave(): void;
  lobby(): void;
  retry(): void;
  performance(on: boolean): void;
}

export const ringOf = (slot: number): string => CFG.online.rings[slot] ?? '#ffffff';

const FEED_SECONDS = 6;
const ERROR_SECONDS = 4;

const CSS = `
#hud .screen{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;overflow:auto}
#hud .screen.dim{background:#140b06b0}
#hud .panel{display:flex;flex-direction:column;align-items:center;gap:8px;padding:18px 36px;min-width:440px;background:#1b100af0;border:3px solid #e8c870;border-radius:12px;pointer-events:auto}
#hud h1{margin:0;font-size:34px}
#hud p{margin:0}
#hud button{pointer-events:auto;cursor:pointer;font:700 16px system-ui,sans-serif;color:#fff;background:#6d2a1e;border:2px solid #e8c870;border-radius:6px;padding:8px 20px}
#hud button:hover{background:#8d3a28}
#hud button:disabled{opacity:.45;cursor:default}
#hud button[aria-pressed="true"]{background:#8d3a28;outline:3px solid #fff}
#hud input{pointer-events:auto;font:700 18px system-ui,sans-serif;padding:7px 10px;border-radius:6px;border:2px solid #e8c870;background:#fff;color:#222;text-align:center}
#hud .row{display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;max-width:760px}
#hud .code{font-size:40px;letter-spacing:8px;color:#e8c870;user-select:text;pointer-events:auto}
#hud .seat{display:flex;gap:10px;align-items:center;min-width:400px}
#hud .dot{width:16px;height:16px;border-radius:50%;flex:none}
#hud .box{position:absolute;background:#140b06c4;border:1px solid #e8c87055;border-radius:8px;padding:8px 10px}
#hud .bar{width:200px;height:12px;background:#000a;border:1px solid #fff6;border-radius:4px;overflow:hidden}
#hud .fill{height:100%;width:100%;transform-origin:left}
#hud .fighter{margin-bottom:6px}
#hud .fighter.out{opacity:.4}
#hud .big{position:absolute;top:30%;left:0;right:0;text-align:center;font-size:64px;text-shadow:0 2px 8px #000}
#hud td{padding:2px 12px;text-align:left}
#hud .error{color:#ffb0a0;min-height:1.3em}
#hud a{pointer-events:auto;color:#e8c870}
#hud .watchbar{left:12px;bottom:10px;display:none;flex-direction:column;gap:6px;align-items:center;max-width:260px;text-align:center;font-size:14px}
#hud .watchbar button{padding:4px 12px;font-size:14px}
${STANDS_CSS}`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, text = '', className = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (className) e.className = className;
  parent.appendChild(e);
  return e;
}

function button(parent: HTMLElement, id: string, text: string, run: () => void): HTMLButtonElement {
  const b = el('button', parent, text);
  b.dataset.id = id;
  b.addEventListener('click', () => { b.blur(); run(); });
  return b;
}

/** A text field whose keys the game must neither see nor cancel. */
function field(parent: HTMLElement, id: string, placeholder: string, max: number, enter: () => void): HTMLInputElement {
  const input = el('input', parent);
  input.dataset.id = id;
  input.placeholder = placeholder;
  input.maxLength = max;
  input.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') enter(); });
  return input;
}

export class OnlineUi {
  private readonly screens = {} as Record<View | 'pause' | 'link', HTMLElement>;
  private readonly cache = new Map<string, string>();
  private readonly lists = new Map<string, string>();
  private readonly errorLine: HTMLElement;
  private readonly rooms: HTMLElement;
  private readonly code: HTMLElement;
  private readonly seats: HTMLElement;
  private readonly classes: HTMLButtonElement[] = [];
  private readonly classInfo: HTMLElement;
  private readonly readyButton: HTMLButtonElement;
  private readonly startButton: HTMLButtonElement;
  private readonly waiting: HTMLElement;
  private readonly fighters: HTMLElement;
  private readonly bars: { row: HTMLElement; fill: HTMLElement; hp: HTMLElement }[] = [];
  private readonly alive: HTMLElement;
  private readonly ping: HTMLElement;
  private readonly feed: HTMLElement;
  private readonly own: HTMLElement;
  private readonly stamina: HTMLElement;
  private readonly special: HTMLElement;
  private readonly big: HTMLElement;
  private readonly ranking: HTMLElement;
  private readonly again: HTMLButtonElement;
  private readonly linkTitle: HTMLElement;
  private readonly retry: HTMLButtonElement;
  private readonly fights: HTMLElement;
  private readonly stands: Stands;
  private readonly watchBar: HTMLElement;
  private readonly watchText: HTMLElement;
  private readonly leaveButtons: HTMLButtonElement[] = [];
  private readonly nextFight: HTMLElement;
  private errorTimer = 0;
  /** Code of the room being watched, '' for a gladiator. */
  private watched = '';
  private ready = false;

  constructor(root: HTMLElement, private readonly actions: UiActions, name: string) {
    el('style', root, CSS);
    const screen = (id: View | 'pause' | 'link', dim = true): HTMLElement => {
      const s = el('div', root, '', dim ? 'screen dim' : 'screen');
      s.dataset.screen = id;
      this.screens[id] = s;
      return s;
    };

    const nameBox = el('div', screen('name'), '', 'panel');
    el('h1', nameBox, t('online.title'));
    const connect = (): void => actions.connect(nameInput.value);
    const nameInput = field(nameBox, 'name', t('online.name'), NAME_LENGTH, connect);
    nameInput.value = name;
    button(nameBox, 'connect', t('online.connect'), connect);
    nameBox.appendChild(performanceBox(t('settings.performance'), (on) => actions.performance(on)));
    el('a', nameBox, t('online.solo')).setAttribute('href', './index.html');

    const menu = el('div', screen('menu'), '', 'panel');
    el('h1', menu, t('online.title'));
    button(menu, 'create', t('online.create'), () => actions.create());
    const joinRow = el('div', menu, '', 'row');
    const join = (): void => actions.join(codeInput.value);
    const codeInput = field(joinRow, 'code', t('online.code'), CODE_LENGTH, join);
    button(joinRow, 'join', t('online.join'), join);
    el('p', menu, t('online.open'));
    this.rooms = el('div', menu);
    el('p', menu, t('online.fights'));
    this.fights = el('div', menu);
    this.fights.dataset.id = 'fights';
    button(menu, 'refresh', t('online.refresh'), () => actions.refresh());

    const room = el('div', screen('room'), '', 'panel');
    el('p', room, t('online.roomCode'));
    this.code = el('div', room, '', 'code');
    this.code.dataset.id = 'roomCode';
    this.seats = el('div', room);
    const choice = el('div', room, '', 'row');
    for (const id of CLASS_IDS) this.classes.push(button(choice, `class-${id}`, t(`class.${id}.name`), () => actions.choose(id)));
    this.classInfo = el('div', room);
    this.classInfo.style.cssText = 'max-width:640px;font-size:13px;opacity:.85';
    const go = el('div', room, '', 'row');
    this.readyButton = button(go, 'ready', t('online.ready'), () => actions.ready(!this.ready));
    this.startButton = button(go, 'start', t('online.start'), () => actions.start());
    button(go, 'leave', t('online.leave'), () => actions.leave());
    this.waiting = el('p', room);

    const fight = screen('fight', false);
    this.fighters = el('div', fight, '', 'box');
    this.fighters.style.cssText = 'left:12px;top:10px;text-align:left';
    const top = el('div', fight, '', 'box');
    top.style.cssText = 'right:12px;top:10px;text-align:right;min-width:230px';
    this.alive = el('div', top);
    this.alive.dataset.id = 'alive';
    this.ping = el('small', top);
    this.ping.dataset.id = 'ping';
    this.feed = el('div', top);
    this.feed.dataset.id = 'feed';
    this.own = el('div', fight, '', 'box');
    this.own.style.cssText = 'left:12px;bottom:12px;text-align:left';
    el('div', this.own, t('hud.stamina'));
    const bar = el('div', this.own, '', 'bar');
    this.stamina = el('div', bar, '', 'fill');
    this.stamina.style.background = '#3f9a5a';
    this.special = el('div', this.own);
    this.big = el('div', fight, '', 'big');

    this.stands = new Stands(fight, actions);
    this.watchBar = el('div', fight, '', 'box watchbar');
    this.watchText = el('span', this.watchBar);
    this.watchText.dataset.id = 'watching';
    button(this.watchBar, 'stop', t('online.stopWatching'), () => actions.leave());

    const result = el('div', screen('result'), '', 'panel');
    el('h1', result, t('online.result'));
    this.ranking = el('table', result);
    this.ranking.dataset.id = 'ranking';
    const after = el('div', result, '', 'row');
    this.again = button(after, 'again', t('online.again'), () => actions.lobby());
    this.leaveButtons.push(button(after, 'quit', t('online.leave'), () => actions.leave()));
    this.nextFight = el('p', result, t('online.nextFight'));

    const pause = el('div', screen('pause'), '', 'panel');
    el('h1', pause, t('online.menu'));
    el('p', pause, t('online.noPause'));
    pause.appendChild(performanceBox(t('settings.performance'), (on) => actions.performance(on)));
    button(pause, 'resume', t('pause.resume'), () => this.pause(false));
    this.leaveButtons.push(button(pause, 'abandon', t('online.leave'), () => { this.pause(false); actions.leave(); }));

    const link = el('div', screen('link'), '', 'panel');
    this.linkTitle = el('h1', link);
    this.retry = button(link, 'retry', t('online.retry'), () => actions.retry());

    this.errorLine = el('div', root, '', 'error');
    this.errorLine.style.cssText = 'position:absolute;left:0;right:0;top:56px;text-align:center';
    this.errorLine.dataset.id = 'error';
  }

  show(view: View): void {
    for (const id of ['name', 'menu', 'room', 'fight', 'result'] as const) {
      // The arena stays on screen behind the result.
      this.screens[id].style.display = id === view || (id === 'fight' && view === 'result') ? 'flex' : 'none';
    }
    this.pause(false);
    this.error('');
    if (view === 'result') this.stands.hide();
    this.watchBar.style.display = view === 'fight' && this.watched ? 'flex' : 'none';
  }

  pause(on: boolean): void { this.screens.pause.style.display = on ? 'flex' : 'none'; }
  get paused(): boolean { return this.screens.pause.style.display === 'flex'; }

  link(state: LinkState): void {
    const down = state === 'lost' || state === 'reconnecting' || state === 'connecting';
    this.screens.link.style.display = down ? 'flex' : 'none';
    this.linkTitle.textContent = down ? t(`online.link.${state}`) : '';
    this.retry.style.display = state === 'lost' ? '' : 'none';
  }

  error(text: string): void {
    this.errorLine.textContent = text;
    window.clearTimeout(this.errorTimer);
    if (text) this.errorTimer = window.setTimeout(() => { this.errorLine.textContent = ''; }, ERROR_SECONDS * 1000);
  }

  /** The fights one can watch. */
  runningFights(fights: RunningFight[]): void {
    if (!this.changed('fights', JSON.stringify(fights))) return;
    this.fights.replaceChildren();
    if (fights.length === 0) el('small', this.fights, t('online.noFights'));
    for (const f of fights) {
      const row = el('div', this.fights, '', 'row');
      el('span', row, t('online.fightLine', { host: f.host, alive: f.alive, n: f.spectators }));
      button(row, `watch-${f.code}`, t('online.watch'), () => this.actions.watch(f.code));
    }
  }

  voted(ballot: number, option: VoteOption): void { this.stands.voted(ballot, option); }
  alreadyVoted(): void { this.stands.alreadyVoted(); }

  openRooms(rooms: OpenRoom[]): void {
    // The list is asked for again and again: rebuilding it unchanged would pull buttons from under the mouse.
    if (!this.changed('rooms', JSON.stringify(rooms))) return;
    this.rooms.replaceChildren();
    if (rooms.length === 0) el('small', this.rooms, t('online.none'));
    for (const r of rooms) {
      const row = el('div', this.rooms, '', 'row');
      el('span', row, t('online.roomLine', { host: r.host, n: r.players, max: CFG.online.maxPlayers }));
      button(row, `join-${r.code}`, t('online.join'), () => this.actions.join(r.code));
    }
  }

  room(m: RoomMsg): void {
    this.code.textContent = m.code;
    this.seats.replaceChildren();
    for (let slot = 0; slot < CFG.online.maxPlayers; slot++) {
      const p = m.players.find((x) => x.slot === slot);
      const row = el('div', this.seats, '', 'seat');
      el('span', row, '', 'dot').style.background = ringOf(slot);
      if (!p) { el('span', row, t('online.empty')).style.opacity = '.5'; continue; }
      const state = !p.connected ? t('online.away') : slot === m.host ? t('online.host') : p.ready ? t('online.isReady') : t('online.notReadyYet');
      el('span', row, `${p.name}${slot === m.you ? ` ${t('online.you')}` : ''} · ${t(`class.${p.cls}.name`)} · ${state}`);
    }
    const me = m.players.find((x) => x.slot === m.you);
    const host = m.you === m.host;
    this.ready = me?.ready ?? false;
    this.classes.forEach((b, i) => b.setAttribute('aria-pressed', String(CLASS_IDS[i] === me?.cls)));
    this.classInfo.textContent = me ? ['desc', 'attack', 'block', 'special'].map((k) => t(`class.${me.cls}.${k}`)).join(' · ') : '';
    this.readyButton.style.display = host ? 'none' : '';
    this.readyButton.setAttribute('aria-pressed', String(this.ready));
    this.startButton.style.display = host ? '' : 'none';
    const enough = m.players.filter((x) => x.connected).length >= CFG.online.minPlayers;
    const allReady = m.players.every((x) => x.slot === m.host || x.ready);
    this.startButton.disabled = !enough || !allReady;
    this.waiting.textContent = !enough ? t('online.needPlayers', { n: CFG.online.minPlayers }) : !allReady ? t('online.needReady') : host ? '' : t('online.waitHost');
    this.again.style.display = host ? '' : 'none';
  }

  /** `watched`: the code of the room, for a spectator. */
  matchStart(replica: Replica, watched = ''): void {
    this.watched = watched;
    this.stands.reset();
    this.own.style.display = 'none';
    this.alive.textContent = this.big.textContent = '';
    // Until the first picture of the fight (a room back in its lobby sends none).
    this.watchText.textContent = watched ? t('online.nextFight') : '';
    for (const b of this.leaveButtons) b.textContent = t(watched ? 'online.stopWatching' : 'online.leave');
    this.nextFight.style.display = watched ? '' : 'none';
    if (watched) this.again.style.display = 'none';
    this.fighters.replaceChildren();
    this.bars.length = 0;
    this.feed.replaceChildren();
    this.cache.clear();
    for (const peer of replica.peers) {
      const row = el('div', this.fighters, '', 'fighter');
      const head = el('div', row, '', 'row');
      head.style.justifyContent = 'flex-start';
      el('span', head, '', 'dot').style.background = ringOf(peer.slot);
      el('span', head, peer.slot === replica.slot ? `${peer.name} ${t('online.you')}` : peer.name);
      const hp = el('small', head);
      const bar = el('div', row, '', 'bar');
      const fill = el('div', bar, '', 'fill');
      fill.style.background = ringOf(peer.slot);
      this.bars.push({ row, fill, hp });
    }
  }

  private changed(key: string, value: string): boolean {
    if (this.lists.get(key) === value) return false;
    this.lists.set(key, value);
    return true;
  }

  private set(key: string, value: string, apply: (v: string) => void): void {
    if (this.cache.get(key) === value) return;
    this.cache.set(key, value);
    apply(value);
  }

  update(replica: Replica, ping: number, now: number): void {
    let alive = 0;
    replica.peers.forEach((peer, i) => {
      if (peer.alive) alive++;
      const bar = this.bars[i];
      if (!bar) return;
      this.set(`hp${i}`, String(Math.max(0, peer.hp)), (v) => {
        bar.hp.textContent = v;
        bar.fill.style.transform = `scaleX(${Math.min(1, Number(v) / CFG.player.maxHp)})`;
        bar.row.classList.toggle('out', Number(v) <= 0);
      });
    });
    const left = Math.ceil(replica.timeLeft);
    const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    this.set('alive', `${t('online.left', { n: alive })} · ${t('online.time', { time: clock })}`, (v) => { this.alive.textContent = v; });
    this.set('ping', t('online.ping', { n: ping < 0 ? '…' : ping }), (v) => { this.ping.textContent = v; });
    const me = replica.me;
    this.own.style.display = me?.alive ? '' : 'none';
    if (me) {
      this.set('st', String(Math.round(me.p.stamina)), (v) => { this.stamina.style.transform = `scaleX(${Math.max(0, Number(v) / CFG.stamina.max)})`; });
      const cd = Math.ceil(me.p.specialCooldown);
      const spec = `${t('hud.specialKey')} · ${t(`class.${me.cls}.specialName`)}${cd > 0 ? ` (${cd} s)` : ''}`;
      this.set('special', spec, (v) => { this.special.textContent = v; });
    }
    this.set('big', replica.ready && replica.countdown > 0 ? String(Math.ceil(replica.countdown)) : left === 0 ? t('online.timeUp') : '', (v) => { this.big.textContent = v; });
    if (this.watched) this.set('watch', t('online.watching', { code: this.watched }), (v) => { this.watchText.textContent = v; });
    // The living fight; only the stands vote and cheer.
    if (me?.alive || this.screens.result.style.display === 'flex') this.stands.hide();
    else this.stands.update(replica.vote, replica.crowd, replica.beast, t(me ? 'online.eliminated' : 'online.spectatorHint'));
    for (const line of [...this.feed.children] as HTMLElement[]) if (Number(line.dataset.until) < now) line.remove();
  }

  kill(victim: string, by: string | null, now: number, beast = false): void {
    const text = beast ? t('online.killedByBeast', { victim }) : by === null ? t('online.fell', { victim }) : t('online.killed', { by, victim });
    const line = el('div', this.feed, text);
    line.dataset.until = String(now + FEED_SECONDS);
  }

  result(ranking: Rank[], you: number): void {
    this.ranking.replaceChildren();
    for (const r of ranking) {
      const tr = el('tr', this.ranking);
      el('td', tr, String(r.place));
      const name = el('td', tr);
      const dot = el('span', name, '', 'dot');
      dot.style.cssText = `display:inline-block;margin-right:8px;background:${ringOf(r.slot)}`;
      el('span', name, r.slot === you ? `${r.name} ${t('online.you')}` : r.name);
      el('td', tr, t(`class.${r.cls}.name`));
      el('td', tr, t('online.stats', { kills: r.kills, dealt: r.dealt }));
    }
  }
}
