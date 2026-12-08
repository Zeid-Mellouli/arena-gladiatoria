// The HTTP and WebSocket shell around the lobby, on one port: static client, /health, origin,
// size, rate and connection limits, validation, heartbeat, clock.
import { createServer, STATUS_CODES, type IncomingMessage } from 'node:http';
import { performance } from 'node:perf_hooks';
import { WebSocketServer, type WebSocket } from 'ws';
import { MAX_MESSAGE_BYTES, PROTOCOL, parseClient } from '../shared/net/protocol';
import { CFG } from '../shared/sim/data';
import type { BetRules } from './bets';
import { DT, Lobby, type Link, type Session } from './lobby';
import { maskIp, type Log } from './log';
import { startMetrics } from './metrics';
import { staticFiles } from './static';

export interface ServerOptions {
  port: number;
  host?: string;
  seed?: number;
  /** Seconds between ballots, and seconds one stays open (tests). */
  votePeriod?: number;
  voteOpen?: number;
  /** Other bet settings than data/config.json (tests). */
  bet?: Partial<BetRules>;
  /** No clock: the caller runs lobby.tick() (tests). */
  manual?: boolean;
  /** Messages per second and burst allowed to one connection (a client sends about 61). */
  rate?: number;
  burst?: number;
  maxConnections?: number;
  maxPerIp?: number;
  maxRooms?: number;
  maxSpectators?: number;
  maxMessageBytes?: number;
  roomIdleSeconds?: number;
  /** Folder of the built client; absent: no pages are served. */
  staticDir?: string;
  /** Empty: any origin may open a WebSocket. */
  allowedOrigins?: readonly string[];
  /** Reverse proxies in front, whose X-Forwarded-For is believed. */
  trustProxy?: number;
  log?: Log;
  heartbeatMs?: number;
  /** Seconds between two lines of measures; absent: none. */
  metricsSeconds?: number;
  /** A connection that has not said hello by then is closed. */
  helloMs?: number;
}

/** Messages refused (over the rate, or unreadable) before the connection is cut. */
const MAX_DROPPED = 300;
const MAX_INVALID = 20;
/** A link this far behind in reading is cut rather than filling the memory. */
const MAX_BUFFERED = 1_000_000;
const CLOSE_GRACE_MS = 1000;

