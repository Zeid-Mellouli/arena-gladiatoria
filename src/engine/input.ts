// Input by PHYSICAL key (KeyboardEvent.code): "KeyW" is Z on AZERTY and W on QWERTY, with no setup.
// Mouse buttons become virtual codes ("Mouse0" left, "Mouse2" right) kept in the same sets as the
// keys, so gameplay reads named actions and never raw keys or buttons (TECH §7 n° 1).
// No pointer lock: the cursor is the aim, read in NDC through ndc(out).
// On-screen touch controls (ui/touch.ts) go through setTouch(action) and setStick(x, y).
//
// Where each event is listened to:
//   window   keydown, keyup, blur, pointerup, pointercancel, pointermove (chord releases)
//   canvas   pointerdown, pointermove (cursor position, chord presses): a click on the HTML
//            interface above the canvas never reaches the game
//   document contextmenu (always blocked), visibilitychange (hidden releases everything)
// Nothing here allocates per step: held(), pressed(), moveAxis(out) and ndc(out) only read.

export type Action =
  | 'forward' | 'back' | 'left' | 'right'
  | 'attack' | 'block' | 'dodge' | 'special'
  | 'pause' | 'confirm' | 'card1' | 'card2' | 'card3' | 'card4' | 'card5' | 'mute' | 'debug'
  // Template demo actions, still read by main.ts; removed in M0-16c.
  | 'run' | 'jump' | 'interact';

export type Bindings = Readonly<Record<Action, readonly string[]>>;

export const DEFAULT_BINDINGS: Bindings = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  attack: ['Mouse0'],
  block: ['Mouse2'],
  dodge: ['Space'],
  special: ['KeyE'],
  pause: ['Escape', 'KeyP'],
  confirm: ['Enter', 'NumpadEnter'],
  card1: ['Digit1', 'Numpad1'],
  card2: ['Digit2', 'Numpad2'],
  card3: ['Digit3', 'Numpad3'],
  card4: ['Digit4', 'Numpad4'],
  card5: ['Digit5', 'Numpad5'],
  // Semicolon is the physical key that carries "M" on AZERTY (QA_PLAN §7 n° 6).
  mute: ['KeyM', 'Semicolon'],
  debug: ['F3'],
  run: ['ShiftLeft', 'ShiftRight'],
  jump: ['Space'],
  interact: ['KeyE'],
};

/** Keys whose browser default (page scroll, search bar) would fight the game. */
const PREVENTED_KEYS: ReadonlySet<string> = new Set([
  'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'F3',
]);

/** Code of each on-screen button, kept in the same sets as the keys; no key or mouse event releases it. */
const TOUCH_CODES = { attack: 'TouchAttack', block: 'TouchBlock', dodge: 'TouchDodge', special: 'TouchSpecial', pause: 'TouchPause' } as const;
export type TouchAction = keyof typeof TOUCH_CODES;
const TOUCH_OF: Partial<Record<Action, string>> = TOUCH_CODES;

/** Virtual code of each MouseEvent.button (0 left, 1 middle, 2 right, 3 back, 4 forward). */
const MOUSE_CODES: readonly string[] = ['Mouse0', 'Mouse1', 'Mouse2', 'Mouse3', 'Mouse4'];
/** MouseEvent.buttons bit of each MouseEvent.button (left 1, middle 4, right 2, back 8, forward 16). */
const BUTTON_BITS: readonly number[] = [1, 4, 2, 8, 16];

/** Screen axis or NDC pair: x to the right, y up. */
export interface Axis2 { x: number; y: number }

/** The window: keyboard, button releases anywhere, focus loss. */
export type WindowTarget = Pick<Window, 'addEventListener' | 'removeEventListener'>;
/** The canvas: button presses and the cursor position, in CSS pixels. */
export type CanvasTarget = Pick<HTMLElement, 'addEventListener' | 'removeEventListener' | 'clientWidth' | 'clientHeight'>;
/** The document: context menu and visibility. */
export type DocumentTarget = Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>;

export interface InputTargets {
  readonly window: WindowTarget;
  readonly canvas?: CanvasTarget | null;
  readonly document?: DocumentTarget | null;
}

