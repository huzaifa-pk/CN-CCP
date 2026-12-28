import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Cpu,
  Database,
  HardDrive,
  Keyboard,
  Layers,
  Maximize2,
  Minimize2,
  Moon,
  PanelLeft,
  Search,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { PROTOCOL_META, type PresetId, type ProtocolId } from '../../engine/types.ts';
import { isNeonConfigured } from '../../lib/neon.ts';

export type NextGenWorkspace = 'explorer' | 'simulator';
export type NextGenTheme = 'dark' | 'light';

interface NextGenHeaderProps {
  workspace: NextGenWorkspace;
  onWorkspaceChange: (ws: NextGenWorkspace) => void;
  protocol: ProtocolId;
  theme: NextGenTheme;
  onToggleTheme: () => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  diagramExpanded: boolean;
  onToggleDiagramExpand: () => void;
  onOpenAiGuide: () => void;
  onSwitchToClassic: () => void;
  onSelectProtocol: (protocol: ProtocolId) => void;
  onApplyPreset: (preset: PresetId) => void;
  onOpenExplorerView: (view: 'network' | 'sequence' | 'analytics' | 'segmentation') => void;
  onPlaceLabDevice?: (deviceLabel: string) => void;
  shortcutsOpen: boolean;
  onToggleShortcuts: (open: boolean) => void;
  paletteOpen: boolean;
  onTogglePalette: (open: boolean) => void;
}

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint: string;
  keywords: string;
  run: () => void;
}

const SHORTCUTS = [
  { key: 'Space', desc: 'Play / Pause timeline' },
  { key: '← / →', desc: 'Step backward / forward' },
  { key: 'B', desc: 'Toggle left library sidebar' },
  { key: 'V', desc: 'Expand / collapse diagram view' },
  { key: 'T', desc: 'Toggle Dark / Light theme' },
  { key: 'Ctrl+K', desc: 'Open quick command search' },
  { key: '?', desc: 'Toggle keyboard shortcuts' },
  { key: 'Esc', desc: 'Close active drawer or modal' },
];

const LAB_DEVICE_SHORTCUTS = [
  'PC (Host)',
  'Web Server (:8080)',
  'DNS Server (:53)',
  'Switch 2960-24TT',
  'Router ISR-4331',
  'WAN Impairment Cloud',
];

