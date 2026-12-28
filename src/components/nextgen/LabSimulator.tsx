import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Footprints,
  Maximize2,
  Play,
  Redo2,
  Save,
  ShieldCheck,
  Square,
  Trash2,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { LabCanvas } from './LabCanvas.tsx';
import { LabDeviceInspector } from './LabDeviceInspector.tsx';
import { LabDevicePalette } from './LabDevicePalette.tsx';
import {
  createLabDevice,
  createSampleTopology,
  isLinkUp,
  pickAutoCable,
  simulateLabTraffic,
  validateLabTopology,
} from './labEngine.ts';
import type {
  LabCableType,
  LabDevice,
  LabDeviceModelId,
  LabPacketHop,
  LabPduEvent,
  LabTool,
  LabTopology,
  LabTrafficProtocol,
  LabValidationHint,
} from './labTypes.ts';

interface LabSimulatorProps {
  pendingPlaceModel?: LabDeviceModelId | null;
  onClearPendingPlace?: () => void;
  onLaunchExplorer: () => void;
}

const LAB_STORAGE_KEY = 'netproto_lab_studio_v1';
const QUICK_START_KEY = 'netproto_lab_hide_quickstart';

function loadSavedTopology(): LabTopology {
  try {
    const raw = localStorage.getItem(LAB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LabTopology;
      if (Array.isArray(parsed.devices) && Array.isArray(parsed.links)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return createSampleTopology();
}

export function LabSimulator({
  pendingPlaceModel,
  onClearPendingPlace,
  onLaunchExplorer,
}: LabSimulatorProps) {
  const [topology, setTopology] = useState<LabTopology>(loadSavedTopology);
  const [past, setPast] = useState<LabTopology[]>([]);
  const [future, setFuture] = useState<LabTopology[]>([]);

  const [viewMode, setViewMode] = useState<'logical' | 'physical'>('logical');
  const [zoom, setZoom] = useState(1);
  const [tool, setTool] = useState<LabTool>('select');
  const [activeCable, setActiveCable] = useState<LabCableType>('auto');
  const [streamProtocol, setStreamProtocol] = useState<LabTrafficProtocol>('TCP');

  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [pendingSourceId, setPendingSourceId] = useState<string | null>(null);
  const [pendingPortPick, setPendingPortPick] = useState<{ a: LabDevice; b: LabDevice } | null>(null);

  const [hints, setHints] = useState<LabValidationHint[]>([]);
  const [showHintsModal, setShowHintsModal] = useState(false);

  const [showQuickStart, setShowQuickStart] = useState(() => {
    try {
      return localStorage.getItem(QUICK_START_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [dontShowAgain, setDontShowAgain] = useState(false);

  const [hops, setHops] = useState<LabPacketHop[]>([]);
  const [pduEvents, setPduEvents] = useState<LabPduEvent[]>([]);
  const [simTotalMs, setSimTotalMs] = useState(0);
  const [simTimeMs, setSimTimeMs] = useState(0);
  const [simRunning, setSimRunning] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const commitTopology = useCallback((next: LabTopology) => {
    setPast((p) => [...p.slice(-19), topology]);
    setFuture([]);
    setTopology(next);
  }, [topology]);

  const placeDevice = useCallback(
    (modelId: LabDeviceModelId, x?: number, y?: number) => {
      const idx = topology.devices.length;
      const dev = createLabDevice(
        modelId,
        x ?? 180 + (idx % 5) * 140,
        y ?? 160 + Math.floor(idx / 5) * 130,
        topology.devices
      );
      commitTopology({ ...topology, devices: [...topology.devices, dev] });
      setSelectedDeviceId(dev.id);
      setTool('select');
    },
    [commitTopology, topology]
  );

  useEffect(() => {
    if (pendingPlaceModel) {
      placeDevice(pendingPlaceModel);
      onClearPendingPlace?.();
    }
  }, [onClearPendingPlace, pendingPlaceModel, placeDevice]);

  // Playback loop for multi-hop packet animations
  useEffect(() => {
    if (!simRunning) return;
    let rafId = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(80, now - prev);
      prev = now;
      setSimTimeMs((cur) => {
        const next = cur + dt;
        if (next >= simTotalMs) {
          setSimRunning(false);
          return simTotalMs;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [simRunning, simTotalMs]);

  const runTraffic = useCallback(
    (srcId: string, dstId: string, proto: LabTrafficProtocol) => {
      const res = simulateLabTraffic(topology, srcId, dstId, proto, 42);
      setHops(res.hops);
      setPduEvents(res.events);
      setSimTotalMs(res.totalMs);
      setSimTimeMs(0);
      setSimRunning(res.hops.length > 0);
    },
    [topology]
  );

  const handleRunDefault = () => {
    const ends = topology.devices.filter((d) => d.category === 'END');
    if (ends.length >= 2) {
      runTraffic(ends[0].id, ends[ends.length - 1].id, streamProtocol);
    } else {
      setHints(validateLabTopology(topology));
      setShowHintsModal(true);
    }
  };

  const handleTraceStep = () => {
    if (hops.length === 0) {
      handleRunDefault();
      return;
    }
    setSimRunning(false);
    const nextHop = hops.find((h) => h.startMs > simTimeMs + 5);
    setSimTimeMs(nextHop ? nextHop.startMs + (nextHop.endMs - nextHop.startMs) * 0.5 : simTotalMs);
  };

  const handleStartPairClick = (deviceId: string) => {
    if (!pendingSourceId) {
      setPendingSourceId(deviceId);
      return;
    }
    if (pendingSourceId === deviceId) {
      setPendingSourceId(null);
      return;
    }
    const a = topology.devices.find((d) => d.id === pendingSourceId);
    const b = topology.devices.find((d) => d.id === deviceId);
    setPendingSourceId(null);
    if (!a || !b) return;

    if (tool === 'cable') {
      setPendingPortPick({ a, b });
    } else if (tool === 'pdu-ping') {
      runTraffic(a.id, b.id, 'ICMP');
    } else if (tool === 'pdu-stream') {
      runTraffic(a.id, b.id, streamProtocol);
    }
  };

  const handleConfirmPortLink = (aPortId: string, bPortId: string) => {
    if (!pendingPortPick) return;
    const cable =
      activeCable === 'auto'
        ? pickAutoCable(pendingPortPick.a, pendingPortPick.b)
        : activeCable;
    commitTopology({
      ...topology,
      links: [
        ...topology.links,
        {
          id: `lnk-${Date.now()}`,
          cableType: cable,
          aDeviceId: pendingPortPick.a.id,
          aPortId,
          bDeviceId: pendingPortPick.b.id,
          bPortId,
        },
      ],
    });
    setPendingPortPick(null);
  };

  const handleUndo = () => {
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    setFuture((f) => [topology, ...f]);
    setPast((p) => p.slice(0, -1));
    setTopology(prev);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setPast((p) => [...p, topology]);
    setFuture((f) => f.slice(1));
    setTopology(next);
  };

  const handleSave = () => {
    try {
      localStorage.setItem(LAB_STORAGE_KEY, JSON.stringify(topology));
      setSaveToast('Lab saved');
      window.setTimeout(() => setSaveToast(null), 1800);
    } catch {
      setSaveToast('Save failed');
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(topology, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'netproto-lab-topology.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as LabTopology;
        if (Array.isArray(parsed.devices) && Array.isArray(parsed.links)) {
          commitTopology(parsed);
          setSaveToast('Loaded JSON');
          window.setTimeout(() => setSaveToast(null), 1800);
        }
      } catch {
        setSaveToast('Invalid JSON');
      }
    };
    reader.readAsText(file);
  };

  const selectedDevice = useMemo(
    () => topology.devices.find((d) => d.id === selectedDeviceId) ?? null,
    [selectedDeviceId, topology.devices]
  );

  const linksUp = useMemo(
    () => topology.links.filter((l) => isLinkUp(l, topology.devices)).length,
    [topology]
  );

  const guidanceText =
    tool === 'cable'
      ? pendingSourceId
        ? 'Select a destination device to pick interface ports'
        : 'Click the first device to start a cable connection'
      : tool === 'pdu-ping'
      ? pendingSourceId
        ? 'Click destination host to send ICMP Echo'
        : 'Click source host to ping'
      : tool === 'pdu-stream'
      ? pendingSourceId
        ? `Click destination host to stream ${streamProtocol}`
        : `Click source host to send ${streamProtocol} stream`
      : tool === 'delete'
      ? 'Click any device or link to remove it'
      : 'Click a device to inspect or drag to reposition';

  const closeQuickStart = (loadSample = false) => {
    if (dontShowAgain) {
      try {
        localStorage.setItem(QUICK_START_KEY, '1');
      } catch {
        // ignore
      }
    }
    if (loadSample) {
      commitTopology(createSampleTopology());
    }
    setShowQuickStart(false);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 h-[calc(100vh-48px)] overflow-hidden bg-[var(--np-bg)]">
      {/* Top Studio Toolbar */}
      <div className="px-3 py-1.5 bg-[var(--np-shell)] border-b border-[var(--np-border)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Logical | Physical */}
          <div className="inline-flex p-0.5 rounded-[6px] bg-[var(--np-panel)] border border-[var(--np-border)]">
            {(['logical', 'physical'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`px-2.5 py-1 rounded-[4px] text-[11px] font-semibold capitalize cursor-pointer ${
                  viewMode === m
                    ? 'bg-[var(--np-accent)] text-white'
                    : 'text-[var(--np-muted)] hover:text-[var(--np-text)]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <ToolbarIconBtn onClick={handleUndo} disabled={past.length === 0} title="Undo" icon={<Undo2 className="w-3.5 h-3.5" />} />
          <ToolbarIconBtn onClick={handleRedo} disabled={future.length === 0} title="Redo" icon={<Redo2 className="w-3.5 h-3.5" />} />
          <ToolbarIconBtn onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))} title="Zoom Out" icon={<ZoomOut className="w-3.5 h-3.5" />} />
          <ToolbarIconBtn onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(1)))} title="Zoom In" icon={<ZoomIn className="w-3.5 h-3.5" />} />
          <ToolbarIconBtn onClick={() => setZoom(1)} title="Fit Screen" icon={<Maximize2 className="w-3.5 h-3.5" />} />
          <ToolbarIconBtn
            onClick={() => {
              commitTopology({ devices: [], links: [] });
              setSelectedDeviceId(null);
              setHops([]);
              setPduEvents([]);
            }}
            title="Clear Canvas"
            icon={<Trash2 className="w-3.5 h-3.5" />}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setHints(validateLabTopology(topology));
              setShowHintsModal(true);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] hover:border-[var(--np-amber)] text-[11px] font-semibold text-[var(--np-text)] cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--np-amber)]" />
            Validate Lab
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] hover:bg-[var(--np-elevated)] text-[11px] font-semibold text-[var(--np-text)] cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-[var(--np-cyan)]" />
            {saveToast ?? 'Save'}
          </button>
          <ToolbarIconBtn onClick={handleExportJson} title="Export topology JSON" icon={<Download className="w-3.5 h-3.5" />} />
          <ToolbarIconBtn onClick={() => fileInputRef.current?.click()} title="Import topology JSON" icon={<Upload className="w-3.5 h-3.5" />} />
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleImportJson(file);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={handleTraceStep}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-elevated)] text-[11px] font-semibold text-[var(--np-text)] cursor-pointer"
          >
            <Footprints className="w-3.5 h-3.5 text-[var(--np-violet)]" />
            Trace
          </button>
          <button
            type="button"
            onClick={handleRunDefault}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-[6px] bg-[var(--np-emerald)] hover:brightness-110 text-[#080D18] text-[11px] font-bold cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Run
          </button>
          <button
            type="button"
            onClick={() => setSimRunning(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-[var(--np-rose)]/40 bg-[var(--np-rose-soft)] text-[var(--np-rose)] text-[11px] font-semibold cursor-pointer"
          >
            <Square className="w-3 h-3" />
            Stop
          </button>
        </div>
      </div>

      {/* 3-Column Studio */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <div className="w-full lg:w-[248px] shrink-0 max-h-[260px] lg:max-h-none">
          <LabDevicePalette
            activeCable={activeCable}
            cableToolActive={tool === 'cable'}
            onPlaceDevice={(m) => placeDevice(m)}
            onSelectCable={(c) => {
              setActiveCable(c);
              setTool('cable');
              setPendingSourceId(null);
            }}
          />
        </div>

        <LabCanvas
          topology={topology}
          viewMode={viewMode}
          zoom={zoom}
          tool={tool}
          activeCable={activeCable}
          streamProtocol={streamProtocol}
          selectedDeviceId={selectedDeviceId}
          pendingSourceId={pendingSourceId}
          activeHops={hops}
          currentTimeMs={simTimeMs}
          pduEvents={pduEvents}
          onToolChange={(t) => {
            setTool(t);
            setPendingSourceId(null);
          }}
          onStreamProtocolChange={setStreamProtocol}
          onSelectDevice={setSelectedDeviceId}
          onMoveDevice={(id, x, y) =>
            setTopology((prev) => ({
              ...prev,
              devices: prev.devices.map((d) => (d.id === id ? { ...d, x, y } : d)),
            }))
          }
          onDropNewDevice={(m, x, y) => placeDevice(m, x, y)}
          onDeleteDevice={(id) => {
            commitTopology({
              devices: topology.devices.filter((d) => d.id !== id),
              links: topology.links.filter((l) => l.aDeviceId !== id && l.bDeviceId !== id),
            });
            if (selectedDeviceId === id) setSelectedDeviceId(null);
          }}
          onDeleteLink={(linkId) =>
            commitTopology({ ...topology, links: topology.links.filter((l) => l.id !== linkId) })
          }
          onStartPairClick={handleStartPairClick}
          pendingPortPick={pendingPortPick}
          onConfirmPortLink={handleConfirmPortLink}
          onCancelPortPick={() => setPendingPortPick(null)}
        />

        <div className="w-full lg:w-[296px] shrink-0 max-h-[300px] lg:max-h-none">
          <LabDeviceInspector
            topology={topology}
            device={selectedDevice}
            onClose={() => setSelectedDeviceId(null)}
            onUpdateDevice={(id, updater) =>
              setTopology((prev) => ({
                ...prev,
                devices: prev.devices.map((d) => (d.id === id ? updater(d) : d)),
              }))
            }
            onAnimateTraffic={runTraffic}
            onLaunchInExplorer={onLaunchExplorer}
          />
        </div>
      </div>

      {/* Bottom Status Bar */}
      <footer className="h-7 px-3 bg-[var(--np-shell)] border-t border-[var(--np-border)] flex items-center justify-between gap-3 text-[11px] font-mono shrink-0">
        <span className="inline-flex items-center gap-2 text-[var(--np-text)] truncate">
          <span className={`w-2 h-2 rounded-full ${simRunning ? 'bg-[var(--np-emerald)]' : 'bg-[var(--np-cyan)]'}`} />
          Simulation {simRunning ? 'Running' : 'Ready'} · Events: {pduEvents.length} · Links: {linksUp} UP
        </span>
        <span className="hidden md:inline text-[var(--np-muted)] font-sans truncate">{guidanceText}</span>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setHints(validateLabTopology(topology));
              setShowHintsModal(true);
            }}
            className="text-[10px] px-1.5 py-0.5 rounded border border-[var(--np-border)] bg-[var(--np-panel)] text-[var(--np-amber)] cursor-pointer"
          >
            Validate Hints
          </button>
          <span className="text-[var(--np-muted)] tabular-nums">{Math.round(zoom * 100)}%</span>
        </div>
      </footer>

      {/* Quick Start Modal */}
      {showQuickStart && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4" onClick={() => closeQuickStart(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="NetProto Lab Studio Quick Start"
            className="w-full max-w-md rounded-xl border border-[var(--np-border-strong)] bg-[var(--np-panel)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[var(--np-shell)] border-b border-[var(--np-border)] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[var(--np-text)]">NetProto Lab Studio</h3>
                <p className="text-[11px] text-[var(--np-muted)]">Multi-hop topology builder &amp; CLI diagnostics</p>
              </div>
              <button type="button" onClick={() => closeQuickStart(false)} className="text-[var(--np-muted)] hover:text-[var(--np-text)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { step: '1. Add devices', desc: 'Click or drag PCs, switches, routers, or WAN clouds.' },
                  { step: '2. Connect ports', desc: 'Choose a cable and select interfaces on two nodes.' },
                  { step: '3. Validate labs', desc: 'Audit cabling, UP/DOWN ports, subnets & gateways.' },
                  { step: '4. Save progress', desc: 'Persist to browser storage or export JSON.' },
                ].map((s) => (
                  <div key={s.step} className="p-2.5 rounded-[8px] border border-[var(--np-border)] bg-[var(--np-elevated)]">
                    <div className="font-bold text-[var(--np-cyan)]">{s.step}</div>
                    <p className="text-[11px] text-[var(--np-muted)] mt-0.5">{s.desc}</p>
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2 text-[11px] text-[var(--np-muted)] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={dontShowAgain}
                  onChange={(e) => setDontShowAgain(e.target.checked)}
                  className="accent-[#3B82F6]"
                />
                Don&apos;t show again
              </label>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => closeQuickStart(false)}
                  className="px-3 py-1.5 rounded-[6px] border border-[var(--np-border)] text-[var(--np-text)] font-medium cursor-pointer"
                >
                  Start Now
                </button>
                <button
                  type="button"
                  onClick={() => closeQuickStart(true)}
                  className="px-3.5 py-1.5 rounded-[6px] bg-[var(--np-emerald)] text-[#080D18] font-bold cursor-pointer"
                >
                  Load Sample Topology
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Validate Lab Diagnostics Modal */}
      {showHintsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setShowHintsModal(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Lab validation report"
            className="w-full max-w-md rounded-xl border border-[var(--np-border-strong)] bg-[var(--np-panel)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[var(--np-shell)] border-b border-[var(--np-border)] flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--np-text)]">Topology Validation Report</span>
              <button type="button" onClick={() => setShowHintsModal(false)} className="text-[var(--np-muted)] hover:text-[var(--np-text)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2 max-h-80 overflow-y-auto">
              {hints.map((h) => (
                <div
                  key={h.id}
                  className={`p-2.5 rounded-[8px] border flex items-start gap-2 text-xs ${
                    h.severity === 'ok'
                      ? 'border-[var(--np-emerald)]/40 bg-[var(--np-emerald-soft)] text-[var(--np-emerald)]'
                      : h.severity === 'error'
                      ? 'border-[var(--np-rose)]/40 bg-[var(--np-rose-soft)] text-[var(--np-rose)]'
                      : 'border-[var(--np-amber)]/40 bg-[var(--np-amber-soft)] text-[var(--np-amber)]'
                  }`}
                >
                  {h.severity === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-bold">{h.title}</div>
                    <div className="text-[11px] opacity-90">{h.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ToolbarIconBtn({
  onClick,
  disabled,
  title,
  icon,
}: {
  onClick: () => void;
  disabled?: boolean;
  title: string;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className="p-1.5 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] hover:bg-[var(--np-elevated)] text-[var(--np-muted)] hover:text-[var(--np-text)] disabled:opacity-40 cursor-pointer"
    >
      {icon}
    </button>
  );
}
