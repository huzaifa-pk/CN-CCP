import { useMemo } from 'react';
import { BarChart3, Layers, X } from 'lucide-react';
import type {
  FlightPacket,
  PacketEvent,
  PresetId,
  SavedRunRecord,
  SimulationConfig,
  SimulationResult,
  TimelineSnapshot,
  ValidationError,
} from '../../engine/types.ts';
import { MetricsComparison } from '../MetricsComparison.tsx';
import { SegmentationView } from '../SegmentationView.tsx';
import { IsometricTopologyCanvas, type ExplorerDiagramView } from './IsometricTopologyCanvas.tsx';
import type { NextGenTheme } from './NextGenHeader.tsx';
import { PacketCaptureConsole } from './PacketCaptureConsole.tsx';
import { ProtocolLibrarySidebar } from './ProtocolLibrarySidebar.tsx';
import { deriveProtocolPhases } from './protocolPhases.ts';
import { StepAndInspectorPanel } from './StepAndInspectorPanel.tsx';

export type ExplorerModalView = null | 'analytics' | 'segmentation';

interface ProtocolExplorerProps {
  config: SimulationConfig;
  errors: ValidationError[];
  activePreset: PresetId | null;
  result: SimulationResult;
  snapshot: TimelineSnapshot | null;
  savedRuns: SavedRunRecord[];
  isLoadingRuns: boolean;
  currentTimeMs: number;
  totalTimeMs: number;
  currentEventIndex: number;
  isPlaying: boolean;
  speed: number;
  selectedFlight: FlightPacket | null;
  selectedFlightId: string | null;
  saveState: 'idle' | 'saving' | 'saved';
  theme: NextGenTheme;
  sidebarOpen: boolean;
  diagramExpanded: boolean;
  diagramView: ExplorerDiagramView;
  modalView: ExplorerModalView;
  onDiagramViewChange: (v: ExplorerDiagramView) => void;
  onModalViewChange: (v: ExplorerModalView) => void;
  onConfigChange: (patch: Partial<SimulationConfig>) => void;
  onApplyPreset: (preset: PresetId) => void;
  onSelectFlight: (f: FlightPacket) => void;
  onSelectEvent: (idx: number, evt: PacketEvent) => void;
  onJumpToTime: (timeMs: number) => void;
  onTogglePlay: () => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onReset: () => void;
  onSpeedChange: (speed: number) => void;
  onScrub: (timeMs: number) => void;
  onSaveRun: () => void;
  onRunBenchmark: () => void;
  onDeleteRun: (record: SavedRunRecord) => void;
}

