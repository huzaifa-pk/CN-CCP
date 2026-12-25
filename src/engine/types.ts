export type ProtocolId =
  | 'UDP'
  | 'RDT_1_0'
  | 'RDT_2_0'
  | 'RDT_2_1'
  | 'RDT_2_2'
  | 'RDT_3_0'
  | 'GBN'
  | 'SR'
  | 'TCP';

export type EventType =
  | 'SEND'
  | 'RECEIVE'
  | 'ACK_SEND'
  | 'ACK_RECEIVE'
  | 'NAK_SEND'
  | 'DROP_LOSS'
  | 'DROP_CORRUPT'
  | 'DROP_BUFFER_FULL'
  | 'TIMEOUT'
  | 'RETRANSMIT'
  | 'REASSEMBLE';

export type SegmentState =
  | 'QUEUED'
  | 'IN_FLIGHT'
  | 'ACKED'
  | 'BUFFERED_OOO'
  | 'LOST_OR_CORRUPT'
  | 'DELIVERED';

export type PayloadMode = 'TEXT' | 'FILE';

export type DeliveryStatus = 'DELIVERED' | 'PARTIAL' | 'FAILED';

export type PresetId = 'NORMAL' | 'UNRELIABLE' | 'CONSTRAINED';

export type TcpState =
  | 'CLOSED'
  | 'SYN_SENT'
  | 'SYN_RCVD'
  | 'ESTABLISHED'
  | 'FIN_WAIT_1'
  | 'FIN_WAIT_2'
  | 'TIME_WAIT'
  | 'CLOSE_WAIT'
  | 'LAST_ACK';

export type CongestionPhase = 'SLOW_START' | 'CONGESTION_AVOIDANCE' | 'LOSS_RECOVERY' | 'N/A';

export type PacketDirection = 'DATA' | 'CONTROL';

export type PacketKind = 'DATA' | 'ACK' | 'NAK' | 'SYN' | 'SYN-ACK' | 'FIN' | 'FIN-ACK' | 'WINDOW_UPDATE';

export type FlightOutcome = 'DELIVERED' | 'LOST' | 'CORRUPTED' | 'BUFFER_FULL';

export interface ProtocolMeta {
  id: ProtocolId;
  shortName: string;
  name: string;
  group: 'UDP' | 'RDT' | 'PIPELINED' | 'TCP';
  summary: string;
  features: string[];
}

export const PROTOCOL_META: Record<ProtocolId, ProtocolMeta> = {
  UDP: {
    id: 'UDP',
    shortName: 'UDP',
    name: 'User Datagram Protocol',
    group: 'UDP',
    summary: 'Connectionless, best-effort single-pass datagram transfer with 16-bit checksum.',
    features: ['No handshake', 'No ACKs / Retransmits', '16-bit 1s-comp checksum'],
  },
  RDT_1_0: {
    id: 'RDT_1_0',
    shortName: 'RDT 1.0',
    name: 'RDT 1.0 (Ideal Channel)',
    group: 'RDT',
    summary: 'Assumes a perfectly reliable underlying channel with zero bit errors or packet loss.',
    features: ['No error checks', 'No feedback', 'Single-pass assumption'],
  },
  RDT_2_0: {
    id: 'RDT_2_0',
    shortName: 'RDT 2.0',
    name: 'RDT 2.0 (ACK / NAK)',
    group: 'RDT',
    summary: 'Adds checksum error detection and ACK/NAK feedback. Vulnerable to garbled ACKs/NAKs.',
    features: ['Checksum on DATA', 'ACK / NAK feedback', 'Flaw: no seq# on duplicates'],
  },
  RDT_2_1: {
    id: 'RDT_2_1',
    shortName: 'RDT 2.1',
    name: 'RDT 2.1 (1-Bit Seq#)',
    group: 'RDT',
    summary: 'Adds alternating 1-bit sequence numbers (0/1) and checksums on ACK/NAK control frames.',
    features: ['Seq# 0 and 1', 'Protected ACK / NAK', 'Handles duplicate DATA'],
  },
  RDT_2_2: {
    id: 'RDT_2_2',
    shortName: 'RDT 2.2',
    name: 'RDT 2.2 (NAK-Free)',
    group: 'RDT',
    summary: 'Replaces explicit NAKs with duplicate numbered ACKs (ACK 0 / ACK 1).',
    features: ['No NAK packets', 'Duplicate ACK signals error', 'Seq# 0 and 1'],
  },
  RDT_3_0: {
    id: 'RDT_3_0',
    shortName: 'RDT 3.0',
    name: 'RDT 3.0 (Stop-and-Wait)',
    group: 'RDT',
    summary: 'Alternating-bit protocol with countdown timer to recover from both packet and ACK loss.',
    features: ['Retransmission timer', 'Loss & corruption safe', 'Stop-and-Wait (W=1)'],
  },
  GBN: {
    id: 'GBN',
    shortName: 'GBN',
    name: 'Go-Back-N (Sliding Window)',
    group: 'PIPELINED',
    summary: 'Pipelined sender window with cumulative ACKs; receiver discards out-of-order packets.',
    features: ['Window size N', 'Cumulative ACKs', 'Retransmits [base..next-1]'],
  },
  SR: {
    id: 'SR',
    shortName: 'SR',
    name: 'Selective Repeat',
    group: 'PIPELINED',
    summary: 'Pipelined window with individual ACKs, per-packet timers, and receiver OOO buffering.',
    features: ['Window size N', 'Per-packet timers', 'Receiver OOO buffer'],
  },
  TCP: {
    id: 'TCP',
    shortName: 'TCP',
    name: 'TCP (Full Stack)',
    group: 'TCP',
    summary: '3-way handshake, byte-stream seq/ack, dynamic rwnd flow control, cwnd congestion control, and FIN teardown.',
    features: ['SYN/ACK & FIN teardown', 'rwnd flow control', 'Slow Start & CA'],
  },
};

