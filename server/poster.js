// 創作節海報產生器（零外部套件）：PNG 編碼＋5×7 點陣字。
// 隱藏字只寫進「指定區域的指定顏色通道」，比背景亮 3；那個通道在該區域幾乎沒有雜點，
// 另外兩個通道有 ±9 的雜點。全彩看不出來；單看那個通道並拉高對比，字就浮出來。
'use strict';
const zlib = require('zlib');
const { pieces, REGIONS } = require('./levels');

// ───────── PNG ─────────
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(buf) { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
// 解碼（只支援本檔產生的格式），測試用
function decodePNG(buf) {
  let p = 8, w = 0, h = 0; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); }
    if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), rgb = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) raw.copy(rgb, y * w * 3, y * (w * 3 + 1) + 1, (y + 1) * (w * 3 + 1));
  return { w, h, rgb };
}

// ───────── 5×7 點陣字 ─────────
const G = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'], B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'], D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'], F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'], H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'], J: ['..###', '...#.', '...#.', '...#.', '#..#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'], L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'], N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'], P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'], R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'], T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'], V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'], X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'], Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....']
};
// 把字畫進遮罩：回傳 (x,y) 是否在字上
function textMask(text, cx, cy, maxW, maxScale) {
  const chars = [...text.toUpperCase()].filter((c) => G[c]);
  const scale = Math.max(2, Math.min(maxScale, Math.floor(maxW / (chars.length * 6))));
  const tw = chars.length * 6 * scale - scale, th = 7 * scale;
  const x0 = Math.round(cx - tw / 2), y0 = Math.round(cy - th / 2);
  return { scale, box: [x0, y0, tw, th], at(x, y) {
    if (x < x0 || y < y0 || x >= x0 + tw || y >= y0 + th) return false;
    const gx = Math.floor((x - x0) / scale), gy = Math.floor((y - y0) / scale), ci = Math.floor(gx / 6), col = gx % 6;
    if (col === 5) return false;
    return G[chars[ci]][gy][col] === '#';
  } };
}

// 可重現的亂數
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

// ───────── 正式海報 ─────────
const W = 960, H = 720, CW = 320, CH = 240;
const PANELS = [[214, 120, 96], [92, 150, 196], [236, 186, 92], [120, 176, 128], [180, 120, 190], [96, 120, 200], [210, 140, 160], [110, 180, 180], [200, 170, 120]];
const cache = new Map();
function poster(ds, n) {
  const key = `${ds}:${n}`;
  if (cache.has(key)) return cache.get(key);
  const slots = pieces(ds, 4, n).zones[0].slots;
  const R = rng(9137 + n * 101 + (ds === 'live' ? 0 : 7));
  const rgb = Buffer.alloc(W * H * 3);
  // 每一格的設定：底色、是否藏字（哪個通道、哪幾個字）
  const cell = (c, r) => { const s = slots.find((x) => x.region.c === c && x.region.r === r); return { base: PANELS[r * 3 + c], hide: s ? { ch: { R: 0, G: 1, B: 2 }[s.channel.key], mask: textMask(s.answer, c * CW + CW / 2, r * CH + CH / 2, CW - 56, 7) } : null }; };
  const cells = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push(cell(c, r));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = Math.floor(x / CW), r = Math.floor(y / CH), lx = x - c * CW, ly = y - r * CH, cl = cells[r * 3 + c];
      // 版面：深色海報底＋九塊色板（四周 12px 溝），色板上下帶狀裝飾，中間平坦
      const inPanel = lx >= 12 && lx < CW - 12 && ly >= 12 && ly < CH - 12;
      let col;
      if (!inPanel) { const t = y / H; col = [40 + 30 * t, 30 + 10 * t, 70 + 40 * t]; }
      else {
        col = cl.base.slice();
        // 頂部城市剪影（方塊大樓）
        const bx = Math.floor((lx - 12) / 26), bh = 18 + ((bx * 37 + r * 11 + c * 7) % 5) * 9;
        if (ly < 12 + bh && ly > 12 + 4 && (lx - 12) % 26 < 20) col = col.map((v) => v - 38);
        // 底部色塊人圖樣（頭、身、腳三塊）
        const fx = (lx - 12) % 64, fy = CH - 12 - ly;
        if (fy >= 6 && fy < 58 && fx >= 22 && fx < 42) {
          if (fy < 18) col = [60, 60, 90]; else if (fy < 40) col = [(cl.base[0] + 90) % 256, (cl.base[1] + 140) % 256, (cl.base[2] + 60) % 256]; else if (fy >= 44) col = [250, 210, 120];
        }
        // 細框線
        if (lx === 20 || lx === CW - 21 || ly === 20 || ly === CH - 21) col = col.map((v) => v + 24);
      }
      const o = (y * W + x) * 3;
      for (let k = 0; k < 3; k++) {
        const quiet = cl.hide && inPanel && cl.hide.ch === k;
        const noise = quiet ? Math.floor(R() * 3) - 1 : Math.floor(R() * 19) - 9;
        let v = col[k] + noise;
        if (quiet && cl.hide.mask.at(x, y)) v += 3;
        rgb[o + k] = clamp(Math.round(v));
      }
    }
  }
  const png = encodePNG(W, H, rgb);
  cache.set(key, png);
  return png;
}

// ───────── 示範練習圖（和正式海報不同）：一片灰，字只比背景亮 5 ─────────
let practicePng = null;
function practice() {
  if (practicePng) return practicePng;
  const w = 480, h = 200, R = rng(42), m = textMask('HI', w / 2, h / 2, 200, 14), rgb = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) rgb[(y * w + x) * 3 + k] = clamp(128 + (k - 1) * 6 + Math.floor(R() * 5) - 2 + (m.at(x, y) ? 5 : 0));
  practicePng = encodePNG(w, h, rgb);
  return practicePng;
}

// 非視覺等效模式：照「區域＋通道＋對比」讀出同一份內容（伺服器判斷，不把答案送到頁面）
function readRegion(ds, n, regionKey, channel, contrast) {
  const s = pieces(ds, 4, n).zones[0].slots.find((x) => x.region.key === regionKey);
  const reg = REGIONS.find((r) => r.key === regionKey);
  if (!reg) return { text: '找不到這個區域。' };
  if (!['R', 'G', 'B'].includes(channel)) return { text: `${reg.name}（全彩）：看起來是一塊有細小顆粒的色板，沒有看到字。` };
  if (!s || s.channel.key !== channel) return { text: `${reg.name}（${{ R: '紅', G: '綠', B: '藍' }[channel]}色通道）：拉高對比後只看到滿滿的雜點，沒有字的形狀。` };
  if (Number(contrast) < 12) return { text: `${reg.name}（${s.channel.name}）：看起來幾乎是平的，對比還不夠。` };
  return { text: `${reg.name}（${s.channel.name}，對比 ${contrast}）：中間浮出一排字母：${[...s.answer].join(' ')}`, found: true };
}

module.exports = { poster, practice, readRegion, encodePNG, decodePNG, textMask, W, H, CW, CH };
