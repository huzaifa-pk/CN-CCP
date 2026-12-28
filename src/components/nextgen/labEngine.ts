import type {
  LabCableType,
  LabDevice,
  LabDeviceModelId,
  LabLink,
  LabPacketHop,
  LabPduEvent,
  LabPort,
  LabRouteEntry,
  LabTopology,
  LabTrafficProtocol,
  LabValidationHint,
} from './labTypes.ts';
import { LAB_DEVICE_CATALOG } from './labTypes.ts';

function pseudoRand(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function ipToInt(ip: string): number | null {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return null;
  let val = 0;
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    val = ((val << 8) | n) >>> 0;
  }
  return val;
}

export function intToIp(val: number): string {
  return [(val >>> 24) & 255, (val >>> 16) & 255, (val >>> 8) & 255, val & 255].join('.');
}

export function sameSubnet(ipA: string, ipB: string, mask: string): boolean {
  const a = ipToInt(ipA);
  const b = ipToInt(ipB);
  const m = ipToInt(mask);
  if (a === null || b === null || m === null) return false;
  return ((a & m) >>> 0) === ((b & m) >>> 0);
}

export function networkAddress(ip: string, mask: string): string {
  const a = ipToInt(ip);
  const m = ipToInt(mask);
  if (a === null || m === null) return '0.0.0.0';
  return intToIp((a & m) >>> 0);
}

function makeMac(seedNum: number): string {
  const b = (n: number) => ((n * 37 + 19) & 0xff).toString(16).padStart(2, '0').toUpperCase();
  return `02:${b(seedNum)}:${b(seedNum + 3)}:${b(seedNum + 7)}:${b(seedNum + 11)}:${b(seedNum + 17)}`;
}

let globalDeviceSeq = 1;

function buildPorts(modelId: LabDeviceModelId, macSeed: number, hostOctet: number): LabPort[] {
  if (modelId === 'switch-2960' || modelId === 'switch-3560') {
    const ports: LabPort[] = [];
    for (let i = 1; i <= 8; i++) {
      ports.push({
        id: `fa0-${i}`,
        name: `FastEthernet0/${i}`,
        shortName: `Fa0/${i}`,
        kind: 'copper',
        speed: '100 Mbps',
        duplex: 'Full',
        status: 'UP',
        ip: '',
        subnetMask: '',
        mac: makeMac(macSeed + i),
      });
    }
    ports.push(
      {
        id: 'gi0-1',
        name: 'GigabitEthernet0/1',
        shortName: 'Gi0/1',
        kind: 'fiber',
        speed: '1 Gbps',
        duplex: 'Full',
        status: 'UP',
        ip: modelId === 'switch-3560' ? `192.168.1.${250}` : '',
        subnetMask: modelId === 'switch-3560' ? '255.255.255.0' : '',
        mac: makeMac(macSeed + 20),
      },
      {
        id: 'gi0-2',
        name: 'GigabitEthernet0/2',
        shortName: 'Gi0/2',
        kind: 'fiber',
        speed: '1 Gbps',
        duplex: 'Full',
        status: 'UP',
        ip: '',
        subnetMask: '',
        mac: makeMac(macSeed + 21),
      }
    );
    return ports;
  }

  if (modelId === 'router-4331' || modelId === 'router-1941') {
    return [
      {
        id: 'gi0-0-0',
        name: 'GigabitEthernet0/0/0',
        shortName: 'Gi0/0/0',
        kind: 'copper',
        speed: '1 Gbps',
        duplex: 'Full',
        status: 'UP',
        ip: `192.168.1.1`,
        subnetMask: '255.255.255.0',
        mac: makeMac(macSeed + 1),
      },
      {
        id: 'gi0-0-1',
        name: 'GigabitEthernet0/0/1',
        shortName: 'Gi0/0/1',
        kind: 'fiber',
        speed: '1 Gbps',
        duplex: 'Full',
        status: 'UP',
        ip: `10.0.0.1`,
        subnetMask: '255.255.255.0',
        mac: makeMac(macSeed + 2),
      },
      {
        id: 'se0-1-0',
        name: 'Serial0/1/0',
        shortName: 'Se0/1/0',
        kind: 'serial',
        speed: '1.544 Mbps',
        duplex: 'Full',
        status: 'UP',
        ip: '',
        subnetMask: '',
        mac: makeMac(macSeed + 3),
      },
    ];
  }

  if (modelId === 'router-2911') {
    return [0, 1, 2].map((i) => ({
      id: `gi0-${i}`,
      name: `GigabitEthernet0/${i}`,
      shortName: `Gi0/${i}`,
      kind: 'copper' as const,
      speed: '1 Gbps',
      duplex: 'Full' as const,
      status: 'UP' as const,
      ip: i === 0 ? '192.168.2.1' : i === 1 ? '10.0.1.1' : '',
      subnetMask: i < 2 ? '255.255.255.0' : '',
      mac: makeMac(macSeed + i + 1),
    }));
  }

  if (modelId === 'wan-cloud' || modelId === 'firewall') {
    return [
      {
        id: 'eth0',
        name: 'Ethernet0',
        shortName: 'Eth0',
        kind: 'fiber',
        speed: '10 Gbps',
        duplex: 'Full',
        status: 'UP',
        ip: '',
        subnetMask: '',
        mac: makeMac(macSeed + 1),
      },
      {
        id: 'eth1',
        name: 'Ethernet1',
        shortName: 'Eth1',
        kind: 'fiber',
        speed: '10 Gbps',
        duplex: 'Full',
        status: 'UP',
        ip: '',
        subnetMask: '',
        mac: makeMac(macSeed + 2),
      },
      {
        id: 'se0',
        name: 'Serial0',
        shortName: 'Se0',
        kind: 'serial',
        speed: '10 Mbps',
        duplex: 'Full',
        status: 'UP',
        ip: '',
        subnetMask: '',
        mac: makeMac(macSeed + 3),
      },
    ];
  }

  // End devices
  return [
    {
      id: 'fa0',
      name: 'FastEthernet0',
      shortName: 'Fa0',
      kind: 'copper',
      speed: '100 Mbps',
      duplex: 'Full',
      status: 'UP',
      ip: `192.168.1.${hostOctet}`,
      subnetMask: '255.255.255.0',
      mac: makeMac(macSeed + 1),
    },
  ];
}

