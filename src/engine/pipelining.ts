import { computeRtoMs, simulateChannelTransmission } from './channel.ts';
import { computeSegmentChecksum, corruptPayloadBytes, formatChecksumHex } from './checksum.ts';
import { EventQueue } from './eventQueue.ts';
import { previewPayload, TraceRecorder } from './helpers.ts';
import { SeededPRNG } from './prng.ts';
import { segmentPayload } from './segmentation.ts';
import type { ActiveTimer, FlightPacket, PacketHeader, SegmentState, SimulationConfig, SimulationResult } from './types.ts';

type PipeEvent =
  | { type: 'DATA_DROP'; seq: number; flight: FlightPacket }
  | { type: 'DATA_ARRIVE'; seq: number; flight: FlightPacket; receivedBytes: Uint8Array }
  | { type: 'ACK_DROP'; ackNum: number; flight: FlightPacket }
  | { type: 'ACK_ARRIVE'; ackNum: number; flight: FlightPacket }
  | { type: 'GBN_TIMEOUT'; timerId: number; baseAtStart: number }
  | { type: 'SR_TIMEOUT'; seq: number; timerVersion: number };

/**
 * Pipelined Sliding Window Protocols: Go-Back-N (GBN) and Selective Repeat (SR).
 */
export function simulatePipelining(config: SimulationConfig): SimulationResult {
  const rng = new SeededPRNG(config.randomSeed);
  const { originalText, originalBytes, segments } = segmentPayload(config);
  const recorder = new TraceRecorder(config, originalText, originalBytes.length, segments);
  const isSR = config.protocol === 'SR';
  const N = Math.max(1, Math.min(config.windowSize, segments.length || 1));
  const rtoMs = computeRtoMs(config);
  const pacingMs = 4;

  const states: SegmentState[] = segments.map(() => 'QUEUED');
  const queue = new EventQueue<PipeEvent>();

  let base = 0;
  let nextSeqNum = 0;
  let rcvBase = 0;
  const srAcked = new Set<number>();
  const srReceiverBuffer = new Map<number, Uint8Array>();

  // Timers
  let gbnTimerId = 0;
  let gbnTimerActive = false;
  let gbnTimerStart = 0;
  let gbnTimerExpire = 0;
  const srTimerVersions = new Map<number, number>();
  const srTimerMeta = new Map<number, { startedAtMs: number; expiresAtMs: number }>();

  let lastTimeMs = 0;

  const getActiveTimers = (): ActiveTimer[] => {
    if (!isSR) {
      if (!gbnTimerActive) return [];
      return [
        {
          id: `gbn-${gbnTimerId}`,
          label: `base #${base}`,
          segmentIndex: base,
          startedAtMs: gbnTimerStart,
          expiresAtMs: gbnTimerExpire,
        },
      ];
    }
    const list: ActiveTimer[] = [];
    for (const [seq, meta] of srTimerMeta.entries()) {
      list.push({
        id: `sr-${seq}`,
        label: `pkt #${seq}`,
        segmentIndex: seq,
        startedAtMs: meta.startedAtMs,
        expiresAtMs: meta.expiresAtMs,
      });
    }
    return list.sort((a, b) => a.expiresAtMs - b.expiresAtMs);
  };

  const makeSnapshot = (narration: string) => ({
    segmentStates: states,
    sendBase: base,
    nextSeqNum,
    rcvBase,
    windowSize: N,
    tcpState: null,
    congestionPhase: 'N/A' as const,
    cwndMss: null,
    ssthreshMss: null,
    rwndBytes: null,
    rwndMss: null,
    effectiveWindowMss: null,
    rcvBufferUsedSegments: isSR ? srReceiverBuffer.size : 0,
    rcvBufferCapacity: config.receiverBufferCapacity,
    activeTimers: getActiveTimers(),
    lastByteSent: segments.slice(0, nextSeqNum).reduce((a, s) => a + s.payloadLength, 0),
    lastByteAcked: segments.slice(0, base).reduce((a, s) => a + s.payloadLength, 0),
    lastByteRcvd: Array.from(recorder.deliveredPayloads.values()).reduce((a, v) => a + v.bytes.length, 0),
    lastByteRead: Array.from(recorder.deliveredPayloads.values()).reduce((a, v) => a + v.bytes.length, 0),
    narration,
  });

  const startGbnTimer = (now: number) => {
    gbnTimerId++;
    gbnTimerActive = true;
    gbnTimerStart = now;
    gbnTimerExpire = Number((now + rtoMs).toFixed(2));
    queue.push(gbnTimerExpire, { type: 'GBN_TIMEOUT', timerId: gbnTimerId, baseAtStart: base });
  };

  const stopGbnTimer = () => {
    gbnTimerId++;
    gbnTimerActive = false;
  };

  const startSrTimer = (seq: number, now: number) => {
    const version = (srTimerVersions.get(seq) ?? 0) + 1;
    srTimerVersions.set(seq, version);
    const expiresAtMs = Number((now + rtoMs).toFixed(2));
    srTimerMeta.set(seq, { startedAtMs: now, expiresAtMs });
    queue.push(expiresAtMs, { type: 'SR_TIMEOUT', seq, timerVersion: version });
  };

  const stopSrTimer = (seq: number) => {
    srTimerVersions.set(seq, (srTimerVersions.get(seq) ?? 0) + 1);
    srTimerMeta.delete(seq);
  };

  const sendSegment = (seq: number, sendTime: number, isRetransmit: boolean) => {
    const seg = segments[seq];
    const outcome = simulateChannelTransmission(rng, config, sendTime, 'DATA', true);
    const isCorrupt = outcome.status === 'CORRUPTED';
    const receivedBytes = isCorrupt ? corruptPayloadBytes(seg.payloadBytes, rng) : seg.payloadBytes;
    const recomputed = computeSegmentChecksum(seg.srcPort, seg.dstPort, seq, receivedBytes);
    const recomputedHex = formatChecksumHex(recomputed);
    const checksumValid = recomputed === seg.checksum;

    const header: PacketHeader = {
      protocol: config.protocol,
      kind: 'DATA',
      srcPort: seg.srcPort,
      dstPort: seg.dstPort,
      socketName: seg.socketName,
      segmentIndex: seq,
      seqNum: seq,
      ackNum: null,
      flags: isRetransmit ? 'DATA (RTX)' : 'DATA',
      lengthBytes: seg.payloadLength,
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
      id: recorder.nextFlightId(isSR ? 'sr' : 'gbn'),
      direction: 'DATA',
      kind: 'DATA',
      label: `PKT #${seq}${isRetransmit ? ' (RTX)' : ''}`,
      sendTimeMs: sendTime,
      arriveTimeMs: outcome.arriveTimeMs,
      dropTimeMs: outcome.dropTimeMs,
      outcome: outcome.status,
      isRetransmit,
      isDuplicate: false,
      isCorrupted: isCorrupt,
      header,
    };

    recorder.flights.push(flight);
    recorder.dataTransmissions++;
    if (isRetransmit) recorder.retransmissionCount++;
    states[seq] = 'IN_FLIGHT';

    if (isSR) {
      startSrTimer(seq, sendTime);
    } else if (base === seq || !gbnTimerActive) {
      startGbnTimer(sendTime);
    }

    recorder.recordEvent(
      {
        simTimeMs: sendTime,
        eventType: isRetransmit ? 'RETRANSMIT' : 'SEND',
        flightId: flight.id,
        segmentIndex: seq,
        seqNum: seq,
        tcpFlags: header.flags,
        checksumHex: seg.checksumHex,
        checksumValid: true,
        notes: `${config.protocol} ${isRetransmit ? 'retransmitted' : 'sent'} pkt #${seq} (window [${base}..${Math.min(segments.length - 1, base + N - 1)}]).`,
        header,
      },
      makeSnapshot(`${config.protocol} ${isRetransmit ? 'retransmitted' : 'sent'} pkt #${seq}. Window=[${base}..${base + N - 1}].`)
    );

    if (outcome.status === 'LOST' && outcome.dropTimeMs !== null) {
      queue.push(outcome.dropTimeMs, { type: 'DATA_DROP', seq, flight });
    } else {
      queue.push(outcome.arriveTimeMs, { type: 'DATA_ARRIVE', seq, flight, receivedBytes });
    }
  };

  const sendAck = (ackNum: number, sendTime: number, segRef: number, labelNote: string) => {
    const seg = segments[Math.max(0, Math.min(segments.length - 1, segRef))];
    const outcome = simulateChannelTransmission(rng, config, sendTime, 'CONTROL', true);
    const isCorrupt = outcome.status === 'CORRUPTED';
    const checksum = computeSegmentChecksum(seg.dstPort, seg.srcPort, ackNum, new Uint8Array([1]));
    const sentHex = formatChecksumHex(checksum);
    const compHex = formatChecksumHex(isCorrupt ? (checksum ^ 0x00ff) & 0xffff : checksum);

    const header: PacketHeader = {
      protocol: config.protocol,
      kind: 'ACK',
      srcPort: seg.dstPort,
      dstPort: seg.srcPort,
      socketName: seg.socketName,
      segmentIndex: ackNum >= 0 ? ackNum : null,
      seqNum: null,
      ackNum,
      flags: isSR ? `ACK ${ackNum}` : `CUM-ACK ${ackNum}`,
      lengthBytes: 8,
      payloadLength: 0,
      checksumSentHex: sentHex,
      checksumComputedHex: compHex,
      checksumValid: !isCorrupt,
      rwndBytes: null,
      cwndMss: null,
      ssthreshMss: null,
      payloadPreview: labelNote,
    };

    const flight: FlightPacket = {
      id: recorder.nextFlightId('ack'),
      direction: 'CONTROL',
      kind: 'ACK',
      label: isSR ? `ACK #${ackNum}` : `C-ACK #${ackNum}`,
      sendTimeMs: sendTime,
      arriveTimeMs: outcome.arriveTimeMs,
      dropTimeMs: outcome.dropTimeMs,
      outcome: outcome.status,
      isRetransmit: false,
      isDuplicate: labelNote.includes('dup'),
      isCorrupted: isCorrupt,
      header,
    };

    recorder.flights.push(flight);
    recorder.controlTransmissions++;

    recorder.recordEvent(
      {
        simTimeMs: sendTime,
        eventType: 'ACK_SEND',
        flightId: flight.id,
        segmentIndex: ackNum >= 0 ? ackNum : null,
        ackNum,
        tcpFlags: header.flags,
        checksumHex: sentHex,
        checksumValid: true,
        notes: labelNote,
        header,
      },
      makeSnapshot(labelNote)
    );

    if (outcome.status === 'LOST' && outcome.dropTimeMs !== null) {
      queue.push(outcome.dropTimeMs, { type: 'ACK_DROP', ackNum, flight });
    } else {
      queue.push(outcome.arriveTimeMs, { type: 'ACK_ARRIVE', ackNum, flight });
    }
  };

  const fillWindow = (now: number) => {
    let offset = 0;
    while (nextSeqNum < base + N && nextSeqNum < segments.length && recorder.canContinue(now + offset)) {
      sendSegment(nextSeqNum, Number((now + offset).toFixed(2)), false);
      nextSeqNum++;
      offset += pacingMs;
    }
  };

  fillWindow(0);

  while (queue.size > 0 && base < segments.length && recorder.canContinue(lastTimeMs)) {
    const item = queue.pop()!;
    const t = item.timeMs;
    lastTimeMs = Math.max(lastTimeMs, t);
    const ev = item.payload;

    if (ev.type === 'DATA_DROP') {
      recorder.droppedLossCount++;
      if (states[ev.seq] !== 'ACKED' && states[ev.seq] !== 'DELIVERED') {
        states[ev.seq] = 'LOST_OR_CORRUPT';
      }
      recorder.recordEvent(
        {
          simTimeMs: t,
          eventType: 'DROP_LOSS',
          flightId: ev.flight.id,
          segmentIndex: ev.seq,
          seqNum: ev.seq,
          tcpFlags: 'DATA',
          checksumHex: ev.flight.header.checksumSentHex,
          checksumValid: true,
          notes: `Packet #${ev.seq} lost in transit.`,
          header: ev.flight.header,
        },
        makeSnapshot(`Packet #${ev.seq} lost in transit.`)
      );
      continue;
    }

    if (ev.type === 'DATA_ARRIVE') {
      if (!ev.flight.header.checksumValid) {
        recorder.droppedCorruptCount++;
        if (states[ev.seq] !== 'ACKED' && states[ev.seq] !== 'DELIVERED') {
          states[ev.seq] = 'LOST_OR_CORRUPT';
        }
        recorder.recordEvent(
          {
            simTimeMs: t,
            eventType: 'DROP_CORRUPT',
            flightId: ev.flight.id,
            segmentIndex: ev.seq,
            seqNum: ev.seq,
            tcpFlags: 'DATA',
            checksumHex: `${ev.flight.header.checksumSentHex}≠${ev.flight.header.checksumComputedHex}`,
            checksumValid: false,
            notes: `Corrupted packet #${ev.seq} dropped (${ev.flight.header.checksumSentHex}≠${ev.flight.header.checksumComputedHex}).`,
            header: ev.flight.header,
          },
          makeSnapshot(`Checksum mismatch on pkt #${ev.seq}; dropped by receiver.`)
        );
        if (!isSR && rcvBase > 0) {
          sendAck(rcvBase - 1, Number((t + 2).toFixed(2)), rcvBase - 1, `GBN duplicate cumulative ACK #${rcvBase - 1} after corrupt pkt #${ev.seq}.`);
        }
        continue;
      }

      if (!isSR) {
        // GBN receiver: only accepts expected in-order seq == rcvBase
        if (ev.seq === rcvBase) {
          recorder.deliveredPayloads.set(ev.seq, { bytes: ev.receivedBytes, corrupted: false });
          rcvBase++;
          recorder.recordEvent(
            {
              simTimeMs: t,
              eventType: 'RECEIVE',
              flightId: ev.flight.id,
              segmentIndex: ev.seq,
              seqNum: ev.seq,
              tcpFlags: 'DATA',
              checksumHex: ev.flight.header.checksumSentHex,
              checksumValid: true,
              notes: `GBN receiver accepted in-order pkt #${ev.seq}. Expected next: #${rcvBase}.`,
              header: ev.flight.header,
            },
            makeSnapshot(`GBN receiver accepted in-order pkt #${ev.seq}.`)
          );
          sendAck(ev.seq, Number((t + 2).toFixed(2)), ev.seq, `GBN cumulative ACK #${ev.seq} (all pkts ≤ ${ev.seq} received).`);
        } else {
          ev.flight.isDuplicate = true;
          recorder.recordEvent(
            {
              simTimeMs: t,
              eventType: 'RECEIVE',
              flightId: ev.flight.id,
              segmentIndex: ev.seq,
              seqNum: ev.seq,
              tcpFlags: 'OUT-OF-ORDER',
              checksumHex: ev.flight.header.checksumSentHex,
              checksumValid: true,
              notes: `GBN discards out-of-order pkt #${ev.seq} (expected #${rcvBase}).`,
              header: ev.flight.header,
            },
            makeSnapshot(`GBN discarded out-of-order pkt #${ev.seq} (waiting for #${rcvBase}).`)
          );
          if (rcvBase > 0) {
            sendAck(rcvBase - 1, Number((t + 2).toFixed(2)), rcvBase - 1, `GBN dup cumulative ACK #${rcvBase - 1} (still waiting for #${rcvBase}).`);
          }
        }
      } else {
        // Selective Repeat receiver: buffers OOO in [rcvBase, rcvBase + N - 1]
        if (ev.seq >= rcvBase && ev.seq < rcvBase + N) {
          if (ev.seq === rcvBase) {
            srReceiverBuffer.set(ev.seq, ev.receivedBytes);
            let deliveredList: number[] = [];
            while (srReceiverBuffer.has(rcvBase)) {
              const bytes = srReceiverBuffer.get(rcvBase)!;
              srReceiverBuffer.delete(rcvBase);
              recorder.deliveredPayloads.set(rcvBase, { bytes, corrupted: false });
              deliveredList.push(rcvBase);
              rcvBase++;
            }
            recorder.recordEvent(
              {
                simTimeMs: t,
                eventType: 'RECEIVE',
                flightId: ev.flight.id,
                segmentIndex: ev.seq,
                seqNum: ev.seq,
                tcpFlags: 'DATA',
                checksumHex: ev.flight.header.checksumSentHex,
                checksumValid: true,
                notes: `SR received #${ev.seq}; delivered contiguous chunk [${deliveredList.join(', ')}]. rcv_base -> ${rcvBase}.`,
                header: ev.flight.header,
              },
              makeSnapshot(`SR delivered contiguous chunk [${deliveredList.join(', ')}]. rcv_base slid to ${rcvBase}.`)
            );
          } else {
            srReceiverBuffer.set(ev.seq, ev.receivedBytes);
            if (states[ev.seq] !== 'ACKED') states[ev.seq] = 'BUFFERED_OOO';
            recorder.recordEvent(
              {
                simTimeMs: t,
                eventType: 'RECEIVE',
                flightId: ev.flight.id,
                segmentIndex: ev.seq,
                seqNum: ev.seq,
                tcpFlags: 'BUFFERED-OOO',
                checksumHex: ev.flight.header.checksumSentHex,
                checksumValid: true,
                notes: `SR buffered out-of-order pkt #${ev.seq} inside receiver window [${rcvBase}..${rcvBase + N - 1}].`,
                header: ev.flight.header,
              },
              makeSnapshot(`SR buffered OOO pkt #${ev.seq} waiting for gap #${rcvBase}.`)
            );
          }
          sendAck(ev.seq, Number((t + 2).toFixed(2)), ev.seq, `SR individual ACK #${ev.seq}.`);
        } else if (ev.seq < rcvBase) {
          ev.flight.isDuplicate = true;
          recorder.recordEvent(
            {
              simTimeMs: t,
              eventType: 'RECEIVE',
              flightId: ev.flight.id,
              segmentIndex: ev.seq,
              seqNum: ev.seq,
              tcpFlags: 'DUP',
              checksumHex: ev.flight.header.checksumSentHex,
              checksumValid: true,
              notes: `SR received already-delivered duplicate pkt #${ev.seq}. Re-sending ACK #${ev.seq}.`,
              header: ev.flight.header,
            },
            makeSnapshot(`SR re-ACKed duplicate pkt #${ev.seq}.`)
          );
          sendAck(ev.seq, Number((t + 2).toFixed(2)), ev.seq, `SR dup ACK #${ev.seq}.`);
        }
      }
      continue;
    }

    if (ev.type === 'ACK_DROP') {
      recorder.droppedLossCount++;
      recorder.recordEvent(
        {
          simTimeMs: t,
          eventType: 'DROP_LOSS',
          flightId: ev.flight.id,
          segmentIndex: ev.ackNum,
          ackNum: ev.ackNum,
          tcpFlags: ev.flight.header.flags,
          checksumHex: ev.flight.header.checksumSentHex,
          checksumValid: true,
          notes: `${ev.flight.header.flags} lost in return channel.`,
          header: ev.flight.header,
        },
        makeSnapshot(`${ev.flight.header.flags} lost in return channel.`)
      );
      continue;
    }

    if (ev.type === 'ACK_ARRIVE') {
      if (!ev.flight.header.checksumValid) {
        recorder.droppedCorruptCount++;
        recorder.recordEvent(
          {
            simTimeMs: t,
            eventType: 'DROP_CORRUPT',
            flightId: ev.flight.id,
            segmentIndex: ev.ackNum,
            ackNum: ev.ackNum,
            tcpFlags: ev.flight.header.flags,
            checksumHex: `${ev.flight.header.checksumSentHex}≠${ev.flight.header.checksumComputedHex}`,
            checksumValid: false,
            notes: `Corrupted ${ev.flight.header.flags} ignored by sender.`,
            header: ev.flight.header,
          },
          makeSnapshot(`Corrupted ${ev.flight.header.flags} ignored.`)
        );
        continue;
      }

      if (!isSR) {
        if (ev.ackNum >= base) {
          const oldBase = base;
          for (let k = base; k <= ev.ackNum; k++) states[k] = 'ACKED';
          base = ev.ackNum + 1;
          if (base === nextSeqNum) {
            stopGbnTimer();
          } else {
            startGbnTimer(t);
          }
          recorder.recordEvent(
            {
              simTimeMs: t,
              eventType: 'ACK_RECEIVE',
              flightId: ev.flight.id,
              segmentIndex: ev.ackNum,
              ackNum: ev.ackNum,
              tcpFlags: `CUM-ACK ${ev.ackNum}`,
              checksumHex: ev.flight.header.checksumSentHex,
              checksumValid: true,
              notes: `GBN cumulative ACK #${ev.ackNum} slid base from ${oldBase} -> ${base}.`,
              header: ev.flight.header,
            },
            makeSnapshot(`Cumulative ACK #${ev.ackNum} slid sender window [${oldBase} -> ${base}].`)
          );
          fillWindow(Number((t + 2).toFixed(2)));
        } else {
          recorder.recordEvent(
            {
              simTimeMs: t,
              eventType: 'ACK_RECEIVE',
              flightId: ev.flight.id,
              segmentIndex: ev.ackNum,
              ackNum: ev.ackNum,
              tcpFlags: `DUP-ACK ${ev.ackNum}`,
              checksumHex: ev.flight.header.checksumSentHex,
              checksumValid: true,
              notes: `GBN ignored stale/duplicate cumulative ACK #${ev.ackNum} (base=${base}).`,
              header: ev.flight.header,
            },
            makeSnapshot(`GBN ignored duplicate ACK #${ev.ackNum}.`)
          );
        }
      } else {
        if (ev.ackNum >= base && !srAcked.has(ev.ackNum)) {
          srAcked.add(ev.ackNum);
          states[ev.ackNum] = 'ACKED';
          stopSrTimer(ev.ackNum);
          const oldBase = base;
          while (srAcked.has(base) && base < segments.length) {
            base++;
          }
          recorder.recordEvent(
            {
              simTimeMs: t,
              eventType: 'ACK_RECEIVE',
              flightId: ev.flight.id,
              segmentIndex: ev.ackNum,
              ackNum: ev.ackNum,
              tcpFlags: `ACK ${ev.ackNum}`,
              checksumHex: ev.flight.header.checksumSentHex,
              checksumValid: true,
              notes:
                base > oldBase
                  ? `SR ACK #${ev.ackNum} received. Sender base slid ${oldBase} -> ${base}.`
                  : `SR individual ACK #${ev.ackNum} marked (waiting on base #${base}).`,
              header: ev.flight.header,
            },
            makeSnapshot(
              base > oldBase
                ? `SR ACK #${ev.ackNum} slid window [${oldBase} -> ${base}].`
                : `SR marked pkt #${ev.ackNum} ACKed (base still #${base}).`
            )
          );
          fillWindow(Number((t + 2).toFixed(2)));
        }
      }
      continue;
    }

    if (ev.type === 'GBN_TIMEOUT') {
      if (ev.timerId !== gbnTimerId || base >= segments.length) continue;
      recorder.timeoutCount++;
      const end = Math.min(nextSeqNum - 1, base + N - 1);
      recorder.recordEvent(
        {
          simTimeMs: t,
          eventType: 'TIMEOUT',
          segmentIndex: base,
          seqNum: base,
          tcpFlags: 'TIMER',
          checksumHex: '—',
          checksumValid: true,
          notes: `GBN TIMEOUT for base #${base}! Retransmitting entire in-flight window [${base}..${end}].`,
        },
        makeSnapshot(`GBN TIMEOUT on base #${base}! Go-Back-N retransmits ALL [${base}..${end}].`)
      );
      startGbnTimer(t);
      let offset = 2;
      for (let k = base; k < nextSeqNum && recorder.canContinue(t + offset); k++) {
        sendSegment(k, Number((t + offset).toFixed(2)), true);
        offset += pacingMs;
      }
      continue;
    }

    if (ev.type === 'SR_TIMEOUT') {
      if (ev.timerVersion !== srTimerVersions.get(ev.seq)) continue;
      if (srAcked.has(ev.seq) || ev.seq < base || ev.seq >= segments.length) continue;
      recorder.timeoutCount++;
      recorder.recordEvent(
        {
          simTimeMs: t,
          eventType: 'TIMEOUT',
          segmentIndex: ev.seq,
          seqNum: ev.seq,
          tcpFlags: 'TIMER',
          checksumHex: '—',
          checksumValid: true,
          notes: `SR TIMEOUT for packet #${ev.seq}. Retransmitting ONLY packet #${ev.seq}.`,
        },
        makeSnapshot(`SR TIMEOUT on pkt #${ev.seq}. Retransmitting ONLY #${ev.seq}!`)
      );
      sendSegment(ev.seq, Number((t + 2).toFixed(2)), true);
      continue;
    }
  }

  recorder.recordEvent(
    {
      simTimeMs: lastTimeMs + 4,
      eventType: 'REASSEMBLE',
      tcpFlags: config.protocol,
      notes: `${config.protocol} complete: ${recorder.deliveredPayloads.size}/${segments.length} delivered, ${recorder.retransmissionCount} retransmissions.`,
    },
    makeSnapshot(`${config.protocol} complete: ${recorder.deliveredPayloads.size}/${segments.length} delivered (${recorder.retransmissionCount} RTX).`)
  );

  return recorder.finalize(lastTimeMs + 4);
}
