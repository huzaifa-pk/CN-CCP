import type { DeliveryStatus, ProtocolId, SavedRunRecord, SimulationResult } from '../engine/types.ts';
import { isNeonConfigured, neonClient } from './neon.ts';

const LOCAL_STORAGE_KEY = 'netproto_lab_saved_runs_v1';

function readLocalRuns(): SavedRunRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedRunRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalRuns(runs: SavedRunRecord[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(runs.slice(0, 50)));
  } catch {
    // ignore storage quota errors
  }
}

export function resultToSavedRecord(
  result: SimulationResult,
  runLabel: string,
  source: 'neon' | 'local'
): SavedRunRecord {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    runLabel,
    protocol: result.config.protocol,
    payloadBytes: result.metrics.payloadBytes,
    segmentSizeBytes: result.metrics.segmentSizeBytes,
    totalSegments: result.metrics.totalSegments,
    sourcePort: result.config.sourcePort,
    destinationPort: result.config.destinationPort,
    windowSize: result.config.windowSize,
    receiverBufferCapacity: result.config.receiverBufferCapacity,
    packetLossRate: result.config.packetLossRate,
    ackLossRate: result.config.ackLossRate,
    corruptionRate: result.config.corruptionRate,
    propagationDelayMs: result.config.propagationDelayMs,
    randomSeed: result.config.randomSeed,
    deliveryStatus: result.metrics.deliveryStatus,
    deliveredSegments: result.metrics.deliveredSegments,
    deliveryRatioPct: result.metrics.deliveryRatioPct,
    totalTransmissions: result.metrics.totalTransmissions,
    retransmissionCount: result.metrics.retransmissionCount,
    completionTimeMs: result.metrics.completionTimeMs,
    throughputBps: result.metrics.throughputBps,
    effectiveLossRate: result.metrics.effectiveLossRatePct,
    reassembledOutput: result.reassembledOutput.slice(0, 2000),
    source,
  };
}

export async function loadSavedRuns(): Promise<SavedRunRecord[]> {
  if (isNeonConfigured && neonClient) {
    try {
      const { data, error } = await neonClient
        .from('simulation_runs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) {
        console.warn('Neon loadSavedRuns error:', error);
      } else if (data) {
        return data.map((row: Record<string, unknown>) => {
          const totalSegs = Number(row.total_segments) || 1;
          const delSegs = Number(row.delivered_segments) || 0;
          return {
            id: String(row.id),
            createdAt: String(row.created_at),
            runLabel: String(row.run_label),
            protocol: row.protocol as ProtocolId,
            payloadBytes: Number(row.payload_bytes),
            segmentSizeBytes: Number(row.segment_size_bytes),
            totalSegments: totalSegs,
            sourcePort: Number(row.source_port),
            destinationPort: Number(row.destination_port),
            windowSize: Number(row.window_size ?? 4),
            receiverBufferCapacity: Number(row.receiver_buffer_capacity ?? 8),
            packetLossRate: Number(row.packet_loss_rate),
            ackLossRate: Number(row.ack_loss_rate),
            corruptionRate: Number(row.corruption_rate),
            propagationDelayMs: Number(row.propagation_delay_ms),
            randomSeed: Number(row.random_seed),
            deliveryStatus: row.delivery_status as DeliveryStatus,
            deliveredSegments: delSegs,
            deliveryRatioPct: Number(((delSegs / totalSegs) * 100).toFixed(2)),
            totalTransmissions: totalSegs + Number(row.retransmission_count ?? 0),
            retransmissionCount: Number(row.retransmission_count ?? 0),
            completionTimeMs: Number(row.completion_time_ms),
            throughputBps: Number(row.throughput_bps),
            effectiveLossRate: Number(row.effective_loss_rate),
            reassembledOutput: String(row.reassembled_output ?? ''),
            source: 'neon',
          };
        });
      }
    } catch (err) {
      console.warn('Neon loadSavedRuns failed, falling back to localStorage:', err);
    }
  }
  return readLocalRuns();
}

export async function saveSimulationRun(
  result: SimulationResult,
  runLabel: string
): Promise<SavedRunRecord> {
  if (isNeonConfigured && neonClient) {
    try {
      const { data: runRow, error: runErr } = await neonClient
        .from('simulation_runs')
        .insert({
          run_label: runLabel,
          protocol: result.config.protocol,
          payload_bytes: result.metrics.payloadBytes,
          segment_size_bytes: result.metrics.segmentSizeBytes,
          total_segments: result.metrics.totalSegments,
          source_port: result.config.sourcePort,
          destination_port: result.config.destinationPort,
          window_size: result.config.windowSize,
          receiver_buffer_capacity: result.config.receiverBufferCapacity,
          packet_loss_rate: result.config.packetLossRate,
          ack_loss_rate: result.config.ackLossRate,
          corruption_rate: result.config.corruptionRate,
          propagation_delay_ms: result.config.propagationDelayMs,
          random_seed: result.config.randomSeed,
          delivery_status: result.metrics.deliveryStatus,
          delivered_segments: result.metrics.deliveredSegments,
          retransmission_count: result.metrics.retransmissionCount,
          completion_time_ms: result.metrics.completionTimeMs,
          throughput_bps: result.metrics.throughputBps,
          effective_loss_rate: result.metrics.effectiveLossRatePct,
          reassembled_output: result.reassembledOutput.slice(0, 5000),
        })
        .select('*')
        .single();

      if (runErr) {
        console.warn('Neon saveSimulationRun insert error:', runErr);
      } else if (runRow) {
        const row = runRow as Record<string, unknown>;
        // Insert packet events in batches of 200 matching exact Neon schema
        const runId = String(row.id);
        const eventRows = result.events.slice(0, 600).map((e) => ({
          run_id: runId,
          sim_time_ms: e.simTimeMs,
          event_type: e.eventType,
          segment_index: e.segmentIndex,
          seq_num: e.seqNum,
          ack_num: e.ackNum,
          tcp_flags: e.tcpFlags || null,
          checksum_hex: e.checksumHex,
          checksum_valid: e.checksumValid,
          rwnd: e.rwnd,
          cwnd: e.cwnd,
          ssthresh: e.ssthresh,
          notes: e.notes,
        }));

        for (let i = 0; i < eventRows.length; i += 200) {
          const { error: evErr } = await neonClient
            .from('packet_events')
            .insert(eventRows.slice(i, i + 200));
          if (evErr) {
            console.warn('Neon packet_events batch insert error:', evErr);
          }
        }

        const saved = resultToSavedRecord(result, runLabel, 'neon');
        saved.id = runId;
        saved.createdAt = String(row.created_at);
        return saved;
      }
    } catch (err) {
      console.warn('Neon saveSimulationRun failed, falling back to localStorage:', err);
    }
  }

  const record = resultToSavedRecord(result, runLabel, 'local');
  const existing = readLocalRuns();
  writeLocalRuns([record, ...existing]);
  return record;
}

export async function deleteSavedRun(record: SavedRunRecord): Promise<void> {
  if (record.source === 'neon' && isNeonConfigured && neonClient) {
    try {
      const { error } = await neonClient.from('simulation_runs').delete().eq('id', record.id);
      if (error) {
        console.warn('Neon deleteSavedRun error:', error);
      } else {
        return;
      }
    } catch (err) {
      console.warn('Neon deleteSavedRun failed, falling back to localStorage:', err);
    }
  }
  const next = readLocalRuns().filter((r) => r.id !== record.id);
  writeLocalRuns(next);
}
