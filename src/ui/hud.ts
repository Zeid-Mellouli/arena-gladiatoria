// HUD and menus in HTML. update() touches the DOM only when a value changes.
import { applyTexts, onLang, say, t } from '../i18n';
import { languageSwitch } from './lang';
import { CFG, WAVES } from '../../shared/sim/data';
import { CLASSES, CLASS_IDS } from '../../shared/sim/weapons';
import { aliveCount, queuedCount, type World } from '../../shared/sim/state';
import { performanceBox } from './settings';
import { helpButton } from './guide';
import { CHANNELS, type Channel, type Volumes } from '../audio/volumes';

/** Attributes of an element whose text follows the language (filled by applyTexts). */
const tx = (key: string, vars?: Record<string, string | number>): string =>
  `data-i18n="${key}"${vars ? ` data-i18n-vars='${JSON.stringify(vars)}'` : ''}`;

export interface HudActions {
  start(): void;
  choose(i: number): void;
  resume(): void;
  restart(): void;
  toTitle(): void;
  pick(i: number): void;
  volume(channel: Channel, value: number): void;
  preview(channel: Channel): void;
  performance(on: boolean): void;
  help(): void;
}

/** Keys a focused slider uses itself: the game must not see (nor cancel) them. */
const SLIDER_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']);

const CSS = `
#hud .box{position:absolute}
#hud .backing{background:#140b06c4;border:1px solid #e8c87055;border-radius:8px;padding:6px 10px}
#hud .bar{width:260px;height:16px;background:#000a;border:1px solid #fff6;border-radius:4px;overflow:hidden;position:relative;margin-top:4px}
#hud .fill{height:100%;transform-origin:left;width:100%}
#hud .bar span{position:absolute;inset:0;text-align:center;font-size:12px;line-height:16px}
#hud .bar.blink{border-color:#fff;box-shadow:0 0 8px #fff}
#hud .special{width:56px;height:56px;margin:auto;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:22px;border:2px solid #fff8}
#hud .banner{position:absolute;top:77%;left:0;right:0;text-align:center;font-size:34px;text-shadow:0 2px 6px #000}
#hud .screen{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:#140b06b0;text-align:center}
#hud .screen.end{background:none;padding-top:5vh;box-sizing:border-box}
#hud .panel{display:flex;flex-direction:column;align-items:center;gap:7px;padding:18px 44px;min-width:440px;background:#1b100a;border:3px solid #e8c870;border-radius:12px;box-shadow:0 10px 40px #000c}
#hud .panel h1{font-size:40px}
#hud h1{margin:0;font-size:48px;letter-spacing:2px}
#hud p{margin:0}
#hud button{pointer-events:auto;cursor:pointer;font:700 18px system-ui,sans-serif;color:#fff;background:#6d2a1e;border:2px solid #e8c870;border-radius:6px;padding:9px 26px;min-width:220px}
#hud button:hover{background:#8d3a28}
#hud .cards{display:flex;gap:16px}
#hud .cards button{width:230px;height:170px;display:flex;flex-direction:column;justify-content:center;gap:8px;padding:12px}
#hud .classes{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
#hud .classes button{width:225px;min-width:0;display:flex;flex-direction:column;justify-content:flex-start;gap:8px;padding:12px;text-align:center}
#hud .classes button[aria-pressed="true"]{background:#8d3a28;outline:3px solid #fff;outline-offset:2px}
#hud .classes i{display:block;width:44px;height:44px;margin:0 auto;border-radius:50%;border:6px solid}
#hud .notch{position:absolute;top:0;bottom:0;width:2px;background:#fff}
#hud .favor{box-shadow:0 0 12px #ffcc33;border-color:#ffcc33}
#hud small{font-weight:400;opacity:.85}
#hud .volumes{pointer-events:auto;display:grid;grid-template-columns:auto 180px 52px;gap:2px 10px;align-items:center;padding:6px 14px;background:#0007;border-radius:6px;text-align:left}
#hud .volumes input{width:100%;margin:0;cursor:pointer;accent-color:#e8c870}
`;

export class Hud {
  private readonly root: HTMLElement;
  private readonly cache = new Map<string, string | number>();
  private readonly els = new Map<string, HTMLElement>();

