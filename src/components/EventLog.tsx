import { useMemo, useState } from 'react';
import { CheckCircle2, Download, RotateCcw, Search, ShieldAlert } from 'lucide-react';
import type { EventType, PacketEvent, SimulationResult } from '../engine/types.ts';
import { exportEventsAsCsv } from '../lib/export.ts';
import type { UiMode } from './Header.tsx';

interface EventLogProps {
  result: SimulationResult;
  currentEventIndex: number;
  onJumpToEvent: (index: number, event: PacketEvent) => void;
  uiMode?: UiMode;
}

const EVENT_TYPES: ('ALL' | EventType)[] = [
  'ALL',
  'SEND',
  'RECEIVE',
  'ACK_SEND',
  'ACK_RECEIVE',
  'NAK_SEND',
  'DROP_LOSS',
  'DROP_CORRUPT',
  'DROP_BUFFER_FULL',
  'TIMEOUT',
  'RETRANSMIT',
  'REASSEMBLE',
];

function badgeForEvent(type: EventType): string {
  switch (type) {
    case 'SEND':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'RECEIVE':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200';
    case 'ACK_SEND':
    case 'ACK_RECEIVE':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'NAK_SEND':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'DROP_LOSS':
    case 'DROP_BUFFER_FULL':
    case 'TIMEOUT':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    case 'DROP_CORRUPT':
      return 'bg-orange-50 text-orange-800 border-orange-200';
    case 'RETRANSMIT':
      return 'bg-violet-50 text-violet-800 border-violet-200';
    case 'REASSEMBLE':
      return 'bg-slate-800 text-white border-slate-900';
  }
}

function ngBadgeForEvent(type: EventType): string {
  switch (type) {
    case 'SEND':
      return 'bg-[#EEF2FE] text-[#1E3A8A] border-[#C7D7FE]';
    case 'RECEIVE':
      return 'bg-[#F6F7F9] text-[#0F1F3D] border-[#CBD5E1]';
    case 'ACK_SEND':
    case 'ACK_RECEIVE':
      return 'bg-[#E9F6F4] text-[#0A685D] border-[#A8DBD5]';
    case 'NAK_SEND':
    case 'TIMEOUT':
    case 'RETRANSMIT':
      return 'bg-[#FDF5E6] text-[#7D4D09] border-[#EBD19E]';
    case 'DROP_LOSS':
    case 'DROP_CORRUPT':
    case 'DROP_BUFFER_FULL':
      return 'bg-[#FDEEEF] text-[#9E1F35] border-[#F2B8C2]';
    case 'REASSEMBLE':
      return 'bg-[#0F1F3D] text-white border-[#0F1F3D]';
  }
}

