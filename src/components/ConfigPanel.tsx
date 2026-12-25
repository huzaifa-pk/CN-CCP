import {
  AlertCircle,
  Dices,
  Gauge,
  Layers,
  Radio,
  ShieldAlert,
  Sliders,
  Zap,
} from 'lucide-react';
import { PRESET_LIST, SOCKET_REGISTRY } from '../engine/simulator.ts';
import {
  PROTOCOL_META,
  type PresetId,
  type ProtocolId,
  type SimulationConfig,
  type ValidationError,
} from '../engine/types.ts';

interface ConfigPanelProps {
  config: SimulationConfig;
  errors: ValidationError[];
  activePreset: PresetId | null;
  onChange: (patch: Partial<SimulationConfig>) => void;
  onApplyPreset: (presetId: PresetId) => void;
}

const PROTOCOL_GROUPS: { label: string; ids: ProtocolId[] }[] = [
  { label: 'Unreliable / Best Effort', ids: ['UDP'] },
  { label: 'Reliable Data Transfer (RDT)', ids: ['RDT_1_0', 'RDT_2_0', 'RDT_2_1', 'RDT_2_2', 'RDT_3_0'] },
  { label: 'Pipelined Sliding Window', ids: ['GBN', 'SR'] },
  { label: 'Full Transport Stack', ids: ['TCP'] },
];

