// Input on fake event targets (Vitest runs in Node: no DOM). TECH §7 n° 1, QA_PLAN §2.1 (input.test.ts).
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_BINDINGS, Input, type Action, type Axis2 } from '../../src/engine/input';

class FakeCanvas extends EventTarget {
  clientWidth = 800;
  clientHeight = 400;
}

class FakeDocument extends EventTarget {
  visibilityState: DocumentVisibilityState = 'visible';
}

interface Rig { input: Input; win: EventTarget; canvas: FakeCanvas; doc: FakeDocument }

const made: Input[] = [];

function rig(): Rig {
  const win = new EventTarget();
  const canvas = new FakeCanvas();
  const doc = new FakeDocument();
  const input = new Input({ window: win, canvas, document: doc });
  made.push(input);
  return { input, win, canvas, doc };
}

afterEach(() => { while (made.length > 0) made.pop()?.dispose(); });

function key(type: 'keydown' | 'keyup', code: string, keyName = '', repeat = false): Event {
  return Object.assign(new Event(type, { cancelable: true }), { code, key: keyName, repeat });
}

interface PointerInit { button?: number; buttons?: number; offsetX?: number; offsetY?: number }

function pointer(type: string, init: PointerInit = {}): Event {
  return Object.assign(new Event(type, { cancelable: true }), {
    button: init.button ?? -1, buttons: init.buttons ?? 0, offsetX: init.offsetX ?? 0, offsetY: init.offsetY ?? 0,
    movementX: 0, movementY: 0,
  });
}

/** Physical press and release of a key, then a step boundary. */
function tapKey(r: Rig, code: string): void {
  r.win.dispatchEvent(key('keydown', code));
  r.win.dispatchEvent(key('keyup', code));
}

describe('Input: mouse buttons', () => {
  it('pointerdown on the canvas gives Mouse0 (attack) and Mouse2 (block), held and pressed', () => {
    const r = rig();
    r.canvas.dispatchEvent(pointer('pointerdown', { button: 0, buttons: 1 }));
    expect(r.input.held('attack')).toBe(true);
    expect(r.input.pressed('attack')).toBe(true);
    r.input.endStep();
    expect(r.input.pressed('attack')).toBe(false);
    expect(r.input.held('attack')).toBe(true);
    r.win.dispatchEvent(pointer('pointerup', { button: 0, buttons: 0 }));
    r.canvas.dispatchEvent(pointer('pointerdown', { button: 2, buttons: 2 }));
    expect(r.input.held('block')).toBe(true);
    expect(r.input.pressed('block')).toBe(true);
    expect(r.input.held('attack')).toBe(false);
  });

  it('a button released outside the canvas is released (pointerup listened on window)', () => {
    const r = rig();
    r.canvas.dispatchEvent(pointer('pointerdown', { button: 2, buttons: 2 }));
    r.input.endStep();
    expect(r.input.held('block')).toBe(true);
    r.win.dispatchEvent(pointer('pointerup', { button: 2, buttons: 0 }));
    expect(r.input.held('block')).toBe(false);
  });

  it('a press outside the canvas (on the interface) is not a game press', () => {
    const r = rig();
    r.win.dispatchEvent(pointer('pointerdown', { button: 0, buttons: 1 }));
    expect(r.input.held('attack')).toBe(false);
    expect(r.input.pressed('attack')).toBe(false);
  });

  it('chords: a second button pressed then released while one is held (pointermove, no pointerdown)', () => {
    const r = rig();
    r.canvas.dispatchEvent(pointer('pointerdown', { button: 2, buttons: 2 }));
    r.input.endStep();
    r.canvas.dispatchEvent(pointer('pointermove', { button: 0, buttons: 3 }));
    r.win.dispatchEvent(pointer('pointermove', { button: 0, buttons: 3 }));
    expect(r.input.pressed('attack')).toBe(true);
    expect(r.input.held('attack')).toBe(true);
    expect(r.input.held('block')).toBe(true);
    r.input.endStep();
    // Left released outside the canvas: the chord change reaches the window only.
    r.win.dispatchEvent(pointer('pointermove', { button: 0, buttons: 2 }));
    expect(r.input.held('attack')).toBe(false);
    expect(r.input.held('block')).toBe(true);
    r.win.dispatchEvent(pointer('pointerup', { button: 2, buttons: 0 }));
    expect(r.input.held('block')).toBe(false);
  });

  it('a plain cursor move (button -1) never presses nor releases', () => {
    const r = rig();
    r.input.setKey('Mouse2', true);
    r.input.endStep();
    r.canvas.dispatchEvent(pointer('pointermove', { button: -1, buttons: 0, offsetX: 5, offsetY: 5 }));
    r.win.dispatchEvent(pointer('pointermove', { button: -1, buttons: 0 }));
    expect(r.input.held('block')).toBe(true);
    expect(r.input.pressed('attack')).toBe(false);
  });

  it('pointercancel releases the buttons and keeps the keys', () => {
    const r = rig();
    r.win.dispatchEvent(key('keydown', 'KeyW', 'z'));
    r.canvas.dispatchEvent(pointer('pointerdown', { button: 0, buttons: 1 }));
    r.win.dispatchEvent(pointer('pointercancel'));
    expect(r.input.held('attack')).toBe(false);
    expect(r.input.held('forward')).toBe(true);
  });

  it('the context menu is blocked on the whole document', () => {
    const r = rig();
    const e = pointer('contextmenu', { button: 2, buttons: 2 });
    r.doc.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });
});

