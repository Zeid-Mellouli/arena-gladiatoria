// Name tags above the gladiators. One sprite per seat, repainted only when the name changes.
import * as THREE from 'three';

export class NameTag {
  private readonly canvas = document.createElement('canvas');
  private readonly texture: THREE.CanvasTexture;
  private readonly sprite: THREE.Sprite;
  private text = '';

  constructor(scene: THREE.Scene, private readonly color: string) {
    this.canvas.width = 256;
    this.canvas.height = 48;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    // Screen overlay text, not a lit surface: it does not go through style.material().
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, depthTest: false, transparent: true, fog: false, toneMapped: false }));
    this.sprite.scale.set(2.4, 0.45, 1);
    this.sprite.renderOrder = 11;
    this.sprite.visible = false;
    scene.add(this.sprite);
  }

  set(text: string): void {
    if (text === this.text) return;
    this.text = text;
    const c = this.canvas.getContext('2d')!;
    c.clearRect(0, 0, 256, 48);
    c.font = '800 28px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 7;
    c.strokeStyle = '#1a0f08';
    c.strokeText(text, 128, 25, 250);
    c.fillStyle = this.color;
    c.fillText(text, 128, 25, 250);
    this.texture.needsUpdate = true;
  }

  place(x: number, z: number, visible: boolean): void {
    this.sprite.visible = visible;
    this.sprite.position.set(x, 2.55, z);
  }
}