export interface SimulationConfig {
  protocol: ProtocolId;
  payloadMode: PayloadMode;
  messageText: string;
  fileSizeBytes: number;
  segmentSizeBytes: number;
  sourcePort: number;
  destinationPort: number;
  multiSocketDemo: boolean;
  windowSize: number;
  receiverBufferCapacity: number; // in segments
  constrainedReceiver: boolean; // throttled application read rate for Scenario 3
  packetLossRate: number; // 0..50 percent
  ackLossRate: number; // 0..50 percent
  corruptionRate: number; // 0..50 percent
  propagationDelayMs: number; // 5..1000 ms
  randomSeed: number;
}

export interface ValidationError {
  field: keyof SimulationConfig | 'general';
  message: string;
}

export interface SegmentChunk {
  index: number;
  payloadOffset: number;
  payloadLength: number;
  payloadBytes: Uint8Array;
  payloadText: string;
  srcPort: number;
  dstPort: number;
  socketName: string;
  udpLength: number;
  checksum: number;
  checksumHex: string;
}

export interface SocketDelivery {
  port: number;
  socketName: string;
  segmentIndices: number[];
  bytesDelivered: number;
  expectedBytes: number;
  reassembledText: string;
  expectedText: string;
  complete: boolean;
  corruptedCount: number;
}

export interface PacketHeader {
  protocol: ProtocolId;
  kind: PacketKind;
  srcPort: number;
  dstPort: number;
  socketName: string;
  segmentIndex: number | null;
  seqNum: number | null;
  ackNum: number | null;
  flags: string;
  lengthBytes: number;
  payloadLength: number;
  checksumSentHex: string;
  checksumComputedHex: string;
  checksumValid: boolean;
  rwndBytes: number | null;
  cwndMss: number | null;
  ssthreshMss: number | null;
  payloadPreview: string;
}

export interface FlightPacket {
  id: string;
  direction: PacketDirection;
  kind: PacketKind;
  label: string;
  sendTimeMs: number;
  arriveTimeMs: number;
  dropTimeMs: number | null;
  outcome: FlightOutcome;
  isRetransmit: boolean;
  isDuplicate: boolean;
  isCorrupted: boolean;
  header: PacketHeader;
}

export interface PacketEvent {
  id: number;
  simTimeMs: number;
  eventType: EventType;
  protocol: ProtocolId;
  flightId: string | null;
  segmentIndex: number | null;
  seqNum: number | null;
  ackNum: number | null;
  tcpFlags: string;
  checksumHex: string;
  checksumValid: boolean;
  rwnd: number | null; // in bytes for TCP
  cwnd: number | null; // in MSS for TCP
  ssthresh: number | null; // in MSS for TCP
  notes: string;
  header: PacketHeader | null;
}

export interface ActiveTimer {
  id: string;
  label: string;
  segmentIndex: number | null;
  startedAtMs: number;
  expiresAtMs: number;
}

export interface TimelineSnapshot {
  eventId: number;
  simTimeMs: number;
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

export interface CwndPoint {
  timeMs: number;
  rtt: number;
  cwndMss: number;
  ssthreshMss: number;
  rwndMss: number;
  effectiveWindowMss: number;
  phase: CongestionPhase;
  eventNote: string;
}

export interface SimulationMetrics {
  payloadBytes: number;
  segmentSizeBytes: number;
  totalSegments: number;
  deliveredSegments: number;
  deliveryRatioPct: number;
  deliveryStatus: DeliveryStatus;
  totalTransmissions: number;
  dataTransmissions: number;
  controlTransmissions: number;
  retransmissionCount: number;
  droppedLossCount: number;
  droppedCorruptCount: number;
  droppedBufferFullCount: number;
  timeoutCount: number;
  completionTimeMs: number;
  throughputBps: number;
  effectiveLossRatePct: number;
  flawDetected: boolean;
  flawNote: string | null;
  stalled: boolean;
  stallReason: string | null;
  integrityMatch: boolean;
}

export interface SimulationResult {
  id: string;
  config: SimulationConfig;
  originalPayloadText: string;
  originalPayloadBytes: number;
  segments: SegmentChunk[];
  flights: FlightPacket[];
  events: PacketEvent[];
  snapshots: TimelineSnapshot[];
  cwndSeries: CwndPoint[];
  socketDeliveries: SocketDelivery[];
  reassembledOutput: string;
  metrics: SimulationMetrics;
  generatedAtIso: string;
}

export interface SavedRunRecord {
  id: string;
  createdAt: string;
  runLabel: string;
  protocol: ProtocolId;
  payloadBytes: number;
  segmentSizeBytes: number;
  totalSegments: number;
  sourcePort: number;
  destinationPort: number;
  windowSize: number;
  receiverBufferCapacity: number;
  packetLossRate: number;
  ackLossRate: number;
  corruptionRate: number;
  propagationDelayMs: number;
  randomSeed: number;
  deliveryStatus: DeliveryStatus;
  deliveredSegments: number;
  deliveryRatioPct: number;
  totalTransmissions: number;
  retransmissionCount: number;
  completionTimeMs: number;
  throughputBps: number;
  effectiveLossRate: number;
  reassembledOutput: string;
  source: 'neon' | 'local';
}

export interface ChannelPreset {
  id: PresetId;
  title: string;
  subtitle: string;
  badge: string;
  patch: Partial<SimulationConfig>;
}
