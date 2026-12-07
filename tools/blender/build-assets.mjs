// Builds every art/blender/*.py into assets/models/<name>.glb and docs/screenshots/models/<name>.png,
// then writes docs/asset-report.json. Exit code 1 if any asset fails or breaks its budget.
//   node tools/blender/build-assets.mjs            all assets
//   node tools/blender/build-assets.mjs crate coin only these
// Budgets: art/blender/budgets.json, e.g. { "default": 5000, "crate": 1500 }.
// BLENDER_PYTHON=/path/to/python (with the bpy module) runs the scripts without Blender (CI).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { findBlender } from './find-blender.mjs';

const dir = 'art/blender';
const only = process.argv.slice(2);
const scripts = readdirSync(dir).filter((f) => f.endsWith('.py') && !f.startsWith('_'))
  .filter((f) => only.length === 0 || only.includes(basename(f, '.py')));
const budgets = existsSync(join(dir, 'budgets.json')) ? JSON.parse(readFileSync(join(dir, 'budgets.json'), 'utf8')) : {};

let runner;
if (process.env.BLENDER_PYTHON) {
  runner = (script, extra) => [process.env.BLENDER_PYTHON, [script, '--', ...extra]];
} else {
  const b = findBlender();
  if (!b.found) {
    console.error('Blender introuvable : lance "npm run blender:find" pour le diagnostic.');
    process.exit(1);
  }
  console.log(`Blender ${b.version} : ${b.path}`);
  runner = (script, extra) => [b.path, ['--background', '--factory-startup', '--python-exit-code', '1', '--python', script, '--', ...extra]];
}

mkdirSync('assets/models', { recursive: true });
mkdirSync('docs/screenshots/models', { recursive: true });
const reports = [];
let failed = 0;
for (const file of scripts) {
  const name = basename(file, '.py');
  const maxTris = budgets[name] ?? budgets.default ?? 0;
  const [exe, argv] = runner(join(dir, file), [
    '--out', `assets/models/${name}.glb`, '--preview', `docs/screenshots/models/${name}.png`, '--max-tris', String(maxTris),
  ]);
  const t0 = Date.now();
  const r = spawnSync(exe, argv, { encoding: 'utf8', timeout: 600_000, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}`;
  const line = out.split('\n').find((l) => l.startsWith('ASSET_REPORT '));
  if (r.status === 0 && line) {
    const rep = JSON.parse(line.slice('ASSET_REPORT '.length));
    rep.seconds = Math.round((Date.now() - t0) / 100) / 10;
    reports.push(rep);
    console.log(`OK   ${name}: ${rep.triangles} triangles, ${rep.size_m.join(' x ')} m (${rep.seconds} s)`);
  } else {
    failed++;
    reports.push({ asset: name, error: true });
    console.error(`FAIL ${name} (code ${r.status})\n${out.split('\n').filter((l) => /Error|error|Traceback|line \d+/.test(l)).slice(-15).join('\n')}`);
  }
}
writeFileSync('docs/asset-report.json', JSON.stringify(reports, null, 2));
console.log(`${reports.length - failed}/${reports.length} assets construits. Rapport : docs/asset-report.json`);
process.exit(failed ? 1 : 0);
