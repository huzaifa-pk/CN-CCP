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
import { ConfigPanel } from './components/ConfigPanel.tsx';
import { EventLog } from './components/EventLog.tsx';
import { Header, type WorkspaceTab } from './components/Header.tsx';
import { HeaderInspector } from './components/HeaderInspector.tsx';
import { MetricsComparison } from './components/MetricsComparison.tsx';
import { PacketLadder } from './components/PacketLadder.tsx';
import { PlaybackControls } from './components/PlaybackControls.tsx';
import { SegmentationView } from './components/SegmentationView.tsx';
import { TelemetryStrip } from './components/TelemetryStrip.tsx';
import { deleteSavedRun, loadSavedRuns, saveSimulationRun } from './lib/storage.ts';

function findEventIndexAtTime(events: PacketEvent[], timeMs: number): number {
  let idx = -1;
  for (let i = 0; i < events.length; i++) {
    if (events[i].simTimeMs <= timeMs + 0.01) idx = i;
    else break;
  }
  return Math.max(0, idx);
}

export default function App() {
  const [config, setConfig] = useState<SimulationConfig>(DEFAULT_CONFIG);
  const [activePreset, setActivePreset] = useState<PresetId | null>('NORMAL');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('SIMULATOR');
  const [savedRuns, setSavedRuns] = useState<SavedRunRecord[]>([]);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [selectedFlightId, setSelectedFlightId] = useState<string | null>(null);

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

  // Jump cleanly to end-of-trace when switching protocols or scenarios? Start at full preview so users see an immediate live diagram, or 0 for stepping.
  // Showing the complete trace immediately on config change gives instant visual feedback during live classroom demos.
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTimeMs(result.metrics.completionTimeMs);
    setSelectedFlightId(null);
    setSaveState('idle');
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

  const selectedFlight: FlightPacket | null = useMemo(() => {
    if (!selectedFlightId) return null;
    return result.flights.find((f) => f.id === selectedFlightId) ?? null;
  }, [result.flights, selectedFlightId]);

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

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        protocol={result.config.protocol}
        seed={result.config.randomSeed}
        eventCount={result.events.length}
        savedCount={savedRuns.length}
        deliveryStatus={result.metrics.deliveryStatus}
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
    </div>
  );
}
