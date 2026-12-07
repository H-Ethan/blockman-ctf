// 2D 俯視色塊人城市（學生畫面與投影共用）
import { drawBlockman, roundRect, settings } from './common.js';

export const WORLD = { w: 1800, h: 1150 };
export const SPOTS = [
  { key: 's1', name: '霓虹招牌街', meet: { x: 430, y: 860 }, color: '#ff4fa3' },
  { key: 's2', name: '燈塔郵局', meet: { x: 430, y: 410 }, color: '#19b3a6' },
  { key: 's3', name: '旋轉招牌店', meet: { x: 900, y: 410 }, color: '#ff8c1a' },
  { key: 's4', name: '明信片藝廊', meet: { x: 1420, y: 430 }, color: '#8b5cf6' },
  { key: 'exit', name: '城市出口', meet: { x: 1500, y: 900 }, color: '#e0a800' }
];
export const PLAZA = { x: 900, y: 940 };
const ROAD = [[900, 940], [430, 940], [430, 860], [430, 410], [900, 410], [1420, 410], [1500, 430], [1500, 900]];
const DOORS = [{ x: 430, y: 630, vert: true }, { x: 665, y: 410 }, { x: 1160, y: 410 }, { x: 1500, y: 660, vert: true }];
const LAMPS = Array.from({ length: 8 }, (_, i) => ({ x: i % 2 ? 470 : 390, y: 905 - i * 34 }));

export function meetPoint(state) {
  if (!state || state.station < 0) return PLAZA;
  return SPOTS[Math.min(state.station, 4)].meet;
}