export function ConfigPanel({
  config,
  errors,
  activePreset,
  onChange,
  onApplyPreset,
}: ConfigPanelProps) {
  const errMap = new Map<string, string>();
  for (const e of errors) errMap.set(e.field, e.message);

  const meta = PROTOCOL_META[config.protocol];
  const usesWindow = config.protocol === 'GBN' || config.protocol === 'SR' || config.protocol === 'TCP';
  const isTcp = config.protocol === 'TCP';

  return (
    <aside className="bg-white border-r border-slate-200 flex flex-col h-full overflow-y-auto">
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sliders className="w-3.5 h-3.5 text-slate-700" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            Simulation Setup
          </h2>
        </div>
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600">
          FR-05
        </span>
      </div>

      <div className="p-4 space-y-5">
        {/* Validation banner */}
        {errors.length > 0 && (
          <div className="rounded-md border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-800 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>Invalid configuration ({errors.length})</span>
            </div>
            <ul className="list-disc list-inside space-y-0.5 text-rose-700">
              {errors.map((e, idx) => (
                <li key={idx}>{e.message}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Protocol selector */}
        <section className="space-y-2">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Radio className="w-3 h-3" /> Protocol Module
          </label>
          <div className="space-y-2">
            {PROTOCOL_GROUPS.map((grp) => (
              <div key={grp.label}>
                <div className="text-[10px] font-medium text-slate-400 mb-1">{grp.label}</div>
                <div className="grid grid-cols-3 gap-1">
                  {grp.ids.map((id) => {
                    const p = PROTOCOL_META[id];
                    const selected = config.protocol === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onChange({ protocol: id })}
                        className={`px-2 py-1.5 rounded text-[11px] font-mono font-semibold border transition-all cursor-pointer ${
                          selected
                            ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400 hover:bg-slate-50'
                        }`}
                      >
                        {p.shortName}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <div className="rounded-md bg-slate-50 border border-slate-200 p-2.5">
            <div className="text-[11px] font-semibold text-slate-800">{meta.name}</div>
            <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{meta.summary}</p>
            <div className="flex flex-wrap gap-1 mt-1.5">
              {meta.features.map((f) => (
                <span
                  key={f}
                  className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600"
                >
                  {f}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* SRS Test Presets */}
        <section className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Zap className="w-3 h-3" /> SRS Test Plan Presets
          </div>
          <div className="space-y-1.5">
            {PRESET_LIST.map((preset) => {
              const active = activePreset === preset.id;
              const badgeColor =
                preset.id === 'NORMAL'
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                  : preset.id === 'UNRELIABLE'
                  ? 'bg-rose-100 text-rose-800 border-rose-200'
                  : 'bg-amber-100 text-amber-800 border-amber-200';
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onApplyPreset(preset.id)}
                  className={`w-full text-left p-2 rounded-md border transition-colors cursor-pointer ${
                    active
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-800">
                      {preset.title}
                    </span>
                    <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border ${badgeColor}`}>
                      {preset.badge}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{preset.subtitle}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Payload & Segmentation */}
        <section className="space-y-2.5 pt-1 border-t border-slate-100">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Layers className="w-3 h-3" /> Payload &amp; Framing
          </div>

          <div className="grid grid-cols-2 gap-1 bg-slate-100 p-0.5 rounded-md border border-slate-200">
            <button
              type="button"
              onClick={() => onChange({ payloadMode: 'TEXT' })}
              className={`py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                config.payloadMode === 'TEXT'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Custom Text
            </button>
            <button
              type="button"
              onClick={() => onChange({ payloadMode: 'FILE' })}
              className={`py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                config.payloadMode === 'FILE'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Simulated File
            </button>
          </div>

          {config.payloadMode === 'TEXT' ? (
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Message Payload ({new TextEncoder().encode(config.messageText).length} B)
              </label>
              <textarea
                rows={3}
                value={config.messageText}
                onChange={(e) => onChange({ messageText: e.target.value })}
                className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                placeholder="Enter payload text..."
              />
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="font-medium text-slate-600">File Size</span>
                <span className="font-mono font-semibold text-slate-900">
                  {config.fileSizeBytes} B ({(config.fileSizeBytes / 1024).toFixed(2)} KB)
                </span>
              </div>
              <input
                type="range"
                min={64}
                max={4096}
                step={32}
                value={Math.min(4096, config.fileSizeBytes)}
                onChange={(e) => onChange({ fileSizeBytes: Number(e.target.value) })}
                className="w-full"
              />
              <div className="flex items-center gap-1.5 mt-1">
                {[128, 384, 1024, 4096, 10240].map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => onChange({ fileSizeBytes: sz })}
                    className={`flex-1 py-0.5 text-[10px] font-mono rounded border cursor-pointer ${
                      config.fileSizeBytes === sz
                        ? 'bg-slate-800 text-white border-slate-800'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {sz >= 1024 ? `${sz / 1024}K` : `${sz}B`}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="font-medium text-slate-600">Segment Size (MSS)</span>
              <span className="font-mono font-semibold text-slate-900">{config.segmentSizeBytes} B</span>
            </div>
            <input
              type="range"
              min={8}
              max={512}
              step={8}
              value={config.segmentSizeBytes}
              onChange={(e) => onChange({ segmentSizeBytes: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          {/* Ports & Multi-socket */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                Source Port
              </label>
              <input
                type="number"
                min={1}
                max={65535}
                value={config.sourcePort}
                onChange={(e) => onChange({ sourcePort: Number(e.target.value) })}
                className={`w-full rounded border px-2 py-1 text-[11px] font-mono ${
                  errMap.has('sourcePort') ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'
                }`}
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                Dest Port
              </label>
              <input
                type="number"
                min={1}
                max={65535}
                value={config.destinationPort}
                onChange={(e) => onChange({ destinationPort: Number(e.target.value) })}
                className={`w-full rounded border px-2 py-1 text-[11px] font-mono ${
                  errMap.has('destinationPort') ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'
                }`}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-1">
            {SOCKET_REGISTRY.map((s) => (
              <button
                key={s.dstPort}
                type="button"
                onClick={() => onChange({ sourcePort: s.srcPort, destinationPort: s.dstPort, multiSocketDemo: false })}
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded border cursor-pointer ${
                  !config.multiSocketDemo && config.destinationPort === s.dstPort
                    ? 'bg-blue-50 border-blue-400 text-blue-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                :{s.dstPort} {s.name}
              </button>
            ))}
          </div>

          <label className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 p-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.multiSocketDemo}
              onChange={(e) => onChange({ multiSocketDemo: e.target.checked })}
              className="mt-0.5"
            />
            <div>
              <div className="text-[11px] font-semibold text-slate-800">
                Multi-Socket Demux Demo
              </div>
              <div className="text-[10px] text-slate-500">
                Multiplex round-robin across 8080 (Web), 9090 (File), 53 (DNS)
              </div>
            </div>
          </label>
        </section>

        {/* Window & Buffer */}
        <section className="space-y-2.5 pt-1 border-t border-slate-100">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Gauge className="w-3 h-3" /> Window &amp; Flow Control
          </div>

          <div className={usesWindow ? '' : 'opacity-55'}>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="font-medium text-slate-600">
                {isTcp ? 'Initial ssthresh Base (N)' : 'Window Size (N)'}
              </span>
              <span className="font-mono font-semibold text-slate-900">{config.windowSize} segs</span>
            </div>
            <input
              type="range"
              min={1}
              max={16}
              value={config.windowSize}
              onChange={(e) => onChange({ windowSize: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="font-medium text-slate-600">Receiver Buffer (RcvBuffer)</span>
              <span className="font-mono font-semibold text-slate-900">
                {config.receiverBufferCapacity} segs ({config.receiverBufferCapacity * config.segmentSizeBytes} B)
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={32}
              value={config.receiverBufferCapacity}
              onChange={(e) => onChange({ receiverBufferCapacity: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          {isTcp && (
            <label className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={config.constrainedReceiver}
                onChange={(e) => onChange({ constrainedReceiver: e.target.checked })}
              />
              <span>Slow receiver drain (highlights rwnd throttling)</span>
            </label>
          )}
        </section>

        {/* Channel Faults */}
        <section className="space-y-2.5 pt-1 border-t border-slate-100">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <ShieldAlert className="w-3 h-3" /> Network Channel Faults
          </div>

          <FaultSlider
            label="Packet Loss Probability"
            value={config.packetLossRate}
            color="text-rose-700"
            onChange={(v) => onChange({ packetLossRate: v })}
          />
          <FaultSlider
            label="ACK / Feedback Loss"
            value={config.ackLossRate}
            color="text-rose-600"
            onChange={(v) => onChange({ ackLossRate: v })}
          />
          <FaultSlider
            label="Bit Corruption Probability"
            value={config.corruptionRate}
            color="text-orange-700"
            onChange={(v) => onChange({ corruptionRate: v })}
          />

          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="font-medium text-slate-600">Propagation Delay</span>
              <span className="font-mono font-semibold text-slate-900">{config.propagationDelayMs} ms</span>
            </div>
            <input
              type="range"
              min={5}
              max={500}
              step={5}
              value={config.propagationDelayMs}
              onChange={(e) => onChange({ propagationDelayMs: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Deterministic Seed (NFR-03)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                value={config.randomSeed}
                onChange={(e) => onChange({ randomSeed: Number(e.target.value) || 1 })}
                className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-mono text-slate-900"
              />
              <button
                type="button"
                onClick={() => onChange({ randomSeed: Math.floor(Math.random() * 99999) + 1 })}
                className="px-2 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                title="Randomize seed"
              >
                <Dices className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>
      </div>
    </aside>
  );
}

function FaultSlider({
  label,
  value,
  color,
  onChange,
}: {
  label: string;
  value: number;
  color: string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] mb-1">
        <span className="font-medium text-slate-600">{label}</span>
        <span className={`font-mono font-semibold ${value > 0 ? color : 'text-slate-500'}`}>
          {value}%
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={50}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
      />
    </div>
  );
}
