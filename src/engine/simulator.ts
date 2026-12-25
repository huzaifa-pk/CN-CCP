import { simulatePipelining } from './pipelining.ts';
import { simulateRdt } from './rdt.ts';
import { simulateTcp } from './tcp.ts';
import { simulateUdp } from './udp.ts';
import type { ProtocolId, SimulationConfig, SimulationResult } from './types.ts';

export const BENCHMARK_PROTOCOLS: ProtocolId[] = ['RDT_3_0', 'GBN', 'SR', 'TCP'];

/**
 * Pure deterministic simulation dispatcher (NFR-03, NFR-05).
 */
export function runSimulation(config: SimulationConfig): SimulationResult {
  switch (config.protocol) {
    case 'UDP':
      return simulateUdp(config);
    case 'RDT_1_0':
    case 'RDT_2_0':
    case 'RDT_2_1':
    case 'RDT_2_2':
    case 'RDT_3_0':
      return simulateRdt(config);
    case 'GBN':
    case 'SR':
      return simulatePipelining(config);
    case 'TCP':
      return simulateTcp(config);
    default: {
      const exhaustive: never = config.protocol;
      throw new Error(`Unsupported protocol: ${String(exhaustive)}`);
    }
  }
}

/**
 * Runs multiple protocols under identical channel settings and seed for comparison.
 */
export function runComparisonBatch(
  baseConfig: SimulationConfig,
  protocols: ProtocolId[] = BENCHMARK_PROTOCOLS
): SimulationResult[] {
  return protocols.map((protocol) => runSimulation({ ...baseConfig, protocol }));
}

export * from './types.ts';
export * from './prng.ts';
export * from './checksum.ts';
export * from './segmentation.ts';
export * from './channel.ts';
