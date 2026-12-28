import { useEffect, useRef, useState } from 'react';
import {
  Bot,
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
        <strong key={i} className="font-semibold text-slate-900">
          {chunk.slice(2, -2)}
        </strong>
      );
    }
    if (chunk.startsWith('`') && chunk.endsWith('`')) {
      return (
        <code
          key={i}
          className="px-1 py-0.5 rounded bg-slate-200/70 text-slate-800 font-mono text-[10.5px]"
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

  // Check server-side Gemini availability asynchronously without blocking mount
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
                  ? `I am your **${friendlyModel} AI Tutorial Guide** (powered securely via \`/api/gemini\`). Ask any Transport Layer question or pick a lesson below — I can configure scenarios, press Play, and explain live \`cwnd\`/\`rwnd\`/checksum telemetry directly!`
                  : 'Running in **Interactive Guided Tour (Offline)** mode — the server `/api/gemini` endpoint is currently unconfigured or unreachable. Every lesson and prompt chip below still controls the simulator and reads your live telemetry!',
              }
            : m
        )
      );
    });
    return () => {
      active = false;
    };
  }, []);

  // Close drawer on Escape key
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

    const aiMsg: CopilotMessage = {
      id: `a-${Date.now()}`,
      role: 'assistant',
      content: outcome.reply,
      actions: outcome.actions,
      mode: outcome.mode,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages((prev) => [...prev, aiMsg]);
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
      {/* Floating launcher when drawer is closed */}
      {!isOpen && (
        <button
          type="button"
          onClick={onOpen}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-900/90 hover:bg-slate-900 text-white text-xs font-semibold shadow-[0_14px_34px_-10px_rgba(15,23,42,0.55)] border border-sky-400/30 backdrop-blur-md cursor-pointer transition-all hover:scale-[1.03]"
        >
          <Sparkles className="w-4 h-4 text-sky-400" />
          <span>AI Tutorial Guide</span>
          <span className="px-1.5 py-0.5 rounded-full bg-sky-500/20 text-sky-200 text-[9px] font-mono">
            {runtimeMode === 'checking' ? '…' : runtimeMode === 'gemini' ? 'GEMINI' : 'TOUR'}
          </span>
        </button>
      )}

      {/* Slide-over frosted copilot drawer */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="AI Tutorial Guide"
          className="fixed inset-y-0 right-0 z-50 w-full max-w-[420px] flex flex-col bg-white/88 backdrop-blur-2xl border-l border-slate-900/10 shadow-[-16px_0_48px_-16px_rgba(15,23,42,0.28)]"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-slate-900/92 text-white flex items-center justify-between gap-2 border-b border-slate-700/60">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold leading-none flex items-center gap-1.5">
                  AI Tutorial Guide
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[9px] font-mono font-semibold ${
                      runtimeMode === 'gemini'
                        ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/30'
                        : runtimeMode === 'checking'
                        ? 'bg-slate-600/50 text-slate-200 border border-slate-500/40'
                        : 'bg-amber-500/25 text-amber-200 border border-amber-400/30'
                    }`}
                  >
                    {runtimeMode === 'checking'
                      ? 'Checking…'
                      : runtimeMode === 'gemini'
                      ? modelName
                      : 'Guided Tour (Offline)'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-300 mt-0.5 truncate">
                  Function-calling copilot · controls presets &amp; playback
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              title="Close AI Tutorial Guide (Esc)"
              aria-label="Close AI Tutorial Guide"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Interactive Guided Tour Step Card */}
          <div className="p-3 bg-gradient-to-r from-sky-50/90 via-indigo-50/80 to-white/70 border-b border-slate-200/80 space-y-2">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-600">
              <span className="inline-flex items-center gap-1 font-bold text-indigo-800">
                <Compass className="w-3 h-3" /> INTERACTIVE GUIDED TOUR
              </span>
              <span>
                Step {lessonIdx + 1}/{GUIDED_LESSONS.length}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11.5px] font-bold text-slate-900 truncate">
                  {currentLesson.title}
                </div>
                <div className="text-[10px] text-slate-600 truncate">{currentLesson.subtitle}</div>
              </div>
              <span className="px-1.5 py-0.5 rounded bg-white border border-indigo-200 text-[9.5px] font-mono font-bold text-indigo-700 shrink-0">
                {currentLesson.badge}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => launchLesson((lessonIdx - 1 + GUIDED_LESSONS.length) % GUIDED_LESSONS.length)}
                className="p-1.5 rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                title="Previous lesson"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => launchLesson(lessonIdx)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white text-[11px] font-semibold cursor-pointer shadow-xs"
              >
                <Play className="w-3 h-3" />
                <span>Run This Lesson Live</span>
              </button>
              <button
                type="button"
                onClick={() => launchLesson((lessonIdx + 1) % GUIDED_LESSONS.length)}
                className="p-1.5 rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                title="Next lesson"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Fallback notice banner if server key missing or proxy unreachable */}
          {fallbackNotice && (
            <div className="px-3 py-1.5 bg-amber-50/90 border-b border-amber-200 text-[10px] text-amber-800">
              {fallbackNotice}
            </div>
          )}

          {/* Chat messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                {msg.actions && msg.actions.length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-1 max-w-[92%]">
                    {msg.actions.map((act, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200/80 text-[9.5px] font-mono text-indigo-800"
                      >
                        <Wrench className="w-2.5 h-2.5" />
                        {act.summary}
                      </span>
                    ))}
                  </div>
                )}

                <div
                  className={`max-w-[92%] rounded-2xl px-3 py-2 text-[11.5px] leading-relaxed whitespace-pre-line ${
                    msg.role === 'user'
                      ? 'bg-slate-900 text-white rounded-br-sm'
                      : 'bg-white/90 border border-slate-200/90 text-slate-700 rounded-bl-sm shadow-xs'
                  }`}
                >
                  {msg.role === 'user' ? msg.content : renderSimpleMarkdown(msg.content)}
                </div>
                <span className="text-[9px] font-mono text-slate-400 mt-0.5 px-1">
                  {msg.role === 'user' ? 'You' : msg.mode === 'gemini' ? 'Gemini' : 'Guided Tour'} · {msg.timestamp}
                </span>
              </div>
            ))}

            {loading && (
              <div className="flex items-start">
                <div className="px-3 py-2 rounded-2xl rounded-bl-sm bg-white/90 border border-slate-200 text-[11px] font-mono text-slate-500 flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-bounce [animation-delay:120ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-500 animate-bounce [animation-delay:240ms]" />
                  Thinking &amp; checking telemetry…
                </div>
              </div>
            )}
          </div>

          {/* Quick prompts & composer */}
          <div className="p-3 border-t border-slate-200/80 bg-white/75 space-y-2">
            <div className="flex flex-wrap gap-1">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={loading}
                  onClick={() => submitPrompt(prompt)}
                  className="text-[10px] px-2 py-1 rounded-full bg-slate-100/90 hover:bg-sky-50 hover:text-sky-900 hover:border-sky-300 border border-slate-200 text-slate-600 transition-colors cursor-pointer disabled:opacity-50"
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
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about GBN, TCP Slow Start, checksums…"
                className="flex-1 rounded-full border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="p-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-40 cursor-pointer shrink-0"
                title="Send message"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
