import { computeSegmentChecksum, formatChecksumHex } from './checksum.ts';
import type { SegmentChunk, SimulationConfig, SocketDelivery } from './types.ts';

export const SOCKET_REGISTRY: ReadonlyArray<{
  dstPort: number;
  srcPort: number;
  name: string;
  role: string;
}> = [
  { dstPort: 8080, srcPort: 51080, name: 'Web Handler', role: 'HTTP/REST Application' },
  { dstPort: 9090, srcPort: 51090, name: 'File Writer', role: 'Stream Storage Daemon' },
  { dstPort: 53, srcPort: 51053, name: 'DNS Resolver', role: 'Name Lookup Service' },
];

export function resolveSocketName(port: number): string {
  switch (port) {
    case 8080:
      return 'Web Handler';
    case 9090:
      return 'File Writer';
    case 53:
      return 'DNS Resolver';
    case 80:
      return 'HTTP Server';
    case 443:
      return 'HTTPS Server';
    case 22:
      return 'SSH Service';
    default:
      return `Port ${port} App Socket`;
  }
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: false });

export function encodeText(text: string): Uint8Array {
  return textEncoder.encode(text);
}

export function decodeBytes(bytes: Uint8Array): string {
  return textDecoder.decode(bytes);
}

/**
 * Generates deterministic, human-readable simulated file content of exact byte length.
 */
export function generateSimulatedFilePayload(byteLength: number): string {
  const target = Math.max(1, Math.floor(byteLength));
  const lines: string[] = [];
  let currentBytes = 0;
  let block = 1;

  while (currentBytes < target) {
    const line = `[REC-${String(block).padStart(3, '0')}] NET_TELEMETRY seq=${block} status=OK payload=CN_LAB_STREAM;\n`;
    lines.push(line);
    currentBytes += line.length;
    block++;
  }

  return lines.join('').slice(0, target);
}

export function resolvePayloadText(config: SimulationConfig): string {
  if (config.payloadMode === 'FILE') {
    return generateSimulatedFilePayload(config.fileSizeBytes);
  }
  const trimmed = config.messageText;
  return trimmed.length > 0 ? trimmed : 'Hello Transport Layer Simulator!';
}

/**
 * Slices the application payload into numbered transport-layer segments,
 * attaches Source/Destination Ports (with optional multi-socket multiplexing),
 * and calculates authentic 16-bit 1's-complement checksums.
 */
export function segmentPayload(config: SimulationConfig): {
  originalText: string;
  originalBytes: Uint8Array;
  segments: SegmentChunk[];
} {
  const originalText = resolvePayloadText(config);
  const originalBytes = encodeText(originalText);
  const mss = Math.max(8, Math.min(512, Math.floor(config.segmentSizeBytes)));
  const segments: SegmentChunk[] = [];

  for (let offset = 0, index = 0; offset < originalBytes.length; offset += mss, index++) {
    const end = Math.min(offset + mss, originalBytes.length);
    const payloadBytes = originalBytes.slice(offset, end);
    const payloadText = decodeBytes(payloadBytes);

    let srcPort = config.sourcePort;
    let dstPort = config.destinationPort;

    if (config.multiSocketDemo) {
      const socket = SOCKET_REGISTRY[index % SOCKET_REGISTRY.length];
      srcPort = socket.srcPort;
      dstPort = socket.dstPort;
    }

    const checksum = computeSegmentChecksum(srcPort, dstPort, index, payloadBytes);
    segments.push({
      index,
      payloadOffset: offset,
      payloadLength: payloadBytes.length,
      payloadBytes,
      payloadText,
      srcPort,
      dstPort,
      socketName: resolveSocketName(dstPort),
      udpLength: 8 + payloadBytes.length,
      checksum,
      checksumHex: formatChecksumHex(checksum),
    });
  }

  return { originalText, originalBytes, segments };
}

/**
 * Demultiplexes delivered segments into their destination application sockets
 * and reassembles original ordered payloads per socket plus combined output.
 */
export function demultiplexAndReassemble(
  segments: SegmentChunk[],
  deliveredPayloads: Map<number, { bytes: Uint8Array; corrupted: boolean }>
): {
  socketDeliveries: SocketDelivery[];
  reassembledOutput: string;
  integrityMatch: boolean;
} {
  const grouped = new Map<number, SegmentChunk[]>();
  for (const seg of segments) {
    const list = grouped.get(seg.dstPort) ?? [];
    list.push(seg);
    grouped.set(seg.dstPort, list);
  }

  const socketDeliveries: SocketDelivery[] = [];
  for (const [port, segs] of grouped.entries()) {
    segs.sort((a, b) => a.index - b.index);
    const expectedParts: number[] = [];
    const receivedParts: number[] = [];
    const deliveredIndices: number[] = [];
    let corruptedCount = 0;

    for (const seg of segs) {
      expectedParts.push(...seg.payloadBytes);
      const entry = deliveredPayloads.get(seg.index);
      if (entry) {
        deliveredIndices.push(seg.index);
        receivedParts.push(...entry.bytes);
        if (entry.corrupted) corruptedCount++;
      }
    }

    const expectedBytes = expectedParts.length;
    const bytesDelivered = receivedParts.length;
    const expectedText = decodeBytes(new Uint8Array(expectedParts));
    const reassembledText = decodeBytes(new Uint8Array(receivedParts));

    socketDeliveries.push({
      port,
      socketName: resolveSocketName(port),
      segmentIndices: deliveredIndices,
      bytesDelivered,
      expectedBytes,
      reassembledText,
      expectedText,
      complete: deliveredIndices.length === segs.length && corruptedCount === 0,
      corruptedCount,
    });
  }

  // Combined reassembly ordered by segment index
  const combinedBytes: number[] = [];
  const originalCombinedBytes: number[] = [];
  let allClean = true;
  for (const seg of segments) {
    originalCombinedBytes.push(...seg.payloadBytes);
    const entry = deliveredPayloads.get(seg.index);
    if (entry) {
      combinedBytes.push(...entry.bytes);
      if (entry.corrupted) allClean = false;
    } else {
      allClean = false;
    }
  }

  const reassembledOutput = decodeBytes(new Uint8Array(combinedBytes));
  const originalText = decodeBytes(new Uint8Array(originalCombinedBytes));

  return {
    socketDeliveries,
    reassembledOutput,
    integrityMatch: allClean && reassembledOutput === originalText,
  };
}
