import {
  BookmarkPlus,
  Check,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import type { UiMode } from './Header.tsx';

interface PlaybackControlsProps {
  isPlaying: boolean;
  speed: number;
  currentTimeMs: number;
  totalTimeMs: number;
  currentEventIndex: number;
  totalEvents: number;
  narration: string;
  saveState: 'idle' | 'saving' | 'saved';
  onTogglePlay: () => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onReset: () => void;
  onSpeedChange: (speed: number) => void;
  onScrub: (timeMs: number) => void;
  onSaveRun: () => void;
  uiMode?: UiMode;
}

const SPEEDS = [0.25, 0.5, 1, 2, 4];

export function PlaybackControls({
  isPlaying,
  speed,
  currentTimeMs,
  totalTimeMs,
  currentEventIndex,
  totalEvents,
  narration,
  saveState,
  onTogglePlay,
  onStepBack,
  onStepForward,
  onReset,
  onSpeedChange,
  onScrub,
  onSaveRun,
  uiMode = 'legacy',
}: PlaybackControlsProps) {
  if (uiMode === 'nextgen') {
    return (
      <div className="bg-white border border-[#E2E6ED] rounded-[10px] overflow-hidden">
        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onReset}
              className="p-2 rounded-[6px] border border-[#E2E6ED] bg-[#F6F7F9] hover:bg-[#ECEFF4] text-[#0F1F3D] cursor-pointer transition-colors duration-150"
              title="Reset timeline"
              aria-label="Reset timeline"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onStepBack}
              disabled={currentEventIndex <= 0}
              className="p-2 rounded-[6px] border border-[#E2E6ED] bg-white hover:bg-[#F6F7F9] text-[#0F1F3D] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors duration-150"
              title="Step Back (1 event)"
              aria-label="Step back one event"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-[6px] bg-[#2F5BEA] hover:bg-[#2349CC] text-white text-xs font-semibold cursor-pointer transition-colors duration-150"
            >
              {isPlaying ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
              <span>{isPlaying ? 'Pause' : currentTimeMs >= totalTimeMs && totalTimeMs > 0 ? 'Replay' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={onStepForward}
              disabled={currentEventIndex >= totalEvents - 1}
              className="flex items-center gap-1.5 px-3 py-2 rounded-[6px] border border-[#E2E6ED] bg-white hover:bg-[#F6F7F9] text-[#0F1F3D] text-xs font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors duration-150"
              title="Step Forward (1 discrete event)"
            >
              <span>Step</span>
              <SkipForward className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#566178]">
              Speed
            </span>
            <div className="flex items-center rounded-[6px] border border-[#E2E6ED] bg-[#F6F7F9] p-1">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onSpeedChange(s)}
                  className={`px-2 py-1 rounded-[4px] text-xs font-mono cursor-pointer transition-colors duration-150 ${
                    speed === s
                      ? 'bg-[#0F1F3D] text-white font-semibold'
                      : 'text-[#566178] hover:text-[#0F1F3D]'
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="text-xs font-mono text-[#566178]">
              <span className="font-semibold text-[#0F1F3D]">{currentTimeMs.toFixed(1)}</span>
              <span> / {totalTimeMs.toFixed(1)} ms</span>
              <span className="ml-2">
                evt {Math.max(1, currentEventIndex + 1)}/{totalEvents}
              </span>
            </div>
            <button
              type="button"
              onClick={onSaveRun}
              disabled={saveState === 'saving'}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-[6px] text-xs font-semibold border transition-colors duration-150 cursor-pointer ${
                saveState === 'saved'
                  ? 'bg-[#E9F6F4] border-[#A8DBD5] text-[#0A685D]'
                  : 'bg-[#0F1F3D] hover:bg-[#192F57] border-[#0F1F3D] text-white'
              }`}
            >
              {saveState === 'saved' ? (
                <>
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>Saved</span>
                </>
              ) : (
                <>
                  <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
                  <span>{saveState === 'saving' ? 'Saving…' : 'Save Run'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="px-4 pb-3">
          <input
            type="range"
            min={0}
            max={Math.max(1, totalTimeMs)}
            step={0.5}
            value={Math.min(currentTimeMs, totalTimeMs)}
            onChange={(e) => onScrub(Number(e.target.value))}
            aria-label="Simulation timeline scrubber"
            className="w-full h-2"
          />
        </div>

        <div className="px-4 py-2.5 bg-[#0F1F3D] text-white text-xs font-mono flex items-center gap-2.5 border-t border-white/10">
          <span className="px-2 py-0.5 rounded-[6px] bg-[#2F5BEA] text-xs font-bold uppercase tracking-wider shrink-0">
            Step Note
          </span>
          <span className="truncate">
            {narration || 'Press Play or Step to begin the deterministic simulation trace.'}
          </span>
        </div>
      </div>
    );
  }

  // Legacy / Classic Mode (100% preserved)
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
      <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onReset}
            className="p-1.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
            title="Reset timeline"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onStepBack}
            disabled={currentEventIndex <= 0}
            className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            title="Step Back (1 event)"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer shadow-xs"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : currentTimeMs >= totalTimeMs && totalTimeMs > 0 ? 'Replay' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={onStepForward}
            disabled={currentEventIndex >= totalEvents - 1}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            title="Step Forward (1 discrete event)"
          >
            <span>Step</span>
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Speed
          </span>
          <div className="flex items-center rounded border border-slate-200 bg-slate-50 p-0.5">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onSpeedChange(s)}
                className={`px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer transition-colors ${
                  speed === s
                    ? 'bg-slate-900 text-white font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="text-[11px] font-mono text-slate-600">
            <span className="font-semibold text-slate-900">{currentTimeMs.toFixed(1)}</span>
            <span className="text-slate-400"> / {totalTimeMs.toFixed(1)} ms</span>
            <span className="ml-2 text-slate-400">
              evt {Math.max(1, currentEventIndex + 1)}/{totalEvents}
            </span>
          </div>
          <button
            type="button"
            onClick={onSaveRun}
            disabled={saveState === 'saving'}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] font-semibold border transition-colors cursor-pointer ${
              saveState === 'saved'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-blue-600 hover:bg-blue-700 border-blue-700 text-white'
            }`}
          >
            {saveState === 'saved' ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Saved</span>
              </>
            ) : (
              <>
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>{saveState === 'saving' ? 'Saving…' : 'Save Run'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="px-3.5 pb-2">
        <input
          type="range"
          min={0}
          max={Math.max(1, totalTimeMs)}
          step={0.5}
          value={Math.min(currentTimeMs, totalTimeMs)}
          onChange={(e) => onScrub(Number(e.target.value))}
          className="w-full h-1.5"
        />
      </div>

      <div className="px-3.5 py-2 bg-slate-900 text-slate-100 text-[11px] font-mono flex items-center gap-2 border-t border-slate-800">
        <span className="px-1.5 py-0.5 rounded bg-blue-600 text-[10px] font-bold uppercase tracking-wider shrink-0">
          Step Note
        </span>
        <span className="truncate">{narration || 'Press Play or Step to begin the deterministic simulation trace.'}</span>
      </div>
    </div>
  );
}
