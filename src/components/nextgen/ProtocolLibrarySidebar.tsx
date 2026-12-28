import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Dices,
  Gauge,
  Layers,
  Radio,
  Search,
  ShieldAlert,
  Sliders,
  Zap,
} from 'lucide-react';
import { PRESET_LIST, SOCKET_REGISTRY } from '../../engine/simulator.ts';
import {
  PROTOCOL_META,
  type PresetId,
  type ProtocolId,
  type SimulationConfig,
  type ValidationError,
} from '../../engine/types.ts';
import type { ProtocolPhase } from './protocolPhases.ts';

interface ProtocolLibrarySidebarProps {
  config: SimulationConfig;
  errors: ValidationError[];
  activePreset: PresetId | null;
  phases: ProtocolPhase[];
  onChange: (patch: Partial<SimulationConfig>) => void;
  onApplyPreset: (preset: PresetId) => void;
  onJumpToTime: (timeMs: number) => void;
}

type CategoryFilter = 'ALL' | 'UDP' | 'RDT' | 'PIPELINED' | 'TCP';

const CATEGORY_CHIPS: { id: CategoryFilter; label: string }[] = [
  { id: 'ALL', label: 'All 9' },
  { id: 'UDP', label: 'Best Effort' },
  { id: 'RDT', label: 'RDT 1.0–3.0' },
  { id: 'PIPELINED', label: 'Pipelined' },
  { id: 'TCP', label: 'TCP Stack' },
];

const PROTOCOL_ORDER: ProtocolId[] = [
  'UDP',
  'RDT_1_0',
  'RDT_2_0',
  'RDT_2_1',
  'RDT_2_2',
  'RDT_3_0',
  'GBN',
  'SR',
  'TCP',
];

