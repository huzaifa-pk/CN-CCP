import type { SavedRunRecord, SimulationResult } from '../engine/types.ts';

function downloadBlob(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsv(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportRunAsJson(result: SimulationResult): void {
  const payload = {
    meta: {
      app: 'NetProto Lab — Transport Layer Protocol Simulator',
      exportedAt: new Date().toISOString(),
      protocol: result.config.protocol,
      seed: result.config.randomSeed,
    },
    config: result.config,
    metrics: result.metrics,
    socketDeliveries: result.socketDeliveries,
    cwndSeries: result.cwndSeries,
    events: result.events.map(({ header: _hdr, ...rest }) => rest),
  };
  downloadBlob(
    JSON.stringify(payload, null, 2),
    `netproto-${result.config.protocol.toLowerCase()}-seed${result.config.randomSeed}.json`,
    'application/json'
  );
}

export function exportEventsAsCsv(result: SimulationResult): void {
  const headers = [
    'EventID',
    'TimestampMs',
    'Protocol',
    'EventType',
    'SegmentIndex',
    'SeqNum',
    'AckNum',
    'Flags',
    'Checksum',
    'ChecksumValid',
    'RwndBytes',
    'CwndMSS',
    'SsthreshMSS',
    'Notes',
  ];
  const rows = result.events.map((e) =>
    [
      e.id,
      e.simTimeMs,
      e.protocol,
      e.eventType,
      e.segmentIndex ?? '',
      e.seqNum ?? '',
      e.ackNum ?? '',
      e.tcpFlags,
      e.checksumHex,
      e.checksumValid,
      e.rwnd ?? '',
      e.cwnd ?? '',
      e.ssthresh ?? '',
      e.notes,
    ]
      .map(escapeCsv)
      .join(',')
  );
  downloadBlob(
    [headers.join(','), ...rows].join('\n'),
    `netproto-events-${result.config.protocol.toLowerCase()}-seed${result.config.randomSeed}.csv`,
    'text/csv;charset=utf-8'
  );
}

export function exportComparisonAsCsv(runs: SavedRunRecord[]): void {
  const headers = [
    'Label',
    'Protocol',
    'Seed',
    'PayloadBytes',
    'MSSBytes',
    'TotalSegments',
    'WindowSize',
    'RcvBufferSegments',
    'PacketLossPct',
    'AckLossPct',
    'CorruptionPct',
    'DelayMs',
    'Status',
    'DeliveredSegments',
    'DeliveryRatioPct',
    'TotalTransmissions',
    'Retransmissions',
    'CompletionTimeMs',
    'ThroughputBps',
    'EffectiveLossPct',
    'StorageSource',
  ];
  const rows = runs.map((r) =>
    [
      r.runLabel,
      r.protocol,
      r.randomSeed,
      r.payloadBytes,
      r.segmentSizeBytes,
      r.totalSegments,
      r.windowSize,
      r.receiverBufferCapacity,
      r.packetLossRate,
      r.ackLossRate,
      r.corruptionRate,
      r.propagationDelayMs,
      r.deliveryStatus,
      r.deliveredSegments,
      r.deliveryRatioPct,
      r.totalTransmissions,
      r.retransmissionCount,
      r.completionTimeMs,
      r.throughputBps,
      r.effectiveLossRate,
      r.source,
    ]
      .map(escapeCsv)
      .join(',')
  );
  downloadBlob(
    [headers.join(','), ...rows].join('\n'),
    `netproto-comparison-matrix.csv`,
    'text/csv;charset=utf-8'
  );
}
