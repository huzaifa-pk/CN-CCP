export type LabDeviceCategory = 'END' | 'SWITCH' | 'ROUTER' | 'WAN';

export type LabDeviceModelId =
  | 'pc'
  | 'laptop'
  | 'web-server'
  | 'file-server'
  | 'dns-server'
  | 'voip-phone'
  | 'switch-2960'
  | 'switch-3560'
  | 'router-4331'
  | 'router-2911'
  | 'router-1941'
  | 'wan-cloud'
  | 'firewall';

export type LabCableType =
  | 'auto'
  | 'copper-straight'
  | 'copper-crossover'
  | 'fiber'
  | 'serial-dce';

export type LabTool = 'select' | 'cable' | 'pdu-ping' | 'pdu-stream' | 'delete';

export type LabTrafficProtocol = 'ICMP' | 'TRACEROUTE' | 'TCP' | 'UDP' | 'RDT_3_0' | 'GBN' | 'SR';

export interface LabPort {
  id: string;
  name: string;
  shortName: string;
  kind: 'copper' | 'fiber' | 'serial';
  speed: string;
  duplex: 'Full' | 'Half' | 'Auto';
  status: 'UP' | 'DOWN';
  ip: string;
  subnetMask: string;
  mac: string;
}

export interface LabRouteEntry {
  id: string;
  network: string;
  mask: string;
  nextHop: string;
  iface: string;
  type: 'C' | 'S';
}

export interface LabArpEntry {
  ip: string;
  mac: string;
  iface: string;
  ageSec: number;
}

export interface LabWanConfig {
  lossPct: number;
  corruptPct: number;
  delayMs: number;
}

export interface LabDevice {
  id: string;
  modelId: LabDeviceModelId;
  category: LabDeviceCategory;
  hostname: string;
  modelLabel: string;
  x: number;
  y: number;
  systemMac: string;
  defaultGateway: string;
  dnsServer: string;
  listeners: string[];
  ports: LabPort[];
  staticRoutes: LabRouteEntry[];
  arpTable: LabArpEntry[];
  wanConfig?: LabWanConfig;
}

export interface LabLink {
  id: string;
  cableType: Exclude<LabCableType, 'auto'>;
  aDeviceId: string;
  aPortId: string;
  bDeviceId: string;
  bPortId: string;
}

export interface LabTopology {
  devices: LabDevice[];
  links: LabLink[];
}

export interface LabValidationHint {
  id: string;
  severity: 'error' | 'warning' | 'ok';
  deviceId?: string;
  title: string;
  detail: string;
}

export interface LabPacketHop {
  id: string;
  packetIndex: number;
  label: string;
  protocol: LabTrafficProtocol;
  direction: 'FWD' | 'REV';
  fromDeviceId: string;
  toDeviceId: string;
  linkId: string;
  startMs: number;
  endMs: number;
  outcome: 'DELIVERED' | 'LOST' | 'CORRUPTED';
  summary: string;
}

export interface LabPduEvent {
  id: string;
  timeMs: number;
  protocol: LabTrafficProtocol;
  srcLabel: string;
  dstLabel: string;
  hopLabel: string;
  status: 'DELIVERED' | 'LOST' | 'CORRUPTED' | 'INFO';
  message: string;
}

export interface LabCliLine {
  id: string;
  kind: 'prompt' | 'output' | 'error' | 'success';
  text: string;
}

export interface LabDeviceCatalogItem {
  modelId: LabDeviceModelId;
  label: string;
  category: LabDeviceCategory;
  subtitle: string;
  defaultPrefix: string;
}

export const LAB_DEVICE_CATALOG: LabDeviceCatalogItem[] = [
  { modelId: 'pc', label: 'PC (Host)', category: 'END', subtitle: 'Desktop workstation', defaultPrefix: 'PC' },
  { modelId: 'laptop', label: 'Laptop', category: 'END', subtitle: 'Mobile client host', defaultPrefix: 'Laptop' },
  { modelId: 'web-server', label: 'Web Server (:8080)', category: 'END', subtitle: 'HTTP / TCP :8080', defaultPrefix: 'WebSrv' },
  { modelId: 'file-server', label: 'File Server (:9090)', category: 'END', subtitle: 'FTP / TCP :9090', defaultPrefix: 'FileSrv' },
  { modelId: 'dns-server', label: 'DNS Server (:53)', category: 'END', subtitle: 'UDP :53 resolver', defaultPrefix: 'DNSSrv' },
  { modelId: 'voip-phone', label: 'VoIP Phone (UDP)', category: 'END', subtitle: 'RTP / UDP voice', defaultPrefix: 'VoIP' },
  { modelId: 'switch-2960', label: 'Switch 2960-24TT', category: 'SWITCH', subtitle: 'Fa0/1–24 · Gi0/1–2', defaultPrefix: 'SW' },
  { modelId: 'switch-3560', label: 'L3 Switch 3560', category: 'SWITCH', subtitle: 'Multilayer switch', defaultPrefix: 'MLS' },
  { modelId: 'router-4331', label: 'Router ISR-4331', category: 'ROUTER', subtitle: 'Gi0/0/0 · Gi0/0/1 · Se0/1/0', defaultPrefix: 'R' },
  { modelId: 'router-2911', label: 'Router 2911', category: 'ROUTER', subtitle: '3× GigabitEthernet', defaultPrefix: 'R' },
  { modelId: 'router-1941', label: 'Router 1941', category: 'ROUTER', subtitle: '2× Gi + Serial DCE', defaultPrefix: 'R' },
  { modelId: 'wan-cloud', label: 'WAN Impairment Cloud', category: 'WAN', subtitle: 'Loss / Corrupt / Delay', defaultPrefix: 'WAN' },
  { modelId: 'firewall', label: 'Firewall', category: 'WAN', subtitle: 'Edge packet filter', defaultPrefix: 'FW' },
];

export const LAB_CABLE_CATALOG: { id: LabCableType; label: string; color: string; dashed?: boolean }[] = [
  { id: 'auto', label: 'Auto-Connect', color: '#22D3EE' },
  { id: 'copper-straight', label: 'Copper Straight-Through', color: '#3B82F6' },
  { id: 'copper-crossover', label: 'Copper Crossover', color: '#F59E0B', dashed: true },
  { id: 'fiber', label: 'Fiber Optic', color: '#10B981' },
  { id: 'serial-dce', label: 'Serial DCE', color: '#F43F5E', dashed: true },
];
