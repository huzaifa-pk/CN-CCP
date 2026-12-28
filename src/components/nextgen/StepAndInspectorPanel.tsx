import { useMemo } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileCode2,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import type { FlightPacket, SimulationResult, TimelineSnapshot } from '../../engine/types.ts';
import type { ProtocolPhase } from './protocolPhases.ts';

interface StepAndInspectorPanelProps {
  result: SimulationResult;
  snapshot: TimelineSnapshot | null;
  activePhase: ProtocolPhase | null;
  totalPhases: number;
  selectedFlight: FlightPacket | null;
  currentEventIndex: number;
  totalEvents: number;
  currentTimeMs: number;
  totalTimeMs: number;
  isPlaying: boolean;
  speed: number;
  saveState: 'idle' | 'saving' | 'saved';
  onTogglePlay: () => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onReset: () => void;
  onSpeedChange: (speed: number) => void;
  onScrub: (timeMs: number) => void;
  onSaveRun: () => void;
}

const SPEEDS = [0.25, 0.5, 1, 2, 4];

function buildHexDump(flight: FlightPacket): string[] {
  const h = flight.header;
  const bytes: number[] = [
    (h.srcPort >>> 8) & 0xff,
    h.srcPort & 0xff,
    (h.dstPort >>> 8) & 0xff,
    h.dstPort & 0xff,
    ((h.seqNum ?? 0) >>> 24) & 0xff,
    ((h.seqNum ?? 0) >>> 16) & 0xff,
    ((h.seqNum ?? 0) >>> 8) & 0xff,
    (h.seqNum ?? 0) & 0xff,
    ((h.ackNum ?? 0) >>> 24) & 0xff,
    ((h.ackNum ?? 0) >>> 16) & 0xff,
    ((h.ackNum ?? 0) >>> 8) & 0xff,
    (h.ackNum ?? 0) & 0xff,
    (h.lengthBytes >>> 8) & 0xff,
    h.lengthBytes & 0xff,
    (parseInt(h.checksumSentHex.replace('0x', ''), 16) >>> 8) & 0xff,
    parseInt(h.checksumSentHex.replace('0x', ''), 16) & 0xff,
  ];
  const text = h.payloadPreview || '';
  for (let i = 0; i < Math.min(32, text.length); i++) {
    bytes.push(text.charCodeAt(i) & 0xff);
  }
  const lines: string[] = [];
  for (let off = 0; off < bytes.length; off += 8) {
    const slice = bytes.slice(off, off + 8);
    const hex = slice.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ').padEnd(23, ' ');
    const ascii = slice.map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.')).join('');
    lines.push(`${off.toString(16).padStart(2, '0').toUpperCase()}  ${hex}  ${ascii}`);
  }
  return lines;
}