describe('Input: focus loss', () => {
  it('blur releases keys and buttons', () => {
    const r = rig();
    r.win.dispatchEvent(key('keydown', 'KeyD', 'd'));
    r.canvas.dispatchEvent(pointer('pointerdown', { button: 2, buttons: 2 }));
    r.win.dispatchEvent(new Event('blur'));
    expect(r.input.held('right')).toBe(false);
    expect(r.input.held('block')).toBe(false);
  });

  it('visibilitychange to hidden releases keys and buttons; to visible does nothing', () => {
    const r = rig();
    r.win.dispatchEvent(key('keydown', 'KeyA', 'q'));
    r.canvas.dispatchEvent(pointer('pointerdown', { button: 0, buttons: 1 }));
    r.doc.dispatchEvent(new Event('visibilitychange'));
    expect(r.input.held('left')).toBe(true);
    expect(r.input.held('attack')).toBe(true);
    r.doc.visibilityState = 'hidden';
    r.doc.dispatchEvent(new Event('visibilitychange'));
    expect(r.input.held('left')).toBe(false);
    expect(r.input.held('attack')).toBe(false);
  });
});

describe('Input: cursor in NDC', () => {
  it('ndc(out) fills the given object (y up) and keeps the last position when the cursor leaves', () => {
    const r = rig();
    const out: Axis2 = { x: 9, y: 9 };
    expect(r.input.ndc(out)).toBe(out);
    expect(out).toEqual({ x: 0, y: 0 });
    r.canvas.dispatchEvent(pointer('pointermove', { offsetX: 600, offsetY: 100 }));
    expect(r.input.mouseX).toBe(600);
    expect(r.input.mouseY).toBe(100);
    r.input.ndc(out);
    expect(out.x).toBeCloseTo(0.5, 12);
    expect(out.y).toBeCloseTo(0.5, 12);
    // Leaving: no more canvas pointermove, window moves do not change the aim.
    r.canvas.dispatchEvent(pointer('pointerleave', { offsetX: 900, offsetY: 500 }));
    r.win.dispatchEvent(pointer('pointermove', { offsetX: 1500, offsetY: 900 }));
    expect(r.input.ndc(out)).toEqual({ x: 0.5, y: 0.5 });
    r.canvas.dispatchEvent(pointer('pointermove', { offsetX: 0, offsetY: 400 }));
    expect(r.input.ndc(out)).toEqual({ x: -1, y: -1 });
  });

  it('pointerdown also moves the cursor', () => {
    const r = rig();
    r.canvas.dispatchEvent(pointer('pointerdown', { button: 0, buttons: 1, offsetX: 400, offsetY: 200 }));
    const out: Axis2 = { x: 1, y: 1 };
    r.input.ndc(out);
    expect(out.x).toBeCloseTo(0, 12);
    expect(out.y).toBeCloseTo(0, 12);
  });
});

