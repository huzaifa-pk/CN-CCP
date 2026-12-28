import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BookmarkPlus,
  Download,
  FileJson,
  GitCompareArrows,
  Play,
  Trash2,
} from 'lucide-react';
import type { SavedRunRecord, SimulationResult } from '../engine/types.ts';
import { exportComparisonAsCsv, exportEventsAsCsv, exportRunAsJson } from '../lib/export.ts';
import type { UiMode } from './Header.tsx';

interface MetricsComparisonProps {
  result: SimulationResult;
  savedRuns: SavedRunRecord[];
  isLoadingRuns?: boolean;
  onSaveRun: () => void;
  onRunBenchmark: () => void;
  onDeleteRun: (record: SavedRunRecord) => void;
  onSwitchToTcp: () => void;
  uiMode?: UiMode;
  theme?: 'dark' | 'light';
}

export function MetricsComparison({
  result,
  savedRuns,
  isLoadingRuns = false,
  onSaveRun,
  onRunBenchmark,
  onDeleteRun,
  onSwitchToTcp,
  uiMode = 'legacy',
  theme = 'light',
}: MetricsComparisonProps) {
  const m = result.metrics;
  const isTcp = result.config.protocol === 'TCP';
  const ngDark = uiMode === 'nextgen' && theme === 'dark';
  const gridStroke = ngDark ? 'rgba(148,163,184,0.16)' : '#CBD5E1';
  const axisFill = ngDark ? '#91A0B5' : '#475569';
  const tooltipStyle = {
    fontSize: '11px',
    fontFamily: 'JetBrains Mono, monospace',
    backgroundColor: ngDark ? '#131E30' : '#FFFFFF',
    borderColor: ngDark ? 'rgba(148,163,184,0.28)' : '#CBD5E1',
    color: ngDark ? '#E8EEF7' : '#0F172A',
    borderRadius: '6px',
  };

  const chartData = savedRuns.slice(0, 12).reverse().map((r) => ({
    name: `${r.protocol} (s${r.randomSeed})`,
    protocol: r.protocol,
    completionTimeMs: r.completionTimeMs,
    throughputBps: r.throughputBps,
    transmissions: r.totalTransmissions,
    retransmissions: r.retransmissionCount,
    deliveryRatio: r.deliveryRatioPct,
  }));

  if (uiMode === 'nextgen') {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <NgKpiCard
            label="Delivery Ratio"
            value={`${m.deliveryRatioPct}%`}
            sub={`${m.deliveredSegments}/${m.totalSegments} segments`}
            tone={m.deliveryStatus === 'DELIVERED' ? 'delivered' : 'timeout'}
          />
          <NgKpiCard
            label="Total Tx"
            value={String(m.totalTransmissions)}
            sub={`${m.dataTransmissions} data · ${m.controlTransmissions} ctrl`}
            tone="primary"
          />
          <NgKpiCard
            label="Retransmits"
            value={String(m.retransmissionCount)}
            sub={`${m.timeoutCount} timeouts`}
            tone={m.retransmissionCount > 0 ? 'timeout' : 'neutral'}
          />
          <NgKpiCard
            label="Completion"
            value={`${m.completionTimeMs.toFixed(1)} ms`}
            sub={`delay=${result.config.propagationDelayMs}ms`}
            tone="neutral"
          />
          <NgKpiCard
            label="Throughput"
            value={`${m.throughputBps.toFixed(0)} B/s`}
            sub={`${(m.throughputBps * 8 / 1000).toFixed(2)} kbps`}
            tone="delivered"
          />
          <NgKpiCard
            label="Loss / Drop"
            value={`${m.effectiveLossRatePct}%`}
            sub={`${m.droppedLossCount}L · ${m.droppedCorruptCount}C · ${m.droppedBufferFullCount}B`}
            tone={m.effectiveLossRatePct > 0 ? 'loss' : 'neutral'}
          />
        </div>

        <div className="bg-[var(--np-panel)] border border-[var(--np-border)] rounded-[10px] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRunBenchmark}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[6px] bg-[var(--np-accent)] hover:brightness-110 text-white text-xs font-semibold cursor-pointer"
            >
              <GitCompareArrows className="w-4 h-4" aria-hidden="true" />
              Compare RDT 3.0 vs GBN vs SR vs TCP
            </button>
            <button
              type="button"
              onClick={onSaveRun}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-elevated)] hover:border-[var(--np-accent)] text-[var(--np-text)] text-xs font-semibold cursor-pointer"
            >
              <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
              Save Current Run
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportRunAsJson(result)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-elevated)] hover:border-[var(--np-amber)] text-xs font-semibold text-[var(--np-text)] cursor-pointer"
            >
              <FileJson className="w-4 h-4 text-[var(--np-amber)]" aria-hidden="true" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => exportEventsAsCsv(result)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-elevated)] hover:border-[var(--np-emerald)] text-xs font-semibold text-[var(--np-text)] cursor-pointer"
            >
              <Download className="w-4 h-4 text-[var(--np-emerald)]" aria-hidden="true" />
              Export Events CSV
            </button>
            {savedRuns.length > 0 && (
              <button
                type="button"
                onClick={() => exportComparisonAsCsv(savedRuns)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-elevated)] hover:border-[var(--np-accent)] text-xs font-semibold text-[var(--np-text)] cursor-pointer"
              >
                <Download className="w-4 h-4 text-[var(--np-accent)]" aria-hidden="true" />
                Export Matrix CSV
              </button>
            )}
          </div>
        </div>

        <div className="bg-[var(--np-panel)] border border-[var(--np-border)] rounded-[10px] overflow-hidden">
          <div className="px-4 py-3 bg-[var(--np-shell)] border-b border-[var(--np-border)] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-[var(--np-text)]">
                TCP Congestion Window (cwnd), ssthresh &amp; Advertised rwnd over Time
              </h3>
              <p className="text-xs text-[var(--np-muted)]">
                Slow Start doubling → Congestion Avoidance (+1 MSS/RTT) → Timeout reset (cwnd = 1 MSS)
              </p>
            </div>
            {!isTcp && (
              <button
                type="button"
                onClick={onSwitchToTcp}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[var(--np-accent)] hover:brightness-110 text-white text-xs font-semibold cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" /> Run TCP
              </button>
            )}
          </div>

          <div className="p-4 h-[290px]">
            {isTcp && result.cwndSeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={result.cwndSeries} margin={{ top: 8, right: 20, bottom: 8, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                  <XAxis dataKey="timeMs" tick={{ fontSize: 11, fill: axisFill }} tickFormatter={(v) => `${v}ms`} />
                  <YAxis tick={{ fontSize: 11, fill: axisFill }} unit=" MSS" />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '12px', color: axisFill }} />
                  <Line type="stepAfter" dataKey="cwndMss" name="cwnd (MSS)" stroke="#3B82F6" strokeWidth={2.5} dot={{ r: 3 }} />
                  <Line type="stepAfter" dataKey="ssthreshMss" name="ssthresh (MSS)" stroke="#F43F5E" strokeDasharray="5 4" strokeWidth={2} dot={false} />
                  <Line type="stepAfter" dataKey="rwndMss" name="rwnd (MSS)" stroke="#F59E0B" strokeWidth={2} dot={false} />
                  <Line type="stepAfter" dataKey="effectiveWindowMss" name="min(cwnd, rwnd)" stroke="#10B981" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center gap-2">
                <div className="text-sm font-semibold text-[var(--np-text)]">No TCP curve for {result.config.protocol}</div>
                <p className="text-xs text-[var(--np-muted)] max-w-sm">
                  Switch to TCP to plot Slow Start, Congestion Avoidance, ssthresh, and rwnd throttling over time.
                </p>
              </div>
            )}
          </div>
        </div>

        {chartData.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[var(--np-panel)] border border-[var(--np-border)] rounded-[10px] overflow-hidden">
              <div className="px-4 py-3 bg-[var(--np-shell)] border-b border-[var(--np-border)] text-xs font-bold text-[var(--np-text)]">
                Throughput (B/s) vs. Completion Time (ms)
              </div>
              <div className="p-4 h-[270px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: axisFill }} />
                    <YAxis tick={{ fontSize: 11, fill: axisFill }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="throughputBps" name="Throughput (B/s)" fill="#10B981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="completionTimeMs" name="Completion (ms)" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-[var(--np-panel)] border border-[var(--np-border)] rounded-[10px] overflow-hidden">
              <div className="px-4 py-3 bg-[var(--np-shell)] border-b border-[var(--np-border)] text-xs font-bold text-[var(--np-text)]">
                Total Transmissions vs. Retransmissions
              </div>
              <div className="p-4 h-[270px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: axisFill }} />
                    <YAxis tick={{ fontSize: 11, fill: axisFill }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="transmissions" name="Total Transmissions" fill="#22D3EE" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="retransmissions" name="Retransmissions" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        <div className="bg-[var(--np-panel)] border border-[var(--np-border)] rounded-[10px] overflow-hidden">
          <div className="px-4 py-3 bg-[var(--np-shell)] border-b border-[var(--np-border)] flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-[var(--np-text)]">
              Saved Runs Comparison Matrix ({savedRuns.length})
            </h3>
            <span className="text-xs font-mono text-[var(--np-muted)]">
              Neon Postgres (`simulation_runs` + `packet_events`)
            </span>
          </div>

          <div className="overflow-x-auto max-h-[420px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[var(--np-shell)] text-[var(--np-muted)] font-mono z-10 border-b border-[var(--np-border)]">
                <tr>
                  <th className="px-3 py-2.5 whitespace-nowrap">Run Label</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Protocol</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Channel (L/A/C)</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">W / Buf / Seed</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Delivery</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">RTX</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Time (ms)</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Throughput</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Source</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--np-border)] font-mono">
                {isLoadingRuns && (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center font-sans text-xs text-[var(--np-muted)]">
                      Loading saved runs…
                    </td>
                  </tr>
                )}
                {!isLoadingRuns &&
                  savedRuns.map((r) => (
                    <tr key={r.id} className="hover:bg-[var(--np-elevated)]/60">
                      <td className="px-3 py-2.5 font-sans font-medium text-[var(--np-text)] whitespace-nowrap">{r.runLabel}</td>
                      <td className="px-3 py-2.5 font-bold text-[var(--np-accent)] whitespace-nowrap">{r.protocol}</td>
                      <td className="px-3 py-2.5 text-[var(--np-muted)] whitespace-nowrap">
                        {r.packetLossRate}% / {r.ackLossRate}% / {r.corruptionRate}%
                      </td>
                      <td className="px-3 py-2.5 text-[var(--np-muted)] whitespace-nowrap">
                        {r.windowSize} / {r.receiverBufferCapacity} / {r.randomSeed}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-[6px] border text-[11px] font-bold ${
                            r.deliveryStatus === 'DELIVERED'
                              ? 'bg-[var(--np-emerald-soft)] border-[var(--np-emerald)]/40 text-[var(--np-emerald)]'
                              : r.deliveryStatus === 'PARTIAL'
                              ? 'bg-[var(--np-amber-soft)] border-[var(--np-amber)]/40 text-[var(--np-amber)]'
                              : 'bg-[var(--np-rose-soft)] border-[var(--np-rose)]/40 text-[var(--np-rose)]'
                          }`}
                        >
                          {r.deliveryStatus}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-[var(--np-text)] whitespace-nowrap">{r.deliveryRatioPct}%</td>
                      <td className="px-3 py-2.5 text-[var(--np-amber)] font-semibold whitespace-nowrap">{r.retransmissionCount}</td>
                      <td className="px-3 py-2.5 text-[var(--np-text)] whitespace-nowrap">{r.completionTimeMs.toFixed(1)}</td>
                      <td className="px-3 py-2.5 text-[var(--np-emerald)] font-semibold whitespace-nowrap">{r.throughputBps.toFixed(0)} B/s</td>
                      <td className="px-3 py-2.5 text-[var(--np-muted)] uppercase whitespace-nowrap">{r.source}</td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onDeleteRun(r)}
                          className="text-[var(--np-muted)] hover:text-[var(--np-rose)] p-1 cursor-pointer rounded-[6px]"
                          title="Delete run"
                          aria-label={`Delete run ${r.runLabel}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                {!isLoadingRuns && savedRuns.length === 0 && (
                  <tr>
                    <td colSpan={11} className="px-4 py-10 text-center font-sans">
                      <div className="text-sm font-semibold text-[var(--np-text)]">No saved runs yet</div>
                      <p className="text-xs text-[var(--np-muted)] mt-1">
                        Click <strong>Compare RDT 3.0 vs GBN vs SR vs TCP</strong> above to benchmark and populate this table.
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // Legacy / Classic Mode (100% preserved)
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <KpiCard
          label="Delivery Ratio"
          value={`${m.deliveryRatioPct}%`}
          sub={`${m.deliveredSegments}/${m.totalSegments} segments`}
          tone={m.deliveryStatus === 'DELIVERED' ? 'emerald' : 'amber'}
        />
        <KpiCard
          label="Total Transmissions"
          value={String(m.totalTransmissions)}
          sub={`${m.dataTransmissions} data · ${m.controlTransmissions} ctrl`}
          tone="blue"
        />
        <KpiCard
          label="Retransmissions"
          value={String(m.retransmissionCount)}
          sub={`${m.timeoutCount} timeouts`}
          tone={m.retransmissionCount > 0 ? 'amber' : 'slate'}
        />
        <KpiCard
          label="Completion Time"
          value={`${m.completionTimeMs.toFixed(1)} ms`}
          sub={`delay=${result.config.propagationDelayMs}ms`}
          tone="indigo"
        />
        <KpiCard
          label="Effective Throughput"
          value={`${m.throughputBps.toFixed(0)} B/s`}
          sub={`${(m.throughputBps * 8 / 1000).toFixed(2)} kbps`}
          tone="emerald"
        />
        <KpiCard
          label="Loss / Drop Rate"
          value={`${m.effectiveLossRatePct}%`}
          sub={`${m.droppedLossCount}L · ${m.droppedCorruptCount}C · ${m.droppedBufferFullCount}B`}
          tone={m.effectiveLossRatePct > 0 ? 'rose' : 'slate'}
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRunBenchmark}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer shadow-xs"
          >
            <GitCompareArrows className="w-4 h-4 text-blue-400" />
            Compare RDT 3.0 vs GBN vs SR vs TCP (Current Channel &amp; Seed)
          </button>
          <button
            type="button"
            onClick={onSaveRun}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-blue-600 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold cursor-pointer"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            Save Current Run
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportRunAsJson(result)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5 text-amber-600" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => exportEventsAsCsv(result)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            Export Events CSV
          </button>
          {savedRuns.length > 0 && (
            <button
              type="button"
              onClick={() => exportComparisonAsCsv(savedRuns)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-600" />
              Export Matrix CSV
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-xs font-semibold text-slate-800">
              TCP Congestion Window (cwnd), ssthresh &amp; Advertised rwnd over Time
            </h3>
            <p className="text-[11px] text-slate-500">
              Slow Start (doubling per RTT) → Congestion Avoidance (+1 MSS/RTT) → Timeout reset (cwnd = 1 MSS)
            </p>
          </div>
          {!isTcp && (
            <button
              type="button"
              onClick={onSwitchToTcp}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer"
            >
              <Play className="w-3 h-3" /> Run TCP
            </button>
          )}
        </div>

        <div className="p-4 h-[280px]">
          {isTcp && result.cwndSeries.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={result.cwndSeries} margin={{ top: 8, right: 20, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="timeMs"
                  tick={{ fontSize: 10, fill: '#475569' }}
                  tickFormatter={(v) => `${v}ms`}
                />
                <YAxis tick={{ fontSize: 10, fill: '#475569' }} unit=" MSS" />
                <Tooltip
                  contentStyle={{
                    fontSize: '11px',
                    fontFamily: 'JetBrains Mono, monospace',
                    borderColor: '#cbd5e1',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="stepAfter" dataKey="cwndMss" name="cwnd (MSS)" stroke="#2563eb" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="stepAfter" dataKey="ssthreshMss" name="ssthresh (MSS)" stroke="#e11d48" strokeDasharray="5 4" strokeWidth={2} dot={false} />
                <Line type="stepAfter" dataKey="rwndMss" name="rwnd (MSS)" stroke="#7c3aed" strokeWidth={2} dot={false} />
                <Line type="stepAfter" dataKey="effectiveWindowMss" name="min(cwnd, rwnd)" stroke="#059669" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-center text-xs text-slate-500">
              Switch to <strong>TCP</strong> to plot live Slow Start, Congestion Avoidance, ssthresh, and rwnd throttling curves.
            </div>
          )}
        </div>
      </div>

      {chartData.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-800">
              Throughput (B/s) vs. Completion Time (ms)
            </div>
            <div className="p-4 h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                  <Tooltip contentStyle={{ fontSize: '11px', fontFamily: 'JetBrains Mono, monospace' }} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="throughputBps" name="Throughput (B/s)" fill="#059669" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="completionTimeMs" name="Completion (ms)" fill="#2563eb" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-800">
              Total Transmissions vs. Retransmissions
            </div>
            <div className="p-4 h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                  <Tooltip contentStyle={{ fontSize: '11px', fontFamily: 'JetBrains Mono, monospace' }} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="transmissions" name="Total Transmissions" fill="#334155" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="retransmissions" name="Retransmissions" fill="#d97706" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-800">
            Saved Runs Comparison Matrix ({savedRuns.length})
          </h3>
          <span className="text-[10px] font-mono text-slate-500">
            Connected to Neon Postgres (`simulation_runs` + `packet_events`)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-900 text-slate-100 text-[10px] uppercase tracking-wider font-mono">
              <tr>
                <th className="px-3 py-2.5">Run Label</th>
                <th className="px-3 py-2.5">Protocol</th>
                <th className="px-3 py-2.5">Channel (L/A/C)</th>
                <th className="px-3 py-2.5">W / Buf / Seed</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Delivery</th>
                <th className="px-3 py-2.5">Retransmits</th>
                <th className="px-3 py-2.5">Time (ms)</th>
                <th className="px-3 py-2.5">Throughput</th>
                <th className="px-3 py-2.5">Source</th>
                <th className="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono text-[11px]">
              {savedRuns.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-sans font-medium text-slate-900">{r.runLabel}</td>
                  <td className="px-3 py-2 font-bold text-blue-800">{r.protocol}</td>
                  <td className="px-3 py-2 text-slate-600">
                    {r.packetLossRate}% / {r.ackLossRate}% / {r.corruptionRate}%
                  </td>
                  <td className="px-3 py-2 text-slate-600">
                    {r.windowSize} / {r.receiverBufferCapacity} / {r.randomSeed}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${
                        r.deliveryStatus === 'DELIVERED'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : r.deliveryStatus === 'PARTIAL'
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {r.deliveryStatus}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-slate-800">{r.deliveryRatioPct}%</td>
                  <td className="px-3 py-2 text-amber-700 font-semibold">{r.retransmissionCount}</td>
                  <td className="px-3 py-2 text-slate-900">{r.completionTimeMs.toFixed(1)}</td>
                  <td className="px-3 py-2 text-emerald-700 font-semibold">{r.throughputBps.toFixed(0)} B/s</td>
                  <td className="px-3 py-2 text-[10px] text-slate-500 uppercase">{r.source}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => onDeleteRun(r)}
                      className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                      title="Delete run"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {savedRuns.length === 0 && (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center font-sans text-xs text-slate-400">
                    No saved runs yet. Click <strong>"Compare RDT 3.0 vs GBN vs SR vs TCP"</strong> above to populate the matrix instantly.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function NgKpiCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone: 'delivered' | 'timeout' | 'loss' | 'primary' | 'neutral';
}) {
  const accent = {
    delivered: 'border-t-[var(--np-emerald)]',
    timeout: 'border-t-[var(--np-amber)]',
    loss: 'border-t-[var(--np-rose)]',
    primary: 'border-t-[var(--np-accent)]',
    neutral: 'border-t-[var(--np-cyan)]',
  }[tone];

  return (
    <div className={`rounded-[10px] border border-[var(--np-border)] bg-[var(--np-panel)] border-t-[3px] p-3.5 ${accent}`}>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--np-muted)]">{label}</div>
      <div className="text-lg font-mono font-bold text-[var(--np-text)] mt-1">{value}</div>
      <div className="text-[11px] font-mono text-[var(--np-muted)] mt-0.5 truncate">{sub}</div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone: 'emerald' | 'amber' | 'blue' | 'indigo' | 'rose' | 'slate';
}) {
  const styles = {
    emerald: 'border-emerald-200 bg-white border-t-2 border-t-emerald-500',
    amber: 'border-amber-200 bg-white border-t-2 border-t-amber-500',
    blue: 'border-blue-200 bg-white border-t-2 border-t-blue-600',
    indigo: 'border-indigo-200 bg-white border-t-2 border-t-indigo-600',
    rose: 'border-rose-200 bg-white border-t-2 border-t-rose-500',
    slate: 'border-slate-200 bg-white border-t-2 border-t-slate-500',
  }[tone];

  return (
    <div className={`rounded-lg border p-3 shadow-xs ${styles}`}>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
      <div className="text-lg font-mono font-bold text-slate-900 mt-1">{value}</div>
      <div className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">{sub}</div>
    </div>
  );
}
