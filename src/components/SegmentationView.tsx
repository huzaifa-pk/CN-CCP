import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Cpu, Hash, Layers, ShieldAlert } from 'lucide-react';
import { computeChecksumSteps } from '../engine/checksum.ts';
import type { SimulationResult } from '../engine/types.ts';
import type { UiMode } from './Header.tsx';

interface SegmentationViewProps {
  result: SimulationResult;
  uiMode?: UiMode;
}

export function SegmentationView({ result, uiMode = 'legacy' }: SegmentationViewProps) {
  const [selectedSegIdx, setSelectedSegIdx] = useState(0);
  const seg = result.segments[Math.min(selectedSegIdx, Math.max(0, result.segments.length - 1))];

  const checksumBreakdown = useMemo(() => {
    if (!seg) return null;
    const header = new Uint8Array(8);
    header[0] = (seg.srcPort >>> 8) & 0xff;
    header[1] = seg.srcPort & 0xff;
    header[2] = (seg.dstPort >>> 8) & 0xff;
    header[3] = seg.dstPort & 0xff;
    header[4] = (seg.payloadLength >>> 8) & 0xff;
    header[5] = seg.payloadLength & 0xff;
    header[6] = (seg.index >>> 8) & 0xff;
    header[7] = seg.index & 0xff;
    const combined = new Uint8Array(header.length + seg.payloadBytes.length);
    combined.set(header, 0);
    combined.set(seg.payloadBytes, header.length);
    return computeChecksumSteps(combined);
  }, [seg]);

  if (uiMode === 'nextgen') {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-[var(--np-panel)] border border-[var(--np-border)] rounded-[10px] overflow-hidden">
            <div className="bg-[var(--np-shell)] text-[var(--np-text)] border-b border-[var(--np-border)] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold flex items-center gap-2">
                <Layers className="w-4 h-4 text-[var(--np-accent)]" aria-hidden="true" />
                Original Application Payload
              </span>
              <span className="text-xs font-mono text-[var(--np-muted)]">
                {result.originalPayloadBytes} B → {result.segments.length} segs (MSS {result.config.segmentSizeBytes} B)
              </span>
            </div>
            <div className="p-4">
              <pre className="text-xs font-mono bg-[var(--np-elevated)] border border-[var(--np-border)] rounded-[8px] p-3 max-h-40 overflow-auto whitespace-pre-wrap break-all text-[var(--np-text)]">
                {result.originalPayloadText}
              </pre>
            </div>
          </div>

          <div className="bg-[var(--np-panel)] border border-[var(--np-border)] rounded-[10px] overflow-hidden">
            <div className="bg-[var(--np-shell)] text-[var(--np-text)] border-b border-[var(--np-border)] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[var(--np-emerald)]" aria-hidden="true" />
                Receiver Reassembled Output
              </span>
              {result.metrics.integrityMatch ? (
                <span className="inline-flex items-center gap-1 text-xs font-mono font-bold px-2 py-0.5 rounded-[6px] bg-[var(--np-emerald-soft)] text-[var(--np-emerald)] border border-[var(--np-emerald)]/40">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> EXACT MATCH
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-mono font-bold px-2 py-0.5 rounded-[6px] bg-[var(--np-rose-soft)] text-[var(--np-rose)] border border-[var(--np-rose)]/40">
                  <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" /> INCOMPLETE / CORRUPT
                </span>
              )}
            </div>
            <div className="p-4">
              <pre className="text-xs font-mono bg-[var(--np-elevated)] border border-[var(--np-border)] rounded-[8px] p-3 max-h-40 overflow-auto whitespace-pre-wrap break-all text-[var(--np-text)]">
                {result.reassembledOutput || '(No bytes delivered)'}
              </pre>
            </div>
          </div>
        </div>

        <div className="bg-[var(--np-panel)] border border-[var(--np-border)] rounded-[10px] overflow-hidden">
          <div className="px-4 py-3 bg-[var(--np-shell)] border-b border-[var(--np-border)] flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-[var(--np-text)]">
              Receiver Demultiplexing &amp; Application Sockets
            </h3>
            <span className="text-xs font-mono text-[var(--np-muted)]">
              {result.config.multiSocketDemo
                ? 'Multi-Socket (8080 / 9090 / 53)'
                : `Single Socket (Port ${result.config.destinationPort})`}
            </span>
          </div>

          <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
            {result.socketDeliveries.map((sock) => (
              <div
                key={sock.port}
                className={`rounded-[10px] border p-3.5 ${
                  sock.complete
                    ? 'border-[var(--np-emerald)]/40 bg-[var(--np-emerald-soft)]'
                    : 'border-[var(--np-amber)]/40 bg-[var(--np-amber-soft)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[var(--np-text)]">{sock.socketName}</div>
                    <div className="text-xs font-mono text-[var(--np-muted)]">Port {sock.port}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-[6px] text-xs font-mono font-bold border bg-[var(--np-panel)] ${
                      sock.complete
                        ? 'text-[var(--np-emerald)] border-[var(--np-emerald)]/40'
                        : 'text-[var(--np-amber)] border-[var(--np-amber)]/40'
                    }`}
                  >
                    {sock.bytesDelivered}/{sock.expectedBytes} B
                  </span>
                </div>
                <div className="text-xs font-mono text-[var(--np-muted)] mt-2">
                  Segments: [{sock.segmentIndices.join(', ') || 'none'}]
                </div>
                <pre className="mt-2 p-2.5 rounded-[8px] bg-[var(--np-panel)] border border-[var(--np-border)] text-xs font-mono max-h-28 overflow-auto whitespace-pre-wrap break-all text-[var(--np-text)]">
                  {sock.reassembledText || '(No data routed to this socket)'}
                </pre>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="bg-[var(--np-panel)] border border-[var(--np-border)] rounded-[10px] overflow-hidden">
            <div className="px-4 py-3 bg-[var(--np-shell)] border-b border-[var(--np-border)] flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[var(--np-text)]">
                Segmented Chunks ({result.segments.length})
              </h3>
              <span className="text-xs text-[var(--np-muted)]">Click a chunk to inspect checksum</span>
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[400px] overflow-auto">
              {result.segments.map((s) => {
                const selected = s.index === seg?.index;
                return (
                  <button
                    key={s.index}
                    type="button"
                    onClick={() => setSelectedSegIdx(s.index)}
                    className={`text-left p-3 rounded-[8px] border transition-colors cursor-pointer ${
                      selected
                        ? 'border-[var(--np-accent)] bg-[var(--np-accent-soft)]'
                        : 'border-[var(--np-border)] bg-[var(--np-elevated)]/60 hover:bg-[var(--np-elevated)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-xs">
                      <span className="font-bold text-[var(--np-text)]">SEG #{s.index}</span>
                      <span className="px-1.5 py-0.5 rounded-[6px] bg-[var(--np-panel)] border border-[var(--np-border)] text-[var(--np-muted)]">
                        {s.payloadLength} B
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-xs font-mono text-[var(--np-muted)] mt-1">
                      <span>:{s.srcPort}</span>
                      <ArrowRight className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="text-[var(--np-cyan)] font-semibold truncate">:{s.dstPort} ({s.socketName})</span>
                    </div>
                    <div className="mt-1 text-xs font-mono text-[var(--np-emerald)] font-semibold">
                      Checksum: {s.checksumHex}
                    </div>
                    <div className="mt-1 text-xs font-mono text-[var(--np-muted)] truncate">
                      "{s.payloadText.replace(/\n/g, '↵')}"
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-[var(--np-panel)] border border-[var(--np-border)] rounded-[10px] overflow-hidden">
            <div className="bg-[var(--np-shell)] text-[var(--np-text)] border-b border-[var(--np-border)] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold flex items-center gap-2">
                <Hash className="w-4 h-4 text-[var(--np-amber)]" aria-hidden="true" />
                16-Bit 1's-Complement Checksum Math (Seg #{seg?.index ?? 0})
              </span>
              <span className="text-xs font-mono text-[var(--np-emerald)] font-bold">
                {checksumBreakdown?.checksumHex ?? '—'}
              </span>
            </div>
            {checksumBreakdown && (
              <div className="p-4 space-y-3">
                <div className="max-h-[260px] overflow-auto border border-[var(--np-border)] rounded-[8px]">
                  <table className="w-full text-left font-mono text-xs">
                    <thead className="sticky top-0 bg-[var(--np-shell)] text-[var(--np-muted)] border-b border-[var(--np-border)] z-10">
                      <tr>
                        <th className="px-2.5 py-2">Word #</th>
                        <th className="px-2.5 py-2">Bytes</th>
                        <th className="px-2.5 py-2">16-bit Hex</th>
                        <th className="px-2.5 py-2">Running Sum</th>
                        <th className="px-2.5 py-2">Carry</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--np-border)]">
                      {checksumBreakdown.words.map((w) => (
                        <tr key={w.wordIndex} className={w.carryWrapped ? 'bg-[var(--np-amber-soft)]' : ''}>
                          <td className="px-2.5 py-1.5 text-[var(--np-muted)]">
                            {w.wordIndex} {w.wordIndex < 4 ? '(hdr)' : '(data)'}
                          </td>
                          <td className="px-2.5 py-1.5 text-[var(--np-text)]">{w.bytePair}</td>
                          <td className="px-2.5 py-1.5 font-semibold text-[var(--np-cyan)]">{w.wordHex}</td>
                          <td className="px-2.5 py-1.5 font-semibold text-[var(--np-text)]">{w.runningSumHex}</td>
                          <td className="px-2.5 py-1.5 text-[var(--np-amber)] font-bold">
                            {w.carryWrapped ? '+1 wrap' : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                  <div className="p-2.5 rounded-[8px] bg-[var(--np-elevated)] border border-[var(--np-border)]">
                    <div className="text-[11px] text-[var(--np-muted)]">Folded Sum</div>
                    <div className="font-bold text-[var(--np-text)] mt-0.5">{checksumBreakdown.foldedSumHex}</div>
                  </div>
                  <div className="p-2.5 rounded-[8px] bg-[var(--np-accent-soft)] border border-[var(--np-accent)]/40">
                    <div className="text-[11px] text-[var(--np-accent)]">~Sum (Checksum)</div>
                    <div className="font-bold text-[var(--np-text)] mt-0.5">{checksumBreakdown.checksumHex}</div>
                  </div>
                  <div className="p-2.5 rounded-[8px] bg-[var(--np-emerald-soft)] border border-[var(--np-emerald)]/40">
                    <div className="text-[11px] text-[var(--np-emerald)]">Sum + Checksum</div>
                    <div className="font-bold text-[var(--np-emerald)] mt-0.5">{checksumBreakdown.verificationSumHex}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Legacy / Classic Mode (100% preserved)
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
          <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between">
            <span className="text-xs font-semibold flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-400" />
              Original Application Payload
            </span>
            <span className="text-[11px] font-mono text-slate-300">
              {result.originalPayloadBytes} B → {result.segments.length} segments (MSS {result.config.segmentSizeBytes} B)
            </span>
          </div>
          <div className="p-3.5">
            <pre className="text-[11px] font-mono bg-slate-50 border border-slate-200 rounded p-2.5 max-h-36 overflow-auto whitespace-pre-wrap break-all text-slate-800">
              {result.originalPayloadText}
            </pre>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
          <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between">
            <span className="text-xs font-semibold flex items-center gap-2">
              <Cpu className="w-4 h-4 text-emerald-400" />
              Receiver Reassembled Output
            </span>
            {result.metrics.integrityMatch ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
                <CheckCircle2 className="w-3 h-3" /> EXACT MATCH
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-400/30">
                <ShieldAlert className="w-3 h-3" /> INCOMPLETE / CORRUPT
              </span>
            )}
          </div>
          <div className="p-3.5">
            <pre className="text-[11px] font-mono bg-slate-50 border border-slate-200 rounded p-2.5 max-h-36 overflow-auto whitespace-pre-wrap break-all text-slate-800">
              {result.reassembledOutput || '(No bytes delivered)'}
            </pre>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-800">
            Receiver Demultiplexing &amp; Application Sockets
          </h3>
          <span className="text-[11px] font-mono text-slate-500">
            Mode: {result.config.multiSocketDemo ? 'Multi-Socket Multiplexed (8080 / 9090 / 53)' : `Single Socket (Port ${result.config.destinationPort})`}
          </span>
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          {result.socketDeliveries.map((sock) => (
            <div
              key={sock.port}
              className={`rounded-lg border p-3 ${
                sock.complete
                  ? 'border-emerald-200 bg-emerald-50/40'
                  : 'border-amber-200 bg-amber-50/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900">{sock.socketName}</div>
                  <div className="text-[10px] font-mono text-slate-500">Port {sock.port}</div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                    sock.complete
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                      : 'bg-amber-100 text-amber-800 border-amber-200'
                  }`}
                >
                  {sock.bytesDelivered}/{sock.expectedBytes} B
                </span>
              </div>
              <div className="text-[10px] font-mono text-slate-600 mt-2">
                Segments: [{sock.segmentIndices.join(', ') || 'none'}]
              </div>
              <pre className="mt-2 p-2 rounded bg-white border border-slate-200 text-[10px] font-mono max-h-24 overflow-auto whitespace-pre-wrap break-all text-slate-800">
                {sock.reassembledText || '(No data routed to this socket)'}
              </pre>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-800">
              Segmented Chunks ({result.segments.length})
            </h3>
            <span className="text-[10px] text-slate-500">Click a chunk to view checksum math</span>
          </div>
          <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[380px] overflow-auto">
            {result.segments.map((s) => {
              const selected = s.index === seg?.index;
              return (
                <button
                  key={s.index}
                  type="button"
                  onClick={() => setSelectedSegIdx(s.index)}
                  className={`text-left p-2.5 rounded border transition-all cursor-pointer ${
                    selected
                      ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-500/30'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                    <span className="font-bold text-slate-900">SEG #{s.index}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                      {s.payloadLength} B
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-[10px] font-mono text-slate-500 mt-1">
                    <span>:{s.srcPort}</span>
                    <ArrowRight className="w-2.5 h-2.5" />
                    <span className="text-blue-700 font-semibold">:{s.dstPort} ({s.socketName})</span>
                  </div>
                  <div className="mt-1 text-[10px] font-mono text-emerald-700 font-semibold">
                    Checksum: {s.checksumHex}
                  </div>
                  <div className="mt-1 text-[10px] font-mono text-slate-600 truncate">
                    "{s.payloadText.replace(/\n/g, '↵')}"
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
          <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between">
            <span className="text-xs font-semibold flex items-center gap-2">
              <Hash className="w-4 h-4 text-amber-400" />
              16-Bit 1's-Complement Checksum Math (Seg #{seg?.index ?? 0})
            </span>
            <span className="text-[11px] font-mono text-emerald-300 font-bold">
              {checksumBreakdown?.checksumHex ?? '—'}
            </span>
          </div>
          {checksumBreakdown && (
            <div className="p-3.5 space-y-3">
              <div className="max-h-[240px] overflow-auto border border-slate-200 rounded">
                <table className="w-full text-left font-mono text-[10px]">
                  <thead className="sticky top-0 bg-slate-100 text-slate-600">
                    <tr>
                      <th className="px-2 py-1.5">Word #</th>
                      <th className="px-2 py-1.5">Bytes</th>
                      <th className="px-2 py-1.5">16-bit Hex</th>
                      <th className="px-2 py-1.5">Running 1s-Sum</th>
                      <th className="px-2 py-1.5">Carry Wrap</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {checksumBreakdown.words.map((w) => (
                      <tr key={w.wordIndex} className={w.carryWrapped ? 'bg-amber-50/60' : ''}>
                        <td className="px-2 py-1 text-slate-500">
                          {w.wordIndex} {w.wordIndex < 4 ? '(hdr)' : '(data)'}
                        </td>
                        <td className="px-2 py-1 text-slate-700">{w.bytePair}</td>
                        <td className="px-2 py-1 font-semibold text-blue-700">{w.wordHex}</td>
                        <td className="px-2 py-1 font-semibold text-slate-900">{w.runningSumHex}</td>
                        <td className="px-2 py-1 text-amber-700 font-bold">
                          {w.carryWrapped ? '+1 wrap' : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                <div className="p-2 rounded bg-slate-50 border border-slate-200">
                  <div className="text-[9px] text-slate-500 uppercase">Folded Sum</div>
                  <div className="font-bold text-slate-900">{checksumBreakdown.foldedSumHex}</div>
                </div>
                <div className="p-2 rounded bg-blue-50 border border-blue-200">
                  <div className="text-[9px] text-blue-600 uppercase">~Sum (Checksum)</div>
                  <div className="font-bold text-blue-900">{checksumBreakdown.checksumHex}</div>
                </div>
                <div className="p-2 rounded bg-emerald-50 border border-emerald-200">
                  <div className="text-[9px] text-emerald-700 uppercase">Sum + Checksum</div>
                  <div className="font-bold text-emerald-900">{checksumBreakdown.verificationSumHex}</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
