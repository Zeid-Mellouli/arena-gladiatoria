// Screens and HUD of the online game. Player names only ever go through textContent.
import { applyTexts, onLang, say, t, type Vars } from '../i18n';
import { languageSwitch } from '../ui/lang';
import { performanceBox } from '../ui/settings';
import { helpButton } from '../ui/guide';
import { CFG } from '../../shared/sim/data';
import { CLASS_IDS, type ClassId } from '../../shared/sim/weapons';
import type { VoteOption } from '../../shared/sim/vote';
import type { OpenRoom, Rank, ServerMsg } from '../../shared/net/protocol';
import { CODE_ALPHABET, CODE_LENGTH, NAME_LENGTH } from '../../shared/net/protocol';
import type { LinkState } from '../net/connection';
import type { Replica } from '../net/replica';
import { Stands, STANDS_CSS, type StandsActions } from './stands';
import type { WatchRoom } from '../../shared/net/protocol';
import { Bets, BETS_CSS, type BetsMsg } from './bets';

/** 'stand': a spectator waiting in a room's lobby. */
export type View = 'name' | 'menu' | 'room' | 'stand' | 'fight' | 'result';
const VIEWS = ['name', 'menu', 'room', 'stand', 'fight', 'result'] as const;
export type WatchingMsg = Extract<ServerMsg, { t: 'watching' }>;
export type RoomMsg = Extract<ServerMsg, { t: 'room' }>;

export interface UiActions extends StandsActions {
  watch(id: string): void;
  /** A public room of the list. */
  joinRoom(id: string): void;
  connect(name: string): void;
  create(hidden: boolean): void;
  join(code: string): void;
  refresh(): void;
  choose(cls: ClassId): void;
  ready(on: boolean): void;
  start(): void;
  leave(): void;
  lobby(): void;
  retry(): void;
  performance(on: boolean): void;
  help(): void;
  bet(slot: number, amount: number): void;
}

export const ringOf = (slot: number): string => CFG.online.rings[slot] ?? '#ffffff';

const FEED_SECONDS = 6;
const ERROR_SECONDS = 4;

const CSS = `
#hud .screen{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:safe center;gap:10px;text-align:center;overflow:auto}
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
#hud .toast{position:absolute;left:50%;top:12px;transform:translateX(-50%);width:max-content;max-width:70%;z-index:1}
#hud .toast:not(:empty){background:#1b100af0;border:1px solid #ffb0a0;border-radius:6px;padding:3px 12px}
#hud .list{display:flex;flex-direction:column;gap:4px;max-height:92px;overflow:auto;pointer-events:auto;padding:3px 6px}
#hud .list button{padding:3px 12px;font-size:14px}
#hud .heading{color:#e8c870;margin-top:4px}
#hud .hint{font-size:14px;opacity:.85}
#hud .lock{display:inline-flex;color:#e8c870;vertical-align:-2px}
#hud a{pointer-events:auto;color:#e8c870}
#hud .stage{position:absolute;inset:0}
#hud .col{position:absolute;top:10px;bottom:10px;display:flex;flex-direction:column;gap:6px}
#hud .col .box{position:static;flex:none}
#hud .col.left{left:12px;align-items:flex-start;justify-content:space-between}
#hud .col.right{right:12px;align-items:flex-end;z-index:1}
#hud .watchbar{display:none;flex-direction:column;gap:6px;align-items:center;max-width:200px;text-align:center;font-size:14px}
#hud .watchbar button{min-height:44px;padding:4px 12px;font-size:14px}
${STANDS_CSS}${BETS_CSS}
/* Narrower than the stands' panel plus the left column: the panel keeps to the right of it. */
@media (max-width:1240px){
#hud .stands{left:auto;right:10px;transform:none;width:min(660px,calc(100% - 266px))}
}
@media (max-height:520px){
#hud .col.left .bar{width:128px;height:7px}
#hud .col.left .fighter{margin-bottom:2px;font-size:13px}
#hud .watchbar{max-width:128px;font-size:12px}
#hud .col.right>.box{font-size:13px;padding:3px 8px}
#hud .stands{width:min(660px,calc(100% - 184px));font-size:13px}
#hud .col.right .bets{width:250px;max-height:calc(100vh - 195px)}
}`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, text = '', className = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (className) e.className = className;
  parent.appendChild(e);
  return e;
}

