import { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Download, Layers, Search } from 'lucide-react';
import type { PacketEvent, SimulationResult } from '../../engine/types.ts';
import { exportEventsAsCsv } from '../../lib/export.ts';

interface PacketCaptureConsoleProps {
  result: SimulationResult;
  currentEventIndex: number;
  selectedFlightId: string | null;
  onSelectEvent: (index: number, evt: PacketEvent) => void;
  onOpenAnalytics: () => void;
  onOpenSegmentation: () => void;
}

type CaptureFilter = 'ALL' | 'DATA' | 'ACK' | 'CTRL' | 'FAULT' | 'TIMEOUT';

const FILTERS: { id: CaptureFilter; label: string }[] = [
  { id: 'ALL', label: 'ALL' },
  { id: 'DATA', label: 'DATA' },
  { id: 'ACK', label: 'ACK/NAK' },
  { id: 'CTRL', label: 'SYN/FIN' },
  { id: 'FAULT', label: 'CORRUPT/LOST' },
  { id: 'TIMEOUT', label: 'TIMEOUT' },
];

export function PacketCaptureConsole({
  result,
  currentEventIndex,
  selectedFlightId,
  onSelectEvent,
  onOpenAnalytics,
  onOpenSegmentation,
}: PacketCaptureConsoleProps) {
  const [filter, setFilter] = useState<CaptureFilter>('ALL');
  const [search, setSearch] = useState('');
  const activeRowRef = useRef<HTMLTableRowElement>(null);

  const visibleEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return result.events
      .map((evt, idx) => ({ evt, idx }))
      .filter(({ evt }) => {
        if (filter === 'DATA' && !(evt.eventType === 'SEND' || evt.eventType === 'RECEIVE' || evt.eventType === 'RETRANSMIT')) {
          return false;
        }
        if (filter === 'ACK' && !(evt.eventType === 'ACK_SEND' || evt.eventType === 'ACK_RECEIVE' || evt.eventType === 'NAK_SEND')) {
          return false;
        }
        if (filter === 'CTRL' && !(evt.tcpFlags.includes('SYN') || evt.tcpFlags.includes('FIN'))) {
          return false;
        }
        if (
          filter === 'FAULT' &&
          !(evt.eventType === 'DROP_LOSS' || evt.eventType === 'DROP_CORRUPT' || evt.eventType === 'DROP_BUFFER_FULL' || !evt.checksumValid)
        ) {
          return false;
        }
        if (filter === 'TIMEOUT' && evt.eventType !== 'TIMEOUT') return false;
        if (!q) return true;
        return (
          evt.eventType.toLowerCase().includes(q) ||
          evt.tcpFlags.toLowerCase().includes(q) ||
          evt.checksumHex.toLowerCase().includes(q) ||
          evt.notes.toLowerCase().includes(q) ||
          String(evt.seqNum ?? '').includes(q) ||
          String(evt.ackNum ?? '').includes(q)
        );
      });
  }, [filter, result.events, search]);

  useEffect(() => {
    activeRowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }, [currentEventIndex]);

  const { config } = result;

  return (
    <div className="flex flex-col h-full min-h-[220px] bg-[var(--np-panel)] border border-[var(--np-border)] rounded-[10px] overflow-hidden">
      {/* Header Bar */}
      <div className="px-3 py-2 bg-[var(--np-shell)] border-b border-[var(--np-border)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-bold text-[var(--np-text)] font-mono">
            Packet capture {Math.min(currentEventIndex + 1, result.events.length)} / {result.events.length}
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`px-2 py-0.5 rounded-[5px] text-[10px] font-mono font-semibold border cursor-pointer transition-colors ${
                  filter === f.id
                    ? 'bg-[var(--np-accent)] border-[var(--np-accent)] text-white'
                    : 'bg-[var(--np-panel)] border-[var(--np-border)] text-[var(--np-muted)] hover:text-[var(--np-text)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="relative">
            <Search className="w-3 h-3 text-[var(--np-muted)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search..."
              className="w-28 sm:w-36 rounded-[5px] border border-[var(--np-border)] bg-[var(--np-panel)] pl-6 pr-2 py-1 text-[11px] text-[var(--np-text)] placeholder:text-[var(--np-muted)]"
            />
          </div>

          <button
            type="button"
            onClick={onOpenAnalytics}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] border border-[var(--np-border)] bg-[var(--np-elevated)] hover:border-[var(--np-accent)] text-[11px] font-semibold text-[var(--np-text)] cursor-pointer"
          >
            <BarChart3 className="w-3.5 h-3.5 text-[var(--np-cyan)]" />
            Analytics &amp; Charts
          </button>
          <button
            type="button"
            onClick={onOpenSegmentation}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] border border-[var(--np-border)] bg-[var(--np-elevated)] hover:border-[var(--np-emerald)] text-[11px] font-semibold text-[var(--np-text)] cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-[var(--np-emerald)]" />
            Segmentation &amp; Checksum
          </button>
          <button
            type="button"
            onClick={() => exportEventsAsCsv(result)}
            className="p-1.5 rounded-[5px] border border-[var(--np-border)] bg-[var(--np-panel)] hover:bg-[var(--np-elevated)] text-[var(--np-muted)] hover:text-[var(--np-text)] cursor-pointer"
            title="Export Events CSV"
            aria-label="Export Events CSV"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Wireshark-Style Live Capture Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-left border-collapse font-mono text-[11px]">
          <thead className="sticky top-0 z-10 bg-[var(--np-shell)] text-[var(--np-muted)] text-[10px] uppercase tracking-wider border-b border-[var(--np-border)]">
            <tr>
              <th className="px-2.5 py-2 whitespace-nowrap">NO.</th>
              <th className="px-2.5 py-2 whitespace-nowrap">TIME</th>
              <th className="px-2.5 py-2 whitespace-nowrap">SOURCE</th>
              <th className="px-2.5 py-2 whitespace-nowrap">DESTINATION</th>
              <th className="px-2.5 py-2 whitespace-nowrap">PROTOCOL</th>
              <th className="px-2.5 py-2 whitespace-nowrap">FLAGS</th>
              <th className="px-2.5 py-2 whitespace-nowrap">CHECKSUM</th>
              <th className="px-2.5 py-2 whitespace-nowrap">INFO</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--np-border)]">
            {visibleEvents.map(({ evt, idx }) => {
              const isCurrent = idx === currentEventIndex;
              const isSelected = Boolean(selectedFlightId && evt.flightId === selectedFlightId);
              const isReverse = evt.eventType === 'ACK_SEND' || evt.eventType === 'NAK_SEND';
              const src = isReverse ? `192.168.1.20:${evt.header?.dstPort ?? config.destinationPort}` : `192.168.1.10:${evt.header?.srcPort ?? config.sourcePort}`;
              const dst = isReverse ? `192.168.1.10:${evt.header?.srcPort ?? config.sourcePort}` : `192.168.1.20:${evt.header?.dstPort ?? config.destinationPort}`;

              const isFault =
                evt.eventType === 'DROP_LOSS' ||
                evt.eventType === 'DROP_CORRUPT' ||
                evt.eventType === 'DROP_BUFFER_FULL' ||
                !evt.checksumValid;
              const isTimeout = evt.eventType === 'TIMEOUT';
              const isAck = evt.eventType === 'ACK_SEND' || evt.eventType === 'ACK_RECEIVE';
              const rowClass = isCurrent
                ? 'bg-[var(--np-accent-soft)]'
                : isSelected
                ? 'bg-[var(--np-elevated)]'
                : isFault
                ? 'bg-[var(--np-rose-soft)]/50 hover:bg-[var(--np-rose-soft)]'
                : isTimeout
                ? 'bg-[var(--np-amber-soft)]/50 hover:bg-[var(--np-amber-soft)]'
                : 'hover:bg-[var(--np-elevated)]/60';

              const flagColor = isFault
                ? 'text-[var(--np-rose)] bg-[var(--np-rose-soft)]'
                : isTimeout
                ? 'text-[var(--np-amber)] bg-[var(--np-amber-soft)]'
                : evt.tcpFlags.includes('SYN') || evt.tcpFlags.includes('FIN')
                ? 'text-[var(--np-violet)] bg-[var(--np-violet-soft)]'
                : isAck
                ? 'text-[var(--np-emerald)] bg-[var(--np-emerald-soft)]'
                : 'text-[var(--np-accent)] bg-[var(--np-accent-soft)]';

              return (
                <tr
                  key={evt.id}
                  ref={isCurrent ? activeRowRef : undefined}
                  onClick={() => onSelectEvent(idx, evt)}
                  className={`cursor-pointer transition-colors ${rowClass}`}
                >
                  <td className="px-2.5 py-1.5 text-[var(--np-muted)] tabular-nums whitespace-nowrap">{idx + 1}</td>
                  <td className="px-2.5 py-1.5 text-[var(--np-text)] tabular-nums whitespace-nowrap">
                    {(evt.simTimeMs / 1000).toFixed(3)}s
                  </td>
                  <td className="px-2.5 py-1.5 text-[var(--np-muted)] whitespace-nowrap">{src}</td>
                  <td className="px-2.5 py-1.5 text-[var(--np-muted)] whitespace-nowrap">{dst}</td>
                  <td className="px-2.5 py-1.5 font-bold text-[var(--np-cyan)] whitespace-nowrap">{evt.protocol}</td>
                  <td className="px-2.5 py-1.5 whitespace-nowrap">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${flagColor}`}>
                      {evt.tcpFlags || evt.eventType}
                    </span>
                  </td>
                  <td
                    className={`px-2.5 py-1.5 whitespace-nowrap font-semibold ${
                      evt.checksumValid ? 'text-[var(--np-emerald)]' : 'text-[var(--np-rose)]'
                    }`}
                  >
                    {evt.checksumHex || '—'} {evt.checksumValid ? '' : '[BAD]'}
                  </td>
                  <td className="px-2.5 py-1.5 font-sans text-[11px] text-[var(--np-text)] max-w-[360px] truncate">
                    {evt.seqNum !== null ? `Seq=${evt.seqNum} ` : ''}
                    {evt.ackNum !== null ? `Ack=${evt.ackNum} ` : ''}
                    {evt.rwnd !== null ? `Win=${evt.rwnd} ` : ''}
                    · {evt.notes}
                  </td>
                </tr>
              );
            })}
            {visibleEvents.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center font-sans text-xs text-[var(--np-muted)]">
                  No captured packets match the current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
