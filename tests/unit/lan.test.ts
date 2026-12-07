// The address selection of `npm run host:lan`.
import { describe, expect, it } from 'vitest';
import { lanAddresses, lanReport, type NetInfo } from '../../server/lan';

const v4 = (address: string, mac = '48:5f:99:00:00:01', internal = false): NetInfo => ({ address, family: 'IPv4', internal, mac });
const v6: NetInfo = { address: 'fe80::1', family: 'IPv6', internal: false, mac: '48:5f:99:00:00:01' };

describe('LAN addresses', () => {
  it('keeps the private IPv4 of real adapters, home ranges first', () => {
    const { lan, skipped } = lanAddresses({
      Ethernet: [v4('10.0.0.4')], 'Wi-Fi': [v6, v4('192.168.1.6')], 'Ethernet 3': [v4('172.20.0.2')],
      'Loopback Pseudo-Interface 1': [v4('127.0.0.1', '00:00:00:00:00:00', true)], gone: undefined,
    });
    expect(lan.map((a) => a.address)).toEqual(['192.168.1.6', '10.0.0.4', '172.20.0.2']);
    expect(skipped).toEqual([]);
  });

  it('sets aside virtual adapters, VPNs, self-assigned and public addresses', () => {
    const { lan, skipped } = lanAddresses({
      'vEthernet (Default Switch)': [v4('192.168.128.1', '00:15:5d:c6:e4:63')],
      'Ethernet 2': [v4('192.168.56.1', '0a:00:27:00:00:05')],
      'VMware Network Adapter VMnet8': [v4('192.168.80.1')],
      Tailscale: [v4('100.101.102.103')],
      Ethernet: [v4('169.254.12.7')],
      'Wi-Fi': [v4('203.0.113.9')],
      'Wi-Fi 2': [v4('172.32.0.1')],
    });
    expect(lan).toEqual([]);
    expect(skipped.map((a) => a.reason)).toEqual(['virtual', 'virtual', 'virtual', 'virtual', 'noNetwork', 'notPrivate', 'notPrivate']);
  });

  it('accepts the numeric family of some Node versions', () => {
    expect(lanAddresses({ eth0: [{ ...v4('192.168.0.2'), family: 4 }] }).lan).toHaveLength(1);
  });

  it('prints the address to share and the firewall commands for the port', () => {
    const out = lanReport(lanAddresses({ 'Wi-Fi': [v4('192.168.1.6')] }), 8090).join('\n');
    expect(out).toContain('http://192.168.1.6:8090/online.html');
    expect(out).toContain('-LocalPort 8090 -Profile Private');
    expect(out).toContain('Remove-NetFirewallRule');
    expect(out).not.toMatch(/\{\w+\}/);
  });

  it('says so when there is no address', () => {
    const out = lanReport(lanAddresses({}), 8080).join('\n');
    expect(out).toContain('Aucune adresse de réseau local');
    expect(out).not.toContain('http://192');
  });
});
