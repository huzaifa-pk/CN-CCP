import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';

interface NextGenSplashProps {
  onDone: () => void;
}

const SPLASH_DURATION_MS = 2800;

const STATUS_TICKS = [
  { atPct: 0, text: 'Initializing Discrete-Event Engine...' },
  { atPct: 38, text: 'Verifying RFC 1071 Checksums...' },
  { atPct: 76, text: 'Mounting Isometric Topology & Lab Studio...' },
  { atPct: 96, text: 'Ready' },
];

export function NextGenSplash({ onDone }: NextGenSplashProps) {
  const [progress, setProgress] = useState(0);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setProgress(100);
      const t = window.setTimeout(onDone, 300);
      return () => window.clearTimeout(t);
    }

    const start = performance.now();
    let rafId = 0;
    let doneTimer = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const pct = Math.min(100, (elapsed / SPLASH_DURATION_MS) * 100);
      setProgress(pct);

      if (elapsed >= SPLASH_DURATION_MS) {
        setFading(true);
        doneTimer = window.setTimeout(onDone, 220);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancelAnimationFrame(rafId);
        onDone();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(doneTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onDone]);

  const activeTick =
    [...STATUS_TICKS].reverse().find((t) => progress >= t.atPct) ?? STATUS_TICKS[0];

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading NetProto Lab Next-Gen"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#080D18] text-[#E8EEF7] transition-opacity duration-200 select-none ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        backgroundImage:
          'radial-gradient(circle, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to right, rgba(59,130,246,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(59,130,246,0.06) 1px, transparent 1px)',
        backgroundSize: '28px 28px, 56px 56px, 56px 56px',
      }}
    >
      <button
        type="button"
        onClick={onDone}
        className="fixed top-5 right-5 px-3 py-1.5 rounded-[6px] border border-slate-700/80 bg-[#0D1525]/90 hover:bg-[#19263A] text-xs font-mono text-[#91A0B5] hover:text-[#E8EEF7] transition-colors cursor-pointer"
      >
        Skip <span className="ml-1 opacity-60">ESC</span>
      </button>

      <div className="np-splash-enter flex flex-col items-center text-center px-6 max-w-lg w-full">
        {/* Centerpiece official logo with crisp ring pulse */}
        <div className="relative flex items-center justify-center mb-6">
          <div className="np-splash-ring absolute w-24 h-24 rounded-2xl border border-[#3B82F6]/60" />
          <div className="np-splash-ring absolute w-24 h-24 rounded-2xl border border-[#22D3EE]/40" style={{ animationDelay: '0.55s' }} />
          <div className="relative w-20 h-20 rounded-2xl border border-slate-700/70 bg-[#0D1525] p-1.5 shadow-2xl flex items-center justify-center">
            <img
              src="/netproto-logo.png"
              alt="NetProto Lab"
              className="w-full h-full object-contain rounded-xl"
            />
          </div>
        </div>

        <h1 className="text-3xl font-bold tracking-tight text-[#E8EEF7]">
          NetProto Lab
        </h1>
        <p className="text-sm text-[#91A0B5] mt-1.5">
          Transport Layer Protocol Simulator &amp; Analyzer
        </p>

        {/* Miniature Segmentation → Packet Travel → Reassembly choreography */}
        <div className="w-full max-w-[380px] mt-8 mb-6 px-3 py-4 rounded-xl border border-slate-800/90 bg-[#0D1525]/90">
          <div className="flex items-center justify-between text-[10px] font-mono text-[#91A0B5] mb-2.5 px-1">
            <span className="text-[#3B82F6] font-semibold">SRC · SEGMENT</span>
            <span className="text-[#91A0B5]">L4 LINK</span>
            <span className="text-[#10B981] font-semibold">DST · REASSEMBLE</span>
          </div>

          <svg viewBox="0 0 340 52" className="w-full h-12 overflow-visible" aria-hidden="true">
            {/* Source message block */}
            <rect x="4" y="10" width="44" height="32" rx="6" fill="#131E30" stroke="#3B82F6" strokeWidth="1.5" />
            <rect x="11" y="18" width="12" height="6" rx="2" fill="#3B82F6" opacity="0.9" />
            <rect x="27" y="18" width="14" height="6" rx="2" fill="#22D3EE" opacity="0.8" />
            <rect x="11" y="28" width="30" height="6" rx="2" fill="#3B82F6" opacity="0.55" />

            {/* Forward & Reverse lanes */}
            <line x1="52" y1="18" x2="288" y2="18" stroke="rgba(59,130,246,0.35)" strokeWidth="1.5" strokeDasharray="4 4" />
            <line x1="52" y1="34" x2="288" y2="34" stroke="rgba(16,185,129,0.35)" strokeWidth="1.5" strokeDasharray="4 4" />

            {/* Moving DATA capsules */}
            <g className="np-splash-data">
              <rect x="52" y="11" width="26" height="13" rx="4" fill="#3B82F6" />
              <text x="65" y="20" textAnchor="middle" fill="#FFFFFF" fontSize="6.5" fontFamily="JetBrains Mono, monospace" fontWeight="700">DATA</text>
            </g>
            <g className="np-splash-data" style={{ animationDelay: '0.48s' }}>
              <rect x="52" y="11" width="26" height="13" rx="4" fill="#22D3EE" />
              <text x="65" y="20" textAnchor="middle" fill="#080D18" fontSize="6.5" fontFamily="JetBrains Mono, monospace" fontWeight="700">SEG</text>
            </g>

            {/* Moving ACK capsule */}
            <g className="np-splash-ack">
              <rect x="52" y="28" width="24" height="13" rx="4" fill="#10B981" />
              <text x="64" y="37" textAnchor="middle" fill="#080D18" fontSize="6.5" fontFamily="JetBrains Mono, monospace" fontWeight="700">ACK</text>
            </g>

            {/* Destination reassembled block */}
            <rect x="292" y="10" width="44" height="32" rx="6" fill="#131E30" stroke="#10B981" strokeWidth="1.5" />
            <rect x="299" y="18" width="12" height="6" rx="2" fill="#10B981" opacity="0.9" />
            <rect x="315" y="18" width="14" height="6" rx="2" fill="#10B981" opacity="0.7" />
            <rect x="299" y="28" width="30" height="6" rx="2" fill="#10B981" opacity="0.55" />
          </svg>
        </div>

        {/* Smooth 2.8s progress bar + monospace status ticks */}
        <div className="w-full max-w-[380px] space-y-2.5">
          <div className="h-1.5 w-full rounded-full bg-[#131E30] border border-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#3B82F6] via-[#22D3EE] to-[#10B981] transition-[width] duration-75"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono">
            <span className="inline-flex items-center gap-1.5 text-[#91A0B5]">
              {activeTick.text === 'Ready' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
              ) : (
                <ArrowRight className="w-3.5 h-3.5 text-[#22D3EE]" />
              )}
              <span className={activeTick.text === 'Ready' ? 'text-[#10B981] font-semibold' : ''}>
                {activeTick.text}
              </span>
            </span>
            <span className="text-[#91A0B5] tabular-nums">{Math.round(progress)}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}
