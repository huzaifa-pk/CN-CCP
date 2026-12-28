import { AlertTriangle, Clock, ShieldCheck } from 'lucide-react';
import type {
  ProtocolId,
  SegmentState,
  SimulationMetrics,
  TimelineSnapshot,
} from '../engine/types.ts';
import type { UiMode } from './Header.tsx';

interface TelemetryStripProps {
  protocol: ProtocolId;
  totalSegments: number;
  snapshot: TimelineSnapshot | null;
  metrics: SimulationMetrics;
  uiMode?: UiMode;
}

const STATE_STYLE: Record<SegmentState, { bg: string; border: string; text: string; short: string }> = {
  QUEUED: { bg: 'bg-slate-100', border: 'border-slate-300', text: 'text-slate-600', short: 'Q' },
  IN_FLIGHT: { bg: 'bg-blue-100', border: 'border-blue-500', text: 'text-blue-900', short: 'TX' },
  ACKED: { bg: 'bg-emerald-100', border: 'border-emerald-500', text: 'text-emerald-900', short: 'ACK' },
  DELIVERED: { bg: 'bg-emerald-100', border: 'border-emerald-500', text: 'text-emerald-900', short: 'OK' },
  BUFFERED_OOO: { bg: 'bg-violet-100', border: 'border-violet-500', text: 'text-violet-900', short: 'BUF' },
  LOST_OR_CORRUPT: { bg: 'bg-rose-100', border: 'border-rose-500', text: 'text-rose-900', short: 'ERR' },
};

const NG_STATE_STYLE: Record<SegmentState, { bg: string; border: string; text: string; short: string }> = {
  QUEUED: { bg: 'bg-[#F6F7F9]', border: 'border-[#E2E6ED]', text: 'text-[#566178]', short: 'Q' },
  IN_FLIGHT: { bg: 'bg-[#EEF2FE]', border: 'border-[#2F5BEA]', text: 'text-[#1E3A8A]', short: 'TX' },
  ACKED: { bg: 'bg-[#E9F6F4]', border: 'border-[#0F8F80]', text: 'text-[#0A685D]', short: 'ACK' },
  DELIVERED: { bg: 'bg-[#E9F6F4]', border: 'border-[#0F8F80]', text: 'text-[#0A685D]', short: 'OK' },
  BUFFERED_OOO: { bg: 'bg-[#FDF5E6]', border: 'border-[#A86A12]', text: 'text-[#7D4D09]', short: 'BUF' },
  LOST_OR_CORRUPT: { bg: 'bg-[#FDEEEF]', border: 'border-[#C9364F]', text: 'text-[#9E1F35]', short: 'ERR' },
};

