import { computeRtoMs, simulateChannelTransmission } from './channel.ts';
import { computeSegmentChecksum, corruptPayloadBytes, formatChecksumHex } from './checksum.ts';
import { EventQueue } from './eventQueue.ts';
import { previewPayload, TraceRecorder } from './helpers.ts';
import { SeededPRNG } from './prng.ts';
import { segmentPayload } from './segmentation.ts';
import type {
  ActiveTimer,
  CongestionPhase,
  FlightPacket,
  PacketHeader,
  SegmentState,
  SimulationConfig,
  SimulationResult,
  TcpState,
} from './types.ts';

const CLIENT_ISN = 1000;
const SERVER_ISN = 5000;

type TcpEvent =
  | { type: 'HS_SYN_ARRIVE'; flight: FlightPacket }
  | { type: 'HS_SYNACK_ARRIVE'; flight: FlightPacket }
  | { type: 'HS_TIMEOUT'; stage: 'SYN' | 'SYN-ACK'; ver: number }
  | { type: 'DATA_DROP'; segIdx: number; flight: FlightPacket }
  | { type: 'DATA_ARRIVE'; segIdx: number; flight: FlightPacket; receivedBytes: Uint8Array }
  | { type: 'ACK_DROP'; ackBytes: number; flight: FlightPacket }
  | { type: 'ACK_ARRIVE'; ackBytes: number; rwndBytes: number; isWindowUpdate: boolean; flight: FlightPacket }
  | { type: 'APP_READ_TICK' }
  | { type: 'DATA_TIMEOUT'; timerVer: number }
  | { type: 'FIN_ARRIVE'; from: 'CLIENT' | 'SERVER'; flight: FlightPacket }
  | { type: 'FIN_ACK_ARRIVE'; from: 'CLIENT' | 'SERVER'; flight: FlightPacket };

/**
 * Full TCP Simulation:
 * - 3-Way Handshake (SYN, SYN-ACK, ACK)
 * - Byte-oriented Seq # / Ack #
 * - Dynamic Flow Control (rwnd = RcvBuffer - (LastByteRcvd - LastByteRead))
 * - Congestion Control (Slow Start, Congestion Avoidance, Timeout Reset)
 * - 4-Way FIN/ACK Connection Teardown
 */