export function createLabDevice(
  modelId: LabDeviceModelId,
  x: number,
  y: number,
  existing: LabDevice[]
): LabDevice {
  const item = LAB_DEVICE_CATALOG.find((c) => c.modelId === modelId) ?? LAB_DEVICE_CATALOG[0];
  const sameCount = existing.filter((d) => d.modelId === modelId).length;
  const seq = globalDeviceSeq++;
  const usedOctets = new Set(
    existing
      .flatMap((d) => d.ports)
      .map((p) => (p.ip.startsWith('192.168.1.') ? Number(p.ip.split('.')[3]) : -1))
  );
  let hostOctet = 10 + sameCount;
  while (usedOctets.has(hostOctet) || hostOctet >= 250) hostOctet = (hostOctet + 1) % 240 || 11;

  const listeners: string[] = [];
  if (modelId === 'web-server') listeners.push('TCP :8080 (HTTP)');
  if (modelId === 'file-server') listeners.push('TCP :9090 (FTP)');
  if (modelId === 'dns-server') listeners.push('UDP :53 (DNS)');
  if (modelId === 'voip-phone') listeners.push('UDP :5060 (SIP/RTP)');

  return {
    id: `dev-${modelId}-${Date.now()}-${seq}`,
    modelId,
    category: item.category,
    hostname: `${item.defaultPrefix}${sameCount}`,
    modelLabel: item.label,
    x: Math.round(x),
    y: Math.round(y),
    systemMac: makeMac(seq * 13),
    defaultGateway: item.category === 'END' ? '192.168.1.1' : '',
    dnsServer: item.category === 'END' ? '10.0.0.20' : '',
    listeners,
    ports: buildPorts(modelId, seq * 19, hostOctet),
    staticRoutes: [],
    arpTable: [],
    wanConfig: modelId === 'wan-cloud' ? { lossPct: 10, corruptPct: 5, delayMs: 45 } : undefined,
  };
}

