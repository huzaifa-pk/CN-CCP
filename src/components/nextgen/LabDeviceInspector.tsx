import { useState } from 'react';
import {
  Activity,
  Cpu,
  Plus,
  Route,
  Send,
  Terminal,
  X,
} from 'lucide-react';
import { executeLabCliCommand, getConnectedRoutes, getDevicePrimaryIp } from './labEngine.ts';
import { renderDeviceIcon } from './LabDevicePalette.tsx';
import type {
  LabCliLine,
  LabDevice,
  LabPort,
  LabTopology,
} from './labTypes.ts';

interface LabDeviceInspectorProps {
  topology: LabTopology;
  device: LabDevice | null;
  onClose: () => void;
  onUpdateDevice: (deviceId: string, updater: (d: LabDevice) => LabDevice) => void;
  onAnimateTraffic: (srcId: string, dstId: string, protocol: 'ICMP' | 'TRACEROUTE' | 'TCP') => void;
  onLaunchInExplorer: () => void;
}

type InspectorTab = 'overview' | 'ports' | 'routing' | 'cli';

export function LabDeviceInspector({
  topology,
  device,
  onClose,
  onUpdateDevice,
  onAnimateTraffic,
  onLaunchInExplorer,
}: LabDeviceInspectorProps) {
  const [tab, setTab] = useState<InspectorTab>('overview');
  const [cliInput, setCliInput] = useState('');
  const [cliLines, setCliLines] = useState<LabCliLine[]>([
    { id: 'init', kind: 'output', text: 'NetProto IOS-Lite CLI ready. Type "help" for diagnostics.' },
  ]);
  const [routeNet, setRouteNet] = useState('10.0.0.0');
  const [routeMask, setRouteMask] = useState('255.255.255.0');
  const [routeHop, setRouteHop] = useState('192.168.1.1');

  if (!device) {
    return (
      <aside className="h-full bg-[var(--np-shell)] border-l border-[var(--np-border)] p-6 flex flex-col items-center justify-center text-center">
        <Cpu className="w-8 h-8 text-[var(--np-muted)]/60 mb-2" />
        <div className="text-sm font-bold text-[var(--np-text)]">Device Inspector</div>
        <p className="text-xs text-[var(--np-muted)] mt-1 max-w-[240px]">
          Click any router, switch, PC, server, or WAN cloud on the canvas to configure IPs, interfaces, routing tables, and run CLI diagnostics.
        </p>
      </aside>
    );
  }

  const routes = getConnectedRoutes(device);

  const neighborOf = (portId: string) => {
    const link = topology.links.find(
      (l) =>
        (l.aDeviceId === device.id && l.aPortId === portId) ||
        (l.bDeviceId === device.id && l.bPortId === portId)
    );
    if (!link) return null;
    const otherId = link.aDeviceId === device.id ? link.bDeviceId : link.aDeviceId;
    return topology.devices.find((d) => d.id === otherId)?.hostname ?? null;
  };

  const updatePort = (portId: string, patch: Partial<LabPort>) => {
    onUpdateDevice(device.id, (d) => ({
      ...d,
      ports: d.ports.map((p) => (p.id === portId ? { ...p, ...patch } : p)),
    }));
  };

  const runCli = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = cliInput.trim();
    if (!cmd) return;
    setCliInput('');
    const res = executeLabCliCommand(topology, device, cmd);
    if (res.clear) {
      setCliLines([]);
      return;
    }
    const promptLine: LabCliLine = { id: `p-${Date.now()}`, kind: 'prompt', text: `${device.hostname}> ${cmd}` };
    const outLines: LabCliLine[] = res.lines.map((line, i) => ({
      id: `o-${Date.now()}-${i}`,
      kind: res.kind,
      text: line,
    }));
    setCliLines((prev) => [...prev, promptLine, ...outLines]);

    if (res.targetDeviceId) {
      onAnimateTraffic(device.id, res.targetDeviceId, cmd.toLowerCase().startsWith('traceroute') ? 'TRACEROUTE' : 'ICMP');
    }
  };

  return (
    <aside className="h-full flex flex-col bg-[var(--np-shell)] border-l border-[var(--np-border)] overflow-hidden">
      {/* Header */}
      <div className="px-3 py-2.5 bg-[var(--np-panel)] border-b border-[var(--np-border)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-[6px] bg-[var(--np-elevated)] border border-[var(--np-border)] flex items-center justify-center text-[var(--np-cyan)] shrink-0">
            {renderDeviceIcon(device.modelId, 'w-4 h-4')}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--np-text)] truncate">{device.hostname}</div>
            <div className="text-[10px] font-mono text-[var(--np-muted)] truncate">{device.modelLabel}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded text-[var(--np-muted)] hover:text-[var(--np-text)] cursor-pointer"
          aria-label="Close inspector"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 4 Tabs */}
      <div className="grid grid-cols-4 border-b border-[var(--np-border)] bg-[var(--np-shell)] shrink-0">
        {(
          [
            { id: 'overview', label: 'Overview', icon: Cpu },
            { id: 'ports', label: 'Ports', icon: Activity },
            { id: 'routing', label: 'Routing', icon: Route },
            { id: 'cli', label: 'CLI', icon: Terminal },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-2 flex flex-col items-center gap-0.5 text-[10px] font-semibold border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[var(--np-accent)] text-[var(--np-text)] bg-[var(--np-panel)]'
                  : 'border-transparent text-[var(--np-muted)] hover:text-[var(--np-text)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3 text-xs space-y-3">
        {tab === 'overview' && (
          <>
            <Field label="Hostname">
              <input
                type="text"
                value={device.hostname}
                onChange={(e) => onUpdateDevice(device.id, (d) => ({ ...d, hostname: e.target.value }))}
                className="w-full rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] px-2.5 py-1.5 font-mono text-[var(--np-text)]"
              />
            </Field>
            <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
              <InfoChip label="Model" value={device.modelLabel} />
              <InfoChip label="Primary IP" value={getDevicePrimaryIp(device) || 'Unassigned'} />
              <InfoChip label="System MAC" value={device.systemMac} />
              <InfoChip label="Category" value={device.category} />
            </div>

            {device.category === 'END' && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Default Gateway">
                  <input
                    type="text"
                    value={device.defaultGateway}
                    onChange={(e) => onUpdateDevice(device.id, (d) => ({ ...d, defaultGateway: e.target.value }))}
                    className="w-full rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] px-2 py-1 font-mono text-[11px] text-[var(--np-text)]"
                  />
                </Field>
                <Field label="DNS Server">
                  <input
                    type="text"
                    value={device.dnsServer}
                    onChange={(e) => onUpdateDevice(device.id, (d) => ({ ...d, dnsServer: e.target.value }))}
                    className="w-full rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] px-2 py-1 font-mono text-[11px] text-[var(--np-text)]"
                  />
                </Field>
              </div>
            )}

            {device.wanConfig && (
              <div className="p-2.5 rounded-[8px] border border-[var(--np-amber)]/40 bg-[var(--np-amber-soft)] space-y-2">
                <div className="text-[10px] font-bold uppercase text-[var(--np-amber)]">
                  WAN Impairment Profile
                </div>
                <WanSlider
                  label="Packet Loss"
                  value={device.wanConfig.lossPct}
                  unit="%"
                  max={50}
                  onChange={(v) =>
                    onUpdateDevice(device.id, (d) => ({
                      ...d,
                      wanConfig: { ...d.wanConfig!, lossPct: v },
                    }))
                  }
                />
                <WanSlider
                  label="Bit Corruption"
                  value={device.wanConfig.corruptPct}
                  unit="%"
                  max={50}
                  onChange={(v) =>
                    onUpdateDevice(device.id, (d) => ({
                      ...d,
                      wanConfig: { ...d.wanConfig!, corruptPct: v },
                    }))
                  }
                />
                <WanSlider
                  label="Link Delay"
                  value={device.wanConfig.delayMs}
                  unit=" ms"
                  max={250}
                  onChange={(v) =>
                    onUpdateDevice(device.id, (d) => ({
                      ...d,
                      wanConfig: { ...d.wanConfig!, delayMs: v },
                    }))
                  }
                />
              </div>
            )}

            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--np-muted)] mb-1">
                Active Transport Listeners
              </div>
              <div className="flex flex-wrap gap-1">
                {device.listeners.length > 0 ? (
                  device.listeners.map((l) => (
                    <span
                      key={l}
                      className="px-2 py-0.5 rounded bg-[var(--np-emerald-soft)] border border-[var(--np-emerald)]/40 font-mono text-[10px] text-[var(--np-emerald)]"
                    >
                      {l}
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] text-[var(--np-muted)]">None</span>
                )}
              </div>
            </div>
          </>
        )}

        {tab === 'ports' && (
          <div className="space-y-2">
            {device.ports.map((p) => {
              const neighbor = neighborOf(p.id);
              return (
                <div key={p.id} className="p-2.5 rounded-[8px] border border-[var(--np-border)] bg-[var(--np-panel)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-mono font-bold text-[var(--np-text)]">{p.shortName}</div>
                      <div className="text-[10px] font-mono text-[var(--np-muted)]">
                        {p.speed} · {p.duplex}
                        {neighbor ? ` · ↔ ${neighbor}` : ' · unplugged'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => updatePort(p.id, { status: p.status === 'UP' ? 'DOWN' : 'UP' })}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                        p.status === 'UP'
                          ? 'bg-[var(--np-emerald-soft)] border-[var(--np-emerald)]/50 text-[var(--np-emerald)]'
                          : 'bg-[var(--np-rose-soft)] border-[var(--np-rose)]/50 text-[var(--np-rose)]'
                      }`}
                    >
                      {p.status}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={p.ip}
                      placeholder="IPv4 address"
                      onChange={(e) => updatePort(p.id, { ip: e.target.value })}
                      className="rounded-[5px] border border-[var(--np-border)] bg-[var(--np-elevated)] px-2 py-1 font-mono text-[10px] text-[var(--np-text)]"
                    />
                    <input
                      type="text"
                      value={p.subnetMask}
                      placeholder="Subnet mask"
                      onChange={(e) => updatePort(p.id, { subnetMask: e.target.value })}
                      className="rounded-[5px] border border-[var(--np-border)] bg-[var(--np-elevated)] px-2 py-1 font-mono text-[10px] text-[var(--np-text)]"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'routing' && (
          <>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--np-muted)] mb-1.5">
                IPv4 Routing Table
              </div>
              <div className="rounded-[7px] border border-[var(--np-border)] overflow-hidden font-mono text-[10px]">
                <table className="w-full text-left">
                  <thead className="bg-[var(--np-panel)] text-[var(--np-muted)] border-b border-[var(--np-border)]">
                    <tr>
                      <th className="px-2 py-1">T</th>
                      <th className="px-2 py-1">Network</th>
                      <th className="px-2 py-1">Next Hop</th>
                      <th className="px-2 py-1">Iface</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--np-border)]">
                    {routes.map((r) => (
                      <tr key={r.id}>
                        <td className={`px-2 py-1 font-bold ${r.type === 'C' ? 'text-[var(--np-emerald)]' : 'text-[var(--np-cyan)]'}`}>
                          {r.type}
                        </td>
                        <td className="px-2 py-1 text-[var(--np-text)]">{r.network}</td>
                        <td className="px-2 py-1 text-[var(--np-muted)]">{r.nextHop}</td>
                        <td className="px-2 py-1 text-[var(--np-muted)]">{r.iface}</td>
                      </tr>
                    ))}
                    {routes.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-2 py-3 text-center text-[var(--np-muted)]">No routes</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                onUpdateDevice(device.id, (d) => ({
                  ...d,
                  staticRoutes: [
                    ...d.staticRoutes,
                    {
                      id: `sr-${Date.now()}`,
                      network: routeNet,
                      mask: routeMask,
                      nextHop: routeHop,
                      iface: d.ports[0]?.shortName ?? 'eth0',
                      type: 'S',
                    },
                  ],
                }));
              }}
              className="p-2.5 rounded-[8px] border border-[var(--np-border)] bg-[var(--np-panel)] space-y-2"
            >
              <div className="text-[10px] font-bold uppercase text-[var(--np-cyan)]">+ Add Static Route</div>
              <div className="grid grid-cols-2 gap-1.5">
                <input value={routeNet} onChange={(e) => setRouteNet(e.target.value)} placeholder="Network" className="rounded border border-[var(--np-border)] bg-[var(--np-elevated)] px-2 py-1 font-mono text-[10px] text-[var(--np-text)]" />
                <input value={routeMask} onChange={(e) => setRouteMask(e.target.value)} placeholder="Mask" className="rounded border border-[var(--np-border)] bg-[var(--np-elevated)] px-2 py-1 font-mono text-[10px] text-[var(--np-text)]" />
              </div>
              <div className="flex gap-1.5">
                <input value={routeHop} onChange={(e) => setRouteHop(e.target.value)} placeholder="Next hop IP" className="flex-1 rounded border border-[var(--np-border)] bg-[var(--np-elevated)] px-2 py-1 font-mono text-[10px] text-[var(--np-text)]" />
                <button type="submit" className="px-2.5 py-1 rounded bg-[var(--np-accent)] text-white text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer">
                  <Plus className="w-3 h-3" /> Add
                </button>
              </div>
            </form>

            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--np-muted)] mb-1.5">
                ARP Cache ({device.arpTable.length})
              </div>
              <div className="rounded-[7px] border border-[var(--np-border)] overflow-hidden font-mono text-[10px]">
                <table className="w-full text-left">
                  <thead className="bg-[var(--np-panel)] text-[var(--np-muted)] border-b border-[var(--np-border)]">
                    <tr>
                      <th className="px-2 py-1">IP</th>
                      <th className="px-2 py-1">MAC</th>
                      <th className="px-2 py-1">Iface</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--np-border)]">
                    {device.arpTable.map((a) => (
                      <tr key={a.ip}>
                        <td className="px-2 py-1 text-[var(--np-text)]">{a.ip}</td>
                        <td className="px-2 py-1 text-[var(--np-muted)]">{a.mac}</td>
                        <td className="px-2 py-1 text-[var(--np-muted)]">{a.iface}</td>
                      </tr>
                    ))}
                    {device.arpTable.length === 0 && (
                      <tr>
                        <td colSpan={3} className="px-2 py-3 text-center text-[var(--np-muted)]">No ARP entries</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {tab === 'cli' && (
          <div className="flex flex-col h-full min-h-[260px] gap-2">
            <div className="flex-1 rounded-[8px] border border-[var(--np-border)] bg-[var(--np-terminal-bg)] p-2.5 font-mono text-[10px] overflow-y-auto space-y-1 max-h-[300px]">
              {cliLines.map((line) => (
                <div
                  key={line.id}
                  className={
                    line.kind === 'prompt'
                      ? 'text-[#22D3EE] font-semibold'
                      : line.kind === 'error'
                      ? 'text-[#F43F5E]'
                      : line.kind === 'success'
                      ? 'text-[#10B981]'
                      : 'text-[#E2E8F0] whitespace-pre'
                  }
                >
                  {line.text}
                </div>
              ))}
            </div>

            <form onSubmit={runCli} className="flex gap-1.5">
              <input
                type="text"
                value={cliInput}
                onChange={(e) => setCliInput(e.target.value)}
                placeholder="ping 10.0.0.20 | show ip route | help"
                className="flex-1 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--np-text)]"
              />
              <button
                type="submit"
                className="px-2.5 py-1.5 rounded-[6px] bg-[var(--np-accent)] text-white text-xs font-semibold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>

            <button
              type="button"
              onClick={onLaunchInExplorer}
              className="w-full py-2 rounded-[6px] border border-[var(--np-emerald)]/50 bg-[var(--np-emerald-soft)] text-[var(--np-emerald)] text-[11px] font-semibold cursor-pointer hover:brightness-110"
            >
              Launch Transport Transfer in Protocol Explorer →
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--np-muted)] mb-1">
        {label}
      </label>
      {children}
    </div>
  );
}

function InfoChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-2 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] min-w-0">
      <div className="text-[9px] uppercase text-[var(--np-muted)] font-sans">{label}</div>
      <div className="text-[10px] font-semibold text-[var(--np-text)] truncate mt-0.5">{value}</div>
    </div>
  );
}

function WanSlider({
  label,
  value,
  unit,
  max,
  onChange,
}: {
  label: string;
  value: number;
  unit: string;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex justify-between text-[10px] font-mono text-[var(--np-text)]">
        <span>{label}</span>
        <span className="font-bold">{value}{unit}</span>
      </div>
      <input
        type="range"
        min={0}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 cursor-pointer"
      />
    </div>
  );
}
