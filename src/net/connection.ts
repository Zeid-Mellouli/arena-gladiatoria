// The socket to the server: hello, ping, and reconnection with the same token. A link that has gone
// silent is given up without waiting for the system to notice; retries are spaced further and further.
import { PROTOCOL, type ClientMsg, type ServerMsg } from '../../shared/net/protocol';
import { CFG } from '../../shared/sim/data';

export type LinkState = 'connecting' | 'open' | 'reconnecting' | 'lost';

const TOKEN_KEY = 'arena.token';
const LINK = CFG.online.link;
const PING_MS = 1000;

export class Connection {
  state: LinkState = 'connecting';
  /** Round trip to the server in ms, -1 before the first answer. */
  ping = -1;
  private socket: WebSocket | null = null;
  private lostAt = 0;
  private retry = 0;
  private attempts = 0;
  private deadline = 0;
  private heard = 0;
  private checked = 0;
  private name = '';
  private token = '';

  constructor(readonly url: string, private readonly onMessage: (msg: ServerMsg) => void, private readonly onState: (s: LinkState) => void) {
    window.setInterval(() => this.beat(), PING_MS);
  }

  open(name: string): void {
    this.name = name;
    this.lostAt = 0;
    this.attempts = 0;
    this.set('connecting');
    this.dial();
  }

  /** Cuts the socket (tests of the reconnection). */
  cut(): void { this.socket?.close(); }

  send(msg: ClientMsg): void {
    if (this.socket?.readyState === WebSocket.OPEN && this.state === 'open') this.socket.send(JSON.stringify(msg));
  }

  private beat(): void {
    const now = performance.now();
    // A page put to sleep checks rarely: its silence says nothing about the link.
    const awake = now - this.checked < PING_MS * 2.5;
    this.checked = now;
    if (this.state !== 'open') return;
    if (awake && now - this.heard > LINK.silenceTimeout * 1000) this.abandon();
    else this.send({ t: 'ping', n: now });
  }

  /** Gives the socket up at once: on a dead link its close event may take minutes. */
  private abandon(): void {
    const socket = this.socket;
    if (!socket) return;
    this.socket = null;
    socket.onopen = socket.onmessage = socket.onclose = null;
    socket.close();
    this.closed(1006);
  }

  private closed(code: number): void {
    window.clearTimeout(this.deadline);
    const now = performance.now();
    if (!this.lostAt) this.lostAt = now;
    // 4000: the same seat was taken by another page. Never a first connection: retrying is for a drop.
    const hopeless = code === 4000 || this.state === 'connecting' || now - this.lostAt > LINK.giveUpSeconds * 1000;
    if (hopeless) { this.set('lost'); return; }
    this.set('reconnecting');
    const delay = LINK.retryDelays[Math.min(this.attempts++, LINK.retryDelays.length - 1)];
    this.retry = window.setTimeout(() => this.dial(), delay * 1000);
  }

  private set(s: LinkState): void {
    this.state = s;
    this.onState(s);
  }

  private dial(): void {
    window.clearTimeout(this.retry);
    const socket = new WebSocket(this.url);
    this.socket = socket;
    // An attempt that gets no welcome in time is given up.
    window.clearTimeout(this.deadline);
    this.deadline = window.setTimeout(() => this.abandon(), LINK.attemptTimeout * 1000);
    socket.onopen = () => {
      // Without storage the seat is still taken back after a drop, only not after a reload.
      let token = this.token;
      try { token = sessionStorage.getItem(`${TOKEN_KEY} ${this.url}`) ?? token; } catch { /* blocked */ }
      socket.send(JSON.stringify({ t: 'hello', v: PROTOCOL, name: this.name, token }));
    };
    socket.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data)) as ServerMsg;
      this.heard = performance.now();
      if (msg.t === 'welcome') {
        this.token = msg.token;
        try { sessionStorage.setItem(`${TOKEN_KEY} ${this.url}`, msg.token); } catch { /* blocked */ }
        window.clearTimeout(this.deadline);
        this.lostAt = 0;
        this.attempts = 0;
        this.set('open');
      }
      if (msg.t === 'pong') this.ping = Math.round(performance.now() - msg.n);
      else this.onMessage(msg);
    };
    socket.onclose = (ev) => {
      if (this.socket === socket) this.closed(ev.code);
    };
  }
}
