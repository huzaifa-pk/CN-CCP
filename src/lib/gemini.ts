import type { PresetId, ProtocolId, SimulationConfig, SimulationResult, TimelineSnapshot } from '../engine/types.ts';

const GEMINI_PROXY_URL = '/api/gemini';
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export interface GeminiAvailability {
  online: boolean;
  model: string;
  reason?: string;
}

/**
 * Checks whether the server-side /api/gemini proxy has GEMINI_API_KEY configured.
 * Never touches any client-side API key or calls Google directly.
 */
export async function checkGeminiAvailability(): Promise<GeminiAvailability> {
  try {
    const resp = await fetch(GEMINI_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'status' }),
    });

    if (resp.status === 404) {
      return {
        online: false,
        model: DEFAULT_GEMINI_MODEL,
        reason: 'Local /api/gemini endpoint unavailable (run `vercel dev` locally) — using offline Guided Tour.',
      };
    }

    if (!resp.ok) {
      return {
        online: false,
        model: DEFAULT_GEMINI_MODEL,
        reason: `AI proxy returned HTTP ${resp.status} — using offline Guided Tour.`,
      };
    }

    const json = (await resp.json()) as { configured?: boolean; model?: string };
    const model = typeof json.model === 'string' && json.model ? json.model : DEFAULT_GEMINI_MODEL;

    if (json.configured === true) {
      return { online: true, model };
    }

    return {
      online: false,
      model,
      reason: 'Server GEMINI_API_KEY is not configured — using offline Guided Tour.',
    };
  } catch {
    return {
      online: false,
      model: DEFAULT_GEMINI_MODEL,
      reason: 'AI service unreachable — using offline Guided Tour.',
    };
  }
}

export interface CopilotActionLog {
  name: string;
  summary: string;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions?: CopilotActionLog[];
  mode: 'gemini' | 'offline';
  timestamp: string;
}

export interface ConfigureSimArgs {
  preset?: PresetId;
  protocol?: ProtocolId;
  packetLossRate?: number;
  ackLossRate?: number;
  corruptionRate?: number;
  propagationDelayMs?: number;
  windowSize?: number;
  receiverBufferCapacity?: number;
  multiSocketDemo?: boolean;
  randomSeed?: number;
}

export interface CopilotToolHandlers {
  configureSimulation: (args: ConfigureSimArgs) => string;
  controlPlayback: (action: 'play' | 'pause' | 'step_forward' | 'reset') => string;
  inspectCurrentState: () => Record<string, unknown>;
}

export interface GuidedLesson {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  prompt: string;
  configure: ConfigureSimArgs;
  playback: 'play' | 'reset';
  explanation: string;
}

