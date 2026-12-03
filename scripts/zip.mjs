// Minimal ZIP writer (deflate, no external tool), so packaging behaves the same on Windows, macOS
// and Linux. We first relied on `tar -a`, but in Git Bash `tar` is GNU tar, which treats "C:" as
// a remote host and fails (docs/ISSUES_LOG.md I-10).
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateRawSync } from 'node:zlib';

/** entries: [{ name: 'folder/file.txt' (forward slashes), data: Buffer }] */
export function writeZip(path, entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const deflated = deflateRawSync(data);
    const stored = deflated.length >= data.length; // keep incompressible files (PNG, PDF) as-is
    const body = stored ? data : deflated;
    const crc = crc32(data);
    const common = (b, at) => {
      b.writeUInt16LE(20, at);            // version needed
      b.writeUInt16LE(0x0800, at + 2);    // flags: UTF-8 names
      b.writeUInt16LE(stored ? 0 : 8, at + 4);
      b.writeUInt16LE(0, at + 6);         // time
      b.writeUInt16LE(0x21, at + 8);      // date 1980-01-01
      b.writeUInt32LE(crc, at + 10);
      b.writeUInt32LE(body.length, at + 14);
      b.writeUInt32LE(data.length, at + 18);
      b.writeUInt16LE(nameBuf.length, at + 22);
      b.writeUInt16LE(0, at + 24);        // extra length
    };
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    common(local, 4);
    locals.push(local, nameBuf, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);         // version made by
    common(central, 6);
    central.writeUInt16LE(0, 32);         // comment length
    central.writeUInt16LE(0, 34);         // disk
    central.writeUInt16LE(0, 36);         // internal attrs
    central.writeUInt32LE(0, 38);         // external attrs
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + body.length;
  }
  const centralSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  writeFileSync(path, Buffer.concat([...locals, ...centrals, end]));
}

export const fileEntry = (name, path) => ({ name, data: readFileSync(path) });