export function simulateTcp(config: SimulationConfig): SimulationResult {
  const rng = new SeededPRNG(config.randomSeed);
  const { originalText, originalBytes, segments } = segmentPayload(config);
  const recorder = new TraceRecorder(config, originalText, originalBytes.length, segments);
  const mss = Math.max(8, config.segmentSizeBytes);
  const rcvBufferCapSegs = Math.max(1, config.receiverBufferCapacity);
  const rcvBufferBytes = rcvBufferCapSegs * mss;
  const rtoMs = computeRtoMs(config);
  const queue = new EventQueue<TcpEvent>();

  const states: SegmentState[] = segments.map(() => 'QUEUED');

  // Byte offset helpers
  const segSeqStart = (idx: number) => CLIENT_ISN + 1 + (segments[idx]?.payloadOffset ?? originalBytes.length);
  const segSeqEnd = (idx: number) =>
    idx < segments.length ? segSeqStart(idx) + segments[idx].payloadLength : CLIENT_ISN + 1 + originalBytes.length;

  // Sender state
  let tcpState: TcpState = 'CLOSED';
  let congestionPhase: CongestionPhase = 'SLOW_START';
  let cwndMss = 1;
  let ssthreshMss = Math.max(4, config.windowSize * 2);
  let advertisedRwndBytes = rcvBufferBytes;
  let sendBaseIdx = 0;
  let nextSegIdx = 0;
  let lastByteSent = CLIENT_ISN;
  let lastByteAcked = CLIENT_ISN;

  // Receiver state
  let rcvNextIdx = 0;
  const rcvOooBuffer = new Map<number, Uint8Array>();
  let lastByteRcvd = CLIENT_ISN;
  let lastByteRead = CLIENT_ISN;
  const appReadIntervalMs = Math.round(config.propagationDelayMs * 2.4);
  let appDrainScheduled = false;

  // Timers
  let hsTimerVer = 0;
  let dataTimerVer = 0;
  let dataTimerActive = false;
  let dataTimerStart = 0;
  let dataTimerExpire = 0;
  let rttCount = 0;
  let rttRefTime = 0;
  let lastTimeMs = 0;
  let teardownStarted = false;
  let teardownComplete = false;

  const effWinMss = () => {
    const rwndMss = Math.max(0, advertisedRwndBytes / mss);
    return Number(Math.min(cwndMss, rwndMss).toFixed(2));
  };

  const getActiveTimers = (): ActiveTimer[] => {
    if (!dataTimerActive) return [];
    return [
      {
        id: `tcp-rto-${dataTimerVer}`,
        label: `seg #${sendBaseIdx}`,
        segmentIndex: sendBaseIdx < segments.length ? sendBaseIdx : null,
        startedAtMs: dataTimerStart,
        expiresAtMs: dataTimerExpire,
      },
    ];
  };

  const makeSnapshot = (narration: string) => ({
    segmentStates: states,
    sendBase: sendBaseIdx,
    nextSeqNum: nextSegIdx,
    rcvBase: rcvNextIdx,
    windowSize: Math.max(1, Math.floor(effWinMss())),
    tcpState,
    congestionPhase,
    cwndMss: Number(cwndMss.toFixed(2)),
    ssthreshMss,
    rwndBytes: advertisedRwndBytes,
    rwndMss: Number((advertisedRwndBytes / mss).toFixed(2)),
    effectiveWindowMss: effWinMss(),
    rcvBufferUsedSegments: Math.ceil(Math.max(0, lastByteRcvd - lastByteRead) / mss),
    rcvBufferCapacity: rcvBufferCapSegs,
    activeTimers: getActiveTimers(),
    lastByteSent: lastByteSent - CLIENT_ISN,
    lastByteAcked: lastByteAcked - CLIENT_ISN,
    lastByteRcvd: lastByteRcvd - CLIENT_ISN,
    lastByteRead: lastByteRead - CLIENT_ISN,
    narration,
  });

  const pushCwndPoint = (timeMs: number, eventNote: string) => {
    const rwndMss = Number((advertisedRwndBytes / mss).toFixed(2));
    const effective = Number(Math.min(cwndMss, rwndMss).toFixed(2));
    recorder.cwndSeries.push({
      timeMs: Number(timeMs.toFixed(2)),
      rtt: rttCount,
      cwndMss: Number(cwndMss.toFixed(2)),
      ssthreshMss,
      rwndMss,
      effectiveWindowMss: effective,
      phase: congestionPhase,
      eventNote,
    });
  };

  const computeCurrentRwnd = () => Math.max(0, rcvBufferBytes - (lastByteRcvd - lastByteRead));

  const startDataTimer = (now: number) => {
    dataTimerVer++;
    dataTimerActive = true;
    dataTimerStart = now;
    dataTimerExpire = Number((now + rtoMs).toFixed(2));
    queue.push(dataTimerExpire, { type: 'DATA_TIMEOUT', timerVer: dataTimerVer });
  };

  const stopDataTimer = () => {
    dataTimerVer++;
    dataTimerActive = false;
  };

  const sendControl = (
    kind: FlightPacket['kind'],
    direction: 'DATA' | 'CONTROL',
    flags: string,
    seqNum: number,
    ackNum: number,
    rwndBytesVal: number,
    sendTime: number,
    label: string,
    note: string,
    isWindowUpdate = false
  ): FlightPacket => {
    const srcPort = direction === 'DATA' ? config.sourcePort : config.destinationPort;
    const dstPort = direction === 'DATA' ? config.destinationPort : config.sourcePort;
    const checksum = computeSegmentChecksum(srcPort, dstPort, seqNum ^ ackNum, new Uint8Array([kind.length]));
    const outcome = simulateChannelTransmission(rng, config, sendTime, direction, false);
    const sentHex = formatChecksumHex(checksum);

    const header: PacketHeader = {
      protocol: 'TCP',
      kind,
      srcPort,
      dstPort,
      socketName: segments[0]?.socketName ?? `Port ${config.destinationPort}`,
      segmentIndex: null,
      seqNum,
      ackNum,
      flags,
      lengthBytes: 20,
      payloadLength: 0,
      checksumSentHex: sentHex,
      checksumComputedHex: sentHex,
      checksumValid: true,
      rwndBytes: rwndBytesVal,
      cwndMss: Number(cwndMss.toFixed(2)),
      ssthreshMss,
      payloadPreview: label,
    };

    const flight: FlightPacket = {
      id: recorder.nextFlightId(kind.toLowerCase()),
      direction,
      kind,
      label,
      sendTimeMs: sendTime,
      arriveTimeMs: outcome.arriveTimeMs,
      dropTimeMs: outcome.dropTimeMs,
      outcome: outcome.status,
      isRetransmit: false,
      isDuplicate: false,
      isCorrupted: false,
      header,
    };
    recorder.flights.push(flight);
    recorder.controlTransmissions++;

    recorder.recordEvent(
      {
        simTimeMs: sendTime,
        eventType: direction === 'DATA' ? 'SEND' : 'ACK_SEND',
        flightId: flight.id,
        seqNum,
        ackNum,
        tcpFlags: flags,
        checksumHex: sentHex,
        checksumValid: true,
        rwnd: rwndBytesVal,
        cwnd: Number(cwndMss.toFixed(2)),
        ssthresh: ssthreshMss,
        notes: note,
        header,
      },
      makeSnapshot(note)
    );

    // Guarantee handshake/teardown progress on heavy loss by keeping control retry or delivery bounded
    if (outcome.status === 'LOST' && outcome.dropTimeMs !== null && kind === 'ACK' && !isWindowUpdate) {
      queue.push(outcome.dropTimeMs, { type: 'ACK_DROP', ackBytes: ackNum, flight });
    } else if (kind === 'SYN') {
      if (outcome.status === 'LOST') {
        queue.push(sendTime + rtoMs, { type: 'HS_TIMEOUT', stage: 'SYN', ver: ++hsTimerVer });
      } else {
        queue.push(outcome.arriveTimeMs, { type: 'HS_SYN_ARRIVE', flight });
      }
    } else if (kind === 'SYN-ACK') {
      if (outcome.status === 'LOST') {
        queue.push(sendTime + rtoMs, { type: 'HS_TIMEOUT', stage: 'SYN-ACK', ver: ++hsTimerVer });
      } else {
        queue.push(outcome.arriveTimeMs, { type: 'HS_SYNACK_ARRIVE', flight });
      }
    } else if (kind === 'FIN-ACK' || kind === 'FIN') {
      queue.push(outcome.arriveTimeMs, { type: 'FIN_ARRIVE', from: direction === 'DATA' ? 'CLIENT' : 'SERVER', flight });
    } else if (kind === 'ACK' || kind === 'WINDOW_UPDATE') {
      if (outcome.status === 'LOST' && outcome.dropTimeMs !== null && isWindowUpdate) {
        // Silently ensure constrained demo still drains later
        queue.push(outcome.dropTimeMs, { type: 'ACK_DROP', ackBytes: ackNum, flight });
      } else if (outcome.status !== 'LOST') {
        queue.push(outcome.arriveTimeMs, {
          type: 'ACK_ARRIVE',
          ackBytes: ackNum,
          rwndBytes: rwndBytesVal,
          isWindowUpdate,
          flight,
        });
      }
    }

    return flight;
  };

  const sendDataSegment = (idx: number, sendTime: number, isRetransmit: boolean) => {
    const seg = segments[idx];
    const seqNum = segSeqStart(idx);
    const ackNum = SERVER_ISN + 1;
    const outcome = simulateChannelTransmission(rng, config, sendTime, 'DATA', true);
    const isCorrupt = outcome.status === 'CORRUPTED';
    const receivedBytes = isCorrupt ? corruptPayloadBytes(seg.payloadBytes, rng) : seg.payloadBytes;
    const recomputed = computeSegmentChecksum(seg.srcPort, seg.dstPort, seqNum, receivedBytes);
    const sentChecksum = computeSegmentChecksum(seg.srcPort, seg.dstPort, seqNum, seg.payloadBytes);
    const sentHex = formatChecksumHex(sentChecksum);
    const compHex = formatChecksumHex(recomputed);
    const checksumValid = recomputed === sentChecksum;

    const flags = idx === segments.length - 1 ? 'PSH-ACK' : isRetransmit ? 'ACK (RTX)' : 'ACK';
    const header: PacketHeader = {
      protocol: 'TCP',
      kind: 'DATA',
      srcPort: seg.srcPort,
      dstPort: seg.dstPort,
      socketName: seg.socketName,
      segmentIndex: idx,
      seqNum,
      ackNum,
      flags,
      lengthBytes: 20 + seg.payloadLength,
      payloadLength: seg.payloadLength,
      checksumSentHex: sentHex,
      checksumComputedHex: compHex,
      checksumValid,
      rwndBytes: advertisedRwndBytes,
      cwndMss: Number(cwndMss.toFixed(2)),
      ssthreshMss,
      payloadPreview: previewPayload(seg.payloadText),
    };

    const flight: FlightPacket = {
      id: recorder.nextFlightId('tcp'),
      direction: 'DATA',
      kind: 'DATA',
      label: `SEG #${idx} Seq=${seqNum}`,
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
    states[idx] = 'IN_FLIGHT';
    lastByteSent = Math.max(lastByteSent, segSeqEnd(idx));

    if (!dataTimerActive) {
      startDataTimer(sendTime);
    }

    recorder.recordEvent(
      {
        simTimeMs: sendTime,
        eventType: isRetransmit ? 'RETRANSMIT' : 'SEND',
        flightId: flight.id,
        segmentIndex: idx,
        seqNum,
        ackNum,
        tcpFlags: flags,
        checksumHex: sentHex,
        checksumValid: true,
        rwnd: advertisedRwndBytes,
        cwnd: Number(cwndMss.toFixed(2)),
        ssthresh: ssthreshMss,
        notes: `TCP ${isRetransmit ? 'retransmitted' : 'sent'} seg #${idx} (Seq=${seqNum}, Len=${seg.payloadLength}B, cwnd=${cwndMss.toFixed(2)} MSS, ssthresh=${ssthreshMss}, rwnd=${advertisedRwndBytes}B).`,
        header,
      },
      makeSnapshot(
        `${isRetransmit ? 'Retransmitted' : 'Sent'} seg #${idx} (Seq=${seqNum}). Effective win = min(${cwndMss.toFixed(1)}, ${(advertisedRwndBytes / mss).toFixed(1)}) = ${effWinMss()} MSS.`
      )
    );

    if (outcome.status === 'LOST' && outcome.dropTimeMs !== null) {
      queue.push(outcome.dropTimeMs, { type: 'DATA_DROP', segIdx: idx, flight });
    } else {
      queue.push(outcome.arriveTimeMs, { type: 'DATA_ARRIVE', segIdx: idx, flight, receivedBytes });
    }
  };

  const trySendSegments = (now: number) => {
    if (tcpState !== 'ESTABLISHED') return;
    const cwndBytes = Math.max(1, Math.floor(cwndMss)) * mss;
    const effectiveBytes = Math.min(cwndBytes, advertisedRwndBytes);
    let offset = 0;

    while (nextSegIdx < segments.length && recorder.canContinue(now + offset)) {
      const seg = segments[nextSegIdx];
      const inFlightBytes = lastByteSent - lastByteAcked;
      if (inFlightBytes + seg.payloadLength > effectiveBytes) {
        if (inFlightBytes === 0 && advertisedRwndBytes === 0) {
          // Receiver window full; wait for app drain & WINDOW_UPDATE
        }
        break;
      }
      sendDataSegment(nextSegIdx, Number((now + offset).toFixed(2)), false);
      nextSegIdx++;
      offset += 4;
    }
  };

  const startTeardown = (now: number) => {
    if (teardownStarted || segments.length === 0) return;
    teardownStarted = true;
    stopDataTimer();
    tcpState = 'FIN_WAIT_1';
    const finSeq = CLIENT_ISN + 1 + originalBytes.length;
    sendControl(
      'FIN-ACK',
      'DATA',
      'FIN-ACK',
      finSeq,
      SERVER_ISN + 1,
      advertisedRwndBytes,
      Number((now + 4).toFixed(2)),
      'FIN-ACK',
      `Client initiated TCP teardown (FIN-ACK Seq=${finSeq}). State -> FIN_WAIT_1.`
    );
  };

  // Start 3-Way Handshake
  tcpState = 'SYN_SENT';
  pushCwndPoint(0, 'Initial cwnd = 1 MSS (Slow Start)');
  sendControl(
    'SYN',
    'DATA',
    'SYN',
    CLIENT_ISN,
    0,
    rcvBufferBytes,
    0,
    `SYN Seq=${CLIENT_ISN}`,
    `TCP 3-Way Handshake [1/3]: Client sends SYN (ISN=${CLIENT_ISN}). State -> SYN_SENT.`
  );

  while (queue.size > 0 && !teardownComplete && recorder.canContinue(lastTimeMs)) {
    const item = queue.pop()!;
    const t = item.timeMs;
    lastTimeMs = Math.max(lastTimeMs, t);
    const ev = item.payload;

    if (ev.type === 'HS_TIMEOUT') {
      if (ev.ver !== hsTimerVer || tcpState === 'ESTABLISHED') continue;
      recorder.timeoutCount++;
      if (ev.stage === 'SYN') {
        sendControl('SYN', 'DATA', 'SYN', CLIENT_ISN, 0, rcvBufferBytes, t + 1, `SYN (RTX)`, 'Handshake SYN timed out; retransmitting SYN.');
      } else {
        sendControl('SYN-ACK', 'CONTROL', 'SYN-ACK', SERVER_ISN, CLIENT_ISN + 1, rcvBufferBytes, t + 1, `SYN-ACK (RTX)`, 'Handshake SYN-ACK timed out; retransmitting SYN-ACK.');
      }
      continue;
    }

    if (ev.type === 'HS_SYN_ARRIVE') {
      tcpState = 'SYN_RCVD';
      recorder.recordEvent(
        {
          simTimeMs: t,
          eventType: 'RECEIVE',
          flightId: ev.flight.id,
          seqNum: CLIENT_ISN,
          ackNum: 0,
          tcpFlags: 'SYN',
          checksumHex: ev.flight.header.checksumSentHex,
          checksumValid: true,
          rwnd: rcvBufferBytes,
          cwnd: cwndMss,
          ssthresh: ssthreshMss,
          notes: `Server received SYN. State -> SYN_RCVD.`,
          header: ev.flight.header,
        },
        makeSnapshot('Server received SYN and allocates TCB + receive buffer.')
      );
      sendControl(
        'SYN-ACK',
        'CONTROL',
        'SYN-ACK',
        SERVER_ISN,
        CLIENT_ISN + 1,
        rcvBufferBytes,
        t + 2,
        `SYN-ACK Seq=${SERVER_ISN} Ack=${CLIENT_ISN + 1}`,
        `TCP 3-Way Handshake [2/3]: Server sends SYN-ACK (rwnd=${rcvBufferBytes}B).`
      );
      continue;
    }

    if (ev.type === 'HS_SYNACK_ARRIVE') {
      if (tcpState === 'ESTABLISHED') continue;
      tcpState = 'ESTABLISHED';
      rttRefTime = t;
      lastByteAcked = CLIENT_ISN + 1;
      lastByteSent = CLIENT_ISN + 1;
      lastByteRcvd = CLIENT_ISN + 1;
      lastByteRead = CLIENT_ISN + 1;

      recorder.recordEvent(
        {
          simTimeMs: t,
          eventType: 'ACK_RECEIVE',
          flightId: ev.flight.id,
          seqNum: SERVER_ISN,
          ackNum: CLIENT_ISN + 1,
          tcpFlags: 'SYN-ACK',
          checksumHex: ev.flight.header.checksumSentHex,
          checksumValid: true,
          rwnd: rcvBufferBytes,
          cwnd: cwndMss,
          ssthresh: ssthreshMss,
          notes: `TCP 3-Way Handshake [3/3]: Client received SYN-ACK. Connection ESTABLISHED! Starting Slow Start (cwnd=1 MSS, ssthresh=${ssthreshMss} MSS).`,
          header: ev.flight.header,
        },
        makeSnapshot(`Handshake complete! TCP ESTABLISHED. cwnd=1 MSS, ssthresh=${ssthreshMss}, rwnd=${rcvBufferCapSegs} MSS.`)
      );

      // Final ACK of 3-way handshake
      const finalAckFlight = recorder.nextFlightId('ack');
      const ackHdr: PacketHeader = {
        protocol: 'TCP',
        kind: 'ACK',
        srcPort: config.sourcePort,
        dstPort: config.destinationPort,
        socketName: segments[0]?.socketName ?? `Port ${config.destinationPort}`,
        segmentIndex: null,
        seqNum: CLIENT_ISN + 1,
        ackNum: SERVER_ISN + 1,
        flags: 'ACK',
        lengthBytes: 20,
        payloadLength: 0,
        checksumSentHex: formatChecksumHex(computeSegmentChecksum(config.sourcePort, config.destinationPort, CLIENT_ISN + 1, new Uint8Array([1]))),
        checksumComputedHex: formatChecksumHex(computeSegmentChecksum(config.sourcePort, config.destinationPort, CLIENT_ISN + 1, new Uint8Array([1]))),
        checksumValid: true,
        rwndBytes: rcvBufferBytes,
        cwndMss,
        ssthreshMss,
        payloadPreview: 'Handshake ACK',
      };
      recorder.flights.push({
        id: finalAckFlight,
        direction: 'DATA',
        kind: 'ACK',
        label: `ACK Ack=${SERVER_ISN + 1}`,
        sendTimeMs: t + 1,
        arriveTimeMs: t + config.propagationDelayMs,
        dropTimeMs: null,
        outcome: 'DELIVERED',
        isRetransmit: false,
        isDuplicate: false,
        isCorrupted: false,
        header: ackHdr,
      });
      recorder.controlTransmissions++;

      if (config.constrainedReceiver || rcvBufferCapSegs <= 3) {
        appDrainScheduled = true;
        queue.push(t + appReadIntervalMs, { type: 'APP_READ_TICK' });
      }

      pushCwndPoint(t, 'ESTABLISHED — Slow Start begins');
      trySendSegments(t + 3);
      continue;
    }

    if (ev.type === 'DATA_DROP') {
      recorder.droppedLossCount++;
      if (states[ev.segIdx] !== 'ACKED') states[ev.segIdx] = 'LOST_OR_CORRUPT';
      recorder.recordEvent(
        {
          simTimeMs: t,
          eventType: 'DROP_LOSS',
          flightId: ev.flight.id,
          segmentIndex: ev.segIdx,
          seqNum: ev.flight.header.seqNum,
          tcpFlags: ev.flight.header.flags,
          checksumHex: ev.flight.header.checksumSentHex,
          checksumValid: true,
          rwnd: advertisedRwndBytes,
          cwnd: Number(cwndMss.toFixed(2)),
          ssthresh: ssthreshMss,
          notes: `Segment #${ev.segIdx} (Seq=${ev.flight.header.seqNum}) lost in network.`,
          header: ev.flight.header,
        },
        makeSnapshot(`TCP segment #${ev.segIdx} lost in channel. Waiting for timeout...`)
      );
      continue;
    }

    if (ev.type === 'DATA_ARRIVE') {
      if (!ev.flight.header.checksumValid) {
        recorder.droppedCorruptCount++;
        if (states[ev.segIdx] !== 'ACKED') states[ev.segIdx] = 'LOST_OR_CORRUPT';
        recorder.recordEvent(
          {
            simTimeMs: t,
            eventType: 'DROP_CORRUPT',
            flightId: ev.flight.id,
            segmentIndex: ev.segIdx,
            seqNum: ev.flight.header.seqNum,
            tcpFlags: ev.flight.header.flags,
            checksumHex: `${ev.flight.header.checksumSentHex}≠${ev.flight.header.checksumComputedHex}`,
            checksumValid: false,
            rwnd: computeCurrentRwnd(),
            cwnd: Number(cwndMss.toFixed(2)),
            ssthresh: ssthreshMss,
            notes: `Corrupted TCP segment #${ev.segIdx} dropped (${ev.flight.header.checksumSentHex}≠${ev.flight.header.checksumComputedHex}).`,
            header: ev.flight.header,
          },
          makeSnapshot(`Checksum mismatch on TCP seg #${ev.segIdx}; dropped.`)
        );
        continue;
      }

      const segLen = segments[ev.segIdx].payloadLength;
      const curRwnd = computeCurrentRwnd();
      const alreadyReceived = ev.segIdx < rcvNextIdx || rcvOooBuffer.has(ev.segIdx);

      // Check receiver buffer space for new data
      if (!alreadyReceived && curRwnd < segLen) {
        recorder.droppedBufferFullCount++;
        states[ev.segIdx] = 'LOST_OR_CORRUPT';
        recorder.recordEvent(
          {
            simTimeMs: t,
            eventType: 'DROP_BUFFER_FULL',
            flightId: ev.flight.id,
            segmentIndex: ev.segIdx,
            seqNum: ev.flight.header.seqNum,
            tcpFlags: ev.flight.header.flags,
            checksumHex: ev.flight.header.checksumSentHex,
            checksumValid: true,
            rwnd: curRwnd,
            cwnd: Number(cwndMss.toFixed(2)),
            ssthresh: ssthreshMss,
            notes: `Receiver buffer FULL (rwnd=${curRwnd}B < ${segLen}B)! Dropped seg #${ev.segIdx}.`,
            header: ev.flight.header,
          },
          makeSnapshot(`Receiver buffer FULL (rwnd=${curRwnd}B)! Dropped seg #${ev.segIdx}.`)
        );
        continue;
      }

      if (!alreadyReceived) {
        if (ev.segIdx === rcvNextIdx) {
          rcvOooBuffer.set(ev.segIdx, ev.receivedBytes);
          while (rcvOooBuffer.has(rcvNextIdx)) {
            const b = rcvOooBuffer.get(rcvNextIdx)!;
            rcvOooBuffer.delete(rcvNextIdx);
            recorder.deliveredPayloads.set(rcvNextIdx, { bytes: b, corrupted: false });
            lastByteRcvd += b.length;
            rcvNextIdx++;
          }
          // In unconstrained mode, application drains immediately
          if (!config.constrainedReceiver && rcvBufferCapSegs > 3) {
            lastByteRead = lastByteRcvd;
          }
          const newRwnd = computeCurrentRwnd();
          const ackNum = segSeqStart(rcvNextIdx);
          recorder.recordEvent(
            {
              simTimeMs: t,
              eventType: 'RECEIVE',
              flightId: ev.flight.id,
              segmentIndex: ev.segIdx,
              seqNum: ev.flight.header.seqNum,
              ackNum,
              tcpFlags: ev.flight.header.flags,
              checksumHex: ev.flight.header.checksumSentHex,
              checksumValid: true,
              rwnd: newRwnd,
              cwnd: Number(cwndMss.toFixed(2)),
              ssthresh: ssthreshMss,
              notes: `Received in-order seg #${ev.segIdx}. Advertised rwnd=${newRwnd}B (${(newRwnd / mss).toFixed(1)} MSS). Sending ACK=${ackNum}.`,
              header: ev.flight.header,
            },
            makeSnapshot(`Accepted seg #${ev.segIdx}. Sending cumulative ACK=${ackNum}, rwnd=${newRwnd}B.`)
          );
          sendControl(
            'ACK',
            'CONTROL',
            'ACK',
            SERVER_ISN + 1,
            ackNum,
            newRwnd,
            t + 2,
            `ACK=${ackNum} rwnd=${newRwnd}B`,
            `TCP cumulative ACK=${ackNum}, rwnd=${newRwnd}B (${(newRwnd / mss).toFixed(1)} MSS).`
          );
        } else {
          // Out-of-order segment buffered
          rcvOooBuffer.set(ev.segIdx, ev.receivedBytes);
          lastByteRcvd += segLen;
          if (states[ev.segIdx] !== 'ACKED') states[ev.segIdx] = 'BUFFERED_OOO';
          const newRwnd = computeCurrentRwnd();
          const dupAckNum = segSeqStart(rcvNextIdx);
          recorder.recordEvent(
            {
              simTimeMs: t,
              eventType: 'RECEIVE',
              flightId: ev.flight.id,
              segmentIndex: ev.segIdx,
              seqNum: ev.flight.header.seqNum,
              ackNum: dupAckNum,
              tcpFlags: 'OOO-BUF',
              checksumHex: ev.flight.header.checksumSentHex,
              checksumValid: true,
              rwnd: newRwnd,
              cwnd: Number(cwndMss.toFixed(2)),
              ssthresh: ssthreshMss,
              notes: `Buffered out-of-order seg #${ev.segIdx}. Sending duplicate ACK=${dupAckNum} (waiting for #${rcvNextIdx}).`,
              header: ev.flight.header,
            },
            makeSnapshot(`Buffered OOO seg #${ev.segIdx}. Sending duplicate ACK=${dupAckNum}.`)
          );
          sendControl(
            'ACK',
            'CONTROL',
            'ACK',
            SERVER_ISN + 1,
            dupAckNum,
            newRwnd,
            t + 2,
            `DUP ACK=${dupAckNum}`,
            `Duplicate ACK=${dupAckNum} (missing seg #${rcvNextIdx}), rwnd=${newRwnd}B.`
          );
        }
      } else {
        // Duplicate already delivered
        const dupAckNum = segSeqStart(rcvNextIdx);
        sendControl(
          'ACK',
          'CONTROL',
          'ACK',
          SERVER_ISN + 1,
          dupAckNum,
          computeCurrentRwnd(),
          t + 2,
          `DUP ACK=${dupAckNum}`,
          `Re-sending ACK=${dupAckNum} for duplicate seg #${ev.segIdx}.`
        );
      }
      continue;
    }

    if (ev.type === 'APP_READ_TICK') {
      if (teardownComplete) continue;
      if (lastByteRead < lastByteRcvd) {
        const drainBytes = Math.min(mss, lastByteRcvd - lastByteRead);
        lastByteRead += drainBytes;
        const newRwnd = computeCurrentRwnd();
        const ackNum = segSeqStart(rcvNextIdx);
        sendControl(
          'WINDOW_UPDATE',
          'CONTROL',
          'ACK (WIN-UPD)',
          SERVER_ISN + 1,
          ackNum,
          newRwnd,
          t,
          `WIN-UPD rwnd=${newRwnd}B`,
          `Application drained ${drainBytes}B from RcvBuffer. Receiver advertises updated rwnd=${newRwnd}B (${(newRwnd / mss).toFixed(1)} MSS).`,
          true
        );
      }
      if (sendBaseIdx < segments.length && !teardownStarted) {
        queue.push(t + appReadIntervalMs, { type: 'APP_READ_TICK' });
      } else {
        appDrainScheduled = false;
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
          ackNum: ev.ackBytes,
          tcpFlags: ev.flight.header.flags,
          checksumHex: ev.flight.header.checksumSentHex,
          checksumValid: true,
          rwnd: advertisedRwndBytes,
          cwnd: Number(cwndMss.toFixed(2)),
          ssthresh: ssthreshMss,
          notes: `TCP ${ev.flight.header.flags} (Ack=${ev.ackBytes}) lost in return channel.`,
          header: ev.flight.header,
        },
        makeSnapshot(`ACK=${ev.ackBytes} lost in channel.`)
      );
      continue;
    }

    if (ev.type === 'ACK_ARRIVE') {
      const oldRwnd = advertisedRwndBytes;
      advertisedRwndBytes = ev.rwndBytes;

      if (ev.ackBytes > lastByteAcked) {
        const newlyAckedBytes = ev.ackBytes - lastByteAcked;
        lastByteAcked = ev.ackBytes;
        const prevBase = sendBaseIdx;
        while (sendBaseIdx < segments.length && segSeqEnd(sendBaseIdx) <= lastByteAcked) {
          states[sendBaseIdx] = 'ACKED';
          sendBaseIdx++;
        }

        // Update Congestion Control window
        if (cwndMss < ssthreshMss) {
          congestionPhase = 'SLOW_START';
          cwndMss = Math.min(ssthreshMss, cwndMss + 1); // doubles each RTT
        } else {
          congestionPhase = 'CONGESTION_AVOIDANCE';
          cwndMss = Number((cwndMss + 1 / Math.max(1, Math.floor(cwndMss))).toFixed(2)); // +1 MSS per RTT
        }

        if (t - rttRefTime >= config.propagationDelayMs * 1.6) {
          rttCount++;
          rttRefTime = t;
        }
        pushCwndPoint(
          t,
          `ACK ${ev.ackBytes} (+${newlyAckedBytes}B) · ${congestionPhase === 'SLOW_START' ? 'Slow Start' : 'Cong. Avoidance'}`
        );

        recorder.recordEvent(
          {
            simTimeMs: t,
            eventType: 'ACK_RECEIVE',
            flightId: ev.flight.id,
            segmentIndex: sendBaseIdx > 0 ? sendBaseIdx - 1 : 0,
            ackNum: ev.ackBytes,
            tcpFlags: ev.flight.header.flags,
            checksumHex: ev.flight.header.checksumSentHex,
            checksumValid: true,
            rwnd: advertisedRwndBytes,
            cwnd: Number(cwndMss.toFixed(2)),
            ssthresh: ssthreshMss,
            notes: `ACK=${ev.ackBytes} advanced sendBase ${prevBase}->${sendBaseIdx}. cwnd=${cwndMss.toFixed(2)} MSS (${congestionPhase}), ssthresh=${ssthreshMss}, rwnd=${advertisedRwndBytes}B.`,
            header: ev.flight.header,
          },
          makeSnapshot(
            `ACK=${ev.ackBytes} (${congestionPhase === 'SLOW_START' ? 'Slow Start' : 'Congestion Avoidance'}): cwnd=${cwndMss.toFixed(2)}, rwnd=${(advertisedRwndBytes / mss).toFixed(1)} MSS.`
          )
        );

        if (sendBaseIdx >= segments.length) {
          stopDataTimer();
          startTeardown(t);
        } else {
          startDataTimer(t);
          trySendSegments(t + 2);
        }
      } else if (ev.isWindowUpdate && ev.rwndBytes > oldRwnd) {
        pushCwndPoint(t, `Window Update rwnd=${ev.rwndBytes}B`);
        recorder.recordEvent(
          {
            simTimeMs: t,
            eventType: 'ACK_RECEIVE',
            flightId: ev.flight.id,
            ackNum: ev.ackBytes,
            tcpFlags: 'WIN-UPD',
            checksumHex: ev.flight.header.checksumSentHex,
            checksumValid: true,
            rwnd: advertisedRwndBytes,
            cwnd: Number(cwndMss.toFixed(2)),
            ssthresh: ssthreshMss,
            notes: `Window Update raised rwnd ${oldRwnd}B -> ${advertisedRwndBytes}B. Resuming transmission.`,
            header: ev.flight.header,
          },
          makeSnapshot(`Flow Control Window Update: rwnd opened to ${advertisedRwndBytes}B. Resuming send.`)
        );
        trySendSegments(t + 2);
      }
      continue;
    }

    if (ev.type === 'DATA_TIMEOUT') {
      if (ev.timerVer !== dataTimerVer || sendBaseIdx >= segments.length || teardownStarted) continue;
      recorder.timeoutCount++;
      const prevCwnd = cwndMss;
      ssthreshMss = Math.max(2, Math.floor(cwndMss / 2));
      cwndMss = 1;
      congestionPhase = 'LOSS_RECOVERY';
      rttCount++;
      rttRefTime = t;
      pushCwndPoint(t, `TIMEOUT on seg #${sendBaseIdx}: ssthresh->${ssthreshMss}, cwnd->1`);

      recorder.recordEvent(
        {
          simTimeMs: t,
          eventType: 'TIMEOUT',
          segmentIndex: sendBaseIdx,
          seqNum: segSeqStart(sendBaseIdx),
          tcpFlags: 'TIMER',
          checksumHex: '—',
          checksumValid: true,
          rwnd: advertisedRwndBytes,
          cwnd: cwndMss,
          ssthresh: ssthreshMss,
          notes: `TCP TIMEOUT on seg #${sendBaseIdx}! ssthresh halved (${Math.floor(prevCwnd / 2)} -> ${ssthreshMss} MSS), cwnd reset ${prevCwnd.toFixed(2)} -> 1.00 MSS.`,
        },
        makeSnapshot(`TIMEOUT on seg #${sendBaseIdx}! ssthresh=${ssthreshMss} MSS, cwnd reset to 1 MSS.`)
      );

      startDataTimer(t);
      congestionPhase = 'SLOW_START';
      // Retransmit oldest unacknowledged segment
      sendDataSegment(sendBaseIdx, t + 2, true);
      nextSegIdx = Math.max(nextSegIdx, sendBaseIdx + 1);
      if (!appDrainScheduled && (config.constrainedReceiver || rcvBufferCapSegs <= 3)) {
        appDrainScheduled = true;
        queue.push(t + appReadIntervalMs, { type: 'APP_READ_TICK' });
      }
      continue;
    }

    if (ev.type === 'FIN_ARRIVE') {
      if (ev.from === 'CLIENT') {
        tcpState = 'CLOSE_WAIT';
        const finAck = (ev.flight.header.seqNum ?? 0) + 1;
        sendControl(
          'ACK',
          'CONTROL',
          'ACK',
          SERVER_ISN + 1,
          finAck,
          advertisedRwndBytes,
          t + 2,
          `ACK (FIN)`,
          `Server acknowledged client FIN (Ack=${finAck}).`
        );
        const srvFinFlight = sendControl(
          'FIN-ACK',
          'CONTROL',
          'FIN-ACK',
          SERVER_ISN + 1,
          finAck,
          advertisedRwndBytes,
          t + 6,
          `FIN-ACK`,
          `Server sends its own FIN-ACK to close connection.`
        );
        queue.push(srvFinFlight.arriveTimeMs, { type: 'FIN_ACK_ARRIVE', from: 'SERVER', flight: srvFinFlight });
      }
      continue;
    }

    if (ev.type === 'FIN_ACK_ARRIVE') {
      tcpState = 'TIME_WAIT';
      const finAck = (ev.flight.header.seqNum ?? 0) + 1;
      const finalAck = sendControl(
        'ACK',
        'DATA',
        'ACK',
        CLIENT_ISN + 2 + originalBytes.length,
        finAck,
        advertisedRwndBytes,
        t + 2,
        `FINAL ACK`,
        `Client sends final ACK. Connection transitioning TIME_WAIT -> CLOSED.`
      );
      lastTimeMs = Math.max(lastTimeMs, finalAck.arriveTimeMs);
      tcpState = 'CLOSED';
      teardownComplete = true;
      recorder.recordEvent(
        {
          simTimeMs: finalAck.arriveTimeMs + 2,
          eventType: 'REASSEMBLE',
          tcpFlags: 'CLOSED',
          rwnd: advertisedRwndBytes,
          cwnd: Number(cwndMss.toFixed(2)),
          ssthresh: ssthreshMss,
          notes: `TCP connection CLOSED cleanly. Reassembled ${recorder.deliveredPayloads.size}/${segments.length} segments (${originalBytes.length} bytes).`,
        },
        makeSnapshot(`TCP connection CLOSED cleanly! All ${recorder.deliveredPayloads.size}/${segments.length} segments reassembled.`)
      );
      break;
    }
  }

  // Ensure reassemble event if terminated before FIN
  if (!teardownComplete) {
    recorder.recordEvent(
      {
        simTimeMs: lastTimeMs + 4,
        eventType: 'REASSEMBLE',
        tcpFlags: tcpState,
        rwnd: advertisedRwndBytes,
        cwnd: Number(cwndMss.toFixed(2)),
        ssthresh: ssthreshMss,
        notes: `TCP simulation ended at state ${tcpState}: ${recorder.deliveredPayloads.size}/${segments.length} segments delivered.`,
      },
      makeSnapshot(`TCP ended (${recorder.deliveredPayloads.size}/${segments.length} segments delivered).`)
    );
  }

  return recorder.finalize(lastTimeMs + 4);
}
