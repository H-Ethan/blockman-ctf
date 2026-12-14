// 共用工具：API、即時連線、設定、音效、色塊人繪製
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const qs = new URLSearchParams(location.search);

// 畫面組裝時常有「這一段可能沒有」：append 自動略過 null／false，也接受陣列
for (const m of ['append', 'replaceChildren']) {
  const orig = Element.prototype[m];
  Element.prototype[m] = function (...xs) { return orig.apply(this, xs.flat(Infinity).filter((x) => x != null && x !== false)); };
}

export async function api(path, body) {
  let r;
  try {
    r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  } catch {
    throw new Error('連線不穩，請稍後再試一次。');
  }
  let j = {};
  try { j = await r.json(); } catch { }
  // HTTP 錯誤才丟例外；活動的 { ok:false, msg } 是正常的學習回饋
  if (!r.ok) { const e = new Error(j.error || '發生錯誤，請重試。'); e.status = r.status; throw e; }
  return j;
}

// ── 本機儲存（可恢復的身分）──
export const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } },
  del(k) { try { localStorage.removeItem(k); } catch { } }
};

// ── 設定：減少動態、靜音、低網速 ──
const prefersReduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const settings = Object.assign({ reduceMotion: prefersReduce, mute: false, lite: false }, store.get('ctf:settings', {}));
export function saveSettings() {
  store.set('ctf:settings', settings);
  document.documentElement.classList.toggle('reduce-motion', !!settings.reduceMotion);
}
document.documentElement.classList.toggle('reduce-motion', !!settings.reduceMotion);

// ── 即時連線（SSE，自動重連）──
export class Live {
  constructor(params, { onState, onPos, onStatus, onFatal }) {
    this.params = params; this.onState = onState; this.onPos = onPos; this.onStatus = onStatus; this.onFatal = onFatal;
    this.connect();
    window.addEventListener('online', () => { if (!this.es || this.es.readyState === 2) this.connect(); });
  }
  connect() {
    if (this.es) this.es.close();
    const p = { ...this.params };
    if (settings.lite) p.lite = '1';
    this.onStatus?.('wait');
    const es = new EventSource('/api/events?' + new URLSearchParams(p));
    this.es = es;
    es.addEventListener('state', (e) => { this.onStatus?.('on'); this.onState?.(JSON.parse(e.data)); });
    es.addEventListener('pos', (e) => this.onPos?.(JSON.parse(e.data)));
    es.addEventListener('cleared', () => { es.close(); this.onFatal?.(404); });
    es.onopen = () => this.onStatus?.('on');
    es.onerror = async () => {
      this.onStatus?.('off');
      if (es.readyState === 2) {
        // 瀏覽器放棄重連：確認是不是身分失效
        try {
          const r = await fetch('/api/events?' + new URLSearchParams(p), { method: 'GET', signal: AbortSignal.timeout(4000) });
          if (r.status >= 400 && r.status < 500) { r.body?.cancel(); return this.onFatal?.(r.status); }
          r.body?.cancel();
        } catch { }
        setTimeout(() => this.connect(), 2500);
      }
    };
  }
}

export function connLabel(s) {
  return { on: '已連線', off: '重新連線中…', wait: '連線中…' }[s] || s;
}

// ── 提示訊息 ──
let toastBox;
export function toast(msg, kind = '') {
  if (!toastBox) { toastBox = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.append(toastBox); }
  const t = h('div', { class: 'toast ' + kind }, msg);
  toastBox.append(t);
  setTimeout(() => t.remove(), 3200);
}

