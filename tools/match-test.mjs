// Whole online matches, in real time, against the built server (npm run server:build), with 5 headless
// clients speaking the real protocol: create, join, ready, start, orders at 60 Hz, result.
// No faster clock, no changed setting. Exits with a non-zero code if a result is wrong.
//   node tools/match-test.mjs [combat] [egalite] [vies]      (none given: all three, about 12 minutes)
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';

const root = fileURLToPath(new URL('..', import.meta.url));
const CFG = JSON.parse(readFileSync(`${root}data/config.json`, 'utf8'));
const O = CFG.online;
const PROTOCOL = Number(/PROTOCOL\s*=\s*(\d+)/.exec(readFileSync(`${root}shared/net/version.ts`, 'utf8'))[1]);
const PLAYERS = 5;
const HP = 200, LIMIT = 300;
/** Seconds from the start message to the result of a fight that goes to the limit. */
const FULL = O.countdown + LIMIT + CFG.flow.defeatDelay;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const s1 = (ms) => (ms / 1000).toFixed(1);

let failures = 0;
function check(ok, label) {
  if (!ok) { failures++; console.log(`  ECHEC : ${label}`); }
  return ok;
}

// The server gets the settings of data/config.json only: any override of the environment is removed.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(SEED|VOTE_|BET_|MAX_|ROOM_|STATIC_DIR|ALLOWED_|TRUST_|METRICS_)/i.test(k)));
const server = spawn(process.execPath, ['dist-server/main.js'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, HOST: '127.0.0.1', PORT: '0' } });
process.on('exit', () => server.kill());
let log = '';
const port = await new Promise((resolve, reject) => {
  const read = (d) => {
    log = (log + d).slice(-20000);
    const found = /\[server\] .*port (\d+)/.exec(log);
    if (found) resolve(Number(found[1]));
  };
  server.stdout.on('data', read);
  server.stderr.on('data', read);
  server.once('exit', (code) => reject(new Error(`serveur arrêté (${code}) : ${log}`)));
});
console.log(`serveur construit : pid ${server.pid}, port libre ${port}`);

class Client {
  constructor(name) {
    this.name = name;
    this.slot = -1;
    this.seq = 0;
    this.room = null;
    this.snap = null;
    this.result = null;
    this.startedAt = 0;
    this.resultAt = 0;
    this.errors = [];
    this.closed = false;
    this.leaving = false;
    this.onSnap = null;
    this.socket = new WebSocket(`ws://127.0.0.1:${port}`);
    this.welcome = new Promise((resolve, reject) => {
      this.socket.on('error', reject);
      this.socket.on('open', () => this.send({ t: 'hello', v: PROTOCOL, name, token: '' }));
      this.socket.on('message', (data) => {
        const msg = JSON.parse(String(data));
        if (msg.t === 'welcome') resolve();
        else if (msg.t === 'room') { this.room = msg; this.slot = msg.you; }
        else if (msg.t === 'start') this.startedAt = performance.now();
        else if (msg.t === 'snap') { this.snap = msg; this.onSnap?.(msg); }
        else if (msg.t === 'result') { this.result = msg.ranking; this.resultAt = performance.now(); }
        else if (msg.t === 'error') this.errors.push(msg.code);
      });
    });
    this.socket.on('close', () => { if (!this.leaving) this.closed = true; });
  }
  send(msg) { if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(msg)); }
  me() { return this.snap?.ps.find((p) => p[0] === this.slot); }
  order({ mx = 0, mz = 0, ax, az, a = false, e = false }) {
    this.send({ t: 'in', s: ++this.seq, mx, mz, ax, az, a, b: false, r: false, e });
  }
}

async function until(condition, ms, label) {
  const end = performance.now() + ms;
  while (!condition()) {
    if (performance.now() > end) throw new Error(`délai dépassé : ${label}`);
    await wait(10);
  }
}

/** Walks toward (x, z); a walker held back (column, body) steps aside for a moment. */
function walk(c, x, z) {
  const me = c.me();
  let h = Math.atan2(x - me[1], z - me[2]);
  if (c.seq % 30 === 0) {
    if (c.last && Math.hypot(me[1] - c.last[0], me[2] - c.last[1]) < 0.4) c.aside = c.seq + 30;
    c.last = [me[1], me[2]];
  }
  if (c.seq < (c.aside ?? 0)) h += Math.PI / 2;
  return { mx: Math.round(Math.sin(h) * 1000) / 1000, mz: Math.round(Math.cos(h) * 1000) / 1000 };
}

/** Combat: everybody goes for the nearest living foe and strikes. */
function brawl(c) {
  const me = c.me();
  let foe = null, best = Infinity;
  for (const p of c.snap.ps) {
    const d = Math.hypot(p[1] - me[1], p[2] - me[2]);
    if (p[0] !== c.slot && p[5] !== 'dead' && d < best) { best = d; foe = p; }
  }
  if (!foe) return c.order({ ax: me[1], az: me[2] });
  const move = best > 1.6 ? walk(c, foe[1], foe[2]) : {};
  const n = c.seq + c.slot * 7;
  c.order({ ...move, ax: foe[1], az: foe[2], a: best <= 2 && n % 20 === 0, e: best <= 2 && n % 240 === 0 });
}

