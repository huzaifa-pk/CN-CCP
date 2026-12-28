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
  XCircle,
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
  QUEUED: 'bg-white text-[#566178] border-[#E2E6ED]',
  IN_FLIGHT: 'bg-[#EEF2FE] text-[#1E3A8A] border-[#2F5BEA]',
  ACKED: 'bg-[#E9F6F4] text-[#0A685D] border-[#0F8F80]',
  DELIVERED: 'bg-[#E9F6F4] text-[#0A685D] border-[#0F8F80]',
  BUFFERED_OOO: 'bg-[#FDF5E6] text-[#7D4D09] border-[#A86A12]',
  LOST_OR_CORRUPT: 'bg-[#FDEEEF] text-[#9E1F35] border-[#C9364F]',
};

interface ActiveTransitItem {
  flight: FlightPacket;
  xPct: number;
  opacity: number;
  isDroppedNow: boolean;
  showGlitchNow: boolean;
  showBadCrc: boolean;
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
      if (tmr.segmentIndex !== null) map.set(tmr.segmentIndex, tmr);
    }
    return map;
  }, [snapshot]);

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
      const clampedProgress = Math.max(
        0,
        Math.min(isLost ? (effectiveEnd - flight.sendTimeMs) / dur : 1, rawProgress)
      );
      const isDroppedNow = isLost && currentTimeMs >= effectiveEnd;
      const opacity = isDroppedNow
        ? Math.max(0, 1 - (currentTimeMs - effectiveEnd) / fadeWindowMs)
        : currentTimeMs > effectiveEnd
        ? Math.max(0.3, 1 - (currentTimeMs - effectiveEnd) / 14)
        : 1;

      const showGlitchNow = flight.isCorrupted && clampedProgress >= 0.4 && clampedProgress <= 0.64;
      const showBadCrc = flight.isCorrupted && clampedProgress >= 0.5;

      if (showGlitchNow && alert === 'none') alert = 'corrupt';
      if (isDroppedNow) alert = 'loss';

      const xPct =
        flight.direction === 'DATA'
          ? 10 + clampedProgress * 80
          : 90 - clampedProgress * 80;

      const item: ActiveTransitItem = {
        flight,
        xPct,
        opacity,
        isDroppedNow,
        showGlitchNow,
        showBadCrc,
        rowOffset: 0,
      };

      if (flight.direction === 'DATA') fwd.push(item);
      else rev.push(item);
    }

    fwd.forEach((it, idx) => {
      it.rowOffset = idx % 2 === 0 ? -14 : 14;
    });
    rev.forEach((it, idx) => {
      it.rowOffset = idx % 2 === 0 ? -12 : 12;
    });

    return {
      forwardItems: fwd.slice(-6),
      reverseItems: rev.slice(-5),
      channelAlert: alert,
      activeTxPulse: txPulse,
      activeRxPulse: rxPulse,
    };
  }, [flights, currentTimeMs, config.propagationDelayMs]);

  const latestReceiverCheck = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      if (e.simTimeMs > currentTimeMs) continue;
      if (e.eventType === 'DROP_CORRUPT') {
        return { valid: false, label: 'BAD CRC → DROPPED' };
      }
      if (e.eventType === 'RECEIVE') {
        return {
          valid: e.checksumValid,
          label: e.checksumValid ? `VALID ${e.checksumHex}` : 'UNCHECKED CORRUPT',
        };
      }
    }
    return { valid: true, label: 'Awaiting frames…' };
  }, [events, currentTimeMs]);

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
    <section className="bg-white border border-[#E2E6ED] rounded-[10px] overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#E2E6ED] bg-[#FFFFFF] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-[6px] bg-[#0F1F3D] flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4 text-[#2DD4BF]" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#0F1F3D] leading-tight flex flex-wrap items-center gap-2">
              Live Packet Transit
              <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-[6px] bg-[#EEF2FE] text-[#1E3A8A] border border-[#C7D7FE]">
                {config.protocol}
              </span>
            </h2>
            <p className="text-xs text-[#566178]">
              End-to-end host-to-host pipeline synchronized with playback timeline
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isPlaying && atBoundary && (
            <button
              type="button"
              onClick={onPlayFromStart}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[#2F5BEA] hover:bg-[#2349CC] text-white text-xs font-semibold transition-colors duration-150 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Play Live Transit</span>
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] bg-[#F6F7F9] border border-[#E2E6ED] text-xs font-mono text-[#0F1F3D]">
            <span
              className={`w-2 h-2 rounded-full ${isPlaying ? 'bg-[#0F8F80]' : 'bg-[#94A3B8]'}`}
              aria-hidden="true"
            />
            {isPlaying ? 'In transit' : `${currentTimeMs.toFixed(1)} ms`}
          </span>
        </div>
      </div>

      {/* 3-Node Pipeline */}
      <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch bg-[#F6F7F9]">
        {/* SENDER HOST */}
        <div className="lg:col-span-3 bg-white border border-[#E2E6ED] rounded-[10px] p-3 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Monitor className="w-4 h-4 text-[#2F5BEA] shrink-0" aria-hidden="true" />
                <span className="text-xs font-bold text-[#0F1F3D] truncate">Sender Host</span>
              </div>
              <span className="text-xs font-mono px-2 py-0.5 rounded-[6px] bg-[#EEF2FE] text-[#1E3A8A] border border-[#C7D7FE] shrink-0">
                :{config.multiSocketDemo ? 'MUX' : config.sourcePort}
              </span>
            </div>

            <div className="rounded-[8px] bg-[#F6F7F9] border border-[#E2E6ED] p-2.5">
              <div className="flex items-center justify-between text-xs font-mono text-[#566178]">
                <span>App Process</span>
                <span className="font-semibold text-[#0F1F3D]">{txBytesPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-[#E2E6ED] overflow-hidden mt-1.5">
                <div
                  className="h-full rounded-full bg-[#2F5BEA] transition-all duration-150"
                  style={{ width: `${txBytesPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-[8px] bg-[#F6F7F9] border border-[#E2E6ED] p-2.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono text-[#566178]">
                <span>TX [{sendBase}..{Math.max(sendBase, winEnd)}]</span>
                <span>{segments.length} segs</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {visibleSegments.map((seg) => {
                  const st = segStates[seg.index] ?? 'QUEUED';
                  const tmr = timersBySegment.get(seg.index);
                  const remainingFrac = tmr
                    ? Math.max(
                        0,
                        Math.min(1, (tmr.expiresAtMs - currentTimeMs) / Math.max(1, tmr.expiresAtMs - tmr.startedAtMs))
                      )
                    : 0;
                  const ringRadius = 15;
                  const circumference = 2 * Math.PI * ringRadius;
                  const dashOffset = circumference * (1 - remainingFrac);
                  const inWin = seg.index >= sendBase && seg.index <= winEnd && sendBase < segments.length;

                  return (
                    <div
                      key={seg.index}
                      className="relative flex items-center justify-center"
                      title={
                        tmr
                          ? `Seg #${seg.index}: ${st} · Timer expires ${tmr.expiresAtMs.toFixed(0)}ms`
                          : `Seg #${seg.index}: ${st}`
                      }
                    >
                      {tmr && (
                        <svg
                          className="absolute -inset-1 w-9 h-9 -rotate-90 pointer-events-none"
                          viewBox="0 0 36 36"
                          aria-hidden="true"
                        >
                          <circle cx="18" cy="18" r={ringRadius} fill="none" stroke="#EBD19E" strokeWidth="2.5" />
                          <circle
                            cx="18"
                            cy="18"
                            r={ringRadius}
                            fill="none"
                            stroke={remainingFrac < 0.28 ? '#C9364F' : '#A86A12'}
                            strokeWidth="2.5"
                            strokeDasharray={circumference}
                            strokeDashoffset={dashOffset}
                            strokeLinecap="round"
                          />
                        </svg>
                      )}
                      <div
                        className={`w-7 h-7 rounded-[6px] border flex items-center justify-center text-xs font-mono font-bold transition-colors duration-150 ${SEG_CHIP_CLASS[st]} ${
                          inWin ? 'ring-1 ring-[#2F5BEA]' : ''
                        }`}
                      >
                        {seg.index}
                      </div>
                    </div>
                  );
                })}
                {hiddenSegCount > 0 && (
                  <div className="h-7 px-2 rounded-[6px] border border-dashed border-[#CBD5E1] text-xs font-mono text-[#566178] flex items-center">
                    +{hiddenSegCount}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#E2E6ED] text-xs font-mono text-[#566178]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F1F3D]">
              <Radio className="w-3.5 h-3.5" aria-hidden="true" />
              Sender NIC
            </span>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <span className={`w-2 h-2 rounded-full ${activeTxPulse ? 'bg-[#2F5BEA]' : 'bg-[#CBD5E1]'}`} aria-hidden="true" />
                TX
              </span>
              <span className="inline-flex items-center gap-1">
                <span className={`w-2 h-2 rounded-full ${activeRxPulse ? 'bg-[#0F8F80]' : 'bg-[#CBD5E1]'}`} aria-hidden="true" />
                RX
              </span>
            </div>
          </div>
        </div>

        {/* NETWORK CHANNEL */}
        <div className="lg:col-span-6 bg-white border border-[#E2E6ED] rounded-[10px] p-3 flex flex-col justify-between min-h-[240px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-[#2F5BEA]">
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              Data / Control
            </span>

            <div
              className={`inline-flex flex-wrap items-center gap-2 px-3 py-1 rounded-[6px] border text-xs font-mono transition-colors duration-150 ${
                channelAlert === 'loss'
                  ? 'bg-[#FDEEEF] border-[#F2B8C2] text-[#9E1F35]'
                  : channelAlert === 'corrupt'
                  ? 'bg-[#FDF5E6] border-[#EBD19E] text-[#7D4D09]'
                  : 'bg-[#F6F7F9] border-[#E2E6ED] text-[#0F1F3D]'
              }`}
            >
              <Wifi className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>L:{config.packetLossRate}%</span>
              <span>C:{config.corruptionRate}%</span>
              <span>ACK:{config.ackLossRate}%</span>
              <span>{config.propagationDelayMs}ms</span>
            </div>

            <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-[#0A685D]">
              ACK / NAK
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </div>

          {/* Bi-directional lanes */}
          <div className="relative my-3 space-y-3 flex-1 flex flex-col justify-center">
            <div
              className={`absolute top-0 bottom-0 left-1/2 -translate-x-1/2 border-l border-dashed pointer-events-none transition-colors duration-150 ${
                channelAlert === 'loss'
                  ? 'border-[#C9364F]'
                  : channelAlert === 'corrupt'
                  ? 'border-[#A86A12]'
                  : 'border-[#CBD5E1]'
              }`}
              aria-hidden="true"
            />

            <div className={`relative h-[72px] rounded-[8px] bg-[#F6F7F9] border border-[#C7D7FE] ng-lane-fwd ${isPlaying ? 'is-playing' : ''}`}>
              {forwardItems.map((item) => (
                <PacketCapsule
                  key={item.flight.id}
                  item={item}
                  isSelected={item.flight.id === selectedFlightId}
                  onSelect={() => onSelectFlight(item.flight)}
                />
              ))}
              {forwardItems.length === 0 && !isPlaying && (
                <div className="absolute inset-0 flex items-center justify-center px-3 text-center text-xs font-mono text-[#566178] pointer-events-none">
                  {atBoundary ? 'Click "Play Live Transit" or scrub timeline to animate frames' : 'Forward lane idle'}
                </div>
              )}
            </div>

            <div className={`relative h-[64px] rounded-[8px] bg-[#F6F7F9] border border-[#A8DBD5] ng-lane-rev ${isPlaying ? 'is-playing' : ''}`}>
              {reverseItems.map((item) => (
                <PacketCapsule
                  key={item.flight.id}
                  item={item}
                  isSelected={item.flight.id === selectedFlightId}
                  onSelect={() => onSelectFlight(item.flight)}
                />
              ))}
              {reverseItems.length === 0 && (
                <div className="absolute inset-0 flex items-center justify-center px-3 text-center text-xs font-mono text-[#566178] pointer-events-none">
                  Return ACK / NAK lane
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E6ED] text-xs font-mono text-[#566178]">
            <span>
              In flight: <strong className="text-[#0F1F3D]">{forwardItems.length + reverseItems.length}</strong>
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[#9E1F35] font-semibold">{result.metrics.droppedLossCount} Lost</span>
              <span className="text-[#7D4D09] font-semibold">{result.metrics.droppedCorruptCount} Corrupt</span>
              <span className="text-[#0F1F3D] font-semibold">{result.metrics.retransmissionCount} RTX</span>
            </div>
          </div>
        </div>

        {/* RECEIVER HOST */}
        <div className="lg:col-span-3 bg-white border border-[#E2E6ED] rounded-[10px] p-3 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Server className="w-4 h-4 text-[#0F8F80] shrink-0" aria-hidden="true" />
                <span className="text-xs font-bold text-[#0F1F3D] truncate">Receiver Host</span>
              </div>
              <span className="text-xs font-mono px-2 py-0.5 rounded-[6px] bg-[#E9F6F4] text-[#0A685D] border border-[#A8DBD5] shrink-0">
                :{config.multiSocketDemo ? '3x' : config.destinationPort}
              </span>
            </div>

            <div
              className={`rounded-[8px] border p-2.5 flex items-center gap-2 text-xs font-mono font-semibold ${
                latestReceiverCheck.valid
                  ? 'bg-[#E9F6F4] border-[#A8DBD5] text-[#0A685D]'
                  : 'bg-[#FDEEEF] border-[#F2B8C2] text-[#9E1F35]'
              }`}
            >
              {latestReceiverCheck.valid ? (
                <CheckCircle2 className="w-4 h-4 text-[#0F8F80] shrink-0" aria-hidden="true" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-[#C9364F] shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{latestReceiverCheck.label}</span>
            </div>

            <div className="rounded-[8px] bg-[#F6F7F9] border border-[#E2E6ED] p-2.5">
              <div className="flex items-center justify-between text-xs font-mono text-[#566178]">
                <span>OOO Buffer</span>
                <span>
                  {snapshot?.rcvBufferUsedSegments ?? 0}/{snapshot?.rcvBufferCapacity ?? config.receiverBufferCapacity}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-1.5 min-h-[22px]">
                {reassemblyState.oooIndices.length > 0 ? (
                  reassemblyState.oooIndices.map((idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded-[6px] bg-[#FDF5E6] border border-[#EBD19E] text-[#7D4D09] text-xs font-mono font-semibold"
                    >
                      BUF #{idx}
                    </span>
                  ))
                ) : (
                  <span className="text-xs font-mono text-[#566178]">
                    {config.protocol === 'SR' || config.protocol === 'TCP' ? 'Empty buffer' : 'In-order only'}
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-[8px] bg-[#0F1F3D] text-white p-2.5">
              <div className="flex items-center justify-between text-xs font-mono text-[#CBD5E1] mb-1">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Cpu className="w-3.5 h-3.5 text-[#2DD4BF] shrink-0" aria-hidden="true" />
                  {activeSocketName}
                </span>
                <span className="text-[#9FE6DC] font-semibold shrink-0">{reassemblyState.pct}%</span>
              </div>
              <div className="font-mono text-xs leading-snug text-[#F1F5F9] h-14 overflow-auto whitespace-pre-wrap break-all">
                {reassemblyState.text || '(Waiting for payload bytes...)'}
                {isPlaying && reassemblyState.pct < 100 && (
                  <span className="inline-block w-1.5 h-3.5 ml-0.5 bg-[#2DD4BF] align-middle ng-cursor-blink" aria-hidden="true" />
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#E2E6ED] text-xs font-mono text-[#566178]">
            <span className="font-semibold text-[#0F1F3D]">
              {reassemblyState.deliveredCount}/{segments.length} segs
            </span>
            <span>{reassemblyState.deliveredBytes} B</span>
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
  const { flight, xPct, opacity, isDroppedNow, showGlitchNow, showBadCrc, rowOffset } = item;
  const h = flight.header;
  const isFwd = flight.direction === 'DATA';

  let pillClass = 'bg-white border-[#2F5BEA] text-[#0F1F3D]';
  let stateIcon = null;

  if (showBadCrc) {
    pillClass = 'bg-[#FDEEEF] border-[#C9364F] text-[#9E1F35]';
    stateIcon = <AlertTriangle className="w-3.5 h-3.5 text-[#C9364F] shrink-0" aria-hidden="true" />;
  } else if (isDroppedNow) {
    pillClass = 'bg-[#FDEEEF] border-[#C9364F] border-dashed text-[#9E1F35]';
    stateIcon = <XCircle className="w-3.5 h-3.5 text-[#C9364F] shrink-0" aria-hidden="true" />;
  } else if (h.kind === 'SYN' || h.kind === 'SYN-ACK' || h.kind === 'FIN' || h.kind === 'FIN-ACK') {
    pillClass = 'bg-[#0F1F3D] border-[#0F1F3D] text-white';
  } else if (h.kind === 'NAK') {
    pillClass = 'bg-[#FDF5E6] border-[#A86A12] text-[#7D4D09]';
  } else if (!isFwd || h.kind === 'ACK' || h.kind === 'WINDOW_UPDATE') {
    pillClass = 'bg-[#E9F6F4] border-[#0F8F80] text-[#0A685D]';
    stateIcon = <CheckCircle2 className="w-3.5 h-3.5 text-[#0F8F80] shrink-0" aria-hidden="true" />;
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
      {isDroppedNow && (
        <span
          className="absolute left-1/2 top-1/2 w-10 h-10 rounded-full border-2 border-[#C9364F] pointer-events-none ng-drop-ring"
          aria-hidden="true"
        />
      )}

      {showGlitchNow && (
        <span className="absolute -top-4 left-1/2 -translate-x-1/2 pointer-events-none z-30" aria-hidden="true">
          <Zap className="w-4 h-4 text-[#A86A12] fill-[#FDF5E6]" />
        </span>
      )}

      <button
        type="button"
        onClick={onSelect}
        className={`relative flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border text-xs font-mono whitespace-nowrap cursor-pointer transition-colors duration-150 ${pillClass} ${
          isSelected ? 'ring-2 ring-[#2F5BEA]' : ''
        }`}
        title={`${flight.label} | ${h.checksumSentHex} | ${h.payloadPreview}`}
      >
        {stateIcon}
        <span className="font-bold">{shortLabel}</span>
        {showBadCrc && <span className="font-bold">BAD CRC</span>}
        {isDroppedNow && <span className="font-bold">DROPPED</span>}
        {!showBadCrc && !isDroppedNow && h.checksumSentHex && h.checksumSentHex !== 'NONE' && (
          <span className="opacity-75 hidden sm:inline">{h.checksumSentHex}</span>
        )}
      </button>
    </div>
  );
}
