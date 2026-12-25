import { describe, expect, it } from 'vitest';
import {
  CHANNEL_PRESETS,
  computeChecksum16,
  computeChecksumSteps,
  computeSegmentChecksum,
  corruptPayloadBytes,
  DEFAULT_CONFIG,
  runComparisonBatch,
  runSimulation,
  SeededPRNG,
  segmentPayload,
  validateConfig,
  type ProtocolId,
  type SimulationConfig,
} from '../simulator.ts';

const ALL_PROTOCOLS: ProtocolId[] = [
  'UDP',
  'RDT_1_0',
  'RDT_2_0',
  'RDT_2_1',
  'RDT_2_2',
  'RDT_3_0',
  'GBN',
  'SR',
  'TCP',
];

function makeConfig(overrides: Partial<SimulationConfig>): SimulationConfig {
  return {
    ...DEFAULT_CONFIG,
    messageText: 'Packet 0123456789 Packet ABCDEFGHIJ Packet KLMNOPQRST Packet UVWXYZ0123456789!',
    segmentSizeBytes: 16,
    randomSeed: 42,
    ...overrides,
  };
}

describe('Deterministic PRNG & Checksum', () => {
  it('produces identical sequence for identical seed', () => {
    const a = new SeededPRNG(12345);
    const b = new SeededPRNG(12345);
    for (let i = 0; i < 20; i++) {
      expect(a.next()).toBe(b.next());
    }
  });

  it('computes valid RFC 1071 16-bit 1s-complement checksum and detects corruption', () => {
    const data = new TextEncoder().encode('Hello Checksum Test!');
    const steps = computeChecksumSteps(data);
    expect(steps.valid).toBe(true);
    expect(steps.verificationSumHex).toBe('0xFFFF');
    expect(computeChecksum16(data)).toBe(steps.checksum);

    const original = computeSegmentChecksum(50001, 8080, 0, data);
    const corrupted = corruptPayloadBytes(data, new SeededPRNG(7));
    const recomputed = computeSegmentChecksum(50001, 8080, 0, corrupted);
    expect(recomputed).not.toBe(original);
  });
});

describe('Segmentation, Multiplexing & Demultiplexing', () => {
  it('multiplexes across ports 8080, 9090, 53 and reassembles cleanly', () => {
    const cfg = makeConfig({
      protocol: 'RDT_3_0',
      multiSocketDemo: true,
      packetLossRate: 0,
      corruptionRate: 0,
      ackLossRate: 0,
    });
    const segResult = segmentPayload(cfg);
    const ports = new Set(segResult.segments.map((s) => s.dstPort));
    expect(ports.has(8080)).toBe(true);
    expect(ports.has(9090)).toBe(true);
    expect(ports.has(53)).toBe(true);

    const res = runSimulation(cfg);
    expect(res.metrics.deliveryStatus).toBe('DELIVERED');
    expect(res.metrics.integrityMatch).toBe(true);
    expect(res.reassembledOutput).toBe(res.originalPayloadText);
    expect(res.socketDeliveries.every((s) => s.complete)).toBe(true);
  });
});

describe('Validation (FR-05)', () => {
  it('flags invalid ports, MSS, and fault probabilities', () => {
    const errs = validateConfig(
      makeConfig({ sourcePort: 0, destinationPort: 70000, segmentSizeBytes: 2, packetLossRate: 80 })
    );
    expect(errs.length).toBeGreaterThanOrEqual(4);
  });
});

describe('Determinism across all 9 protocols (NFR-03)', () => {
  for (const protocol of ALL_PROTOCOLS) {
    it(`produces identical results for ${protocol} with same config & seed`, () => {
      const cfg = makeConfig({
        protocol,
        ...CHANNEL_PRESETS.UNRELIABLE.patch,
        segmentSizeBytes: 16,
      });
      const r1 = runSimulation(cfg);
      const r2 = runSimulation(cfg);
      expect(r1.metrics).toEqual(r2.metrics);
      expect(r1.events.length).toBe(r2.events.length);
      expect(r1.events.map((e) => [e.simTimeMs, e.eventType, e.seqNum, e.ackNum])).toEqual(
        r2.events.map((e) => [e.simTimeMs, e.eventType, e.seqNum, e.ackNum])
      );
    });
  }
});

