import { deflateSync } from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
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

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter: None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, r) {
  const qx = Math.abs(px - cx) - halfW + r;
  const qy = Math.abs(py - cy) - halfH + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

function blendOver(dst, src, alpha) {
  if (alpha <= 0) return dst;
  const a = Math.min(1, Math.max(0, alpha));
  return [
    dst[0] * (1 - a) + src[0] * a,
    dst[1] * (1 - a) + src[1] * a,
    dst[2] * (1 - a) + src[2] * a,
    Math.min(1, dst[3] + a * (1 - dst[3])),
  ];
}

function sampleLogoPixel(x, y) {
  // Coordinates in 128x128 viewBox matching assets/logo.svg
  const BG = [15, 23, 42]; // #0F172A
  const CYAN = [56, 189, 248]; // #38BDF8
  const GREEN = [34, 197, 94]; // #22C55E
  const aa = 1.25;
  const cov = (sd) => Math.max(0, Math.min(1, 0.5 - sd / aa));

  let col = [0, 0, 0, 0];

  // Outer rounded rect: x=12..116, y=12..116, rx=24, stroke=4
  const dBox = sdRoundedBox(x, y, 64, 64, 52, 52, 24);
  col = blendOver(col, BG, cov(dBox));
  col = blendOver(col, CYAN, cov(Math.abs(dBox) - 2.0));

  // Globe outer circle: cx=64, cy=58, r=30, stroke=4.5
  const dCircle = Math.hypot(x - 64, y - 58) - 30;
  col = blendOver(col, CYAN, cov(Math.abs(dCircle) - 2.25));

  // Meridian ellipse: rx=14, ry=30, stroke=3.5
  const ex = (x - 64) / 14;
  const ey = (y - 58) / 30;
  const eNorm = Math.hypot(ex, ey);
  if (eNorm > 0.001) {
    const grad = Math.hypot(ex / 14, ey / 30) / eNorm;
    const dEllipse = (eNorm - 1) / grad;
    col = blendOver(col, CYAN, cov(Math.abs(dEllipse) - 1.75));
  }

  // Equator line: y=58, x=34..94, stroke=3.5
  const dxLine = Math.max(34 - x, x - 94, 0);
  const dEquator = Math.hypot(dxLine, y - 58) - 1.75;
  col = blendOver(col, CYAN, cov(dEquator));

  // Latitude arcs inside globe
  if (dCircle <= 1.5) {
    const nx = (x - 64) / 24;
    const curveTopY = 43 + 5 * (1 - nx * nx);
    const curveBotY = 73 - 5 * (1 - nx * nx);
    const dTop = Math.hypot(Math.max(40 - x, x - 88, 0), y - curveTopY) - 1.5;
    const dBot = Math.hypot(Math.max(40 - x, x - 88, 0), y - curveBotY) - 1.5;
    col = blendOver(col, CYAN, cov(Math.min(dTop, dBot)));
  }

  // Bottom green status pill: x=30..98, y=96..106, rx=5
  const dPill = sdRoundedBox(x, y, 64, 101, 34, 5, 5);
  col = blendOver(col, GREEN, cov(dPill));

  // Status dot: cx=40, cy=101, r=2.5
  const dDot = Math.hypot(x - 40, y - 101) - 2.5;
  col = blendOver(col, BG, cov(dDot));

  return col;
}

/** Rasterize the IP Checker logo into an RGBA PNG buffer of size x size pixels. */
export function renderLogoPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const sub = size <= 32 ? 4 : 2;
  const invSub2 = 1 / (sub * sub);

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < sub; sy += 1) {
        for (let sx = 0; sx < sub; sx += 1) {
          const vx = ((px + (sx + 0.5) / sub) / size) * 128;
          const vy = ((py + (sy + 0.5) / sub) / size) * 128;
          const c = sampleLogoPixel(vx, vy);
          r += c[0] * c[3];
          g += c[1] * c[3];
          b += c[2] * c[3];
          a += c[3];
        }
      }
      const alpha = a * invSub2;
      const idx = (py * size + px) * 4;
      if (alpha > 0.001) {
        rgba[idx] = Math.round(Math.min(255, (r * invSub2) / alpha));
        rgba[idx + 1] = Math.round(Math.min(255, (g * invSub2) / alpha));
        rgba[idx + 2] = Math.round(Math.min(255, (b * invSub2) / alpha));
        rgba[idx + 3] = Math.round(Math.min(255, alpha * 255));
      }
    }
  }

  return encodeRgbaPng(size, size, rgba);
}