export function TelemetryStrip({
  protocol,
  totalSegments,
  snapshot,
  metrics,
  uiMode = 'legacy',
}: TelemetryStripProps) {
  const isTcp = protocol === 'TCP';
  const isPipelined = protocol === 'GBN' || protocol === 'SR' || protocol === 'TCP';
  const segStates: SegmentState[] = snapshot?.segmentStates ?? Array.from({ length: totalSegments }, () => 'QUEUED');
  const sendBase = snapshot?.sendBase ?? 0;
  const nextSeq = snapshot?.nextSeqNum ?? 0;
  const winSize = snapshot?.windowSize ?? 1;
  const winEnd = Math.min(totalSegments - 1, sendBase + winSize - 1);
  const rcvBase = snapshot?.rcvBase ?? 0;
  const rcvEnd = Math.min(totalSegments - 1, rcvBase + winSize - 1);

  if (uiMode === 'nextgen') {
    return (
      <div className="bg-white border border-[#E2E6ED] rounded-[10px] overflow-hidden">
        {metrics.flawDetected && metrics.flawNote && (
          <div className="px-4 py-2.5 bg-[#FDF5E6] border-b border-[#EBD19E] flex items-start gap-2 text-xs text-[#7D4D09]">
            <AlertTriangle className="w-4 h-4 text-[#A86A12] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <span className="font-semibold">Protocol Limitation Demonstrated: </span>
              <span>{metrics.flawNote}</span>
            </div>
          </div>
        )}

        <div className="p-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
            <NgGaugeCard
              label="Delivery"
              value={`${metrics.deliveredSegments}/${metrics.totalSegments}`}
              sub={`${metrics.deliveryRatioPct}%`}
              tone={metrics.deliveryStatus === 'DELIVERED' ? 'delivered' : 'timeout'}
            />
            <NgGaugeCard
              label="Retransmits"
              value={String(metrics.retransmissionCount)}
              sub={`${metrics.timeoutCount} timeouts`}
              tone={metrics.retransmissionCount > 0 ? 'timeout' : 'neutral'}
            />
            {isTcp ? (
              <>
                <NgGaugeCard
                  label="cwnd (MSS)"
                  value={snapshot?.cwndMss !== null && snapshot?.cwndMss !== undefined ? snapshot.cwndMss.toFixed(2) : '1.00'}
                  sub={`ssthresh=${snapshot?.ssthreshMss ?? '—'}`}
                  tone="primary"
                />
                <NgGaugeCard
                  label="rwnd (Flow)"
                  value={snapshot?.rwndBytes !== null && snapshot?.rwndBytes !== undefined ? `${snapshot.rwndBytes} B` : '—'}
                  sub={`${snapshot?.rwndMss?.toFixed(1) ?? '—'} MSS`}
                  tone="neutral"
                />
                <NgGaugeCard
                  label="Eff. Window"
                  value={`${snapshot?.effectiveWindowMss?.toFixed(1) ?? '1.0'} MSS`}
                  sub="min(cwnd, rwnd)"
                  tone="delivered"
                />
                <NgGaugeCard
                  label="TCP State"
                  value={snapshot?.tcpState ?? 'CLOSED'}
                  sub={snapshot?.congestionPhase === 'N/A' ? '—' : (snapshot?.congestionPhase ?? 'SLOW_START').replace('_', ' ')}
                  tone="neutral"
                  monoSmall
                />
              </>
            ) : (
              <>
                <NgGaugeCard
                  label="Send Window"
                  value={`[${sendBase}..${Math.max(sendBase, winEnd)}]`}
                  sub={`W = ${winSize} · next=${nextSeq}`}
                  tone="primary"
                />
                <NgGaugeCard
                  label="Recv Base"
                  value={`#${rcvBase}`}
                  sub={protocol === 'SR' ? `buf [${rcvBase}..${Math.max(rcvBase, rcvEnd)}]` : 'in-order only'}
                  tone="neutral"
                />
                <NgGaugeCard
                  label="Timeouts"
                  value={String(metrics.timeoutCount)}
                  sub={`${snapshot?.activeTimers.length ?? 0} active`}
                  tone={snapshot && snapshot.activeTimers.length > 0 ? 'timeout' : 'neutral'}
                />
                <NgGaugeCard
                  label="Integrity"
                  value={metrics.integrityMatch ? 'EXACT' : 'LOSS'}
                  sub={metrics.integrityMatch ? 'Verified' : `${metrics.droppedLossCount + metrics.droppedCorruptCount} drops`}
                  tone={metrics.integrityMatch ? 'delivered' : 'loss'}
                />
              </>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[#0F1F3D]">
                  {isPipelined ? 'Sliding Window Array' : 'Packet Sequence State Array'}
                </span>
                {isPipelined && (
                  <span className="font-mono text-xs px-2 py-0.5 rounded-[6px] bg-[#EEF2FE] text-[#1E3A8A] border border-[#C7D7FE]">
                    base={sendBase} · next={nextSeq} · N={winSize}
                  </span>
                )}
                {protocol === 'SR' && (
                  <span className="font-mono text-xs px-2 py-0.5 rounded-[6px] bg-[#FDF5E6] text-[#7D4D09] border border-[#EBD19E]">
                    rcv_base={rcvBase} · [{rcvBase}..{Math.max(rcvBase, rcvEnd)}]
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-[#566178]">
                <LegendDot className="bg-[#0F8F80]" label="Acked" />
                <LegendDot className="bg-[#2F5BEA]" label="In-Flight" />
                <LegendDot className="bg-[#A86A12]" label="Buffered OOO" />
                <LegendDot className="bg-[#C9364F]" label="Loss / Corrupt" />
                <LegendDot className="bg-[#CBD5E1]" label="Queued" />
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 pt-1">
              {segStates.map((st, idx) => {
                const s = NG_STATE_STYLE[st];
                const inSendWindow = isPipelined && idx >= sendBase && idx <= winEnd && sendBase < totalSegments;
                const isBase = idx === sendBase && sendBase < totalSegments;
                const inRcvWindow = protocol === 'SR' && idx >= rcvBase && idx <= rcvEnd && rcvBase < totalSegments;

                return (
                  <div key={idx} className="relative flex flex-col items-center shrink-0">
                    {isBase ? (
                      <span className="text-xs font-mono font-bold text-[#2F5BEA] leading-none mb-1">
                        base
                      </span>
                    ) : (
                      <span className="text-xs leading-none mb-1 invisible" aria-hidden="true">.</span>
                    )}

                    <div
                      className={`w-11 h-11 rounded-[6px] border flex flex-col items-center justify-center font-mono transition-colors duration-150 ${s.bg} ${s.border} ${s.text} ${
                        inSendWindow ? 'ring-2 ring-[#2F5BEA]/35 ring-offset-1' : ''
                      }`}
                      title={`Segment #${idx}: ${st}`}
                    >
                      <span className="text-xs font-bold leading-none">#{idx}</span>
                      <span className="text-xs font-medium leading-none mt-0.5">{s.short}</span>
                    </div>

                    <div className="h-2 w-full flex items-center justify-center mt-1">
                      {inSendWindow && <div className="w-full h-1 rounded-full bg-[#2F5BEA]" title="Sender Window" />}
                      {!inSendWindow && inRcvWindow && (
                        <div className="w-full h-1 rounded-full bg-[#A86A12]" title="Receiver Window" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E2E6ED] text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="flex items-center gap-1.5 font-semibold text-[#0F1F3D]">
                <Clock className="w-4 h-4 text-[#566178]" aria-hidden="true" /> Active Timers:
              </span>
              {snapshot && snapshot.activeTimers.length > 0 ? (
                snapshot.activeTimers.map((tmr) => {
                  const elapsed = Math.max(0, snapshot.simTimeMs - tmr.startedAtMs);
                  const duration = Math.max(1, tmr.expiresAtMs - tmr.startedAtMs);
                  const pct = Math.min(100, Math.round((elapsed / duration) * 100));
                  return (
                    <span
                      key={tmr.id}
                      className="inline-flex items-center gap-2 px-2.5 py-1 rounded-[6px] bg-[#FDF5E6] border border-[#EBD19E] text-[#7D4D09] font-mono text-xs"
                    >
                      <span className="font-semibold">{tmr.label}</span>
                      <span className="w-12 h-1.5 bg-[#EBD19E] rounded-full overflow-hidden">
                        <span className="block h-full bg-[#A86A12]" style={{ width: `${pct}%` }} />
                      </span>
                      <span>{tmr.expiresAtMs.toFixed(0)}ms</span>
                    </span>
                  );
                })
              ) : (
                <span className="text-[#566178] font-mono text-xs">None running</span>
              )}
            </div>

            <div className="flex items-center gap-1.5 font-mono text-xs text-[#566178]">
              <ShieldCheck className="w-4 h-4 text-[#0F8F80]" aria-hidden="true" />
              <span>
                RcvBuf: <strong className="text-[#0F1F3D]">{snapshot?.rcvBufferUsedSegments ?? 0}/{snapshot?.rcvBufferCapacity ?? 8}</strong> segs
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Legacy / Classic Mode (100% preserved)
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
      {metrics.flawDetected && metrics.flawNote && (
        <div className="px-3.5 py-2 bg-amber-50 border-b border-amber-200 flex items-start gap-2 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Protocol Limitation Demonstrated: </span>
            <span>{metrics.flawNote}</span>
          </div>
        </div>
      )}

      <div className="p-3.5 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
          <GaugeCard
            label="Delivery"
            value={`${metrics.deliveredSegments}/${metrics.totalSegments}`}
            sub={`${metrics.deliveryRatioPct}%`}
            tone={metrics.deliveryStatus === 'DELIVERED' ? 'emerald' : 'amber'}
          />
          <GaugeCard
            label="Retransmits"
            value={String(metrics.retransmissionCount)}
            sub={`${metrics.timeoutCount} timeouts`}
            tone={metrics.retransmissionCount > 0 ? 'amber' : 'slate'}
          />
          {isTcp ? (
            <>
              <GaugeCard
                label="cwnd (MSS)"
                value={snapshot?.cwndMss !== null && snapshot?.cwndMss !== undefined ? snapshot.cwndMss.toFixed(2) : '1.00'}
                sub={`ssthresh=${snapshot?.ssthreshMss ?? '—'}`}
                tone="blue"
              />
              <GaugeCard
                label="rwnd (Flow)"
                value={snapshot?.rwndBytes !== null && snapshot?.rwndBytes !== undefined ? `${snapshot.rwndBytes} B` : '—'}
                sub={`${snapshot?.rwndMss?.toFixed(1) ?? '—'} MSS`}
                tone="indigo"
              />
              <GaugeCard
                label="Eff. Window"
                value={`${snapshot?.effectiveWindowMss?.toFixed(1) ?? '1.0'} MSS`}
                sub="min(cwnd, rwnd)"
                tone="emerald"
              />
              <GaugeCard
                label="TCP State"
                value={snapshot?.tcpState ?? 'CLOSED'}
                sub={snapshot?.congestionPhase === 'N/A' ? '—' : (snapshot?.congestionPhase ?? 'SLOW_START').replace('_', ' ')}
                tone="slate"
                monoSmall
              />
            </>
          ) : (
            <>
              <GaugeCard
                label="Send Window"
                value={`[${sendBase}..${Math.max(sendBase, winEnd)}]`}
                sub={`W = ${winSize} · next=${nextSeq}`}
                tone="blue"
              />
              <GaugeCard
                label="Recv Base"
                value={`#${rcvBase}`}
                sub={protocol === 'SR' ? `buf [${rcvBase}..${Math.max(rcvBase, rcvEnd)}]` : 'in-order only'}
                tone="indigo"
              />
              <GaugeCard
                label="Timeouts"
                value={String(metrics.timeoutCount)}
                sub={`${snapshot?.activeTimers.length ?? 0} active`}
                tone={snapshot && snapshot.activeTimers.length > 0 ? 'amber' : 'slate'}
              />
              <GaugeCard
                label="Integrity"
                value={metrics.integrityMatch ? 'EXACT' : 'LOSS'}
                sub={metrics.integrityMatch ? 'Verified' : `${metrics.droppedLossCount + metrics.droppedCorruptCount} drops`}
                tone={metrics.integrityMatch ? 'emerald' : 'rose'}
              />
            </>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-700">
                {isPipelined ? 'Sliding Window Array' : 'Packet Sequence State Array'}
              </span>
              {isPipelined && (
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                  base={sendBase} · nextseqnum={nextSeq} · N={winSize}
                </span>
              )}
              {protocol === 'SR' && (
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-violet-50 text-violet-800 border border-violet-200">
                  rcv_base={rcvBase} · [rcv_base..{Math.max(rcvBase, rcvEnd)}]
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
              <LegendDot className="bg-emerald-400" label="Acked/Delivered" />
              <LegendDot className="bg-blue-500" label="In-Flight" />
              <LegendDot className="bg-violet-500" label="Buffered OOO" />
              <LegendDot className="bg-rose-500" label="Lost/Corrupt" />
              <LegendDot className="bg-slate-300" label="Queued" />
            </div>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-1.5 pt-1">
            {segStates.map((st, idx) => {
              const s = STATE_STYLE[st];
              const inSendWindow = isPipelined && idx >= sendBase && idx <= winEnd && sendBase < totalSegments;
              const isBase = idx === sendBase && sendBase < totalSegments;
              const inRcvWindow = protocol === 'SR' && idx >= rcvBase && idx <= rcvEnd && rcvBase < totalSegments;

              return (
                <div key={idx} className="relative flex flex-col items-center shrink-0">
                  {isBase && (
                    <span className="text-[9px] font-mono font-bold text-blue-700 leading-none mb-0.5">
                      base
                    </span>
                  )}
                  {!isBase && <span className="text-[9px] leading-none mb-0.5 invisible">.</span>}

                  <div
                    className={`w-10 h-10 rounded border flex flex-col items-center justify-center font-mono transition-all ${s.bg} ${s.border} ${s.text} ${
                      inSendWindow ? 'ring-2 ring-blue-500/40 ring-offset-1' : ''
                    }`}
                    title={`Segment #${idx}: ${st}`}
                  >
                    <span className="text-[10px] font-bold leading-none">#{idx}</span>
                    <span className="text-[8px] font-semibold mt-0.5 opacity-80">{s.short}</span>
                  </div>

                  <div className="h-2 w-full flex items-center justify-center mt-0.5">
                    {inSendWindow && (
                      <div className="w-full h-1 rounded-full bg-blue-600" title="Sender Window" />
                    )}
                    {!inSendWindow && inRcvWindow && (
                      <div className="w-full h-1 rounded-full bg-violet-500" title="Receiver Window" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px]">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="flex items-center gap-1 font-semibold text-slate-600">
              <Clock className="w-3.5 h-3.5 text-slate-500" /> Active Timers:
            </span>
            {snapshot && snapshot.activeTimers.length > 0 ? (
              snapshot.activeTimers.map((tmr) => {
                const elapsed = Math.max(0, snapshot.simTimeMs - tmr.startedAtMs);
                const duration = Math.max(1, tmr.expiresAtMs - tmr.startedAtMs);
                const pct = Math.min(100, Math.round((elapsed / duration) * 100));
                return (
                  <span
                    key={tmr.id}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-mono text-[10px]"
                  >
                    <span className="font-semibold">{tmr.label}</span>
                    <span className="w-10 h-1.5 bg-amber-200 rounded-full overflow-hidden">
                      <span className="block h-full bg-amber-600" style={{ width: `${pct}%` }} />
                    </span>
                    <span>exp {tmr.expiresAtMs.toFixed(0)}ms</span>
                  </span>
                );
              })
            ) : (
              <span className="text-slate-400 font-mono text-[10px]">None running</span>
            )}
          </div>

          <div className="flex items-center gap-2 font-mono text-[10px] text-slate-600">
            <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
            <span>
              RcvBuf: {snapshot?.rcvBufferUsedSegments ?? 0}/{snapshot?.rcvBufferCapacity ?? 8} segs
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function NgGaugeCard({
  label,
  value,
  sub,
  tone,
  monoSmall,
}: {
  label: string;
  value: string;
  sub: string;
  tone: 'delivered' | 'timeout' | 'loss' | 'primary' | 'neutral';
  monoSmall?: boolean;
}) {
  const toneClasses = {
    delivered: 'border-[#A8DBD5] bg-[#E9F6F4] text-[#0A685D]',
    timeout: 'border-[#EBD19E] bg-[#FDF5E6] text-[#7D4D09]',
    loss: 'border-[#F2B8C2] bg-[#FDEEEF] text-[#9E1F35]',
    primary: 'border-[#C7D7FE] bg-[#EEF2FE] text-[#1E3A8A]',
    neutral: 'border-[#E2E6ED] bg-[#F6F7F9] text-[#0F1F3D]',
  }[tone];

  return (
    <div className={`rounded-[8px] border px-3 py-2.5 ${toneClasses}`}>
      <div className="text-xs font-semibold uppercase tracking-wide opacity-80">{label}</div>
      <div className={`font-mono font-bold leading-tight mt-0.5 truncate ${monoSmall ? 'text-xs' : 'text-sm'}`}>
        {value}
      </div>
      <div className="text-xs opacity-80 truncate mt-0.5">{sub}</div>
    </div>
  );
}

function GaugeCard({
  label,
  value,
  sub,
  tone,
  monoSmall,
}: {
  label: string;
  value: string;
  sub: string;
  tone: 'emerald' | 'amber' | 'blue' | 'indigo' | 'rose' | 'slate';
  monoSmall?: boolean;
}) {
  const toneClasses = {
    emerald: 'border-emerald-200 bg-emerald-50/50 text-emerald-900',
    amber: 'border-amber-200 bg-amber-50/50 text-amber-900',
    blue: 'border-blue-200 bg-blue-50/50 text-blue-900',
    indigo: 'border-indigo-200 bg-indigo-50/50 text-indigo-900',
    rose: 'border-rose-200 bg-rose-50/50 text-rose-900',
    slate: 'border-slate-200 bg-slate-50/70 text-slate-900',
  }[tone];

  return (
    <div className={`rounded-md border px-2.5 py-2 ${toneClasses}`}>
      <div className="text-[10px] font-semibold uppercase tracking-wider opacity-70">{label}</div>
      <div className={`font-mono font-bold leading-tight mt-0.5 truncate ${monoSmall ? 'text-xs' : 'text-sm'}`}>
        {value}
      </div>
      <div className="text-[10px] opacity-75 truncate mt-0.5">{sub}</div>
    </div>
  );
}

function LegendDot({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`w-2.5 h-2.5 rounded-[3px] ${className}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