export function createCity(canvas, { mode = 'player' } = {}) {
  const ctx = canvas.getContext('2d');
  const bg = document.createElement('canvas');
  const BG_SCALE = 1.5;
  bg.width = WORLD.w * BG_SCALE; bg.height = WORLD.h * BG_SCALE;
  drawStatic(bg.getContext('2d'), BG_SCALE);

  let state = null;
  const others = new Map(); // id -> {x,y,tx,ty,n,a}
  let me = null; // {x,y,avatar,nick,step,facing}
  let cam = { x: PLAZA.x, y: PLAZA.y };
  let t = 0, raf = 0, sparkleUntil = 0;
  let w = 0, hgt = 0, dpr = 1, insetBottom = 0, insetTop = 0, insetRight = 0;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = canvas.getBoundingClientRect();
    w = r.width; hgt = r.height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(hgt * dpr);
  }
  resize();
  window.addEventListener('resize', resize);

  function scale() {
    if (mode === 'projector') return Math.min((w - insetRight) / WORLD.w, (hgt - 80) / WORLD.h);
    return Math.max(0.5, Math.min(1.3, Math.min((w - insetRight) / 720, (hgt - insetBottom) / 560)));
  }

  function frame(ts) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (ts - (frame.last || ts)) / 1000); frame.last = ts;
    t += dt;
    if (!w) resize();
    const sc = scale();
    // 相機
    let target = mode === 'projector' ? { x: WORLD.w / 2, y: WORLD.h / 2 - 40 / sc } : (me || PLAZA);
    const k = settings.reduceMotion ? 1 : Math.min(1, dt * 6);
    cam.x += (target.x - cam.x) * k; cam.y += (target.y - cam.y) * k;
    if (mode !== 'projector') {
      const hw = (w - insetRight) / sc / 2, hh = (hgt - insetBottom - insetTop) / sc / 2;
      cam.x = Math.max(Math.min(hw, WORLD.w / 2), Math.min(WORLD.w - Math.min(hw, WORLD.w / 2), cam.x));
      cam.y = Math.max(Math.min(hh, WORLD.h / 2), Math.min(WORLD.h - Math.min(hh, WORLD.h / 2), cam.y));
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#244f33'; ctx.fillRect(0, 0, w, hgt);
    const cy = mode === 'projector' ? hgt / 2 : insetTop + (hgt - insetTop - insetBottom) / 2;
    const cx = (w - insetRight) / 2;
    ctx.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * (cx - cam.x * sc), dpr * (cy - cam.y * sc));
    ctx.drawImage(bg, 0, 0, WORLD.w, WORLD.h);
    drawDynamic(ctx, state, t, sc);
    // 其他觀光客
    for (const o of others.values()) {
      o.x += (o.tx - o.x) * Math.min(1, dt * 8); o.y += (o.ty - o.y) * Math.min(1, dt * 8);
      const moving = Math.abs(o.tx - o.x) + Math.abs(o.ty - o.y) > 1;
      drawBlockman(ctx, o.x, o.y, 24, o.a, { step: moving && !settings.reduceMotion ? t * 12 : 0, label: mode === 'projector' ? o.n : (sc > 0.7 ? o.n : '') });
    }
    // 導覽員
    if (state && state.phase !== 'ended') {
      const g = meetPoint(state);
      drawBlockman(ctx, g.x + 46, g.y - 6, 30, { head: '#ffe3c2', body: '#e03131', feet: '#1f1d2e' }, { guide: true, label: '導覽員' });
    }
    if (me) {
      drawBlockman(ctx, me.x, me.y, 30, me.avatar, {
        facing: me.facing, step: me.moving && !settings.reduceMotion ? t * 14 : 0, label: me.nick || '我',
        glow: performance.now() < sparkleUntil
      });
      // 我的位置指示
      ctx.strokeStyle = '#ffbf00'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(me.x, me.y, 22, 8, 0, 0, 7); ctx.stroke();
    }
  }
  raf = requestAnimationFrame(frame);

  return {
    setState(s) { state = s; },
    setInsets(top, bottom, right = 0) { insetTop = top; insetBottom = bottom; insetRight = right; },
    screenToWorld(px, py) { const sc = scale(); const cy = insetTop + (hgt - insetTop - insetBottom) / 2; return { x: cam.x + (px - (w - insetRight) / 2) / sc, y: cam.y + (py - cy) / sc }; },
    setPositions(list, myId) {
      const seen = new Set();
      for (const [id, x, y] of list) {
        if (id === myId) continue;
        seen.add(id);
        const crowd = state?.crowd?.find((c) => c.id === id);
        const o = others.get(id) || { x, y, tx: x, ty: y };
        o.tx = x; o.ty = y; o.n = crowd?.n || ''; o.a = crowd?.a;
        if (!others.has(id)) others.set(id, o);
      }
      for (const id of [...others.keys()]) if (!seen.has(id)) others.delete(id);
    },
    clearOthers() { others.clear(); },
    setMe(m) { me = m; },
    sparkle() { sparkleUntil = performance.now() + 1600; },
    destroy() { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); }
  };
}