export function createSampleTopology(): LabTopology {
  const pc: LabDevice = {
    id: 'sample-pc0',
    modelId: 'pc',
    category: 'END',
    hostname: 'PC0',
    modelLabel: 'PC (Host)',
    x: 110,
    y: 230,
    systemMac: makeMac(1),
    defaultGateway: '192.168.1.1',
    dnsServer: '10.0.0.20',
    listeners: ['Ephemeral :50001'],
    ports: [
      {
        id: 'fa0',
        name: 'FastEthernet0',
        shortName: 'Fa0',
        kind: 'copper',
        speed: '100 Mbps',
        duplex: 'Full',
        status: 'UP',
        ip: '192.168.1.10',
        subnetMask: '255.255.255.0',
        mac: '02:01:02:03:04:10',
      },
    ],
    staticRoutes: [],
    arpTable: [{ ip: '192.168.1.1', mac: '02:AA:BB:00:01:01', iface: 'Fa0', ageSec: 12 }],
  };

  const sw: LabDevice = {
    id: 'sample-sw0',
    modelId: 'switch-2960',
    category: 'SWITCH',
    hostname: 'SW0',
    modelLabel: 'Switch 2960-24TT',
    x: 295,
    y: 230,
    systemMac: makeMac(2),
    defaultGateway: '',
    dnsServer: '',
    listeners: [],
    ports: buildPorts('switch-2960', 40, 250),
    staticRoutes: [],
    arpTable: [],
  };

  const router: LabDevice = {
    id: 'sample-r0',
    modelId: 'router-4331',
    category: 'ROUTER',
    hostname: 'R0-Edge',
    modelLabel: 'Router ISR-4331',
    x: 490,
    y: 230,
    systemMac: makeMac(3),
    defaultGateway: '',
    dnsServer: '',
    listeners: ['OSPF/Static L3'],
    ports: [
      {
        id: 'gi0-0-0',
        name: 'GigabitEthernet0/0/0',
        shortName: 'Gi0/0/0',
        kind: 'copper',
        speed: '1 Gbps',
        duplex: 'Full',
        status: 'UP',
        ip: '192.168.1.1',
        subnetMask: '255.255.255.0',
        mac: '02:AA:BB:00:01:01',
      },
      {
        id: 'gi0-0-1',
        name: 'GigabitEthernet0/0/1',
        shortName: 'Gi0/0/1',
        kind: 'fiber',
        speed: '1 Gbps',
        duplex: 'Full',
        status: 'UP',
        ip: '10.0.0.1',
        subnetMask: '255.255.255.0',
        mac: '02:AA:BB:00:02:01',
      },
      {
        id: 'se0-1-0',
        name: 'Serial0/1/0',
        shortName: 'Se0/1/0',
        kind: 'serial',
        speed: '1.544 Mbps',
        duplex: 'Full',
        status: 'DOWN',
        ip: '',
        subnetMask: '',
        mac: '02:AA:BB:00:03:01',
      },
    ],
    staticRoutes: [],
    arpTable: [
      { ip: '192.168.1.10', mac: '02:01:02:03:04:10', iface: 'Gi0/0/0', ageSec: 8 },
      { ip: '10.0.0.20', mac: '02:CC:DD:00:00:20', iface: 'Gi0/0/1', ageSec: 5 },
    ],
  };

  const wan: LabDevice = {
    id: 'sample-wan0',
    modelId: 'wan-cloud',
    category: 'WAN',
    hostname: 'WAN-Cloud',
    modelLabel: 'WAN Impairment Cloud',
    x: 685,
    y: 230,
    systemMac: makeMac(4),
    defaultGateway: '',
    dnsServer: '',
    listeners: [],
    ports: [
      { id: 'eth0', name: 'Ethernet0', shortName: 'Eth0', kind: 'fiber', speed: '10 Gbps', duplex: 'Full', status: 'UP', ip: '', subnetMask: '', mac: '02:FE:00:00:00:01' },
      { id: 'eth1', name: 'Ethernet1', shortName: 'Eth1', kind: 'fiber', speed: '10 Gbps', duplex: 'Full', status: 'UP', ip: '', subnetMask: '', mac: '02:FE:00:00:00:02' },
      { id: 'se0', name: 'Serial0', shortName: 'Se0', kind: 'serial', speed: '10 Mbps', duplex: 'Full', status: 'UP', ip: '', subnetMask: '', mac: '02:FE:00:00:00:03' },
    ],
    staticRoutes: [],
    arpTable: [],
    wanConfig: { lossPct: 10, corruptPct: 5, delayMs: 40 },
  };

  const server: LabDevice = {
    id: 'sample-srv0',
    modelId: 'web-server',
    category: 'END',
    hostname: 'WebDNS-Srv',
    modelLabel: 'Web Server (:8080)',
    x: 880,
    y: 230,
    systemMac: makeMac(5),
    defaultGateway: '10.0.0.1',
    dnsServer: '10.0.0.20',
    listeners: ['TCP :8080 (HTTP)', 'UDP :53 (DNS)'],
    ports: [
      {
        id: 'fa0',
        name: 'FastEthernet0',
        shortName: 'Fa0',
        kind: 'fiber',
        speed: '1 Gbps',
        duplex: 'Full',
        status: 'UP',
        ip: '10.0.0.20',
        subnetMask: '255.255.255.0',
        mac: '02:CC:DD:00:00:20',
      },
    ],
    staticRoutes: [],
    arpTable: [{ ip: '10.0.0.1', mac: '02:AA:BB:00:02:01', iface: 'Fa0', ageSec: 4 }],
  };

  const links: LabLink[] = [
    { id: 'lnk-1', cableType: 'copper-straight', aDeviceId: pc.id, aPortId: 'fa0', bDeviceId: sw.id, bPortId: 'fa0-1' },
    { id: 'lnk-2', cableType: 'copper-straight', aDeviceId: sw.id, aPortId: 'gi0-1', bDeviceId: router.id, bPortId: 'gi0-0-0' },
    { id: 'lnk-3', cableType: 'fiber', aDeviceId: router.id, aPortId: 'gi0-0-1', bDeviceId: wan.id, bPortId: 'eth0' },
    { id: 'lnk-4', cableType: 'fiber', aDeviceId: wan.id, aPortId: 'eth1', bDeviceId: server.id, bPortId: 'fa0' },
  ];

  return { devices: [pc, sw, router, wan, server], links };
}

