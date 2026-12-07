// `npm run host:lan`: builds the game when it is missing or older than its sources, then runs the
// production server on every interface and prints the addresses to share (server/lan.ts).
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const SOURCES = ['src', 'shared', 'server', 'data', 'assets', 'index.html', 'online.html', 'vite.config.ts', 'vite.server.config.ts', 'package.json'];
const OUTPUTS = ['dist/index.html', 'dist/online.html', 'dist-server/main.js'];

/** Latest change in a file or a folder (a folder's own date covers removals). */
function newest(path) {
  if (!existsSync(path)) return 0;
  const stat = statSync(path);
  if (!stat.isDirectory()) return stat.mtimeMs;
  return readdirSync(path).reduce((max, name) => Math.max(max, newest(join(path, name))), stat.mtimeMs);
}

const outputs = OUTPUTS.map((f) => join(root, f));
const stale = !outputs.every((f) => existsSync(f))
  || Math.max(...SOURCES.map((f) => newest(join(root, f)))) > Math.min(...outputs.map((f) => statSync(f).mtimeMs));
if (stale && spawnSync('npm run build:prod', { cwd: root, stdio: 'inherit', shell: true }).status !== 0) process.exit(1);

// Settings left over from a tunnel session (DEPLOY.md) would hide the server from the network.
delete process.env.HOST;
delete process.env.TRUST_PROXY;
process.argv.push('--prod', '--lan');
await import(pathToFileURL(join(root, 'dist-server/main.js')).href);