/** An element whose text follows the language. Player names go in `vars`, shown as plain text. */
function line<K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, key: string, vars?: Vars): HTMLElementTagNameMap[K] {
  const e = el(tag, parent);
  say(e, key, vars);
  return e;
}

function button(parent: HTMLElement, id: string, key: string, run: () => void): HTMLButtonElement {
  const b = line('button', parent, key);
  b.dataset.id = id;
  b.addEventListener('click', () => { b.blur(); run(); });
  return b;
}

/** A padlock drawn here; its meaning is read out through the label. */
function lock(parent: HTMLElement): void {
  const icon = el('span', parent, '', 'lock');
  icon.setAttribute('role', 'img');
  icon.dataset.i18nLabel = 'online.lock';
  icon.setAttribute('aria-label', t('online.lock'));
  icon.innerHTML = '<svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true">'
    + '<path d="M4 8V5.5a4 4 0 0 1 8 0V8" fill="none" stroke="currentColor" stroke-width="2.2"/>'
    + '<rect x="1.5" y="8" width="13" height="9" rx="2" fill="currentColor"/><circle cx="8" cy="12.5" r="1.7" fill="#1b100a"/></svg>';
}

/** A text field whose keys the game must neither see nor cancel. */
function field(parent: HTMLElement, id: string, key: string, max: number, enter: () => void): HTMLInputElement {
  const input = el('input', parent);
  input.dataset.id = id;
  input.dataset.i18nPlaceholder = key;
  input.placeholder = t(key);
  input.maxLength = max;
  input.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') enter(); });
  return input;
}

export class OnlineUi {
  private readonly screens = {} as Record<View | 'code' | 'pause' | 'link', HTMLElement>;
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
  private readonly bets: Bets;
  /** Where the betting panel sits, by view. */
  private readonly betSlots: Partial<Record<View, HTMLElement>> = {};
  private readonly watchBar: HTMLElement;
  private readonly watchText: HTMLElement;
  private readonly leaveButtons: HTMLButtonElement[] = [];
  private readonly nextFight: HTMLElement;
  private readonly langs = languageSwitch();
  private readonly roomKind: HTMLElement;
  private readonly standRoom: HTMLElement;
  private readonly standPlayers: HTMLElement;
  private readonly promptTitle: HTMLElement;
  private readonly promptInput: HTMLInputElement;
  private readonly promptError: HTMLElement;
  private errorTimer = 0;
  /** The fight's top right panel: the touch pause button goes in it. */
  readonly pauseHost: HTMLElement;
  /** The next room to create. */
  private hidden = false;
  /** Host of the room being watched, '' for a gladiator. */
  private watched = '';
  private ready = false;

