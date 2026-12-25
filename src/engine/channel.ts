import { SeededPRNG } from './prng.ts';
import type { ChannelPreset, PresetId, SimulationConfig, ValidationError } from './types.ts';

export const DEFAULT_MESSAGE =
  'HTTP/1.1 200 OK | CN-CCP Transport Lab: Reliable byte-stream framing, checksum validation, sliding window pipelining, and TCP congestion control demonstration payload.';

export const DEFAULT_CONFIG: SimulationConfig = {
  protocol: 'TCP',
  payloadMode: 'TEXT',
  messageText: DEFAULT_MESSAGE,
  fileSizeBytes: 512,
  segmentSizeBytes: 24,
  sourcePort: 50001,
  destinationPort: 8080,
  multiSocketDemo: false,
  windowSize: 4,
  receiverBufferCapacity: 8,
  constrainedReceiver: false,
  packetLossRate: 0,
  ackLossRate: 0,
  corruptionRate: 0,
  propagationDelayMs: 50,
  randomSeed: 42,
};

/**
 * SRS Test Plan Presets:
 * 1. Normal Transfer
 * 2. Unreliable Channel
 * 3. Constrained Capacity
 */
export const CHANNEL_PRESETS: Record<PresetId, ChannelPreset> = {
  NORMAL: {
    id: 'NORMAL',
    title: 'Scenario 1: Normal Transfer',
    subtitle: '0% loss, 0% corruption, 0% ACK loss, large rwnd',
    badge: 'IDEAL',
    patch: {
      packetLossRate: 0,
      ackLossRate: 0,
      corruptionRate: 0,
      propagationDelayMs: 50,
      windowSize: 4,
      receiverBufferCapacity: 10,
      constrainedReceiver: false,
      segmentSizeBytes: 24,
      randomSeed: 42,
    },
  },
  UNRELIABLE: {
    id: 'UNRELIABLE',
    title: 'Scenario 2: Unreliable Channel',
    subtitle: '20% packet loss, 15% bit corruption, 10% ACK loss',
    badge: 'FAULTY',
    patch: {
      packetLossRate: 20,
      corruptionRate: 15,
      ackLossRate: 10,
      propagationDelayMs: 50,
      windowSize: 4,
      receiverBufferCapacity: 8,
      constrainedReceiver: false,
      segmentSizeBytes: 24,
      randomSeed: 42,
    },
  },
  CONSTRAINED: {
    id: 'CONSTRAINED',
    title: 'Scenario 3: Constrained Capacity',
    subtitle: 'Small receiver window (rwnd = 2) + slow app drain',
    badge: 'BOTTLENECK',
    patch: {
      payloadMode: 'FILE',
      fileSizeBytes: 384,
      segmentSizeBytes: 32,
      packetLossRate: 5,
      ackLossRate: 0,
      corruptionRate: 0,
      propagationDelayMs: 60,
      windowSize: 6,
      receiverBufferCapacity: 2,
      constrainedReceiver: true,
      randomSeed: 42,
    },
  },
};

export const PRESET_LIST: ChannelPreset[] = [
  CHANNEL_PRESETS.NORMAL,
  CHANNEL_PRESETS.UNRELIABLE,
  CHANNEL_PRESETS.CONSTRAINED,
];

/**
 * Validates simulation inputs per FR-05.
 */
export function validateConfig(config: SimulationConfig): ValidationError[] {
  const errors: ValidationError[] = [];

  if (config.payloadMode === 'TEXT' && config.messageText.trim().length === 0) {
    errors.push({ field: 'messageText', message: 'Enter a non-empty message payload.' });
  }
  if (config.payloadMode === 'FILE') {
    if (!Number.isFinite(config.fileSizeBytes) || config.fileSizeBytes < 64 || config.fileSizeBytes > 10240) {
      errors.push({ field: 'fileSizeBytes', message: 'File payload must be between 64 B and 10,240 B (10 KB).' });
    }
  }
  if (!Number.isFinite(config.segmentSizeBytes) || config.segmentSizeBytes < 8 || config.segmentSizeBytes > 512) {
    errors.push({ field: 'segmentSizeBytes', message: 'Segment Size (MSS) must be between 8 B and 512 B.' });
  }
  if (!Number.isInteger(config.sourcePort) || config.sourcePort < 1 || config.sourcePort > 65535) {
    errors.push({ field: 'sourcePort', message: 'Source Port must be an integer between 1 and 65535.' });
  }
  if (!Number.isInteger(config.destinationPort) || config.destinationPort < 1 || config.destinationPort > 65535) {
    errors.push({ field: 'destinationPort', message: 'Destination Port must be an integer between 1 and 65535.' });
  }
  if (config.packetLossRate < 0 || config.packetLossRate > 50) {
    errors.push({ field: 'packetLossRate', message: 'Packet loss probability must be between 0% and 50%.' });
  }
  if (config.ackLossRate < 0 || config.ackLossRate > 50) {
    errors.push({ field: 'ackLossRate', message: 'ACK loss probability must be between 0% and 50%.' });
  }
  if (config.corruptionRate < 0 || config.corruptionRate > 50) {
    errors.push({ field: 'corruptionRate', message: 'Bit corruption probability must be between 0% and 50%.' });
  }
  if (config.propagationDelayMs < 5 || config.propagationDelayMs > 1000) {
    errors.push({ field: 'propagationDelayMs', message: 'Propagation delay must be between 5 ms and 1000 ms.' });
  }
  if (config.windowSize < 1 || config.windowSize > 16) {
    errors.push({ field: 'windowSize', message: 'Window size (N) must be between 1 and 16 segments.' });
  }
  if (config.receiverBufferCapacity < 1 || config.receiverBufferCapacity > 32) {
    errors.push({ field: 'receiverBufferCapacity', message: 'Receiver buffer capacity must be between 1 and 32 segments.' });
  }

  return errors;
}

export interface ChannelOutcome {
  status: 'DELIVERED' | 'LOST' | 'CORRUPTED';
  arriveTimeMs: number;
  dropTimeMs: number | null;
  delayMs: number;
}

/**
 * Simulates one-way network channel traversal with deterministic jitter,
 * packet/ACK loss, and bit corruption.
 */
export function simulateChannelTransmission(
  rng: SeededPRNG,
  config: SimulationConfig,
  sendTimeMs: number,
  direction: 'DATA' | 'CONTROL',
  allowCorruption = true
): ChannelOutcome {
  const jitter = direction === 'DATA' ? rng.nextInt(-2, 4) : rng.nextInt(-1, 2);
  const delayMs = Math.max(5, config.propagationDelayMs + jitter);
  const arriveTimeMs = Number((sendTimeMs + delayMs).toFixed(2));

  const lossRate = direction === 'DATA' ? config.packetLossRate : config.ackLossRate;
  if (rng.chance(lossRate)) {
    const dropFraction = 0.42 + rng.next() * 0.25;
    const dropTimeMs = Number((sendTimeMs + delayMs * dropFraction).toFixed(2));
    return { status: 'LOST', arriveTimeMs, dropTimeMs, delayMs };
  }

  if (allowCorruption && rng.chance(config.corruptionRate)) {
    return { status: 'CORRUPTED', arriveTimeMs, dropTimeMs: null, delayMs };
  }

  return { status: 'DELIVERED', arriveTimeMs, dropTimeMs: null, delayMs };
}

export function computeRtoMs(config: SimulationConfig): number {
  return Math.round(config.propagationDelayMs * 2.6 + 25);
}
