import { deflateSync } from 'node:zlib';
import { mkdir, writeFile } from 'node:fs/promises';

function chunk(type, data) {
  const payload = Buffer.concat([Buffer.from(type), data]);
  let crc = 0xffffffff;
  for (const byte of payload) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  const size = Buffer.alloc(4), checksum = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([size, payload, checksum]);
}

// Vector-like geometry in a 32-unit square, supersampled for small toolbar sizes.
function glyph(x, y) {
  const radius = Math.hypot(x - 16, y - 16);
  const angle = (Math.atan2(y - 16, x - 16) * 180 / Math.PI + 360) % 360;
  const arcs = Math.abs(radius - 8) <= 1.4 && ((angle >= 205 && angle <= 325) || (angle >= 25 && angle <= 145));
  const triangle = (ax, ay, bx, by, cx, cy) => {
    const cross = (px, py, qx, qy) => (x - qx) * (py - qy) - (px - qx) * (y - qy);
    const d = [cross(ax, ay, bx, by), cross(bx, by, cx, cy), cross(cx, cy, ax, ay)];
    return d.every(v => v >= 0) || d.every(v => v <= 0);
  };
  return arcs || triangle(20, 10, 25, 14, 25, 7) || triangle(12, 22, 7, 18, 7, 25);
}

export async function generateIcons(directory) {
  await mkdir(directory, { recursive: true });
  const icons = {};
  for (const size of [16, 32, 48, 128]) {
    const pixels = Buffer.alloc(size * (1 + size * 4));
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const rgba = [0, 0, 0, 0];
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
        const px = (x + (sx + .5) / 4) * 32 / size;
        const py = (y + (sy + .5) / 4) * 32 / size;
        const dx = Math.max(6 - px, 0, px - 26), dy = Math.max(6 - py, 0, py - 26);
        if (dx * dx + dy * dy > 36) continue;
        const color = glyph(px, py) ? [255, 255, 255] : [200, 75, 24];
        for (let c = 0; c < 3; c++) rgba[c] += color[c];
        rgba[3]++;
      }
      const offset = y * (1 + size * 4) + 1 + x * 4;
      for (let c = 0; c < 3; c++) pixels[offset + c] = rgba[3] ? Math.round(rgba[c] / rgba[3]) : 0;
      pixels[offset + 3] = Math.round(rgba[3] * 255 / 16);
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(size); header.writeUInt32BE(size, 4);
    header[8] = 8; header[9] = 6;
    const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
    const name = `sync-${size}.png`;
    await writeFile(new URL(name, directory), png);
    icons[size] = `icons/${name}`;
  }
  return icons;
}
