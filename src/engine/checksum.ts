import { SeededPRNG } from './prng.ts';

export interface ChecksumWordStep {
  wordIndex: number;
  bytePair: string;
  wordHex: string;
  runningSumHex: string;
  carryWrapped: boolean;
}

export interface ChecksumBreakdown {
  words: ChecksumWordStep[];
  rawSumHex: string;
  foldedSumHex: string;
  checksum: number;
  checksumHex: string;
  verificationSumHex: string;
  valid: boolean;
}

export function formatChecksumHex(value: number): string {
  return `0x${(value & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`;
}

/**
 * Computes standard RFC 1071 16-bit 1's-complement Internet Checksum.
 */
export function computeChecksum16(bytes: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 2) {
    const hi = bytes[i];
    const lo = i + 1 < bytes.length ? bytes[i + 1] : 0;
    sum += (hi << 8) | lo;
    while (sum > 0xffff) {
      sum = (sum & 0xffff) + (sum >>> 16);
    }
  }
  return (~sum) & 0xffff;
}

/**
 * Computes a checksum covering a pseudo-header (ports + length + seq/ack) + payload bytes.
 */
export function computeSegmentChecksum(
  srcPort: number,
  dstPort: number,
  seqOrId: number,
  payloadBytes: Uint8Array
): number {
  const headerLen = 8;
  const combined = new Uint8Array(headerLen + payloadBytes.length);
  combined[0] = (srcPort >>> 8) & 0xff;
  combined[1] = srcPort & 0xff;
  combined[2] = (dstPort >>> 8) & 0xff;
  combined[3] = dstPort & 0xff;
  combined[4] = (payloadBytes.length >>> 8) & 0xff;
  combined[5] = payloadBytes.length & 0xff;
  combined[6] = (seqOrId >>> 8) & 0xff;
  combined[7] = seqOrId & 0xff;
  combined.set(payloadBytes, headerLen);
  return computeChecksum16(combined);
}

/**
 * Produces step-by-step 16-bit 1's-complement checksum math for educational inspection.
 */
export function computeChecksumSteps(bytes: Uint8Array): ChecksumBreakdown {
  const words: ChecksumWordStep[] = [];
  let sum = 0;
  let rawSum = 0;

  for (let i = 0; i < bytes.length; i += 2) {
    const hi = bytes[i];
    const lo = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const word = (hi << 8) | lo;
    rawSum += word;
    sum += word;
    let carryWrapped = false;
    while (sum > 0xffff) {
      sum = (sum & 0xffff) + (sum >>> 16);
      carryWrapped = true;
    }
    words.push({
      wordIndex: i / 2,
      bytePair: `${hi.toString(16).toUpperCase().padStart(2, '0')} ${lo.toString(16).toUpperCase().padStart(2, '0')}`,
      wordHex: formatChecksumHex(word),
      runningSumHex: formatChecksumHex(sum),
      carryWrapped,
    });
  }

  const checksum = (~sum) & 0xffff;
  let verify = sum + checksum;
  while (verify > 0xffff) {
    verify = (verify & 0xffff) + (verify >>> 16);
  }

  return {
    words,
    rawSumHex: `0x${rawSum.toString(16).toUpperCase()}`,
    foldedSumHex: formatChecksumHex(sum),
    checksum,
    checksumHex: formatChecksumHex(checksum),
    verificationSumHex: formatChecksumHex(verify),
    valid: verify === 0xffff,
  };
}

/**
 * Deterministically flips at least one bit in a copy of payload bytes so
 * receiver-side 16-bit checksum recalculation produces an authentic mismatch.
 */
export function corruptPayloadBytes(bytes: Uint8Array, rng: SeededPRNG): Uint8Array {
  if (bytes.length === 0) {
    return new Uint8Array([0xff]);
  }
  const copy = new Uint8Array(bytes);
  const byteIndex = rng.nextInt(0, copy.length - 1);
  const bitIndex = rng.nextInt(0, 7);
  copy[byteIndex] = copy[byteIndex] ^ (1 << bitIndex);
  return copy;
}
