// Usage: node check-levels.cjs <game dir>
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
const A = JSON.parse(fs.readFileSync(path.join(dir, 'data/levels/arena.json'), 'utf8'));
const W = JSON.parse(fs.readFileSync(path.join(dir, 'data/levels/waves.json'), 'utf8'));
const T = JSON.parse(fs.readFileSync(path.join(dir, 'data/text/fr.json'), 'utf8'));
const fails = [];
const ok = (cond, msg) => { if (!cond) fails.push(msg); return cond; };
const f2 = (n) => n.toFixed(2);
const R = { player: 0.45, enemy: Number(process.argv[3] ?? 0.6), boss: Number(process.argv[4] ?? 0.75) }; // retiarius/murmillo max, boss
const a = A.playable.halfX, b = A.playable.halfZ;
const inPlayable = (x, z, r = 0) => (x / (a - r)) ** 2 + (z / (b - r)) ** 2 <= 1 + 1e-9;
const inSand = (x, z) => (x / A.sand.halfX) ** 2 + (z / A.sand.halfZ) ** 2 <= 1;
// distance from a point to the playable ellipse boundary (dense sampling)
const N = 72000;
const edge = Array.from({ length: N }, (_, i) => { const t = (i / N) * 2 * Math.PI; return [a * Math.cos(t), b * Math.sin(t)]; });
const distEdge = (x, z) => Math.min(...edge.map(([ex, ez]) => Math.hypot(ex - x, ez - z)));

// 1. band and sizes
ok(A.sand.halfX - A.playable.halfX === A.unplayableBand && A.sand.halfZ - A.playable.halfZ === A.unplayableBand, 'band != 2 m');
console.log(`sable ${2 * A.sand.halfX} x ${2 * A.sand.halfZ} m, jouable ${2 * a} x ${2 * b} m, bande ${A.unplayableBand} m`);

// 2. start and entries inside the playable ellipse (with body radius)
const s = A.playerStart;
const sv = (s.x / a) ** 2 + (s.z / b) ** 2;
ok(inPlayable(s.x, s.z, R.player), 'start outside');
console.log(`depart (${s.x}, ${s.z}) : (x/a)^2+(z/b)^2 = ${f2(sv)} <= 1 ; dans l'ellipse reduite du rayon joueur : ${inPlayable(s.x, s.z, R.player)}`);
for (const g of A.gates) {
  const e = g.entry;
  const v = (e.x / a) ** 2 + (e.z / b) ** 2;
  const rr = g.id === 'north' ? R.boss : R.enemy;
  ok(inPlayable(e.x, e.z, rr), `entry ${g.id} outside`);
  ok(Math.abs((g.x / A.sand.halfX) ** 2 + (g.z / A.sand.halfZ) ** 2 - 1) < 1e-9, `gate ${g.id} not on sand edge`);
  // spawn slots: behind the wall, in file, path to entry goes through the opening
  let pathOk = true, spacingOk = true;
  g.spawnSlots.forEach((p, i) => {
    ok(!inSand(p.x, p.z), `slot ${g.id}/${i} not behind the wall`);
    if (i > 0) { const q = g.spawnSlots[i - 1]; if (Math.hypot(p.x - q.x, p.z - q.z) < 2 * R.boss) spacingOk = false; }
    // lateral offset of the walk segment when crossing the wall thickness (depth 0..thickness behind sand edge)
    for (let k = 0; k <= 100; k++) {
      const t = k / 100, x = p.x + (e.x - p.x) * t, z = p.z + (e.z - p.z) * t;
      const depth = (x - g.x) * -g.inward.x + (z - g.z) * -g.inward.z; // >0 = behind sand edge
      const lateral = Math.abs((x - g.x) * g.inward.z - (z - g.z) * g.inward.x);
      if (depth >= -0.01 && depth <= A.wall.thickness + 0.01 && lateral + rr > g.openingWidth / 2) pathOk = false;
    }
  });
  ok(pathOk && spacingOk, `gate ${g.id} slots`);
  // spawn-to-entry walk length and time
  const far = g.spawnSlots[g.spawnSlots.length - 1];
  const walk = Math.hypot(far.x - e.x, far.z - e.z);
  console.log(`grille ${g.id} : entree (${e.x}, ${e.z}) valeur ${f2(v)} <= 1, dans l'ellipse reduite de ${rr} m : ${inPlayable(e.x, e.z, rr)} ; ${g.spawnSlots.length} places derriere le mur (ecart >= ${2 * R.boss} m : ${spacingOk}), passage par l'ouverture de ${g.openingWidth} m : ${pathOk} ; marche max ${f2(walk)} m`);
}