export function getDevicePrimaryIp(device: LabDevice): string {
  return device.ports.find((p) => p.ip)?.ip ?? '';
}

export function getConnectedRoutes(device: LabDevice): LabRouteEntry[] {
  const routes: LabRouteEntry[] = [];
  for (const p of device.ports) {
    if (p.ip && p.subnetMask && p.status === 'UP') {
      routes.push({
        id: `conn-${device.id}-${p.id}`,
        network: networkAddress(p.ip, p.subnetMask),
        mask: p.subnetMask,
        nextHop: 'Direct',
        iface: p.shortName,
        type: 'C',
      });
    }
  }
  return [...routes, ...device.staticRoutes];
}

export function isLinkUp(link: LabLink, devices: LabDevice[]): boolean {
  const a = devices.find((d) => d.id === link.aDeviceId);
  const b = devices.find((d) => d.id === link.bDeviceId);
  const pa = a?.ports.find((p) => p.id === link.aPortId);
  const pb = b?.ports.find((p) => p.id === link.bPortId);
  return Boolean(pa && pb && pa.status === 'UP' && pb.status === 'UP');
}

export function pickAutoCable(a: LabDevice, b: LabDevice): Exclude<LabCableType, 'auto'> {
  if ((a.category === 'ROUTER' || a.category === 'WAN') && (b.category === 'ROUTER' || b.category === 'WAN')) {
    return 'fiber';
  }
  if (a.category === b.category && a.category !== 'WAN') {
    return 'copper-crossover';
  }
  return 'copper-straight';
}