  constructor(root: HTMLElement, private readonly actions: UiActions, name: string) {
    el('style', root, CSS);
    const screen = (id: View | 'code' | 'pause' | 'link', dim = true): HTMLElement => {
      const s = el('div', root, '', dim ? 'screen dim' : 'screen');
      s.dataset.screen = id;
      this.screens[id] = s;
      return s;
    };

    const nameBox = el('div', screen('name'), '', 'panel');
    line('h1', nameBox, 'online.title');
    const connect = (): void => actions.connect(nameInput.value);
    const nameInput = field(nameBox, 'name', 'online.name', NAME_LENGTH, connect);
    nameInput.value = name;
    button(nameBox, 'connect', 'online.connect', connect);
    nameBox.appendChild(performanceBox((on) => actions.performance(on)));
    line('a', nameBox, 'online.solo').setAttribute('href', './index.html');

    const menu = el('div', screen('menu'), '', 'panel');
    line('h1', menu, 'online.title');
    line('p', menu, 'online.visibility');
    const kinds = el('div', menu, '', 'row');
    const choices = [button(kinds, 'public', 'online.public', () => visibility(false)), button(kinds, 'private', 'online.private', () => visibility(true))];
    const hint = el('p', menu, '', 'hint');
    hint.dataset.id = 'visibilityHint';
    const visibility = (hidden: boolean): void => {
      this.hidden = hidden;
      choices.forEach((b, i) => b.setAttribute('aria-pressed', String((i === 1) === hidden)));
      say(hint, hidden ? 'online.privateHint' : 'online.publicHint');
    };
    visibility(false);
    button(menu, 'create', 'online.create', () => actions.create(this.hidden));
    line('p', menu, 'online.haveCode').className = 'heading';
    const joinRow = el('div', menu, '', 'row');
    const join = (): void => this.joinByCode(codeInput.value);
    const codeInput = field(joinRow, 'code', 'online.code', CODE_LENGTH, join);
    button(joinRow, 'join', 'online.join', join);
    line('p', menu, 'online.open').className = 'heading';
    this.rooms = el('div', menu, '', 'list');
    this.rooms.dataset.id = 'rooms';
    line('p', menu, 'online.fights').className = 'heading';
    this.fights = el('div', menu, '', 'list');
    this.fights.dataset.id = 'fights';
    button(menu, 'refresh', 'online.refresh', () => actions.refresh());

    // A private room of the list asks for its code, over the menu.
    const prompt = el('div', screen('code'), '', 'panel');
    prompt.setAttribute('role', 'dialog');
    prompt.setAttribute('aria-modal', 'true');
    this.promptTitle = el('h1', prompt);
    line('p', prompt, 'online.codeHint', { n: CODE_LENGTH });
    const enter = (): void => this.joinByCode(this.promptInput.value);
    this.promptInput = field(prompt, 'privateCode', 'online.code', CODE_LENGTH, enter);
    this.promptError = el('p', prompt, '', 'error');
    this.promptError.dataset.id = 'privateError';
    this.promptError.setAttribute('role', 'alert');
    const answers = el('div', prompt, '', 'row');
    button(answers, 'privateJoin', 'online.join', enter);
    button(answers, 'privateCancel', 'online.cancel', () => this.closePrompt());
    prompt.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') this.closePrompt(); });
    this.promptInput.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') this.closePrompt(); });

    const room = el('div', screen('room'), '', 'panel');
    this.roomKind = el('p', room, '', 'row');
    this.roomKind.dataset.id = 'roomKind';
    this.code = el('div', room, '', 'code');
    this.code.dataset.id = 'roomCode';
    this.seats = el('div', room);
    const choice = el('div', room, '', 'row');
    for (const id of CLASS_IDS) this.classes.push(button(choice, `class-${id}`, `class.${id}.name`, () => actions.choose(id)));
    this.classInfo = el('div', room);
    this.classInfo.style.cssText = 'max-width:640px;font-size:13px;opacity:.85';
    const go = el('div', room, '', 'row');
    this.readyButton = button(go, 'ready', 'online.ready', () => actions.ready(!this.ready));
    this.startButton = button(go, 'start', 'online.start', () => actions.start());
    button(go, 'leave', 'online.leave', () => actions.leave());
    this.waiting = el('p', room);

    const stand = el('div', screen('stand'), '', 'panel');
    line('h1', stand, 'online.standTitle');
    this.standRoom = el('p', stand, '', 'row');
    this.standPlayers = el('div', stand);
    this.standPlayers.dataset.id = 'standPlayers';
    line('p', stand, 'online.standWait');
    this.betSlots.stand = el('div', stand);
    this.betSlots.stand.style.display = 'contents';
    button(stand, 'standLeave', 'online.stopWatching', () => actions.leave());

    const fight = screen('fight', false);
    // Same box as the screen; narrow portrait screens lay its panels out as a grid (styles.css).
    const stage = el('div', fight, '', 'stage');
    const left = el('div', stage, '', 'col left');
    const right = el('div', stage, '', 'col right');
    this.betSlots.fight = right;
    this.bets = new Bets(ringOf, (slot, amount) => actions.bet(slot, amount));
    right.appendChild(this.bets.root);
    this.fighters = el('div', left, '', 'box');
    this.fighters.style.textAlign = 'left';
    this.fighters.dataset.id = 'fighters';
    const top = el('div', right, '', 'box');
    right.prepend(top);
    top.style.cssText = 'text-align:right;min-width:230px';
    this.pauseHost = top;
    this.alive = el('div', top);
    this.alive.dataset.id = 'alive';
    this.ping = el('small', top);
    this.ping.dataset.id = 'ping';
    this.feed = el('div', top);
    this.feed.dataset.id = 'feed';
    this.own = el('div', stage, '', 'box own');
    this.own.style.cssText = 'left:12px;bottom:12px;text-align:left';
    line('div', this.own, 'hud.stamina');
    const bar = el('div', this.own, '', 'bar');
    this.stamina = el('div', bar, '', 'fill');
    this.stamina.style.background = '#3f9a5a';
    this.special = el('div', this.own, '', 'own-special');
    this.big = el('div', stage, '', 'big');

    this.stands = new Stands(stage, actions);
    this.watchBar = el('div', left, '', 'box watchbar');
    this.watchText = el('span', this.watchBar);
    this.watchText.dataset.id = 'watching';
    button(this.watchBar, 'stop', 'online.stopWatching', () => actions.leave());

    const result = el('div', screen('result'), '', 'panel');
    line('h1', result, 'online.result');
    this.betSlots.result = el('div', result);
    this.betSlots.result.style.display = 'contents';
    this.ranking = el('table', result);
    this.ranking.dataset.id = 'ranking';
    const after = el('div', result, '', 'row');
    this.again = button(after, 'again', 'online.again', () => actions.lobby());
    this.leaveButtons.push(button(after, 'quit', 'online.leave', () => actions.leave()));
    this.nextFight = line('p', result, 'online.nextFight');

    const pause = el('div', screen('pause'), '', 'panel helped');
    pause.appendChild(helpButton(() => actions.help()));
    line('h1', pause, 'online.menu');
    line('p', pause, 'online.noPause');
    pause.appendChild(performanceBox((on) => actions.performance(on)));
    button(pause, 'resume', 'pause.resume', () => this.pause(false));
    this.leaveButtons.push(button(pause, 'abandon', 'online.leave', () => { this.pause(false); actions.leave(); }));

    const link = el('div', screen('link'), '', 'panel');
    this.linkTitle = el('h1', link);
    this.retry = button(link, 'retry', 'online.retry', () => actions.retry());

    this.errorLine = el('div', root, '', 'error toast');
    this.errorLine.dataset.id = 'error';
    this.langs.prepend(helpButton(() => actions.help()));
    root.appendChild(this.langs);
    // No reload: the connection and the room stay; per-frame lines are written again by update().
    onLang(() => { applyTexts(root); this.cache.clear(); this.stands.repaint(); this.bets.render(); });
  }

