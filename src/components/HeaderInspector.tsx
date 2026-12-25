import { CheckCircle2, FileCode2, ShieldAlert, X } from 'lucide-react';
import type { FlightPacket } from '../engine/types.ts';

interface HeaderInspectorProps {
  flight: FlightPacket | null;
  onClose?: () => void;
}

export function HeaderInspector({ flight, onClose }: HeaderInspectorProps) {
  if (!flight) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs h-full flex flex-col items-center justify-center text-center min-h-[220px]">
        <FileCode2 className="w-8 h-8 text-slate-300 mb-2" />
        <div className="text-xs font-semibold text-slate-700">Packet Header Inspector</div>
        <p className="text-[11px] text-slate-500 mt-1 max-w-[240px]">
          Click any arrow in the Packet Ladder or any row in the Event Log to inspect header fields, flags, checksum verification, and window metrics.
        </p>
      </div>
    );
  }

  const h = flight.header;
  const isUdp = h.protocol === 'UDP';
  const isTcp = h.protocol === 'TCP';

  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden flex flex-col">
      <div className="bg-slate-900 text-white px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileCode2 className="w-4 h-4 text-blue-400 shrink-0" />
          <span className="text-xs font-semibold truncate">{h.protocol} Header Inspector</span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
            {flight.label}
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
            title="Clear selection"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-3.5 space-y-3 text-xs">
        {/* Status badge row */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
              flight.outcome === 'DELIVERED'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : flight.outcome === 'CORRUPTED'
                ? 'bg-orange-50 border-orange-200 text-orange-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {flight.outcome}
          </span>
          {flight.isRetransmit && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-amber-50 border border-amber-200 text-amber-800">
              RETRANSMIT
            </span>
          )}
          {flight.isDuplicate && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-violet-50 border border-violet-200 text-violet-800">
              DUPLICATE
            </span>
          )}
          <span className="ml-auto text-[10px] font-mono text-slate-500">
            t={flight.sendTimeMs.toFixed(1)}→{flight.arriveTimeMs.toFixed(1)} ms
          </span>
        </div>

        {/* Classic packet header wire grid */}
        <div className="border border-slate-300 rounded overflow-hidden font-mono text-[11px]">
          <div className="grid grid-cols-2 divide-x divide-slate-300 border-b border-slate-300 bg-slate-50">
            <HeaderCell label="Source Port (16b)" value={String(h.srcPort)} />
            <HeaderCell label="Destination Port (16b)" value={`${h.dstPort} (${h.socketName})`} />
          </div>

          {!isUdp && (
            <div className="grid grid-cols-2 divide-x divide-slate-300 border-b border-slate-300">
              <HeaderCell label="Sequence Number (Seq #)" value={h.seqNum !== null ? String(h.seqNum) : '—'} />
              <HeaderCell label="Acknowledgment # (Ack #)" value={h.ackNum !== null ? String(h.ackNum) : '—'} />
            </div>
          )}

          <div className="grid grid-cols-2 divide-x divide-slate-300 border-b border-slate-300 bg-slate-50">
            <HeaderCell label="Flags" value={h.flags || '—'} accent="blue" />
            <HeaderCell
              label={isUdp ? 'UDP Length (hdr+data)' : 'Length / Payload'}
              value={isUdp ? `${h.lengthBytes} B` : `${h.payloadLength} B (total ${h.lengthBytes} B)`}
            />
          </div>

          {isTcp && (
            <div className="grid grid-cols-3 divide-x divide-slate-300 border-b border-slate-300">
              <HeaderCell label="rwnd" value={h.rwndBytes !== null ? `${h.rwndBytes} B` : '—'} />
              <HeaderCell label="cwnd" value={h.cwndMss !== null ? `${h.cwndMss} MSS` : '—'} />
              <HeaderCell label="ssthresh" value={h.ssthreshMss !== null ? `${h.ssthreshMss} MSS` : '—'} />
            </div>
          )}

          {/* Checksum verification block */}
          <div
            className={`p-2.5 flex items-center justify-between gap-2 ${
              h.checksumValid ? 'bg-emerald-50/70' : 'bg-orange-50'
            }`}
          >
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">
                16-bit 1's-Complement Checksum
              </div>
              <div className="font-bold text-slate-900 mt-0.5">
                Sent: {h.checksumSentHex}
                <span className="text-slate-400 font-normal mx-1.5">|</span>
                Calc: <span className={h.checksumValid ? 'text-emerald-700' : 'text-orange-700'}>{h.checksumComputedHex}</span>
              </div>
            </div>
            {h.checksumValid ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 shrink-0">
                <CheckCircle2 className="w-4 h-4" /> VALID
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-orange-700 shrink-0">
                <ShieldAlert className="w-4 h-4" /> MISMATCH
              </span>
            )}
          </div>
        </div>

        {/* Payload preview */}
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
            Payload Preview ({h.payloadLength} bytes)
          </div>
          <div className="rounded bg-slate-900 text-slate-100 p-2 text-[11px] font-mono break-all">
            {h.payloadPreview || '(Control frame — no payload)'}
          </div>
        </div>
      </div>
    </div>
  );
}

function HeaderCell({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: 'blue';
}) {
  return (
    <div className="p-2">
      <div className="text-[9px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className={`font-semibold mt-0.5 truncate ${accent === 'blue' ? 'text-blue-700' : 'text-slate-900'}`}>
        {value}
      </div>
    </div>
  );
}
