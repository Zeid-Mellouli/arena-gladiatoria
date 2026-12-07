// The emperor's verdict: a small painted medallion with a thumb up or down, floating over the
// imperial box on the end screens. Drawn once on two canvases, no file.
import * as THREE from 'three';
import type { Screen } from '../../shared/sim/state';

/** World position of the medallion's centre and its side (m). */
export const THUMB = { x: 0, y: 5.95, z: -10.6, size: 1.2 } as const;

function paint(up: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  const disc = (r: number, color: string): void => { c.fillStyle = color; c.beginPath(); c.arc(128, 128, r, 0, Math.PI * 2); c.fill(); };
  disc(126, '#2a1708');
  disc(118, '#e9b93e');
  disc(98, up ? '#2f7d3a' : '#9c2a22');
  c.save();
  c.translate(128, 128);
  if (!up) c.scale(1, -1);
  c.lineJoin = c.lineCap = 'round';
  c.strokeStyle = '#2a1708';
  c.lineWidth = 9;
  const shape = (x: number, y: number, w: number, h: number, r: number, color: string): void => {
    c.fillStyle = color;
    c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); c.stroke();
  };
  shape(-62, -2, 34, 66, 8, '#7b2fa6');        // purple cuff
  shape(-30, -8, 80, 74, 20, '#f0bd8e');       // palm
  shape(-22, -78, 34, 88, 17, '#f6c99c');      // thumb
  for (let i = 0; i < 3; i++) shape(12, -6 + i * 24, 52, 24, 12, '#f6c99c'); // curled fingers
  c.restore();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export interface ThumbView { update(screen: Screen): void }

export function buildThumb(scene: THREE.Scene): ThumbView {
  const maps = [paint(true), paint(false)];
  // A sign drawn over the scene, not a lit surface: it does not go through style.material().
  const material = new THREE.SpriteMaterial({ map: maps[0], depthTest: false, fog: false, toneMapped: false });
  const sprite = new THREE.Sprite(material);
  sprite.position.set(THUMB.x, THUMB.y, THUMB.z);
  sprite.scale.set(THUMB.size, THUMB.size, 1);
  sprite.renderOrder = 9;
  sprite.visible = false;
  scene.add(sprite);
  return {
    update(screen) {
      sprite.visible = screen === 'victory' || screen === 'defeat';
      if (sprite.visible) material.map = maps[screen === 'victory' ? 0 : 1];
    },
  };
}
