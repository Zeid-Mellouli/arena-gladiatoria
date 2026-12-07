// `npm run server` (game server alone) or `npm start` (--prod: also serves the built client).
// `npm run host:lan` adds --lan: the addresses to share and the firewall step, in French.
// Settings: environment variables, listed in server/config.ts.
import { networkInterfaces } from 'node:os';
import { readEnv } from './config';
import { lanAddresses, lanReport, portBusy } from './lan';
import { consoleLog } from './log';
import { startServer } from './server';

const prod = process.argv.includes('--prod');
const lan = process.argv.includes('--lan');
const options = readEnv(process.env, prod);
const server = await startServer({ ...options, log: consoleLog }).catch((error: NodeJS.ErrnoException) => {
  if (!lan || error.code !== 'EADDRINUSE') throw error;
  console.error(portBusy(options.port));
  process.exit(1);
});
consoleLog(`[server] Arena Gladiatoria : port ${server.port}, ${options.staticDir ? 'client + ' : ''}WebSocket, host ${options.host}`);
if (lan) console.log(lanReport(lanAddresses(networkInterfaces()), server.port).join('\n'));
else if (options.host === '0.0.0.0') consoleLog(`[server] sur cette machine : http://localhost:${server.port}`);

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    consoleLog(`[server] ${signal} : arrêt`);
    setTimeout(() => process.exit(1), 5000).unref();
    void server.close().then(() => { consoleLog('[server] arrêté'); process.exit(0); });
  });
}
