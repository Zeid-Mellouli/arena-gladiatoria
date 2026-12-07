// Opt-in measures (METRICS_SECONDS=n): one "[metrics] {json}" log line every n seconds, for the load
// test (npm run load) and for a host's logs. Counts and sizes only. Durations go into histograms of
// bins 5 % wide, so that windows can be added up before reading a percentile.
import { performance } from 'node:perf_hooks';
import type { Lobby } from './lobby';
import type { Log } from './log';

/** Bin k holds the values around HIST_MIN * HIST_BASE ** k (ms). */
export const HIST_MIN = 0.001;
export const HIST_BASE = 1.05;

class Histogram {
  private bins: Record<number, number> = {};
  private sum = 0;
  private count = 0;
  private max = 0;

  add(ms: number): void {
    const k = ms > HIST_MIN ? Math.round(Math.log(ms / HIST_MIN) / Math.log(HIST_BASE)) : 0;
    this.bins[k] = (this.bins[k] ?? 0) + 1;
    this.sum += ms;
    this.count++;
    if (ms > this.max) this.max = ms;
  }

  /** The window's content, then empties it. */
  take() {
    const out = { n: this.count, sum: this.sum, max: this.max, bins: this.bins };
    this.bins = {};
    this.sum = this.count = this.max = 0;
    return out;
  }
}

export interface Metrics {
  /** One tick: its duration and how late it ran, in ms. */
  tick(ms: number, lagMs: number): void;
  /** Time the clock gave up on after a stall (ms). */
  dropped(ms: number): void;
  stop(): void;
}

export function startMetrics(seconds: number, lobby: Lobby, connections: () => number, log: Log): Metrics {
  const ticks = new Histogram(), lags = new Histogram();
  let dropped = 0, rssPeak = 0, heapPeak = 0, rooms = 0, fighting = 0, beasts = 0, samples = 0;
  let cpu = process.cpuUsage(), since = performance.now();

  const sample = (): void => {
    const m = process.memoryUsage();
    rssPeak = Math.max(rssPeak, m.rss);
    heapPeak = Math.max(heapPeak, m.heapUsed);
    samples++;
    rooms += lobby.rooms.size;
    for (const room of lobby.rooms.values()) {
      if (room.phase !== 'fight') continue;
      fighting++;
      if (room.match!.beast && room.match!.beast.action !== 'dead') beasts++;
    }
  };
  const report = (): void => {
    sample();
    const now = performance.now(), used = process.cpuUsage(cpu), m = process.memoryUsage();
    log(`[metrics] ${JSON.stringify({
      seconds: (now - since) / 1000, cpuMs: (used.user + used.system) / 1000,
      rss: m.rss, rssPeak, heapUsed: m.heapUsed, heapPeak, heapTotal: m.heapTotal,
      connections: connections(), rooms: rooms / samples, fighting: fighting / samples, beasts: beasts / samples,
      dropped, tick: ticks.take(), lag: lags.take(),
    })}`);
    cpu = process.cpuUsage();
    since = now;
    dropped = rssPeak = heapPeak = rooms = fighting = beasts = samples = 0;
  };

  const sampler = setInterval(sample, 250);
  const reporter = setInterval(report, seconds * 1000);
  return {
    tick: (ms, lagMs) => { ticks.add(ms); lags.add(lagMs); },
    dropped: (ms) => { dropped += ms; },
    stop: () => { clearInterval(sampler); clearInterval(reporter); },
  };
}