export const GUIDED_LESSONS: GuidedLesson[] = [
  {
    id: 'udp-crc',
    title: '1. UDP Checksum Corruption',
    subtitle: 'See bit corruption trigger BAD CRC and silent drop',
    badge: 'UDP',
    prompt: 'Demonstrate UDP checksum corruption on an unreliable channel',
    configure: {
      protocol: 'UDP',
      preset: 'UNRELIABLE',
      corruptionRate: 30,
      packetLossRate: 10,
      ackLossRate: 0,
      randomSeed: 42,
    },
    playback: 'play',
    explanation:
      'Watch the upper fiber lane: corrupted datagrams spark amber at the midpoint impairment node, turn into **BAD CRC**, and are silently dropped at the Receiver NIC. Because UDP is connectionless with no ACKs or timers, lost/corrupt frames are never retransmitted.',
  },
  {
    id: 'rdt20-flaw',
    title: '2. RDT 2.0 Fatal Feedback Flaw',
    subtitle: 'Garbled ACK/NAK forces duplicate acceptance',
    badge: 'RDT 2.0',
    prompt: 'Show me the fatal flaw in RDT 2.0 when ACK or NAK gets corrupted',
    configure: {
      protocol: 'RDT_2_0',
      packetLossRate: 0,
      ackLossRate: 0,
      corruptionRate: 35,
      propagationDelayMs: 50,
      randomSeed: 12,
    },
    playback: 'play',
    explanation:
      'RDT 2.0 adds checksums and ACK/NAK feedback, **but has no sequence numbers**. When feedback is corrupted, the sender retransmits blindly and the receiver accepts duplicate payload bytes—proving why RDT 2.1 introduced 1-bit alternating sequence numbers (`0`/`1`).',
  },
  {
    id: 'gbn-rtx',
    title: '3. Go-Back-N Retransmission Burst',
    subtitle: 'One lost packet triggers window-wide retransmission',
    badge: 'GBN',
    prompt: 'Why did Go-Back-N retransmit so many packets here?',
    configure: {
      protocol: 'GBN',
      preset: 'UNRELIABLE',
      windowSize: 4,
      randomSeed: 42,
    },
    playback: 'play',
    explanation:
      'Go-Back-N uses **cumulative ACKs** and a **single timer** on `base`. When one packet drops, the receiver discards later out-of-order frames. Once the radial countdown ring around `base` expires, GBN retransmits the entire in-flight window `[base..next-1]`—14 retransmissions under Scenario 2 (`seed=42`).',
  },
  {
    id: 'sr-ooo',
    title: '4. Selective Repeat OOO Buffering',
    subtitle: 'Per-packet timers & receiver buffer cut retransmits',
    badge: 'SR',
    prompt: 'Compare Selective Repeat against Go-Back-N on Scenario 2',
    configure: {
      protocol: 'SR',
      preset: 'UNRELIABLE',
      windowSize: 4,
      randomSeed: 42,
    },
    playback: 'play',
    explanation:
      'Under the exact same `seed=42` faults, **Selective Repeat** buffers out-of-order frames (`BUF #...` on the Receiver node) and assigns independent timers per packet. Only timed-out frames are resent—dropping retransmissions from **14 (GBN) → 3 (SR)** and completing in **528 ms vs. 1,218 ms**.',
  },
  {
    id: 'tcp-rwnd',
    title: '5. TCP Slow Start & rwnd Throttling',
    subtitle: '3-way handshake, cwnd growth, and flow control cap',
    badge: 'TCP',
    prompt: 'Show me how TCP Slow Start and rwnd flow control work',
    configure: {
      protocol: 'TCP',
      preset: 'CONSTRAINED',
      randomSeed: 42,
    },
    playback: 'play',
    explanation:
      'TCP opens with `SYN → SYN-ACK → ACK`, starts `cwnd = 1 MSS` (Slow Start doubles per RTT), and caps sending at **`min(cwnd, rwnd)`**. In Scenario 3 (`RcvBuffer = 2 segs`, slow drain), watch `rwnd` drop to `0`—pausing the sender until the receiver drains and sends a `WINDOW_UPDATE` ACK.',
  },
];

const GEMINI_TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'configure_simulation',
        description:
          'Configure the NetProto Lab transport protocol simulator parameters or load one of the 3 SRS test presets (NORMAL, UNRELIABLE, CONSTRAINED).',
        parameters: {
          type: 'OBJECT',
          properties: {
            preset: {
              type: 'STRING',
              enum: ['NORMAL', 'UNRELIABLE', 'CONSTRAINED'],
              description: 'Optional SRS test scenario preset to load.',
            },
            protocol: {
              type: 'STRING',
              enum: ['UDP', 'RDT_1_0', 'RDT_2_0', 'RDT_2_1', 'RDT_2_2', 'RDT_3_0', 'GBN', 'SR', 'TCP'],
              description: 'Transport layer protocol to simulate.',
            },
            packetLossRate: {
              type: 'NUMBER',
              description: 'Forward packet loss probability in percent (0-50).',
            },
            ackLossRate: {
              type: 'NUMBER',
              description: 'Return ACK/feedback loss probability in percent (0-50).',
            },
            corruptionRate: {
              type: 'NUMBER',
              description: 'Bit corruption probability percentage (0 to 50, e.g. 25 for 25% corruption — NOT a 0-1 decimal).',
            },
            propagationDelayMs: {
              type: 'NUMBER',
              description: 'One-way link propagation delay in ms (5-500).',
            },
            windowSize: {
              type: 'NUMBER',
              description: 'Sliding window size N (1-16).',
            },
            receiverBufferCapacity: {
              type: 'NUMBER',
              description: 'Receiver buffer capacity in segments (1-32).',
            },
            multiSocketDemo: {
              type: 'BOOLEAN',
              description: 'Enable round-robin multiplexing across ports 8080, 9090, and 53.',
            },
            randomSeed: {
              type: 'NUMBER',
              description: 'Deterministic Mulberry32 PRNG seed (default 42).',
            },
          },
        },
      },
      {
        name: 'control_playback',
        description: 'Control the live packet transit simulation timeline playback.',
        parameters: {
          type: 'OBJECT',
          properties: {
            action: {
              type: 'STRING',
              enum: ['play', 'pause', 'step_forward', 'reset'],
              description: 'Playback action to execute.',
            },
          },
          required: ['action'],
        },
      },
      {
        name: 'inspect_current_state',
        description:
          'Read live simulation metrics (cwnd, rwnd, ssthresh, retransmissions, delivery ratio, flaw alerts) and recent packet events.',
        parameters: {
          type: 'OBJECT',
          properties: {},
        },
      },
    ],
  },
];

