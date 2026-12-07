// Finds a Blender executable. Order: BLENDER_PATH, `blender` on the PATH, then the usual install
// folders on Windows, macOS and Linux. Prints JSON; exit code 0 if found, 1 if not.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

function version(exe) {
  const r = spawnSync(exe, ['--version'], { encoding: 'utf8', timeout: 60_000, windowsHide: true });
  if (r.status !== 0 || !r.stdout) return null;
  const m = r.stdout.match(/Blender\s+([\d.]+)/);
  return m ? m[1] : null;
}

function candidates() {
  const list = [];
  if (process.env.BLENDER_PATH) list.push(process.env.BLENDER_PATH);
  list.push('blender');
  if (process.platform === 'win32') {
    for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], join(homedir(), 'AppData', 'Local')]) {
      if (!base) continue;
      const root = join(base, 'Blender Foundation');
      if (existsSync(root)) {
        for (const d of readdirSync(root).sort().reverse()) list.push(join(root, d, 'blender.exe'));
      }
    }
    list.push('C:\\Program Files (x86)\\Steam\\steamapps\\common\\Blender\\blender.exe');
  } else if (process.platform === 'darwin') {
    list.push('/Applications/Blender.app/Contents/MacOS/Blender', join(homedir(), 'Applications/Blender.app/Contents/MacOS/Blender'));
  } else {
    list.push('/usr/bin/blender', '/usr/local/bin/blender', '/snap/bin/blender', join(homedir(), 'blender', 'blender'));
  }
  return list;
}

export function findBlender() {
  for (const exe of candidates()) {
    if (exe !== 'blender' && !existsSync(exe)) continue;
    const v = version(exe);
    if (v) return { found: true, path: exe, version: v };
  }
  return { found: false, path: null, version: null };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = findBlender();
  console.log(JSON.stringify(r));
  if (!r.found) {
    console.error('Blender introuvable. Installe-le depuis https://www.blender.org/download/ (4.2 LTS ou plus récent), ' +
      'ou indique son chemin dans la variable BLENDER_PATH.');
  }
  process.exit(r.found ? 0 : 1);
}