/** Nobody touches anybody: orders keep coming, all empty. */
function stand(c) {
  const me = c.me();
  c.order({ ax: me[1], az: me[2] });
}

/** Slot 0 gives slot k exactly k single blows of the sword, then everybody stands still. */
function scripted(c, hurt) {
  if (c.slot !== 0) return stand(c);
  const target = c.snap.ps.find((p) => p[0] > 0 && (hurt[p[0]] ?? 0) < p[0]);
  if (!target) return stand(c);
  const me = c.me();
  const d = Math.hypot(target[1] - me[1], target[2] - me[2]);
  if (d > 1.7) return c.order({ ...walk(c, target[1], target[2]), ax: target[1], az: target[2] });
  // One press every 1.5 s: past the combo window, each blow is the first of the combo.
  const a = c.seq >= (c.nextBlow ?? 0);
  if (a) c.nextBlow = c.seq + 90;
  c.order({ ax: target[1], az: target[2], a });
}

async function match(kind, title) {
  console.log(`\n=== ${title} ===`);
  const before = failures;
  const clients = [];
  for (let i = 0; i < PLAYERS; i++) {
    const c = new Client(`Test ${i + 1}`);
    clients.push(c);
    await c.welcome;
    if (i === 0) c.send({ t: 'create' });
    else c.send({ t: 'join', code: clients[0].room.code });
    await until(() => c.room, 5000, 'entrée dans la salle');
  }
  const host = clients[0];
  for (const c of clients.slice(1)) c.send({ t: 'ready', ready: true });
  await until(() => host.room.players.length === PLAYERS && host.room.players.every((p) => p.slot === host.room.host || p.ready), 5000, 'tous prêts');

  // What the host sees of the fight, from its snapshots.
  const seen = { first: null, gongAt: 0, taken: {}, dealt: {}, kills: {}, blows: {}, outs: [], votes: new Map(), beasts: 0, last: null };
  host.onSnap = (snap) => {
    seen.first ??= snap;
    seen.last = snap;
    for (const [type, who, by, , , value] of snap.ev) {
      if (type === 'gong') seen.gongAt = performance.now();
      if (type === 'out') { seen.outs.push({ slot: who, k: snap.k }); seen.kills[by] = (seen.kills[by] ?? 0) + 1; }
      if (type === 'roar') seen.beasts++;
      if (type !== 'hurt') continue;
      seen.taken[who] = (seen.taken[who] ?? 0) + value;
      seen.dealt[by] = (seen.dealt[by] ?? 0) + value;
      seen.blows[who] = (seen.blows[who] ?? 0) + 1;
    }
    if (snap.vote.open && !seen.votes.has(snap.vote.id)) {
      seen.votes.set(snap.vote.id, { at: (performance.now() - seen.gongAt) / 1000, options: snap.vote.options });
    }
  };

  const clock = new Date().toLocaleTimeString('fr-FR');
  host.send({ t: 'start' });
  await until(() => clients.every((c) => c.startedAt), 5000, 'lancement');

  const t0 = host.startedAt;
  let steps = 0, report = 60;
  const loop = setInterval(() => {
    const elapsed = (performance.now() - t0) / 1000;
    const due = Math.floor(elapsed * 60);
    // After a stall, orders are skipped rather than burst past the server's rate limit.
    if (due - steps > 30) steps = due - 30;
    for (; steps < due; steps++) {
      for (const c of clients) {
        const me = c.me();
        if (c.result || !me || me[5] === 'dead' || c.snap.cd > 0) continue;
        if (kind === 'combat') brawl(c);
        else if (kind === 'egalite') stand(c);
        else scripted(c, seen.blows);
      }
    }
    if (elapsed >= report) {
      console.log(`  ... ${report} s, PV ${host.snap.ps.map((p) => p[4]).join('/')}`);
      report += 60;
    }
  }, 8);
  try {
    await until(() => clients.every((c) => c.result), (FULL + 20) * 1000, 'résultat');
  } finally {
    clearInterval(loop);
  }

  const ranking = host.result;
  const startToResult = host.resultAt - t0, gongToResult = host.resultAt - seen.gongAt;
  const finalHp = Object.fromEntries(seen.last.ps.map((p) => [p[0], p[4]]));
  const startHp = seen.first.ps.map((p) => p[4]);
  console.log(`  lancé à ${clock}, résultat à ${new Date().toLocaleTimeString('fr-FR')}`);
  console.log(`  durée à l'horloge : ${s1(startToResult)} s (lancement -> résultat), ${s1(gongToResult)} s (gong -> résultat) ; ${seen.last.k} pas serveur`);
  console.log(`  PV de départ : ${startHp.join('/')}`);
  console.log('  place  joueur   classe     PV fin  dégâts  éliminations');
  for (const r of ranking) {
    console.log(`  ${String(r.place).padEnd(6)} ${r.name.padEnd(8)} ${r.cls.padEnd(10)} ${String(finalHp[r.slot]).padEnd(7)} ${String(r.dealt).padEnd(7)} ${r.kills}`);
  }
  const votes = [...seen.votes.values()];
  console.log(`  votes ouverts observés : ${votes.length}${votes.length ? ` (à ${votes.map((v) => `${v.at.toFixed(1)} s [${v.options.join(',')}]`).join(' ; ')} après le gong)` : ''} ; bêtes entrées : ${seen.beasts}`);

  check(startHp.length === PLAYERS && startHp.every((h) => h === HP), `PV de départ attendus : ${HP}`);
  check(ranking.length === PLAYERS && new Set(ranking.map((r) => r.slot)).size === PLAYERS, 'le classement contient les 5 joueurs');
  check(clients.every((c) => JSON.stringify(c.result) === JSON.stringify(ranking)), 'les 5 clients reçoivent le même résultat');
  check(seen.gongAt > 0, 'le gong a été reçu');
  for (const r of ranking) {
    check(r.dealt === (seen.dealt[r.slot] ?? 0), `dégâts de ${r.name} : ${r.dealt}, coups observés ${seen.dealt[r.slot] ?? 0}`);
    check(r.kills === (seen.kills[r.slot] ?? 0), `éliminations de ${r.name}`);
    check(finalHp[r.slot] === Math.max(0, HP - (seen.taken[r.slot] ?? 0)), `PV finaux de ${r.name} : ${finalHp[r.slot]}, dégâts subis ${seen.taken[r.slot] ?? 0}`);
  }

  if (kind === 'combat') {
    const alive = ranking.filter((r) => finalHp[r.slot] > 0);
    check(alive.length === 1 && ranking[0] === alive[0], 'un seul survivant, classé premier');
    check(ranking.filter((r) => r.place === 1).length === 1, 'un seul vainqueur');
    check(seen.outs.length === PLAYERS - 1, '4 éliminations');
    check(startToResult < FULL * 1000 - 1000, 'fin avant la limite de temps');
    // Last out ranks highest; two falls inside one snapshot may be one same step.
    const outAt = Object.fromEntries(seen.outs.map((o) => [o.slot, o.k]));
    ranking.forEach((r, i) => {
      const above = ranking[i - 1];
      const together = above && outAt[above.slot] === outAt[r.slot];
      if (i > 1) check(outAt[above.slot] >= outAt[r.slot], `ordre des éliminations (${above.name} / ${r.name})`);
      if (!together) check(r.place === i + 1, `place de ${r.name} : ${r.place}, attendue ${i + 1}`);
    });
  } else {
    check(Math.abs(startToResult / 1000 - FULL) < 3, `durée attendue ${FULL} s (3 de décompte + ${LIMIT} + ${CFG.flow.defeatDelay} avant le résultat)`);
    check(Math.abs(gongToResult / 1000 - (LIMIT + CFG.flow.defeatDelay)) < 3, `gong -> résultat attendu ${LIMIT + CFG.flow.defeatDelay} s`);
    check(seen.outs.length === 0, 'aucune élimination');
    check(votes.length === 4 && votes.every((v, i) => Math.abs(v.at - 60 * (i + 1)) < 3), '4 votes, à 60, 120, 180 et 240 s');
    if (kind === 'egalite') {
      check(ranking.every((r) => finalHp[r.slot] === HP && r.dealt === 0), `tous à ${HP} PV, aucun dégât`);
      check(ranking.every((r) => r.place === 1), 'égalité : tous à la place 1');
    } else {
      const sword = CFG.classes.sword.weapon.hits[0].damage;
      check(ranking.every((r, i) => r.slot === i && r.place === i + 1), 'places 1 à 5 dans l\'ordre des vies');
      check(ranking.every((r) => finalHp[r.slot] === HP - sword * r.slot), `PV attendus ${[0, 1, 2, 3, 4].map((k) => HP - sword * k).join('/')}`);
    }
  }
  const errors = clients.flatMap((c) => c.errors);
  check(!errors.length, `erreurs du serveur : ${errors.join(',')}`);
  check(!clients.some((c) => c.closed), 'aucune coupure');
  for (const c of clients) { c.leaving = true; c.send({ t: 'leave' }); c.socket.close(); }
  console.log(`  => ${failures === before ? 'OK' : 'FAUX'}`);
}

const SCENARIOS = {
  combat: 'Combat jusqu\'à un vainqueur',
  egalite: 'Temps écoulé sans un coup : égalité',
  vies: 'Temps écoulé avec des vies différentes : un vainqueur',
};
const asked = process.argv.slice(2);
try {
  for (const kind of asked.length ? asked : Object.keys(SCENARIOS)) {
    if (!SCENARIOS[kind]) throw new Error(`scénario inconnu : ${kind}`);
    await match(kind, SCENARIOS[kind]);
  }
} catch (error) {
  failures++;
  console.error(error.message, '\n', log.slice(-2000));
} finally {
  const gone = server.exitCode !== null || new Promise((r) => server.once('exit', r));
  server.kill();
  await gone;
  console.log(`\nserveur arrêté. ${failures ? `${failures} échec(s)` : 'tous les résultats sont justes'}`);
}
process.exit(failures ? 1 : 0);