export function EventLog({ result, currentEventIndex, onJumpToEvent, uiMode = 'legacy' }: EventLogProps) {
  const [filterType, setFilterType] = useState<'ALL' | EventType>('ALL');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return result.events
      .map((evt, idx) => ({ evt, idx }))
      .filter(({ evt }) => {
        if (filterType !== 'ALL' && evt.eventType !== filterType) return false;
        if (!q) return true;
        return (
          evt.notes.toLowerCase().includes(q) ||
          evt.eventType.toLowerCase().includes(q) ||
          evt.tcpFlags.toLowerCase().includes(q) ||
          evt.checksumHex.toLowerCase().includes(q) ||
          String(evt.seqNum ?? '').includes(q) ||
          String(evt.ackNum ?? '').includes(q)
        );
      });
  }, [result.events, filterType, query]);

  if (uiMode === 'nextgen') {
    return (
      <div className="bg-white border border-[#E2E6ED] rounded-[10px] overflow-hidden flex flex-col">
        <div className="p-4 bg-[#F6F7F9] border-b border-[#E2E6ED] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-[#566178] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search notes, flags, seq, checksum…"
                aria-label="Search event log"
                className="w-full pl-9 pr-3 py-2 rounded-[6px] border border-[#E2E6ED] bg-white text-xs text-[#0F1F3D]"
              />
            </div>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as 'ALL' | EventType)}
              aria-label="Filter by event type"
              className="rounded-[6px] border border-[#E2E6ED] bg-white px-3 py-2 text-xs font-mono text-[#0F1F3D]"
            >
              {EVENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <span className="text-xs font-mono text-[#566178]">
              {filtered.length} / {result.events.length} events
            </span>
          </div>

          <button
            type="button"
            onClick={() => exportEventsAsCsv(result)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[6px] border border-[#E2E6ED] bg-white hover:bg-[#ECEFF4] text-xs font-semibold text-[#0F1F3D] cursor-pointer transition-colors duration-150"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Export CSV
          </button>
        </div>

        <div className="overflow-auto max-h-[640px]">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[#0F1F3D] text-white text-xs font-mono z-10">
              <tr>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Time (ms)</th>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Event Type</th>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Protocol</th>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Seg / Seq / Ack</th>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Flags</th>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Checksum</th>
                <th className="px-3 py-3 font-semibold">Explanation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6ED]">
              {filtered.map(({ evt, idx }) => {
                const isCurrent = idx === currentEventIndex;
                return (
                  <tr
                    key={evt.id}
                    onClick={() => onJumpToEvent(idx, evt)}
                    className={`cursor-pointer transition-colors duration-150 ${
                      isCurrent ? 'bg-[#EEF2FE]' : 'hover:bg-[#F6F7F9]'
                    }`}
                  >
                    <td className="px-3 py-2.5 font-mono font-semibold text-[#0F1F3D] whitespace-nowrap">
                      {evt.simTimeMs.toFixed(1)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-[6px] border text-xs font-mono font-semibold ${ngBadgeForEvent(evt.eventType)}`}
                      >
                        {evt.eventType}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[#566178] whitespace-nowrap">
                      {evt.protocol}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[#0F1F3D] whitespace-nowrap">
                      {evt.segmentIndex !== null ? `#${evt.segmentIndex}` : '—'}
                      {' / '}
                      <span className="text-[#2F5BEA] font-semibold">{evt.seqNum !== null ? `S:${evt.seqNum}` : '—'}</span>
                      {' / '}
                      <span className="text-[#0A685D] font-semibold">{evt.ackNum !== null ? `A:${evt.ackNum}` : '—'}</span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[#0F1F3D] whitespace-nowrap">
                      {evt.tcpFlags || '—'}
                    </td>
                    <td className="px-3 py-2.5 font-mono whitespace-nowrap">
                      {evt.checksumHex === '—' || evt.checksumHex === 'NONE' ? (
                        <span className="text-[#566178]">{evt.checksumHex}</span>
                      ) : evt.checksumValid ? (
                        <span className="inline-flex items-center gap-1 text-[#0A685D] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> {evt.checksumHex}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#9E1F35] font-semibold">
                          <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" /> {evt.checksumHex}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-[#0F1F3D] min-w-[260px]">
                      {evt.notes}
                      {evt.cwnd !== null && (
                        <span className="ml-2 text-xs font-mono text-[#1E3A8A] bg-[#EEF2FE] px-1.5 py-0.5 rounded-[6px] border border-[#C7D7FE]">
                          cwnd={evt.cwnd} ssth={evt.ssthresh} rwnd={evt.rwnd}B
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <div className="text-sm font-semibold text-[#0F1F3D]">No matching events</div>
                    <p className="text-xs text-[#566178] mt-1">
                      Adjust your search text or event-type filter to view simulation records.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setFilterType('ALL');
                        setQuery('');
                      }}
                      className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] border border-[#E2E6ED] bg-[#F6F7F9] hover:bg-white text-xs font-semibold text-[#0F1F3D] cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      Clear filters
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Legacy / Classic Mode (100% preserved)
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden flex flex-col">
      <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search notes, flags, seq, checksum..."
              className="w-full pl-8 pr-3 py-1.5 rounded border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as 'ALL' | EventType)}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-700"
          >
            {EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <span className="text-[11px] font-mono text-slate-500">
            Showing {filtered.length} / {result.events.length} events
          </span>
        </div>

        <button
          type="button"
          onClick={() => exportEventsAsCsv(result)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </button>
      </div>

      <div className="overflow-auto max-h-[620px]">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="sticky top-0 bg-slate-900 text-slate-100 text-[10px] uppercase tracking-wider font-mono z-10">
            <tr>
              <th className="px-3 py-2.5 font-semibold">Time (ms)</th>
              <th className="px-3 py-2.5 font-semibold">Event Type</th>
              <th className="px-3 py-2.5 font-semibold">Protocol</th>
              <th className="px-3 py-2.5 font-semibold">Seg / Seq / Ack</th>
              <th className="px-3 py-2.5 font-semibold">Flags</th>
              <th className="px-3 py-2.5 font-semibold">Checksum</th>
              <th className="px-3 py-2.5 font-semibold">Explanation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.map(({ evt, idx }) => {
              const isCurrent = idx === currentEventIndex;
              return (
                <tr
                  key={evt.id}
                  onClick={() => onJumpToEvent(idx, evt)}
                  className={`cursor-pointer transition-colors ${
                    isCurrent ? 'bg-blue-50/90' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="px-3 py-2 font-mono text-[11px] font-semibold text-slate-900 whitespace-nowrap">
                    {evt.simTimeMs.toFixed(1)}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-mono font-semibold ${badgeForEvent(evt.eventType)}`}
                    >
                      {evt.eventType}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                    {evt.protocol}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-800 whitespace-nowrap">
                    {evt.segmentIndex !== null ? `#${evt.segmentIndex}` : '—'}
                    {' / '}
                    <span className="text-blue-700">{evt.seqNum !== null ? `S:${evt.seqNum}` : '—'}</span>
                    {' / '}
                    <span className="text-emerald-700">{evt.ackNum !== null ? `A:${evt.ackNum}` : '—'}</span>
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                    {evt.tcpFlags || '—'}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">
                    {evt.checksumHex === '—' || evt.checksumHex === 'NONE' ? (
                      <span className="text-slate-400">{evt.checksumHex}</span>
                    ) : evt.checksumValid ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="w-3 h-3" /> {evt.checksumHex}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-orange-700 font-semibold">
                        <ShieldAlert className="w-3 h-3" /> {evt.checksumHex}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-[11px] text-slate-700 min-w-[260px]">
                    {evt.notes}
                    {evt.cwnd !== null && (
                      <span className="ml-2 text-[10px] font-mono text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200">
                        cwnd={evt.cwnd} ssth={evt.ssthresh} rwnd={evt.rwnd}B
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400 text-xs">
                  No events match the current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