const SYSTEM_INSTRUCTION = `You are the NetProto Lab AI Tutorial Guide inside a COMP-232 Computer Networks interactive Transport Layer Protocol Simulator.
Your goal is to teach students clearly and concisely while actively operating the simulator via function calling.
Rules:
1. When a student asks to see or demonstrate a protocol/concept, call configure_simulation and control_playback("play") so the animated host-to-host transit runs live.
2. When explaining "why did this happen here?" or analyzing the active run, call inspect_current_state first and reference the exact numbers (retransmissions, cwnd, rwnd, ssthresh, deliveryRatioPct, events).
3. Keep answers crisp, educational, and under 160 words using plain markdown bullets/bolding. Avoid mentioning internal React code.`;

export function buildStateSnapshot(
  config: SimulationConfig,
  result: SimulationResult,
  snapshot: TimelineSnapshot | null,
  currentTimeMs: number
): Record<string, unknown> {
  const recentEvents = result.events
    .filter((e) => e.simTimeMs <= currentTimeMs + 0.01)
    .slice(-8)
    .map((e) => ({
      t: e.simTimeMs,
      type: e.eventType,
      seg: e.segmentIndex,
      seq: e.seqNum,
      ack: e.ackNum,
      flags: e.tcpFlags,
      crcValid: e.checksumValid,
      note: e.notes,
    }));

  return {
    protocol: config.protocol,
    seed: config.randomSeed,
    channel: {
      packetLossPct: config.packetLossRate,
      ackLossPct: config.ackLossRate,
      corruptionPct: config.corruptionRate,
      delayMs: config.propagationDelayMs,
      windowSize: config.windowSize,
      rcvBufferSegs: config.receiverBufferCapacity,
    },
    currentTimeMs: Number(currentTimeMs.toFixed(1)),
    completionTimeMs: result.metrics.completionTimeMs,
    deliveryStatus: result.metrics.deliveryStatus,
    deliveryRatioPct: result.metrics.deliveryRatioPct,
    deliveredSegments: `${result.metrics.deliveredSegments}/${result.metrics.totalSegments}`,
    retransmissions: result.metrics.retransmissionCount,
    timeouts: result.metrics.timeoutCount,
    droppedLoss: result.metrics.droppedLossCount,
    droppedCorrupt: result.metrics.droppedCorruptCount,
    throughputBps: result.metrics.throughputBps,
    flawDetected: result.metrics.flawDetected,
    flawNote: result.metrics.flawNote,
    liveWindow: snapshot
      ? {
          sendBase: snapshot.sendBase,
          nextSeqNum: snapshot.nextSeqNum,
          rcvBase: snapshot.rcvBase,
          cwndMss: snapshot.cwndMss,
          ssthreshMss: snapshot.ssthreshMss,
          rwndBytes: snapshot.rwndBytes,
          rwndMss: snapshot.rwndMss,
          effectiveWindowMss: snapshot.effectiveWindowMss,
          tcpState: snapshot.tcpState,
          congestionPhase: snapshot.congestionPhase,
        }
      : null,
    recentEvents,
  };
}

interface GeminiPart {
  text?: string;
  thoughtSignature?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: { result: Record<string, unknown> } };
}

interface GeminiContent {
  role: 'user' | 'model' | 'function';
  parts: GeminiPart[];
}

