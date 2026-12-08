// The stands' panel (spectators and eliminated gladiators): the beast ballot, the crowd gauge and
// the cheer button, along the bottom so the sand stays clear. Only repaints what has changed.
import { say, t } from '../i18n';
import { CFG } from '../../shared/sim/data';
import { VOTE_OPTIONS, type VoteOption } from '../../shared/sim/vote';
import type { BallotView, BeastView } from '../../shared/net/protocol';

const GAUGE = CFG.online.gauge;

export const STANDS_CSS = `
#hud .stands{position:absolute;left:50%;bottom:10px;transform:translateX(-50%);width:660px;max-width:calc(100% - 20px);box-sizing:border-box;display:none;flex-direction:column;gap:3px;align-items:stretch;line-height:1.2;font-size:15px;text-align:center;background:#140b06e0;border:2px solid #e8c870;border-radius:10px;padding:5px 12px}
#hud .stands [data-id="note"]{font-size:13px;color:#e8c870}
#hud .stands .options{display:flex;gap:8px;justify-content:center}
#hud .stands .options button{flex:1;padding:3px 8px;font-size:15px}
#hud .stands .options button:disabled{opacity:.6}
#hud .stands .options button[aria-pressed="true"]:disabled{opacity:1}
#hud .stands .crowdRow{display:flex;gap:10px;align-items:center}
#hud .stands .crowdRow button{padding:3px 16px;font-size:15px}
#hud .stands .gauge{position:relative;flex:1;height:18px;background:#000a;border:1px solid #fff6;border-radius:5px;overflow:hidden}
#hud .stands .gauge i{position:absolute;top:0;bottom:0;left:0;width:100%;transform-origin:left;transform:scaleX(0);transition:transform .25s ease-out;background:#d8701f}
#hud .stands .gauge b{position:absolute;top:0;bottom:0;width:2px;background:#fff}
#hud .stands .gauge.high i{background:#ffd23d}
#hud .stands .gauge.pulse{animation:cheer .35s ease-out}
@keyframes cheer{0%{transform:scaleY(1.7);box-shadow:0 0 16px #ffd23d}100%{transform:scaleY(1);box-shadow:none}}
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, className = '', id = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (id) e.dataset.id = id;
  parent.appendChild(e);
  return e;
}

export interface StandsActions {
  vote(ballot: number, option: VoteOption): void;
  cheer(): void;
}

export class Stands {
  private readonly root: HTMLElement;
  private readonly head: HTMLElement;
  private readonly title: HTMLElement;
  private readonly options: HTMLElement;
  private readonly buttons = new Map<VoteOption, HTMLButtonElement>();
  private readonly status: HTMLElement;
  private readonly gauge: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly value: HTMLElement;
  private readonly cheerButton: HTMLButtonElement;
  private ballot: BallotView | null = null;
  /** The ballot one has voted in; `option` null when the server only said "already voted". */
  private mine: { ballot: number; option: VoteOption | null } | null = null;
  private key = '';
  private level = 0;
  /** The cheer button is grey: just used, or the fight has not begun. */
  private cooling = false;
  private waiting = false;

  constructor(parent: HTMLElement, actions: StandsActions) {
    this.root = el('div', parent, 'stands', 'stands');
    this.head = el('div', this.root, '', 'note');
    this.title = el('div', this.root, '', 'voteTitle');
    this.options = el('div', this.root, 'options');
    for (const option of VOTE_OPTIONS) {
      const b = el('button', this.options, '', `vote-${option}`);
      b.addEventListener('click', () => { b.blur(); if (this.ballot) actions.vote(this.ballot.id, option); });
      this.buttons.set(option, b);
    }
    this.status = el('small', this.root, '', 'voteStatus');
    const row = el('div', this.root, 'crowdRow');
    say(el('span', row), 'hud.crowd');
    this.gauge = el('div', row, 'gauge', 'gauge');
    this.fill = el('i', this.gauge);
    el('b', this.gauge).style.left = `${(GAUGE.elephantAt / GAUGE.max) * 100}%`;
    this.value = el('small', row, '', 'crowd');
    this.cheerButton = el('button', row, '', 'cheer');
    say(this.cheerButton, 'crowd.cheer');
    this.cheerButton.addEventListener('click', () => {
      this.cheerButton.blur();
      actions.cheer();
      // The server ignores cheers closer than this.
      this.cooling = this.cheerButton.disabled = true;
      window.setTimeout(() => { this.cooling = false; this.cheerButton.disabled = this.waiting; }, GAUGE.minInterval * 1000 + 50);
    });
  }

  /** A new fight, or another room. */
  reset(): void {
    this.mine = this.ballot = null;
    this.key = '';
    this.level = 0;
    this.waiting = false;
    this.cheerButton.disabled = this.cooling;
    this.fill.style.transform = 'scaleX(0)';
    this.hide();
  }

  hide(): void { this.root.style.display = 'none'; }

  /** Another language: the next update() writes the ballot again. */
  repaint(): void { this.key = ''; }

  voted(ballot: number, option: VoteOption): void { this.mine = { ballot, option }; }

  /** The server says this ballot already has our vote (after a reconnection). */
  alreadyVoted(): void {
    if (this.ballot && this.mine?.ballot !== this.ballot.id) this.mine = { ballot: this.ballot.id, option: null };
  }

  update(vote: BallotView | null, crowd: number, beast: BeastView | null, head: string, waiting: boolean): void {
    if (!vote) { this.hide(); return; }
    this.ballot = vote;
    this.root.style.display = 'flex';
    this.gaugeTo(Math.round(crowd));
    if (waiting !== this.waiting) {
      this.waiting = waiting;
      this.cheerButton.disabled = waiting || this.cooling;
    }
    const left = Math.ceil(vote.left);
    const alive = beast !== null && beast.action !== 'dead';
    const mine = this.mine?.ballot === (vote.open ? vote.id : vote.last?.id) ? this.mine : null;
    const key = `${head}|${vote.id}|${vote.open}|${left}|${vote.options.join()}|${vote.tally.join()}|${vote.last?.id}|${vote.last?.choice}|${alive}|${mine?.option}|${!!mine}|${waiting}`;
    if (key === this.key) return;
    this.key = key;
    this.head.textContent = head;

    const last = vote.last;
    if (vote.open) this.title.textContent = t('vote.title', { n: left });
    else if (!last) this.title.textContent = t('vote.wait');
    else if (last.choice === null) this.title.textContent = t('vote.none');
    else if (last.choice === 'nothing') this.title.textContent = t('vote.refused');
    else this.title.textContent = t(`vote.won.${last.choice}`);

    this.options.style.display = vote.options.length ? 'flex' : 'none';
    for (const [option, b] of this.buttons) {
      const k = vote.options.indexOf(option);
      b.style.display = k < 0 ? 'none' : '';
      if (k >= 0) b.textContent = t('vote.option', { name: t(`vote.${option}`), n: vote.tally[k] });
      b.disabled = !vote.open || !!mine;
      b.setAttribute('aria-pressed', String(mine?.option === option));
    }

    const choice = mine ? (mine.option ? t('vote.choice', { choice: t(`vote.${mine.option}`) }) : t('vote.counted')) : '';
    const hint = vote.open
      ? choice || t(vote.options.includes('elephant') ? 'vote.pick' : 'vote.pickNoElephant', { n: GAUGE.elephantAt })
      : [choice, t(alive ? 'vote.beast' : last ? 'vote.wait' : 'crowd.hint', { n: GAUGE.elephantAt })].filter(Boolean).join(' · ');
    this.status.textContent = waiting ? t('crowd.locked') : hint;
  }

  private gaugeTo(level: number): void {
    if (level === this.level) return;
    const rose = level > this.level;
    this.level = level;
    this.fill.style.transform = `scaleX(${Math.min(1, level / GAUGE.max)})`;
    say(this.value, 'crowd.value', { n: level, max: GAUGE.max });
    this.gauge.classList.toggle('high', level >= GAUGE.elephantAt);
    if (rose) {
      // Restarting the animation needs a reflow between the two class changes.
      this.gauge.classList.remove('pulse');
      void this.gauge.offsetWidth;
      this.gauge.classList.add('pulse');
    }
  }
}
