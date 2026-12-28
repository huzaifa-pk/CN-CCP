import { CheckCircle2, FileCode2, ShieldAlert, X } from 'lucide-react';
import type { FlightPacket } from '../engine/types.ts';
import type { UiMode } from './Header.tsx';

interface HeaderInspectorProps {
  flight: FlightPacket | null;
  onClose?: () => void;
  uiMode?: UiMode;
}

export function HeaderInspector({ flight, onClose, uiMode = 'legacy' }: HeaderInspectorProps) {
  if (uiMode === 'nextgen') {
    if (!flight) {
      return (
        <div className="bg-white border border-[#E2E6ED] rounded-[10px] p-6 h-full flex flex-col items-center justify-center text-center min-h-[240px]">
          <FileCode2 className="w-8 h-8 text-[#9AA5B8] mb-2" aria-hidden="true" />
          <div className="text-sm font-bold text-[#0F1F3D]">Packet Header Inspector</div>
          <p className="text-xs text-[#566178] mt-1.5 max-w-[260px]">
            Select any packet capsule in Live Packet Transit, any arrow in the Packet Ladder, or any row in the Event Log to inspect header fields and checksum math.
          </p>
        </div>
      );
    }

    const h = flight.header;
    const isUdp = h.protocol === 'UDP';
    const isTcp = h.protocol === 'TCP';

    return (
      <div className="bg-white border border-[#E2E6ED] rounded-[10px] overflow-hidden flex flex-col">
        <div className="bg-[#0F1F3D] text-white px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FileCode2 className="w-4 h-4 text-[#7C9BFF] shrink-0" aria-hidden="true" />
            <span className="text-xs font-bold truncate">{h.protocol} Header Inspector</span>
            <span className="text-xs font-mono px-2 py-0.5 rounded-[6px] bg-white/10 text-[#E2E8F0] shrink-0">
              {flight.label}
            </span>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-[6px] text-[#CBD5E1] hover:text-white hover:bg-white/10 cursor-pointer"
              title="Clear selection"
              aria-label="Clear selected packet"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-xs font-mono font-semibold border ${
                flight.outcome === 'DELIVERED'
                  ? 'bg-[#E9F6F4] border-[#A8DBD5] text-[#0A685D]'
                  : flight.outcome === 'CORRUPTED'
                  ? 'bg-[#FDF5E6] border-[#EBD19E] text-[#7D4D09]'
                  : 'bg-[#FDEEEF] border-[#F2B8C2] text-[#9E1F35]'
              }`}
            >
              {flight.outcome}
            </span>
            {flight.isRetransmit && (
              <span className="px-2 py-0.5 rounded-[6px] text-xs font-mono font-semibold bg-[#FDF5E6] border border-[#EBD19E] text-[#7D4D09]">
                RETRANSMIT
              </span>
            )}
            {flight.isDuplicate && (
              <span className="px-2 py-0.5 rounded-[6px] text-xs font-mono font-semibold bg-[#EEF2FE] border border-[#C7D7FE] text-[#1E3A8A]">
                DUPLICATE
              </span>
            )}
            <span className="ml-auto text-xs font-mono text-[#566178]">
              {flight.sendTimeMs.toFixed(1)}→{flight.arriveTimeMs.toFixed(1)} ms
            </span>
          </div>

          <div className="border border-[#E2E6ED] rounded-[8px] overflow-hidden font-mono text-xs">
            <div className="grid grid-cols-2 divide-x divide-[#E2E6ED] border-b border-[#E2E6ED] bg-[#F6F7F9]">
              <NgHeaderCell label="Source Port" value={String(h.srcPort)} />
              <NgHeaderCell label="Dest Port" value={`${h.dstPort} (${h.socketName})`} />
            </div>

            {!isUdp && (
              <div className="grid grid-cols-2 divide-x divide-[#E2E6ED] border-b border-[#E2E6ED] bg-white">
                <NgHeaderCell label="Seq #" value={h.seqNum !== null ? String(h.seqNum) : '—'} />
                <NgHeaderCell label="Ack #" value={h.ackNum !== null ? String(h.ackNum) : '—'} />
              </div>
            )}

            <div className="grid grid-cols-2 divide-x divide-[#E2E6ED] border-b border-[#E2E6ED] bg-[#F6F7F9]">
              <NgHeaderCell label="Flags" value={h.flags || '—'} accent />
              <NgHeaderCell
                label={isUdp ? 'UDP Length' : 'Payload / Total'}
                value={isUdp ? `${h.lengthBytes} B` : `${h.payloadLength} B / ${h.lengthBytes} B`}
              />
            </div>

            {isTcp && (
              <div className="grid grid-cols-3 divide-x divide-[#E2E6ED] border-b border-[#E2E6ED] bg-white">
                <NgHeaderCell label="rwnd" value={h.rwndBytes !== null ? `${h.rwndBytes} B` : '—'} />
                <NgHeaderCell label="cwnd" value={h.cwndMss !== null ? `${h.cwndMss} MSS` : '—'} />
                <NgHeaderCell label="ssthresh" value={h.ssthreshMss !== null ? `${h.ssthreshMss}` : '—'} />
              </div>
            )}

            <div
              className={`p-3 flex items-center justify-between gap-2 ${
                h.checksumValid ? 'bg-[#E9F6F4] text-[#0A685D]' : 'bg-[#FDEEEF] text-[#9E1F35]'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs uppercase tracking-wide opacity-80">16-bit Checksum</div>
                <div className="font-bold mt-0.5 truncate">
                  {h.checksumSentHex} → {h.checksumComputedHex}
                </div>
              </div>
              {h.checksumValid ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold shrink-0">
                  <CheckCircle2 className="w-4 h-4 text-[#0F8F80]" aria-hidden="true" /> VALID
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-bold shrink-0">
                  <ShieldAlert className="w-4 h-4 text-[#C9364F]" aria-hidden="true" /> MISMATCH
                </span>
              )}
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-[#566178] mb-1.5">
              Payload Preview ({h.payloadLength} B)
            </div>
            <div className="rounded-[8px] bg-[#0F1F3D] text-[#F1F5F9] p-3 text-xs font-mono break-all">
              {h.payloadPreview || '(Control frame — no payload)'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Legacy / Classic Mode (100% preserved)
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

function NgHeaderCell({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="p-2.5 min-w-0">
      <div className="text-xs text-[#566178]">{label}</div>
      <div className={`font-semibold mt-0.5 truncate ${accent ? 'text-[#2F5BEA]' : 'text-[#0F1F3D]'}`}>
        {value}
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
