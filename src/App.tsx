import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CHANNEL_PRESETS,
  DEFAULT_CONFIG,
  runComparisonBatch,
  runSimulation,
  validateConfig,
} from './engine/simulator.ts';
import type {
  FlightPacket,
  PacketEvent,
  PresetId,
  SavedRunRecord,
  SimulationConfig,
} from './engine/types.ts';
import { AiTutorialGuide } from './components/AiTutorialGuide.tsx';
import { ConfigPanel } from './components/ConfigPanel.tsx';
import { EventLog } from './components/EventLog.tsx';
import { Header, type UiMode, type WorkspaceTab } from './components/Header.tsx';
import { HeaderInspector } from './components/HeaderInspector.tsx';
import { LivePacketTransit } from './components/LivePacketTransit.tsx';
import { MetricsComparison } from './components/MetricsComparison.tsx';
import { PacketLadder } from './components/PacketLadder.tsx';
import { PlaybackControls } from './components/PlaybackControls.tsx';
import { SegmentationView } from './components/SegmentationView.tsx';
import { TelemetryStrip } from './components/TelemetryStrip.tsx';
import {
  buildStateSnapshot,
  type ConfigureSimArgs,
  type CopilotToolHandlers,
} from './lib/gemini.ts';
import { deleteSavedRun, loadSavedRuns, saveSimulationRun } from './lib/storage.ts';

const UI_MODE_STORAGE_KEY = 'netproto_ui_mode';

function resolveInitialUiMode(): UiMode {
  try {
    const params = new URLSearchParams(window.location.search);
    const param = params.get('ui');
    if (param === 'nextgen') return 'nextgen';
    if (param === 'legacy') return 'legacy';

    const stored = localStorage.getItem(UI_MODE_STORAGE_KEY);
    if (stored === 'nextgen' || stored === 'legacy') return stored;
  } catch {
    // ignore URL/localStorage access errors
  }
  // Strictly default to Legacy Mode so submitted UI is always shown on first visit
  return 'legacy';
}

function findEventIndexAtTime(events: PacketEvent[], timeMs: number): number {
  let idx = -1;
  for (let i = 0; i < events.length; i++) {
    if (events[i].simTimeMs <= timeMs + 0.01) idx = i;
    else break;
  }
  return Math.max(0, idx);
}

