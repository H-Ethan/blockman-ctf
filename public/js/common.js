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

export async function api(path, body) {
  let r;
  try {
    r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  } catch {
    throw new Error('連線不穩，請稍後再試一次。');
  }
  let j = {};
  try { j = await r.json(); } catch { }
  if (!r.ok || j.ok === false) { const e = new Error(j.error || '發生錯誤，請重試。'); e.status = r.status; throw e; }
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

// ── 色塊人 ──
export function drawBlockman(ctx, x, y, s, av, { facing = 1, step = 0, label = '', guide = false, glow = false } = {}) {
  const a = av || { head: '#ffd166', body: '#4cc9f0', feet: '#3a3a5c' };
  ctx.save();
  ctx.translate(x, y);
  if (glow) { ctx.fillStyle = 'rgba(255,230,100,.45)'; ctx.beginPath(); ctx.arc(0, -s * 0.9, s * 1.25, 0, 7); ctx.fill(); }
  // 影子
  ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.55, s * 0.18, 0, 0, 7); ctx.fill();
  const lift = Math.sin(step) * s * 0.08;
  // 腳
  ctx.fillStyle = a.feet;
  ctx.fillRect(-s * 0.42, -s * 0.36 - Math.max(0, lift), s * 0.34, s * 0.36);
  ctx.fillRect(s * 0.08, -s * 0.36 - Math.max(0, -lift), s * 0.34, s * 0.36);
  // 身體
  ctx.fillStyle = a.body; roundRect(ctx, -s * 0.5, -s * 1.08, s, s * 0.76, s * 0.12); ctx.fill();
  // 頭
  ctx.fillStyle = a.head; roundRect(ctx, -s * 0.45, -s * 1.86, s * 0.9, s * 0.82, s * 0.16); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = Math.max(1, s * 0.05);
  roundRect(ctx, -s * 0.45, -s * 1.86, s * 0.9, s * 0.82, s * 0.16); ctx.stroke();
  // 眼睛
  ctx.fillStyle = '#1f1d2e';
  const ex = facing * s * 0.08;
  ctx.fillRect(ex - s * 0.22, -s * 1.52, s * 0.1, s * 0.16);
  ctx.fillRect(ex + s * 0.12, -s * 1.52, s * 0.1, s * 0.16);
  if (guide) {
    // 導覽員：小旗子與帽子
    ctx.fillStyle = '#1f1d2e'; ctx.fillRect(-s * 0.5, -s * 1.98, s, s * 0.16);
    ctx.fillStyle = '#e03131'; ctx.fillRect(-s * 0.3, -s * 2.1, s * 0.6, s * 0.14);
    ctx.strokeStyle = '#1f1d2e'; ctx.lineWidth = s * 0.07; ctx.beginPath(); ctx.moveTo(s * 0.62, -s * 0.5); ctx.lineTo(s * 0.62, -s * 2.4); ctx.stroke();
    ctx.fillStyle = '#ffbf00'; ctx.beginPath(); ctx.moveTo(s * 0.62, -s * 2.4); ctx.lineTo(s * 1.25, -s * 2.18); ctx.lineTo(s * 0.62, -s * 1.96); ctx.fill();
  }
  if (label) {
    ctx.font = `700 ${Math.max(10, s * 0.42)}px ${getComputedStyle(document.body).fontFamily}`;
    ctx.textAlign = 'center';
    const w = ctx.measureText(label).width + s * 0.4;
    ctx.fillStyle = guide ? 'rgba(224,49,49,.92)' : 'rgba(20,18,40,.72)';
    roundRect(ctx, -w / 2, -s * 2.62 - (guide ? s * 0.3 : 0), w, s * 0.6, s * 0.2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(label, 0, -s * 2.18 - (guide ? s * 0.3 : 0));
  }
  ctx.restore();
}
export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// 隱寫工具：以畫框色為中心放大差異（各通道中心值與素材產生器一致）
export const PIVOTS = [126, 124, 122];
export function applyContrast(src, dst, k) {
  const s = src.data, d = dst.data;
  for (let i = 0; i < s.length; i += 4) {
    d[i] = clamp((s[i] - PIVOTS[0]) * k + PIVOTS[0]);
    d[i + 1] = clamp((s[i + 1] - PIVOTS[1]) * k + PIVOTS[1]);
    d[i + 2] = clamp((s[i + 2] - PIVOTS[2]) * k + PIVOTS[2]);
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