export async function runGeminiCopilotTurn(
  userText: string,
  history: CopilotMessage[],
  handlers: CopilotToolHandlers
): Promise<{
  reply: string;
  actions: CopilotActionLog[];
  mode: 'gemini' | 'offline';
  fallbackReason?: string;
}> {
  const contents: GeminiContent[] = history.slice(-6).map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content }],
  }));
  contents.push({ role: 'user', parts: [{ text: userText }] });

  const actions: CopilotActionLog[] = [];

  try {
    for (let round = 0; round < 4; round++) {
      const resp = await fetch(GEMINI_PROXY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
          contents,
          tools: GEMINI_TOOLS,
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 512,
          },
        }),
      });

      if (resp.status === 404) {
        return runOfflineCopilot(
          userText,
          handlers,
          'Local /api/gemini endpoint unavailable (run `vercel dev` locally) — using offline Guided Tour.'
        );
      }

      if (resp.status === 503) {
        return runOfflineCopilot(
          userText,
          handlers,
          'Server GEMINI_API_KEY is not configured — using offline Guided Tour.'
        );
      }

      if (!resp.ok) {
        const errJson = (await resp.json().catch(() => null)) as { error?: string } | null;
        const msg = errJson?.error ? `HTTP ${resp.status}: ${errJson.error}` : `HTTP ${resp.status}`;
        throw new Error(msg);
      }

      const json = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
      };

      const parts = json.candidates?.[0]?.content?.parts ?? [];
      const fnCalls = parts.filter((p) => p.functionCall);

      if (fnCalls.length === 0) {
        const replyText = parts
          .map((p) => p.text ?? '')
          .join('\n')
          .trim();
        return {
          reply: replyText || 'Simulation updated. Watch the Live Packet Transit canvas to observe each frame.',
          actions,
          mode: 'gemini',
        };
      }

      contents.push({ role: 'model', parts });

      const responseParts: GeminiPart[] = [];
      for (const part of fnCalls) {
        const fc = part.functionCall!;
        let resultObj: Record<string, unknown> = {};

        if (fc.name === 'configure_simulation') {
          const summary = handlers.configureSimulation((fc.args ?? {}) as ConfigureSimArgs);
          actions.push({ name: fc.name, summary });
          resultObj = { status: 'ok', summary };
        } else if (fc.name === 'control_playback') {
          const rawAction = String(fc.args?.action ?? 'play');
          const safeAction =
            rawAction === 'pause' || rawAction === 'step_forward' || rawAction === 'reset'
              ? rawAction
              : 'play';
          const summary = handlers.controlPlayback(safeAction);
          actions.push({ name: fc.name, summary });
          resultObj = { status: 'ok', summary };
        } else if (fc.name === 'inspect_current_state') {
          resultObj = handlers.inspectCurrentState();
          actions.push({ name: fc.name, summary: `Inspected ${String(resultObj.protocol ?? '')} state` });
        }

        responseParts.push({
          functionResponse: {
            ...(fc.id ? { id: fc.id } : {}),
            name: fc.name,
            response: { result: resultObj },
          },
        });
      }

      contents.push({ role: 'user', parts: responseParts });
    }

    return {
      reply: 'Completed simulator actions. Check the live transit canvas and telemetry strip above.',
      actions,
      mode: 'gemini',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    return runOfflineCopilot(userText, handlers, `Gemini unavailable (${msg}) — switched to offline guided mode.`);
  }
}

