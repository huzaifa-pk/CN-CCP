import type { SimulationResult } from '../../engine/types.ts';

export interface ProtocolPhase {
  id: string;
  index: number;
  title: string;
  description: string;
  startTimeMs: number;
  endTimeMs: number;
  completed: boolean;
  active: boolean;
}

export function deriveProtocolPhases(result: SimulationResult, currentTimeMs: number): ProtocolPhase[] {
  const { events, config } = result;
  const total = Math.max(1, result.metrics.completionTimeMs);

  const findFirst = (predicate: (e: (typeof events)[number]) => boolean): number | null => {
    const found = events.find(predicate);
    return found ? found.simTimeMs : null;
  };
  const findLast = (predicate: (e: (typeof events)[number]) => boolean): number | null => {
    for (let i = events.length - 1; i >= 0; i--) {
      if (predicate(events[i])) return events[i].simTimeMs;
    }
    return null;
  };

  const synStart = findFirst((e) => e.tcpFlags.includes('SYN'));
  const firstData = findFirst((e) => e.eventType === 'SEND' && e.segmentIndex !== null);
  const firstFault = findFirst(
    (e) =>
      e.eventType === 'DROP_LOSS' ||
      e.eventType === 'DROP_CORRUPT' ||
      e.eventType === 'DROP_BUFFER_FULL' ||
      e.eventType === 'TIMEOUT' ||
      e.eventType === 'RETRANSMIT'
  );
  const lastFault = findLast(
    (e) =>
      e.eventType === 'TIMEOUT' ||
      e.eventType === 'RETRANSMIT' ||
      e.eventType === 'DROP_LOSS' ||
      e.eventType === 'DROP_CORRUPT'
  );
  const finStart = findFirst((e) => e.tcpFlags.includes('FIN'));
  const reassembleAt = findFirst((e) => e.eventType === 'REASSEMBLE');

  const raw: Omit<ProtocolPhase, 'completed' | 'active' | 'index'>[] = [];

  if (config.protocol === 'TCP' && synStart !== null) {
    raw.push({
      id: 'handshake',
      title: 'Connection Setup (SYN)',
      description: '3-way handshake exchanges SYN, SYN-ACK, and ACK to synchronize sequence numbers.',
      startTimeMs: synStart,
      endTimeMs: Math.max(synStart, (firstData ?? total * 0.2) - 0.1),
    });
  }

  raw.push({
    id: 'segmentation',
    title: 'Segmentation & Framing',
    description: `Application payload (${result.originalPayloadBytes} B) split into ${result.segments.length} segments of MSS ${config.segmentSizeBytes} B with ports & RFC 1071 checksums.`,
    startTimeMs: config.protocol === 'TCP' && firstData !== null ? firstData : 0,
    endTimeMs: firstData ?? 0,
  });

  raw.push({
    id: 'transfer',
    title:
      config.protocol === 'GBN' || config.protocol === 'SR' || config.protocol === 'TCP'
        ? 'Windowed Transmission'
        : 'Sequential Transmission',
    description:
      config.protocol === 'UDP'
        ? 'Connectionless best-effort datagrams transmitted single-pass without ACKs.'
        : `Segments traverse the simulated link with ${config.propagationDelayMs} ms propagation delay.`,
    startTimeMs: firstData ?? 0,
    endTimeMs: firstFault ?? finStart ?? reassembleAt ?? total,
  });

  if (firstFault !== null) {
    raw.push({
      id: 'recovery',
      title: 'Loss & Corruption Recovery',
      description:
        config.protocol === 'UDP'
          ? 'Corrupted or lost datagrams are dropped silently at the receiver.'
          : 'Detects bit flips via checksum mismatch or timeouts and recovers per protocol rules.',
      startTimeMs: firstFault,
      endTimeMs: Math.max(firstFault, lastFault ?? total),
    });
  }

  raw.push({
    id: 'reassembly',
    title: config.protocol === 'TCP' ? 'Reassembly & FIN Teardown' : 'Reassembly & Delivery',
    description: result.metrics.integrityMatch
      ? 'All bytes delivered in order and reassembled cleanly at the destination socket.'
      : 'Destination socket delivers all valid received bytes (partial or corrupted output noted).',
    startTimeMs: finStart ?? reassembleAt ?? total * 0.9,
    endTimeMs: total,
  });

  return raw.map((p, idx) => {
    const completed = currentTimeMs >= p.endTimeMs - 0.01 && currentTimeMs > 0 && (idx < raw.length - 1 || currentTimeMs >= total - 0.05);
    const active =
      !completed &&
      currentTimeMs >= p.startTimeMs - 0.01 &&
      (idx === raw.length - 1 || currentTimeMs < raw[idx + 1].startTimeMs);
    return { ...p, index: idx + 1, completed, active };
  });
}