export function ProtocolExplorer({
  config,
  errors,
  activePreset,
  result,
  snapshot,
  savedRuns,
  isLoadingRuns,
  currentTimeMs,
  totalTimeMs,
  currentEventIndex,
  isPlaying,
  speed,
  selectedFlight,
  selectedFlightId,
  saveState,
  theme,
  sidebarOpen,
  diagramExpanded,
  diagramView,
  modalView,
  onDiagramViewChange,
  onModalViewChange,
  onConfigChange,
  onApplyPreset,
  onSelectFlight,
  onSelectEvent,
  onJumpToTime,
  onTogglePlay,
  onStepBack,
  onStepForward,
  onReset,
  onSpeedChange,
  onScrub,
  onSaveRun,
  onRunBenchmark,
  onDeleteRun,
}: ProtocolExplorerProps) {
  const phases = useMemo(() => deriveProtocolPhases(result, currentTimeMs), [currentTimeMs, result]);
  const activePhase = phases.find((p) => p.active) ?? phases[phases.length - 1] ?? null;

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden bg-[var(--np-bg)]">
      {/* Column 1 (Left): Protocol & Scenario Library */}
      {sidebarOpen && !diagramExpanded && (
        <div className="w-full lg:w-[272px] xl:w-[290px] shrink-0 max-h-[340px] lg:max-h-none lg:h-[calc(100vh-48px)]">
          <ProtocolLibrarySidebar
            config={config}
            errors={errors}
            activePreset={activePreset}
            phases={phases}
            onChange={onConfigChange}
            onApplyPreset={onApplyPreset}
            onJumpToTime={onJumpToTime}
          />
        </div>
      )}

      {/* Column 2 (Center): Split Topology/Sequence + Packet Capture Console */}
      <div className="flex-1 min-w-0 flex flex-col gap-2.5 p-2.5 lg:h-[calc(100vh-48px)] overflow-y-auto lg:overflow-hidden">
        <div className={diagramExpanded ? 'flex-1 min-h-[420px]' : 'flex-[1.15] min-h-[290px] overflow-hidden'}>
          <IsometricTopologyCanvas
            result={result}
            currentTimeMs={currentTimeMs}
            totalTimeMs={totalTimeMs}
            snapshot={snapshot}
            isPlaying={isPlaying}
            selectedFlightId={selectedFlightId}
            onSelectFlight={onSelectFlight}
            diagramView={diagramView}
            onDiagramViewChange={onDiagramViewChange}
            activePhase={activePhase}
            totalPhases={phases.length}
            theme={theme}
          />
        </div>

        {!diagramExpanded && (
          <div className="flex-[0.85] min-h-[220px] overflow-hidden">
            <PacketCaptureConsole
              result={result}
              currentEventIndex={currentEventIndex}
              selectedFlightId={selectedFlightId}
              onSelectEvent={onSelectEvent}
              onOpenAnalytics={() => onModalViewChange('analytics')}
              onOpenSegmentation={() => onModalViewChange('segmentation')}
            />
          </div>
        )}
      </div>

      {/* Column 3 (Right): Step Details, Telemetry, Header Inspector & Playback Dock */}
      {!diagramExpanded && (
        <div className="w-full lg:w-[300px] xl:w-[324px] shrink-0 lg:h-[calc(100vh-48px)]">
          <StepAndInspectorPanel
            result={result}
            snapshot={snapshot}
            activePhase={activePhase}
            totalPhases={phases.length}
            selectedFlight={selectedFlight}
            currentEventIndex={currentEventIndex}
            totalEvents={result.events.length}
            currentTimeMs={currentTimeMs}
            totalTimeMs={totalTimeMs}
            isPlaying={isPlaying}
            speed={speed}
            saveState={saveState}
            onTogglePlay={onTogglePlay}
            onStepBack={onStepBack}
            onStepForward={onStepForward}
            onReset={onReset}
            onSpeedChange={onSpeedChange}
            onScrub={onScrub}
            onSaveRun={onSaveRun}
          />
        </div>
      )}

      {/* Analytics / Segmentation Drawer Modal */}
      {modalView && (
        <div
          className="fixed inset-0 z-40 bg-black/65 flex items-center justify-center p-3 sm:p-6"
          onClick={() => onModalViewChange(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={modalView === 'analytics' ? 'Analytics & Comparison' : 'Segmentation & RFC 1071 Checksum'}
            className="w-full max-w-6xl max-h-[90vh] flex flex-col rounded-xl border border-[var(--np-border-strong)] bg-[var(--np-bg)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[var(--np-shell)] border-b border-[var(--np-border)] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--np-text)]">
                {modalView === 'analytics' ? (
                  <>
                    <BarChart3 className="w-4 h-4 text-[var(--np-cyan)]" />
                    Analytics, Charts &amp; Saved Runs Comparison Matrix
                  </>
                ) : (
                  <>
                    <Layers className="w-4 h-4 text-[var(--np-emerald)]" />
                    Segmentation, Sockets &amp; RFC 1071 16-Bit Checksum Proof
                  </>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onModalViewChange(modalView === 'analytics' ? 'segmentation' : 'analytics')}
                  className="px-2.5 py-1 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-elevated)] text-xs font-medium text-[var(--np-text)] cursor-pointer"
                >
                  Switch to {modalView === 'analytics' ? 'Segmentation' : 'Analytics'}
                </button>
                <button
                  type="button"
                  onClick={() => onModalViewChange(null)}
                  className="p-1.5 rounded-[6px] border border-[var(--np-border)] text-[var(--np-muted)] hover:text-[var(--np-text)] cursor-pointer"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {modalView === 'analytics' ? (
                <MetricsComparison
                  result={result}
                  savedRuns={savedRuns}
                  isLoadingRuns={isLoadingRuns}
                  onSaveRun={onSaveRun}
                  onRunBenchmark={onRunBenchmark}
                  onDeleteRun={onDeleteRun}
                  onSwitchToTcp={() => onConfigChange({ protocol: 'TCP' })}
                  uiMode="nextgen"
                  theme={theme}
                />
              ) : (
                <SegmentationView result={result} uiMode="nextgen" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