  show(view: View): void {
    this.closePrompt();
    // The secret stays no longer than the seat.
    if (view !== 'room' && view !== 'fight' && view !== 'result') this.code.textContent = '';
    for (const id of VIEWS) {
      // The arena stays on screen behind the result.
      this.screens[id].style.display = id === view || (id === 'fight' && view === 'result') ? 'flex' : 'none';
    }
    this.pause(false);
    this.error('');
    // The switch belongs to the menus and the lobby, not over the fight.
    this.langs.style.display = view === 'fight' || view === 'result' ? 'none' : 'flex';
    if (view === 'result') this.stands.hide();
    const betSlot = this.betSlots[view];
    if (betSlot) betSlot.appendChild(this.bets.root);
    else this.bets.reset();
    this.watchBar.style.display = view === 'fight' && this.watched ? 'flex' : 'none';
  }

  pause(on: boolean): void { this.screens.pause.style.display = on ? 'flex' : 'none'; }
  get paused(): boolean { return this.screens.pause.style.display === 'flex'; }

  link(state: LinkState): void {
    const down = state === 'lost' || state === 'reconnecting' || state === 'connecting';
    this.screens.link.style.display = down ? 'flex' : 'none';
    say(this.linkTitle, down ? `online.link.${state}` : '');
    this.retry.style.display = state === 'lost' ? '' : 'none';
  }

