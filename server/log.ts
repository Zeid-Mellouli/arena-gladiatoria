// Timestamped server lines. Never a token, a player name, a room code or a full address.
export type Log = (line: string) => void;

export const consoleLog: Log = (line) => console.log(`${new Date().toISOString()} ${line}`);

/** Keeps the network part only: 203.0.x.x, or the first two groups of an IPv6 address. */
export function maskIp(ip: string): string {
  const v4 = /^(?:::ffff:)?(\d+)\.(\d+)\.\d+\.\d+$/i.exec(ip);
  if (v4) return `${v4[1]}.${v4[2]}.x.x`;
  const groups = ip.split(':');
  return groups.length > 2 && /^[0-9a-f]{0,4}$/i.test(groups[0]) ? `${groups[0]}:${groups[1]}::x` : '?';
}