// ── 音效（WebAudio 合成，不需要外部檔案）──
let actx;
function ac() { if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { } } return actx; }
export function tone(freq, dur, { type = 'sine', vol = 0.12, when = 0 } = {}) {
  if (settings.mute) return;
  const a = ac(); if (!a) return;
  if (a.state === 'suspended') a.resume();
  const t0 = a.currentTime + when;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
  g.gain.setValueAtTime(vol, t0 + Math.max(0.02, dur - 0.03)); g.gain.linearRampToValueAtTime(0, t0 + dur);
  o.connect(g).connect(a.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
export const sfx = {
  click: () => tone(660, 0.05, { type: 'triangle', vol: 0.06 }),
  ok: () => { tone(523, 0.12); tone(659, 0.12, { when: 0.1 }); tone(784, 0.2, { when: 0.2 }); },
  no: () => { tone(300, 0.12, { type: 'triangle' }); tone(250, 0.16, { type: 'triangle', when: 0.12 }); },
  door: () => { [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, { when: i * 0.09, vol: 0.1 })); }
};

// ── 色塊人（頭、身體、腳、髮型、表情、配件、圖案、自由畫布）──
const imgCache = new Map();
function cachedImg(src) {
  if (!src) return null;
  let im = imgCache.get(src);
  if (!im) { im = new Image(); im.src = src; imgCache.set(src, im); }
  return im.complete && im.naturalWidth ? im : null;
}
function bodyPattern(ctx, kind, x, y, w, h, s) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = Math.max(1, s * 0.08);
  if (kind === 'stripes') for (let i = -2; i < 8; i++) { ctx.beginPath(); ctx.moveTo(x + i * s * 0.22, y); ctx.lineTo(x + i * s * 0.22 + h, y + h); ctx.stroke(); }
  if (kind === 'dots') for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { ctx.beginPath(); ctx.arc(x + (i + 0.5) * w / 4, y + (j + 0.5) * h / 3, s * 0.05, 0, 7); ctx.fill(); }
  if (kind === 'check') for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2) ctx.fillRect(x + i * w / 4, y + j * h / 3, w / 4, h / 3);
  if (kind === 'star') { ctx.translate(x + w / 2, y + h / 2); ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? s * 0.1 : s * 0.24, a = (i * Math.PI) / 5 - Math.PI / 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.fill(); }
  ctx.restore();
}
export function drawBlockman(ctx, x, y, s, av, { facing = 1, step = 0, label = '', guide = false, glow = false } = {}) {
  const a = Object.assign({ head: '#ffd166', body: '#4cc9f0', feet: '#3a3a5c', hair: 'short', face: 'smile', acc: 'none', pattern: 'none' }, av || {});
  ctx.save();
  ctx.translate(x, y);
  if (glow) { ctx.fillStyle = 'rgba(255,230,100,.45)'; ctx.beginPath(); ctx.arc(0, -s * 0.9, s * 1.25, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.55, s * 0.18, 0, 0, 7); ctx.fill();
  const lift = Math.sin(step) * s * 0.08;
  ctx.fillStyle = a.feet;
  ctx.fillRect(-s * 0.42, -s * 0.36 - Math.max(0, lift), s * 0.34, s * 0.36);
  ctx.fillRect(s * 0.08, -s * 0.36 - Math.max(0, -lift), s * 0.34, s * 0.36);
  // 身體＋圖案＋自由畫布
  ctx.fillStyle = a.body; roundRect(ctx, -s * 0.5, -s * 1.08, s, s * 0.76, s * 0.12); ctx.fill();
  if (a.pattern && a.pattern !== 'none') bodyPattern(ctx, a.pattern, -s * 0.5, -s * 1.08, s, s * 0.76, s);
  const dimg = cachedImg(a.drawing);
  if (dimg) ctx.drawImage(dimg, -s * 0.5, -s * 1.08, s, s * 0.76);
  if (a.acc === 'scarf') { ctx.fillStyle = '#e03131'; ctx.fillRect(-s * 0.5, -s * 1.1, s, s * 0.14); ctx.fillRect(s * 0.18, -s * 1.0, s * 0.14, s * 0.32); }
  // 頭
  ctx.fillStyle = a.head; roundRect(ctx, -s * 0.45, -s * 1.86, s * 0.9, s * 0.82, s * 0.16); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = Math.max(1, s * 0.05);
  roundRect(ctx, -s * 0.45, -s * 1.86, s * 0.9, s * 0.82, s * 0.16); ctx.stroke();
  // 髮型
  ctx.fillStyle = '#3b2a20';
  if (a.hair === 'short') ctx.fillRect(-s * 0.47, -s * 1.9, s * 0.94, s * 0.2);
  if (a.hair === 'spiky') { ctx.beginPath(); for (let i = 0; i < 5; i++) { ctx.moveTo(-s * 0.45 + i * s * 0.18, -s * 1.84); ctx.lineTo(-s * 0.36 + i * s * 0.18, -s * 2.12); ctx.lineTo(-s * 0.27 + i * s * 0.18, -s * 1.84); } ctx.fill(); }
  if (a.hair === 'pony') { ctx.fillRect(-s * 0.47, -s * 1.9, s * 0.94, s * 0.18); ctx.beginPath(); ctx.ellipse(s * 0.55 * -facing, -s * 1.5, s * 0.13, s * 0.3, 0, 0, 7); ctx.fill(); }
  if (a.hair === 'bun') { ctx.fillRect(-s * 0.47, -s * 1.9, s * 0.94, s * 0.16); ctx.beginPath(); ctx.arc(0, -s * 1.98, s * 0.16, 0, 7); ctx.fill(); }
  if (a.hair === 'cap') { ctx.fillStyle = '#1971c2'; ctx.fillRect(-s * 0.49, -s * 1.96, s * 0.98, s * 0.24); ctx.fillRect(facing > 0 ? 0 : -s * 0.7, -s * 1.76, s * 0.7, s * 0.08); }
  // 表情
  ctx.fillStyle = '#1f1d2e'; ctx.strokeStyle = '#1f1d2e'; ctx.lineWidth = Math.max(1, s * 0.05);
  const ex = facing * s * 0.08;
  if (a.face === 'wink') { ctx.fillRect(ex - s * 0.22, -s * 1.52, s * 0.1, s * 0.16); ctx.fillRect(ex + s * 0.1, -s * 1.45, s * 0.14, s * 0.04); }
  else if (a.face === 'wow') { ctx.beginPath(); ctx.arc(ex - s * 0.17, -s * 1.45, s * 0.07, 0, 7); ctx.arc(ex + s * 0.17, -s * 1.45, s * 0.07, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(ex, -s * 1.24, s * 0.06, 0, 7); ctx.stroke(); }
  else if (a.face === 'cool') { ctx.fillRect(ex - s * 0.3, -s * 1.52, s * 0.6, s * 0.12); }
  else if (a.face === 'calm') { ctx.fillRect(ex - s * 0.24, -s * 1.45, s * 0.14, s * 0.04); ctx.fillRect(ex + s * 0.1, -s * 1.45, s * 0.14, s * 0.04); }
  else { ctx.fillRect(ex - s * 0.22, -s * 1.52, s * 0.1, s * 0.16); ctx.fillRect(ex + s * 0.12, -s * 1.52, s * 0.1, s * 0.16); }
  if (a.face !== 'wow') { ctx.beginPath(); ctx.arc(ex, -s * 1.3, s * 0.12, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); }
  // 配件
  if (a.acc === 'glasses') { ctx.strokeStyle = '#1f1d2e'; ctx.lineWidth = Math.max(1, s * 0.04); ctx.strokeRect(ex - s * 0.3, -s * 1.56, s * 0.24, s * 0.18); ctx.strokeRect(ex + s * 0.06, -s * 1.56, s * 0.24, s * 0.18); }
  if (a.acc === 'headset') { ctx.strokeStyle = '#495057'; ctx.lineWidth = s * 0.08; ctx.beginPath(); ctx.arc(0, -s * 1.5, s * 0.5, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); ctx.fillStyle = '#495057'; ctx.fillRect(-s * 0.56, -s * 1.56, s * 0.12, s * 0.24); ctx.fillRect(s * 0.44, -s * 1.56, s * 0.12, s * 0.24); }
  if (a.acc === 'bow') { ctx.fillStyle = '#f06595'; ctx.beginPath(); ctx.moveTo(s * 0.2, -s * 1.9); ctx.lineTo(s * 0.45, -s * 2.05); ctx.lineTo(s * 0.45, -s * 1.75); ctx.closePath(); ctx.moveTo(s * 0.2, -s * 1.9); ctx.lineTo(-s * 0.05, -s * 2.05); ctx.lineTo(-s * 0.05, -s * 1.75); ctx.closePath(); ctx.fill(); }
  if (guide) {
    ctx.fillStyle = '#1f1d2e'; ctx.fillRect(-s * 0.5, -s * 1.98, s, s * 0.16);
    ctx.fillStyle = '#e03131'; ctx.fillRect(-s * 0.3, -s * 2.1, s * 0.6, s * 0.14);
    ctx.strokeStyle = '#1f1d2e'; ctx.lineWidth = s * 0.07; ctx.beginPath(); ctx.moveTo(s * 0.62, -s * 0.5); ctx.lineTo(s * 0.62, -s * 2.4); ctx.stroke();
    ctx.fillStyle = '#ffbf00'; ctx.beginPath(); ctx.moveTo(s * 0.62, -s * 2.4); ctx.lineTo(s * 1.25, -s * 2.18); ctx.lineTo(s * 0.62, -s * 1.96); ctx.fill();
  }
  if (label) {
    ctx.font = `700 ${Math.max(10, s * 0.42)}px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif`;
    ctx.textAlign = 'center';
    const w = ctx.measureText(label).width + s * 0.4;
    ctx.fillStyle = guide ? 'rgba(224,49,49,.92)' : 'rgba(20,18,40,.72)';
    roundRect(ctx, -w / 2, -s * 2.72 - (guide ? s * 0.3 : 0), w, s * 0.6, s * 0.2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(label, 0, -s * 2.28 - (guide ? s * 0.3 : 0));
  }
  ctx.restore();
}
export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// 隱寫工具：選通道＋拉高對比。中心值和素材產生器一致（畫框 R140、G120、B124）
export const PIVOTS = [140, 120, 124];
export function channelContrast(src, dst, channel, k) {
  const s = src.data, d = dst.data;
  const c = { R: 0, G: 1, B: 2 }[channel];
  for (let i = 0; i < s.length; i += 4) {
    if (c === undefined) {
      for (let j = 0; j < 3; j++) d[i + j] = clamp(k === 1 ? s[i + j] : (s[i + j] - PIVOTS[j]) * k + 128);
    } else {
      const v = clamp(k === 1 ? s[i + c] : (s[i + c] - PIVOTS[c]) * k + 128);
      d[i] = c === 0 ? v : 0; d[i + 1] = c === 1 ? v : 0; d[i + 2] = c === 2 ? v : 0;
      if (k > 1) { d[i] = d[i + 1] = d[i + 2] = v; }
    }
    d[i + 3] = 255;
  }
}
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

export const MORSE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--',
  N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..'
};
export const morseWords = (m) => m.split('').map((c) => (c === '.' ? '短' : '長')).join(' ');
export const morsePretty = (m) => m.replace(/\./g, '·').replace(/-/g, '－').split('').join(' ');

// 摩斯播放：同時驅動燈號、脈衝條與（可關閉的）低頻音
export function playMorse(code, { onLight, unit = 260, freq = 330 } = {}) {
  let t = 0; const timers = [];
  for (const c of code) {
    if (c === ' ') { t += unit * 2; continue; } // 字母之間多停一下
    const dur = c === '.' ? unit : unit * 3;
    timers.push(setTimeout(() => { onLight?.(true, c); tone(freq, dur / 1000, { vol: 0.1 }); }, t));
    timers.push(setTimeout(() => onLight?.(false, c), t + dur));
    t += dur + unit;
  }
  return { stop: () => timers.forEach(clearTimeout), duration: t };
}

export function b64decode(str) {
  const s = str.replace(/\s+/g, '');
  if (!s) return { error: '請先貼上或輸入信箱裡的文字。' };
  const bad = [...new Set(s.replace(/[A-Za-z0-9+/=]/g, ''))];
  if (bad.length) return { error: `有 Base64 不使用的字元：「${bad.join(' ')}」。Base64 只用 A–Z、a–z、0–9、+、/，結尾可能有 =。` };
  if (/=[^=]/.test(s) || /={3,}/.test(s)) return { error: '「=」只會出現在最後面，最多兩個。請檢查有沒有多打。' };
  if (s.length % 4 !== 0) return { error: `目前有 ${s.length} 個字元。Base64 的長度會是 4 的倍數，可能少打或多打了幾個字（例如結尾的 =）。` };
  try {
    const bin = atob(s);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return { text: new TextDecoder('utf-8', { fatal: false }).decode(bytes) };
  } catch {
    return { error: '解不開，請確認有沒有打錯字。' };
  }
}

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtTime = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
