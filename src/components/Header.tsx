import {
  Activity,
  BarChart3,
  Database,
  HardDrive,
  Layers,
  ListFilter,
  Network,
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
}: HeaderProps) {
  const meta = PROTOCOL_META[protocol];
  const isNextGen = uiMode === 'nextgen';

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
          <div
            className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 shadow-inner transition-all duration-300 ${
              isNextGen
                ? 'bg-gradient-to-br from-sky-500 to-indigo-600 rounded-lg shadow-[0_0_16px_rgba(56,189,248,0.4)]'
                : 'bg-blue-600'
            }`}
          >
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
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-all duration-200 cursor-pointer ${
              isNextGen
                ? 'border-sky-400/40 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30 shadow-[0_0_12px_rgba(56,189,248,0.2)]'
                : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white hover:border-slate-500'
            }`}
            title={
              isNextGen
                ? 'Switch back to Classic submitted UI (Legacy Mode)'
                : 'Try Next-Gen Lab UI with Live Packet Transit & AI Tutorial Guide'
            }
          >
            <Sparkles className={`w-3 h-3 ${isNextGen ? 'text-sky-300' : 'text-slate-400'}`} />
            <span>{isNextGen ? 'UI: Next-Gen Lab' : 'UI: Classic'}</span>
          </button>

          {/* AI Tutorial Guide button (shown only in Next-Gen Mode) */}
          {isNextGen && onOpenAiGuide && (
            <button
              type="button"
              onClick={onOpenAiGuide}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-indigo-400/40 bg-indigo-500/25 text-indigo-100 hover:bg-indigo-500/35 text-[11px] font-semibold transition-all cursor-pointer"
              title="Open Gemini AI Tutorial Guide"
            >
              <Sparkles className="w-3 h-3 text-cyan-300" />
              <span>AI Guide</span>
            </button>
          )}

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
                active
                  ? 'text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? (isNextGen ? 'text-sky-400' : 'text-blue-400') : 'text-slate-500'}`} />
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
                <span
                  className={`absolute bottom-0 left-0 right-0 h-0.5 rounded-t ${
                    isNextGen ? 'bg-gradient-to-r from-sky-400 to-indigo-400' : 'bg-blue-500'
                  }`}
                />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
