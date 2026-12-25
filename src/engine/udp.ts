import { simulateChannelTransmission } from './channel.ts';
import { computeSegmentChecksum, corruptPayloadBytes, formatChecksumHex } from './checksum.ts';
import { EventQueue } from './eventQueue.ts';
import { previewPayload, TraceRecorder } from './helpers.ts';
import { SeededPRNG } from './prng.ts';
import { segmentPayload } from './segmentation.ts';
import type { FlightPacket, PacketHeader, SegmentState, SimulationConfig, SimulationResult } from './types.ts';

interface UdpTask {
  type: 'ARRIVE' | 'DROP';
  segIdx: number;
  flight: FlightPacket;
  receivedBytes: Uint8Array;
}

/**
 * UDP & 16-bit 1's-complement Checksum Module.
 * Connectionless single-pass transmission with no ACKs or retransmissions.
 */
export function simulateUdp(config: SimulationConfig): SimulationResult {
  const rng = new SeededPRNG(config.randomSeed);
  const { originalText, originalBytes, segments } = segmentPayload(config);
  const recorder = new TraceRecorder(config, originalText, originalBytes.length, segments);
  const queue = new EventQueue<UdpTask>();
  const states: SegmentState[] = segments.map(() => 'QUEUED');

  const makeSnapshot = (narration: string) => ({
    segmentStates: states,
    sendBase: 0,
    nextSeqNum: segments.length,
    rcvBase: 0,
    windowSize: segments.length,
    tcpState: null,
    congestionPhase: 'N/A' as const,
    cwndMss: null,
    ssthreshMss: null,
    rwndBytes: null,
    rwndMss: null,
    effectiveWindowMss: null,
    rcvBufferUsedSegments: 0,
    rcvBufferCapacity: config.receiverBufferCapacity,
    activeTimers: [],
    lastByteSent: segments.reduce((acc, s) => acc + s.payloadLength, 0),
    lastByteAcked: 0,
    lastByteRcvd: Array.from(recorder.deliveredPayloads.values()).reduce((a, v) => a + v.bytes.length, 0),
    lastByteRead: Array.from(recorder.deliveredPayloads.values()).reduce((a, v) => a + v.bytes.length, 0),
    narration,
  });

  const pacingMs = Math.max(8, Math.round(config.propagationDelayMs * 0.3));
  let maxTime = 0;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const sendTime = Number((i * pacingMs).toFixed(2));
    const outcome = simulateChannelTransmission(rng, config, sendTime, 'DATA', true);
    const isCorrupted = outcome.status === 'CORRUPTED';
    const receivedBytes = isCorrupted ? corruptPayloadBytes(seg.payloadBytes, rng) : seg.payloadBytes;
    const recomputed = computeSegmentChecksum(seg.srcPort, seg.dstPort, seg.index, receivedBytes);
    const recomputedHex = formatChecksumHex(recomputed);
    const checksumValid = recomputed === seg.checksum;

    const header: PacketHeader = {
      protocol: 'UDP',
      kind: 'DATA',
      srcPort: seg.srcPort,
      dstPort: seg.dstPort,
      socketName: seg.socketName,
      segmentIndex: seg.index,
      seqNum: seg.index,
      ackNum: null,
      flags: 'UDP',
      lengthBytes: seg.udpLength,
      payloadLength: seg.payloadLength,
      checksumSentHex: seg.checksumHex,
      checksumComputedHex: recomputedHex,
      checksumValid,
      rwndBytes: null,
      cwndMss: null,
      ssthreshMss: null,
      payloadPreview: previewPayload(seg.payloadText),
    };

    const flight: FlightPacket = {
      id: recorder.nextFlightId('udp'),
      direction: 'DATA',
      kind: 'DATA',
      label: `DG #${seg.index} (${seg.udpLength}B)`,
      sendTimeMs: sendTime,
      arriveTimeMs: outcome.arriveTimeMs,
      dropTimeMs: outcome.dropTimeMs,
      outcome: outcome.status,
      isRetransmit: false,
      isDuplicate: false,
      isCorrupted,
      header,
    };

    recorder.flights.push(flight);
    recorder.dataTransmissions++;
    states[i] = 'IN_FLIGHT';

    recorder.recordEvent(
      {
        simTimeMs: sendTime,
        eventType: 'SEND',
        flightId: flight.id,
        segmentIndex: seg.index,
        seqNum: seg.index,
        tcpFlags: 'UDP',
        checksumHex: seg.checksumHex,
        checksumValid: true,
        notes: `UDP datagram #${seg.index} sent (${seg.srcPort} -> ${seg.dstPort} ${seg.socketName}), Len=${seg.udpLength}B, Checksum=${seg.checksumHex}. No ACK expected.`,
        header,
      },
      makeSnapshot(`Sent UDP datagram #${seg.index} to ${seg.socketName} (port ${seg.dstPort}). Fire-and-forget: no timer or ACK.`)
    );

    if (outcome.status === 'LOST' && outcome.dropTimeMs !== null) {
      queue.push(outcome.dropTimeMs, { type: 'DROP', segIdx: i, flight, receivedBytes });
      maxTime = Math.max(maxTime, outcome.dropTimeMs);
    } else {
      queue.push(outcome.arriveTimeMs, { type: 'ARRIVE', segIdx: i, flight, receivedBytes });
      maxTime = Math.max(maxTime, outcome.arriveTimeMs);
    }
  }

  while (queue.size > 0 && recorder.canContinue(maxTime)) {
    const item = queue.pop()!;
    const { segIdx, flight, receivedBytes } = item.payload;
    const seg = segments[segIdx];
    const t = item.timeMs;

    if (item.payload.type === 'DROP') {
      recorder.droppedLossCount++;
      states[segIdx] = 'LOST_OR_CORRUPT';
      recorder.recordEvent(
        {
          simTimeMs: t,
          eventType: 'DROP_LOSS',
          flightId: flight.id,
          segmentIndex: segIdx,
          seqNum: segIdx,
          tcpFlags: 'UDP',
          checksumHex: seg.checksumHex,
          checksumValid: true,
          notes: `Datagram #${segIdx} lost in channel. UDP provides no retransmission—datagram is permanently gone.`,
          header: flight.header,
        },
        makeSnapshot(`Datagram #${segIdx} dropped in transit. UDP will NOT retransmit.`)
      );
      continue;
    }

    if (!flight.header.checksumValid) {
      recorder.droppedCorruptCount++;
      states[segIdx] = 'LOST_OR_CORRUPT';
      recorder.recordEvent(
        {
          simTimeMs: t,
          eventType: 'DROP_CORRUPT',
          flightId: flight.id,
          segmentIndex: segIdx,
          seqNum: segIdx,
          tcpFlags: 'UDP',
          checksumHex: `${flight.header.checksumSentHex}≠${flight.header.checksumComputedHex}`,
          checksumValid: false,
          notes: `Checksum MISMATCH on datagram #${segIdx} (sent ${flight.header.checksumSentHex}, computed ${flight.header.checksumComputedHex}). Receiver silently drops datagram.`,
          header: flight.header,
        },
        makeSnapshot(`Checksum mismatch on datagram #${segIdx}! Receiver computed ${flight.header.checksumComputedHex} ≠ ${flight.header.checksumSentHex} and dropped it.`)
      );
    } else {
      recorder.deliveredPayloads.set(segIdx, { bytes: receivedBytes, corrupted: false });
      states[segIdx] = 'DELIVERED';
      recorder.recordEvent(
        {
          simTimeMs: t,
          eventType: 'RECEIVE',
          flightId: flight.id,
          segmentIndex: segIdx,
          seqNum: segIdx,
          tcpFlags: 'UDP',
          checksumHex: seg.checksumHex,
          checksumValid: true,
          notes: `Datagram #${segIdx} passed checksum (${seg.checksumHex}) and delivered to ${seg.socketName} (port ${seg.dstPort}).`,
          header: flight.header,
        },
        makeSnapshot(`Datagram #${segIdx} verified (${seg.checksumHex}) and delivered to ${seg.socketName}.`)
      );
    }
    maxTime = Math.max(maxTime, t);
  }

  recorder.recordEvent(
    {
      simTimeMs: maxTime + 5,
      eventType: 'REASSEMBLE',
      tcpFlags: 'UDP',
      checksumHex: '—',
      checksumValid: recorder.deliveredPayloads.size === segments.length,
      notes: `UDP pass finished: ${recorder.deliveredPayloads.size}/${segments.length} datagrams delivered (${recorder.droppedLossCount} lost, ${recorder.droppedCorruptCount} corrupt drops).`,
    },
    makeSnapshot(`Reassembled ${recorder.deliveredPayloads.size}/${segments.length} datagrams across target sockets.`)
  );

  return recorder.finalize(maxTime + 5);
}