/** The caller's address: behind `hops` trusted proxies, the one they wrote in X-Forwarded-For. */
export function clientIp(req: IncomingMessage, hops: number): string {
  const direct = req.socket.remoteAddress ?? '';
  if (hops <= 0) return direct;
  const chain = String(req.headers['x-forwarded-for'] ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  // Only the entries the proxies added count: what the caller wrote comes before them.
  return chain[Math.max(0, chain.length - hops)] ?? direct;
}

export interface GameServer {
  readonly port: number;
  readonly lobby: Lobby;
  close(): Promise<void>;
}

export async function startServer(o: ServerOptions): Promise<GameServer> {
  const {
    rate = 100, burst = 150, heartbeatMs = 5000, helloMs = 5000,
    maxConnections = CFG.online.maxConnections, maxPerIp = CFG.online.maxPerIp, maxRooms = CFG.online.maxRooms,
    maxMessageBytes = MAX_MESSAGE_BYTES, allowedOrigins = [], trustProxy = 0, log = () => {},
  } = o;
  const lobby = new Lobby(
    o.seed,
    { ...(o.votePeriod ? { period: o.votePeriod } : {}), ...(o.voteOpen ? { open: o.voteOpen } : {}) },
    { maxRooms, maxSpectators: o.maxSpectators, roomIdleSeconds: o.roomIdleSeconds, bet: o.bet, log },
  );
  const files = o.staticDir ? staticFiles(o.staticDir) : null;
  const started = performance.now();
  const wss = new WebSocketServer({ noServer: true, maxPayload: maxMessageBytes });
  const perIp = new Map<string, number>();
  const alive = new WeakMap<WebSocket, boolean>();
  let connections = 0, serial = 0;

  const http = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { allow: 'GET, HEAD' }).end(); return; }
    if (path === '/health') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({
        status: 'ok', protocol: PROTOCOL, uptime: Math.round((performance.now() - started) / 1000),
        rooms: lobby.rooms.size, maxRooms, connections: wss.clients.size, maxConnections,
      }));
      return;
    }
    if (!files) { res.writeHead(404).end(); return; }
    files(req, res, path).catch(() => {
      log(`[http] file error`);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  http.requestTimeout = 30_000;

  http.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    const path = (req.url ?? '/').split('?')[0];
    const origin = String(req.headers.origin ?? '');
    const status = path !== '/' && path !== '/ws' ? 404 : allowedOrigins.length && !allowedOrigins.includes(origin) ? 403 : 0;
    if (status) {
      log(`[ws] refused (${status === 403 ? 'origin' : 'path'}) ip=${maskIp(clientIp(req, trustProxy))}`);
      socket.end(`HTTP/1.1 ${status} ${STATUS_CODES[status]}\r\nConnection: close\r\n\r\n`);
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(o.port, o.host ?? '127.0.0.1', () => { http.off('error', reject); resolve(); });
  });

  wss.on('connection', (socket: WebSocket, req: IncomingMessage) => {
    const ip = clientIp(req, trustProxy);
    socket.on('error', () => {}); // oversized frames and the like: 'close' follows
    const same = perIp.get(ip) ?? 0;
    const refused = connections >= maxConnections ? 'server full' : same >= maxPerIp ? 'too many from one address' : '';
    if (refused) {
      log(`[ws] refused (${refused}) ip=${maskIp(ip)}`);
      socket.close(1013, 'busy');
      return;
    }
    const id = ++serial;
    connections++;
    perIp.set(ip, same + 1);
    log(`[ws] #${id} open ip=${maskIp(ip)} connections=${connections}`);
    const link: Link = {
      send: (msg) => {
        if (socket.readyState !== socket.OPEN) return;
        if (socket.bufferedAmount > MAX_BUFFERED) socket.terminate();
        else socket.send(JSON.stringify(msg));
      },
      close: () => socket.close(4000, 'replaced'),
    };
    let session: Session | null = null;
    let tokens = burst, last = performance.now(), dropped = 0, invalid = 0;
    const mute = setTimeout(() => socket.terminate(), helloMs);
    alive.set(socket, true);
    socket.on('pong', () => alive.set(socket, true));
    socket.on('message', (data, isBinary) => {
      const now = performance.now();
      tokens = Math.min(burst, tokens + ((now - last) / 1000) * rate);
      last = now;
      if (tokens < 1) { if (++dropped > MAX_DROPPED) socket.close(1008, 'rate'); return; }
      tokens--;
      const msg = isBinary ? null : parseClient(String(data));
      if (!msg) { if (++invalid > MAX_INVALID) socket.close(1008, 'invalid'); return; }
      if (msg.t === 'hello') {
        if (session) return;
        clearTimeout(mute);
        session = lobby.hello(link, msg.name, msg.token, ip);
      } else if (session && session.link === link) lobby.handle(session, msg);
    });
    socket.on('close', (code) => {
      clearTimeout(mute);
      connections--;
      const left = perIp.get(ip)! - 1;
      if (left) perIp.set(ip, left);
      else perIp.delete(ip);
      log(`[ws] #${id} closed code=${code} connections=${connections}`);
      if (session) lobby.drop(session, link);
    });
  });

  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!alive.get(socket)) { socket.terminate(); continue; }
      alive.set(socket, false);
      socket.ping();
    }
  }, heartbeatMs);

  const metrics = o.metricsSeconds ? startMetrics(o.metricsSeconds, lobby, () => connections, log) : null;

  // Fixed 60 Hz whatever the timer's grain; a long stall is not caught up beyond 0.25 s.
  let clock: ReturnType<typeof setInterval> | undefined;
  if (!o.manual) {
    let prev = performance.now(), acc = 0;
    clock = setInterval(() => {
      const now = performance.now();
      const elapsed = (now - prev) / 1000;
      if (elapsed > 0.25) metrics?.dropped((elapsed - 0.25) * 1000);
      acc += Math.min(0.25, elapsed);
      prev = now;
      while (acc >= DT) {
        if (metrics) {
          // Late by what has piled up beyond this tick's own step.
          const lag = (acc - DT) * 1000, t = performance.now();
          lobby.tick();
          metrics.tick(performance.now() - t, lag);
        } else lobby.tick();
        acc -= DT;
      }
    }, 4);
  }

  const address = http.address();
  let closing: Promise<void> | null = null;
  return {
    port: typeof address === 'object' && address ? address.port : o.port,
    lobby,
    // 1012 "service restart": the clients try to come back; those that do not answer are cut.
    close: () => (closing ??= new Promise<void>((resolve) => {
      clearInterval(clock);
      clearInterval(heartbeat);
      metrics?.stop();
      for (const socket of wss.clients) socket.close(1012, 'restart');
      const cut = setTimeout(() => { for (const socket of wss.clients) socket.terminate(); }, CLOSE_GRACE_MS);
      http.close(() => { clearTimeout(cut); resolve(); });
      http.closeAllConnections();
      wss.close();
    })),
  };
}
