// `npm run host:lan`: which addresses of this PC friends on the same network can open, and what
// to tell the host (French, data/text/fr.json "lan.*"). Pure: the interfaces are passed in.
import text from '../data/text/fr.json';

export interface NetInfo { address: string; family: string | number; internal: boolean; mac: string }
export type SkipReason = 'virtual' | 'noNetwork' | 'notPrivate';
export interface LanAddress { name: string; address: string }
export interface LanChoice {
  /** Private IPv4s of real adapters, the likeliest first. */
  lan: LanAddress[];
  /** The other non-loopback IPv4s, with why they are not offered. */
  skipped: (LanAddress & { reason: SkipReason })[];
}

/** Hyper-V, WSL, Docker, virtual machines, VPNs and tunnels, by adapter name. */
const VIRTUAL_NAME = /vethernet|hyper-v|virtual|vmware|vmnet|wsl|docker|vpn|tailscale|zerotier|wireguard|nordlynx|hamachi|loopback|bluetooth|^(br-|veth|virbr|utun|tun|tap|wg|zt)/i;
/** VirtualBox host-only, VMware, Hyper-V: such adapters may carry a plain name ("Ethernet 2"). */
const VIRTUAL_MAC = /^(0a:00:27|00:50:56|00:15:5d)/i;

/** 0 for 192.168/16, 1 for 10/8, 2 for 172.16/12, -1 for the rest. */
function privateRank(address: string): number {
  const [a, b] = address.split('.').map(Number);
  if (a === 192 && b === 168) return 0;
  if (a === 10) return 1;
  return a === 172 && b >= 16 && b <= 31 ? 2 : -1;
}

export function lanAddresses(interfaces: Record<string, readonly NetInfo[] | undefined>): LanChoice {
  const choice: LanChoice = { lan: [], skipped: [] };
  for (const [name, infos] of Object.entries(interfaces)) {
    for (const { address, family, internal, mac } of infos ?? []) {
      if (internal || (family !== 'IPv4' && family !== 4)) continue;
      const reason: SkipReason | null = VIRTUAL_NAME.test(name) || VIRTUAL_MAC.test(mac) ? 'virtual'
        : address.startsWith('169.254.') ? 'noNetwork'
          : privateRank(address) < 0 ? 'notPrivate' : null;
      if (reason) choice.skipped.push({ name, address, reason });
      else choice.lan.push({ name, address });
    }
  }
  choice.lan.sort((a, b) => privateRank(a.address) - privateRank(b.address));
  return choice;
}

type Key = Extract<keyof typeof text, `lan.${string}`>;
const say = (key: Key, values: Record<string, string | number> = {}): string =>
  text[key].replace(/\{(\w+)\}/g, (all, k: string) => String(values[k] ?? all));

/** The lines printed once the server listens. */
export function lanReport({ lan, skipped }: LanChoice, port: number): string[] {
  const lines = ['', say('lan.title'), say('lan.local', { url: `http://localhost:${port}/online.html` }), ''];
  if (lan.length) {
    lines.push(say('lan.share'));
    for (const { name, address } of lan) lines.push(say('lan.address', { url: `http://${address}:${port}/online.html`, name }));
    if (lan.length > 1) lines.push(say('lan.several'));
  } else lines.push(say('lan.none'), say('lan.noneHelp'));
  if (skipped.length) {
    lines.push('', say('lan.skipped'));
    for (const { name, address, reason } of skipped) lines.push(say('lan.skippedLine', { address, name, reason: say(`lan.reason.${reason}`) }));
  }
  lines.push(
    '', say('lan.firewall'), say('lan.profile'), say('lan.profileShow'), say('lan.profileSet'),
    say('lan.add'), say('lan.addCommand', { port }), say('lan.remove'), say('lan.removeCommand'),
    '', say('lan.stop'), '',
  );
  return lines;
}

export const portBusy = (port: number): string => say('lan.portBusy', { port });
