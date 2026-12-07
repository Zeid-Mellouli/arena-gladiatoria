// MEASURE=1 npx vitest run measure-online : one real-time room of 5 on this machine, 20 s of
// everyone moving and swinging. Skipped otherwise.
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { startServer } from '../../server/server';
import { parseClient } from '../../shared/net/protocol';
import { TestClient } from '../helpers/net-client';

const SECONDS = 20;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe.runIf(process.env.MEASURE)('measures of one room with 5 players', () => {
  it('latency, snapshot bytes and CPU', async () => {
    const server = await startServer({ port: 0, seed: 7 });
    let tickMs = 0, handleMs = 0, ticks = 0, worst = 0;
    const tick = server.lobby.tick.bind(server.lobby), handle = server.lobby.handle.bind(server.lobby);
    server.lobby.tick = () => { const t = performance.now(); tick(); const d = performance.now() - t; tickMs += d; worst = Math.max(worst, d); ticks++; };
    server.lobby.handle = (s, m) => { const t = performance.now(); handle(s, m); handleMs += performance.now() - t; };
    const players: TestClient[] = [];
    for (let i = 0; i < 5; i++) players.push(await TestClient.open(server.port, `J${i}`));
    players[0].send({ t: 'create' });
    const { code } = await players[0].wait('room');
    for (const p of players.slice(1)) { p.send({ t: 'join', code }); p.send({ t: 'ready', ready: true }); await p.sync(); }
    players[0].send({ t: 'start' });
    await players[0].wait('start');
    await wait(3200); // countdown

    const before = players.map((p) => p.snapBytes);
    const count = players[0].received.filter((m) => m.t === 'snap').length;
    tickMs = handleMs = ticks = worst = 0;
    const rtt: number[] = [];
    const start = performance.now();
    let sent = 0;
    while (performance.now() - start < SECONDS * 1000) {
      // 60 orders a second each, whatever the timer's grain.
      const due = Math.floor(((performance.now() - start) / 1000) * 60);
      for (; sent < due; sent++) {
        players.forEach((p, i) => p.input({ mx: Math.sin(sent / 60 + i), mz: Math.cos(sent / 60 + i), a: sent % 40 === i }));
      }
      if (sent % 60 < 3) { const t = performance.now(); await players[0].sync(); rtt.push(performance.now() - t); }
      await wait(8);
    }
    const seconds = (performance.now() - start) / 1000;
    const bytes = players.map((p, i) => (p.snapBytes - before[i]) / seconds);
    const snaps = (players[0].received.filter((m) => m.t === 'snap').length - count) / seconds;
    const sample = JSON.stringify({ t: 'in', s: 12345, mx: 0.707, mz: -0.707, ax: 3.21, az: -4.56, a: false, b: false, r: false, e: false });
    const t = performance.now();
    for (let i = 0; i < 100_000; i++) parseClient(sample);
    const parseMsPerSecond = ((performance.now() - t) / 100_000) * 300;

    rtt.sort((a, b) => a - b);
    console.log([
      `round trip (localhost): median ${rtt[rtt.length >> 1].toFixed(2)} ms, worst ${rtt[rtt.length - 1].toFixed(2)} ms`,
      `snapshots: ${snaps.toFixed(1)}/s, ${(bytes.reduce((a, b) => a + b) / 5 / 1000).toFixed(1)} kB/s per player (${Math.round(bytes[0] / snaps)} bytes each)`,
      `input sent per player: ${((sample.length * 60) / 1000).toFixed(1)} kB/s`,
      `server CPU for the room: tick ${(tickMs / seconds).toFixed(2)} ms/s (mean ${(tickMs / ticks).toFixed(3)} ms, worst ${worst.toFixed(2)} ms), inputs ${(handleMs / seconds).toFixed(2)} + parsing ${parseMsPerSecond.toFixed(2)} ms/s`,
      `ticks: ${(ticks / seconds).toFixed(1)}/s`,
    ].join('\n'));
    expect(players.every((p) => !p.closed)).toBe(true);
    for (const p of players) p.close();
    await server.close();
  }, 60_000);
});