  /** An empty key clears the line. While the code is asked for, the error shows next to it. */
  error(key: string, vars?: Vars): void {
    const target = this.screens.code.style.display === 'flex' ? this.promptError : this.errorLine;
    say(target, key, vars);
    window.clearTimeout(this.errorTimer);
    if (key) this.errorTimer = window.setTimeout(() => say(target, ''), ERROR_SECONDS * 1000);
  }

  private joinByCode(raw: string): void {
    const code = raw.trim().toUpperCase();
    // The server ignores a malformed code without a word: say it here.
    if (code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c))) this.actions.join(code);
    else this.error('online.badCode', { n: CODE_LENGTH });
  }

  private askCode(host: string): void {
    say(this.promptTitle, 'online.codeTitle', { host });
    this.promptInput.value = '';
    say(this.promptError, '');
    this.screens.code.style.display = 'flex';
    this.screens.menu.inert = true;
    this.promptInput.focus();
  }

  private closePrompt(): void {
    this.screens.code.style.display = 'none';
    this.screens.menu.inert = false;
  }

  /** The lobby of a watched room: who is there. It never receives the code. */
  standLobby(m: WatchingMsg): void {
    this.standRoom.replaceChildren();
    if (m.private) lock(this.standRoom);
    line('span', this.standRoom, 'online.standRoom', { host: m.host });
    this.standPlayers.replaceChildren();
    for (const p of m.players) {
      const row = el('div', this.standPlayers, '', 'seat');
      el('span', row, '', 'dot').style.background = ringOf(p.slot);
      const text = el('span', row);
      el('span', text, p.name);
      text.append(' · ');
      line('span', text, `class.${p.cls}.name`);
    }
  }

  /** Every room can be watched, without its code. */
  runningFights(rooms: WatchRoom[]): void {
    if (!this.changed('fights', JSON.stringify(rooms))) return;
    this.fights.replaceChildren();
    if (rooms.length === 0) line('small', this.fights, 'online.noFights');
    for (const f of rooms) {
      const row = el('div', this.fights, '', 'row');
      if (f.private) lock(row);
      const key = f.phase === 'lobby' ? 'online.lobbyLine' : f.phase === 'fight' ? 'online.fightLine' : 'online.overLine';
      line('span', row, key, { host: f.host, players: f.players, alive: f.alive, n: f.spectators });
      button(row, `watch-${f.id}`, 'online.watch', () => this.actions.watch(f.id));
    }
  }

  betting(msg: BetsMsg): void { this.bets.update(msg); }
  betRefused(): void { this.bets.refused(); }

  voted(ballot: number, option: VoteOption): void { this.stands.voted(ballot, option); }
  alreadyVoted(): void { this.stands.alreadyVoted(); }

  openRooms(rooms: OpenRoom[]): void {
    // The list is asked for again and again: rebuilding it unchanged would pull buttons from under the mouse.
    if (!this.changed('rooms', JSON.stringify(rooms))) return;
    this.rooms.replaceChildren();
    if (rooms.length === 0) line('small', this.rooms, 'online.none');
    for (const r of rooms) {
      const row = el('div', this.rooms, '', 'row');
      if (r.private) lock(row);
      line('span', row, 'online.roomLine', { host: r.host, n: r.players, max: CFG.online.maxPlayers });
      button(row, `join-${r.id}`, 'online.join', () => (r.private ? this.askCode(r.host) : this.actions.joinRoom(r.id)));
    }
  }

  room(m: RoomMsg): void {
    this.code.textContent = m.code;
    this.roomKind.replaceChildren();
    if (m.private) lock(this.roomKind);
    line('span', this.roomKind, m.private ? 'online.roomCodePrivate' : 'online.roomCodePublic');
    this.seats.replaceChildren();
    for (let slot = 0; slot < CFG.online.maxPlayers; slot++) {
      const p = m.players.find((x) => x.slot === slot);
      const row = el('div', this.seats, '', 'seat');
      el('span', row, '', 'dot').style.background = ringOf(slot);
      if (!p) { line('span', row, 'online.empty').style.opacity = '.5'; continue; }
      const state = !p.connected ? 'online.away' : slot === m.host ? 'online.host' : p.ready ? 'online.isReady' : 'online.notReadyYet';
      const text = el('span', row);
      el('span', text, p.name);
      if (slot === m.you) { text.append(' '); line('span', text, 'online.you'); }
      text.append(' · ');
      line('span', text, `class.${p.cls}.name`);
      text.append(' · ');
      line('span', text, state);
    }
    const me = m.players.find((x) => x.slot === m.you);
    const host = m.you === m.host;
    this.ready = me?.ready ?? false;
    this.classes.forEach((b, i) => b.setAttribute('aria-pressed', String(CLASS_IDS[i] === me?.cls)));
    this.classInfo.replaceChildren();
    if (me) ['desc', 'attack', 'block', 'special'].forEach((k, i) => {
      if (i) this.classInfo.append(' · ');
      line('span', this.classInfo, `class.${me.cls}.${k}`);
    });
    this.readyButton.style.display = host ? 'none' : '';
    this.readyButton.setAttribute('aria-pressed', String(this.ready));
    this.startButton.style.display = host ? '' : 'none';
    const enough = m.players.filter((x) => x.connected).length >= CFG.online.minPlayers;
    const allReady = m.players.every((x) => x.slot === m.host || x.ready);
    this.startButton.disabled = !enough || !allReady;
    say(this.waiting, !enough ? 'online.needPlayers' : !allReady ? 'online.needReady' : host ? '' : 'online.waitHost', { n: CFG.online.minPlayers });
    this.again.style.display = host ? '' : 'none';
  }

  /** `watched`: the name of the room's host, for a spectator. */
  matchStart(replica: Replica, watched = ''): void {
    this.watched = watched;
    this.stands.reset();
    this.bets.reset();
    this.bets.fighters(replica.peers);
    this.own.style.display = 'none';
    this.alive.textContent = this.big.textContent = '';
    // Until the first picture of the fight (a room back in its lobby sends none).
    say(this.watchText, watched ? 'online.nextFight' : '');
    for (const b of this.leaveButtons) say(b, watched ? 'online.stopWatching' : 'online.leave');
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
      el('span', head, peer.name);
      if (peer.slot === replica.slot) line('span', head, 'online.you').style.marginLeft = '-6px';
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
        bar.fill.style.transform = `scaleX(${Math.min(1, Number(v) / CFG.online.maxHp)})`;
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
    if (this.watched) this.set('watch', this.watched, (host) => say(this.watchText, 'online.watching', { host }));
    // The living fight; only the stands vote and cheer.
    if (me?.alive || this.screens.result.style.display === 'flex') this.stands.hide();
    else {
      // Before a watched fight the server counts down longer, for the bets: cheers do nothing yet.
      const waiting = replica.countdown > CFG.online.countdown;
      this.stands.update(replica.vote, replica.crowd, replica.beast, t(me ? 'online.eliminated' : 'online.spectatorHint'), waiting);
    }
    for (const entry of [...this.feed.children] as HTMLElement[]) if (Number(entry.dataset.until) < now) entry.remove();
  }

  kill(victim: string, by: string | null, now: number, beast = false): void {
    const key = beast ? 'online.killedByBeast' : by === null ? 'online.fell' : 'online.killed';
    const entry = line('div', this.feed, key, { victim, by: by ?? '' });
    entry.dataset.until = String(now + FEED_SECONDS);
  }

  result(ranking: Rank[], you: number): void {
    this.ranking.replaceChildren();
    for (const r of ranking) {
      const tr = el('tr', this.ranking);
      el('td', tr, String(r.place));
      const name = el('td', tr);
      const dot = el('span', name, '', 'dot');
      dot.style.cssText = `display:inline-block;margin-right:8px;background:${ringOf(r.slot)}`;
      el('span', name, r.name);
      if (r.slot === you) { name.append(' '); line('span', name, 'online.you'); }
      line('td', tr, `class.${r.cls}.name`);
      line('td', tr, 'online.stats', { kills: r.kills, dealt: r.dealt });
    }
  }
}
