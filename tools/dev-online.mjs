// `npm run dev:online`: the game server (port 8080) and the Vite dev server, stopped together.
import { spawn, spawnSync } from 'node:child_process';

if (spawnSync('npm run server:build', { stdio: 'inherit', shell: true }).status !== 0) process.exit(1);
const run = (cmd) => spawn(cmd, { stdio: 'inherit', shell: true });
const children = [run('node dist-server/main.js'), run('npx vite --open /online.html')];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const c of children) {
    // On Windows a shell's own children survive kill(): take the whole tree.
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(c.pid), '/t', '/f'], { stdio: 'ignore' });
    else c.kill();
  }
  process.exit(code);
}
for (const c of children) c.on('exit', (code) => stop(code ?? 0));
process.on('SIGINT', () => stop(0));