export function NextGenHeader({
  workspace,
  onWorkspaceChange,
  protocol,
  theme,
  onToggleTheme,
  sidebarOpen,
  onToggleSidebar,
  diagramExpanded,
  onToggleDiagramExpand,
  onOpenAiGuide,
  onSwitchToClassic,
  onSelectProtocol,
  onApplyPreset,
  onOpenExplorerView,
  onPlaceLabDevice,
  shortcutsOpen,
  onToggleShortcuts,
  paletteOpen,
  onTogglePalette,
}: NextGenHeaderProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const meta = PROTOCOL_META[protocol];

  useEffect(() => {
    if (paletteOpen) {
      setQuery('');
      setActiveIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [paletteOpen]);

  const paletteItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [
      ...(Object.values(PROTOCOL_META).map((p) => ({
        id: `proto-${p.id}`,
        group: 'Protocols',
        label: `${p.shortName} — ${p.name}`,
        hint: p.group,
        keywords: `${p.id} ${p.shortName} ${p.name} ${p.summary}`,
        run: () => {
          onWorkspaceChange('explorer');
          onSelectProtocol(p.id);
        },
      })) as PaletteItem[]),
      {
        id: 'preset-normal',
        group: 'SRS Presets',
        label: 'Scenario 1: Normal Transfer',
        hint: '0% loss/corrupt',
        keywords: 'normal preset scenario 1',
        run: () => {
          onWorkspaceChange('explorer');
          onApplyPreset('NORMAL');
        },
      },
      {
        id: 'preset-unreliable',
        group: 'SRS Presets',
        label: 'Scenario 2: Unreliable Channel',
        hint: '20% loss · 15% corrupt · 10% ACK',
        keywords: 'unreliable fault loss preset scenario 2',
        run: () => {
          onWorkspaceChange('explorer');
          onApplyPreset('UNRELIABLE');
        },
      },
      {
        id: 'preset-constrained',
        group: 'SRS Presets',
        label: 'Scenario 3: Constrained Capacity',
        hint: 'rwnd=2 · slow drain',
        keywords: 'constrained rwnd buffer preset scenario 3',
        run: () => {
          onWorkspaceChange('explorer');
          onApplyPreset('CONSTRAINED');
        },
      },
      {
        id: 'view-network',
        group: 'Views',
        label: 'Network Isometric Topology',
        hint: 'Explorer',
        keywords: 'network topology isometric view',
        run: () => {
          onWorkspaceChange('explorer');
          onOpenExplorerView('network');
        },
      },
      {
        id: 'view-sequence',
        group: 'Views',
        label: 'Sequence Ladder Diagram',
        hint: 'Explorer',
        keywords: 'sequence ladder swimlane diagram',
        run: () => {
          onWorkspaceChange('explorer');
          onOpenExplorerView('sequence');
        },
      },
      {
        id: 'view-analytics',
        group: 'Views',
        label: 'Analytics & Comparison Charts',
        hint: 'Recharts + CSV/JSON',
        keywords: 'metrics charts analytics cwnd comparison export',
        run: () => {
          onWorkspaceChange('explorer');
          onOpenExplorerView('analytics');
        },
      },
      {
        id: 'view-segmentation',
        group: 'Views',
        label: 'Segmentation & RFC 1071 Checksum',
        hint: '0xFFFF proof',
        keywords: 'segmentation checksum sockets rfc 1071',
        run: () => {
          onWorkspaceChange('explorer');
          onOpenExplorerView('segmentation');
        },
      },
      {
        id: 'ws-simulator',
        group: 'Workspace',
        label: 'Open Lab Simulator Studio',
        hint: 'Packet Tracer mode',
        keywords: 'simulator topology lab router switch cli',
        run: () => onWorkspaceChange('simulator'),
      },
      ...LAB_DEVICE_SHORTCUTS.map((label) => ({
        id: `dev-${label}`,
        group: 'Lab Devices',
        label: `Place ${label}`,
        hint: 'Simulator',
        keywords: `device hardware place add ${label}`,
        run: () => {
          onWorkspaceChange('simulator');
          onPlaceLabDevice?.(label);
        },
      })),
    ];
    return items;
  }, [onApplyPreset, onOpenExplorerView, onPlaceLabDevice, onSelectProtocol, onWorkspaceChange]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return paletteItems;
    return paletteItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [paletteItems, query]);

  return (
    <>
      <header className="h-12 shrink-0 bg-[var(--np-shell)] border-b border-[var(--np-border)] px-3 flex items-center justify-between gap-2 sticky top-0 z-30">
        {/* Left: Brand + Workspace pill + Ctrl+K search */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <img
              src="/netproto-logo.png"
              alt="NetProto Lab"
              className="w-7 h-7 rounded-[6px] object-contain border border-[var(--np-border)]"
            />
            <span className="text-sm font-bold tracking-tight text-[var(--np-text)] whitespace-nowrap">
              NetProto Lab
            </span>
          </div>

          <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border border-[var(--np-border)] bg-[var(--np-elevated)] text-[var(--np-cyan)] whitespace-nowrap">
            {workspace === 'explorer' ? (
              <>
                <Activity className="w-3 h-3" />
                Protocol Explorer
              </>
            ) : (
              <>
                <Cpu className="w-3 h-3" />
                Lab Simulator
              </>
            )}
          </span>

          <button
            type="button"
            onClick={() => onTogglePalette(true)}
            className="hidden md:flex items-center gap-2 px-2.5 py-1 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] hover:border-[var(--np-border-strong)] text-xs text-[var(--np-muted)] transition-colors cursor-pointer min-w-[200px] lg:min-w-[250px]"
            title="Search protocols, steps, or devices (Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate flex-1 text-left">Find protocol, step, or device...</span>
            <kbd className="px-1.5 py-0.5 rounded bg-[var(--np-elevated)] border border-[var(--np-border)] text-[10px] font-mono text-[var(--np-muted)]">
              Ctrl K
            </kbd>
          </button>
        </div>

        {/* Right: Utility Cluster */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden sm:flex items-center gap-1 pr-1.5 border-r border-[var(--np-border)]">
            {workspace === 'explorer' && (
              <>
                <button
                  type="button"
                  onClick={onToggleSidebar}
                  className={`p-1.5 rounded-[6px] border text-xs transition-colors cursor-pointer ${
                    sidebarOpen
                      ? 'border-[var(--np-accent)]/40 bg-[var(--np-accent-soft)] text-[var(--np-accent)]'
                      : 'border-[var(--np-border)] bg-transparent text-[var(--np-muted)] hover:text-[var(--np-text)]'
                  }`}
                  title="Toggle sidebar (B)"
                  aria-label="Toggle sidebar"
                >
                  <PanelLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onToggleDiagramExpand}
                  className={`p-1.5 rounded-[6px] border text-xs transition-colors cursor-pointer ${
                    diagramExpanded
                      ? 'border-[var(--np-accent)]/40 bg-[var(--np-accent-soft)] text-[var(--np-accent)]'
                      : 'border-[var(--np-border)] bg-transparent text-[var(--np-muted)] hover:text-[var(--np-text)]'
                  }`}
                  title="Expand diagram view (V)"
                  aria-label="Expand diagram view"
                >
                  {diagramExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => onToggleShortcuts(!shortcutsOpen)}
              className="p-1.5 rounded-[6px] border border-[var(--np-border)] text-[var(--np-muted)] hover:text-[var(--np-text)] hover:bg-[var(--np-elevated)] transition-colors cursor-pointer"
              title="Keyboard shortcuts (?)"
              aria-label="Keyboard shortcuts"
            >
              <Keyboard className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              className="p-1.5 rounded-[6px] border border-[var(--np-border)] text-[var(--np-muted)] hover:text-[var(--np-text)] hover:bg-[var(--np-elevated)] transition-colors cursor-pointer"
              title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} theme (T)`}
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* Prominent Workspace Switcher */}
          <button
            type="button"
            onClick={() => onWorkspaceChange(workspace === 'explorer' ? 'simulator' : 'explorer')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-[var(--np-cyan)]/40 bg-[var(--np-cyan-soft)] hover:brightness-110 text-[var(--np-cyan)] text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
          >
            <span>{workspace === 'explorer' ? 'Simulator' : 'Protocol Explorer'}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>

          <span className="hidden xl:inline-flex items-center gap-1.5 px-2 py-1 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] text-[11px] font-mono text-[var(--np-text)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--np-emerald)]" />
            {meta.shortName}
          </span>

          <span
            className="hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] text-[11px] font-medium text-[var(--np-muted)]"
            title={isNeonConfigured ? 'Connected to Neon Postgres' : 'Using browser localStorage fallback'}
          >
            {isNeonConfigured ? (
              <>
                <Database className="w-3 h-3 text-[var(--np-emerald)]" />
                <span>Neon</span>
              </>
            ) : (
              <>
                <HardDrive className="w-3 h-3 text-[var(--np-amber)]" />
                <span>Local</span>
              </>
            )}
          </span>

          <button
            type="button"
            onClick={onOpenAiGuide}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[var(--np-accent)] hover:brightness-110 text-white text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">AI Guide</span>
          </button>

          <button
            type="button"
            onClick={onSwitchToClassic}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] hover:bg-[var(--np-elevated)] text-[var(--np-text)] text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap"
            title="Switch back to submitted Classic UI"
          >
            <span>UI: Next-Gen Lab</span>
          </button>
        </div>
      </header>

      {/* Command Palette Modal (Ctrl+K) */}
      {paletteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-black/60"
          onClick={() => onTogglePalette(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            className="w-full max-w-lg rounded-xl border border-[var(--np-border-strong)] bg-[var(--np-panel)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-[var(--np-border)]">
              <Search className="w-4 h-4 text-[var(--np-muted)] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveIdx((i) => Math.max(0, i - 1));
                  } else if (e.key === 'Enter' && filtered[activeIdx]) {
                    e.preventDefault();
                    filtered[activeIdx].run();
                    onTogglePalette(false);
                  } else if (e.key === 'Escape') {
                    onTogglePalette(false);
                  }
                }}
                placeholder="Jump to protocol, preset, chart, or lab device..."
                className="flex-1 bg-transparent text-sm text-[var(--np-text)] placeholder:text-[var(--np-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => onTogglePalette(false)}
                className="p-1 rounded text-[var(--np-muted)] hover:text-[var(--np-text)] cursor-pointer"
                aria-label="Close search"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto py-1.5">
              {filtered.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-[var(--np-muted)]">
                  No matching protocols, views, or devices.
                </div>
              ) : (
                filtered.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      item.run();
                      onTogglePalette(false);
                    }}
                    onMouseEnter={() => setActiveIdx(idx)}
                    className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left text-xs cursor-pointer transition-colors ${
                      idx === activeIdx
                        ? 'bg-[var(--np-accent-soft)] text-[var(--np-text)]'
                        : 'text-[var(--np-text)] hover:bg-[var(--np-elevated)]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {item.group === 'Views' ? (
                        <BarChart3 className="w-3.5 h-3.5 text-[var(--np-cyan)] shrink-0" />
                      ) : item.group === 'Lab Devices' ? (
                        <Layers className="w-3.5 h-3.5 text-[var(--np-violet)] shrink-0" />
                      ) : (
                        <Activity className="w-3.5 h-3.5 text-[var(--np-accent)] shrink-0" />
                      )}
                      <span className="font-medium truncate">{item.label}</span>
                    </div>
                    <span className="text-[10px] font-mono text-[var(--np-muted)] px-1.5 py-0.5 rounded bg-[var(--np-elevated)] border border-[var(--np-border)] shrink-0">
                      {item.group} · {item.hint}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Modal (?) */}
      {shortcutsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55"
          onClick={() => onToggleShortcuts(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Keyboard shortcuts"
            className="w-full max-w-sm rounded-xl border border-[var(--np-border-strong)] bg-[var(--np-panel)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[var(--np-border)] flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--np-text)]">
                <Keyboard className="w-4 h-4 text-[var(--np-accent)]" />
                Keyboard Shortcuts
              </div>
              <button
                type="button"
                onClick={() => onToggleShortcuts(false)}
                className="p-1 rounded text-[var(--np-muted)] hover:text-[var(--np-text)] cursor-pointer"
                aria-label="Close shortcuts"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 divide-y divide-[var(--np-border)]">
              {SHORTCUTS.map((s) => (
                <div key={s.key} className="py-2 flex items-center justify-between text-xs">
                  <span className="text-[var(--np-muted)]">{s.desc}</span>
                  <kbd className="px-2 py-0.5 rounded bg-[var(--np-elevated)] border border-[var(--np-border)] font-mono text-[11px] font-semibold text-[var(--np-text)]">
                    {s.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
