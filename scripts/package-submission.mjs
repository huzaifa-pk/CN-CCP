import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT_DIR = process.cwd();
const OUT_DIR = path.join(ROOT_DIR, 'submission');
const OUT_FILE = path.join(OUT_DIR, 'CN-CCP_Submission_Package.zip');

// Explicit allowlist of source files and directories for the clean submission package.
const INCLUDE_DIRS = ['src', 'public', 'neon', 'scripts', 'submission'];
const INCLUDE_FILES = [
  'index.html',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'tsconfig.app.json',
  'tsconfig.node.json',
  'vite.config.ts',
  '.env.example',
  '.gitignore',
  'README.md',
];

const EXCLUDED_DIRS = new Set(['node_modules', '.git', 'dist', 'dist-ssr']);
const EXCLUDED_FILES = new Set(['.env', '.env.local']);

// Precompute CRC-32 lookup table (IEEE 802.3 polynomial)
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosDateTime(date) {
  const year = Math.max(1980, date.getFullYear());
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  return { dosDate, dosTime };
}

function shouldExcludeFile(relPosix) {
  const base = path.posix.basename(relPosix);
  if (EXCLUDED_FILES.has(base)) return true;
  if (base.endsWith('.local')) return true;
  if (base.endsWith('.zip')) return true;
  return false;
}

function collectFiles() {
  const entries = [];

  for (const relFile of INCLUDE_FILES) {
    const abs = path.join(ROOT_DIR, relFile);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile() && !shouldExcludeFile(relFile)) {
      entries.push({ abs, rel: relFile.replace(/\\/g, '/') });
    }
  }

  function walk(dirAbs, dirRel) {
    const items = fs.readdirSync(dirAbs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const item of items) {
      if (item.isDirectory()) {
        if (EXCLUDED_DIRS.has(item.name)) continue;
        walk(path.join(dirAbs, item.name), `${dirRel}/${item.name}`);
      } else if (item.isFile()) {
        const rel = `${dirRel}/${item.name}`;
        if (shouldExcludeFile(rel)) continue;
        entries.push({ abs: path.join(dirAbs, item.name), rel });
      }
    }
  }

  for (const dir of INCLUDE_DIRS) {
    const abs = path.join(ROOT_DIR, dir);
    if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) {
      walk(abs, dir);
    }
  }

  return entries.sort((a, b) => a.rel.localeCompare(b.rel));
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const data = fs.readFileSync(entry.abs);
    const stat = fs.statSync(entry.abs);
    const { dosDate, dosTime } = toDosDateTime(stat.mtime);
    const nameBuf = Buffer.from(entry.rel, 'utf8');
    const checksum = crc32(data);
    const compressed = zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = compressed.length < data.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? compressed : data;

    // Local file header (30 bytes + filename)
    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4); // version needed to extract (2.0)
    localHdr.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHdr.writeUInt16LE(method, 8);
    localHdr.writeUInt16LE(dosTime, 10);
    localHdr.writeUInt16LE(dosDate, 12);
    localHdr.writeUInt32LE(checksum, 14);
    localHdr.writeUInt32LE(payload.length, 18);
    localHdr.writeUInt32LE(data.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28); // extra field length

    localParts.push(localHdr, nameBuf, payload);

    // Central directory header (46 bytes + filename)
    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE(20, 4); // version made by
    centralHdr.writeUInt16LE(20, 6); // version needed
    centralHdr.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHdr.writeUInt16LE(method, 10);
    centralHdr.writeUInt16LE(dosTime, 12);
    centralHdr.writeUInt16LE(dosDate, 14);
    centralHdr.writeUInt32LE(checksum, 16);
    centralHdr.writeUInt32LE(payload.length, 20);
    centralHdr.writeUInt32LE(data.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt16LE(0, 30); // extra length
    centralHdr.writeUInt16LE(0, 32); // comment length
    centralHdr.writeUInt16LE(0, 34); // disk number start
    centralHdr.writeUInt16LE(0, 36); // internal attrs
    centralHdr.writeUInt32LE(0, 38); // external attrs
    centralHdr.writeUInt32LE(offset, 42); // relative offset of local header

    centralParts.push(centralHdr, nameBuf);
    offset += localHdr.length + nameBuf.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const entries = collectFiles();
const zipBuffer = buildZip(entries);
fs.writeFileSync(OUT_FILE, zipBuffer);

console.log(`Created ${path.relative(ROOT_DIR, OUT_FILE).replace(/\\/g, '/')}`);
console.log(`Entries: ${entries.length}`);
console.log(`Size: ${(zipBuffer.length / 1024).toFixed(2)} KB`);