export function findRoutePath(
  topology: LabTopology,
  srcDeviceId: string,
  dstDeviceId: string
): { deviceIds: string[]; linkIds: string[] } | null {
  if (srcDeviceId === dstDeviceId) return null;

  const adj = new Map<string, Array<{ nextId: string; linkId: string }>>();
  for (const link of topology.links) {
    if (!isLinkUp(link, topology.devices)) continue;
    if (!adj.has(link.aDeviceId)) adj.set(link.aDeviceId, []);
    if (!adj.has(link.bDeviceId)) adj.set(link.bDeviceId, []);
    adj.get(link.aDeviceId)!.push({ nextId: link.bDeviceId, linkId: link.id });
    adj.get(link.bDeviceId)!.push({ nextId: link.aDeviceId, linkId: link.id });
  }

  const queue: Array<{ id: string; path: string[]; links: string[] }> = [
    { id: srcDeviceId, path: [srcDeviceId], links: [] },
  ];
  const visited = new Set<string>([srcDeviceId]);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const edge of adj.get(cur.id) ?? []) {
      if (visited.has(edge.nextId)) continue;
      const nextPath = [...cur.path, edge.nextId];
      const nextLinks = [...cur.links, edge.linkId];
      if (edge.nextId === dstDeviceId) {
        return { deviceIds: nextPath, linkIds: nextLinks };
      }
      visited.add(edge.nextId);
      queue.push({ id: edge.nextId, path: nextPath, links: nextLinks });
    }
  }
  return null;
}

export function validateLabTopology(topology: LabTopology): LabValidationHint[] {
  const hints: LabValidationHint[] = [];
  if (topology.devices.length === 0) {
    return [
      {
        id: 'empty',
        severity: 'warning',
        title: 'Canvas is empty',
        detail: 'Add devices from the left library or click "Load Sample Topology".',
      },
    ];
  }

  const ipOwners = new Map<string, string[]>();
  for (const dev of topology.devices) {
    const connected = topology.links.some((l) => l.aDeviceId === dev.id || l.bDeviceId === dev.id);
    if (!connected) {
      hints.push({
        id: `iso-${dev.id}`,
        severity: 'warning',
        deviceId: dev.id,
        title: `${dev.hostname} is isolated`,
        detail: 'Connect at least one interface port to a switch, router, or host.',
      });
    }

    for (const p of dev.ports) {
      if (p.ip) {
        if (ipToInt(p.ip) === null) {
          hints.push({
            id: `badip-${dev.id}-${p.id}`,
            severity: 'error',
            deviceId: dev.id,
            title: `Invalid IPv4 on ${dev.hostname} ${p.shortName}`,
            detail: `"${p.ip}" is not a valid IPv4 address.`,
          });
        } else {
          const list = ipOwners.get(p.ip) ?? [];
          list.push(`${dev.hostname}:${p.shortName}`);
          ipOwners.set(p.ip, list);
        }
      }
    }

    if (dev.category === 'END' && dev.ports[0]?.ip && dev.defaultGateway) {
      const same = sameSubnet(dev.ports[0].ip, dev.defaultGateway, dev.ports[0].subnetMask);
      if (!same) {
        hints.push({
          id: `gw-${dev.id}`,
          severity: 'warning',
          deviceId: dev.id,
          title: `Gateway mismatch on ${dev.hostname}`,
          detail: `Default gateway ${dev.defaultGateway} is not in subnet ${dev.ports[0].ip}/${dev.ports[0].subnetMask}.`,
        });
      }
    }
  }

  for (const [ip, owners] of ipOwners.entries()) {
    if (owners.length > 1) {
      hints.push({
        id: `dup-${ip}`,
        severity: 'error',
        title: `Duplicate IPv4 address ${ip}`,
        detail: `Assigned to multiple interfaces: ${owners.join(', ')}.`,
      });
    }
  }

  for (const link of topology.links) {
    if (!isLinkUp(link, topology.devices)) {
      const a = topology.devices.find((d) => d.id === link.aDeviceId);
      const b = topology.devices.find((d) => d.id === link.bDeviceId);
      hints.push({
        id: `down-${link.id}`,
        severity: 'warning',
        title: `Link DOWN: ${a?.hostname ?? '?'} ↔ ${b?.hostname ?? '?'}`,
        detail: 'One or both connected interface ports are administratively DOWN.',
      });
    }
  }

  // Check reachability between end devices
  const ends = topology.devices.filter((d) => d.category === 'END');
  if (ends.length >= 2) {
    const reach = findRoutePath(topology, ends[0].id, ends[1].id);
    if (!reach) {
      hints.push({
        id: 'no-path',
        severity: 'error',
        title: `No UP path: ${ends[0].hostname} → ${ends[1].hostname}`,
        detail: 'Verify cables and ensure intermediate switch/router ports are UP.',
      });
    } else if (hints.every((h) => h.severity !== 'error')) {
      hints.push({
        id: 'ok-reach',
        severity: 'ok',
        title: `End-to-end path verified (${reach.deviceIds.length} nodes)`,
        detail: `Route: ${reach.deviceIds.map((id) => topology.devices.find((d) => d.id === id)?.hostname ?? id).join(' → ')}`,
      });
    }
  }

  return hints;
}