export function ProtocolLibrarySidebar({
  config,
  errors,
  activePreset,
  phases,
  onChange,
  onApplyPreset,
  onJumpToTime,
}: ProtocolLibrarySidebarProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('ALL');
  const [openAccordions, setOpenAccordions] = useState({
    presets: true,
    payload: true,
    faults: true,
  });

  const filteredProtocols = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PROTOCOL_ORDER.filter((id) => {
      const m = PROTOCOL_META[id];
      if (category !== 'ALL' && m.group !== category) return false;
      if (!q) return true;
      return (
        m.shortName.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q)
      );
    });
  }, [category, search]);

  const errMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of errors) map.set(e.field, e.message);
    return map;
  }, [errors]);

  const usesWindow = config.protocol === 'GBN' || config.protocol === 'SR' || config.protocol === 'TCP';
  const isTcp = config.protocol === 'TCP';

  return (
    <aside className="h-full flex flex-col bg-[var(--np-shell)] border-r border-[var(--np-border)] overflow-hidden">
      {/* Header + search + category chips */}
      <div className="p-3 border-b border-[var(--np-border)] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--np-muted)]">
            <Sliders className="w-3.5 h-3.5 text-[var(--np-accent)]" />
            Protocol Library
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--np-elevated)] border border-[var(--np-border)] text-[var(--np-muted)]">
            {filteredProtocols.length}/9
          </span>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--np-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name..."
            className="w-full rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] pl-8 pr-2.5 py-1.5 text-xs text-[var(--np-text)] placeholder:text-[var(--np-muted)]"
          />
        </div>

        <div className="flex flex-wrap gap-1">
          {CATEGORY_CHIPS.map((chip) => {
            const active = category === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setCategory(chip.id)}
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--np-accent)] border-[var(--np-accent)] text-white'
                    : 'bg-[var(--np-panel)] border-[var(--np-border)] text-[var(--np-muted)] hover:text-[var(--np-text)]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable tree + accordions */}
      <div className="flex-1 overflow-y-auto divide-y divide-[var(--np-border)]">
        {/* Inline validation alert */}
        {errors.length > 0 && (
          <div className="m-3 p-2.5 rounded-[8px] border border-[var(--np-rose)]/40 bg-[var(--np-rose-soft)] text-[11px] text-[var(--np-rose)] space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              Invalid configuration ({errors.length})
            </div>
            <ul className="list-disc list-inside space-y-0.5 text-[10px]">
              {errors.map((e, i) => (
                <li key={i}>{e.message}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Protocol & Step Tree */}
        <div className="p-2 space-y-1">
          {filteredProtocols.map((id) => {
            const m = PROTOCOL_META[id];
            const active = config.protocol === id;
            const groupColor =
              m.group === 'TCP'
                ? 'text-[var(--np-violet)] bg-[var(--np-violet-soft)]'
                : m.group === 'PIPELINED'
                ? 'text-[var(--np-cyan)] bg-[var(--np-cyan-soft)]'
                : m.group === 'RDT'
                ? 'text-[var(--np-accent)] bg-[var(--np-accent-soft)]'
                : 'text-[var(--np-amber)] bg-[var(--np-amber-soft)]';

            return (
              <div
                key={id}
                className={`rounded-[8px] border transition-colors ${
                  active
                    ? 'border-[var(--np-accent)]/50 bg-[var(--np-panel)]'
                    : 'border-transparent hover:bg-[var(--np-elevated)]/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onChange({ protocol: id })}
                  className="w-full px-2.5 py-2 flex items-center gap-2 text-left cursor-pointer"
                >
                  {active ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[var(--np-accent)] shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[var(--np-muted)] shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className={`text-xs font-semibold truncate ${active ? 'text-[var(--np-text)]' : 'text-[var(--np-text)]/90'}`}>
                        {m.shortName}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold ${groupColor}`}>
                        {m.group}
                      </span>
                    </div>
                    <div className="text-[10px] text-[var(--np-muted)] truncate mt-0.5">{m.name}</div>
                  </div>
                </button>

                {active && (
                  <div className="px-2.5 pb-2.5 pt-0.5 ml-4 border-l border-[var(--np-border)] space-y-1">
                    {phases.map((phase) => (
                      <button
                        key={phase.id}
                        type="button"
                        onClick={() => onJumpToTime(phase.startTimeMs)}
                        className={`w-full px-2 py-1 rounded-[6px] flex items-center gap-2 text-left text-[11px] transition-colors cursor-pointer ${
                          phase.active
                            ? 'bg-[var(--np-accent-soft)] text-[var(--np-text)] font-semibold'
                            : 'text-[var(--np-muted)] hover:text-[var(--np-text)] hover:bg-[var(--np-elevated)]'
                        }`}
                      >
                        {phase.completed ? (
                          <CheckCircle2 className="w-3 h-3 text-[var(--np-emerald)] shrink-0" />
                        ) : phase.active ? (
                          <span className="w-2.5 h-2.5 rounded-full bg-[var(--np-accent)] shrink-0 ml-[1px]" />
                        ) : (
                          <Circle className="w-3 h-3 text-[var(--np-muted)]/60 shrink-0" />
                        )}
                        <span className="truncate flex-1">
                          {phase.index}. {phase.title}
                        </span>
                        <span className="text-[9px] font-mono opacity-70">
                          {phase.startTimeMs.toFixed(0)}ms
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* SRS Test Plan Presets Accordion */}
        <Accordion
          title="SRS Test Plan Presets"
          icon={<Zap className="w-3.5 h-3.5 text-[var(--np-amber)]" />}
          open={openAccordions.presets}
          onToggle={() => setOpenAccordions((p) => ({ ...p, presets: !p.presets }))}
        >
          <div className="space-y-1.5">
            {PRESET_LIST.map((preset) => {
              const selected = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onApplyPreset(preset.id)}
                  className={`w-full text-left p-2 rounded-[7px] border transition-colors cursor-pointer ${
                    selected
                      ? 'border-[var(--np-emerald)]/60 bg-[var(--np-emerald-soft)]'
                      : 'border-[var(--np-border)] bg-[var(--np-panel)] hover:bg-[var(--np-elevated)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold text-[var(--np-text)] truncate">
                      {preset.title}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold shrink-0 ${
                        selected
                          ? 'bg-[var(--np-emerald)] text-[#080D18]'
                          : 'bg-[var(--np-elevated)] text-[var(--np-muted)]'
                      }`}
                    >
                      {preset.badge}
                    </span>
                  </div>
                  <div className="text-[10px] text-[var(--np-muted)] mt-0.5">{preset.subtitle}</div>
                </button>
              );
            })}
          </div>
        </Accordion>

        {/* Payload & Framing Accordion */}
        <Accordion
          title="Payload & Framing"
          icon={<Layers className="w-3.5 h-3.5 text-[var(--np-cyan)]" />}
          open={openAccordions.payload}
          onToggle={() => setOpenAccordions((p) => ({ ...p, payload: !p.payload }))}
        >
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[6px] bg-[var(--np-panel)] border border-[var(--np-border)]">
              {(['TEXT', 'FILE'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChange({ payloadMode: mode })}
                  className={`py-1 rounded-[5px] text-[11px] font-semibold cursor-pointer transition-colors ${
                    config.payloadMode === mode
                      ? 'bg-[var(--np-accent)] text-white'
                      : 'text-[var(--np-muted)] hover:text-[var(--np-text)]'
                  }`}
                >
                  {mode === 'TEXT' ? 'Custom Text' : 'Simulated File'}
                </button>
              ))}
            </div>

            {config.payloadMode === 'TEXT' ? (
              <div>
                <label className="block text-[10px] font-semibold text-[var(--np-muted)] mb-1">
                  Message Payload
                </label>
                <textarea
                  rows={2}
                  value={config.messageText}
                  onChange={(e) => onChange({ messageText: e.target.value })}
                  className="w-full rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] px-2.5 py-1.5 text-[11px] font-mono text-[var(--np-text)] resize-y"
                />
                {errMap.get('messageText') && (
                  <p className="text-[10px] text-[var(--np-rose)] mt-0.5">{errMap.get('messageText')}</p>
                )}
              </div>
            ) : (
              <SliderField
                label="File Size"
                value={config.fileSizeBytes}
                min={64}
                max={4096}
                step={64}
                unit=" B"
                onChange={(v) => onChange({ fileSizeBytes: v })}
              />
            )}

            <SliderField
              label="Segment Size (MSS)"
              value={config.segmentSizeBytes}
              min={8}
              max={256}
              step={8}
              unit=" B"
              onChange={(v) => onChange({ segmentSizeBytes: v })}
            />

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-semibold text-[var(--np-muted)] mb-1">
                  Source Port
                </label>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={config.sourcePort}
                  onChange={(e) => onChange({ sourcePort: Number(e.target.value) })}
                  className="w-full rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] px-2 py-1 text-[11px] font-mono text-[var(--np-text)]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-[var(--np-muted)] mb-1">
                  Dest Port
                </label>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={config.destinationPort}
                  onChange={(e) => onChange({ destinationPort: Number(e.target.value) })}
                  className="w-full rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] px-2 py-1 text-[11px] font-mono text-[var(--np-text)]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1">
              {[8080, 9090, 53].map((port) => {
                const name = SOCKET_REGISTRY[port]?.name.split(' ')[0] ?? String(port);
                const selected = config.destinationPort === port && !config.multiSocketDemo;
                return (
                  <button
                    key={port}
                    type="button"
                    onClick={() => onChange({ destinationPort: port, multiSocketDemo: false })}
                    className={`px-2 py-0.5 rounded-[5px] border text-[10px] font-mono cursor-pointer ${
                      selected
                        ? 'border-[var(--np-accent)] bg-[var(--np-accent-soft)] text-[var(--np-accent)] font-semibold'
                        : 'border-[var(--np-border)] bg-[var(--np-panel)] text-[var(--np-muted)] hover:text-[var(--np-text)]'
                    }`}
                  >
                    :{port} {name}
                  </button>
                );
              })}
            </div>

            <label className="flex items-center justify-between gap-2 p-2 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] cursor-pointer">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--np-text)]">
                <Radio className="w-3.5 h-3.5 text-[var(--np-violet)]" />
                Multi-Socket Demux Demo
              </span>
              <input
                type="checkbox"
                checked={config.multiSocketDemo}
                onChange={(e) => onChange({ multiSocketDemo: e.target.checked })}
                className="accent-[#3B82F6]"
              />
            </label>
          </div>
        </Accordion>

        {/* Channel Faults & Flow Control Accordion */}
        <Accordion
          title="Channel Faults & Flow Control"
          icon={<ShieldAlert className="w-3.5 h-3.5 text-[var(--np-rose)]" />}
          open={openAccordions.faults}
          onToggle={() => setOpenAccordions((p) => ({ ...p, faults: !p.faults }))}
        >
          <div className="space-y-3 text-xs">
            <SliderField
              label="Packet Loss"
              value={config.packetLossRate}
              min={0}
              max={50}
              step={1}
              unit="%"
              onChange={(v) => onChange({ packetLossRate: v })}
            />
            <SliderField
              label="Corruption Rate"
              value={config.corruptionRate}
              min={0}
              max={50}
              step={1}
              unit="%"
              onChange={(v) => onChange({ corruptionRate: v })}
            />
            <SliderField
              label="ACK Loss"
              value={config.ackLossRate}
              min={0}
              max={50}
              step={1}
              unit="%"
              onChange={(v) => onChange({ ackLossRate: v })}
            />
            <SliderField
              label="Propagation Delay"
              value={config.propagationDelayMs}
              min={5}
              max={500}
              step={5}
              unit=" ms"
              onChange={(v) => onChange({ propagationDelayMs: v })}
            />

            {usesWindow && (
              <div className="pt-2 border-t border-[var(--np-border)] space-y-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--np-cyan)]">
                  <Gauge className="w-3 h-3" />
                  Window &amp; Flow Control
                </div>
                <SliderField
                  label="Window Size (W)"
                  value={config.windowSize}
                  min={1}
                  max={16}
                  step={1}
                  unit=" seg"
                  onChange={(v) => onChange({ windowSize: v })}
                />
                <SliderField
                  label="Receiver Buffer"
                  value={config.receiverBufferCapacity}
                  min={1}
                  max={32}
                  step={1}
                  unit=" seg"
                  onChange={(v) => onChange({ receiverBufferCapacity: v })}
                />
                {isTcp && (
                  <label className="flex items-center justify-between gap-2 p-2 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] cursor-pointer">
                    <span className="text-[11px] font-medium text-[var(--np-text)]">
                      Slow drain (rwnd throttle)
                    </span>
                    <input
                      type="checkbox"
                      checked={config.constrainedReceiver}
                      onChange={(e) => onChange({ constrainedReceiver: e.target.checked })}
                      className="accent-[#3B82F6]"
                    />
                  </label>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-[var(--np-border)] flex items-center gap-2">
              <div className="flex-1">
                <label className="block text-[10px] font-semibold text-[var(--np-muted)] mb-1">
                  Deterministic Seed
                </label>
                <input
                  type="number"
                  min={1}
                  max={999999}
                  value={config.randomSeed}
                  onChange={(e) => onChange({ randomSeed: Math.max(1, Number(e.target.value) || 1) })}
                  className="w-full rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] px-2 py-1 text-[11px] font-mono text-[var(--np-text)]"
                />
              </div>
              <button
                type="button"
                onClick={() => onChange({ randomSeed: Math.floor(Math.random() * 90000) + 100 })}
                className="mt-4 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] hover:bg-[var(--np-elevated)] text-[11px] text-[var(--np-text)] cursor-pointer"
                title="Randomize seed"
              >
                <Dices className="w-3.5 h-3.5" />
                Rand
              </button>
            </div>
          </div>
        </Accordion>
      </div>
    </aside>
  );
}

function Accordion({
  title,
  icon,
  open,
  onToggle,
  children,
}: {
  title: string;
  icon: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full px-3 py-2.5 flex items-center justify-between text-left hover:bg-[var(--np-elevated)]/50 transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--np-muted)]">
          {icon}
          {title}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[var(--np-muted)] transition-transform ${open ? '' : '-rotate-90'}`}
        />
      </button>
      {open && <div className="px-3 pb-3">{children}</div>}
    </div>
  );
}

function SliderField({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] mb-1">
        <span className="text-[var(--np-muted)] font-medium">{label}</span>
        <span className="font-mono font-semibold text-[var(--np-text)] tabular-nums">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 cursor-pointer"
      />
    </div>
  );
}
