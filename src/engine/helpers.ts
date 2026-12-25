import { demultiplexAndReassemble } from './segmentation.ts';
import type {
  ActiveTimer,
  CongestionPhase,
  CwndPoint,
  DeliveryStatus,
  EventType,
  FlightPacket,
  PacketEvent,
  PacketHeader,
  SegmentChunk,
  SegmentState,
  SimulationConfig,
  SimulationMetrics,
  SimulationResult,
  TcpState,
  TimelineSnapshot,
} from './types.ts';

export const MAX_EVENTS = 2500;
export const MAX_SIM_TIME_MS = 120000;

export interface SnapshotContext {
  segmentStates: SegmentState[];
  sendBase: number;
  nextSeqNum: number;
  rcvBase: number;
  windowSize: number;
  tcpState: TcpState | null;
  congestionPhase: CongestionPhase;
  cwndMss: number | null;
  ssthreshMss: number | null;
  rwndBytes: number | null;
  rwndMss: number | null;
  effectiveWindowMss: number | null;
  rcvBufferUsedSegments: number;
  rcvBufferCapacity: number;
  activeTimers: ActiveTimer[];
  lastByteSent: number;
  lastByteAcked: number;
  lastByteRcvd: number;
  lastByteRead: number;
  narration: string;
}

export class TraceRecorder {
  readonly config: SimulationConfig;
  readonly originalPayloadText: string;
  readonly originalPayloadBytes: number;
  readonly segments: SegmentChunk[];
  readonly flights: FlightPacket[] = [];
  readonly events: PacketEvent[] = [];
  readonly snapshots: TimelineSnapshot[] = [];
  readonly cwndSeries: CwndPoint[] = [];
  readonly deliveredPayloads = new Map<number, { bytes: Uint8Array; corrupted: boolean }>();

  dataTransmissions = 0;
  controlTransmissions = 0;
  retransmissionCount = 0;
  droppedLossCount = 0;
  droppedCorruptCount = 0;
  droppedBufferFullCount = 0;
  timeoutCount = 0;
  flawDetected = false;
  flawNote: string | null = null;
  stalled = false;
  stallReason: string | null = null;
  private flightCounter = 0;

  constructor(
    config: SimulationConfig,
    originalPayloadText: string,
    originalPayloadBytes: number,
    segments: SegmentChunk[]
  ) {
    this.config = config;
    this.originalPayloadText = originalPayloadText;
    this.originalPayloadBytes = originalPayloadBytes;
    this.segments = segments;
  }

  nextFlightId(prefix: string): string {
    this.flightCounter++;
    return `${prefix}-${this.flightCounter}`;
  }

  canContinue(timeMs: number): boolean {
    return this.events.length < MAX_EVENTS && timeMs <= MAX_SIM_TIME_MS;
  }

  recordEvent(
    params: {
      simTimeMs: number;
      eventType: EventType;
      flightId?: string | null;
      segmentIndex?: number | null;
      seqNum?: number | null;
      ackNum?: number | null;
      tcpFlags?: string;
      checksumHex?: string;
      checksumValid?: boolean;
      rwnd?: number | null;
      cwnd?: number | null;
      ssthresh?: number | null;
      notes: string;
      header?: PacketHeader | null;
    },
    snapshot: SnapshotContext
  ): PacketEvent {
    const id = this.events.length + 1;
    const evt: PacketEvent = {
      id,
      simTimeMs: Number(params.simTimeMs.toFixed(2)),
      eventType: params.eventType,
      protocol: this.config.protocol,
      flightId: params.flightId ?? null,
      segmentIndex: params.segmentIndex ?? null,
      seqNum: params.seqNum ?? null,
      ackNum: params.ackNum ?? null,
      tcpFlags: params.tcpFlags ?? '',
      checksumHex: params.checksumHex ?? '—',
      checksumValid: params.checksumValid ?? true,
      rwnd: params.rwnd ?? null,
      cwnd: params.cwnd ?? null,
      ssthresh: params.ssthresh ?? null,
      notes: params.notes,
      header: params.header ?? null,
    };
    this.events.push(evt);
    this.snapshots.push({
      eventId: id,
      simTimeMs: evt.simTimeMs,
      segmentStates: [...snapshot.segmentStates],
      sendBase: snapshot.sendBase,
      nextSeqNum: snapshot.nextSeqNum,
      rcvBase: snapshot.rcvBase,
      windowSize: snapshot.windowSize,
      tcpState: snapshot.tcpState,
      congestionPhase: snapshot.congestionPhase,
      cwndMss: snapshot.cwndMss,
      ssthreshMss: snapshot.ssthreshMss,
      rwndBytes: snapshot.rwndBytes,
      rwndMss: snapshot.rwndMss,
      effectiveWindowMss: snapshot.effectiveWindowMss,
      rcvBufferUsedSegments: snapshot.rcvBufferUsedSegments,
      rcvBufferCapacity: snapshot.rcvBufferCapacity,
      activeTimers: snapshot.activeTimers.map((t) => ({ ...t })),
      lastByteSent: snapshot.lastByteSent,
      lastByteAcked: snapshot.lastByteAcked,
      lastByteRcvd: snapshot.lastByteRcvd,
      lastByteRead: snapshot.lastByteRead,
      narration: snapshot.narration,
    });
    return evt;
  }

