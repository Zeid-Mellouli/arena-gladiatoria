// `npm run load`: starts the production server on a free local port and drives it with headless
// clients speaking the real protocol: rooms of 5 who walk and strike at 60 orders a second, vote and
// cheer once out and start again, plus spectators. Prints the server's own measures (METRICS_SECONDS)
// and the bytes the clients received. Nothing leaves this machine.
//   node tools/load.mjs [--seconds=180] [--warmup=15] [--rooms=5] [--spectators=50]
//                       [--heap=MB] [--vote-period=8] [--vote-open=3] [--json]
// The server must be built (npm run build:prod, done by `npm run load`).
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';

const root = fileURLToPath(new URL('..', import.meta.url));
const CFG = JSON.parse(readFileSync(`${root}data/config.json`, 'utf8'));
const PROTOCOL = Number(/PROTOCOL\s*=\s*(\d+)/.exec(readFileSync(`${root}shared/net/version.ts`, 'utf8'))[1]);
// Same bins as server/metrics.ts.
const HIST_MIN = 0.001, HIST_BASE = 1.05;

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? '1']; }));
const SECONDS = Number(args.seconds ?? 180);
const WARMUP = Number(args.warmup ?? 15);
const ROOMS = Number(args.rooms ?? 5);
const SPECTATORS = Number(args.spectators ?? 50);
const PLAYERS = CFG.online.maxPlayers;
const WINDOW = 5;
const total = ROOMS * PLAYERS + SPECTATORS;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let stopping = false, unexpected = 0, inputsSent = 0, votes = 0, cheers = 0, fights = 0;
const errors = {};
const windows = [];

const server = spawn(process.execPath, [...(args.heap ? [`--max-old-space-size=${args.heap}`] : []), 'dist-server/main.js', '--prod'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: {
    ...process.env, HOST: '127.0.0.1', PORT: '0', METRICS_SECONDS: String(WINDOW),
    MAX_ROOMS: String(Math.max(1, ROOMS)), MAX_CONNECTIONS: String(total + 10), MAX_CONNECTIONS_PER_IP: String(total + 10),
    MAX_SPECTATORS: String(CFG.online.maxSpectators),
    // Ballots far more often than in the game, so that beasts are on the sand most of the time.
    VOTE_PERIOD: args['vote-period'] ?? '8', VOTE_OPEN: args['vote-open'] ?? '3',
  },
});
process.on('exit', () => server.kill());
let tail = '', errTail = '';
server.stderr.on('data', (d) => { errTail = (errTail + d).slice(-3000); });
const port = await new Promise((resolve, reject) => {
  server.once('exit', (code) => reject(new Error(`server exited (${code}) ${errTail}`)));
  server.stdout.on('data', (d) => {
    const lines = (tail + d).split('\n');
    tail = lines.pop();
    for (const line of lines) {
      const found = /\[server\] .*port (\d+)/.exec(line);
      if (found) resolve(Number(found[1]));
      const m = line.indexOf('[metrics] ');
      if (m >= 0) windows.push({ at: performance.now(), ...JSON.parse(line.slice(m + 10)) });
    }
  });
});
server.removeAllListeners('exit');
let died = null;
server.on('exit', (code, signal) => { if (!stopping) died = `code=${code} signal=${signal}`; });
console.log(`server pid ${server.pid}, port ${port}`);

