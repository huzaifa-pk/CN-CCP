import { useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Monitor,
  Play,
  Radio,
  Server,
  ShieldAlert,
  Wifi,
  Zap,
} from 'lucide-react';
import { resolveSocketName } from '../engine/segmentation.ts';
import type {
  ActiveTimer,
  FlightPacket,
  SegmentState,
  SimulationResult,
  TimelineSnapshot,
} from '../engine/types.ts';

interface LivePacketTransitProps {
  result: SimulationResult;
  currentTimeMs: number;
  totalTimeMs: number;
  snapshot: TimelineSnapshot | null;
  isPlaying: boolean;
  selectedFlightId: string | null;
  onSelectFlight: (flight: FlightPacket) => void;
  onPlayFromStart: () => void;
}

const SEG_CHIP_CLASS: Record<SegmentState, string> = {
  QUEUED: 'bg-slate-200/70 text-slate-600 border-slate-300/70',
  IN_FLIGHT: 'bg-sky-100 text-sky-900 border-sky-400 shadow-xs',
  ACKED: 'bg-emerald-100 text-emerald-900 border-emerald-400',
  DELIVERED: 'bg-emerald-100 text-emerald-900 border-emerald-400',
  BUFFERED_OOO: 'bg-violet-100 text-violet-900 border-violet-400',
  LOST_OR_CORRUPT: 'bg-rose-100 text-rose-900 border-rose-400',
};

interface ActiveTransitItem {
  flight: FlightPacket;
  xPct: number;
  progress: number;
  opacity: number;
  isDroppedNow: boolean;
  showGlitchNow: boolean;
  showBadCrc: boolean;
  isFracturing: boolean;
  rowOffset: number;
}

