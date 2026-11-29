// Generates the app icons (PNG) with no dependencies: node tools/make-icons.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const BLUE = [45, 63, 224], WHITE = [255, 255, 255];

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

// The app's padlock (lockMark in app.js), in its 96x112 drawing units.
const inRound = (x, y, l, t, w, h, r) => {
  const dx = Math.max(Math.abs(x - l - w / 2) - (w / 2 - r), 0), dy = Math.max(Math.abs(y - t - h / 2) - (h / 2 - r), 0);
  return dx * dx + dy * dy <= r * r;
};
function inLock(x, y) {
  if (Math.hypot(x - 48, y - 74) <= 7 || inRound(x, y, 45, 76, 6, 16, 3)) return false; // keyhole
  if (inRound(x, y, 10, 50, 76, 58, 15)) return true;
  if (y <= 34) return Math.abs(Math.hypot(x - 48, y - 34) - 22) <= 5;
  return y <= 54 && Math.abs(Math.abs(x - 48) - 22) <= 5;
}

// Padlock centred on blue, `lockH` pixels tall, with 4x4 supersampling.
function makeIcon(size, { full, lockH }) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const c = size / 2, u = 101 / lockH;
  const inBg = (x, y) => {
    if (full) return true;
    const r = size * 0.22, hw = c;
    const dx = Math.max(Math.abs(x - c) - (hw - r), 0), dy = Math.max(Math.abs(y - c) - (hw - r), 0);
    return dx * dx + dy * dy <= r * r;
  };
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let acc = [0, 0, 0, 0];
      const S = 4;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const px = x + (sx + 0.5) / S, py = y + (sy + 0.5) / S;
        if (!inBg(px, py)) continue;
        const col = inLock(48 + (px - c) * u, 57.5 + (py - c) * u) ? WHITE : BLUE;
        acc[0] += col[0]; acc[1] += col[1]; acc[2] += col[2]; acc[3] += 255;
      }
      const n = S * S, o = y * (size * 4 + 1) + 1 + x * 4;
      const a = acc[3] / n;
      const k = acc[3] ? 255 / acc[3] : 0;
      raw[o] = Math.round(acc[0] * k); raw[o + 1] = Math.round(acc[1] * k); raw[o + 2] = Math.round(acc[2] * k); raw[o + 3] = Math.round(a);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = path.join(__dirname, '..', 'icons');
fs.mkdirSync(out, { recursive: true });
const icon = (size, full, scale = 1) => makeIcon(size, { full, lockH: size * 0.56 * scale });
fs.writeFileSync(path.join(out, 'icon-192.png'), icon(192, false));
fs.writeFileSync(path.join(out, 'icon-512.png'), icon(512, false));
fs.writeFileSync(path.join(out, 'maskable-512.png'), icon(512, true, 0.85));
fs.writeFileSync(path.join(out, 'apple-touch-icon.png'), icon(180, true));
console.log('icons written to', out);
