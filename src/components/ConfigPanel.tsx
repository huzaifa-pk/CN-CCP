import { useState, type ReactNode } from 'react';
import {
  AlertCircle,
  ChevronDown,
  Dices,
  Gauge,
  Layers,
  Radio,
  ShieldAlert,
  Sliders,
  X,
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
import type { UiMode } from './Header.tsx';

interface ConfigPanelProps {
  config: SimulationConfig;
  errors: ValidationError[];
  activePreset: PresetId | null;
  onChange: (patch: Partial<SimulationConfig>) => void;
  onApplyPreset: (presetId: PresetId) => void;
  uiMode?: UiMode;
  onCloseDrawer?: () => void;
}

const PROTOCOL_GROUPS: { label: string; ids: ProtocolId[] }[] = [
  { label: 'Unreliable / Best Effort', ids: ['UDP'] },
  { label: 'Reliable Data Transfer (RDT)', ids: ['RDT_1_0', 'RDT_2_0', 'RDT_2_1', 'RDT_2_2', 'RDT_3_0'] },
  { label: 'Pipelined Sliding Window', ids: ['GBN', 'SR'] },
  { label: 'Full Transport Stack', ids: ['TCP'] },
];

type SectionKey = 'protocol' | 'presets' | 'payload' | 'window' | 'faults';

export function ConfigPanel({
  config,
  errors,
  activePreset,
  onChange,
  onApplyPreset,
  uiMode = 'legacy',
  onCloseDrawer,
}: ConfigPanelProps) {
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>({
    protocol: true,
    presets: true,
    payload: true,
    window: true,
    faults: true,
  });

  const errMap = new Map<string, string>();
  for (const e of errors) errMap.set(e.field, e.message);

  const meta = PROTOCOL_META[config.protocol];
  const usesWindow = config.protocol === 'GBN' || config.protocol === 'SR' || config.protocol === 'TCP';
  const isTcp = config.protocol === 'TCP';

  if (uiMode === 'nextgen') {
    const toggle = (key: SectionKey) =>
      setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

    return (
      <aside className="bg-white border-r border-[#E2E6ED] flex flex-col h-full overflow-y-auto">
        <div className="px-4 py-3 border-b border-[#E2E6ED] bg-[#F6F7F9] flex items-center justify-between gap-2 sticky top-0 z-10">
          <div className="flex items-center gap-2 min-w-0">
            {onCloseDrawer ? (
              <div className="flex items-center gap-2">
                <img src="/netproto-mark.svg" alt="" className="w-6 h-6 rounded-[6px] shrink-0" />
                <span className="text-sm font-bold text-[#0F1F3D] truncate">NetProto Lab</span>
              </div>
            ) : (
              <>
                <Sliders className="w-4 h-4 text-[#0F1F3D]" aria-hidden="true" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#0F1F3D]">
                  Simulation Setup
                </h2>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono px-2 py-0.5 rounded-[6px] bg-white border border-[#E2E6ED] text-[#566178]">
              FR-05
            </span>
            {onCloseDrawer && (
              <button
                type="button"
                onClick={onCloseDrawer}
                className="p-1.5 rounded-[6px] border border-[#E2E6ED] bg-white text-[#566178] hover:text-[#0F1F3D] cursor-pointer"
                aria-label="Close parameters drawer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="divide-y divide-[#E2E6ED]">
          {errors.length > 0 && (
            <div className="m-4 rounded-[10px] border border-[#F2B8C2] bg-[#FDEEEF] p-3 text-xs text-[#9E1F35] space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertCircle className="w-4 h-4 text-[#C9364F] shrink-0" aria-hidden="true" />
                <span>Invalid configuration ({errors.length})</span>
              </div>
              <ul className="list-disc list-inside space-y-0.5">
                {errors.map((e, idx) => (
                  <li key={idx}>{e.message}</li>
                ))}
              </ul>
            </div>
          )}

          <NgSection
            title="Protocol Module"
            icon={<Radio className="w-4 h-4" aria-hidden="true" />}
            open={openSections.protocol}
            onToggle={() => toggle('protocol')}
            badge={meta.shortName}
          >
            <div className="space-y-3">
              {PROTOCOL_GROUPS.map((grp) => (
                <div key={grp.label}>
                  <div className="text-xs font-medium text-[#566178] mb-1.5">{grp.label}</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {grp.ids.map((id) => {
                      const p = PROTOCOL_META[id];
                      const selected = config.protocol === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onChange({ protocol: id })}
                          aria-pressed={selected}
                          className={`px-2 py-1.5 rounded-[6px] text-xs font-mono font-semibold border transition-colors duration-150 cursor-pointer ${
                            selected
                              ? 'bg-[#2F5BEA] text-white border-[#2F5BEA]'
                              : 'bg-white text-[#0F1F3D] border-[#E2E6ED] hover:border-[#2F5BEA]/50 hover:bg-[#F6F7F9]'
                          }`}
                        >
                          {p.shortName}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <div className="rounded-[8px] bg-[#F6F7F9] border border-[#E2E6ED] p-3">
                <div className="text-xs font-semibold text-[#0F1F3D]">{meta.name}</div>
                <p className="text-xs text-[#566178] mt-1 leading-snug">{meta.summary}</p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {meta.features.map((f) => (
                    <span
                      key={f}
                      className="text-xs font-medium px-2 py-0.5 rounded-[6px] bg-white border border-[#E2E6ED] text-[#566178]"
                    >
                      {f}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </NgSection>

          <NgSection
            title="SRS Test Plan Presets"
            icon={<Zap className="w-4 h-4" aria-hidden="true" />}
            open={openSections.presets}
            onToggle={() => toggle('presets')}
          >
            <div className="space-y-2">
              {PRESET_LIST.map((preset) => {
                const active = activePreset === preset.id;
                const badgeColor =
                  preset.id === 'NORMAL'
                    ? 'bg-[#E9F6F4] text-[#0A685D] border-[#A8DBD5]'
                    : preset.id === 'UNRELIABLE'
                    ? 'bg-[#FDEEEF] text-[#9E1F35] border-[#F2B8C2]'
                    : 'bg-[#FDF5E6] text-[#7D4D09] border-[#EBD19E]';
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onApplyPreset(preset.id)}
                    aria-pressed={active}
                    className={`w-full text-left p-3 rounded-[8px] border transition-colors duration-150 cursor-pointer ${
                      active
                        ? 'border-[#2F5BEA] bg-[#EEF2FE]'
                        : 'border-[#E2E6ED] bg-white hover:bg-[#F6F7F9]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0F1F3D]">{preset.title}</span>
                      <span className={`text-xs font-mono font-semibold px-1.5 py-0.5 rounded-[6px] border shrink-0 ${badgeColor}`}>
                        {preset.badge}
                      </span>
                    </div>
                    <div className="text-xs text-[#566178] mt-1">{preset.subtitle}</div>
                  </button>
                );
              })}
            </div>
          </NgSection>

          <NgSection
            title="Payload & Framing"
            icon={<Layers className="w-4 h-4" aria-hidden="true" />}
            open={openSections.payload}
            onToggle={() => toggle('payload')}
          >
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1 bg-[#F6F7F9] p-1 rounded-[6px] border border-[#E2E6ED]">
                <button
                  type="button"
                  onClick={() => onChange({ payloadMode: 'TEXT' })}
                  className={`py-1.5 text-xs font-semibold rounded-[4px] transition-colors duration-150 cursor-pointer ${
                    config.payloadMode === 'TEXT'
                      ? 'bg-white text-[#0F1F3D] border border-[#E2E6ED]'
                      : 'text-[#566178] hover:text-[#0F1F3D]'
                  }`}
                >
                  Custom Text
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ payloadMode: 'FILE' })}
                  className={`py-1.5 text-xs font-semibold rounded-[4px] transition-colors duration-150 cursor-pointer ${
                    config.payloadMode === 'FILE'
                      ? 'bg-white text-[#0F1F3D] border border-[#E2E6ED]'
                      : 'text-[#566178] hover:text-[#0F1F3D]'
                  }`}
                >
                  Simulated File
                </button>
              </div>

              {config.payloadMode === 'TEXT' ? (
                <div>
                  <label className="block text-xs font-medium text-[#566178] mb-1">
                    Message Payload ({new TextEncoder().encode(config.messageText).length} B)
                  </label>
                  <textarea
                    rows={3}
                    value={config.messageText}
                    onChange={(e) => onChange({ messageText: e.target.value })}
                    className={`w-full rounded-[6px] border bg-white px-2.5 py-2 text-xs font-mono text-[#0F1F3D] ${
                      errMap.has('messageText') ? 'border-[#C9364F] bg-[#FDEEEF]' : 'border-[#E2E6ED]'
                    }`}
                    placeholder="Enter payload text..."
                  />
                  {errMap.has('messageText') && (
                    <p className="text-xs text-[#9E1F35] mt-1">{errMap.get('messageText')}</p>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#566178]">File Size</span>
                    <span className="font-mono font-semibold text-[#0F1F3D]">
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
                  <div className="flex items-center gap-1">
                    {[128, 384, 1024, 4096, 10240].map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => onChange({ fileSizeBytes: sz })}
                        className={`flex-1 py-1 text-xs font-mono rounded-[6px] border cursor-pointer transition-colors duration-150 ${
                          config.fileSizeBytes === sz
                            ? 'bg-[#0F1F3D] text-white border-[#0F1F3D]'
                            : 'bg-[#F6F7F9] text-[#566178] border-[#E2E6ED] hover:bg-white'
                        }`}
                      >
                        {sz >= 1024 ? `${sz / 1024}K` : `${sz}B`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-[#566178]">Segment Size (MSS)</span>
                  <span className="font-mono font-semibold text-[#0F1F3D]">{config.segmentSizeBytes} B</span>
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

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-[#566178] mb-1">
                    Source Port
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={config.sourcePort}
                    onChange={(e) => onChange({ sourcePort: Number(e.target.value) })}
                    className={`w-full rounded-[6px] border px-2.5 py-1.5 text-xs font-mono text-[#0F1F3D] ${
                      errMap.has('sourcePort') ? 'border-[#C9364F] bg-[#FDEEEF]' : 'border-[#E2E6ED] bg-white'
                    }`}
                  />
                  {errMap.has('sourcePort') && (
                    <p className="text-xs text-[#9E1F35] mt-1">{errMap.get('sourcePort')}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#566178] mb-1">
                    Dest Port
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={config.destinationPort}
                    onChange={(e) => onChange({ destinationPort: Number(e.target.value) })}
                    className={`w-full rounded-[6px] border px-2.5 py-1.5 text-xs font-mono text-[#0F1F3D] ${
                      errMap.has('destinationPort') ? 'border-[#C9364F] bg-[#FDEEEF]' : 'border-[#E2E6ED] bg-white'
                    }`}
                  />
                  {errMap.has('destinationPort') && (
                    <p className="text-xs text-[#9E1F35] mt-1">{errMap.get('destinationPort')}</p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SOCKET_REGISTRY.map((s) => (
                  <button
                    key={s.dstPort}
                    type="button"
                    onClick={() => onChange({ sourcePort: s.srcPort, destinationPort: s.dstPort, multiSocketDemo: false })}
                    className={`text-xs font-mono px-2 py-1 rounded-[6px] border cursor-pointer transition-colors duration-150 ${
                      !config.multiSocketDemo && config.destinationPort === s.dstPort
                        ? 'bg-[#EEF2FE] border-[#2F5BEA] text-[#0F1F3D] font-semibold'
                        : 'bg-white border-[#E2E6ED] text-[#566178] hover:bg-[#F6F7F9]'
                    }`}
                  >
                    :{s.dstPort} {s.name}
                  </button>
                ))}
              </div>

              <label className="flex items-start gap-2.5 rounded-[8px] border border-[#E2E6ED] bg-[#F6F7F9] p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.multiSocketDemo}
                  onChange={(e) => onChange({ multiSocketDemo: e.target.checked })}
                  className="mt-0.5"
                />
                <div>
                  <div className="text-xs font-semibold text-[#0F1F3D]">Multi-Socket Demux Demo</div>
                  <div className="text-xs text-[#566178]">
                    Multiplex across 8080 (Web), 9090 (File), 53 (DNS)
                  </div>
                </div>
              </label>
            </div>
          </NgSection>

          <NgSection
            title="Window & Flow Control"
            icon={<Gauge className="w-4 h-4" aria-hidden="true" />}
            open={openSections.window}
            onToggle={() => toggle('window')}
            badge={`W=${config.windowSize}`}
          >
            <div className="space-y-3">
              <div className={usesWindow ? '' : 'opacity-60'}>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-[#566178]">
                    {isTcp ? 'Initial ssthresh Base (N)' : 'Window Size (N)'}
                  </span>
                  <span className="font-mono font-semibold text-[#0F1F3D]">{config.windowSize} segs</span>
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
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-[#566178]">Receiver Buffer (RcvBuffer)</span>
                  <span className="font-mono font-semibold text-[#0F1F3D]">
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
                <label className="flex items-center gap-2 text-xs text-[#0F1F3D] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.constrainedReceiver}
                    onChange={(e) => onChange({ constrainedReceiver: e.target.checked })}
                  />
                  <span>Slow receiver drain (highlights rwnd throttling)</span>
                </label>
              )}
            </div>
          </NgSection>

          <NgSection
            title="Network Channel Faults"
            icon={<ShieldAlert className="w-4 h-4" aria-hidden="true" />}
            open={openSections.faults}
            onToggle={() => toggle('faults')}
            badge={`seed=${config.randomSeed}`}
          >
            <div className="space-y-3">
              <NgFaultSlider
                label="Packet Loss Probability"
                value={config.packetLossRate}
                onChange={(v) => onChange({ packetLossRate: v })}
              />
              <NgFaultSlider
                label="ACK / Feedback Loss"
                value={config.ackLossRate}
                onChange={(v) => onChange({ ackLossRate: v })}
              />
              <NgFaultSlider
                label="Bit Corruption Probability"
                value={config.corruptionRate}
                onChange={(v) => onChange({ corruptionRate: v })}
              />

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-[#566178]">Propagation Delay</span>
                  <span className="font-mono font-semibold text-[#0F1F3D]">{config.propagationDelayMs} ms</span>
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
                <label className="block text-xs font-medium text-[#566178] mb-1">
                  Deterministic Seed (NFR-03)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={config.randomSeed}
                    onChange={(e) => onChange({ randomSeed: Number(e.target.value) || 1 })}
                    className="flex-1 rounded-[6px] border border-[#E2E6ED] bg-white px-2.5 py-1.5 text-xs font-mono text-[#0F1F3D]"
                  />
                  <button
                    type="button"
                    onClick={() => onChange({ randomSeed: Math.floor(Math.random() * 99999) + 1 })}
                    className="px-2.5 py-1.5 rounded-[6px] border border-[#E2E6ED] bg-[#F6F7F9] hover:bg-white text-[#0F1F3D] cursor-pointer transition-colors duration-150"
                    title="Randomize seed"
                    aria-label="Randomize seed"
                  >
                    <Dices className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </NgSection>
        </div>
      </aside>
    );
  }

  // Legacy / Classic Mode (100% preserved)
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

function NgSection({
  title,
  icon,
  open,
  onToggle,
  badge,
  children,
}: {
  title: string;
  icon: ReactNode;
  open: boolean;
  onToggle: () => void;
  badge?: string;
  children: ReactNode;
}) {
  return (
    <section>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#F6F7F9] transition-colors duration-150 cursor-pointer"
      >
        <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0F1F3D]">
          <span className="text-[#566178]">{icon}</span>
          {title}
        </span>
        <span className="flex items-center gap-2 shrink-0">
          {badge && (
            <span className="text-xs font-mono px-1.5 py-0.5 rounded-[6px] bg-[#F6F7F9] border border-[#E2E6ED] text-[#566178]">
              {badge}
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-[#566178] transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </span>
      </button>
      {open && <div className="px-4 pb-4">{children}</div>}
    </section>
  );
}

function NgFaultSlider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1">
        <span className="font-medium text-[#566178]">{label}</span>
        <span className={`font-mono font-semibold ${value > 0 ? 'text-[#9E1F35]' : 'text-[#566178]'}`}>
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