// ───────── 靜態背景 ─────────
function drawStatic(c, S) {
  c.save(); c.scale(S, S);
  // 草地
  c.fillStyle = '#5aa469'; c.fillRect(0, 0, WORLD.w, WORLD.h);
  // 海（左上）
  c.fillStyle = '#3f8fd2';
  c.beginPath(); c.moveTo(0, 0); c.lineTo(760, 0); c.bezierCurveTo(620, 90, 340, 120, 250, 230); c.bezierCurveTo(180, 330, 170, 520, 0, 600); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 3;
  for (let i = 0; i < 14; i++) { const x = 40 + (i * 97) % 560, y = 40 + (i * 53) % 300; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 14, y - 8, x + 28, y); c.stroke(); }
  // 碼頭
  c.fillStyle = '#a0764b'; c.fillRect(140, 300, 150, 26); c.fillRect(150, 326, 14, 40); c.fillRect(260, 326, 14, 40);
  // 道路
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = '#8c8aa0'; c.lineWidth = 96; path(c, ROAD); c.stroke();
  c.strokeStyle = '#a9a7bb'; c.lineWidth = 84; path(c, ROAD); c.stroke();
  c.setLineDash([22, 22]); c.strokeStyle = '#f4f1e4'; c.lineWidth = 4; path(c, ROAD); c.stroke(); c.setLineDash([]);
  // 集合廣場
  c.fillStyle = '#e8dcc0'; c.beginPath(); c.ellipse(PLAZA.x, PLAZA.y + 10, 200, 120, 0, 0, 7); c.fill();
  c.strokeStyle = '#cdbb94'; c.lineWidth = 6; c.stroke();
  // 城市螢幕
  c.fillStyle = '#2a2747'; roundRect(c, PLAZA.x - 120, PLAZA.y - 230, 240, 130, 14); c.fill();
  c.fillStyle = '#5b56a8'; roundRect(c, PLAZA.x - 108, PLAZA.y - 218, 216, 106, 8); c.fill();
  c.fillStyle = '#2a2747'; c.fillRect(PLAZA.x - 8, PLAZA.y - 100, 16, 40);
  label(c, PLAZA.x, PLAZA.y + 105, '集合廣場', '#4a3d20');
  // 裝飾房屋與樹
  const houses = [[640, 760], [700, 860], [1120, 760], [1200, 880], [1280, 760], [1000, 600], [1150, 600], [620, 560], [1700, 600], [1680, 980], [260, 1020], [120, 840], [1650, 160], [1100, 120], [600, 1080], [1250, 1060]];
  houses.forEach(([x, y], i) => house(c, x, y, ['#f28482', '#84a59d', '#f6bd60', '#b5838d', '#6d9dc5'][i % 5]));
  for (let i = 0; i < 36; i++) { const x = (i * 211 + 70) % WORLD.w, y = 540 + (i * 137) % 600; if (Math.hypot(x - PLAZA.x, y - PLAZA.y) > 230 && !nearRoad(x, y)) tree(c, x, y); }
  for (let i = 0; i < 14; i++) { const x = 820 + (i * 173) % 950, y = 60 + (i * 89) % 260; if (!nearRoad(x, y)) tree(c, x, y); }
  // 景點建築
  neonStreet(c); lighthouse(c); swirlShop(c); gallery(c); exitGate(c);
  c.restore();
}
function path(c, pts) { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); }
function nearRoad(x, y) {
  for (let i = 0; i < ROAD.length - 1; i++) {
    const [ax, ay] = ROAD[i], [bx, by] = ROAD[i + 1];
    const l2 = (bx - ax) ** 2 + (by - ay) ** 2; let tt = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2; tt = Math.max(0, Math.min(1, tt));
    if (Math.hypot(x - (ax + tt * (bx - ax)), y - (ay + tt * (by - ay))) < 110) return true;
  }
  return Math.hypot(x - PLAZA.x, y - PLAZA.y) < 240;
}
function house(c, x, y, col) {
  if (nearRoad(x, y)) return;
  c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(x - 36, y - 10, 80, 50);
  c.fillStyle = col; c.fillRect(x - 40, y - 30, 80, 60);
  c.fillStyle = '#4a3f5c'; c.beginPath(); c.moveTo(x - 48, y - 28); c.lineTo(x, y - 64); c.lineTo(x + 48, y - 28); c.fill();
  c.fillStyle = '#fff6d8'; c.fillRect(x - 26, y - 14, 16, 14); c.fillRect(x + 10, y - 14, 16, 14);
}
function tree(c, x, y) {
  c.fillStyle = 'rgba(0,0,0,.15)'; c.beginPath(); c.ellipse(x + 4, y + 16, 22, 8, 0, 0, 7); c.fill();
  c.fillStyle = '#7a5230'; c.fillRect(x - 4, y, 8, 18);
  c.fillStyle = '#2f7d4a'; c.beginPath(); c.arc(x, y - 6, 22, 0, 7); c.fill();
  c.fillStyle = '#3f9a5c'; c.beginPath(); c.arc(x - 6, y - 12, 12, 0, 7); c.fill();
}
function label(c, x, y, text, col = '#1f1d2e', size = 26) {
  c.font = `900 ${size}px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const w = c.measureText(text).width + 26;
  c.fillStyle = 'rgba(255,253,247,.94)'; roundRect(c, x - w / 2, y - size * 0.8, w, size * 1.6, 12); c.fill();
  c.fillStyle = col; c.fillText(text, x, y + 1);
}
function neonStreet(c) {
  const x = 200, y = 700;
  c.fillStyle = '#2a2747'; c.fillRect(x - 10, y - 10, 150, 260);
  c.fillStyle = '#3a3560'; c.fillRect(x, y, 130, 240);
  ['#ff4fa3', '#4cc9f0', '#ffd43b'].forEach((col, i) => { c.strokeStyle = col; c.lineWidth = 6; roundRect(c, x + 16, y + 20 + i * 72, 98, 50, 10); c.stroke(); });
  c.fillStyle = '#6b6b80'; c.fillRect(560, 760, 18, 120); // 方向牌柱
  c.fillStyle = '#3a3560'; c.beginPath(); c.moveTo(520, 760); c.lineTo(640, 760); c.lineTo(660, 785); c.lineTo(640, 810); c.lineTo(520, 810); c.fill();
  label(c, 265, 980, '① 霓虹招牌街', '#b3125f');
}
function lighthouse(c) {
  const x = 190, y = 180;
  c.fillStyle = '#7d6b5d'; c.beginPath(); c.ellipse(x, y + 130, 70, 26, 0, 0, 7); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(x - 40, y + 130); c.lineTo(x - 24, y - 20); c.lineTo(x + 24, y - 20); c.lineTo(x + 40, y + 130); c.fill();
  c.fillStyle = '#e03131'; c.fillRect(x - 34, y + 70, 68, 22); c.fillRect(x - 28, y + 10, 56, 20);
  c.fillStyle = '#2a2747'; c.fillRect(x - 30, y - 50, 60, 32);
  c.fillStyle = '#e03131'; c.beginPath(); c.moveTo(x - 36, y - 50); c.lineTo(x, y - 80); c.lineTo(x + 36, y - 50); c.fill();
  // 郵局
  const px = 520, py = 250;
  c.fillStyle = '#19b3a6'; c.fillRect(px, py, 170, 100);
  c.fillStyle = '#0f6f67'; c.beginPath(); c.moveTo(px - 12, py); c.lineTo(px + 85, py - 50); c.lineTo(px + 182, py); c.fill();
  c.fillStyle = '#fff'; c.fillRect(px + 70, py + 40, 34, 60);
  for (let i = 0; i < 5; i++) { c.fillStyle = '#d7e3ef'; c.fillRect(px + 8 + (i % 5) * 32, py + 10, 26, 22); }
  label(c, 300, 500, '② 燈塔郵局', '#0b6d65');
}
function swirlShop(c) {
  const x = 820, y = 190;
  c.fillStyle = '#ff8c1a'; c.fillRect(x, y, 170, 120);
  c.fillStyle = '#b35c00'; c.fillRect(x - 10, y - 16, 190, 20);
  c.fillStyle = '#fff3e0'; c.fillRect(x + 16, y + 30, 50, 60); c.fillRect(x + 104, y + 30, 50, 60);
  // 檔案櫃
  c.fillStyle = '#6b4a2b'; c.fillRect(x + 72, y + 40, 26, 80);
  label(c, 905, 540, '③ 旋轉招牌店', '#a34f00');
}
function gallery(c) {
  const x = 1300, y = 170;
  c.fillStyle = '#efe9ff'; c.fillRect(x, y, 300, 150);
  c.fillStyle = '#8b5cf6'; c.beginPath(); c.moveTo(x - 14, y); c.lineTo(x + 150, y - 60); c.lineTo(x + 314, y); c.fill();
  for (let i = 0; i < 4; i++) { c.fillStyle = '#c49a52'; c.fillRect(x + 20 + i * 70, y + 30, 54, 44); c.fillStyle = '#fff'; c.fillRect(x + 26 + i * 70, y + 36, 42, 32); }
  for (let i = 0; i < 5; i++) { c.fillStyle = '#d9d2f2'; c.fillRect(x + 20 + i * 56, y + 150, 16, 0); }
  label(c, 1450, 560, '④ 明信片藝廊', '#5b2fc4');
}
function exitGate(c) {
  const x = 1620, y = 900;
  c.fillStyle = '#e0a800'; c.fillRect(x - 70, y - 120, 22, 140); c.fillRect(x + 48, y - 120, 22, 140);
  c.fillStyle = '#b38600'; c.fillRect(x - 80, y - 140, 160, 30);
  c.fillStyle = '#e03131'; c.fillRect(x - 20, y - 40, 40, 56); c.fillStyle = '#fff'; c.fillRect(x - 12, y - 28, 24, 6);
  label(c, 1620, 1050, '城市出口', '#8a6400');
}

// ───────── 動態元素（依房間狀態）─────────
function drawDynamic(c, s, t, sc) {
  const anim = !settings.reduceMotion;
  const opened = s?.opened || [false, false, false, false];
  const station = s?.station ?? -1;
  const pr = s?.progress;
  // 城市螢幕文字
  c.fillStyle = '#fff'; c.font = '800 17px "Noto Sans TC",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  const lines = station < 0 ? ['📩 新私訊', '恭喜作品獲選明信片！', '請傳驗證碼給小編'] : station >= 4 ? ['城市出口', '領取你的明信片', ''] : [`${['①', '②', '③', '④'][station]} ${s.phase === 'guide' ? '導覽中' : '進行中'}`, pr && pr.issued ? (pr.total ? `${pr.solved}／${pr.total} 已交旗` : '待加入') : '請看示範', ''];
  lines.forEach((ln, i) => c.fillText(ln, PLAZA.x, PLAZA.y - 190 + i * 28));
  // 第一站：街燈依全班進度點亮
  const lit1 = opened[0] ? 8 : station === 0 && pr && pr.total ? Math.floor((pr.solved / pr.total) * 8) : 0;
  LAMPS.forEach((l, i) => {
    c.fillStyle = '#4a4766'; c.fillRect(l.x - 3, l.y - 34, 6, 34);
    const on = i < lit1;
    if (on) { c.fillStyle = 'rgba(255,220,90,.35)'; c.beginPath(); c.arc(l.x, l.y - 38, 18, 0, 7); c.fill(); }
    c.fillStyle = on ? '#ffd43b' : '#5d5a78'; c.beginPath(); c.arc(l.x, l.y - 38, 8, 0, 7); c.fill();
  });
  // 霓虹燈閃爍
  if (station === 0 || opened[0]) {
    const on = !anim || Math.sin(t * 4) > -0.6;
    c.fillStyle = on ? 'rgba(255,79,163,.25)' : 'transparent'; c.fillRect(190, 690, 150, 260);
  }
  // 方向牌
  c.font = '800 16px "Noto Sans TC",sans-serif'; c.fillStyle = opened[0] ? '#ffe066' : '#77738f';
  c.fillText(opened[0] ? '港口 →' : '斷電中', 585, 786);
  // 港口路線（全班完成後亮起）
  if (opened[0]) {
    c.save(); c.strokeStyle = 'rgba(255,220,90,.85)'; c.lineWidth = 10; c.setLineDash([18, 14]);
    c.lineDashOffset = anim ? -t * 40 : 0; c.beginPath(); c.moveTo(430, 840); c.lineTo(430, 440); c.stroke(); c.restore();
  }
  // 燈塔光束
  if (station === 1 || opened[1]) {
    c.save(); c.translate(190, 145); c.rotate(anim ? t * 0.9 : 0.6);
    c.fillStyle = 'rgba(255,240,150,.35)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(320, -50); c.lineTo(320, 50); c.fill();
    c.restore();
  }
  c.fillStyle = '#ffe066'; c.beginPath(); c.arc(190, 145, 12, 0, 7); c.fill();
  // 第二站開門：郵局展開城市地圖，標上旋轉招牌店
  if (opened[1]) {
    c.fillStyle = '#fffaf0'; c.strokeStyle = '#c9b78d'; c.lineWidth = 3;
    roundRect(c, 560, 120, 180, 110, 8); c.fill(); c.stroke();
    c.strokeStyle = '#9db4c0'; c.lineWidth = 4; c.beginPath(); c.moveTo(575, 210); c.lineTo(640, 160); c.lineTo(720, 175); c.stroke();
    c.fillStyle = '#ff8c1a'; c.beginPath(); c.arc(720, 160, 9, 0, 7); c.fill();
    c.fillStyle = '#1f1d2e'; c.font = '700 13px "Noto Sans TC",sans-serif'; c.fillText('旋轉招牌店', 670, 136);
  }
  // 旋轉招牌
  c.save(); c.translate(905, 150);
  const spin = anim ? t * (station === 2 ? 2.4 : 0.8) : 0;
  c.scale(Math.max(0.06, Math.abs(Math.cos(spin))), 1);
  c.fillStyle = opened[2] ? '#ffd43b' : '#ff8c1a'; roundRect(c, -70, -26, 140, 52, 12); c.fill();
  c.fillStyle = '#1f1d2e'; c.font = '900 20px "Noto Sans TC",sans-serif';
  c.fillText(opened[2] ? '檔名已還原' : 'URVH?', 0, 2);
  c.restore();
  // 藝廊：顯示各人找回的作品檔名（不含姓名）
  const files = s?.galleryFiles || [];
  for (let i = 0; i < 4; i++) {
    c.fillStyle = '#fff'; c.fillRect(1326 + i * 70, 206, 42, 32);
    if (files[i]) { c.fillStyle = '#5b2fc4'; c.font = '800 11px ui-monospace,monospace'; c.fillText(files[i], 1347 + i * 70, 222); }
  }
  if (files.length > 4) { c.fillStyle = '#5b2fc4'; c.font = '700 13px "Noto Sans TC",sans-serif'; c.fillText(`＋${files.length - 4} 件作品`, 1450, 300); }
  // 門
  DOORS.forEach((d, i) => drawDoor(c, d, opened[i], t, anim));
  // 目的地光圈
  if (s && s.phase !== 'ended') {
    const m = meetPoint(s);
    const r = 34 + (anim ? Math.sin(t * 3) * 6 : 0);
    c.strokeStyle = 'rgba(255,191,0,.9)'; c.lineWidth = 5; c.beginPath(); c.ellipse(m.x, m.y + 4, r * 1.6, r * 0.6, 0, 0, 7); c.stroke();
  }
}
function drawDoor(c, d, open, t, anim) {
  c.save(); c.translate(d.x, d.y); if (d.vert) c.rotate(Math.PI / 2);
  // 門柱
  c.fillStyle = '#4a4766'; c.fillRect(-56, -14, 14, 28); c.fillRect(42, -14, 14, 28);
  if (!open) {
    for (let i = 0; i < 3; i++) { c.fillStyle = i % 2 ? '#fff' : '#e03131'; c.fillRect(-42 + i * 28, -7, 28, 14); }
  } else {
    c.fillStyle = 'rgba(64,192,87,.35)'; c.fillRect(-42, -10, 84, 20);
  }
  c.restore();
  // 狀態標記：圖案＋文字
  c.save(); c.translate(d.x + (d.vert ? 64 : 0), d.y - (d.vert ? 0 : 44));
  c.fillStyle = open ? '#2f9e44' : '#e03131'; roundRect(c, -30, -16, 60, 32, 10); c.fill();
  c.fillStyle = '#fff';
  if (open) { c.lineWidth = 4; c.strokeStyle = '#fff'; c.beginPath(); c.moveTo(-20, 0); c.lineTo(-13, 7); c.lineTo(-3, -6); c.stroke(); }
  else { c.fillRect(-20, -3, 14, 11); c.lineWidth = 3; c.strokeStyle = '#fff'; c.beginPath(); c.arc(-13, -4, 5, Math.PI, 0); c.stroke(); }
  c.font = '900 16px "Noto Sans TC",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(open ? '開' : '鎖', 12, 1);
  c.restore();
}
