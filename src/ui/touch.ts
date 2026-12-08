// On-screen stick and buttons, built only where the main pointer is a finger. They write to Input;
// the style is in styles.css (body.touchui). Safe areas: #hud is already inside them.
import { getLang, say, t } from '../i18n';
import { Fingers, stickAxis, type TouchControl } from '../game/touch';
import type { Input } from '../engine/input';

export interface TouchRules { stickSize: number; attackSize: number; buttonSize: number; deadzone: number }

type ButtonName = Exclude<TouchControl, 'stick'>;

export class TouchControls {
  private readonly layer = document.createElement('div');
  private readonly stick = document.createElement('div');
  private readonly knob = document.createElement('div');
  private readonly buttons = {} as Record<ButtonName, HTMLButtonElement>;
  private readonly fingers = new Fingers();
  private readonly axis = { x: 0, y: 0 };
  private centreX = 0;
  private centreY = 0;
  private radius = 1;
  private fight = false;
  private pauseShown = false;
  private cls = '';
  private lang = '';
  private charge = -1;

  /** `pauseHost`: the HUD panel that holds the pause button; without one it floats above the pad. */
  constructor(root: HTMLElement, private readonly input: Input, private readonly rules: TouchRules, pauseHost?: HTMLElement) {
    input.fingerPads = true;
    document.body.classList.add('touchui');
    document.body.style.setProperty('--stick', `${rules.stickSize}px`);
    document.body.style.setProperty('--atk', `${rules.attackSize}px`);
    document.body.style.setProperty('--btn', `${rules.buttonSize}px`);
    this.layer.className = 'touch';
    this.stick.className = 'stick';
    this.stick.dataset.id = 'touchStick';
    this.stick.setAttribute('role', 'application');
    this.stick.dataset.i18nLabel = 'touch.move';
    this.stick.setAttribute('aria-label', t('touch.move'));
    this.knob.className = 'knob';
    this.stick.append(this.knob);
    this.listen(this.stick, 'stick');
    const pad = document.createElement('div');
    pad.className = 'pad';
    for (const name of ['block', 'dodge', 'special', 'attack'] as const) pad.append(this.button(name, `touch.${name}`));
    const pause = this.button('pause', '');
    pause.dataset.i18nLabel = 'pause.title';
    pause.setAttribute('aria-label', t('pause.title'));
    pause.style.display = 'none';
    this.layer.append(this.stick, pad);
    (pauseHost ?? this.layer).append(pause);
    // First in the HUD: every menu and overlay is drawn above.
    root.prepend(this.layer);

    window.addEventListener('pointerup', (ev) => this.lift(ev.pointerId, true));
    window.addEventListener('pointercancel', (ev) => this.lift(ev.pointerId, false));
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); });
  }

  /** Called every frame; touches the page only on a change. */
  show(fight: boolean, pause = fight): void {
    if (fight !== this.fight) {
      this.fight = fight;
      this.layer.classList.toggle('on', fight);
      if (!fight) this.releaseAll();
    }
    if (pause !== this.pauseShown) {
      this.pauseShown = pause;
      this.buttons.pause.style.display = pause ? '' : 'none';
      this.buttons.pause.parentElement!.classList.toggle('has-pause', pause);
    }
  }

  /** The class's special and how far it has recharged (0..1). */
  special(cls: string, charge: number): void {
    const lang = getLang();
    if (cls !== this.cls || lang !== this.lang) {
      this.cls = cls;
      this.lang = lang;
      say(this.buttons.special.firstElementChild as HTMLElement, `class.${cls}.specialName`);
    }
    const deg = Math.round(Math.max(0, Math.min(1, charge)) * 72) * 5;
    if (deg === this.charge) return;
    this.charge = deg;
    this.buttons.special.style.background = deg >= 360 ? '#2b6fb8e0' : `conic-gradient(#2b6fb8c0 ${deg}deg,#000b 0)`;
  }

  releaseAll(): void {
    this.fingers.clear();
    for (const control of ['stick', 'attack', 'block', 'dodge', 'special', 'pause'] as const) this.free(control);
  }

  private button(name: ButtonName, key: string): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `tbtn ${name}`;
    b.dataset.id = `touch${name[0].toUpperCase()}${name.slice(1)}`;
    const label = document.createElement('span');
    if (key) say(label, key);
    b.append(label);
    this.buttons[name] = b;
    this.listen(b, name);
    return b;
  }

  private listen(el: HTMLElement, control: TouchControl): void {
    // No emulated mouse events, so no ghost click on a menu that opens under the finger.
    el.addEventListener('touchstart', (ev) => ev.preventDefault(), { passive: false });
    el.addEventListener('contextmenu', (ev) => ev.preventDefault());
    el.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      const first = this.fingers.down(ev.pointerId, control);
      if (this.fingers.of(ev.pointerId) !== control) return;
      try { el.setPointerCapture(ev.pointerId); } catch { /* the pointer is already gone */ }
      if (control === 'stick') {
        const r = el.getBoundingClientRect();
        this.centreX = r.left + r.width / 2;
        this.centreY = r.top + r.height / 2;
        this.radius = (r.width - this.knob.offsetWidth) / 2;
        this.steer(ev.clientX, ev.clientY);
      }
      if (!first) return;
      el.classList.add('held');
      if (control !== 'stick' && control !== 'pause') this.input.setTouch(control, true);
    });
    if (control === 'stick') {
      el.addEventListener('pointermove', (ev) => { if (this.fingers.of(ev.pointerId) === 'stick') this.steer(ev.clientX, ev.clientY); });
    }
  }

  private steer(x: number, y: number): void {
    const dx = x - this.centreX, dy = y - this.centreY;
    stickAxis(dx, dy, this.radius, this.rules.deadzone, this.axis);
    this.input.setStick(this.axis.x, this.axis.y);
    const k = Math.min(1, this.radius / (Math.hypot(dx, dy) || 1));
    this.knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
  }

  /** `meant`: the finger was lifted, not taken away by the system. */
  private lift(id: number, meant: boolean): void {
    const control = this.fingers.up(id);
    if (!control) return;
    this.free(control);
    // Pause acts when the finger leaves, like any button.
    if (control === 'pause' && meant) {
      this.input.setTouch('pause', true);
      this.input.setTouch('pause', false);
    }
  }

  private free(control: TouchControl): void {
    if (control === 'stick') {
      this.input.setStick(0, 0);
      this.knob.style.transform = '';
      this.stick.classList.remove('held');
      return;
    }
    this.buttons[control].classList.remove('held');
    if (control !== 'pause') this.input.setTouch(control, false);
  }
}
