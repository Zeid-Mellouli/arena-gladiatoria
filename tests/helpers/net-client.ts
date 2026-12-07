// A scripted client for the automated tests only (the game itself has no bot): it speaks the real
// protocol over a real socket.
import { WebSocket } from 'ws';
import type { PackedPeer, ServerMsg } from '../../shared/net/protocol';
import { PROTOCOL } from '../../shared/net/version';

type Of<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;

export class TestClient {
  readonly received: ServerMsg[] = [];
  /** Bytes of the snapshots received. */
  snapBytes = 0;
  closed = false;
  private waiting: (() => void)[] = [];
  private seq = 0;
  private pings = 0;

  private constructor(readonly socket: WebSocket) {
    socket.on('message', (data) => {
      const msg = JSON.parse(String(data)) as ServerMsg;
      if (msg.t === 'snap') this.snapBytes += String(data).length;
      this.received.push(msg);
      this.wake();
    });
    socket.on('close', () => { this.closed = true; this.wake(); });
    socket.on('error', () => {});
  }

  static async open(port: number, name: string, token = ''): Promise<TestClient> {
    const socket = new WebSocket(`ws://127.0.0.1:${port}`);
    const client = new TestClient(socket);
    await new Promise<void>((resolve, reject) => { socket.once('open', () => resolve()); socket.once('error', reject); });
    client.send({ t: 'hello', v: PROTOCOL, name, token });
    await client.wait('welcome');
    return client;
  }

  private wake(): void {
    for (const f of this.waiting.splice(0)) f();
  }

  send(msg: object): void { this.socket.send(JSON.stringify(msg)); }

  last<T extends ServerMsg['t']>(t: T): Of<T> | undefined {
    for (let i = this.received.length - 1; i >= 0; i--) if (this.received[i].t === t) return this.received[i] as Of<T>;
    return undefined;
  }

  /** The first message of type t, from index `from` on, that satisfies `ok`. */
  async wait<T extends ServerMsg['t']>(t: T, ok: (m: Of<T>) => boolean = () => true, from = 0): Promise<Of<T>> {
    const limit = Date.now() + 4000;
    for (let i = from; ;) {
      for (; i < this.received.length; i++) {
        const m = this.received[i];
        if (m.t === t && ok(m as Of<T>)) return m as Of<T>;
      }
      if (this.closed || Date.now() > limit) throw new Error(`no "${t}" message`);
      await new Promise<void>((resolve) => { this.waiting.push(resolve); setTimeout(resolve, 100); });
    }
  }

  /** Returns once the server has handled everything sent before. */
  async sync(): Promise<void> {
    const n = ++this.pings;
    const from = this.received.length;
    this.send({ t: 'ping', n });
    await this.wait('pong', (m) => m.n === n, from);
  }

  input(over: Partial<{ mx: number; mz: number; ax: number; az: number; a: boolean; b: boolean; r: boolean; e: boolean }>): void {
    this.send({ t: 'in', s: ++this.seq, mx: 0, mz: 0, ax: 0, az: 0, a: false, b: false, r: false, e: false, ...over });
  }

  /** Walks to the nearest living gladiator and strikes it: `steps` inputs from the last snapshot. */
  fight(slot: number, steps: number, tick: number): void {
    const snap = this.last('snap');
    const me = snap?.ps.find((p) => p[0] === slot);
    if (!snap || !me || me[5] === 'dead') return;
    let target: PackedPeer | null = null, best = Infinity;
    for (const p of snap.ps) {
      const d = Math.hypot(p[1] - me[1], p[2] - me[2]);
      if (p[0] !== slot && p[5] !== 'dead' && d < best) { best = d; target = p; }
    }
    if (!target) return;
    const far = best > 1.5;
    for (let i = 0; i < steps; i++) {
      this.input({
        mx: far ? (target[1] - me[1]) / best : 0, mz: far ? (target[2] - me[2]) / best : 0,
        ax: target[1], az: target[2], a: !far && i === 0 && tick % 12 === slot % 2 * 3,
        e: i === 0 && best < 2 && me[12] <= 0,
      });
    }
  }

  close(): void { this.socket.terminate(); }
}
