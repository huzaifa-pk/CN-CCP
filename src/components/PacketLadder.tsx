import { useMemo } from 'react';
import { Monitor, Server } from 'lucide-react';
import type { FlightPacket, PacketEvent } from '../engine/types.ts';

import type { UiMode } from './Header.tsx';

interface PacketLadderProps {
  flights: FlightPacket[];
  events: PacketEvent[];
  currentTimeMs: number;
  totalTimeMs: number;
  selectedFlightId: string | null;
  onSelectFlight: (flight: FlightPacket) => void;
  uiMode?: UiMode;
  theme?: 'dark' | 'light';
}

const LEFT_X = 110;
const RIGHT_X = 650;
const TOP_PAD = 44;
const VIEW_WIDTH = 760;

export function PacketLadder({
  flights,
  events,
  currentTimeMs,
  totalTimeMs,
  selectedFlightId,
  onSelectFlight,
  uiMode = 'legacy',
  theme = 'light',
}: PacketLadderProps) {
  const isNextGen = uiMode === 'nextgen';
  const ngDark = isNextGen && theme === 'dark';
  const safeTotal = Math.max(100, totalTimeMs);
  // Scale vertically so packets stay legible even on long simulations
  const pxPerMs = useMemo(() => {
    const idealByDensity = Math.max(1.15, (flights.length * 36) / safeTotal);
    return Math.min(3.4, idealByDensity);
  }, [flights.length, safeTotal]);

  const svgHeight = Math.max(360, Math.min(4800, Math.ceil(safeTotal * pxPerMs + TOP_PAD + 56)));
  const yOf = (t: number) => TOP_PAD + t * pxPerMs;

  const timeoutEvents = useMemo(
    () => events.filter((e) => e.eventType === 'TIMEOUT' && e.simTimeMs <= currentTimeMs),
    [events, currentTimeMs]
  );

  const visibleFlights = useMemo(
    () => flights.filter((f) => f.sendTimeMs <= currentTimeMs),
    [flights, currentTimeMs]
  );

  return (
    <div
      className={
        isNextGen
          ? 'bg-[var(--np-panel)] border border-[var(--np-border)] rounded-[10px] overflow-hidden flex flex-col'
          : 'bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden flex flex-col'
      }
    >
      {/* Legend header */}
      <div
        className={
          isNextGen
            ? 'px-4 py-2.5 bg-[var(--np-shell)] border-b border-[var(--np-border)] flex flex-wrap items-center justify-between gap-2'
            : 'px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2'
        }
      >
        <div
          className={
            isNextGen
              ? 'flex items-center gap-3 text-xs font-semibold text-[var(--np-text)]'
              : 'flex items-center gap-3 text-[11px] font-semibold text-slate-700'
          }
        >
          <span className="inline-flex items-center gap-1.5">
            <Monitor className={isNextGen ? 'w-4 h-4 text-[var(--np-accent)]' : 'w-3.5 h-3.5 text-slate-600'} /> Sender
          </span>
          <span className={isNextGen ? 'text-[var(--np-muted)]' : 'text-slate-300'}>↔</span>
          <span className="inline-flex items-center gap-1.5">
            <Server className={isNextGen ? 'w-4 h-4 text-[var(--np-emerald)]' : 'w-3.5 h-3.5 text-slate-600'} /> Receiver
          </span>
        </div>

        <div
          className={
            isNextGen
              ? 'flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-[var(--np-muted)]'
              : 'flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-medium text-slate-600'
          }
        >
          <Swatch color={isNextGen ? 'bg-[var(--np-accent)]' : 'bg-blue-600'} label="Data" />
          <Swatch color={isNextGen ? 'bg-[var(--np-violet)]' : 'bg-indigo-600'} label="SYN/FIN" />
          <Swatch color={isNextGen ? 'bg-[var(--np-emerald)]' : 'bg-emerald-600'} label="ACK" />
          <Swatch color={isNextGen ? 'bg-[var(--np-amber)]' : 'bg-amber-500'} label="NAK" />
          <Swatch color={isNextGen ? 'bg-orange-500' : 'bg-orange-500'} label="Corrupted" />
          <Swatch color={isNextGen ? 'bg-[var(--np-rose)]' : 'bg-rose-600'} label="Dropped / Timeout" />
        </div>
      </div>

      {/* Scrollable SVG swimlane */}
      <div className={isNextGen ? 'overflow-auto max-h-[540px] bg-[var(--np-bg)] relative' : 'overflow-auto max-h-[540px] bg-slate-50/40 relative'}>
        <svg
          viewBox={`0 0 ${VIEW_WIDTH} ${svgHeight}`}
          className="w-full min-w-[580px] block"
          preserveAspectRatio="xMidYMin meet"
        >
          <defs>
            <marker id="arr-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563eb" />
            </marker>
            <marker id="arr-indigo" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#4f46e5" />
            </marker>
            <marker id="arr-emerald" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#059669" />
            </marker>
            <marker id="arr-amber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#d97706" />
            </marker>
            <marker id="arr-orange" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#ea580c" />
            </marker>
            <marker id="arr-rose" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#e11d48" />
            </marker>
          </defs>

          {/* Subtle channel background band */}
          <rect
            x={LEFT_X}
            y={TOP_PAD - 8}
            width={RIGHT_X - LEFT_X}
            height={svgHeight - TOP_PAD}
            fill={ngDark ? '#0D1525' : '#f1f5f9'}
            opacity={ngDark ? '0.65' : '0.45'}
          />

          {/* Time grid ticks */}
          {Array.from({ length: Math.floor(safeTotal / 100) + 1 }, (_, i) => i * 100).map((tick) => {
            const y = yOf(tick);
            if (y > svgHeight - 16) return null;
            return (
              <g key={tick}>
                <line
                  x1={LEFT_X - 8}
                  y1={y}
                  x2={RIGHT_X + 8}
                  y2={y}
                  stroke={ngDark ? '#1E293B' : '#e2e8f0'}
                  strokeWidth="1"
                  strokeDasharray="3 4"
                />
                <text
                  x={LEFT_X - 16}
                  y={y + 3}
                  textAnchor="end"
                  fill={ngDark ? '#91A0B5' : '#94a3b8'}
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {tick}ms
                </text>
              </g>
            );
          })}

          {/* Sender / Receiver Headers */}
          <rect x={LEFT_X - 52} y={8} width={104} height={24} rx={5} fill={ngDark ? '#19263A' : '#0f172a'} stroke={ngDark ? '#3B82F6' : 'none'} strokeWidth={ngDark ? 1 : 0} />
          <text x={LEFT_X} y={24} textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="600">
            SENDER HOST
          </text>
          <rect x={RIGHT_X - 58} y={8} width={116} height={24} rx={5} fill={ngDark ? '#19263A' : '#0f172a'} stroke={ngDark ? '#10B981' : 'none'} strokeWidth={ngDark ? 1 : 0} />
          <text x={RIGHT_X} y={24} textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="600">
            RECEIVER HOST
          </text>

          {/* Lifelines */}
          <line x1={LEFT_X} y1={32} x2={LEFT_X} y2={svgHeight - 18} stroke={ngDark ? '#475569' : '#334155'} strokeWidth="2.5" />
          <line x1={RIGHT_X} y1={32} x2={RIGHT_X} y2={svgHeight - 18} stroke={ngDark ? '#475569' : '#334155'} strokeWidth="2.5" />

          {/* Current playhead horizontal marker */}
          {currentTimeMs > 0 && currentTimeMs <= safeTotal + 20 && (
            <line
              x1={LEFT_X - 12}
              y1={yOf(currentTimeMs)}
              x2={RIGHT_X + 12}
              y2={yOf(currentTimeMs)}
              stroke="#0ea5e9"
              strokeWidth="1.5"
              strokeDasharray="4 3"
              opacity="0.7"
            />
          )}

          {/* Timeout markers on Sender lifeline */}
          {timeoutEvents.map((evt) => {
            const y = yOf(evt.simTimeMs);
            return (
              <g key={`tmr-${evt.id}`}>
                <circle cx={LEFT_X} cy={y} r={6} fill="#e11d48" stroke="#fff" strokeWidth="1.5" />
                <text
                  x={LEFT_X - 12}
                  y={y + 3}
                  textAnchor="end"
                  fill="#be123c"
                  fontSize="9.5"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  TO #{evt.segmentIndex ?? ''}
                </text>
              </g>
            );
          })}

          {/* Flight Arrows */}
          {visibleFlights.map((flight) => {
            const isForward = flight.direction === 'DATA';
            const x1 = isForward ? LEFT_X : RIGHT_X;
            const x2Full = isForward ? RIGHT_X : LEFT_X;
            const y1 = yOf(flight.sendTimeMs);
            const y2Full = yOf(flight.arriveTimeMs);

            const isSelected = flight.id === selectedFlightId;
            const isLost = flight.outcome === 'LOST' && flight.dropTimeMs !== null;
            const endTime = isLost ? flight.dropTimeMs! : flight.arriveTimeMs;
            const effectiveTime = Math.min(currentTimeMs, endTime);
            const frac =
              flight.arriveTimeMs > flight.sendTimeMs
                ? Math.max(0.02, Math.min(1, (effectiveTime - flight.sendTimeMs) / (flight.arriveTimeMs - flight.sendTimeMs)))
                : 1;

            const curX = x1 + (x2Full - x1) * frac;
            const curY = y1 + (y2Full - y1) * frac;
            const reachedEnd = currentTimeMs >= endTime;

            let stroke = ngDark ? '#60A5FA' : '#2563eb';
            let marker = 'url(#arr-blue)';
            let labelFill = ngDark ? '#93C5FD' : '#1e40af';
            if (flight.isCorrupted) {
              stroke = '#fb923c';
              marker = 'url(#arr-orange)';
              labelFill = ngDark ? '#FDBA74' : '#c2410c';
            } else if (flight.outcome === 'LOST') {
              stroke = ngDark ? '#FB7185' : '#e11d48';
              marker = 'url(#arr-rose)';
              labelFill = ngDark ? '#FDA4AF' : '#be123c';
            } else if (flight.kind === 'SYN' || flight.kind === 'SYN-ACK' || flight.kind === 'FIN' || flight.kind === 'FIN-ACK') {
              stroke = ngDark ? '#A78BFA' : '#4f46e5';
              marker = 'url(#arr-indigo)';
              labelFill = ngDark ? '#C4B5FD' : '#3730a3';
            } else if (flight.kind === 'NAK') {
              stroke = ngDark ? '#FBBF24' : '#d97706';
              marker = 'url(#arr-amber)';
              labelFill = ngDark ? '#FDE68A' : '#b45309';
            } else if (flight.kind === 'ACK' || flight.kind === 'WINDOW_UPDATE') {
              stroke = ngDark ? '#34D399' : '#059669';
              marker = 'url(#arr-emerald)';
              labelFill = ngDark ? '#6EE7B7' : '#047857';
            }

            const midX = (x1 + curX) / 2;
            const midY = (y1 + curY) / 2;
            const angleDeg = (Math.atan2(y2Full - y1, x2Full - x1) * 180) / Math.PI;
            const textAngle = isForward ? angleDeg : angleDeg + 180;

            return (
              <g
                key={flight.id}
                onClick={() => onSelectFlight(flight)}
                className="cursor-pointer group"
              >
                {/* Hit area for easy clicking */}
                <line
                  x1={x1}
                  y1={y1}
                  x2={curX}
                  y2={curY}
                  stroke="transparent"
                  strokeWidth={14}
                />

                {/* Selected glow */}
                {isSelected && (
                  <line
                    x1={x1}
                    y1={y1}
                    x2={curX}
                    y2={curY}
                    stroke="#0f172a"
                    strokeWidth={6}
                    opacity={0.18}
                  />
                )}

                {/* Main arrow shaft */}
                <line
                  x1={x1}
                  y1={y1}
                  x2={curX}
                  y2={curY}
                  stroke={stroke}
                  strokeWidth={isSelected ? 3 : 2}
                  strokeDasharray={flight.isCorrupted ? '6 3' : flight.outcome === 'LOST' ? '5 4' : undefined}
                  markerEnd={reachedEnd && isLost ? undefined : marker}
                />

                {/* In-flight animated packet pill */}
                {!reachedEnd && (
                  <circle cx={curX} cy={curY} r={5} fill={stroke} stroke="#ffffff" strokeWidth={1.5} />
                )}

                {/* Corrupted orange zigzag / badge at midpoint */}
                {flight.isCorrupted && frac > 0.45 && (
                  <g transform={`translate(${(x1 + x2Full) / 2}, ${(y1 + y2Full) / 2})`}>
                    <path
                      d="M -10 -4 L -4 4 L 2 -4 L 8 4 L 12 -2"
                      fill="none"
                      stroke="#ea580c"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                )}

                {/* Red X where lost packet drops */}
                {isLost && reachedEnd && (
                  <g transform={`translate(${curX}, ${curY})`}>
                    <circle r={8} fill="#ffe4e6" stroke="#e11d48" strokeWidth="1.5" />
                    <path d="M -4 -4 L 4 4 M 4 -4 L -4 4" stroke="#be123c" strokeWidth="2" strokeLinecap="round" />
                  </g>
                )}

                {/* Packet label along arrow */}
                <g transform={`translate(${midX}, ${midY - 6}) rotate(${textAngle})`}>
                  <text
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight={isSelected ? '700' : '600'}
                    fontFamily="JetBrains Mono, monospace"
                    fill={labelFill}
                    className="select-none"
                  >
                    {flight.label}
                    {flight.isCorrupted ? ' [CORRUPT]' : isLost && reachedEnd ? ' [LOST]' : ''}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`w-2.5 h-1 rounded-full ${color}`} />
      <span>{label}</span>
    </span>
  );
}