export default function App() {
  const [uiMode, setUiMode] = useState<UiMode>(resolveInitialUiMode);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);

  const [config, setConfig] = useState<SimulationConfig>(DEFAULT_CONFIG);
  const [activePreset, setActivePreset] = useState<PresetId | null>('NORMAL');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('SIMULATOR');
  const [savedRuns, setSavedRuns] = useState<SavedRunRecord[]>([]);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [selectedFlightId, setSelectedFlightId] = useState<string | null>(null);

  // Supports AI / Guided Tour calling configure_simulation + control_playback("play") back-to-back
  const pendingAutoPlayRef = useRef<'none' | 'play' | 'reset'>('none');

  const errors = useMemo(() => validateConfig(config), [config]);

  // Keep last valid config so engine never crashes while user edits inputs
  const lastValidConfigRef = useRef<SimulationConfig>(DEFAULT_CONFIG);
  const effectiveConfig = useMemo(() => {
    if (errors.length === 0) {
      lastValidConfigRef.current = config;
      return config;
    }
    return lastValidConfigRef.current;
  }, [config, errors]);

  const result = useMemo(() => runSimulation(effectiveConfig), [effectiveConfig]);
  const totalTimeMs = result.metrics.completionTimeMs;

  // Load persisted runs once on mount
  useEffect(() => {
    loadSavedRuns().then(setSavedRuns);
  }, []);

  // Reset timeline on config/protocol change (honoring pending AI/Tour playback trigger)
  useEffect(() => {
    const pending = pendingAutoPlayRef.current;
    pendingAutoPlayRef.current = 'none';
    setSelectedFlightId(null);
    setSaveState('idle');

    if (pending === 'play') {
      setCurrentTimeMs(0);
      setIsPlaying(true);
    } else if (pending === 'reset') {
      setIsPlaying(false);
      setCurrentTimeMs(0);
    } else {
      setIsPlaying(false);
      setCurrentTimeMs(result.metrics.completionTimeMs);
    }
  }, [result.id, result.metrics.completionTimeMs]);

  // Animation loop
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let prevTs = performance.now();

    const tick = (nowTs: number) => {
      const dtSec = Math.min(0.1, (nowTs - prevTs) / 1000);
      prevTs = nowTs;
      // 1x speed advances 110 simulated ms per real second for comfortable classroom viewing
      const simDelta = dtSec * 110 * speed;

      setCurrentTimeMs((prev) => {
        const next = prev + simDelta;
        if (next >= totalTimeMs) {
          setIsPlaying(false);
          return totalTimeMs;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, speed, totalTimeMs]);

  const currentEventIndex = useMemo(
    () => findEventIndexAtTime(result.events, currentTimeMs),
    [result.events, currentTimeMs]
  );
  const currentSnapshot = result.snapshots[currentEventIndex] ?? null;

  // Keep fresh refs for async Gemini function calling
  const latestConfigRef = useRef(effectiveConfig);
  const latestResultRef = useRef(result);
  const latestSnapshotRef = useRef(currentSnapshot);
  const latestTimeRef = useRef(currentTimeMs);
  const latestEventIdxRef = useRef(currentEventIndex);

  latestConfigRef.current = effectiveConfig;
  latestResultRef.current = result;
  latestSnapshotRef.current = currentSnapshot;
  latestTimeRef.current = currentTimeMs;
  latestEventIdxRef.current = currentEventIndex;

  const selectedFlight: FlightPacket | null = useMemo(() => {
    if (!selectedFlightId) return null;
    return result.flights.find((f) => f.id === selectedFlightId) ?? null;
  }, [result.flights, selectedFlightId]);

  const handleToggleUiMode = useCallback(() => {
    setUiMode((prev) => {
      const next: UiMode = prev === 'legacy' ? 'nextgen' : 'legacy';
      try {
        localStorage.setItem(UI_MODE_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      if (next === 'legacy') {
        setAiDrawerOpen(false);
      }
      return next;
    });
  }, []);

  const handleConfigChange = useCallback((patch: Partial<SimulationConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
    if (
      patch.packetLossRate !== undefined ||
      patch.ackLossRate !== undefined ||
      patch.corruptionRate !== undefined ||
      patch.receiverBufferCapacity !== undefined ||
      patch.constrainedReceiver !== undefined
    ) {
      setActivePreset(null);
    }
  }, []);

  const handleApplyPreset = useCallback((presetId: PresetId) => {
    setActivePreset(presetId);
    setConfig((prev) => ({ ...prev, ...CHANNEL_PRESETS[presetId].patch }));
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      setIsPlaying(false);
    } else {
      if (currentTimeMs >= totalTimeMs - 0.5) {
        setCurrentTimeMs(0);
      }
      setIsPlaying(true);
    }
  }, [isPlaying, currentTimeMs, totalTimeMs]);

  const handlePlayFromStart = useCallback(() => {
    setActiveTab('SIMULATOR');
    setCurrentTimeMs(0);
    setIsPlaying(true);
  }, []);

  const handleStepForward = useCallback(() => {
    setIsPlaying(false);
    const nextIdx = Math.min(result.events.length - 1, currentEventIndex + 1);
    const evt = result.events[nextIdx];
    if (evt) {
      setCurrentTimeMs(evt.simTimeMs);
      if (evt.flightId) setSelectedFlightId(evt.flightId);
    }
  }, [result.events, currentEventIndex]);

  const handleStepBack = useCallback(() => {
    setIsPlaying(false);
    const prevIdx = Math.max(0, currentEventIndex - 1);
    const evt = result.events[prevIdx];
    if (evt) {
      setCurrentTimeMs(evt.simTimeMs);
      if (evt.flightId) setSelectedFlightId(evt.flightId);
    }
  }, [result.events, currentEventIndex]);

  const handleReset = useCallback(() => {
    setIsPlaying(false);
    setCurrentTimeMs(0);
    setSelectedFlightId(null);
  }, []);

  const handleSaveRun = useCallback(async () => {
    setSaveState('saving');
    const scenarioLabel = activePreset ? CHANNEL_PRESETS[activePreset].title.split(':')[0] : 'Custom';
    const label = `${scenarioLabel} · ${result.config.protocol} (seed ${result.config.randomSeed})`;
    const saved = await saveSimulationRun(result, label);
    setSavedRuns((prev) => [saved, ...prev]);
    setSaveState('saved');
    setTimeout(() => setSaveState('idle'), 2000);
  }, [activePreset, result]);

  const handleRunBenchmark = useCallback(async () => {
    const batch = runComparisonBatch(effectiveConfig);
    const scenarioLabel = activePreset ? CHANNEL_PRESETS[activePreset].title.split(':')[0] : 'Custom';
    const newRecords: SavedRunRecord[] = [];
    for (const r of batch) {
      const label = `${scenarioLabel} Benchmark · ${r.config.protocol} (seed ${r.config.randomSeed})`;
      const saved = await saveSimulationRun(r, label);
      newRecords.push(saved);
    }
    setSavedRuns((prev) => [...newRecords.reverse(), ...prev]);
  }, [activePreset, effectiveConfig]);

  const handleDeleteRun = useCallback(async (record: SavedRunRecord) => {
    await deleteSavedRun(record);
    setSavedRuns((prev) => prev.filter((r) => r.id !== record.id));
  }, []);

  const handleJumpToEvent = useCallback((_idx: number, evt: PacketEvent) => {
    setIsPlaying(false);
    setCurrentTimeMs(evt.simTimeMs);
    if (evt.flightId) setSelectedFlightId(evt.flightId);
    setActiveTab('SIMULATOR');
  }, []);

  // Gemini AI Copilot tool handlers
  const copilotHandlers: CopilotToolHandlers = useMemo(
    () => ({
      configureSimulation: (args: ConfigureSimArgs) => {
        const patch: Partial<SimulationConfig> = {};
        const notes: string[] = [];

        if (args.preset && CHANNEL_PRESETS[args.preset]) {
          Object.assign(patch, CHANNEL_PRESETS[args.preset].patch);
          setActivePreset(args.preset);
          notes.push(`Preset=${args.preset}`);
        } else if (
          args.packetLossRate !== undefined ||
          args.ackLossRate !== undefined ||
          args.corruptionRate !== undefined ||
          args.receiverBufferCapacity !== undefined
        ) {
          setActivePreset(null);
        }

        if (args.protocol) {
          patch.protocol = args.protocol;
          notes.push(`Protocol=${args.protocol}`);
        }
        if (typeof args.packetLossRate === 'number') {
          patch.packetLossRate = Math.max(0, Math.min(50, args.packetLossRate));
          notes.push(`Loss=${patch.packetLossRate}%`);
        }
        if (typeof args.ackLossRate === 'number') {
          patch.ackLossRate = Math.max(0, Math.min(50, args.ackLossRate));
          notes.push(`ACKLoss=${patch.ackLossRate}%`);
        }
        if (typeof args.corruptionRate === 'number') {
          patch.corruptionRate = Math.max(0, Math.min(50, args.corruptionRate));
          notes.push(`Corrupt=${patch.corruptionRate}%`);
        }
        if (typeof args.propagationDelayMs === 'number') {
          patch.propagationDelayMs = Math.max(5, Math.min(500, args.propagationDelayMs));
          notes.push(`Delay=${patch.propagationDelayMs}ms`);
        }
        if (typeof args.windowSize === 'number') {
          patch.windowSize = Math.max(1, Math.min(16, Math.round(args.windowSize)));
          notes.push(`W=${patch.windowSize}`);
        }
        if (typeof args.receiverBufferCapacity === 'number') {
          patch.receiverBufferCapacity = Math.max(1, Math.min(32, Math.round(args.receiverBufferCapacity)));
          notes.push(`Buf=${patch.receiverBufferCapacity}`);
        }
        if (typeof args.multiSocketDemo === 'boolean') {
          patch.multiSocketDemo = args.multiSocketDemo;
          notes.push(`MultiSocket=${args.multiSocketDemo ? 'ON' : 'OFF'}`);
        }
        if (typeof args.randomSeed === 'number') {
          patch.randomSeed = Math.max(1, Math.round(args.randomSeed));
          notes.push(`seed=${patch.randomSeed}`);
        }

        setActiveTab('SIMULATOR');
        setConfig((prev) => ({ ...prev, ...patch }));
        return notes.length > 0 ? notes.join(', ') : 'Config applied';
      },
      controlPlayback: (action) => {
        if (action === 'play') {
          pendingAutoPlayRef.current = 'play';
          setActiveTab('SIMULATOR');
          setCurrentTimeMs(0);
          setIsPlaying(true);
          return 'Playback: PLAY from 0ms';
        }
        if (action === 'pause') {
          pendingAutoPlayRef.current = 'none';
          setIsPlaying(false);
          return 'Playback: PAUSE';
        }
        if (action === 'reset') {
          pendingAutoPlayRef.current = 'reset';
          setIsPlaying(false);
          setCurrentTimeMs(0);
          return 'Playback: RESET to 0ms';
        }
        // step_forward
        setIsPlaying(false);
        const r = latestResultRef.current;
        const nextIdx = Math.min(r.events.length - 1, latestEventIdxRef.current + 1);
        const evt = r.events[nextIdx];
        if (evt) {
          setCurrentTimeMs(evt.simTimeMs);
          if (evt.flightId) setSelectedFlightId(evt.flightId);
        }
        return `Playback: STEP -> evt #${nextIdx + 1}`;
      },
      inspectCurrentState: () =>
        buildStateSnapshot(
          latestConfigRef.current,
          latestResultRef.current,
          latestSnapshotRef.current,
          latestTimeRef.current
        ),
    }),
    []
  );

  const isNextGen = uiMode === 'nextgen';

  return (
    <div
      className={
        isNextGen
          ? 'nextgen-lab min-h-screen flex flex-col text-slate-900'
          : 'min-h-screen flex flex-col bg-slate-50 text-slate-900'
      }
    >
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        protocol={result.config.protocol}
        seed={result.config.randomSeed}
        eventCount={result.events.length}
        savedCount={savedRuns.length}
        deliveryStatus={result.metrics.deliveryStatus}
        uiMode={uiMode}
        onToggleUiMode={handleToggleUiMode}
        onOpenAiGuide={isNextGen ? () => setAiDrawerOpen(true) : undefined}
      />

      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Left Sidebar Configuration Panel */}
        <div className="w-full lg:w-[320px] xl:w-[340px] shrink-0 lg:h-[calc(100vh-100px)] lg:sticky lg:top-[100px]">
          <ConfigPanel
            config={config}
            errors={errors}
            activePreset={activePreset}
            onChange={handleConfigChange}
            onApplyPreset={handleApplyPreset}
          />
        </div>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 p-4 lg:p-5 space-y-4">
          {activeTab === 'SIMULATOR' && (
            <>
              <PlaybackControls
                isPlaying={isPlaying}
                speed={speed}
                currentTimeMs={currentTimeMs}
                totalTimeMs={totalTimeMs}
                currentEventIndex={currentEventIndex}
                totalEvents={result.events.length}
                narration={currentSnapshot?.narration ?? ''}
                saveState={saveState}
                onTogglePlay={handleTogglePlay}
                onStepBack={handleStepBack}
                onStepForward={handleStepForward}
                onReset={handleReset}
                onSpeedChange={setSpeed}
                onScrub={(t) => {
                  setIsPlaying(false);
                  setCurrentTimeMs(t);
                }}
                onSaveRun={handleSaveRun}
              />

              {/* Next-Gen Mode: Real-Time End-to-End Packet Transit Canvas */}
              {isNextGen && (
                <LivePacketTransit
                  result={result}
                  currentTimeMs={currentTimeMs}
                  totalTimeMs={totalTimeMs}
                  snapshot={currentSnapshot}
                  isPlaying={isPlaying}
                  selectedFlightId={selectedFlightId}
                  onSelectFlight={(f) => setSelectedFlightId(f.id)}
                  onPlayFromStart={handlePlayFromStart}
                />
              )}

              <TelemetryStrip
                protocol={result.config.protocol}
                totalSegments={result.segments.length}
                snapshot={currentSnapshot}
                metrics={result.metrics}
              />

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                <div className="xl:col-span-8 min-w-0">
                  <PacketLadder
                    flights={result.flights}
                    events={result.events}
                    currentTimeMs={currentTimeMs}
                    totalTimeMs={totalTimeMs}
                    selectedFlightId={selectedFlightId}
                    onSelectFlight={(f) => setSelectedFlightId(f.id)}
                  />
                </div>
                <div className="xl:col-span-4 min-w-0 xl:sticky xl:top-[116px]">
                  <HeaderInspector
                    flight={selectedFlight}
                    onClose={() => setSelectedFlightId(null)}
                  />
                </div>
              </div>
            </>
          )}

          {activeTab === 'EVENTS' && (
            <EventLog
              result={result}
              currentEventIndex={currentEventIndex}
              onJumpToEvent={handleJumpToEvent}
            />
          )}

          {activeTab === 'METRICS' && (
            <MetricsComparison
              result={result}
              savedRuns={savedRuns}
              onSaveRun={handleSaveRun}
              onRunBenchmark={handleRunBenchmark}
              onDeleteRun={handleDeleteRun}
              onSwitchToTcp={() => handleConfigChange({ protocol: 'TCP' })}
            />
          )}

          {activeTab === 'SEGMENTATION' && <SegmentationView result={result} />}
        </main>
      </div>

      {/* Gemini AI Tutorial Guide (Next-Gen Mode only) */}
      {isNextGen && (
        <AiTutorialGuide
          isOpen={aiDrawerOpen}
          onClose={() => setAiDrawerOpen(false)}
          onOpen={() => setAiDrawerOpen(true)}
          handlers={copilotHandlers}
        />
      )}
    </div>
  );
}