  constructor(root: HTMLElement, private readonly actions: HudActions, volumes: Volumes) {
    this.root = root;
    const controls = ['move', 'aim', 'attack', 'block', 'dodge', 'special', 'pause', 'mute'].map((k) => `<p><small ${tx(`controls.${k}`)}></small></p>`).join('');
    const percent = (v: number): { n: number } => ({ n: Math.round(v * 100) });
    const sliders = `<div class="volumes" role="group" data-i18n-label="volume.title">${CHANNELS.map((c) =>
      `<span ${tx(`volume.${c}`)}></span><input type="range" min="0" max="100" step="5" value="${Math.round(volumes[c] * 100)}" data-volume="${c}" data-i18n-label="volume.${c}"><small data-out="${c}" ${tx('volume.value', percent(volumes[c]))}></small>`).join('')}</div>`;
    root.innerHTML = `<style>${CSS}</style>
    <div data-id="play">
      <div class="box vitals" style="left:20px;bottom:20px">
        <div ${tx('hud.hp')}></div>
        <div class="bar"><div class="fill" data-id="hp" style="background:#c0392b"></div><span data-id="hpText"></span></div>
        <div class="bar" data-id="stBar"><div class="fill" data-id="st" style="background:#3f9a5a"></div><span ${tx('hud.stamina')}></span></div>
      </div>
      <div class="box ability" style="left:50%;transform:translateX(-50%);bottom:26px;text-align:center;text-shadow:0 1px 4px #000">
        <div class="special" data-id="special" ${tx('hud.specialKey')}></div><small data-id="specialName"></small>
      </div>
      <div class="box wave" style="left:20px;top:12px;font-size:20px;text-shadow:0 1px 4px #000" data-id="wave"></div>
      <div class="box backing tally" style="right:12px;top:8px;text-align:right">
        <div style="font-size:20px" data-id="score"></div>
        <div style="margin-top:6px"><span ${tx('hud.crowd')}></span> <b data-id="favor" style="color:#ffcc33;display:none" ${tx('hud.favor')}></b></div>
        <div class="bar" data-id="crowdBar" style="width:320px"><div class="fill" data-id="crowd" style="background:#e0b040"></div></div>
        <div style="margin-top:6px"><small data-id="left"></small></div>
      </div>
      <div class="box boss" style="right:20px;bottom:20px;width:420px;text-align:center;display:none" data-id="boss">
        <div ${tx('boss.name')}></div>
        <div class="bar" style="width:420px"><div class="fill" data-id="bossHp" style="background:#8e44ad"></div><i class="notch" style="left:${CFG.boss.phase2At * 100}%"></i></div>
      </div>
      <div class="banner" data-id="banner"></div>
      <div class="box sound" style="left:0;right:0;bottom:6px;text-align:center"><small data-id="sound"></small></div>
    </div>
    <div class="screen" data-id="title">
      <h1 ${tx('title.name')}></h1><p ${tx('title.tagline')}></p>
      <button data-act="start" ${tx('title.start')}></button><p><small ${tx('title.startHint')}></small></p>
      <button data-act="online" ${tx('title.online')}></button>
      ${sliders}
      <div class="controls" style="margin-top:4px">${controls}</div>
    </div>
    <div class="screen" data-id="select">
      <h1 style="font-size:32px" ${tx('select.title')}></h1>
      <div class="classes">${CLASS_IDS.map((id, i) => `<button data-class="${i}" aria-pressed="false"><i style="border-color:${CLASSES[id].ring}"></i><span>${i + 1}. <span ${tx(`class.${id}.name`)}></span></span>${['desc', 'attack', 'block', 'special'].map((k) => `<small ${tx(`class.${id}.${k}`)}></small>`).join('')}</button>`).join('')}</div>
      <p><small ${tx('select.hint', { n: CLASS_IDS.length })}></small></p>
    </div>
    <div class="screen" data-id="upgrade">
      <h1 style="font-size:32px" ${tx('upgrade.choose')}></h1>
      <p data-id="heal"></p>
      <div class="cards" data-id="cards"></div><p><small ${tx('upgrade.hint')}></small></p>
    </div>
    <div class="screen" data-id="pause">
      <div class="titled"><h1 ${tx('pause.title')}></h1></div>
      <button data-act="resume" ${tx('pause.resume')}></button>
      <button data-act="restart" ${tx('pause.restart')}></button>
      <button data-act="toTitle" ${tx('pause.quit')}></button>
      <p><small ${tx('pause.resumeHint')}></small></p>
      ${sliders}
      <div class="controls">${controls}</div>
    </div>
    <div class="screen end" data-id="end"><div class="panel" data-id="endPanel">
      <h1 data-id="endTitle"></h1><p data-id="endSub"></p><p data-id="endScore"></p><p data-id="endWave"></p><p data-id="endStats"></p>
      <button data-act="restart" ${tx('end.replay')}></button>
      <button data-act="toTitle" ${tx('end.toTitle')}></button>
      <p><small ${tx('end.replayHint')}></small></p>
    </div></div>`;
    // Under the sliders of the title and pause screens.
    for (const group of root.querySelectorAll('.volumes')) group.after(performanceBox((on) => this.actions.performance(on)));
    // "?" beside the language on the title, beside the heading on the pause screen.
    const langs = languageSwitch();
    langs.prepend(helpButton(() => this.actions.help()));
    root.querySelector('[data-id="title"]')!.append(langs);
    root.querySelector('.titled')!.append(helpButton(() => this.actions.help()));
    applyTexts(root);
    // Static texts are rewritten here; the others at the next update(), the cache being empty.
    onLang(() => { applyTexts(root); this.cache.clear(); });
    root.querySelectorAll<HTMLElement>('[data-id]').forEach((el) => this.els.set(el.dataset.id!, el));
    // The same three sliders exist on the title and pause screens: keep both in step.
    const inputs = root.querySelectorAll<HTMLInputElement>('input[data-volume]');
    for (const input of inputs) {
      const channel = input.dataset.volume as Channel;
      input.addEventListener('input', () => {
        const v = Number(input.value) / 100;
        for (const other of inputs) if (other.dataset.volume === channel) other.value = input.value;
        for (const out of root.querySelectorAll(`[data-out="${channel}"]`)) say(out as HTMLElement, 'volume.value', percent(v));
        this.actions.volume(channel, v);
      });
      input.addEventListener('change', () => this.actions.preview(channel));
      // After a mouse drag, give the arrows back to the game. Keyboard users keep the focus.
      input.addEventListener('pointerup', () => input.blur());
      input.addEventListener('keydown', (ev) => { if (SLIDER_KEYS.has(ev.code)) ev.stopPropagation(); });
    }
    root.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest('button');
      if (!b) return;
      b.blur(); // Enter and Space must not click it again
      const card = b.dataset.card;
      if (b.dataset.class !== undefined) this.actions.choose(Number(b.dataset.class));
      else if (card !== undefined) this.actions.pick(Number(card));
      else if (b.dataset.act === 'online') location.href = './online.html';
      else if (b.dataset.act === 'start') this.actions.start();
      else if (b.dataset.act === 'resume') this.actions.resume();
      else if (b.dataset.act === 'restart') this.actions.restart();
      else if (b.dataset.act === 'toTitle') this.actions.toTitle();
    });
  }

  /** True when the cached value changes. */
  private changed(key: string, value: string | number): boolean {
    if (this.cache.get(key) === value) return false;
    this.cache.set(key, value);
    return true;
  }

  private el(id: string): HTMLElement { return this.els.get(id) ?? this.root; }

  private show(id: string, on: boolean, display: string): void {
    const el = this.el(id);
    const value = on ? display : 'none';
    if (el.style.display !== value) el.style.display = value;
  }

  private scale(id: string, value: number): void {
    const v = Math.round(Math.max(0, Math.min(1, value)) * 500) / 500;
    if (this.changed(id, v)) this.el(id).style.transform = `scaleX(${v})`;
  }

  update(w: World, muted: boolean): void {
    const p = w.player;
    const s = w.screen;
    // A slider left focused must not keep the arrow keys once its screen closes.
    if (this.changed('screen', s) && document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    // The end screens stand alone: no gauges around the panel.
    this.show('play', s !== 'title' && s !== 'select' && s !== 'victory' && s !== 'defeat', 'block');
    this.show('title', s === 'title', 'flex');
    this.show('select', s === 'select', 'flex');
    if (s === 'select' && this.changed('selected', w.selected)) {
      this.root.querySelectorAll('[data-class]').forEach((b, i) => b.setAttribute('aria-pressed', String(i === w.selected)));
    }
    if (this.changed('specialName', p.cls)) this.el('specialName').textContent = t(`class.${p.cls}.specialName`);
    this.show('upgrade', s === 'upgrade', 'flex');
    this.show('pause', s === 'pause', 'flex');
    this.show('end', s === 'victory' || s === 'defeat', 'flex');

    this.scale('hp', p.hp / p.hpMax);
    const hp = Math.ceil(p.hp);
    if (this.changed('hpText', hp * 10000 + p.hpMax)) this.el('hpText').textContent = t('hud.hpValue', { n: hp, max: p.hpMax });
    this.scale('st', p.stamina / p.staminaMax);
    const blink = p.denied > 0 && Math.floor(p.denied * 10) % 2 === 0 ? 1 : 0;
    if (this.changed('blink', blink)) this.el('stBar').classList.toggle('blink', blink === 1);

    const cd = CLASSES[p.cls].special.cooldown * w.stats.specialCooldownMult;
    const deg = Math.round((1 - p.specialCooldown / cd) * 72) * 5;
    if (this.changed('special', deg)) this.el('special').style.background = deg >= 360 ? '#2b6fb8' : `conic-gradient(#2b6fb8aa ${deg}deg,#000a 0)`;

    const index = w.wave.index;
    if (this.changed('wave', index)) this.el('wave').textContent = t('hud.wave', { n: index, total: WAVES.length });
    if (this.changed('score', w.score)) this.el('score').textContent = t('hud.score', { n: w.score });

    this.scale('crowd', w.crowd.excitement / 100);
    if (this.changed('favorOn', w.crowd.favor ? 1 : 0)) this.el('crowdBar').classList.toggle('favor', w.crowd.favor);
    // Slow blink (1 Hz), driven by the simulation clock.
    this.show('favor', w.crowd.favor && w.crowd.favorLeft % 1 > 0.3, 'inline');
    const left = aliveCount(w) + queuedCount(w);
    if (this.changed('left', left)) this.el('left').textContent = t('hud.enemiesLeft', { n: left });
    if (this.changed('sound', muted ? 1 : 0)) this.el('sound').textContent = t(muted ? 'hud.soundOff' : 'hud.soundOn');

    let boss = -1;
    for (const e of w.enemies) if (e.active && e.kind === 'boss') boss = e.hp / e.hpMax;
    this.show('boss', boss >= 0, 'block');
    if (boss >= 0) this.scale('bossHp', boss);

    const banner = s !== 'play' || p.action === 'dead' ? 0 : w.boss.message > 0 ? 3 : w.wave.phase === 'intro' ? 1 : w.wave.phase === 'clear' ? 2 : 0;
    if (this.changed('banner', banner * 10 + index)) {
      this.el('banner').textContent = banner === 1
        ? t('wave.banner', { n: index, name: t(WAVES[index - 1].nameKey) })
        : banner === 2 ? `${t('wave.clear')} ${t('interlude.heal', { n: CFG.waves.healBetween })}` : banner === 3 ? t('boss.phase2') : '';
    }

    if (s === 'upgrade' && this.changed('cards', `${w.runId}:${w.upgrades.offers}`)) this.fillCards(w);
    if ((s === 'victory' || s === 'defeat') && this.changed('endScreen', `${s}:${w.runId}:${w.score}`)) {
      const win = s === 'victory';
      this.el('endTitle').textContent = t(win ? 'end.victory' : 'end.defeat');
      this.el('endSub').textContent = t(win ? 'end.victorySub' : 'end.defeatSub');
      this.el('endScore').textContent = t('end.score', { n: w.score });
      this.el('endWave').textContent = t('end.waveReached', { n: index, total: WAVES.length });
      const time = `${Math.floor(w.time / 60)}:${String(Math.floor(w.time % 60)).padStart(2, '0')}`;
      this.el('endStats').textContent = `${t('end.kills', { n: w.kills })} · ${t('end.time', { time })}`;
    }
  }

  private fillCards(w: World): void {
    this.el('heal').textContent = t('interlude.heal', { n: CFG.waves.healBetween });
    this.el('cards').innerHTML = w.upgrades.offered.map((id, i) => {
      const u = CFG.upgrades.find((c) => c.id === id)!;
      const n = id === 'vitality' ? u.value : Math.round((u.op === 'mul' ? 1 - u.value : u.value) * 100);
      return `<button data-card="${i}"><span>${i + 1}. ${t(`upgrade.${id}.name`)}</span><small>${t(`upgrade.${id}.desc`, { n })}</small>
        <small>${t('upgrade.level', { n: w.upgrades.levels[id] + 1, max: u.max })}</small></button>`;
    }).join('');
  }
}
