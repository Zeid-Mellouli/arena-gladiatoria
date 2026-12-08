// The spectator's betting panel: virtual points only. Written when a 'bets' message arrives (about
// once a second while the window is open), never per frame. Player names go through textContent.
import { say, t } from '../i18n';
import { CFG } from '../../shared/sim/data';
import type { Fighter, ServerMsg } from '../../shared/net/protocol';

export type BetsMsg = Extract<ServerMsg, { t: 'bets' }>;

export const BETS_CSS = `
#hud .bets{display:none;flex-direction:column;gap:6px;width:280px;box-sizing:border-box;padding:6px 8px;background:#140b06ee;border:2px solid #e8c870;border-radius:10px;text-align:center;font-size:14px;line-height:1.2;pointer-events:auto;overflow:auto;flex:0 1 auto;min-height:0}
#hud .panel .bets{width:100%;max-width:420px;flex:none}
#hud .bets button{min-height:44px;min-width:44px;padding:4px 8px;font-size:14px}
#hud .bets .head{display:flex;gap:6px;align-items:center;justify-content:space-between}
#hud .bets .head b{color:#e8c870}
#hud .bets .numbers{display:flex;flex-wrap:wrap;gap:0 10px;justify-content:center;flex:1}
#hud .bets .form{display:flex;flex-wrap:wrap;gap:6px}
#hud .bets .group{display:flex;flex-wrap:wrap;gap:6px;flex:1 1 100%}
#hud .bets .group button{flex:1 1 60px}
#hud .bets .fighters button{flex-basis:120px;display:flex;gap:6px;align-items:center;justify-content:center;overflow-wrap:anywhere}
#hud .bets .form>button{flex:1 1 100%;background:#a8541c}
#hud .bets [data-id="betStatus"]{font-size:15px}
#hud .bets .top{display:flex;flex-direction:column;gap:2px;text-align:left;padding:0 6px}
#hud .bets .top .you{color:#e8c870;font-weight:800}
#hud .bets .notice{font-size:12px;color:#e8d9b8}
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, className = '', id = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (id) e.dataset.id = id;
  parent.appendChild(e);
  return e;
}

function button(parent: HTMLElement, id: string, run: () => void): HTMLButtonElement {
  const b = el('button', parent, '', id);
  b.type = 'button';
  b.addEventListener('click', () => { b.blur(); run(); });
  return b;
}

type Choice = number | 'all';

export class Bets {
  readonly root: HTMLElement;
  private readonly balance: HTMLElement;
  private readonly odds: HTMLElement;
  private readonly timer: HTMLElement;
  private readonly foldButton: HTMLButtonElement;
  private readonly topButton: HTMLButtonElement;
  private readonly form: HTMLElement;
  private readonly fighterRow: HTMLElement;
  private readonly fighterButtons = new Map<number, HTMLButtonElement>();
  private readonly stakeButtons = new Map<Choice, HTMLButtonElement>();
  private readonly placeButton: HTMLButtonElement;
  private readonly status: HTMLElement;
  private readonly dot: HTMLElement;
  private readonly statusText: HTMLElement;
  private readonly top: HTMLElement;
  private readonly names = new Map<number, string>();
  private msg: BetsMsg | null = null;
  private slot = -1;
  private choice: Choice = CFG.online.bet.stakes[0];
  private folded = false;
  private showTop = false;
  /** A bet is on its way to the server. */
  private pending = false;
  private topKey = '';

  constructor(private readonly ring: (slot: number) => string, place: (slot: number, amount: number) => void) {
    const holder = document.createElement('div');
    this.root = el('div', holder, 'bets', 'bets');
    this.root.setAttribute('role', 'region');
    this.root.dataset.i18nLabel = 'bet.title';
    this.root.setAttribute('aria-label', t('bet.title'));

    const head = el('div', this.root, 'head');
    say(el('b', head), 'bet.title');
    const numbers = el('div', head, 'numbers');
    this.balance = el('span', numbers, '', 'betBalance');
    this.odds = el('span', numbers, '', 'betOdds');
    this.timer = el('span', numbers, '', 'betTimer');
    this.foldButton = button(head, 'betFold', () => { this.folded = !this.folded; this.render(); });

    this.form = el('div', this.root, 'form', 'betForm');
    this.fighterRow = el('div', this.form, 'group fighters');
    this.fighterRow.setAttribute('role', 'group');
    this.fighterRow.dataset.i18nLabel = 'bet.fighter';
    this.fighterRow.setAttribute('aria-label', t('bet.fighter'));
    const stakes = el('div', this.form, 'group');
    stakes.setAttribute('role', 'group');
    stakes.dataset.i18nLabel = 'bet.stake';
    stakes.setAttribute('aria-label', t('bet.stake'));
    for (const choice of [...CFG.online.bet.stakes, 'all' as const]) {
      this.stakeButtons.set(choice, button(stakes, `stake-${choice}`, () => { this.choice = choice; this.render(); }));
    }
    this.placeButton = button(this.form, 'betPlace', () => {
      const m = this.msg;
      if (!m || this.slot < 0) return;
      this.pending = true;
      this.render();
      place(this.slot, this.choice === 'all' ? m.max : this.choice);
    });

    this.status = el('div', this.root, '', 'betStatus');
    this.status.setAttribute('role', 'status');
    this.dot = el('span', this.status, 'dot');
    this.dot.style.cssText = 'display:inline-block;width:12px;height:12px;margin-right:6px';
    this.statusText = el('span', this.status);

    this.topButton = button(this.root, 'betTopToggle', () => { this.showTop = !this.showTop; this.render(); });
    say(this.topButton, 'bet.top');
    this.top = el('div', this.root, 'top', 'betTop');

    say(el('div', this.root, 'notice', 'betNotice'), 'bet.notice');
  }

  /** Another fight or another room: nothing shown until the server speaks again. */
  reset(): void {
    this.msg = null;
    this.slot = -1;
    this.choice = CFG.online.bet.stakes[0];
    this.folded = this.showTop = this.pending = false;
    this.root.style.display = 'none';
    this.form.classList.remove('open');
  }

  fighters(list: readonly Fighter[]): void {
    this.names.clear();
    this.fighterButtons.clear();
    this.fighterRow.replaceChildren();
    for (const f of list) {
      this.names.set(f.slot, f.name);
      const b = button(this.fighterRow, `betOn-${f.slot}`, () => { this.slot = f.slot; this.render(); });
      el('span', b, 'dot').style.background = this.ring(f.slot);
      el('span', b).textContent = f.name;
      this.fighterButtons.set(f.slot, b);
    }
  }

  update(msg: BetsMsg): void {
    this.msg = msg;
    this.pending = false;
    this.render();
  }

  /** The server refused: the button comes back (the reason is shown by the error line). */
  refused(): void {
    if (!this.pending) return;
    this.pending = false;
    this.render();
  }

  render(): void {
    const m = this.msg;
    if (!m) return;
    this.root.style.display = 'flex';
    this.balance.textContent = t('bet.balance', { n: m.balance });
    this.odds.textContent = m.odds > 0 ? t('bet.odds', { n: m.odds }) : '';
    this.timer.textContent = m.open ? t('bet.left', { n: Math.ceil(m.left) }) : '';

    const choosing = m.open && !m.bet && m.max >= m.min;
    this.foldButton.style.display = choosing ? '' : 'none';
    this.foldButton.textContent = t(this.folded ? 'bet.unfold' : 'bet.fold');
    this.foldButton.setAttribute('aria-expanded', String(!this.folded));
    const shown = choosing && !this.folded;
    this.form.style.display = shown ? '' : 'none';
    // The stands' panel makes room on short screens while this is there.
    this.form.classList.toggle('open', shown);
    for (const [slot, b] of this.fighterButtons) b.setAttribute('aria-pressed', String(slot === this.slot));
    if (this.choice !== 'all' && this.choice > m.max) this.choice = 'all';
    for (const [choice, b] of this.stakeButtons) {
      b.textContent = choice === 'all' ? t(m.max < m.balance ? 'bet.max' : 'bet.all', { n: m.max }) : String(choice);
      b.disabled = choice !== 'all' && (choice > m.max || choice < m.min);
      b.setAttribute('aria-pressed', String(choice === this.choice));
    }
    this.placeButton.textContent = t(this.slot < 0 ? 'bet.pickFirst' : 'bet.place');
    this.placeButton.disabled = this.slot < 0 || this.pending;

    this.renderStatus(m);

    this.topButton.style.display = m.top.length && !shown ? '' : 'none';
    this.topButton.setAttribute('aria-expanded', String(this.showTop));
    this.top.style.display = this.showTop && !shown && m.top.length ? '' : 'none';
    const key = JSON.stringify(m.top);
    if (key !== this.topKey) {
      this.topKey = key;
      this.top.replaceChildren();
      m.top.forEach((r, i) => {
        el('div', this.top, r.you ? 'you' : '').textContent = `${i + 1}. ${r.name} · ${r.tokens}`;
      });
    }
  }

  private renderStatus(m: BetsMsg): void {
    let text = '';
    let slot = -1;
    const r = m.result;
    if (m.bet) {
      slot = m.bet.slot;
      text = t('bet.mine', { amount: m.bet.amount, name: this.names.get(slot) ?? '' });
    } else if (r && !m.open) {
      slot = r.slot;
      const name = this.names.get(slot) ?? '';
      text = r.outcome === 'won' ? t('bet.won', { n: r.payout, name })
        : r.outcome === 'lost' ? t('bet.lost', { n: r.amount, name })
          : t('bet.refund', { n: r.payout });
    } else if (!m.open) text = t(m.odds > 0 ? 'bet.closed' : 'bet.soon');
    this.status.style.display = text ? '' : 'none';
    this.status.dataset.outcome = !m.bet && r && !m.open ? r.outcome : '';
    this.dot.style.display = slot < 0 ? 'none' : 'inline-block';
    if (slot >= 0) this.dot.style.background = this.ring(slot);
    this.statusText.textContent = text;
  }
}