/** The real browser targets, or null outside a browser (Vitest in Node). */
export function browserTargets(canvas: CanvasTarget | null = null): InputTargets | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  return { window, canvas, document };
}

export class Input {
  private readonly down = new Set<string>();
  private readonly hit = new Set<string>();
  private readonly bindings: Bindings;
  private readonly win: WindowTarget | null;
  private readonly canvas: CanvasTarget | null;
  private readonly doc: DocumentTarget | null;
  private readonly axis: Axis2 = { x: 0, y: 0 };
  private pointerX = 0;
  private pointerY = 0;
  private pointerSeen = false;
  private stickX = 0;
  private stickY = 0;
  /** On-screen controls exist: a finger on the canvas is then neither a click nor the aim. */
  fingerPads = false;
  /** Template demo (pointer-lock look), still read by main.ts; removed in M0-16c. */
  mouseDX = 0;
  mouseDY = 0;

  constructor(targets: InputTargets | null = browserTargets(), bindings: Bindings = DEFAULT_BINDINGS) {
    this.bindings = bindings;
    this.win = targets?.window ?? null;
    this.canvas = targets?.canvas ?? null;
    this.doc = targets?.document ?? null;
    if (this.win) {
      this.win.addEventListener('keydown', this.onKeyDown);
      this.win.addEventListener('keyup', this.onKeyUp);
      this.win.addEventListener('blur', this.onBlur);
      this.win.addEventListener('pointerup', this.onButtonsChanged);
      this.win.addEventListener('pointercancel', this.onPointerCancel);
      this.win.addEventListener('pointermove', this.onWindowPointerMove);
      this.win.addEventListener('mousemove', this.onLegacyMouseMove);
    }
    if (this.canvas) {
      this.canvas.addEventListener('pointerdown', this.onPointerDown);
      this.canvas.addEventListener('pointermove', this.onCanvasPointerMove);
    }
    if (this.doc) {
      this.doc.addEventListener('contextmenu', this.onContextMenu);
      this.doc.addEventListener('visibilitychange', this.onVisibility);
    }
  }

  /** Held this step. */
  held(a: Action): boolean {
    const codes = this.bindings[a];
    for (let i = 0; i < codes.length; i++) if (this.down.has(codes[i])) return true;
    const touch = TOUCH_OF[a];
    return touch !== undefined && this.down.has(touch);
  }

  /** Went down since the last endStep() (a key held with auto-repeat counts once). */
  pressed(a: Action): boolean {
    const codes = this.bindings[a];
    for (let i = 0; i < codes.length; i++) if (this.hit.has(codes[i])) return true;
    const touch = TOUCH_OF[a];
    return touch !== undefined && this.hit.has(touch);
  }

