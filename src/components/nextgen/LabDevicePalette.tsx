import { useMemo, useState } from 'react';
import {
  Cable,
  ChevronDown,
  CloudLightning,
  Database,
  Globe,
  Laptop,
  Monitor,
  Network,
  Phone,
  Router,
  Search,
  Server,
  Shield,
} from 'lucide-react';
import {
  LAB_CABLE_CATALOG,
  LAB_DEVICE_CATALOG,
  type LabCableType,
  type LabDeviceCategory,
  type LabDeviceModelId,
} from './labTypes.ts';

interface LabDevicePaletteProps {
  activeCable: LabCableType;
  cableToolActive: boolean;
  onPlaceDevice: (modelId: LabDeviceModelId) => void;
  onSelectCable: (cable: LabCableType) => void;
}

const GROUPS: { id: LabDeviceCategory; label: string }[] = [
  { id: 'END', label: 'End Devices' },
  { id: 'SWITCH', label: 'Switches' },
  { id: 'ROUTER', label: 'Routers' },
  { id: 'WAN', label: 'WAN & Security' },
];

export function renderDeviceIcon(modelId: LabDeviceModelId, className = 'w-4 h-4') {
  switch (modelId) {
    case 'pc':
      return <Monitor className={className} />;
    case 'laptop':
      return <Laptop className={className} />;
    case 'web-server':
      return <Globe className={className} />;
    case 'file-server':
      return <Server className={className} />;
    case 'dns-server':
      return <Database className={className} />;
    case 'voip-phone':
      return <Phone className={className} />;
    case 'switch-2960':
    case 'switch-3560':
      return <Network className={className} />;
    case 'router-4331':
    case 'router-2911':
    case 'router-1941':
      return <Router className={className} />;
    case 'wan-cloud':
      return <CloudLightning className={className} />;
    case 'firewall':
      return <Shield className={className} />;
  }
}

export function LabDevicePalette({
  activeCable,
  cableToolActive,
  onPlaceDevice,
  onSelectCable,
}: LabDevicePaletteProps) {
  const [search, setSearch] = useState('');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    END: true,
    SWITCH: true,
    ROUTER: true,
    WAN: true,
    CABLES: true,
  });

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return LAB_DEVICE_CATALOG;
    return LAB_DEVICE_CATALOG.filter(
      (d) =>
        d.label.toLowerCase().includes(q) ||
        d.subtitle.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q)
    );
  }, [search]);

  return (
    <aside className="h-full flex flex-col bg-[var(--np-shell)] border-r border-[var(--np-border)] overflow-hidden">
      <div className="p-3 border-b border-[var(--np-border)] space-y-2 shrink-0">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--np-muted)]">
            LIBRARY — Components
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--np-elevated)] border border-[var(--np-border)] text-[var(--np-muted)]">
            13 HW
          </span>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--np-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search devices..."
            className="w-full rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] pl-8 pr-2.5 py-1.5 text-xs text-[var(--np-text)] placeholder:text-[var(--np-muted)]"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[var(--np-border)]">
        {GROUPS.map((group) => {
          const items = filteredDevices.filter((d) => d.category === group.id);
          if (items.length === 0) return null;
          const open = openGroups[group.id];
          const accent =
            group.id === 'ROUTER'
              ? 'text-[var(--np-cyan)]'
              : group.id === 'SWITCH'
              ? 'text-[var(--np-emerald)]'
              : group.id === 'WAN'
              ? 'text-[var(--np-amber)]'
              : 'text-[var(--np-accent)]';

          return (
            <div key={group.id}>
              <button
                type="button"
                onClick={() => setOpenGroups((p) => ({ ...p, [group.id]: !p[group.id] }))}
                className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--np-muted)] hover:bg-[var(--np-elevated)]/50 cursor-pointer"
              >
                <span>{group.label}</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? '' : '-rotate-90'}`} />
              </button>

              {open && (
                <div className="px-2 pb-2 grid grid-cols-1 gap-1">
                  {items.map((item) => (
                    <button
                      key={item.modelId}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/netproto-device', item.modelId);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onClick={() => onPlaceDevice(item.modelId)}
                      className="flex items-center gap-2.5 p-2 rounded-[7px] border border-[var(--np-border)] bg-[var(--np-panel)] hover:border-[var(--np-accent)] hover:bg-[var(--np-elevated)] text-left transition-colors cursor-grab active:cursor-grabbing"
                      title={`Click or drag to place ${item.label}`}
                    >
                      <div className={`w-7 h-7 rounded-[6px] bg-[var(--np-elevated)] border border-[var(--np-border)] flex items-center justify-center shrink-0 ${accent}`}>
                        {renderDeviceIcon(item.modelId, 'w-3.5 h-3.5')}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-[var(--np-text)] truncate">{item.label}</div>
                        <div className="text-[10px] font-mono text-[var(--np-muted)] truncate">{item.subtitle}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {/* Connections (Cables) */}
        <div>
          <button
            type="button"
            onClick={() => setOpenGroups((p) => ({ ...p, CABLES: !p.CABLES }))}
            className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--np-muted)] hover:bg-[var(--np-elevated)]/50 cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <Cable className="w-3.5 h-3.5 text-[var(--np-cyan)]" />
              Connections
            </span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openGroups.CABLES ? '' : '-rotate-90'}`} />
          </button>
          {openGroups.CABLES && (
            <div className="px-2 pb-3 space-y-1">
              {LAB_CABLE_CATALOG.map((cable) => {
                const selected = cableToolActive && activeCable === cable.id;
                return (
                  <button
                    key={cable.id}
                    type="button"
                    onClick={() => onSelectCable(cable.id)}
                    className={`w-full px-2.5 py-1.5 rounded-[7px] border flex items-center gap-2.5 text-left text-[11px] font-medium cursor-pointer transition-colors ${
                      selected
                        ? 'border-[var(--np-cyan)] bg-[var(--np-cyan-soft)] text-[var(--np-text)] font-semibold'
                        : 'border-[var(--np-border)] bg-[var(--np-panel)] text-[var(--np-text)] hover:bg-[var(--np-elevated)]'
                    }`}
                  >
                    <svg width="24" height="8" className="shrink-0" aria-hidden="true">
                      <line
                        x1="0"
                        y1="4"
                        x2="24"
                        y2="4"
                        stroke={cable.color}
                        strokeWidth="2.5"
                        strokeDasharray={cable.dashed ? '4 2' : undefined}
                      />
                    </svg>
                    <span className="truncate">{cable.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