  finalize(lastTimeMs: number): SimulationResult {
    const { socketDeliveries, reassembledOutput, integrityMatch } = demultiplexAndReassemble(
      this.segments,
      this.deliveredPayloads
    );

    const totalSegments = this.segments.length;
    const deliveredSegments = this.deliveredPayloads.size;
    const deliveryRatioPct = totalSegments > 0 ? Number(((deliveredSegments / totalSegments) * 100).toFixed(2)) : 0;

    let deliveryStatus: DeliveryStatus = 'FAILED';
    if (deliveredSegments === totalSegments && integrityMatch && !this.flawDetected) {
      deliveryStatus = 'DELIVERED';
    } else if (deliveredSegments > 0) {
      deliveryStatus = 'PARTIAL';
    }

    const deliveredBytes = Array.from(this.deliveredPayloads.values()).reduce((sum, v) => sum + v.bytes.length, 0);
    const completionTimeMs = Number(Math.max(lastTimeMs, this.events[this.events.length - 1]?.simTimeMs ?? 0).toFixed(2));
    const throughputBps =
      completionTimeMs > 0 ? Number(((deliveredBytes / (completionTimeMs / 1000))).toFixed(2)) : 0;

    const totalTransmissions = this.dataTransmissions + this.controlTransmissions;
    const totalDataDrops = this.droppedLossCount + this.droppedCorruptCount + this.droppedBufferFullCount;
    const effectiveLossRatePct =
      this.dataTransmissions > 0 ? Number(((totalDataDrops / this.dataTransmissions) * 100).toFixed(2)) : 0;

    const metrics: SimulationMetrics = {
      payloadBytes: this.originalPayloadBytes,
      segmentSizeBytes: this.config.segmentSizeBytes,
      totalSegments,
      deliveredSegments,
      deliveryRatioPct,
      deliveryStatus,
      totalTransmissions,
      dataTransmissions: this.dataTransmissions,
      controlTransmissions: this.controlTransmissions,
      retransmissionCount: this.retransmissionCount,
      droppedLossCount: this.droppedLossCount,
      droppedCorruptCount: this.droppedCorruptCount,
      droppedBufferFullCount: this.droppedBufferFullCount,
      timeoutCount: this.timeoutCount,
      completionTimeMs,
      throughputBps,
      effectiveLossRatePct,
      flawDetected: this.flawDetected,
      flawNote: this.flawNote,
      stalled: this.stalled,
      stallReason: this.stallReason,
      integrityMatch,
    };

    const deterministicId = `sim-${this.config.protocol}-${this.config.randomSeed}-${this.config.packetLossRate}-${this.config.corruptionRate}-${this.config.ackLossRate}-${this.config.windowSize}-${this.config.receiverBufferCapacity}-${totalSegments}`;

    return {
      id: deterministicId,
      config: { ...this.config },
      originalPayloadText: this.originalPayloadText,
      originalPayloadBytes: this.originalPayloadBytes,
      segments: this.segments,
      flights: this.flights,
      events: this.events,
      snapshots: this.snapshots,
      cwndSeries: this.cwndSeries,
      socketDeliveries,
      reassembledOutput,
      metrics,
      generatedAtIso: new Date(0).toISOString(),
    };
  }
}

export function previewPayload(text: string, maxLen = 40): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen)}…`;
}
