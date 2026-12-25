import { computeRtoMs, simulateChannelTransmission } from './channel.ts';
import { computeSegmentChecksum, corruptPayloadBytes, formatChecksumHex } from './checksum.ts';
import { previewPayload, TraceRecorder } from './helpers.ts';
import { SeededPRNG } from './prng.ts';
import { segmentPayload } from './segmentation.ts';
import type { ActiveTimer, FlightPacket, PacketHeader, SegmentState, SimulationConfig, SimulationResult } from './types.ts';

/**
 * Reliable Data Transfer Progression (RDT 1.0 -> 2.0 -> 2.1 -> 2.2 -> 3.0).
 * Demonstrates why each mechanism (checksum, ACK/NAK, 1-bit seq#, duplicate ACK, timer) was introduced.
 */
export function simulateRdt(config: SimulationConfig): SimulationResult {
  const rng = new SeededPRNG(config.randomSeed);
  const { originalText, originalBytes, segments } = segmentPayload(config);
  const recorder = new TraceRecorder(config, originalText, originalBytes.length, segments);
  const states: SegmentState[] = segments.map(() => 'QUEUED');
  const proto = config.protocol;
  const rtoMs = computeRtoMs(config);

  let currentTimeMs = 0;
  let senderBase = 0;
  let receiverExpected = 0;
  let activeTimers: ActiveTimer[] = [];

  const makeSnapshot = (narration: string) => ({
    segmentStates: states,
    sendBase: senderBase,
    nextSeqNum: Math.min(segments.length, senderBase + 1),
    rcvBase: receiverExpected,
    windowSize: 1,
    tcpState: null,
    congestionPhase: 'N/A' as const,
    cwndMss: null,
    ssthreshMss: null,
    rwndBytes: null,
    rwndMss: null,
    effectiveWindowMss: null,
    rcvBufferUsedSegments: 0,
    rcvBufferCapacity: config.receiverBufferCapacity,
    activeTimers,
    lastByteSent: segments.slice(0, Math.min(segments.length, senderBase + 1)).reduce((a, s) => a + s.payloadLength, 0),
    lastByteAcked: segments.slice(0, senderBase).reduce((a, s) => a + s.payloadLength, 0),
    lastByteRcvd: Array.from(recorder.deliveredPayloads.values()).reduce((a, v) => a + v.bytes.length, 0),
    lastByteRead: Array.from(recorder.deliveredPayloads.values()).reduce((a, v) => a + v.bytes.length, 0),
    narration,
  });

  // RDT 1.0: Ideal channel assumption (no checksums, no feedback)
  if (proto === 'RDT_1_0') {
    const pacing = Math.max(12, Math.round(config.propagationDelayMs * 0.5));
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const sendTime = Number((i * pacing).toFixed(2));
      const outcome = simulateChannelTransmission(rng, config, sendTime, 'DATA', true);
      const isCorrupt = outcome.status === 'CORRUPTED';
      const receivedBytes = isCorrupt ? corruptPayloadBytes(seg.payloadBytes, rng) : seg.payloadBytes;

      const header: PacketHeader = {
        protocol: proto,
        kind: 'DATA',
        srcPort: seg.srcPort,
        dstPort: seg.dstPort,
        socketName: seg.socketName,
        segmentIndex: i,
        seqNum: i,
        ackNum: null,
        flags: 'DATA',
        lengthBytes: seg.payloadLength,
        payloadLength: seg.payloadLength,
        checksumSentHex: 'NONE',
        checksumComputedHex: 'NONE',
        checksumValid: !isCorrupt,
        rwndBytes: null,
        cwndMss: null,
        ssthreshMss: null,
        payloadPreview: previewPayload(seg.payloadText),
      };

      const flight: FlightPacket = {
        id: recorder.nextFlightId('rdt1'),
        direction: 'DATA',
        kind: 'DATA',
        label: `PKT #${i}`,
        sendTimeMs: sendTime,
        arriveTimeMs: outcome.arriveTimeMs,
        dropTimeMs: outcome.dropTimeMs,
        outcome: outcome.status,
        isRetransmit: false,
        isDuplicate: false,
        isCorrupted: isCorrupt,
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
          segmentIndex: i,
          seqNum: i,
          tcpFlags: 'DATA',
          checksumHex: 'NONE',
          checksumValid: true,
          notes: `RDT 1.0 sends packet #${i} assuming a completely reliable channel (no checksum, no ACK).`,
          header,
        },
        makeSnapshot(`RDT 1.0 sent packet #${i} without checksum or feedback.`)
      );

      if (outcome.status === 'LOST' && outcome.dropTimeMs !== null) {
        recorder.droppedLossCount++;
        states[i] = 'LOST_OR_CORRUPT';
        recorder.flawDetected = true;
        recorder.flawNote = 'RDT 1.0 assumes an ideal channel; lost packets are never detected or recovered.';
        recorder.recordEvent(
          {
            simTimeMs: outcome.dropTimeMs,
            eventType: 'DROP_LOSS',
            flightId: flight.id,
            segmentIndex: i,
            seqNum: i,
            tcpFlags: 'DATA',
            checksumHex: 'NONE',
            checksumValid: true,
            notes: `Packet #${i} lost! RDT 1.0 has no timer or feedback, so the loss goes unnoticed.`,
            header,
          },
          makeSnapshot(`Packet #${i} was lost—RDT 1.0 cannot detect loss.`)
        );
        currentTimeMs = Math.max(currentTimeMs, outcome.dropTimeMs);
      } else {
        recorder.deliveredPayloads.set(i, { bytes: receivedBytes, corrupted: isCorrupt });
        states[i] = isCorrupt ? 'LOST_OR_CORRUPT' : 'DELIVERED';
        if (isCorrupt) {
          recorder.flawDetected = true;
          recorder.flawNote = 'RDT 1.0 lacks checksums; corrupted bytes were delivered directly to the application!';
          recorder.droppedCorruptCount++;
        }
        recorder.recordEvent(
          {
            simTimeMs: outcome.arriveTimeMs,
            eventType: 'RECEIVE',
            flightId: flight.id,
            segmentIndex: i,
            seqNum: i,
            tcpFlags: 'DATA',
            checksumHex: 'NONE',
            checksumValid: !isCorrupt,
            notes: isCorrupt
              ? `WARNING: Corrupted packet #${i} accepted unchecked because RDT 1.0 has no checksum!`
              : `Packet #${i} received and delivered directly to ${seg.socketName}.`,
            header,
          },
          makeSnapshot(
            isCorrupt
              ? `Corrupted packet #${i} accepted silently (RDT 1.0 flaw: no checksum).`
              : `Packet #${i} delivered to ${seg.socketName}.`
          )
        );
        currentTimeMs = Math.max(currentTimeMs, outcome.arriveTimeMs);
      }
      senderBase = i + 1;
      receiverExpected = i + 1;
    }

    recorder.recordEvent(
      {
        simTimeMs: currentTimeMs + 5,
        eventType: 'REASSEMBLE',
        tcpFlags: 'DATA',
        notes: `RDT 1.0 transfer ended: ${recorder.deliveredPayloads.size}/${segments.length} received.`,
      },
      makeSnapshot(`RDT 1.0 completed (${recorder.deliveredPayloads.size}/${segments.length} packets).`)
    );

    return recorder.finalize(currentTimeMs + 5);
  }

  // RDT 2.0, 2.1, 2.2, 3.0 Stop-and-Wait loop
  const useSeqBit = proto === 'RDT_2_1' || proto === 'RDT_2_2' || proto === 'RDT_3_0';
  const useNak = proto === 'RDT_2_0' || proto === 'RDT_2_1';
  const useProtectedAck = proto === 'RDT_2_1' || proto === 'RDT_2_2' || proto === 'RDT_3_0';
  const useTimer = proto === 'RDT_3_0';

  let expectedSeqBit = 0; // receiver's expected alternating bit
  let lastGoodAckBit = 1; // RDT 2.2/3.0 sends ACK(1) initially if pkt 0 fails
  let rdt20DuplicateHits = 0;
  let maxAttemptsPerSeg = 25;

  for (let i = 0; i < segments.length && recorder.canContinue(currentTimeMs); i++) {
    const seg = segments[i];
    senderBase = i;
    const seqBit = useSeqBit ? i % 2 : 0;
    let attempt = 0;
    let delivered = false;
    let receiverHasCurrent = false; // tracks duplicate deliveries for RDT 2.0 flaw demo

    while (!delivered && attempt < maxAttemptsPerSeg && recorder.canContinue(currentTimeMs)) {
      attempt++;
      const isRetransmit = attempt > 1;
      const sendTime = Number(currentTimeMs.toFixed(2));
      const dataOutcome = simulateChannelTransmission(rng, config, sendTime, 'DATA', true);
      const dataCorrupted = dataOutcome.status === 'CORRUPTED';
      const receivedBytes = dataCorrupted ? corruptPayloadBytes(seg.payloadBytes, rng) : seg.payloadBytes;
      const recomputed = computeSegmentChecksum(seg.srcPort, seg.dstPort, useSeqBit ? seqBit : seg.index, receivedBytes);
      const sentChecksum = computeSegmentChecksum(seg.srcPort, seg.dstPort, useSeqBit ? seqBit : seg.index, seg.payloadBytes);
      const sentHex = formatChecksumHex(sentChecksum);
      const recomputedHex = formatChecksumHex(recomputed);
      const checksumValid = recomputed === sentChecksum;

      const dataHeader: PacketHeader = {
        protocol: proto,
        kind: 'DATA',
        srcPort: seg.srcPort,
        dstPort: seg.dstPort,
        socketName: seg.socketName,
        segmentIndex: i,
        seqNum: useSeqBit ? seqBit : i,
        ackNum: null,
        flags: useSeqBit ? `DATA(seq=${seqBit})` : 'DATA',
        lengthBytes: seg.payloadLength,
        payloadLength: seg.payloadLength,
        checksumSentHex: sentHex,
        checksumComputedHex: recomputedHex,
        checksumValid,
        rwndBytes: null,
        cwndMss: null,
        ssthreshMss: null,
        payloadPreview: previewPayload(seg.payloadText),
      };

      const dataFlight: FlightPacket = {
        id: recorder.nextFlightId('data'),
        direction: 'DATA',
        kind: 'DATA',
        label: useSeqBit ? `DATA #${i} [seq=${seqBit}]` : `DATA #${i}`,
        sendTimeMs: sendTime,
        arriveTimeMs: dataOutcome.arriveTimeMs,
        dropTimeMs: dataOutcome.dropTimeMs,
        outcome: dataOutcome.status,
        isRetransmit,
        isDuplicate: false,
        isCorrupted: dataCorrupted,
        header: dataHeader,
      };
      recorder.flights.push(dataFlight);
      recorder.dataTransmissions++;
      if (isRetransmit) recorder.retransmissionCount++;
      states[i] = 'IN_FLIGHT';

      if (useTimer) {
        activeTimers = [
          {
            id: `tmr-${i}-${attempt}`,
            label: `PKT #${i} [seq=${seqBit}]`,
            segmentIndex: i,
            startedAtMs: sendTime,
            expiresAtMs: sendTime + rtoMs,
          },
        ];
      }

      recorder.recordEvent(
        {
          simTimeMs: sendTime,
          eventType: isRetransmit ? 'RETRANSMIT' : 'SEND',
          flightId: dataFlight.id,
          segmentIndex: i,
          seqNum: useSeqBit ? seqBit : i,
          tcpFlags: dataHeader.flags,
          checksumHex: sentHex,
          checksumValid: true,
          notes: `${isRetransmit ? 'Retransmitting' : 'Sending'} segment #${i}${useSeqBit ? ` (seq=${seqBit})` : ''}, checksum=${sentHex}${useTimer ? `, timer=${rtoMs}ms` : ''}.`,
          header: dataHeader,
        },
        makeSnapshot(
          `${isRetransmit ? 'Retransmitted' : 'Sent'} segment #${i}${useSeqBit ? ` [seq=${seqBit}]` : ''}${useTimer ? `. Timer started (${rtoMs} ms).` : '.'}`
        )
      );

      // Handle DATA Loss
      if (dataOutcome.status === 'LOST' && dataOutcome.dropTimeMs !== null) {
        recorder.droppedLossCount++;
        states[i] = 'LOST_OR_CORRUPT';
        recorder.recordEvent(
          {
            simTimeMs: dataOutcome.dropTimeMs,
            eventType: 'DROP_LOSS',
            flightId: dataFlight.id,
            segmentIndex: i,
            seqNum: useSeqBit ? seqBit : i,
            tcpFlags: dataHeader.flags,
            checksumHex: sentHex,
            checksumValid: true,
            notes: `Segment #${i} lost in network channel.`,
            header: dataHeader,
          },
          makeSnapshot(`Segment #${i} lost in transit.`)
        );

        if (!useTimer) {
          recorder.stalled = true;
          recorder.stallReason = `${proto} has no retransmission timer, so losing packet #${i} causes an indefinite deadlock (solved by RDT 3.0).`;
          recorder.flawDetected = true;
          recorder.flawNote = recorder.stallReason;
          currentTimeMs = dataOutcome.dropTimeMs;
          break;
        }

        const timeoutTime = Number((sendTime + rtoMs).toFixed(2));
        recorder.timeoutCount++;
        activeTimers = [];
        recorder.recordEvent(
          {
            simTimeMs: timeoutTime,
            eventType: 'TIMEOUT',
            segmentIndex: i,
            seqNum: seqBit,
            tcpFlags: 'TIMER',
            checksumHex: '—',
            checksumValid: true,
            notes: `Countdown timer expired for segment #${i} [seq=${seqBit}] after ${rtoMs}ms. Triggering retransmission.`,
          },
          makeSnapshot(`TIMEOUT on segment #${i} [seq=${seqBit}]! Retransmitting...`)
        );
        currentTimeMs = timeoutTime + 2;
        continue;
      }

      // DATA Arrives at Receiver
      const arriveTime = dataOutcome.arriveTimeMs;
      let ctrlKind: 'ACK' | 'NAK' = 'ACK';
      let ctrlAckNum = useSeqBit ? seqBit : i;
      let ctrlFlags = 'ACK';
      let ctrlLabel = 'ACK';

      if (!checksumValid) {
        recorder.droppedCorruptCount++;
        states[i] = 'LOST_OR_CORRUPT';
        recorder.recordEvent(
          {
            simTimeMs: arriveTime,
            eventType: 'DROP_CORRUPT',
            flightId: dataFlight.id,
            segmentIndex: i,
            seqNum: useSeqBit ? seqBit : i,
            tcpFlags: dataHeader.flags,
            checksumHex: `${sentHex}≠${recomputedHex}`,
            checksumValid: false,
            notes: `Corrupted DATA #${i} detected (sent ${sentHex}, computed ${recomputedHex}).`,
            header: dataHeader,
          },
          makeSnapshot(`Receiver detected bit corruption on #${i} (${sentHex} ≠ ${recomputedHex}).`)
        );

        if (useNak) {
          ctrlKind = 'NAK';
          ctrlAckNum = useSeqBit ? seqBit : i;
          ctrlFlags = 'NAK';
          ctrlLabel = 'NAK';
        } else {
          // RDT 2.2 / 3.0: NAK-free duplicate ACK for last properly received seq#
          ctrlKind = 'ACK';
          ctrlAckNum = lastGoodAckBit;
          ctrlFlags = `ACK ${lastGoodAckBit} (DUP)`;
          ctrlLabel = `DUP ACK ${lastGoodAckBit}`;
        }
      } else {
        // Checksum valid
        if (proto === 'RDT_2_0') {
          if (receiverHasCurrent) {
            rdt20DuplicateHits++;
            recorder.flawDetected = true;
            recorder.flawNote = `FATAL RDT 2.0 FLAW: Corrupted feedback caused sender to retransmit packet #${i}, and without sequence numbers the receiver accepted ${rdt20DuplicateHits} duplicate(s)!`;
            recorder.recordEvent(
              {
                simTimeMs: arriveTime,
                eventType: 'RECEIVE',
                flightId: dataFlight.id,
                segmentIndex: i,
                seqNum: i,
                tcpFlags: 'DATA (DUP!)',
                checksumHex: sentHex,
                checksumValid: true,
                notes: `RDT 2.0 FLAW: Duplicate packet #${i} arrived with valid checksum, but receiver has NO sequence numbers and delivers duplicate data!`,
                header: dataHeader,
              },
              makeSnapshot(`FATAL FLAW: RDT 2.0 accepted DUPLICATE packet #${i} (no seq#)!`)
            );
          } else {
            receiverHasCurrent = true;
            recorder.deliveredPayloads.set(i, { bytes: receivedBytes, corrupted: false });
            receiverExpected = i + 1;
            recorder.recordEvent(
              {
                simTimeMs: arriveTime,
                eventType: 'RECEIVE',
                flightId: dataFlight.id,
                segmentIndex: i,
                seqNum: i,
                tcpFlags: 'DATA',
                checksumHex: sentHex,
                checksumValid: true,
                notes: `Packet #${i} passed checksum (${sentHex}) and delivered to ${seg.socketName}. Sending ACK.`,
                header: dataHeader,
              },
              makeSnapshot(`Packet #${i} verified (${sentHex}). Receiver sends ACK.`)
            );
          }
          ctrlKind = 'ACK';
          ctrlAckNum = i;
          ctrlFlags = 'ACK';
          ctrlLabel = `ACK #${i}`;
        } else if (seqBit !== expectedSeqBit) {
          // Duplicate packet cleanly discarded by RDT 2.1 / 2.2 / 3.0
          dataFlight.isDuplicate = true;
          ctrlKind = 'ACK';
          ctrlAckNum = seqBit;
          ctrlFlags = `ACK ${seqBit} (DUP)`;
          ctrlLabel = `ACK ${seqBit}`;
          recorder.recordEvent(
            {
              simTimeMs: arriveTime,
              eventType: 'RECEIVE',
              flightId: dataFlight.id,
              segmentIndex: i,
              seqNum: seqBit,
              tcpFlags: `DUP(seq=${seqBit})`,
              checksumHex: sentHex,
              checksumValid: true,
              notes: `Duplicate segment #${i} [seq=${seqBit}] detected (expected seq=${expectedSeqBit}). Payload discarded; re-sending ACK ${seqBit}.`,
              header: dataHeader,
            },
            makeSnapshot(`Duplicate [seq=${seqBit}] detected and discarded. Re-sending ACK ${seqBit}.`)
          );
        } else {
          // Fresh valid packet
          recorder.deliveredPayloads.set(i, { bytes: receivedBytes, corrupted: false });
          lastGoodAckBit = expectedSeqBit;
          expectedSeqBit = 1 - expectedSeqBit;
          receiverExpected = i + 1;
          receiverHasCurrent = true;
          ctrlKind = 'ACK';
          ctrlAckNum = seqBit;
          ctrlFlags = `ACK ${seqBit}`;
          ctrlLabel = `ACK ${seqBit}`;
          recorder.recordEvent(
            {
              simTimeMs: arriveTime,
              eventType: 'RECEIVE',
              flightId: dataFlight.id,
              segmentIndex: i,
              seqNum: seqBit,
              tcpFlags: dataHeader.flags,
              checksumHex: sentHex,
              checksumValid: true,
              notes: `Segment #${i} [seq=${seqBit}] verified (${sentHex}) and delivered to ${seg.socketName}. Sending ACK ${seqBit}.`,
              header: dataHeader,
            },
            makeSnapshot(`Segment #${i} [seq=${seqBit}] verified. Receiver sends ACK ${seqBit}.`)
          );
        }
      }

      // Send Control Packet (ACK or NAK)
      const ctrlSendTime = Number((arriveTime + 2).toFixed(2));
      const ctrlOutcome = simulateChannelTransmission(rng, config, ctrlSendTime, 'CONTROL', true);
      const ctrlCorrupted = ctrlOutcome.status === 'CORRUPTED';
      const ctrlChecksum = computeSegmentChecksum(seg.dstPort, seg.srcPort, ctrlAckNum, new Uint8Array([ctrlKind === 'ACK' ? 1 : 2]));
      const ctrlSentHex = useProtectedAck ? formatChecksumHex(ctrlChecksum) : 'NONE';
      const ctrlComputedHex = useProtectedAck
        ? formatChecksumHex(ctrlCorrupted ? (ctrlChecksum ^ 0x00ff) & 0xffff : ctrlChecksum)
        : 'NONE';

      const ctrlHeader: PacketHeader = {
        protocol: proto,
        kind: ctrlKind,
        srcPort: seg.dstPort,
        dstPort: seg.srcPort,
        socketName: seg.socketName,
        segmentIndex: i,
        seqNum: null,
        ackNum: ctrlAckNum,
        flags: ctrlFlags,
        lengthBytes: useProtectedAck ? 8 : 4,
        payloadLength: 0,
        checksumSentHex: ctrlSentHex,
        checksumComputedHex: ctrlComputedHex,
        checksumValid: !ctrlCorrupted,
        rwndBytes: null,
        cwndMss: null,
        ssthreshMss: null,
        payloadPreview: ctrlKind === 'NAK' ? 'Negative Acknowledgment' : `Ack ${ctrlAckNum}`,
      };

      const ctrlFlight: FlightPacket = {
        id: recorder.nextFlightId(ctrlKind.toLowerCase()),
        direction: 'CONTROL',
        kind: ctrlKind,
        label: ctrlLabel,
        sendTimeMs: ctrlSendTime,
        arriveTimeMs: ctrlOutcome.arriveTimeMs,
        dropTimeMs: ctrlOutcome.dropTimeMs,
        outcome: ctrlOutcome.status,
        isRetransmit: false,
        isDuplicate: ctrlFlags.includes('DUP'),
        isCorrupted: ctrlCorrupted,
        header: ctrlHeader,
      };
      recorder.flights.push(ctrlFlight);
      recorder.controlTransmissions++;

      recorder.recordEvent(
        {
          simTimeMs: ctrlSendTime,
          eventType: ctrlKind === 'NAK' ? 'NAK_SEND' : 'ACK_SEND',
          flightId: ctrlFlight.id,
          segmentIndex: i,
          ackNum: ctrlAckNum,
          tcpFlags: ctrlFlags,
          checksumHex: ctrlSentHex,
          checksumValid: true,
          notes: `Receiver transmits ${ctrlFlags}${useProtectedAck ? ` (checksum=${ctrlSentHex})` : ' (unprotected!)'}.`,
          header: ctrlHeader,
        },
        makeSnapshot(`Receiver sent ${ctrlFlags} back toward sender.`)
      );

      // Handle Control Loss
      if (ctrlOutcome.status === 'LOST' && ctrlOutcome.dropTimeMs !== null) {
        recorder.droppedLossCount++;
        recorder.recordEvent(
          {
            simTimeMs: ctrlOutcome.dropTimeMs,
            eventType: 'DROP_LOSS',
            flightId: ctrlFlight.id,
            segmentIndex: i,
            ackNum: ctrlAckNum,
            tcpFlags: ctrlFlags,
            checksumHex: ctrlSentHex,
            checksumValid: true,
            notes: `${ctrlFlags} lost in return channel.`,
            header: ctrlHeader,
          },
          makeSnapshot(`${ctrlFlags} lost in return channel!`)
        );

        if (!useTimer) {
          recorder.stalled = true;
          recorder.stallReason = `${proto} has no retransmission timer, so losing ${ctrlFlags} deadlocks the sender (solved by RDT 3.0).`;
          recorder.flawDetected = true;
          recorder.flawNote = recorder.stallReason;
          currentTimeMs = ctrlOutcome.dropTimeMs;
          break;
        }

        const timeoutTime = Number(Math.max(sendTime + rtoMs, ctrlOutcome.dropTimeMs + 5).toFixed(2));
        recorder.timeoutCount++;
        activeTimers = [];
        recorder.recordEvent(
          {
            simTimeMs: timeoutTime,
            eventType: 'TIMEOUT',
            segmentIndex: i,
            seqNum: seqBit,
            tcpFlags: 'TIMER',
            checksumHex: '—',
            checksumValid: true,
            notes: `Sender timed out waiting for ACK ${seqBit} (lost in channel). Retransmitting segment #${i}.`,
          },
          makeSnapshot(`TIMEOUT waiting for ACK ${seqBit}. Retransmitting segment #${i}...`)
        );
        currentTimeMs = timeoutTime + 2;
        continue;
      }

      // Control packet arrives at Sender
      const ctrlArrive = ctrlOutcome.arriveTimeMs;
      currentTimeMs = ctrlArrive + 3;

      if (ctrlCorrupted) {
        recorder.droppedCorruptCount++;
        if (proto === 'RDT_2_0') {
          recorder.flawDetected = true;
          recorder.flawNote = `FATAL RDT 2.0 FLAW: ${ctrlFlags} was garbled in transit! Sender cannot tell whether receiver accepted packet #${i} and blindly retransmits (risking duplicates).`;
          recorder.recordEvent(
            {
              simTimeMs: ctrlArrive,
              eventType: 'DROP_CORRUPT',
              flightId: ctrlFlight.id,
              segmentIndex: i,
              ackNum: ctrlAckNum,
              tcpFlags: `${ctrlFlags} (GARBLED)`,
              checksumHex: 'UNKNOWN',
              checksumValid: false,
              notes: `FATAL RDT 2.0 FLAW: Corrupted ${ctrlFlags} received! Sender cannot distinguish ACK from NAK and retransmits segment #${i} blindly.`,
              header: ctrlHeader,
            },
            makeSnapshot(`FATAL RDT 2.0 FLAW: Garbled ${ctrlFlags}! Sender cannot tell ACK vs NAK and retransmits blindly.`)
          );
        } else if (proto === 'RDT_3_0') {
          recorder.recordEvent(
            {
              simTimeMs: ctrlArrive,
              eventType: 'DROP_CORRUPT',
              flightId: ctrlFlight.id,
              segmentIndex: i,
              ackNum: ctrlAckNum,
              tcpFlags: `${ctrlFlags} (CORRUPT)`,
              checksumHex: `${ctrlSentHex}≠${ctrlComputedHex}`,
              checksumValid: false,
              notes: `Corrupted ${ctrlFlags} ignored by RDT 3.0 sender (waiting for countdown timer to expire).`,
              header: ctrlHeader,
            },
            makeSnapshot(`Corrupted ${ctrlFlags} ignored. Waiting for retransmission timer...`)
          );
          const timeoutTime = Number(Math.max(sendTime + rtoMs, ctrlArrive + 4).toFixed(2));
          recorder.timeoutCount++;
          activeTimers = [];
          recorder.recordEvent(
            {
              simTimeMs: timeoutTime,
              eventType: 'TIMEOUT',
              segmentIndex: i,
              seqNum: seqBit,
              tcpFlags: 'TIMER',
              checksumHex: '—',
              checksumValid: true,
              notes: `Timer expired after garbled ${ctrlFlags}. Retransmitting segment #${i} [seq=${seqBit}].`,
            },
            makeSnapshot(`TIMEOUT on segment #${i}. Retransmitting...`)
          );
          currentTimeMs = timeoutTime + 2;
        } else {
          // RDT 2.1 / 2.2 immediately retransmits on garbled feedback
          recorder.recordEvent(
            {
              simTimeMs: ctrlArrive,
              eventType: 'DROP_CORRUPT',
              flightId: ctrlFlight.id,
              segmentIndex: i,
              ackNum: ctrlAckNum,
              tcpFlags: `${ctrlFlags} (CORRUPT)`,
              checksumHex: `${ctrlSentHex}≠${ctrlComputedHex}`,
              checksumValid: false,
              notes: `${proto} detected corrupted ${ctrlFlags} (${ctrlSentHex}≠${ctrlComputedHex}) and immediately retransmits segment #${i} [seq=${seqBit}].`,
              header: ctrlHeader,
            },
            makeSnapshot(`${proto} caught garbled ${ctrlFlags}; retransmitting segment #${i} [seq=${seqBit}].`)
          );
        }
        continue;
      }

      // Clean ACK or NAK received
      if (ctrlKind === 'NAK') {
        recorder.recordEvent(
          {
            simTimeMs: ctrlArrive,
            eventType: 'ACK_RECEIVE',
            flightId: ctrlFlight.id,
            segmentIndex: i,
            ackNum: ctrlAckNum,
            tcpFlags: 'NAK',
            checksumHex: ctrlSentHex,
            checksumValid: true,
            notes: `Sender received NAK for segment #${i}. Retransmitting.`,
            header: ctrlHeader,
          },
          makeSnapshot(`Received NAK for #${i}. Retransmitting...`)
        );
        continue;
      }

      if (useSeqBit && ctrlAckNum !== seqBit) {
        recorder.recordEvent(
          {
            simTimeMs: ctrlArrive,
            eventType: 'ACK_RECEIVE',
            flightId: ctrlFlight.id,
            segmentIndex: i,
            ackNum: ctrlAckNum,
            tcpFlags: `ACK ${ctrlAckNum} (DUP)`,
            checksumHex: ctrlSentHex,
            checksumValid: true,
            notes: `${proto} received duplicate ACK ${ctrlAckNum} (needed ACK ${seqBit}). Triggering retransmission of segment #${i}.`,
            header: ctrlHeader,
          },
          makeSnapshot(`Duplicate ACK ${ctrlAckNum} received (waiting for ACK ${seqBit}). Retransmitting #${i}.`)
        );
        continue;
      }

      // Positive ACK for current packet!
      activeTimers = [];
      states[i] = 'ACKED';
      delivered = true;
      recorder.recordEvent(
        {
          simTimeMs: ctrlArrive,
          eventType: 'ACK_RECEIVE',
          flightId: ctrlFlight.id,
          segmentIndex: i,
          ackNum: ctrlAckNum,
          tcpFlags: ctrlFlags,
          checksumHex: ctrlSentHex,
          checksumValid: true,
          notes: `Positive ${ctrlFlags} received for segment #${i}. Advancing to next segment.`,
          header: ctrlHeader,
        },
        makeSnapshot(`ACK received for segment #${i}! Advancing Stop-and-Wait pointer.`)
      );
      senderBase = i + 1;
    }

    if (recorder.stalled) break;
  }

  recorder.recordEvent(
    {
      simTimeMs: currentTimeMs + 4,
      eventType: 'REASSEMBLE',
      tcpFlags: proto,
      notes: recorder.stalled
        ? `${proto} halted: ${recorder.stallReason}`
        : `${proto} finished: ${recorder.deliveredPayloads.size}/${segments.length} segments delivered, ${recorder.retransmissionCount} retransmission(s).`,
    },
    makeSnapshot(
      recorder.stalled
        ? `${proto} stalled (${recorder.deliveredPayloads.size}/${segments.length} delivered).`
        : `${proto} completed: ${recorder.deliveredPayloads.size}/${segments.length} segments delivered.`
    )
  );

  return recorder.finalize(currentTimeMs + 4);
}