  /** Screen axis from the touch stick (analog), else the movement keys; length <= 1: x right, y up (= -Z). */
  moveAxis(out: Axis2 = this.axis): Axis2 {
    let x = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0);
    let y = (this.held('forward') ? 1 : 0) - (this.held('back') ? 1 : 0);
    if (this.stickX !== 0 || this.stickY !== 0) { x = this.stickX; y = this.stickY; }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    out.x = x;
    out.y = y;
    return out;
  }

  /** Last cursor position over the canvas, CSS pixels from its top-left corner (kept when it leaves). */
  get mouseX(): number { return this.pointerX; }
  get mouseY(): number { return this.pointerY; }

  /** Cursor in normalised device coordinates (-1..1, y up); the screen centre (0, 0) before any move. */
  ndc(out: Axis2): Axis2 {
    const w = this.canvas ? this.canvas.clientWidth : 0;
    const h = this.canvas ? this.canvas.clientHeight : 0;
    if (!this.pointerSeen || w <= 0 || h <= 0) { out.x = 0; out.y = 0; return out; }
    out.x = Math.min(1, Math.max(-1, (this.pointerX / w) * 2 - 1));
    out.y = Math.min(1, Math.max(-1, 1 - (this.pointerY / h) * 2));
    return out;
  }

  /** Releases every key and button (focus loss, hidden tab). Presses of this step stay counted. */
  releaseAll(): void { this.down.clear(); this.stickX = this.stickY = 0; }

  /** An on-screen button goes down or up. */
  setTouch(a: TouchAction, on: boolean): void { this.setKey(TOUCH_CODES[a], on); }

  /** The on-screen stick, (0, 0) at rest. */
  setStick(x: number, y: number): void { this.stickX = x; this.stickY = y; }

  /** Test helpers (used by window.game): any code, keyboard or "Mouse0" / "Mouse2". */
  setKey(code: string, on: boolean): void { if (on) { this.down.add(code); this.hit.add(code); } else this.down.delete(code); }
  tap(code: string): void { this.hit.add(code); }
  release(code: string): void { this.down.delete(code); }

  /** Call once at the end of every simulation step. */
  endStep(): void { this.hit.clear(); this.mouseDX = 0; this.mouseDY = 0; }

  /** Removes every listener; the object then reads as nothing pressed. */
  dispose(): void {
    if (this.win) {
      this.win.removeEventListener('keydown', this.onKeyDown);
      this.win.removeEventListener('keyup', this.onKeyUp);
      this.win.removeEventListener('blur', this.onBlur);
      this.win.removeEventListener('pointerup', this.onButtonsChanged);
      this.win.removeEventListener('pointercancel', this.onPointerCancel);
      this.win.removeEventListener('pointermove', this.onWindowPointerMove);
      this.win.removeEventListener('mousemove', this.onLegacyMouseMove);
    }
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this.onPointerDown);
      this.canvas.removeEventListener('pointermove', this.onCanvasPointerMove);
    }
    if (this.doc) {
      this.doc.removeEventListener('contextmenu', this.onContextMenu);
      this.doc.removeEventListener('visibilitychange', this.onVisibility);
    }
    this.releaseAll();
    this.hit.clear();
  }

  private pressButton(button: number): void {
    const code = MOUSE_CODES[button];
    if (code === undefined) return;
    this.down.add(code);
    this.hit.add(code);
  }

  /** Releases every mouse button whose bit is not set in MouseEvent.buttons. */
  private releaseButtonsNotIn(buttons: number): void {
    for (let b = 0; b < MOUSE_CODES.length; b++) {
      if ((buttons & BUTTON_BITS[b]) === 0) this.down.delete(MOUSE_CODES[b]);
    }
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (PREVENTED_KEYS.has(e.code)) e.preventDefault();
    if (e.repeat) return; // auto-repeat is never a new press (no double choice, no double confirm)
    this.down.add(e.code);
    this.hit.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => { this.down.delete(e.code); };

  private readonly onBlur = (): void => { this.releaseAll(); };

  private readonly onVisibility = (): void => {
    if (this.doc && this.doc.visibilityState === 'hidden') this.releaseAll();
  };

  private readonly onContextMenu = (e: MouseEvent): void => { e.preventDefault(); };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (this.fingerPads && e.pointerType === 'touch') return;
    this.trackPointer(e);
    this.pressButton(e.button);
  };

  /** pointerup anywhere: a button released outside the canvas does not stay held (QA_PLAN §7 n° 5). */
  private readonly onButtonsChanged = (e: PointerEvent): void => { this.releaseButtonsNotIn(e.buttons); };

  private readonly onPointerCancel = (): void => { this.releaseButtonsNotIn(0); };

  /** A second button pressed or released while one is held fires pointermove, not pointerdown/up. */
  private readonly onWindowPointerMove = (e: PointerEvent): void => {
    if (e.button >= 0) this.releaseButtonsNotIn(e.buttons);
  };

  private readonly onCanvasPointerMove = (e: PointerEvent): void => {
    if (this.fingerPads && e.pointerType === 'touch') return;
    this.trackPointer(e);
    if (e.button >= 0 && e.button < BUTTON_BITS.length && (e.buttons & BUTTON_BITS[e.button]) !== 0) {
      this.pressButton(e.button);
    }
  };

  private trackPointer(e: PointerEvent): void {
    this.pointerX = e.offsetX;
    this.pointerY = e.offsetY;
    this.pointerSeen = true;
  }

  /** Template demo: mouse look under pointer lock; removed with mouseDX / mouseDY in M0-16c. */
  private readonly onLegacyMouseMove = (e: MouseEvent): void => {
    if (typeof document !== 'undefined' && document.pointerLockElement) {
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    }
  };
}