class Client {
  constructor(name, onMessage) {
    this.snap = null;
    this.seq = 0;
    this.ballot = -1;
    this.nextCheer = 0;
    this.socket = new WebSocket(`ws://127.0.0.1:${port}`);
    this.welcome = new Promise((resolve, reject) => {
      this.socket.on('error', reject);
      this.socket.on('open', () => this.send({ t: 'hello', v: PROTOCOL, name, token: '' }));
      this.socket.on('message', (data) => {
        const msg = JSON.parse(String(data));
        if (msg.t === 'welcome') resolve();
        else if (msg.t === 'snap') this.snap = msg;
        else if (msg.t === 'error') errors[msg.code] = (errors[msg.code] ?? 0) + 1;
        onMessage(this, msg);
      });
    });
    this.socket.on('close', () => { if (!stopping) unexpected++; });
  }
  send(msg) { if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(msg)); }
  /** TCP payload bytes (WebSocket frames included, TCP/IP and TLS headers not). */
  bytes() { return { in: this.socket._socket?.bytesRead ?? 0, out: this.socket._socket?.bytesWritten ?? 0 }; }
  /** Votes for a beast (the same one for a whole room, so ties do not cancel it) and cheers. */
  crowd(now) {
    const v = this.snap?.vote;
    if (!v) return;
    if (v.open && v.id !== this.ballot) {
      this.ballot = v.id;
      const beasts = v.options.filter((o) => o !== 'nothing');
      this.send({ t: 'vote', ballot: v.id, option: beasts[v.id % beasts.length] });
      votes++;
    }
    if (now >= this.nextCheer) {
      this.nextCheer = now + CFG.online.gauge.minInterval * 1000 + 100;
      this.send({ t: 'cheer' });
      cheers++;
    }
  }
}

const rooms = [];
const players = [];
const spectators = [];

function onPlayer(c, msg) {
  const room = c.room;
  if (msg.t === 'room') {
    c.slot = msg.you;
    room.code = msg.code;
    room.phase = msg.phase;
    if (msg.phase !== 'lobby') return;
    c.snap = null;
    const me = msg.players.find((p) => p.slot === msg.you);
    if (msg.you !== msg.host) { if (!me.ready) c.send({ t: 'ready', ready: true }); }
    else if (msg.players.length === PLAYERS && msg.players.every((p) => p.slot === msg.host || p.ready) && !room.starting) {
      room.starting = true;
      c.send({ t: 'start' });
    }
  } else if (msg.t === 'start') {
    c.snap = null;
    c.fighting = true;
    if (c === room.host) { room.starting = false; fights++; }
  } else if (msg.t === 'result') {
    c.fighting = false;
    c.snap = null;
    if (c === room.host) setTimeout(() => c.send({ t: 'lobby' }), 1000);
  }
}

/** Sends one order if this player is alive and fighting, as the real client does: toward the nearest foe, strikes, some guard and rolls. */
function order(c) {
  const snap = c.snap;
  const me = snap?.ps.find((p) => p[0] === c.slot);
  if (!c.fighting || !me || me[5] === 'dead' || snap.cd > 0) return;
  let tx = 0, tz = 0, best = Infinity;
  for (const p of snap.ps) {
    const d = Math.hypot(p[1] - me[1], p[2] - me[2]);
    if (p[0] !== c.slot && p[5] !== 'dead' && d < best) { best = d; tx = p[1]; tz = p[2]; }
  }
  if (snap.beast && snap.beast.action !== 'dead' && c.slot % 2 === 0) {
    tx = snap.beast.x; tz = snap.beast.z; best = Math.hypot(tx - me[1], tz - me[2]);
  }
  const n = ++c.seq + c.slot * 23;
  const far = best > 1.7 && best < Infinity;
  // Circling when close; strikes spaced out so that fights last.
  const mx = far ? (tx - me[1]) / best : Math.sin(n / 30), mz = far ? (tz - me[2]) / best : Math.cos(n / 30);
  c.send({
    t: 'in', s: c.seq, mx: Math.round(mx * 1000) / 1000, mz: Math.round(mz * 1000) / 1000, ax: tx, az: tz,
    a: !far && n % 100 === 0, b: n % 150 < 50, r: n % 211 === 0, e: !far && n % 700 === 0,
  });
  inputsSent++;
}

