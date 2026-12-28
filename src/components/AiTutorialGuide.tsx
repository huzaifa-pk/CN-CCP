import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Play,
  Send,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  checkGeminiAvailability,
  GUIDED_LESSONS,
  runGeminiCopilotTurn,
  type CopilotMessage,
  type CopilotToolHandlers,
} from '../lib/gemini.ts';

interface AiTutorialGuideProps {
  isOpen: boolean;
  onClose: () => void;
  onOpen: () => void;
  handlers: CopilotToolHandlers;
}

const QUICK_PROMPTS = [
  'Why did Go-Back-N retransmit so many packets here?',
  'Show me how TCP Slow Start works',
  'Demonstrate UDP checksum corruption',
  'Explain what just happened in this run',
];

function renderSimpleMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((chunk, i) => {
    if (chunk.startsWith('**') && chunk.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-[var(--np-text)]">
          {chunk.slice(2, -2)}
        </strong>
      );
    }
    if (chunk.startsWith('`') && chunk.endsWith('`')) {
      return (
        <code
          key={i}
          className="px-1 py-0.5 rounded-[4px] bg-[var(--np-elevated)] border border-[var(--np-border)] text-[var(--np-cyan)] font-mono text-xs"
        >
          {chunk.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{chunk}</span>;
  });
}

export function AiTutorialGuide({ isOpen, onClose, onOpen, handlers }: AiTutorialGuideProps) {
  const [lessonIdx, setLessonIdx] = useState(0);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [runtimeMode, setRuntimeMode] = useState<'checking' | 'gemini' | 'offline'>('checking');
  const [modelName, setModelName] = useState('Gemini 3.5 Flash-Lite');
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      mode: 'offline',
      timestamp: 'Now',
      content:
        'Checking `/api/gemini` server status… Meanwhile, you can launch any step in the **Interactive Guided Tour** below.',
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    checkGeminiAvailability().then((status) => {
      if (!active) return;
      const friendlyModel = status.model === 'gemini-3.5-flash-lite' ? 'Gemini 3.5 Flash-Lite' : status.model;
      setModelName(friendlyModel);
      setRuntimeMode(status.online ? 'gemini' : 'offline');
      setFallbackNotice(status.online ? null : status.reason ?? null);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === 'welcome'
            ? {
                ...m,
                mode: status.online ? 'gemini' : 'offline',
                content: status.online
                  ? `I am your **${friendlyModel} AI Tutorial Guide** (powered securely via \`/api/gemini\`). Ask any Transport Layer question or pick a lesson below — I can configure scenarios, press Play, and explain live \`cwnd\`/\`rwnd\`/checksum telemetry.`
                  : 'Running in **Guided Tour (Offline)** mode — the server `/api/gemini` endpoint is currently unconfigured or unreachable. Every lesson and prompt below still controls the simulator and reads your live telemetry.',
              }
            : m
        )
      );
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const submitPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMsg: CopilotMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      mode: runtimeMode === 'gemini' ? 'gemini' : 'offline',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    const outcome = await runGeminiCopilotTurn(trimmed, messages, handlers);
    setRuntimeMode(outcome.mode);
    setFallbackNotice(outcome.fallbackReason ?? null);

    setMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: outcome.reply,
        actions: outcome.actions,
        mode: outcome.mode,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    setLoading(false);
  };

  const launchLesson = (idx: number) => {
    const lesson = GUIDED_LESSONS[idx];
    if (!lesson) return;
    setLessonIdx(idx);
    const cfgSummary = handlers.configureSimulation(lesson.configure);
    const pbSummary = handlers.controlPlayback(lesson.playback);

    setMessages((prev) => [
      ...prev,
      {
        id: `lesson-${Date.now()}`,
        role: 'assistant',
        mode: 'offline',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        actions: [
          { name: 'configure_simulation', summary: cfgSummary },
          { name: 'control_playback', summary: pbSummary },
        ],
        content: `**${lesson.title}**\n\n${lesson.explanation}`,
      },
    ]);
  };

  const currentLesson = GUIDED_LESSONS[lessonIdx];

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          onClick={onOpen}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-[6px] bg-[#0F1F3D] hover:bg-[#192F57] text-white text-xs font-semibold border border-[#0F1F3D] transition-colors duration-150 cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-[#2DD4BF]" aria-hidden="true" />
          <span>AI Tutorial Guide</span>
          <span
            className={`px-1.5 py-0.5 rounded-[4px] text-xs font-mono ${
              runtimeMode === 'gemini'
                ? 'bg-[#0F8F80]/30 text-[#9FE6DC]'
                : 'bg-white/15 text-[#CBD5E1]'
            }`}
          >
            {runtimeMode === 'checking' ? '…' : runtimeMode === 'gemini' ? 'Online' : 'Offline'}
          </span>
        </button>
      )}

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-[#0F1F3D]/35 transition-opacity duration-150"
            onClick={onClose}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="AI Tutorial Guide"
            className="fixed inset-y-0 right-0 z-50 w-full max-w-[440px] flex flex-col bg-[var(--np-panel)] border-l border-[var(--np-border-strong)] shadow-2xl"
          >
            {/* Header */}
            <div className="px-4 py-3 bg-[var(--np-shell)] text-[var(--np-text)] flex items-center justify-between gap-3 border-b border-[var(--np-border)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <img src="/netproto-logo.png" alt="" className="w-8 h-8 rounded-[6px] shrink-0 border border-[var(--np-border)]" />
                <div className="min-w-0">
                  <div className="text-sm font-bold leading-tight flex flex-wrap items-center gap-2">
                    <span>AI Tutorial Guide</span>
                    <span
                      className={`px-2 py-0.5 rounded-[6px] text-[11px] font-mono font-semibold border ${
                        runtimeMode === 'gemini'
                          ? 'bg-[var(--np-emerald-soft)] text-[var(--np-emerald)] border-[var(--np-emerald)]/40'
                          : runtimeMode === 'checking'
                          ? 'bg-[var(--np-elevated)] text-[var(--np-muted)] border-[var(--np-border)]'
                          : 'bg-[var(--np-amber-soft)] text-[var(--np-amber)] border-[var(--np-amber)]/40'
                      }`}
                    >
                      {runtimeMode === 'checking'
                        ? 'Checking…'
                        : runtimeMode === 'gemini'
                        ? modelName
                        : 'Offline Tour'}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--np-muted)] mt-0.5 truncate">
                    Controls presets, playback, and telemetry
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-[6px] text-[var(--np-muted)] hover:text-[var(--np-text)] hover:bg-[var(--np-elevated)] cursor-pointer transition-colors"
                title="Close (Esc)"
                aria-label="Close AI Tutorial Guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Guided Tour Step Card */}
            <div className="p-4 bg-[var(--np-shell)] border-b border-[var(--np-border)] space-y-2">
              <div className="flex items-center justify-between text-xs font-mono text-[var(--np-muted)]">
                <span className="inline-flex items-center gap-1.5 font-bold text-[var(--np-text)]">
                  <Compass className="w-4 h-4 text-[var(--np-accent)]" aria-hidden="true" />
                  Guided Tour
                </span>
                <span>
                  Step {lessonIdx + 1} / {GUIDED_LESSONS.length}
                </span>
              </div>

              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--np-text)]">{currentLesson.title}</div>
                  <div className="text-xs text-[var(--np-muted)] mt-0.5">{currentLesson.subtitle}</div>
                </div>
                <span className="px-2 py-0.5 rounded-[6px] bg-[var(--np-elevated)] border border-[var(--np-border)] text-xs font-mono font-semibold text-[var(--np-cyan)] shrink-0">
                  {currentLesson.badge}
                </span>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => launchLesson((lessonIdx - 1 + GUIDED_LESSONS.length) % GUIDED_LESSONS.length)}
                  className="p-2 rounded-[6px] bg-[var(--np-elevated)] border border-[var(--np-border)] text-[var(--np-text)] hover:border-[var(--np-accent)] cursor-pointer"
                  title="Previous lesson"
                  aria-label="Previous lesson"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => launchLesson(lessonIdx)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-[6px] bg-[var(--np-accent)] hover:brightness-110 text-white text-xs font-semibold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Run Lesson Live</span>
                </button>
                <button
                  type="button"
                  onClick={() => launchLesson((lessonIdx + 1) % GUIDED_LESSONS.length)}
                  className="p-2 rounded-[6px] bg-[var(--np-elevated)] border border-[var(--np-border)] text-[var(--np-text)] hover:border-[var(--np-accent)] cursor-pointer"
                  title="Next lesson"
                  aria-label="Next lesson"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {fallbackNotice && (
              <div className="px-4 py-2 bg-[var(--np-amber-soft)] border-b border-[var(--np-amber)]/30 text-xs text-[var(--np-amber)]">
                {fallbackNotice}
              </div>
            )}

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-[var(--np-bg)]">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  {msg.actions && msg.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-1.5 max-w-[92%]">
                      {msg.actions.map((act, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[var(--np-accent-soft)] border border-[var(--np-accent)]/35 text-[11px] font-mono text-[var(--np-cyan)]"
                        >
                          <Wrench className="w-3 h-3" aria-hidden="true" />
                          {act.summary}
                        </span>
                      ))}
                    </div>
                  )}

                  <div
                    className={`max-w-[92%] rounded-[10px] px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                      msg.role === 'user'
                        ? 'bg-[var(--np-accent)] text-white'
                        : 'bg-[var(--np-panel)] border border-[var(--np-border)] text-[var(--np-text)]'
                    }`}
                  >
                    {msg.role === 'user' ? msg.content : renderSimpleMarkdown(msg.content)}
                  </div>
                  <span className="text-[11px] font-mono text-[var(--np-muted)] mt-1 px-0.5">
                    {msg.role === 'user' ? 'You' : msg.mode === 'gemini' ? 'Gemini' : 'Guided Tour'} · {msg.timestamp}
                  </span>
                </div>
              ))}

              {loading && (
                <div className="flex items-start">
                  <div className="px-3.5 py-2.5 rounded-[10px] bg-[var(--np-panel)] border border-[var(--np-border)] text-xs font-mono text-[var(--np-muted)]">
                    Checking telemetry and preparing response…
                  </div>
                </div>
              )}
            </div>

            {/* Composer */}
            <div className="p-4 border-t border-[var(--np-border)] bg-[var(--np-shell)] space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={loading}
                    onClick={() => submitPrompt(prompt)}
                    className="text-[11px] px-2.5 py-1 rounded-[6px] bg-[var(--np-panel)] hover:bg-[var(--np-elevated)] hover:border-[var(--np-accent)] border border-[var(--np-border)] text-[var(--np-text)] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitPrompt(input);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask about GBN, TCP Slow Start, checksums…"
                  className="flex-1 rounded-[6px] border border-[var(--np-border)] bg-[var(--np-panel)] px-3 py-2 text-xs text-[var(--np-text)] placeholder:text-[var(--np-muted)]"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="p-2 rounded-[6px] bg-[var(--np-accent)] hover:brightness-110 text-white disabled:opacity-40 cursor-pointer shrink-0"
                  title="Send message"
                  aria-label="Send message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </>
      )}
    </>
  );
}