describe('Protocol Behavior Verification', () => {
  it('UDP drops corrupted datagrams with checksum mismatch and never retransmits', () => {
    const res = runSimulation(
      makeConfig({
        protocol: 'UDP',
        packetLossRate: 0,
        corruptionRate: 35,
        ackLossRate: 0,
        randomSeed: 99,
      })
    );
    expect(res.metrics.retransmissionCount).toBe(0);
    expect(res.metrics.droppedCorruptCount).toBeGreaterThan(0);
    expect(res.events.some((e) => e.eventType === 'DROP_CORRUPT')).toBe(true);
  });

  it('RDT 2.0 flags the fatal flaw when ACK/NAK feedback is corrupted', () => {
    const res = runSimulation(
      makeConfig({
        protocol: 'RDT_2_0',
        packetLossRate: 0,
        ackLossRate: 0,
        corruptionRate: 35,
        randomSeed: 12,
      })
    );
    expect(res.metrics.flawDetected).toBe(true);
    expect(res.metrics.flawNote).toMatch(/RDT 2\.0 FLAW/i);
  });

  it('RDT 2.1 and RDT 2.2 deliver 100% cleanly under corruption without loss', () => {
    for (const protocol of ['RDT_2_1', 'RDT_2_2'] as ProtocolId[]) {
      const res = runSimulation(
        makeConfig({
          protocol,
          packetLossRate: 0,
          ackLossRate: 0,
          corruptionRate: 25,
          randomSeed: 42,
        })
      );
      expect(res.metrics.deliveryStatus).toBe('DELIVERED');
      expect(res.metrics.integrityMatch).toBe(true);
      if (protocol === 'RDT_2_2') {
        expect(res.events.some((e) => e.eventType === 'NAK_SEND')).toBe(false);
      }
    }
  });

  it('RDT 3.0 achieves complete delivery under Scenario 2 (unreliable channel)', () => {
    const res = runSimulation(
      makeConfig({
        protocol: 'RDT_3_0',
        ...CHANNEL_PRESETS.UNRELIABLE.patch,
        segmentSizeBytes: 24,
      })
    );
    expect(res.metrics.deliveryStatus).toBe('DELIVERED');
    expect(res.metrics.integrityMatch).toBe(true);
    expect(res.metrics.retransmissionCount).toBeGreaterThan(0);
    expect(res.metrics.timeoutCount).toBeGreaterThan(0);
  });

  it('GBN and SR deliver 100% under unreliable channel; SR buffers OOO packets', () => {
    const base = makeConfig({
      ...CHANNEL_PRESETS.UNRELIABLE.patch,
      payloadMode: 'FILE',
      fileSizeBytes: 320,
      segmentSizeBytes: 24,
      windowSize: 4,
      randomSeed: 42,
    });
    const gbn = runSimulation({ ...base, protocol: 'GBN' });
    const sr = runSimulation({ ...base, protocol: 'SR' });
    expect(gbn.metrics.deliveryStatus).toBe('DELIVERED');
    expect(sr.metrics.deliveryStatus).toBe('DELIVERED');
    expect(sr.metrics.retransmissionCount).toBeLessThanOrEqual(gbn.metrics.retransmissionCount);
  });

  it('TCP executes 3-way handshake, congestion control, flow control, and teardown', () => {
    const normal = runSimulation(
      makeConfig({
        protocol: 'TCP',
        ...CHANNEL_PRESETS.NORMAL.patch,
        payloadMode: 'FILE',
        fileSizeBytes: 512,
        segmentSizeBytes: 32,
      })
    );
    expect(normal.metrics.deliveryStatus).toBe('DELIVERED');
    expect(normal.events.some((e) => e.tcpFlags === 'SYN')).toBe(true);
    expect(normal.events.some((e) => e.tcpFlags === 'SYN-ACK')).toBe(true);
    expect(normal.events.some((e) => e.tcpFlags === 'FIN-ACK')).toBe(true);
    expect(normal.cwndSeries.length).toBeGreaterThan(2);

    const maxCwnd = Math.max(...normal.cwndSeries.map((p) => p.cwndMss));
    expect(maxCwnd).toBeGreaterThan(1);

    const constrained = runSimulation(
      makeConfig({
        protocol: 'TCP',
        ...CHANNEL_PRESETS.CONSTRAINED.patch,
      })
    );
    expect(constrained.metrics.deliveryStatus).toBe('DELIVERED');
    expect(constrained.cwndSeries.some((p) => p.rwndMss <= 2)).toBe(true);
  });

  it('runs comparison batch for RDT 3.0, GBN, SR, TCP', () => {
    const batch = runComparisonBatch(makeConfig({ ...CHANNEL_PRESETS.NORMAL.patch }));
    expect(batch.map((b) => b.config.protocol)).toEqual(['RDT_3_0', 'GBN', 'SR', 'TCP']);
    expect(batch.every((b) => b.metrics.deliveryStatus === 'DELIVERED')).toBe(true);
  });
});