// 3. columns: count, passages >= 2 m (between columns, column to playable edge), clearance from start and lanes
ok(A.columns.length <= 4, 'more than 4 columns');
let minPair = Infinity, minEdge = Infinity;
for (let i = 0; i < A.columns.length; i++) {
  const c = A.columns[i];
  ok(c.height >= 1.2 && c.height <= 2.0, `column ${c.id} height`);
  const de = distEdge(c.x, c.z) - c.radius;
  minEdge = Math.min(minEdge, de);
  ok(inPlayable(c.x, c.z), `column ${c.id} outside`);
  for (let j = i + 1; j < A.columns.length; j++) {
    const d = A.columns[j];
    minPair = Math.min(minPair, Math.hypot(c.x - d.x, c.z - d.z) - c.radius - d.radius);
  }
  console.log(`colonne ${c.id} (${c.x}, ${c.z}) h ${c.height} m : passage jusqu'au bord jouable ${f2(de)} m, distance au depart ${f2(Math.hypot(c.x - s.x, c.z - s.z) - c.radius)} m`);
}
ok(minPair >= 2 && minEdge >= 2, 'passage < 2 m');
console.log(`passage minimal entre colonnes : ${f2(minPair)} m ; entre colonne et bord jouable : ${f2(minEdge)} m (exige >= 2 m)`);
// lanes: entry -> start must stay clear of columns for the boss radius
const segDist = (px, pz, x1, z1, x2, z2) => { const dx = x2 - x1, dz = z2 - z1; const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / (dx * dx + dz * dz))); return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz)); };
for (const g of A.gates) {
  const free = Math.min(...A.columns.map((c) => segDist(c.x, c.z, g.entry.x, g.entry.z, s.x, s.z) - c.radius));
  ok(free >= R.boss + 1, `lane ${g.id} blocked`);
  console.log(`couloir ${g.id} -> depart : colonne la plus proche a ${f2(free)} m de l'axe`);
}
// 8 m rule: at least one enemy gate always eligible
const pool = W.waves[0].gates.map((id) => A.gates.find((g) => g.id === id));
let minFar = Infinity;
for (let x = -a; x <= a; x += 0.1) for (let z = -b; z <= b; z += 0.1) {
  if (!inPlayable(x, z, R.player)) continue;
  minFar = Math.min(minFar, Math.max(...pool.map((g) => Math.hypot(g.entry.x - x, g.entry.z - z))));
}
ok(minFar >= W.gateMinDistanceFromPlayer, '8 m rule can exclude every gate');
console.log(`regle des ${W.gateMinDistanceFromPlayer} m : partout, la grille ennemie la plus lointaine est a ${f2(minFar)} m au moins -> toujours au moins une grille eligible`);

// 4. inset ellipse vs true offset: distance from inset boundary to playable boundary >= r ?
for (const r of [R.player, R.boss]) {
  let m = Infinity;
  for (let i = 0; i < 3600; i++) { const t = (i / 3600) * 2 * Math.PI; m = Math.min(m, distEdge((a - r) * Math.cos(t), (b - r) * Math.sin(t))); }
  console.log(`bord reduit (a-${r}, b-${r}) : ecart minimal au bord jouable ${f2(m)} m (rayon ${r})`);
}

