// Touch controls: stick, fingers, automatic aim, what they give Input, and the texts for fingers.
import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import fr from '../../data/text/fr.json';
import en from '../../data/text/en.json';
import { AutoAim, Fingers, stickAxis } from '../../src/game/touch';
import { Input } from '../../src/engine/input';
import { t, useTouchTexts } from '../../src/i18n';

describe('stickAxis', () => {
  const out = { x: 0, y: 0 };
  it('is zero inside the dead zone and starts from zero at its edge', () => {
    expect(stickAxis(0, 0, 40, 0.2, out)).toEqual({ x: 0, y: 0 });
    expect(stickAxis(8, 0, 40, 0.2, out)).toEqual({ x: 0, y: 0 });
    expect(stickAxis(8.4, 0, 40, 0.2, out).x).toBeCloseTo(0.0125, 6);
  });
  it('points up when the finger goes up, and never exceeds length 1', () => {
    stickAxis(0, -40, 40, 0.2, out);
    expect(out.x).toBeCloseTo(0, 12);
    expect(out.y).toBeCloseTo(1, 12);
    stickAxis(300, 300, 40, 0.2, out);
    expect(Math.hypot(out.x, out.y)).toBeCloseTo(1, 12);
    expect(out.x).toBeCloseTo(-out.y, 12);
  });
});

describe('Fingers', () => {
  it('follows several pointers at once', () => {
    const f = new Fingers();
    expect(f.down(1, 'stick')).toBe(true);
    expect(f.down(2, 'attack')).toBe(true);
    expect(f.down(3, 'block')).toBe(true);
    expect(f.up(2)).toBe('attack');
    expect(f.of(1)).toBe('stick');
    expect(f.of(3)).toBe('block');
    expect(f.up(99)).toBe(null);
  });
  it('keeps a button held until its last finger leaves, and gives the stick to one finger', () => {
    const f = new Fingers();
    f.down(1, 'block');
    expect(f.down(2, 'block')).toBe(false);
    expect(f.up(1)).toBe(null);
    expect(f.up(2)).toBe('block');
    f.down(3, 'stick');
    expect(f.down(4, 'stick')).toBe(false);
    expect(f.of(4)).toBe(null);
    f.clear();
    expect(f.of(3)).toBe(null);
  });
});

describe('AutoAim', () => {
  const aim = new AutoAim({ aimRange: 7, aimAhead: 4, moveBias: 0.35 });
  const out = { x: 0, z: 0 };
  it('takes the nearest foe in range', () => {
    aim.begin(0, 0, 0, 0, 0);
    aim.offer(5, 0);
    aim.offer(0, -3);
    aim.offer(6, 0);
    aim.result(out);
    expect(out).toEqual({ x: 0, z: -3 });
  });
  it('prefers the side one walks to, when distances are close', () => {
    aim.begin(0, 0, 0, 1, 0);
    aim.offer(-3, 0);
    aim.offer(4, 0);
    aim.result(out);
    expect(out).toEqual({ x: 4, z: 0 });
  });
  it('without a foe in range aims along the stick, else straight ahead', () => {
    aim.begin(1, 1, 0, -0.5, 0);
    aim.offer(20, 20);
    aim.result(out);
    expect(out.x).toBeCloseTo(-3, 12);
    expect(out.z).toBeCloseTo(1, 12);
    aim.begin(0, 0, Math.PI / 2, 0, 0);
    aim.result(out);
    expect(out.x).toBeCloseTo(4, 12);
    expect(out.z).toBeCloseTo(0, 12);
  });
});

describe('Input with on-screen controls', () => {
  const rig = () => {
    const win = new EventTarget();
    const canvas = Object.assign(new EventTarget(), { clientWidth: 800, clientHeight: 400 });
    return { win, canvas, input: new Input({ window: win, canvas }) };
  };
  const finger = () => Object.assign(new Event('pointerdown'), { pointerType: 'touch', button: 0, buttons: 1, offsetX: 5, offsetY: 5 });

  it('a touch button presses and holds its action', () => {
    const { input } = rig();
    for (const a of ['attack', 'block', 'dodge', 'special', 'pause'] as const) {
      input.setTouch(a, true);
      expect(input.pressed(a), a).toBe(true);
      expect(input.held(a), a).toBe(true);
      input.endStep();
      expect(input.pressed(a), a).toBe(false);
      input.setTouch(a, false);
      expect(input.held(a), a).toBe(false);
    }
  });
  it('the stick is analog; blur releases it with the buttons', () => {
    const { input, win } = rig();
    input.setStick(0.5, 0);
    input.setTouch('block', true);
    expect(input.moveAxis()).toEqual({ x: 0.5, y: 0 });
    win.dispatchEvent(new Event('blur'));
    expect(input.moveAxis()).toEqual({ x: 0, y: 0 });
    expect(input.held('block')).toBe(false);
  });
  it('a mouse release or another cancelled pointer leaves a touch button held', () => {
    const { input, win } = rig();
    input.setTouch('block', true);
    win.dispatchEvent(Object.assign(new Event('pointerup'), { buttons: 0 }));
    win.dispatchEvent(new Event('pointercancel'));
    expect(input.held('block')).toBe(true);
  });
  it('a finger on the canvas attacks only when there are no on-screen controls', () => {
    const { input, canvas } = rig();
    input.fingerPads = true;
    canvas.dispatchEvent(finger());
    expect(input.pressed('attack')).toBe(false);
    input.fingerPads = false;
    canvas.dispatchEvent(finger());
    expect(input.pressed('attack')).toBe(true);
  });
});

describe('help texts for fingers', () => {
  const named = /\bclic\b|click|souris|mouse|curseur\b|cursor|ZQSD|Espace|Space\b|Échap|\bEsc\b|Entrée :|or Enter|Enter:|^E ?:|^M ?:|touches? \d/i;
  // Never shown on touch: the template's line of keys, the sound line (hidden by the style sheet).
  const hidden = ['hud.controls', 'hud.soundOn', 'hud.soundOff'];

  it('replaces every text that names a click or a key, in both languages', () => {
    for (const texts of [fr, en] as Record<string, string>[]) {
      const naming = Object.keys(texts).filter((k) => !k.endsWith('.touch') && !hidden.includes(k) && named.test(texts[k]));
      expect(naming.length).toBeGreaterThan(15);
      for (const key of naming) {
        expect(texts[`${key}.touch`], key).toBeDefined();
        expect(texts[`${key}.touch`], key).not.toMatch(named);
      }
    }
  });
  it('are used only on a touch device', () => {
    const desktop = t('controls.block');
    useTouchTexts(true);
    expect(t('controls.block')).not.toBe(desktop);
    expect(t('pause.title')).toBe('Pause');
    useTouchTexts(false);
    expect(t('controls.block')).toBe(desktop);
  });
  it('has button sizes of at least 44 px in the config', () => {
    for (const k of ['stickSize', 'attackSize', 'buttonSize'] as const) expect(config.touch[k]).toBeGreaterThanOrEqual(44);
  });
});
