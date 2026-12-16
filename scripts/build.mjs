import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const EXTENSIONS_DIR = path.join(ROOT, 'extensions');
const SHARED_DIR = path.join(ROOT, 'shared');
const DIST_DIR = path.join(ROOT, 'dist');

const EXCLUDED_NAMES = new Set(['test', 'firefox.json', '.DS_Store', 'Thumbs.db']);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function getDosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function walkFiles(dir, baseDir = dir) {
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    if (EXCLUDED_NAMES.has(entry.name)) {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, baseDir));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, fullPath).split(path.sep).join('/');
      results.push({ fullPath, relPath: rel });
    }
  }
  return results;
}

/**
 * Pure Node ZIP archive builder. Guarantees forward-slash entry paths.
 * @param {string} sourceDir
 * @param {string} outZipPath
 */
function createZipFromDir(sourceDir, outZipPath) {
  const files = walkFiles(sourceDir);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const raw = fs.readFileSync(file.fullPath);
    const stat = fs.statSync(file.fullPath);
    const { dosTime, dosDate } = getDosDateTime(stat.mtime);
    const crc = crc32(raw);
    const deflated = zlib.deflateRawSync(raw, { level: 9 });
    const useDeflate = deflated.length < raw.length;
    const payload = useDeflate ? deflated : raw;
    const method = useDeflate ? 8 : 0;
    const nameBuf = Buffer.from(file.relPath, 'utf8');

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralBuffer = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.writeFileSync(outZipPath, Buffer.concat([...localParts, centralBuffer, eocd]));
}

function copyFilteredDir(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (EXCLUDED_NAMES.has(entry.name)) {
      continue;
    }
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyFilteredDir(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function buildExtension(extName, shouldZip) {
  const extDir = path.join(EXTENSIONS_DIR, extName);
  const manifestPath = path.join(extDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return;
  }

  const baseManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const firefoxMetaPath = path.join(extDir, 'firefox.json');
  const firefoxMeta = fs.existsSync(firefoxMetaPath)
    ? JSON.parse(fs.readFileSync(firefoxMetaPath, 'utf8'))
    : null;

  const chromeOut = path.join(DIST_DIR, extName, 'chrome');
  const firefoxOut = path.join(DIST_DIR, extName, 'firefox');

  fs.rmSync(path.join(DIST_DIR, extName), { recursive: true, force: true });

  // Chrome / Edge target
  copyFilteredDir(extDir, chromeOut);
  if (fs.existsSync(SHARED_DIR)) {
    copyFilteredDir(SHARED_DIR, path.join(chromeOut, 'shared'));
  }
  fs.writeFileSync(path.join(chromeOut, 'manifest.json'), JSON.stringify(baseManifest, null, 2) + '\n');

  // Firefox AMO target
  copyFilteredDir(extDir, firefoxOut);
  if (fs.existsSync(SHARED_DIR)) {
    copyFilteredDir(SHARED_DIR, path.join(firefoxOut, 'shared'));
  }
  const firefoxManifest = structuredClone(baseManifest);
  if (firefoxMeta) {
    firefoxManifest.browser_specific_settings = Object.assign(
      {},
      firefoxManifest.browser_specific_settings || {},
      firefoxMeta
    );
  }
  fs.writeFileSync(path.join(firefoxOut, 'manifest.json'), JSON.stringify(firefoxManifest, null, 2) + '\n');

  if (shouldZip) {
    const chromeZip = path.join(DIST_DIR, `${extName}-chrome-edge.zip`);
    const firefoxZip = path.join(DIST_DIR, `${extName}-firefox.zip`);
    createZipFromDir(chromeOut, chromeZip);
    createZipFromDir(firefoxOut, firefoxZip);
    console.log(`Built & zipped ${extName}:`);
    console.log(`  Chrome/Edge unpacked: ${chromeOut}`);
    console.log(`  Chrome/Edge zip:      ${chromeZip}`);
    console.log(`  Firefox unpacked:     ${firefoxOut}`);
    console.log(`  Firefox zip:          ${firefoxZip}`);
  } else {
    console.log(`Built ${extName} (unpacked Chrome/Edge & Firefox in dist/${extName})`);
  }
}

function main() {
  const shouldZip = process.argv.includes('--zip');
  fs.mkdirSync(DIST_DIR, { recursive: true });

  if (!fs.existsSync(EXTENSIONS_DIR)) {
    console.error('No extensions directory found.');
    process.exit(1);
  }

  const dirs = fs
    .readdirSync(EXTENSIONS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  for (const dirName of dirs) {
    buildExtension(dirName, shouldZip);
  }
}

main();