export function LivePacketTransit({
  result,
  currentTimeMs,
  totalTimeMs,
  snapshot,
  isPlaying,
  selectedFlightId,
  onSelectFlight,
  onPlayFromStart,
}: LivePacketTransitProps) {
  const { config, segments, flights, events } = result;
  const segStates = snapshot?.segmentStates ?? segments.map(() => 'QUEUED' as SegmentState);
  const sendBase = snapshot?.sendBase ?? 0;
  const winSize = snapshot?.windowSize ?? 1;
  const winEnd = Math.min(segments.length - 1, sendBase + winSize - 1);

  const timersBySegment = useMemo(() => {
    const map = new Map<number, ActiveTimer>();
    if (!snapshot) return map;
    for (const tmr of snapshot.activeTimers) {
      if (tmr.segmentIndex !== null) {
        map.set(tmr.segmentIndex, tmr);
      }
    }
    return map;
  }, [snapshot]);

  // Compute live moving capsules on the upper (forward) and lower (reverse) lanes
  const { forwardItems, reverseItems, channelAlert, activeTxPulse, activeRxPulse } = useMemo(() => {
    const fwd: ActiveTransitItem[] = [];
    const rev: ActiveTransitItem[] = [];
    let alert: 'none' | 'corrupt' | 'loss' = 'none';
    let txPulse = false;
    let rxPulse = false;

    const fadeWindowMs = Math.max(42, config.propagationDelayMs * 0.9);

    for (const flight of flights) {
      const dur = Math.max(8, flight.arriveTimeMs - flight.sendTimeMs);
      const isLost = flight.outcome === 'LOST' && flight.dropTimeMs !== null;
      const effectiveEnd = isLost ? flight.dropTimeMs! : flight.arriveTimeMs;

      if (currentTimeMs < flight.sendTimeMs - 1) continue;
      if (isLost && currentTimeMs > effectiveEnd + fadeWindowMs) continue;
      if (!isLost && currentTimeMs > effectiveEnd + 14) continue;

      if (currentTimeMs - flight.sendTimeMs < 24 && flight.direction === 'DATA') txPulse = true;
      if (currentTimeMs - flight.sendTimeMs < 24 && flight.direction === 'CONTROL') rxPulse = true;

      const rawProgress = (currentTimeMs - flight.sendTimeMs) / dur;
      const clampedProgress = Math.max(0, Math.min(isLost ? (effectiveEnd - flight.sendTimeMs) / dur : 1, rawProgress));
      const isDroppedNow = isLost && currentTimeMs >= effectiveEnd;
      const isFracturing = isDroppedNow;
      const opacity = isDroppedNow
        ? Math.max(0, 1 - (currentTimeMs - effectiveEnd) / fadeWindowMs)
        : currentTimeMs > effectiveEnd
        ? Math.max(0.25, 1 - (currentTimeMs - effectiveEnd) / 14)
        : 1;

      const showGlitchNow = flight.isCorrupted && clampedProgress >= 0.4 && clampedProgress <= 0.64;
      const showBadCrc = flight.isCorrupted && clampedProgress >= 0.5;

      if (showGlitchNow && alert === 'none') alert = 'corrupt';
      if (isDroppedNow) alert = 'loss';

      const xPct =
        flight.direction === 'DATA'
          ? 6 + clampedProgress * 88
          : 94 - clampedProgress * 88;

      const item: ActiveTransitItem = {
        flight,
        xPct,
        progress: clampedProgress,
        opacity,
        isDroppedNow,
        showGlitchNow,
        showBadCrc,
        isFracturing,
        rowOffset: 0,
      };

      if (flight.direction === 'DATA') {
        fwd.push(item);
      } else {
        rev.push(item);
      }
    }

    // Stagger overlapping capsules vertically so simultaneous pipelined frames remain readable
    fwd.forEach((it, idx) => {
      it.rowOffset = idx % 2 === 0 ? -12 : 12;
    });
    rev.forEach((it, idx) => {
      it.rowOffset = idx % 2 === 0 ? -10 : 10;
    });

    return {
      forwardItems: fwd.slice(-6),
      reverseItems: rev.slice(-5),
      channelAlert: alert,
      activeTxPulse: txPulse,
      activeRxPulse: rxPulse,
    };
  }, [flights, currentTimeMs, config.propagationDelayMs]);

  // Latest checksum validation status at Receiver NIC
  const latestReceiverCheck = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      if (e.simTimeMs > currentTimeMs) continue;
      if (e.eventType === 'DROP_CORRUPT') {
        return { valid: false, hex: e.checksumHex, label: 'BAD CRC → DROP' };
      }
      if (e.eventType === 'RECEIVE') {
        return {
          valid: e.checksumValid,
          hex: e.checksumHex,
          label: e.checksumValid ? `VALID ${e.checksumHex}` : 'UNCHECKED CORRUPT',
        };
      }
    }
    return { valid: true, hex: '—', label: 'Awaiting frames…' };
  }, [events, currentTimeMs]);

  // Reconstruct destination message dynamically as valid RECEIVE events complete up to currentTimeMs
  const reassemblyState = useMemo(() => {
    const receivedMap = new Map<number, string>();
    const orderedSegments: number[] = [];

    for (const evt of events) {
      if (evt.simTimeMs > currentTimeMs) break;
      if (evt.eventType === 'RECEIVE' && evt.segmentIndex !== null) {
        const seg = segments[evt.segmentIndex];
        if (!seg) continue;
        if (!receivedMap.has(seg.index) && (evt.checksumValid || config.protocol === 'RDT_1_0')) {
          receivedMap.set(seg.index, seg.payloadText);
          orderedSegments.push(seg.index);
        }
      }
    }

    // Build contiguous text preview ordered by segment index
    let text = '';
    for (let i = 0; i < segments.length; i++) {
      const chunk = receivedMap.get(i);
      if (chunk !== undefined) {
        text += chunk;
      } else if (receivedMap.size > 0 && orderedSegments.some((idx) => idx > i)) {
        text += '░'.repeat(Math.min(8, Math.max(2, Math.floor(segments[i].payloadLength / 4))));
      }
    }

    const deliveredBytes = Array.from(receivedMap.keys()).reduce(
      (sum, idx) => sum + (segments[idx]?.payloadLength ?? 0),
      0
    );

    const oooIndices = segStates
      .map((s, idx) => (s === 'BUFFERED_OOO' ? idx : -1))
      .filter((idx) => idx >= 0);

    return {
      text,
      deliveredCount: receivedMap.size,
      deliveredBytes,
      pct: result.originalPayloadBytes > 0 ? Math.min(100, Math.round((deliveredBytes / result.originalPayloadBytes) * 100)) : 0,
      oooIndices,
    };
  }, [events, currentTimeMs, segments, config.protocol, result.originalPayloadBytes, segStates]);

  const txBytesPct = useMemo(() => {
    const sent = snapshot?.lastByteSent ?? 0;
    return result.originalPayloadBytes > 0
      ? Math.min(100, Math.round((sent / result.originalPayloadBytes) * 100))
      : 0;
  }, [snapshot, result.originalPayloadBytes]);

  const atBoundary = currentTimeMs <= 0.5 || currentTimeMs >= totalTimeMs - 0.5;
  const activeSocketName = config.multiSocketDemo
    ? 'Multi-Socket Mux'
    : resolveSocketName(config.destinationPort);

  const visibleSegments = segments.slice(0, 14);
  const hiddenSegCount = Math.max(0, segments.length - visibleSegments.length);

  return (
    <section className="ng-glass-panel rounded-2xl overflow-hidden">
      {/* Compact Transit Header */}
      <div className="px-4 py-2.5 border-b border-slate-900/5 bg-white/40 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center shadow-sm">
            <Activity className="w-3.5 h-3.5 text-white" />
          </div>
          <div>
            <h2 className="text-xs font-bold text-slate-900 tracking-tight flex items-center gap-2">
              Live End-to-End Packet Transit Canvas
              <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-full bg-sky-100/80 text-sky-800 border border-sky-200/80">
                {config.protocol}
              </span>
            </h2>
            <p className="text-[10px] text-slate-500">
              Synchronized host-to-host pipeline · Upper lane: Data/Control TX · Lower lane: ACK/NAK RX
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isPlaying && atBoundary && (
            <button
              type="button"
              onClick={onPlayFromStart}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white text-[11px] font-semibold shadow-sm cursor-pointer transition-all"
            >
              <Play className="w-3 h-3" />
              <span>Play Live Transit</span>
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900/5 text-[10px] font-mono text-slate-700">
            <span className={`w-1.5 h-1.5 rounded-full ${isPlaying ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
            {isPlaying ? 'TRANSITTING' : `${currentTimeMs.toFixed(1)} ms`}
          </span>
        </div>
      </div>

      {/* 3-Node Host-to-Host Pipeline */}
      <div className="p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        {/* ================= SENDER HOST ================= */}
        <div className="lg:col-span-3 ng-glass-sub rounded-xl p-3 flex flex-col justify-between gap-2.5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Monitor className="w-4 h-4 text-sky-600 shrink-0" />
                <span className="text-[11px] font-bold text-slate-900 truncate">Sender Host</span>
              </div>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200/80 shrink-0">
                :{config.multiSocketDemo ? 'MUX' : config.sourcePort}
              </span>
            </div>

            {/* Application Process Bar */}
            <div className="rounded-lg bg-white/70 border border-slate-200/70 p-2">
              <div className="flex items-center justify-between text-[9.5px] font-mono text-slate-500">
                <span>APP PROCESS</span>
                <span className="font-semibold text-slate-800">{txBytesPct}% sent</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-200/80 overflow-hidden mt-1">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 transition-all duration-150"
                  style={{ width: `${txBytesPct}%` }}
                />
              </div>
            </div>

            {/* Segmentation & Sliding Window Buffer with radial Timeout Rings */}
            <div className="rounded-lg bg-white/70 border border-slate-200/70 p-2 space-y-1.5">
              <div className="flex items-center justify-between text-[9.5px] font-mono text-slate-500">
                <span>TX WINDOW [{sendBase}..{Math.max(sendBase, winEnd)}]</span>
                <span>{segments.length} segs</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {visibleSegments.map((seg) => {
                  const st = segStates[seg.index] ?? 'QUEUED';
                  const tmr = timersBySegment.get(seg.index);
                  const remainingFrac = tmr
                    ? Math.max(0, Math.min(1, (tmr.expiresAtMs - currentTimeMs) / Math.max(1, tmr.expiresAtMs - tmr.startedAtMs)))
                    : 0;
                  const ringRadius = 14;
                  const circumference = 2 * Math.PI * ringRadius;
                  const dashOffset = circumference * (1 - remainingFrac);
                  const inWin = seg.index >= sendBase && seg.index <= winEnd && sendBase < segments.length;

                  return (
                    <div
                      key={seg.index}
                      className="relative flex items-center justify-center"
                      title={
                        tmr
                          ? `Seg #${seg.index}: ${st} · Timer expires at ${tmr.expiresAtMs.toFixed(0)}ms`
                          : `Seg #${seg.index}: ${st}`
                      }
                    >
                      {tmr && (
                        <svg
                          className="absolute -inset-1 w-9 h-9 -rotate-90 pointer-events-none"
                          viewBox="0 0 34 34"
                        >
                          <circle cx="17" cy="17" r={ringRadius} fill="none" stroke="rgba(245,158,11,0.22)" strokeWidth="2.5" />
                          <circle
                            cx="17"
                            cy="17"
                            r={ringRadius}
                            fill="none"
                            stroke={remainingFrac < 0.28 ? '#e11d48' : '#d97706'}
                            strokeWidth="2.5"
                            strokeDasharray={circumference}
                            strokeDashoffset={dashOffset}
                            strokeLinecap="round"
                          />
                        </svg>
                      )}
                      <div
                        className={`w-7 h-7 rounded-md border flex items-center justify-center text-[9.5px] font-mono font-bold transition-all ${SEG_CHIP_CLASS[st]} ${
                          inWin ? 'ring-1 ring-sky-500/50' : ''
                        }`}
                      >
                        {seg.index}
                      </div>
                    </div>
                  );
                })}
                {hiddenSegCount > 0 && (
                  <div className="h-7 px-1.5 rounded-md border border-dashed border-slate-300 text-[9px] font-mono text-slate-500 flex items-center">
                    +{hiddenSegCount}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Sender NIC Footer */}
          <div className="flex items-center justify-between pt-1.5 border-t border-slate-200/70 text-[10px] font-mono text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Radio className="w-3 h-3 text-slate-500" />
              SENDER NIC
            </span>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <span className={`w-2 h-2 rounded-full ${activeTxPulse ? 'bg-sky-500 shadow-[0_0_8px_#0ea5e9]' : 'bg-sky-300/60'}`} />
                TX
              </span>
              <span className="inline-flex items-center gap-1">
                <span className={`w-2 h-2 rounded-full ${activeRxPulse ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-emerald-300/60'}`} />
                RX
              </span>
            </div>
          </div>
        </div>

        {/* ================= SIMULATED NETWORK CHANNEL ================= */}
        <div className="lg:col-span-6 relative rounded-xl bg-gradient-to-b from-slate-900/[0.04] via-white/45 to-slate-900/[0.04] border border-slate-900/8 p-3 flex flex-col justify-between overflow-hidden min-h-[210px]">
          {/* Channel Top Label & Impairment Node */}
          <div className="flex flex-wrap items-center justify-between gap-2 z-10">
            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-sky-800">
              <ArrowRight className="w-3 h-3" />
              DATA / SYN / FIN
            </span>

            {/* Central Impairment Pill */}
            <div
              className={`inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-full border text-[10px] font-mono transition-all ${
                channelAlert === 'loss'
                  ? 'bg-rose-50 border-rose-300 text-rose-800 shadow-[0_0_16px_rgba(244,63,94,0.28)]'
                  : channelAlert === 'corrupt'
                  ? 'bg-amber-50 border-amber-300 text-amber-800 shadow-[0_0_16px_rgba(245,158,11,0.28)]'
                  : 'bg-white/80 border-slate-200/80 text-slate-700'
              }`}
            >
              <Wifi className="w-3 h-3 shrink-0" />
              <span>Loss <strong>{config.packetLossRate}%</strong></span>
              <span>Corrupt <strong>{config.corruptionRate}%</strong></span>
              <span>ACK Loss <strong>{config.ackLossRate}%</strong></span>
              <span>Delay <strong>{config.propagationDelayMs}ms</strong></span>
            </div>

            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-emerald-800">
              ACK / NAK
              <ArrowLeft className="w-3 h-3" />
            </span>
          </div>

          {/* Bi-directional Animated Link Lanes */}
          <div className="relative my-3 space-y-3 flex-1 flex flex-col justify-center">
            {/* Vertical impairment midpoint guide line */}
            <div
              className={`absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-px border-l border-dashed pointer-events-none transition-colors ${
                channelAlert === 'loss'
                  ? 'border-rose-400'
                  : channelAlert === 'corrupt'
                  ? 'border-amber-400'
                  : 'border-slate-300/80'
              }`}
            />

            {/* Upper Forward Fiber Lane */}
            <div className={`relative h-[62px] rounded-full border border-sky-200/70 fiber-lane-fwd ${isPlaying ? 'is-playing' : ''}`}>
              {forwardItems.map((item) => (
                <PacketCapsule
                  key={item.flight.id}
                  item={item}
                  isSelected={item.flight.id === selectedFlightId}
                  onSelect={() => onSelectFlight(item.flight)}
                />
              ))}
              {forwardItems.length === 0 && !isPlaying && (
                <div className="absolute inset-0 flex items-center justify-center text-[10px] font-mono text-slate-400 pointer-events-none">
                  {atBoundary ? 'Click "Play Live Transit" or scrub timeline to watch frames travel' : 'Forward channel idle'}
                </div>
              )}
            </div>

            {/* Lower Reverse Fiber Lane */}
            <div className={`relative h-[54px] rounded-full border border-emerald-200/70 fiber-lane-rev ${isPlaying ? 'is-playing' : ''}`}>
              {reverseItems.map((item) => (
                <PacketCapsule
                  key={item.flight.id}
                  item={item}
                  isSelected={item.flight.id === selectedFlightId}
                  onSelect={() => onSelectFlight(item.flight)}
                />
              ))}
              {reverseItems.length === 0 && (
                <div className="absolute inset-0 flex items-center justify-center text-[10px] font-mono text-slate-400/80 pointer-events-none">
                  Return feedback lane
                </div>
              )}
            </div>
          </div>

          {/* Live Link Summary Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-500 z-10">
            <span>
              In-flight now: <strong className="text-slate-800">{forwardItems.length + reverseItems.length}</strong> frame(s)
            </span>
            <span>
              Active drops: <strong className="text-rose-700">{result.metrics.droppedLossCount}L</strong> ·{' '}
              <strong className="text-amber-700">{result.metrics.droppedCorruptCount}C</strong> ·{' '}
              <strong className="text-slate-700">{result.metrics.retransmissionCount} RTX</strong>
            </span>
          </div>
        </div>

        {/* ================= RECEIVER HOST ================= */}
        <div className="lg:col-span-3 ng-glass-sub rounded-xl p-3 flex flex-col justify-between gap-2.5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Server className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-[11px] font-bold text-slate-900 truncate">Receiver Host</span>
              </div>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200/80 shrink-0">
                :{config.multiSocketDemo ? '3x' : config.destinationPort}
              </span>
            </div>

            {/* Checksum Validator Badge */}
            <div
              className={`rounded-lg border p-2 flex items-center justify-between gap-2 text-[10px] font-mono ${
                latestReceiverCheck.valid
                  ? 'bg-emerald-50/70 border-emerald-200/80 text-emerald-900'
                  : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {latestReceiverCheck.valid ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                )}
                <span className="truncate font-semibold">{latestReceiverCheck.label}</span>
              </div>
            </div>

            {/* OOO Buffer Strip */}
            <div className="rounded-lg bg-white/70 border border-slate-200/70 p-2">
              <div className="flex items-center justify-between text-[9.5px] font-mono text-slate-500">
                <span>OOO / RCV BUFFER</span>
                <span>
                  {snapshot?.rcvBufferUsedSegments ?? 0}/{snapshot?.rcvBufferCapacity ?? config.receiverBufferCapacity} segs
                </span>
              </div>
              <div className="flex flex-wrap gap-1 mt-1 min-h-[18px]">
                {reassemblyState.oooIndices.length > 0 ? (
                  reassemblyState.oooIndices.map((idx) => (
                    <span
                      key={idx}
                      className="px-1.5 py-0.5 rounded bg-violet-100 border border-violet-300 text-violet-900 text-[9px] font-mono font-bold"
                    >
                      BUF #{idx}
                    </span>
                  ))
                ) : (
                  <span className="text-[9.5px] font-mono text-slate-400">
                    {config.protocol === 'SR' || config.protocol === 'TCP'
                      ? 'No out-of-order segments buffered'
                      : 'In-order delivery only'}
                  </span>
                )}
              </div>
            </div>

            {/* Destination Socket & Live Reassembly */}
            <div className="rounded-lg bg-slate-900 text-slate-100 p-2">
              <div className="flex items-center justify-between text-[9px] font-mono text-slate-400 mb-1">
                <span className="inline-flex items-center gap-1 truncate">
                  <Cpu className="w-3 h-3 text-emerald-400 shrink-0" />
                  {activeSocketName}
                </span>
                <span className="text-emerald-300 font-semibold shrink-0">{reassemblyState.pct}%</span>
              </div>
              <div className="font-mono text-[10px] leading-snug text-emerald-100/95 h-12 overflow-auto whitespace-pre-wrap break-all">
                {reassemblyState.text || '(Waiting for payload bytes...)'}
                {isPlaying && reassemblyState.pct < 100 && (
                  <span className="inline-block w-1.5 h-3 ml-0.5 bg-emerald-400 align-middle ng-cursor-blink" />
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1.5 border-t border-slate-200/70 text-[10px] font-mono text-slate-600">
            <span className="font-semibold">
              {reassemblyState.deliveredCount}/{segments.length} segs
            </span>
            <span>{reassemblyState.deliveredBytes} B reassembled</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function PacketCapsule({
  item,
  isSelected,
  onSelect,
}: {
  item: ActiveTransitItem;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const { flight, xPct, opacity, isDroppedNow, showGlitchNow, showBadCrc, isFracturing, rowOffset } = item;
  const h = flight.header;
  const isFwd = flight.direction === 'DATA';

  let pillClass =
    'bg-white/95 border-sky-400 text-sky-900 shadow-[0_6px_16px_-6px_rgba(37,99,235,0.45)]';
  if (showBadCrc) {
    pillClass =
      'bg-rose-50 border-rose-500 text-rose-900 shadow-[0_6px_18px_-6px_rgba(225,29,72,0.55)]';
  } else if (isDroppedNow) {
    pillClass =
      'bg-rose-100 border-rose-500 text-rose-900 shadow-[0_0_20px_rgba(244,63,94,0.5)]';
  } else if (h.kind === 'SYN' || h.kind === 'SYN-ACK' || h.kind === 'FIN' || h.kind === 'FIN-ACK') {
    pillClass =
      'bg-indigo-50/95 border-indigo-400 text-indigo-900 shadow-[0_6px_16px_-6px_rgba(79,70,229,0.45)]';
  } else if (h.kind === 'NAK') {
    pillClass =
      'bg-amber-50/95 border-amber-400 text-amber-900 shadow-[0_6px_16px_-6px_rgba(217,119,6,0.45)]';
  } else if (!isFwd || h.kind === 'ACK' || h.kind === 'WINDOW_UPDATE') {
    pillClass =
      'bg-emerald-50/95 border-emerald-400 text-emerald-900 shadow-[0_6px_16px_-6px_rgba(5,150,105,0.45)]';
  }

  const shortLabel =
    h.kind === 'DATA'
      ? `PKT #${h.segmentIndex ?? h.seqNum ?? 0}`
      : h.kind === 'ACK'
      ? `ACK ${h.ackNum ?? ''}`
      : h.kind === 'WINDOW_UPDATE'
      ? `WIN ${h.rwndBytes ?? 0}B`
      : h.kind;

  return (
    <div
      className="absolute z-20 -translate-x-1/2 -translate-y-1/2 transition-opacity duration-75"
      style={{
        left: `${xPct}%`,
        top: `calc(50% + ${rowOffset}px)`,
        opacity,
      }}
    >
      {/* Dropped Red Pulse Ring */}
      {isDroppedNow && (
        <span className="absolute left-1/2 top-1/2 w-10 h-10 rounded-full border-2 border-rose-500 bg-rose-500/20 pointer-events-none ng-drop-pulse" />
      )}

      {/* Bit Corruption Glitch Spark */}
      {showGlitchNow && (
        <span className="absolute left-1/2 top-1/2 pointer-events-none ng-glitch-spark z-30">
          <Zap className="w-6 h-6 text-amber-500 fill-amber-300 drop-shadow-[0_0_8px_rgba(245,158,11,0.9)]" />
        </span>
      )}

      <button
        type="button"
        onClick={onSelect}
        className={`relative flex items-center gap-1.5 px-2 py-1 rounded-full border text-[10px] font-mono whitespace-nowrap cursor-pointer transition-transform hover:scale-105 ${pillClass} ${
          isSelected ? 'ring-2 ring-slate-900/50 scale-105' : ''
        } ${isFracturing ? 'border-dashed rotate-6 scale-90' : ''}`}
        title={`${flight.label} | ${h.checksumSentHex} | ${h.payloadPreview}`}
      >
        <span className="font-bold">{shortLabel}</span>
        {showBadCrc ? (
          <span className="inline-flex items-center gap-0.5 px-1 py-0 rounded bg-rose-600 text-white text-[8.5px] font-bold">
            <AlertTriangle className="w-2.5 h-2.5" />
            BAD CRC
          </span>
        ) : isDroppedNow ? (
          <span className="px-1 rounded bg-rose-600 text-white text-[8.5px] font-bold">
            DROPPED
          </span>
        ) : (
          <>
            {h.checksumSentHex && h.checksumSentHex !== 'NONE' && (
              <span className="text-[9px] opacity-75 hidden sm:inline">{h.checksumSentHex}</span>
            )}
          </>
        )}
      </button>
    </div>
  );
}