try {
  // The idle server first.
  await wait(WINDOW * 2000 + 500);
  const idle = windows.at(-1);

  for (let r = 0; r < ROOMS; r++) {
    const room = { code: '', phase: 'lobby', starting: false, host: null };
    rooms.push(room);
    for (let i = 0; i < PLAYERS; i++) {
      const c = new Client(`J${r}-${i}`, onPlayer);
      c.room = room;
      players.push(c);
      await c.welcome;
      if (i === 0) {
        room.host = c;
        c.send({ t: 'create' });
        while (!room.code) await wait(10);
      } else c.send({ t: 'join', code: room.code });
    }
  }
  while (ROOMS && fights < ROOMS) await wait(50);
  for (let i = 0; i < SPECTATORS; i++) {
    const c = new Client(`S${i}`, () => {});
    spectators.push(c);
    await c.welcome;
    if (ROOMS) c.send({ t: 'watch', code: rooms[i % ROOMS].code });
  }

  const everyone = [...players, ...spectators];
  const started = performance.now();
  let steps = 0, pings = 0;
  const loop = setInterval(() => {
    const now = performance.now();
    const due = Math.floor(((now - started) / 1000) * 60);
    // After a stall, orders are skipped rather than burst past the server's rate limit.
    if (due - steps > 30) steps = due - 30;
    for (; steps < due; steps++) {
      for (const c of players) order(c);
      if (steps % 60 === 0) for (const c of everyone) c.send({ t: 'ping', n: ++pings });
    }
    // Eliminated players join the stands.
    for (const c of players) {
      const me = c.snap?.ps.find((p) => p[0] === c.slot);
      if (c.fighting && me?.[5] === 'dead') c.crowd(now);
    }
    for (const c of spectators) c.crowd(now);
  }, 8);

  await wait(WARMUP * 1000);
  const from = performance.now(), base = everyone.map((c) => c.bytes()), sent0 = inputsSent;
  while (performance.now() - from < SECONDS * 1000 && !died) await wait(500);
  const seconds = (performance.now() - from) / 1000;
  const now = everyone.map((c) => c.bytes());
  const inputRate = (inputsSent - sent0) / seconds;
  clearInterval(loop);
  // Only the windows that lie entirely inside the measure.
  const kept = windows.filter((w) => w.at - w.seconds * 1000 >= from && w.at <= from + seconds * 1000 + 100);
  stopping = true;
  for (const c of everyone) c.socket.terminate();

  const sum = (f) => kept.reduce((a, w) => a + f(w), 0);
  const max = (f) => kept.reduce((a, w) => Math.max(a, f(w)), 0);
  const hist = (key) => {
    const bins = {};
    for (const w of kept) for (const [k, n] of Object.entries(w[key].bins)) bins[k] = (bins[k] ?? 0) + n;
    const n = sum((w) => w[key].n), worst = max((w) => w[key].max);
    const at = (q) => {
      let seen = 0;
      for (const k of Object.keys(bins).map(Number).sort((a, b) => a - b)) {
        seen += bins[k];
        if (seen >= q * n) return Math.min(worst, HIST_MIN * HIST_BASE ** k);
      }
      return 0;
    };
    return { n, mean: sum((w) => w[key].sum) / n, p95: at(0.95), p99: at(0.99), max: worst };
  };
  const rate = (list, dir) => {
    let a = 0;
    for (const c of list) { const i = everyone.indexOf(c); a += now[i][dir] - base[i][dir]; }
    return list.length ? a / list.length / seconds : 0;
  };
  const measured = sum((w) => w.seconds);
  const out = {
    rooms: ROOMS, spectators: SPECTATORS, seconds, heapLimitMb: args.heap ? Number(args.heap) : null,
    idle: idle && { cpuPct: idle.cpuMs / idle.seconds / 10, rssMb: idle.rss / 1e6, heapMb: idle.heapUsed / 1e6 },
    cpuPct: sum((w) => w.cpuMs) / measured / 10, cpuPctPeakWindow: max((w) => w.cpuMs / w.seconds / 10),
    rssPeakMb: max((w) => w.rssPeak) / 1e6, rssMeanMb: sum((w) => w.rss) / kept.length / 1e6,
    heapPeakMb: max((w) => w.heapPeak) / 1e6, heapTotalMb: max((w) => w.heapTotal) / 1e6,
    ticksPerSecond: sum((w) => w.tick.n) / measured, tickMs: hist('tick'), lagMs: hist('lag'), droppedMs: sum((w) => w.dropped),
    fighting: sum((w) => w.fighting) / kept.length, beasts: sum((w) => w.beasts) / kept.length,
    playerDownKBs: rate(players, 'in') / 1000, playerUpKBs: rate(players, 'out') / 1000,
    spectatorDownKBs: rate(spectators, 'in') / 1000, spectatorUpKBs: rate(spectators, 'out') / 1000,
    inputsPerSecond: inputRate, orderingShare: ROOMS ? inputRate / (players.length * 60) : 0,
    fights, votes, cheers, errors, unexpectedCloses: unexpected, serverDied: died,
  };
  out.egressKBs = out.playerDownKBs * players.length + out.spectatorDownKBs * spectators.length;

  const f = (v, d = 1) => v.toFixed(d);
  const times = (h) => `mean ${f(h.mean, 3)}, p95 ${f(h.p95, 3)}, p99 ${f(h.p99, 3)}, max ${f(h.max, 2)} ms`;
  console.log([
    `LOCAL MEASURE: ${cpus()[0].model.trim()}, ${cpus().length} threads, Node ${process.version}, ${process.platform}; server and clients on this machine`,
    `load: ${ROOMS} rooms x ${PLAYERS} players + ${SPECTATORS} spectators, ${f(seconds, 0)} s${args.heap ? `, heap limit ${args.heap} MB` : ''}`,
    `activity: ${f(out.fighting)} rooms fighting, ${f(out.beasts)} beasts alive (means), ${fights} fights started, ${f(inputRate, 0)} orders/s sent (${f(out.orderingShare * 100, 0)} % of ${players.length} x 60: the rest are dead or between fights), ${votes} votes, ${cheers} cheers`,
    out.idle ? `idle: CPU ${f(out.idle.cpuPct)} % of a core, RSS ${f(out.idle.rssMb)} MB, heap ${f(out.idle.heapMb)} MB` : '',
    `CPU: mean ${f(out.cpuPct)} % of a core, worst ${WINDOW} s ${f(out.cpuPctPeakWindow)} %`,
    `memory: RSS peak ${f(out.rssPeakMb)} MB (mean ${f(out.rssMeanMb)}), heap used peak ${f(out.heapPeakMb)} MB`,
    `tick time: ${times(out.tickMs)} (${f(out.ticksPerSecond)} ticks/s)`,
    `tick lag: ${times(out.lagMs)}; dropped ${f(out.droppedMs, 0)} ms`,
    `per player: ${f(out.playerDownKBs)} kB/s down, ${f(out.playerUpKBs)} kB/s up; per spectator: ${f(out.spectatorDownKBs)} kB/s down, ${f(out.spectatorUpKBs, 2)} kB/s up`,
    `server egress: ${f(out.egressKBs)} kB/s = ${f(out.egressKBs * 3600 / 1e6, 2)} GB per hour at this load (without TCP/IP and TLS headers)`,
    `errors: ${JSON.stringify(errors)}, unexpected closes ${unexpected}${died ? `, SERVER DIED ${died}\n${errTail}` : ''}`,
  ].filter(Boolean).join('\n'));
  if (args.json) console.log(JSON.stringify(out));
  process.exitCode = died || unexpected || !kept.length ? 1 : 0;
} catch (error) {
  console.error(error, errTail);
  process.exitCode = 1;
} finally {
  stopping = true;
  server.kill();
}
process.exit();
