import {
  Activity,
  BarChart3,
  Database,
  HardDrive,
  Layers,
  ListFilter,
  Network,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { PROTOCOL_META, type ProtocolId } from '../engine/types.ts';
import { isNeonConfigured } from '../lib/neon.ts';

export type WorkspaceTab = 'SIMULATOR' | 'EVENTS' | 'METRICS' | 'SEGMENTATION';
export type UiMode = 'legacy' | 'nextgen';

interface HeaderProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  protocol: ProtocolId;
  seed: number;
  eventCount: number;
  savedCount: number;
  deliveryStatus: string;
  uiMode: UiMode;
  onToggleUiMode: () => void;
  onOpenAiGuide?: () => void;
  onOpenMobileConfig?: () => void;
}

const TABS: { id: WorkspaceTab; label: string; icon: typeof Activity }[] = [
  { id: 'SIMULATOR', label: 'Live Simulator', icon: Activity },
  { id: 'EVENTS', label: 'Event Log', icon: ListFilter },
  { id: 'METRICS', label: 'Metrics & Comparison', icon: BarChart3 },
  { id: 'SEGMENTATION', label: 'Segmentation & Sockets', icon: Layers },
];

export function Header({
  activeTab,
  onTabChange,
  protocol,
  seed,
  eventCount,
  savedCount,
  deliveryStatus,
  uiMode,
  onToggleUiMode,
  onOpenAiGuide,
  onOpenMobileConfig,
}: HeaderProps) {
  const meta = PROTOCOL_META[protocol];

  if (uiMode === 'nextgen') {
    const ngStatusClasses =
      deliveryStatus === 'DELIVERED'
        ? 'bg-[#0F8F80]/20 text-[#9FE6DC] border-[#0F8F80]/50'
        : deliveryStatus === 'PARTIAL'
        ? 'bg-[#A86A12]/25 text-[#F6D596] border-[#A86A12]/60'
        : 'bg-[#C9364F]/25 text-[#F9BDC8] border-[#C9364F]/60';

    return (
      <header className="bg-[#0F1F3D] text-white border-b border-white/10 sticky top-0 z-30">
        <div className="px-4 lg:px-6 min-h-14 py-2 flex flex-wrap items-center justify-between gap-3">
          {/* Left: Official dark-background logo + mobile Parameters trigger */}
          <div className="flex items-center gap-3 min-w-0">
            {onOpenMobileConfig && (
              <button
                type="button"
                onClick={onOpenMobileConfig}
                className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] border border-white/20 bg-white/5 hover:bg-white/10 text-white text-xs font-medium transition-colors duration-150 cursor-pointer"
                aria-label="Open simulation parameters"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Setup</span>
              </button>
            )}
            <img
              src="/netproto-logo-dark.png"
              alt="NetProto Lab — Transport layer protocol simulator"
              className="h-8 w-auto object-contain select-none shrink-0"
            />
          </div>

          {/* Right: Compact status group + AI Guide + mode switcher */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 pr-2 border-r border-white/15">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border border-white/15 bg-white/5 text-xs font-mono text-white">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2DD4BF]" aria-hidden="true" />
                {meta.shortName}
              </span>
              <span className="inline-flex items-center px-2 py-1 rounded-[6px] border border-white/15 bg-white/5 text-xs font-mono text-[#CBD5E1]">
                seed={seed}
              </span>
              <span className={`inline-flex items-center px-2 py-1 rounded-[6px] border text-xs font-mono font-semibold ${ngStatusClasses}`}>
                {deliveryStatus}
              </span>
              <span
                className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border border-white/15 bg-white/5 text-xs font-medium text-[#CBD5E1]"
                title={
                  isNeonConfigured
                    ? 'Connected to Neon Postgres via Data API & Auth'
                    : 'Using browser localStorage fallback'
                }
              >
                {isNeonConfigured ? (
                  <>
                    <Database className="w-3.5 h-3.5 text-[#2DD4BF]" aria-hidden="true" />
                    <span>Neon</span>
                  </>
                ) : (
                  <>
                    <HardDrive className="w-3.5 h-3.5 text-[#F6D596]" aria-hidden="true" />
                    <span>Local</span>
                  </>
                )}
              </span>
            </div>

            {onOpenAiGuide && (
              <button
                type="button"
                onClick={onOpenAiGuide}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] border border-[#2F5BEA] bg-[#2F5BEA] hover:bg-[#2349CC] text-white text-xs font-semibold transition-colors duration-150 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>AI Guide</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleUiMode}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] border border-white/25 bg-white/10 hover:bg-white/15 text-white text-xs font-medium transition-colors duration-150 cursor-pointer"
              title="Switch back to Classic submitted UI (Legacy Mode)"
            >
              <span>UI: Next-Gen Lab</span>
            </button>
          </div>
        </div>

        {/* Navigation tabs */}
        <nav
          aria-label="Workspace sections"
          className="px-4 lg:px-6 bg-[#0B1730] border-t border-white/10 flex items-center gap-1 overflow-x-auto"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                  active ? 'text-white' : 'text-[#A9B7CF] hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-[#7C9BFF]' : 'text-[#8495B3]'}`} aria-hidden="true" />
                <span>{tab.label}</span>
                {tab.id === 'EVENTS' && (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded-[6px] bg-white/10 text-xs font-mono text-[#E2E8F0]">
                    {eventCount}
                  </span>
                )}
                {tab.id === 'METRICS' && savedCount > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded-[6px] bg-[#2F5BEA]/35 text-xs font-mono text-white">
                    {savedCount}
                  </span>
                )}
                {active && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#2F5BEA]" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </nav>
      </header>
    );
  }

  // Legacy / Classic Mode (100% preserved)
  const statusClasses =
    deliveryStatus === 'DELIVERED'
      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30'
      : deliveryStatus === 'PARTIAL'
      ? 'bg-amber-500/20 text-amber-200 border-amber-400/30'
      : 'bg-rose-500/20 text-rose-200 border-rose-400/30';

  return (
    <header className="bg-slate-900 text-white border-b border-slate-800 shadow-sm sticky top-0 z-30">
      <div className="px-4 lg:px-6 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-md bg-blue-600 flex items-center justify-center shrink-0 shadow-inner">
            <Network className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold tracking-tight leading-none truncate">
              NetProto Lab
              <span className="hidden sm:inline text-slate-400 font-normal ml-2">
                Transport Layer Protocol Simulator &amp; Analyzer
              </span>
            </h1>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate font-mono">
              Deterministic Discrete-Event Engine · RFC 1071 Checksum · Sliding Window &amp; TCP
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Discreet Legacy / Next-Gen UI Mode Switcher */}
          <button
            type="button"
            onClick={onToggleUiMode}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-all duration-200 cursor-pointer border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white hover:border-slate-500"
            title="Try Next-Gen Lab UI with Live Packet Transit & AI Tutorial Guide"
          >
            <Sparkles className="w-3 h-3 text-slate-400" />
            <span>UI: Classic</span>
          </button>

          <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-700 bg-slate-800/80 text-[11px] font-mono text-slate-200">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
            {meta.shortName}
          </span>
          <span className="hidden sm:inline-flex items-center px-2 py-1 rounded border border-slate-700 bg-slate-800/80 text-[11px] font-mono text-slate-300">
            seed={seed}
          </span>
          <span className={`inline-flex items-center px-2 py-1 rounded border text-[11px] font-mono font-semibold ${statusClasses}`}>
            {deliveryStatus}
          </span>
          <span
            className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-700 bg-slate-800/80 text-[11px] font-medium text-slate-300"
            title={
              isNeonConfigured
                ? 'Connected to Neon Postgres via Data API & Auth for persisting simulation runs and packet events'
                : 'Using browser localStorage fallback (set VITE_NEON_DATA_API_URL & VITE_NEON_AUTH_URL to connect Neon)'
            }
          >
            {isNeonConfigured ? (
              <>
                <Database className="w-3 h-3 text-emerald-400" />
                <span>Neon</span>
              </>
            ) : (
              <>
                <HardDrive className="w-3 h-3 text-amber-300" />
                <span>Local</span>
              </>
            )}
          </span>
        </div>
      </div>

      {/* Tab strip */}
      <nav className="px-4 lg:px-6 bg-slate-950/60 border-t border-slate-800 flex items-center gap-1 overflow-x-auto">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`relative flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-blue-400' : 'text-slate-500'}`} />
              <span>{tab.label}</span>
              {tab.id === 'EVENTS' && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-slate-800 text-[10px] font-mono text-slate-300">
                  {eventCount}
                </span>
              )}
              {tab.id === 'METRICS' && savedCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-blue-600/30 text-[10px] font-mono text-blue-200">
                  {savedCount}
                </span>
              )}
              {active && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-500 rounded-t" />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