// 5. flood fill (no soft-lock): every free cell reachable from start, for each body radius
for (const [name, r] of Object.entries(R)) {
  const h = 0.05, nx = Math.round((2 * a) / h) + 1, nz = Math.round((2 * b) / h) + 1;
  const free = new Uint8Array(nx * nz), seen = new Uint8Array(nx * nz);
  let total = 0;
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    const x = -a + i * h, z = -b + k * h;
    const f = inPlayable(x, z, r) && A.columns.every((c) => Math.hypot(x - c.x, z - c.z) >= c.radius + r);
    if (f) { free[i * nz + k] = 1; total++; }
  }
  const cell = (x, z) => Math.round((x + a) / h) * nz + Math.round((z + b) / h);
  const stack = [cell(s.x, s.z)]; seen[stack[0]] = 1; let reached = 0;
  while (stack.length) {
    const c = stack.pop(); reached++;
    const i = Math.floor(c / nz), k = c % nz;
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + di, kk = k + dk; if (ii < 0 || kk < 0 || ii >= nx || kk >= nz) continue;
      const q = ii * nz + kk; if (free[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
    }
  }
  const entriesOk = A.gates.every((g) => seen[cell(g.entry.x, g.entry.z)] === 1);
  ok(reached === total && entriesOk, `flood ${name}`);
  console.log(`remplissage rayon ${r} (${name}) : ${reached}/${total} cases libres atteintes depuis le depart, entrees atteintes : ${entriesOk}`);
}

// 6. waves
const kinds = new Set(['retiarius', 'murmillo', 'boss']);
const gateIds = new Set(A.gates.map((g) => g.id));
ok(W.waves.length === 5, '5 waves');
const press = [];
W.waves.forEach((w, i) => {
  ok(w.number === i + 1, `wave ${i} number`);
  ok(typeof T[w.nameKey] === 'string', `text ${w.nameKey}`);
  ok(w.gates.every((g) => gateIds.has(g)), `wave ${w.number} gates`);
  let total = 0, maxGroup = 0, hp = 0; const byKind = {};
  for (const gr of w.groups) {
    ok(gr.gate === 'random' || gateIds.has(gr.gate), `wave ${w.number} group gate`);
    let n = 0;
    for (const e of gr.enemies) {
      ok(kinds.has(e.kind) && Number.isInteger(e.count) && e.count > 0, `wave ${w.number} entry`);
      ok(W.milestone !== 'M1' || e.kind !== 'murmillo', `wave ${w.number}: murmillo in M1`);
      n += e.count; byKind[e.kind] = (byKind[e.kind] || 0) + e.count;
      hp += e.count * (e.kind === 'boss' ? 900 : e.kind === 'murmillo' ? 120 : 40) * w.hpMult;
    }
    ok(n <= 3, `wave ${w.number}: group larger than spawn slots`);
    total += n; maxGroup = Math.max(maxGroup, n);
  }
  ok(total <= 8, `wave ${w.number}: more than 8 enemies alive possible`);
  ok(w.bossWave === (i === 4) && (byKind.boss || 0) === (i === 4 ? 1 : 0), `wave ${w.number} boss`);
  press.push(hp * w.dmgMult);
  console.log(`vague ${w.number} "${T[w.nameKey]}" : groupes ${w.groups.map((g) => g.enemies.map((e) => e.count + ' ' + e.kind).join(' + ')).join(' -> ')} ; total ${total} (<= 8 vivants), plus grand groupe ${maxGroup} (<= 3 places) ; pression ${Math.round(hp * w.dmgMult)}`);
});
// pacing: rising sawtooth, interlude (rest) before each wave after the first, climax last
const beats = [];
press.forEach((p, i) => { if (i > 0) beats.push({ type: 'rest', v: 0.1 }); beats.push({ type: i === 4 ? 'climax' : (i === 0 ? 'teach' : 'combat'), v: p / Math.max(...press) }); });
let run = 0, pacingOk = beats[0].type === 'teach';
beats.forEach((bt, i) => { run = bt.v >= 0.7 ? run + 1 : 0; if (run > 2) pacingOk = false; if (bt.type === 'climax' && beats[i - 1].type !== 'rest') pacingOk = false; });
for (let i = 1; i < press.length; i++) if (press[i] <= press[i - 1]) pacingOk = false;
ok(pacingOk, 'pacing');
console.log(`rythme : ${beats.map((bt) => bt.type + ' ' + bt.v.toFixed(2)).join(' | ')} -> ${pacingOk ? 'OK' : 'KO'}`);

console.log(fails.length ? `ECHECS : ${fails.join(' ; ')}` : 'TOUTES LES VERIFICATIONS PASSENT');
process.exit(fails.length ? 1 : 0);