export function StepAndInspectorPanel({
  result,
  snapshot,
  activePhase,
  totalPhases,
  selectedFlight,
  currentEventIndex,
  totalEvents,
  currentTimeMs,
  totalTimeMs,
  isPlaying,
  speed,
  saveState,
  onTogglePlay,
  onStepBack,
  onStepForward,
  onReset,
  onSpeedChange,
  onScrub,
  onSaveRun,
}: StepAndInspectorPanelProps) {
  const m = result.metrics;
  const fallbackFlight = useMemo(() => {
    const evt = result.events[currentEventIndex];
    if (evt?.flightId) return result.flights.find((f) => f.id === evt.flightId) ?? null;
    return result.flights[0] ?? null;
  }, [currentEventIndex, result.events, result.flights]);

  const flight = selectedFlight ?? fallbackFlight;
  const hexLines = useMemo(() => (flight ? buildHexDump(flight) : []), [flight]);

  const atEnd = currentTimeMs >= totalTimeMs - 0.5 && totalTimeMs > 0;

  return (
    <aside className="h-full flex flex-col bg-[var(--np-shell)] border-l border-[var(--np-border)] overflow-hidden">
      <div className="flex-1 overflow-y-auto divide-y divide-[var(--np-border)]">
        {/* STEP DETAILS */}
        <section className="p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="px-2 py-0.5 rounded-full bg-[var(--np-violet-soft)] border border-[var(--np-violet)]/40 text-[var(--np-violet)] text-[10px] font-bold">
              4 Transport Layer
            </span>
            <div className="inline-flex items-center gap-1 text-[10px] font-mono text-[var(--np-muted)]">
              <button
                type="button"
                onClick={onStepBack}
                className="p-0.5 rounded border border-[var(--np-border)] hover:bg-[var(--np-elevated)] cursor-pointer"
                aria-label="Previous event"
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <span className="px-1 tabular-nums">
                STEP {currentEventIndex + 1}/{Math.max(1, totalEvents)}
              </span>
              <button
                type="button"
                onClick={onStepForward}
                className="p-0.5 rounded border border-[var(--np-border)] hover:bg-[var(--np-elevated)] cursor-pointer"
                aria-label="Next event"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--np-cyan)]">
              {activePhase ? `Phase ${activePhase.index}/${totalPhases}` : 'Simulation Ready'}
            </div>
            <h3 className="text-sm font-bold text-[var(--np-text)] mt-0.5">
              {activePhase?.title ?? result.config.protocol}
            </h3>
            <p className="text-xs text-[var(--np-muted)] mt-1 leading-relaxed bg-[var(--np-panel)] border border-[var(--np-border)] rounded-[7px] p-2">
              {snapshot?.narration || activePhase?.description || 'Press Play or Step Forward to inspect each packet event.'}
            </p>
          </div>

          {/* Compact Live Telemetry KPIs */}
          <div className="grid grid-cols-2 gap-1.5 font-mono">
            <MiniKpi
              label="Delivery"
              value={`${m.deliveryRatioPct}%`}
              accent={m.deliveryStatus === 'DELIVERED' ? 'emerald' : 'amber'}
            />
            <MiniKpi
              label="Retransmits"
              value={`${m.retransmissionCount} (${m.timeoutCount} TO)`}
              accent={m.retransmissionCount > 0 ? 'amber' : 'muted'}
            />
            <MiniKpi
              label={result.config.protocol === 'TCP' ? 'cwnd / ssthresh' : 'Window (W)'}
              value={
                result.config.protocol === 'TCP'
                  ? `${snapshot?.cwndMss?.toFixed(1) ?? '1.0'} / ${snapshot?.ssthreshMss ?? 8}`
                  : `${snapshot?.windowSize ?? result.config.windowSize} seg`
              }
              accent="accent"
            />
            <MiniKpi
              label={result.config.protocol === 'TCP' ? 'rwnd' : 'Throughput'}
              value={
                result.config.protocol === 'TCP'
                  ? `${snapshot?.rwndBytes ?? 0} B`
                  : `${m.throughputBps.toFixed(0)} B/s`
              }
              accent="cyan"
            />
          </div>

          {/* Sliding Window Array chips */}
          <div>
            <div className="flex items-center justify-between text-[10px] font-mono text-[var(--np-muted)] mb-1">
              <span>SLIDING WINDOW ARRAY</span>
              <span>
                [{snapshot?.sendBase ?? 0}..{snapshot?.nextSeqNum ?? 0}]
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {result.segments.map((seg) => {
                const st = snapshot?.segmentStates[seg.index] ?? 'QUEUED';
                const cls =
                  st === 'ACKED' || st === 'DELIVERED'
                    ? 'bg-[var(--np-emerald-soft)] border-[var(--np-emerald)]/50 text-[var(--np-emerald)]'
                    : st === 'IN_FLIGHT'
                    ? 'bg-[var(--np-accent-soft)] border-[var(--np-accent)]/60 text-[var(--np-accent)]'
                    : st === 'BUFFERED_OOO'
                    ? 'bg-[var(--np-violet-soft)] border-[var(--np-violet)]/60 text-[var(--np-violet)]'
                    : st === 'LOST_OR_CORRUPT'
                    ? 'bg-[var(--np-rose-soft)] border-[var(--np-rose)]/60 text-[var(--np-rose)]'
                    : 'bg-[var(--np-panel)] border-[var(--np-border)] text-[var(--np-muted)]';
                return (
                  <span
                    key={seg.index}
                    title={`Seg #${seg.index}: ${st}`}
                    className={`w-6 h-6 rounded-[5px] border flex items-center justify-center text-[10px] font-mono font-bold ${cls}`}
                  >
                    {seg.index}
                  </span>
                );
              })}
            </div>
          </div>
        </section>

        {/* PACKET INSPECTOR */}
        <section className="p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--np-muted)]">
              <FileCode2 className="w-3.5 h-3.5 text-[var(--np-accent)]" />
              Packet Inspector
            </span>
            {flight && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--np-elevated)] border border-[var(--np-border)] text-[var(--np-text)]">
                {flight.label}
              </span>
            )}
          </div>

          {flight ? (
            <>
              <div className="rounded-[8px] border border-[var(--np-border)] bg-[var(--np-panel)] overflow-hidden font-mono text-[11px]">
                <div className="grid grid-cols-2 divide-x divide-[var(--np-border)] border-b border-[var(--np-border)]">
                  <HdrCell label="Src Port" value={String(flight.header.srcPort)} />
                  <HdrCell label="Dst Port" value={`${flight.header.dstPort}`} />
                </div>
                <div className="grid grid-cols-2 divide-x divide-[var(--np-border)] border-b border-[var(--np-border)]">
                  <HdrCell label="Seq #" value={flight.header.seqNum !== null ? String(flight.header.seqNum) : '—'} />
                  <HdrCell label="Ack #" value={flight.header.ackNum !== null ? String(flight.header.ackNum) : '—'} />
                </div>
                <div className="grid grid-cols-2 divide-x divide-[var(--np-border)] border-b border-[var(--np-border)]">
                  <HdrCell label="Flags" value={flight.header.flags || flight.kind} accent />
                  <HdrCell label="Payload Len" value={`${flight.header.payloadLength} B`} />
                </div>
                {flight.header.protocol === 'TCP' && (
                  <div className="grid grid-cols-3 divide-x divide-[var(--np-border)] border-b border-[var(--np-border)]">
                    <HdrCell label="rwnd" value={flight.header.rwndBytes !== null ? `${flight.header.rwndBytes}B` : '—'} />
                    <HdrCell label="cwnd" value={flight.header.cwndMss !== null ? `${flight.header.cwndMss}` : '—'} />
                    <HdrCell label="ssthr" value={flight.header.ssthreshMss !== null ? `${flight.header.ssthreshMss}` : '—'} />
                  </div>
                )}
                <div
                  className={`px-2.5 py-2 flex items-center justify-between gap-2 ${
                    flight.header.checksumValid
                      ? 'bg-[var(--np-emerald-soft)] text-[var(--np-emerald)]'
                      : 'bg-[var(--np-rose-soft)] text-[var(--np-rose)]'
                  }`}
                >
                  <div>
                    <div className="text-[9px] uppercase opacity-80">Hex Checksum</div>
                    <div className="font-bold text-[11px]">
                      {flight.header.checksumSentHex} → {flight.header.checksumComputedHex}
                    </div>
                  </div>
                  {flight.header.checksumValid ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> VALID
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold">
                      <ShieldAlert className="w-3.5 h-3.5" /> MISMATCH
                    </span>
                  )}
                </div>
              </div>

              {/* Hex / ASCII Byte Dump */}
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--np-muted)] mb-1">
                  Hex / ASCII Byte Dump
                </div>
                <pre className="rounded-[8px] border border-[var(--np-border)] bg-[var(--np-terminal-bg)] text-[var(--np-terminal-text)] p-2.5 text-[10px] font-mono leading-relaxed overflow-x-auto">
                  {hexLines.join('\n')}
                </pre>
              </div>
            </>
          ) : (
            <div className="rounded-[8px] border border-dashed border-[var(--np-border-strong)] p-5 text-center text-xs text-[var(--np-muted)]">
              Click any packet capsule or capture row to inspect its header fields and hex byte dump.
            </div>
          )}
        </section>
      </div>

      {/* Bottom Media Playback Dock */}
      <div className="p-3 bg-[var(--np-panel)] border-t border-[var(--np-border)] space-y-2 shrink-0">
        {/* Scrubber */}
        <div className="space-y-1">
          <div className="relative flex items-center">
            <input
              type="range"
              min={0}
              max={Math.max(1, totalTimeMs)}
              step={1}
              value={Math.min(currentTimeMs, totalTimeMs)}
              onChange={(e) => onScrub(Number(e.target.value))}
              aria-label="Simulation timeline scrubber"
              className="w-full h-1.5 cursor-pointer accent-[#10B981]"
            />
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-[var(--np-muted)] tabular-nums">
            <span>{currentTimeMs.toFixed(1)} ms</span>
            <span>{totalTimeMs.toFixed(1)} ms</span>
          </div>
        </div>

        {/* Transport buttons */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onReset}
              className="p-1.5 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-elevated)] hover:border-[var(--np-border-strong)] text-[var(--np-text)] cursor-pointer"
              title="Reset timeline"
              aria-label="Reset timeline"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onStepBack}
              className="p-1.5 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-elevated)] hover:border-[var(--np-border-strong)] text-[var(--np-text)] cursor-pointer"
              title="Step Back (←)"
              aria-label="Step backward"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[var(--np-emerald)] hover:brightness-110 text-[#080D18] text-xs font-bold cursor-pointer"
              title="Play / Pause (Space)"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Pause' : atEnd ? 'Replay' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={onStepForward}
              className="p-1.5 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-elevated)] hover:border-[var(--np-border-strong)] text-[var(--np-text)] cursor-pointer"
              title="Step Forward (→)"
              aria-label="Step forward"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onSaveRun}
            disabled={saveState === 'saving'}
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-[6px] border text-[11px] font-semibold cursor-pointer ${
              saveState === 'saved'
                ? 'border-[var(--np-emerald)] bg-[var(--np-emerald-soft)] text-[var(--np-emerald)]'
                : 'border-[var(--np-border)] bg-[var(--np-elevated)] text-[var(--np-text)] hover:border-[var(--np-accent)]'
            }`}
            title="Save run to Neon / LocalStorage"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span>{saveState === 'saved' ? 'Saved' : saveState === 'saving' ? '...' : 'Save'}</span>
          </button>
        </div>

        {/* Speed Selector */}
        <div className="flex items-center justify-between gap-1 pt-0.5">
          <span className="text-[10px] font-mono text-[var(--np-muted)]">SPEED</span>
          <div className="flex items-center gap-1">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onSpeedChange(s)}
                className={`px-1.5 py-0.5 rounded-[4px] font-mono text-[10px] font-semibold border cursor-pointer ${
                  speed === s
                    ? 'bg-[var(--np-accent)] border-[var(--np-accent)] text-white'
                    : 'bg-[var(--np-panel)] border-[var(--np-border)] text-[var(--np-muted)] hover:text-[var(--np-text)]'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}

function MiniKpi({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent: 'emerald' | 'amber' | 'accent' | 'cyan' | 'muted';
}) {
  const color = {
    emerald: 'text-[var(--np-emerald)]',
    amber: 'text-[var(--np-amber)]',
    accent: 'text-[var(--np-accent)]',
    cyan: 'text-[var(--np-cyan)]',
    muted: 'text-[var(--np-text)]',
  }[accent];

  return (
    <div className="rounded-[7px] border border-[var(--np-border)] bg-[var(--np-panel)] px-2 py-1.5">
      <div className="text-[9px] uppercase text-[var(--np-muted)] font-sans font-semibold">{label}</div>
      <div className={`text-xs font-bold mt-0.5 truncate ${color}`}>{value}</div>
    </div>
  );
}

function HdrCell({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="px-2 py-1.5 min-w-0">
      <div className="text-[9px] uppercase text-[var(--np-muted)]">{label}</div>
      <div className={`font-semibold truncate ${accent ? 'text-[var(--np-cyan)]' : 'text-[var(--np-text)]'}`}>
        {value}
      </div>
    </div>
  );
}
