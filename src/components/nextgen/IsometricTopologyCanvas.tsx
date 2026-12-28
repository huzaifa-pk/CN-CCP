import { useMemo } from 'react';
import {
  AlertTriangle,
  CloudLightning,
  Monitor,
  Router,
  Server,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { PROTOCOL_META, type FlightPacket, type SimulationResult, type TimelineSnapshot } from '../../engine/types.ts';
import { PacketLadder } from '../PacketLadder.tsx';
import type { NextGenTheme } from './NextGenHeader.tsx';
import type { ProtocolPhase } from './protocolPhases.ts';

export type ExplorerDiagramView = 'network' | 'sequence';

interface IsometricTopologyCanvasProps {
  result: SimulationResult;
  currentTimeMs: number;
  totalTimeMs: number;
  snapshot: TimelineSnapshot | null;
  isPlaying: boolean;
  selectedFlightId: string | null;
  onSelectFlight: (flight: FlightPacket) => void;
  diagramView: ExplorerDiagramView;
  onDiagramViewChange: (view: ExplorerDiagramView) => void;
  activePhase: ProtocolPhase | null;
  totalPhases: number;
  theme: NextGenTheme;
}

export function IsometricTopologyCanvas({
  result,
  currentTimeMs,
  totalTimeMs,
  snapshot,
  isPlaying,
  selectedFlightId,
  onSelectFlight,
  diagramView,
  onDiagramViewChange,
  activePhase,
  totalPhases,
  theme,
}: IsometricTopologyCanvasProps) {
  const { config, segments, flights } = result;
  const meta = PROTOCOL_META[config.protocol];

  // Active in-flight capsules
  const activeFlights = useMemo(() => {
    return flights
      .filter((f) => {
        const end = f.outcome === 'LOST' && f.dropTimeMs !== null ? f.dropTimeMs : f.arriveTimeMs;
        const holdAfterDrop = f.outcome === 'LOST' ? 110 : 12;
        return f.sendTimeMs <= currentTimeMs && currentTimeMs <= end + holdAfterDrop;
      })
      .map((f) => {
        const duration = Math.max(1, f.arriveTimeMs - f.sendTimeMs);
        const end = f.outcome === 'LOST' && f.dropTimeMs !== null ? f.dropTimeMs : f.arriveTimeMs;
        const clampedTime = Math.min(currentTimeMs, end);
        const rawProgress = Math.max(0, Math.min(1, (clampedTime - f.sendTimeMs) / duration));
        const xPct = f.direction === 'DATA' ? rawProgress * 100 : (1 - rawProgress) * 100;
        const isLostAtDrop = f.outcome === 'LOST' && f.dropTimeMs !== null && currentTimeMs >= f.dropTimeMs;
        const isCorruptPastMid = f.isCorrupted && rawProgress >= 0.48;
        return { f, rawProgress, xPct, isLostAtDrop, isCorruptPastMid };
      });
  }, [flights, currentTimeMs]);

  const anyCorruptSpark = activeFlights.some((a) => a.f.isCorrupted && a.rawProgress >= 0.42 && a.rawProgress <= 0.62);
  const anyDropPulse = activeFlights.some((a) => a.isLostAtDrop);

  // Reconstructed receiver payload text based on delivered segments so far
  const deliveredSet = useMemo(() => {
    const set = new Set<number>();
    const states = snapshot?.segmentStates ?? [];
    for (let i = 0; i < states.length; i++) {
      if (states[i] === 'DELIVERED' || states[i] === 'ACKED') set.add(i);
    }
    return set;
  }, [snapshot]);

  const reconstructedSnippet = useMemo(() => {
    let out = '';
    for (const seg of segments) {
      if (deliveredSet.has(seg.index)) out += seg.payloadText;
      else out += '·'.repeat(Math.min(6, Math.max(2, seg.payloadLength)));
    }
    return out;
  }, [deliveredSet, segments]);

  const timerBySeg = useMemo(() => {
    const map = new Map<number, number>();
    for (const t of snapshot?.activeTimers ?? []) {
      if (t.segmentIndex !== null) {
        const span = Math.max(1, t.expiresAtMs - t.startedAtMs);
        const remainFrac = Math.max(0, Math.min(1, (t.expiresAtMs - currentTimeMs) / span));
        map.set(t.segmentIndex, remainFrac);
      }
    }
    return map;
  }, [currentTimeMs, snapshot]);

  return (
    <div className="flex flex-col h-full min-h-[300px] bg-[var(--np-panel)] border border-[var(--np-border)] rounded-[10px] overflow-hidden">
      {/* Header bar */}
      <div className="px-3 py-2 bg-[var(--np-shell)] border-b border-[var(--np-border)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2 py-0.5 rounded-[5px] bg-[var(--np-accent-soft)] border border-[var(--np-accent)]/40 text-[var(--np-accent)] text-[11px] font-mono font-bold shrink-0">
            {meta.shortName}
          </span>
          <span className="text-xs font-medium text-[var(--np-text)] truncate">
            {activePhase
              ? `Step ${activePhase.index} of ${totalPhases} · ${activePhase.title}`
              : `${meta.name}`}
          </span>
        </div>

        {/* Network | Sequence segmented control */}
        <div className="inline-flex items-center p-0.5 rounded-[6px] bg-[var(--np-panel)] border border-[var(--np-border)]">
          <button
            type="button"
            onClick={() => onDiagramViewChange('network')}
            className={`px-2.5 py-1 rounded-[4px] text-[11px] font-semibold transition-colors cursor-pointer ${
              diagramView === 'network'
                ? 'bg-[var(--np-accent)] text-white'
                : 'text-[var(--np-muted)] hover:text-[var(--np-text)]'
            }`}
          >
            Network
          </button>
          <button
            type="button"
            onClick={() => onDiagramViewChange('sequence')}
            className={`px-2.5 py-1 rounded-[4px] text-[11px] font-semibold transition-colors cursor-pointer ${
              diagramView === 'sequence'
                ? 'bg-[var(--np-accent)] text-white'
                : 'text-[var(--np-muted)] hover:text-[var(--np-text)]'
            }`}
          >
            Sequence
          </button>
        </div>
      </div>

      {diagramView === 'sequence' ? (
        <div className="flex-1 min-h-0 overflow-auto p-2 bg-[var(--np-bg)]">
          <PacketLadder
            flights={flights}
            events={result.events}
            currentTimeMs={currentTimeMs}
            totalTimeMs={totalTimeMs}
            selectedFlightId={selectedFlightId}
            onSelectFlight={onSelectFlight}
            uiMode="nextgen"
            theme={theme}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 np-blueprint-grid relative overflow-auto p-3.5 flex flex-col justify-between gap-3">
          {/* Top Isometric Topology Row */}
          <div className="grid grid-cols-1 xl:grid-cols-[200px_1fr_210px] gap-3 items-stretch min-h-[205px]">
            {/* CLIENT HOST */}
            <div className="rounded-[10px] border border-[var(--np-accent)]/40 bg-[var(--np-panel)]/95 p-2.5 flex flex-col justify-between shadow-lg">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-8 h-8 rounded-[8px] bg-[var(--np-accent-soft)] border border-[var(--np-accent)]/40 flex items-center justify-center shrink-0">
                    <Monitor className="w-4 h-4 text-[var(--np-accent)]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--np-text)] truncate">Client Host</div>
                    <div className="text-[10px] font-mono text-[var(--np-muted)] truncate">
                      192.168.1.10:{config.sourcePort}
                    </div>
                  </div>
                </div>

                {/* Single Message Source */}
                <div className="rounded-[6px] border border-[var(--np-border)] bg-[var(--np-elevated)] px-2 py-1 mb-2">
                  <div className="flex items-center justify-between text-[9px] font-mono text-[var(--np-muted)]">
                    <span>APP MESSAGE</span>
                    <span>{result.originalPayloadBytes} B</span>
                  </div>
                  <div className="text-[10px] font-mono text-[var(--np-text)] truncate mt-0.5">
                    {result.originalPayloadText}
                  </div>
                </div>

                {/* Sender Window / Segment Queue */}
                <div className="text-[9px] font-mono uppercase tracking-wider text-[var(--np-muted)] mb-1">
                  Segment Queue ({segments.length})
                </div>
                <div className="flex flex-wrap gap-1 max-h-[82px] overflow-y-auto">
                  {segments.map((seg) => {
                    const st = snapshot?.segmentStates[seg.index] ?? 'QUEUED';
                    const timerRemain = timerBySeg.get(seg.index);
                    const style =
                      st === 'ACKED' || st === 'DELIVERED'
                        ? 'border-[var(--np-emerald)]/60 bg-[var(--np-emerald-soft)] text-[var(--np-emerald)]'
                        : st === 'IN_FLIGHT'
                        ? 'border-[var(--np-accent)]/70 bg-[var(--np-accent-soft)] text-[var(--np-accent)]'
                        : st === 'LOST_OR_CORRUPT'
                        ? 'border-[var(--np-rose)]/70 bg-[var(--np-rose-soft)] text-[var(--np-rose)]'
                        : 'border-[var(--np-border)] bg-[var(--np-elevated)] text-[var(--np-muted)]';

                    return (
                      <div
                        key={seg.index}
                        title={`SEG #${seg.index} · :${seg.dstPort} · CRC ${seg.checksumHex} (${st})`}
                        className={`relative w-7 h-7 rounded-[6px] border flex items-center justify-center text-[10px] font-mono font-bold ${style}`}
                      >
                        {seg.index}
                        {timerRemain !== undefined && (
                          <svg viewBox="0 0 28 28" className="absolute -inset-0.5 w-[calc(100%+4px)] h-[calc(100%+4px)] pointer-events-none">
                            <circle
                              cx="14"
                              cy="14"
                              r="12"
                              fill="none"
                              stroke="var(--np-amber)"
                              strokeWidth="2"
                              strokeDasharray={`${timerRemain * 75.4} 75.4`}
                              transform="rotate(-90 14 14)"
                            />
                          </svg>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-2 pt-1.5 border-t border-[var(--np-border)] flex items-center justify-between text-[9px] font-mono text-[var(--np-muted)]">
                <span>MSS {config.segmentSizeBytes}B</span>
                <span className="text-[var(--np-cyan)]">
                  base={snapshot?.sendBase ?? 0} · next={snapshot?.nextSeqNum ?? 0}
                </span>
              </div>
            </div>

            {/* MIDDLE LINK: Gateway Router + WAN Impairment Node + Animated Lanes */}
            <div className="relative flex flex-col justify-between gap-2 min-w-[260px] py-1">
              {/* Top Infrastructure Badges */}
              <div className="flex items-center justify-between gap-2 px-2">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] border border-[var(--np-border-strong)] bg-[var(--np-panel)]/95 text-[10px]">
                  <Router className="w-3.5 h-3.5 text-[var(--np-cyan)]" />
                  <div>
                    <div className="font-bold text-[var(--np-text)] leading-none">Gateway Router</div>
                    <div className="font-mono text-[9px] text-[var(--np-muted)]">192.168.1.1</div>
                  </div>
                </div>

                <div
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] border text-[10px] transition-colors ${
                    anyDropPulse
                      ? 'border-[var(--np-rose)] bg-[var(--np-rose-soft)] text-[var(--np-rose)]'
                      : anyCorruptSpark
                      ? 'border-[var(--np-amber)] bg-[var(--np-amber-soft)] text-[var(--np-amber)]'
                      : 'border-[var(--np-border-strong)] bg-[var(--np-panel)]/95 text-[var(--np-text)]'
                  }`}
                >
                  <CloudLightning className="w-3.5 h-3.5 shrink-0" />
                  <div className="font-mono leading-tight">
                    <div className="font-bold text-[9px] uppercase">Channel Impairments</div>
                    <div className="text-[9px] opacity-85">
                      L:{config.packetLossRate}% · C:{config.corruptionRate}% · A:{config.ackLossRate}% · {config.propagationDelayMs}ms
                    </div>
                  </div>
                </div>
              </div>

              {/* Dual Isometric Transit Lanes */}
              <div className="relative flex-1 min-h-[118px] rounded-[10px] border border-[var(--np-border)] bg-[var(--np-shell)]/75 px-3 py-3 flex flex-col justify-center gap-4 overflow-hidden">
                {/* Midpoint dashed marker */}
                <div className="absolute inset-y-2 left-1/2 -translate-x-1/2 border-l border-dashed border-[var(--np-border-strong)] pointer-events-none" />

                {/* Corruption spark overlay */}
                {anyCorruptSpark && (
                  <div className="ng-spark-flash absolute left-1/2 top-1/2 z-20 px-2 py-0.5 rounded-full bg-[var(--np-amber)] text-[#080D18] text-[10px] font-mono font-bold inline-flex items-center gap-1 shadow-md pointer-events-none">
                    <AlertTriangle className="w-3 h-3" /> BIT FLIP
                  </div>
                )}

                {/* Forward DATA Lane */}
                <div className="relative h-10 flex items-center">
                  <div className={`w-full h-1.5 rounded-full border border-[var(--np-accent)]/30 bg-[var(--np-accent-soft)] ng-lane-fwd ${isPlaying ? 'is-playing' : ''}`} />
                  <span className="absolute left-0 -top-3 text-[9px] font-mono font-semibold text-[var(--np-accent)]">
                    DATA / SYN / FIN →
                  </span>

                  {activeFlights
                    .filter((a) => a.f.direction === 'DATA')
                    .map(({ f, xPct, isLostAtDrop, isCorruptPastMid }) => {
                      const isSel = f.id === selectedFlightId;
                      const isCtrl = f.kind === 'SYN' || f.kind === 'FIN';
                      const capsuleStyle = isLostAtDrop
                        ? 'bg-[var(--np-rose)] border-[var(--np-rose)] text-white opacity-80'
                        : isCorruptPastMid
                        ? 'bg-[var(--np-amber)] border-[var(--np-rose)] text-[#080D18]'
                        : isCtrl
                        ? 'bg-[var(--np-violet)] border-[var(--np-violet)] text-[#080D18]'
                        : f.isRetransmit
                        ? 'bg-[var(--np-cyan)] border-[var(--np-cyan)] text-[#080D18]'
                        : 'bg-[var(--np-accent)] border-blue-400 text-white';

                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => onSelectFlight(f)}
                          style={{ left: `${xPct}%` }}
                          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 px-2 py-0.5 rounded-[5px] border font-mono text-[10px] font-bold whitespace-nowrap shadow-md cursor-pointer transition-transform hover:scale-105 ${capsuleStyle} ${
                            isSel ? 'ring-2 ring-white' : ''
                          }`}
                          title={`${f.label} · CRC ${f.header.checksumSentHex}`}
                        >
                          {isLostAtDrop && (
                            <span className="ng-drop-ring absolute left-1/2 top-1/2 w-8 h-8 rounded-full border-2 border-[var(--np-rose)] pointer-events-none" />
                          )}
                          {isLostAtDrop ? (
                            <span className="inline-flex items-center gap-0.5">
                              <XCircle className="w-3 h-3" /> LOST
                            </span>
                          ) : isCorruptPastMid ? (
                            <span className="inline-flex items-center gap-0.5">
                              <ShieldAlert className="w-3 h-3" /> BAD CRC
                            </span>
                          ) : (
                            <span>{f.label}</span>
                          )}
                        </button>
                      );
                    })}
                </div>

                {/* Return ACK / NAK Lane */}
                <div className="relative h-10 flex items-center">
                  <div className={`w-full h-1.5 rounded-full border border-[var(--np-emerald)]/30 bg-[var(--np-emerald-soft)] ng-lane-rev ${isPlaying ? 'is-playing' : ''}`} />
                  <span className="absolute right-0 -top-3 text-[9px] font-mono font-semibold text-[var(--np-emerald)]">
                    ← ACK / NAK / SYN-ACK
                  </span>

                  {activeFlights
                    .filter((a) => a.f.direction === 'CONTROL')
                    .map(({ f, xPct, isLostAtDrop, isCorruptPastMid }) => {
                      const isSel = f.id === selectedFlightId;
                      const capsuleStyle = isLostAtDrop
                        ? 'bg-[var(--np-rose)] border-[var(--np-rose)] text-white opacity-80'
                        : isCorruptPastMid || f.kind === 'NAK'
                        ? 'bg-[var(--np-amber)] border-[var(--np-amber)] text-[#080D18]'
                        : f.kind === 'SYN-ACK' || f.kind === 'FIN-ACK'
                        ? 'bg-[var(--np-violet)] border-[var(--np-violet)] text-[#080D18]'
                        : 'bg-[var(--np-emerald)] border-emerald-300 text-[#080D18]';

                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => onSelectFlight(f)}
                          style={{ left: `${xPct}%` }}
                          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 px-2 py-0.5 rounded-[5px] border font-mono text-[10px] font-bold whitespace-nowrap shadow-md cursor-pointer transition-transform hover:scale-105 ${capsuleStyle} ${
                            isSel ? 'ring-2 ring-white' : ''
                          }`}
                        >
                          {isLostAtDrop ? (
                            <span className="inline-flex items-center gap-0.5">
                              <XCircle className="w-3 h-3" /> LOST
                            </span>
                          ) : (
                            <span>{f.label}{isCorruptPastMid ? '!' : ''}</span>
                          )}
                        </button>
                      );
                    })}
                </div>
              </div>

              {/* Quick legend */}
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] font-mono text-[var(--np-muted)]">
                <LegendDot color="bg-[var(--np-accent)]" label="DATA" />
                <LegendDot color="bg-[var(--np-emerald)]" label="ACK" />
                <LegendDot color="bg-[var(--np-amber)]" label="NAK / Corrupt" />
                <LegendDot color="bg-[var(--np-violet)]" label="SYN / FIN / OOO" />
                <LegendDot color="bg-[var(--np-cyan)]" label="Retransmit" />
                <LegendDot color="bg-[var(--np-rose)]" label="Lost" />
              </div>
            </div>

            {/* RECEIVER HOST */}
            <div className="rounded-[10px] border border-[var(--np-emerald)]/40 bg-[var(--np-panel)]/95 p-2.5 flex flex-col justify-between shadow-lg">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-8 h-8 rounded-[8px] bg-[var(--np-emerald-soft)] border border-[var(--np-emerald)]/40 flex items-center justify-center shrink-0">
                    <Server className="w-4 h-4 text-[var(--np-emerald)]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--np-text)] truncate">Receiver Host</div>
                    <div className="text-[10px] font-mono text-[var(--np-muted)] truncate">
                      192.168.1.20:{config.destinationPort}
                    </div>
                  </div>
                </div>

                {/* Multi-socket expansion when enabled */}
                {config.multiSocketDemo && (
                  <div className="flex flex-wrap gap-1 mb-2">
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono border border-[var(--np-border)] bg-[var(--np-elevated)] text-[var(--np-cyan)]">
                      :8080 Web
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono border border-[var(--np-border)] bg-[var(--np-elevated)] text-[var(--np-violet)]">
                      :9090 File
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono border border-[var(--np-border)] bg-[var(--np-elevated)] text-[var(--np-emerald)]">
                      :53 DNS
                    </span>
                  </div>
                )}

                {/* Reassembled Buffer slots */}
                <div className="text-[9px] font-mono uppercase tracking-wider text-[var(--np-muted)] mb-1">
                  Reassembled Buffer ({deliveredSet.size}/{segments.length})
                </div>
                <div className="flex flex-wrap gap-1 max-h-[60px] overflow-y-auto mb-2">
                  {segments.map((seg) => {
                    const st = snapshot?.segmentStates[seg.index] ?? 'QUEUED';
                    const isOoo = st === 'BUFFERED_OOO';
                    const isDone = deliveredSet.has(seg.index);
                    return (
                      <div
                        key={seg.index}
                        title={isOoo ? `SEG #${seg.index} buffered out of order` : `SEG #${seg.index}`}
                        className={`w-7 h-7 rounded-[6px] border flex items-center justify-center text-[10px] font-mono font-bold ${
                          isDone
                            ? 'border-[var(--np-emerald)]/70 bg-[var(--np-emerald-soft)] text-[var(--np-emerald)]'
                            : isOoo
                            ? 'border-[var(--np-violet)]/80 bg-[var(--np-violet-soft)] text-[var(--np-violet)]'
                            : 'border-dashed border-[var(--np-border-strong)] bg-transparent text-[var(--np-muted)]/60'
                        }`}
                      >
                        {isOoo ? 'B' : seg.index}
                      </div>
                    );
                  })}
                </div>

                {/* Reconstructed Single Message */}
                <div className="rounded-[6px] border border-[var(--np-border)] bg-[var(--np-elevated)] px-2 py-1">
                  <div className="flex items-center justify-between text-[9px] font-mono text-[var(--np-muted)]">
                    <span>REASSEMBLED</span>
                    <span className={deliveredSet.size === segments.length ? 'text-[var(--np-emerald)] font-bold' : ''}>
                      {Math.round((deliveredSet.size / Math.max(1, segments.length)) * 100)}%
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-[var(--np-text)] truncate mt-0.5">
                    {reconstructedSnippet}
                  </div>
                </div>
              </div>

              <div className="mt-2 pt-1.5 border-t border-[var(--np-border)] flex items-center justify-between text-[9px] font-mono text-[var(--np-muted)]">
                <span>rcv_base={snapshot?.rcvBase ?? 0}</span>
                <span>buf {snapshot?.rcvBufferUsedSegments ?? 0}/{snapshot?.rcvBufferCapacity ?? config.receiverBufferCapacity}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`w-2 h-2 rounded-full ${color}`} />
      <span>{label}</span>
    </span>
  );
}
