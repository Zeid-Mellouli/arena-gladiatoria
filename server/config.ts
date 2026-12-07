// Settings from the environment. Defaults for the limits: data/config.json, "online".
//   PORT                    8080
//   HOST                    127.0.0.1 (this machine); with --prod: 0.0.0.0 (a host, the local network)
//   STATIC_DIR              the built client; with --prod: ../dist next to dist-server/
//   ALLOWED_ORIGINS         empty: any. Else a comma list, e.g. https://arena.example.org
//   TRUST_PROXY             0. Number of reverse proxies in front (1 on most hosts and tunnels):
//                           the client address is then read from X-Forwarded-For
//   MAX_ROOMS               online.maxRooms
//   MAX_CONNECTIONS         online.maxConnections
//   MAX_CONNECTIONS_PER_IP  online.maxPerIp
//   MAX_SPECTATORS          online.maxSpectators (per arena)
//   MAX_MESSAGE_BYTES       512, from 256 to 512
//   ROOM_IDLE_SECONDS       online.roomIdleSeconds: a room with no fight and no action is closed
//   METRICS_SECONDS         unset: off. Else a "[metrics]" line (CPU, memory, tick times) that often
//   SEED, VOTE_PERIOD, VOTE_OPEN   tests only
import { fileURLToPath } from 'node:url';
import { DEFAULT_PORT, MAX_MESSAGE_BYTES } from '../shared/net/protocol';
import type { ServerOptions } from './server';

/** A whole number within [min, max], or undefined when the variable is absent or not a number. */
function int(raw: string | undefined, min: number, max = 1e6): number | undefined {
  const n = raw?.trim() ? Number(raw) : NaN;
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : undefined;
}

export function readEnv(env: Record<string, string | undefined>, prod: boolean): ServerOptions {
  const origins = (env.ALLOWED_ORIGINS ?? '').split(',').map((x) => x.trim().replace(/\/$/, '')).filter(Boolean);
  const o: ServerOptions = {
    port: int(env.PORT, 0, 65535) ?? DEFAULT_PORT,
    host: env.HOST || (prod ? '0.0.0.0' : '127.0.0.1'),
    staticDir: env.STATIC_DIR || (prod ? fileURLToPath(new URL('..', import.meta.url)) + 'dist' : undefined),
    allowedOrigins: origins,
    trustProxy: int(env.TRUST_PROXY, 0, 5),
    maxRooms: int(env.MAX_ROOMS, 1),
    maxConnections: int(env.MAX_CONNECTIONS, 1),
    maxPerIp: int(env.MAX_CONNECTIONS_PER_IP, 1),
    maxSpectators: int(env.MAX_SPECTATORS, 0),
    maxMessageBytes: int(env.MAX_MESSAGE_BYTES, 256, MAX_MESSAGE_BYTES),
    roomIdleSeconds: int(env.ROOM_IDLE_SECONDS, 30),
    metricsSeconds: int(env.METRICS_SECONDS, 1, 3600),
    seed: int(env.SEED, 0, 2 ** 31),
    votePeriod: Number(env.VOTE_PERIOD) || undefined,
    voteOpen: Number(env.VOTE_OPEN) || undefined,
  };
  // An absent setting must not overwrite a default.
  for (const key of Object.keys(o) as (keyof ServerOptions)[]) if (o[key] === undefined) delete o[key];
  return o;
}