export function simulateLabTraffic(
  topology: LabTopology,
  srcDeviceId: string,
  dstDeviceId: string,
  protocol: LabTrafficProtocol,
  seed = 42
): { hops: LabPacketHop[]; events: LabPduEvent[]; totalMs: number; reachable: boolean } {
  const src = topology.devices.find((d) => d.id === srcDeviceId);
  const dst = topology.devices.find((d) => d.id === dstDeviceId);
  if (!src || !dst) return { hops: [], events: [], totalMs: 0, reachable: false };

  const route = findRoutePath(topology, srcDeviceId, dstDeviceId);
  if (!route) {
    return {
      hops: [],
      events: [
        {
          id: `err-${Date.now()}`,
          timeMs: 0,
          protocol,
          srcLabel: src.hostname,
          dstLabel: dst.hostname,
          hopLabel: 'No Route',
          status: 'LOST',
          message: `Destination unreachable: no active UP path from ${src.hostname} to ${dst.hostname}.`,
        },
      ],
      totalMs: 0,
      reachable: false,
    };
  }

  const rng = pseudoRand(seed);
  const hops: LabPacketHop[] = [];
  const events: LabPduEvent[] = [];
  const packetCount =
    protocol === 'ICMP' ? 2 : protocol === 'TRACEROUTE' ? 1 : protocol === 'UDP' ? 3 : 4;
  let cursorMs = 0;

  const byId = new Map(topology.devices.map((d) => [d.id, d]));

  for (let p = 0; p < packetCount; p++) {
    let failed = false;
    const pktLabel =
      protocol === 'ICMP'
        ? `ICMP Echo #${p + 1}`
        : protocol === 'TRACEROUTE'
        ? 'TTL Probe'
        : protocol === 'TCP'
        ? p === 0
          ? 'SYN'
          : `DATA #${p}`
        : `${protocol} #${p}`;

    // Forward hops
    for (let i = 0; i < route.linkIds.length; i++) {
      const from = byId.get(route.deviceIds[i])!;
      const to = byId.get(route.deviceIds[i + 1])!;
      const linkId = route.linkIds[i];
      const wan = to.wanConfig ?? from.wanConfig;
      const hopDelay = wan ? Math.max(120, wan.delayMs * 5) : 210;

      let outcome: 'DELIVERED' | 'LOST' | 'CORRUPTED' = 'DELIVERED';
      if (to.wanConfig) {
        const roll = rng() * 100;
        if (roll < to.wanConfig.lossPct) outcome = 'LOST';
        else if (roll < to.wanConfig.lossPct + to.wanConfig.corruptPct) outcome = 'CORRUPTED';
      }

      const startMs = cursorMs;
      const endMs = startMs + hopDelay;
      hops.push({
        id: `hop-f-${p}-${i}`,
        packetIndex: p,
        label: outcome === 'CORRUPTED' ? `${pktLabel} [CRC!]` : pktLabel,
        protocol,
        direction: 'FWD',
        fromDeviceId: from.id,
        toDeviceId: to.id,
        linkId,
        startMs,
        endMs,
        outcome,
        summary: `${from.hostname} → ${to.hostname}: ${outcome}`,
      });

      events.push({
        id: `ev-f-${p}-${i}`,
        timeMs: startMs,
        protocol,
        srcLabel: `${from.hostname}${getDevicePrimaryIp(from) ? ` (${getDevicePrimaryIp(from)})` : ''}`,
        dstLabel: `${to.hostname}${getDevicePrimaryIp(to) ? ` (${getDevicePrimaryIp(to)})` : ''}`,
        hopLabel: `${from.hostname} → ${to.hostname}`,
        status: outcome,
        message:
          outcome === 'LOST'
            ? `${pktLabel} dropped at ${to.hostname} (WAN Loss ${to.wanConfig?.lossPct}%).`
            : outcome === 'CORRUPTED'
            ? `${pktLabel} suffered bit flip inside ${to.hostname} (CRC mismatch).`
            : `${pktLabel} forwarded via ${from.hostname} → ${to.hostname}.`,
      });

      cursorMs = endMs + 40;
      if (outcome === 'LOST' || (outcome === 'CORRUPTED' && protocol === 'UDP')) {
        failed = true;
        break;
      }
    }

    // Reverse ACK / Echo Reply hops for non-UDP
    if (!failed && protocol !== 'UDP') {
      const ackLabel =
        protocol === 'ICMP'
          ? `Echo Reply #${p + 1}`
          : protocol === 'TRACEROUTE'
          ? 'ICMP Time/Reply'
          : protocol === 'TCP' && p === 0
          ? 'SYN-ACK'
          : `ACK #${p}`;

      for (let i = route.linkIds.length - 1; i >= 0; i--) {
        const from = byId.get(route.deviceIds[i + 1])!;
        const to = byId.get(route.deviceIds[i])!;
        const linkId = route.linkIds[i];
        const wan = to.wanConfig ?? from.wanConfig;
        const hopDelay = wan ? Math.max(120, wan.delayMs * 5) : 185;
        const startMs = cursorMs;
        const endMs = startMs + hopDelay;

        hops.push({
          id: `hop-r-${p}-${i}`,
          packetIndex: p,
          label: ackLabel,
          protocol,
          direction: 'REV',
          fromDeviceId: from.id,
          toDeviceId: to.id,
          linkId,
          startMs,
          endMs,
          outcome: 'DELIVERED',
          summary: `${from.hostname} → ${to.hostname}: ${ackLabel}`,
        });

        events.push({
          id: `ev-r-${p}-${i}`,
          timeMs: startMs,
          protocol,
          srcLabel: from.hostname,
          dstLabel: to.hostname,
          hopLabel: `${from.hostname} → ${to.hostname}`,
          status: 'DELIVERED',
          message: `${ackLabel} returned across ${from.hostname} → ${to.hostname}.`,
        });

        cursorMs = endMs + 35;
      }
    }

    cursorMs += 100;
  }

  return { hops, events, totalMs: cursorMs, reachable: true };
}