describe('Input: keyboard', () => {
  it('KeyW is forward whatever the layout (key "z" on AZERTY, "w" on QWERTY); KeyZ is nothing', () => {
    for (const keyName of ['z', 'w']) {
      const r = rig();
      r.win.dispatchEvent(key('keydown', 'KeyW', keyName));
      expect(r.input.held('forward')).toBe(true);
      expect(r.input.moveAxis().y).toBe(1);
    }
    const r = rig();
    r.win.dispatchEvent(key('keydown', 'KeyZ', 'w'));
    expect(r.input.moveAxis()).toEqual({ x: 0, y: 0 });
  });

  it('moveAxis(out) fills the given object, x right and y up, diagonals normalised', () => {
    const r = rig();
    const out: Axis2 = { x: 0, y: 0 };
    r.win.dispatchEvent(key('keydown', 'KeyW', 'z'));
    r.win.dispatchEvent(key('keydown', 'KeyD', 'd'));
    expect(r.input.moveAxis(out)).toBe(out);
    expect(out.x).toBeCloseTo(Math.SQRT1_2, 12);
    expect(out.y).toBeCloseTo(Math.SQRT1_2, 12);
    r.win.dispatchEvent(key('keyup', 'KeyW', 'z'));
    r.win.dispatchEvent(key('keydown', 'ArrowDown'));
    r.win.dispatchEvent(key('keydown', 'KeyA', 'q'));
    r.input.moveAxis(out);
    expect(out.x).toBe(0);
    expect(out.y).toBeCloseTo(-1, 12);
  });

  const cases: [Action, string[]][] = [
    ['confirm', ['Enter', 'NumpadEnter']],
    ['card1', ['Digit1', 'Numpad1']],
    ['card2', ['Digit2', 'Numpad2']],
    ['card3', ['Digit3', 'Numpad3']],
    ['mute', ['KeyM', 'Semicolon']],
    ['pause', ['Escape', 'KeyP']],
    ['dodge', ['Space']],
    ['special', ['KeyE']],
    ['debug', ['F3']],
  ];
  for (const [action, codes] of cases) {
    it(`${action} is pressed by ${codes.join(' and ')}`, () => {
      expect(DEFAULT_BINDINGS[action]).toEqual(codes);
      for (const code of codes) {
        const r = rig();
        tapKey(r, code);
        expect(r.input.pressed(action), code).toBe(true);
        expect(r.input.held(action), code).toBe(false);
        r.input.endStep();
        expect(r.input.pressed(action), code).toBe(false);
      }
    });
  }

  it('an auto-repeated keydown is not a new press', () => {
    const r = rig();
    r.win.dispatchEvent(key('keydown', 'Enter'));
    r.input.endStep();
    r.win.dispatchEvent(key('keydown', 'Enter', 'Enter', true));
    r.win.dispatchEvent(key('keydown', 'Enter', 'Enter', true));
    expect(r.input.pressed('confirm')).toBe(false);
    expect(r.input.held('confirm')).toBe(true);
    // A repeat alone (key held while focus came back) never presses either.
    const r2 = rig();
    r2.win.dispatchEvent(key('keydown', 'Digit2', 'é', true));
    expect(r2.input.pressed('card2')).toBe(false);
    expect(r2.input.held('card2')).toBe(false);
  });

  it('the browser default of Space, arrows and F3 is prevented, other keys keep theirs', () => {
    const r = rig();
    for (const code of ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'F3']) {
      const e = key('keydown', code);
      r.win.dispatchEvent(e);
      expect(e.defaultPrevented, code).toBe(true);
      const rep = key('keydown', code, '', true);
      r.win.dispatchEvent(rep);
      expect(rep.defaultPrevented, `${code} repeat`).toBe(true);
    }
    for (const code of ['Enter', 'Tab', 'KeyW', 'Escape']) {
      const e = key('keydown', code);
      r.win.dispatchEvent(e);
      expect(e.defaultPrevented, code).toBe(false);
    }
  });
});

describe('Input: test helpers and teardown', () => {
  it('setKey, tap and release accept mouse codes', () => {
    const r = rig();
    r.input.tap('Mouse0');
    expect(r.input.pressed('attack')).toBe(true);
    expect(r.input.held('attack')).toBe(false);
    r.input.setKey('Mouse2', true);
    expect(r.input.held('block')).toBe(true);
    r.input.release('Mouse2');
    expect(r.input.held('block')).toBe(false);
  });

  it('works without any event target (Node, or before the canvas exists)', () => {
    const input = new Input(null);
    input.setKey('KeyS', true);
    expect(input.moveAxis().y).toBe(-1);
    expect(input.ndc({ x: 3, y: 3 })).toEqual({ x: 0, y: 0 });
    input.dispose();
  });

  it('dispose removes every listener', () => {
    const r = rig();
    r.input.dispose();
    r.win.dispatchEvent(key('keydown', 'KeyW'));
    r.canvas.dispatchEvent(pointer('pointerdown', { button: 0, buttons: 1 }));
    const menu = pointer('contextmenu');
    r.doc.dispatchEvent(menu);
    expect(r.input.held('forward')).toBe(false);
    expect(r.input.held('attack')).toBe(false);
    expect(menu.defaultPrevented).toBe(false);
  });
});