export function runOfflineCopilot(
  userText: string,
  handlers: CopilotToolHandlers,
  fallbackReason?: string
): {
  reply: string;
  actions: CopilotActionLog[];
  mode: 'offline';
  fallbackReason?: string;
} {
  const q = userText.toLowerCase();
  const actions: CopilotActionLog[] = [];

  if (q.includes('udp') || q.includes('checksum') || q.includes('crc') || q.includes('corrupt')) {
    const lesson = GUIDED_LESSONS[0];
    actions.push({ name: 'configure_simulation', summary: handlers.configureSimulation(lesson.configure) });
    actions.push({ name: 'control_playback', summary: handlers.controlPlayback(lesson.playback) });
    return { reply: `**${lesson.title}**\n\n${lesson.explanation}`, actions, mode: 'offline', fallbackReason };
  }

  if (q.includes('2.0') || q.includes('flaw') || q.includes('nak') || q.includes('duplicate')) {
    const lesson = GUIDED_LESSONS[1];
    actions.push({ name: 'configure_simulation', summary: handlers.configureSimulation(lesson.configure) });
    actions.push({ name: 'control_playback', summary: handlers.controlPlayback(lesson.playback) });
    return { reply: `**${lesson.title}**\n\n${lesson.explanation}`, actions, mode: 'offline', fallbackReason };
  }

  if (q.includes('selective') || q.includes(' sr') || q === 'sr' || q.includes('ooo') || q.includes('buffer')) {
    const lesson = GUIDED_LESSONS[3];
    actions.push({ name: 'configure_simulation', summary: handlers.configureSimulation(lesson.configure) });
    actions.push({ name: 'control_playback', summary: handlers.controlPlayback(lesson.playback) });
    return { reply: `**${lesson.title}**\n\n${lesson.explanation}`, actions, mode: 'offline', fallbackReason };
  }

  if (q.includes('gbn') || q.includes('go-back') || q.includes('go back') || q.includes('retransmit')) {
    const state = handlers.inspectCurrentState();
    if (state.protocol === 'GBN') {
      actions.push({ name: 'inspect_current_state', summary: 'Read active GBN metrics' });
      return {
        reply: `In your active **GBN** run (\`seed=${String(state.seed)}\`), there were **${String(state.retransmissions)} retransmissions** and **${String(state.timeouts)} timeouts** across **${String(state.deliveredSegments)}** segments (${String(state.completionTimeMs)} ms, ${String(state.throughputBps)} B/s).\n\nBecause Go-Back-N uses **cumulative ACKs** and discards out-of-order frames, every timeout on \`base\` forces the sender to retransmit the *entire* in-flight window \`[base..next-1]\`. Try asking me to **"Compare Selective Repeat"** to watch the drop in retransmissions.`,
        actions,
        mode: 'offline',
        fallbackReason,
      };
    }
    const lesson = GUIDED_LESSONS[2];
    actions.push({ name: 'configure_simulation', summary: handlers.configureSimulation(lesson.configure) });
    actions.push({ name: 'control_playback', summary: handlers.controlPlayback(lesson.playback) });
    return { reply: `**${lesson.title}**\n\n${lesson.explanation}`, actions, mode: 'offline', fallbackReason };
  }

  if (q.includes('tcp') || q.includes('slow start') || q.includes('cwnd') || q.includes('rwnd') || q.includes('handshake')) {
    const lesson = GUIDED_LESSONS[4];
    actions.push({ name: 'configure_simulation', summary: handlers.configureSimulation(lesson.configure) });
    actions.push({ name: 'control_playback', summary: handlers.controlPlayback(lesson.playback) });
    return { reply: `**${lesson.title}**\n\n${lesson.explanation}`, actions, mode: 'offline', fallbackReason };
  }

  if (q.includes('step')) {
    actions.push({ name: 'control_playback', summary: handlers.controlPlayback('step_forward') });
    const state = handlers.inspectCurrentState();
    return {
      reply: `Stepped forward to **${String(state.currentTimeMs)} ms** (${String(state.protocol)}). Status: **${String(state.deliveryStatus)}**, Retransmissions: **${String(state.retransmissions)}**.`,
      actions,
      mode: 'offline',
      fallbackReason,
    };
  }

  if (q.includes('play') || q.includes('start') || q.includes('run')) {
    actions.push({ name: 'control_playback', summary: handlers.controlPlayback('play') });
    return {
      reply: 'Started live packet transit playback. Watch data capsules move along the upper lane and ACKs return on the lower lane!',
      actions,
      mode: 'offline',
      fallbackReason,
    };
  }

  if (q.includes('reset')) {
    actions.push({ name: 'control_playback', summary: handlers.controlPlayback('reset') });
    return {
      reply: 'Timeline reset to `0 ms`. Click **Play** or **Step Forward** to inspect each discrete event.',
      actions,
      mode: 'offline',
      fallbackReason,
    };
  }

  // Default: inspect active state and explain what just happened
  const state = handlers.inspectCurrentState();
  actions.push({ name: 'inspect_current_state', summary: `Read active ${String(state.protocol)} telemetry` });
  const win = state.liveWindow as Record<string, unknown> | null;
  const tcpLine =
    state.protocol === 'TCP' && win
      ? `\n- **TCP Window:** \`cwnd = ${String(win.cwndMss)} MSS\`, \`ssthresh = ${String(win.ssthreshMss)} MSS\`, \`rwnd = ${String(win.rwndMss)} MSS\` (\`${String(win.tcpState)}\`)`
      : '';
  const flawLine = state.flawNote ? `\n- **Protocol Alert:** ${String(state.flawNote)}` : '';

  return {
    reply: `Here is your live **${String(state.protocol)}** summary (\`seed=${String(state.seed)}\`):\n- **Delivery:** ${String(state.deliveredSegments)} (${String(state.deliveryRatioPct)}% — **${String(state.deliveryStatus)}**)\n- **Retransmissions / Timeouts:** ${String(state.retransmissions)} RTX / ${String(state.timeouts)} TO\n- **Drops:** ${String(state.droppedLoss)} loss, ${String(state.droppedCorrupt)} corrupt\n- **Completion:** ${String(state.completionTimeMs)} ms (${String(state.throughputBps)} B/s)${tcpLine}${flawLine}\n\nTry any Guided Tour lesson above or ask: *"Demo UDP checksum corruption"*, *"Show RDT 2.0 flaw"*, *"Why did GBN retransmit?"*, or *"Show TCP Slow Start"*.`,
    actions,
    mode: 'offline',
    fallbackReason,
  };
}