export function executeLabCliCommand(
  topology: LabTopology,
  device: LabDevice,
  rawCmd: string
): { lines: string[]; kind: 'output' | 'error' | 'success'; clear?: boolean; targetDeviceId?: string } {
  const cmd = rawCmd.trim();
  const lower = cmd.toLowerCase();

  if (!cmd) return { lines: [], kind: 'output' };
  if (lower === 'clear' || lower === 'cls') return { lines: [], kind: 'output', clear: true };

  if (lower === 'help' || lower === '?') {
    return {
      kind: 'output',
      lines: [
        'Available NetProto CLI commands:',
        '  ipconfig / show ip interface brief   Show interface IPs, masks & link status',
        '  show ip route                        Display connected & static IPv4 routes',
        '  arp -a                               Show ARP cache entries',
        '  netstat                              Show active transport listeners',
        '  ping <ipv4>                          Test reachability & animate ICMP echo',
        '  traceroute <ipv4>                    Trace hop-by-hop L3 path',
        '  clear                                Clear terminal output',
      ],
    };
  }

  if (lower === 'ipconfig' || lower === 'show ip interface brief' || lower === 'show ip int br') {
    const lines = [
      `Host: ${device.hostname} (${device.modelLabel})`,
      `System MAC: ${device.systemMac}  Default GW: ${device.defaultGateway || 'N/A'}`,
      'Interface       IPv4 Address     Mask             Status   Speed',
      '--------------------------------------------------------------------',
      ...device.ports.map(
        (p) =>
          `${p.shortName.padEnd(15)} ${(p.ip || 'unassigned').padEnd(16)} ${(p.subnetMask || '—').padEnd(16)} ${p.status.padEnd(8)} ${p.speed}`
      ),
    ];
    return { kind: 'output', lines };
  }

  if (lower === 'show ip route') {
    const routes = getConnectedRoutes(device);
    if (routes.length === 0) {
      return { kind: 'output', lines: ['Routing table is empty (L2 device or no IP assigned).'] };
    }
    return {
      kind: 'output',
      lines: [
        'Codes: C - connected, S - static',
        ...routes.map(
          (r) => `${r.type}  ${r.network}/${r.mask} via ${r.nextHop} [${r.iface}]`
        ),
      ],
    };
  }

  if (lower === 'arp -a' || lower === 'show arp') {
    if (device.arpTable.length === 0) {
      return { kind: 'output', lines: ['No ARP entries cached yet.'] };
    }
    return {
      kind: 'output',
      lines: [
        'Internet Address   Physical Address    Interface   Age',
        ...device.arpTable.map(
          (a) => `${a.ip.padEnd(18)} ${a.mac.padEnd(19)} ${a.iface.padEnd(11)} ${a.ageSec}s`
        ),
      ],
    };
  }

  if (lower === 'netstat') {
    if (device.listeners.length === 0) {
      return { kind: 'output', lines: ['No listening transport sockets.'] };
    }
    return {
      kind: 'output',
      lines: ['Active Listeners:', ...device.listeners.map((l) => `  LISTENING  ${l}`)],
    };
  }

  if (lower.startsWith('ping ') || lower.startsWith('traceroute ')) {
    const isTrace = lower.startsWith('traceroute ');
    const targetIp = cmd.split(/\s+/)[1] ?? '';
    const target = topology.devices.find((d) => d.ports.some((p) => p.ip === targetIp));
    if (!target) {
      return {
        kind: 'error',
        lines: [`Request failed: no device on topology owns IPv4 ${targetIp}.`],
      };
    }
    const route = findRoutePath(topology, device.id, target.id);
    if (!route) {
      return {
        kind: 'error',
        lines: [`${isTrace ? 'Traceroute' : 'Ping'} to ${targetIp} (${target.hostname}): Destination host unreachable.`],
      };
    }

    const hopNames = route.deviceIds.map((id) => {
      const d = topology.devices.find((x) => x.id === id)!;
      const ip = getDevicePrimaryIp(d);
      return `${d.hostname}${ip ? ` [${ip}]` : ''}`;
    });

    if (isTrace) {
      return {
        kind: 'success',
        targetDeviceId: target.id,
        lines: [
          `Tracing route to ${target.hostname} [${targetIp}] over max 30 hops:`,
          ...hopNames.map((n, i) => `  ${i + 1}   ${(i + 1) * 14} ms   ${n}`),
          'Trace complete.',
        ],
      };
    }

    return {
      kind: 'success',
      targetDeviceId: target.id,
      lines: [
        `Pinging ${targetIp} (${target.hostname}) with 32 bytes of data:`,
        `  Reply from ${targetIp}: bytes=32 time=${route.linkIds.length * 12}ms TTL=64`,
        `  Reply from ${targetIp}: bytes=32 time=${route.linkIds.length * 12 + 2}ms TTL=64`,
        `Packets: Sent = 2, Received = 2, Lost = 0 (0% loss) · Animating on canvas.`,
      ],
    };
  }

  return {
    kind: 'error',
    lines: [`Unknown command "${cmd}". Type "help" for supported diagnostics.`],
  };
}
