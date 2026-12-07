// 實驗室：讓學生親手「發現」原理（恍然大悟），再帶著發現去解任務
import { h, store, sfx, toast, MORSE, morsePretty, b64decode, applyContrast, playMorse, settings } from './common.js';

const PV = [128, 64, 32, 16, 8, 4, 2, 1];
const A_Z = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const caesar = (s, n) => s.toUpperCase().replace(/[A-Z]/g, (c) => A_Z[((c.charCodeAt(0) - 65 + n) % 26 + 26) % 26]);
const MORSE_REV = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
const b64encode = (t) => btoa(String.fromCharCode(...new TextEncoder().encode(t)));
const printable = (n) => (n >= 33 && n <= 126 ? String.fromCharCode(n) : n === 32 ? '（空白）' : '·');

// ───────── 挑戰清單（共用）─────────
function challengeList(labs, disc) {
  const ul = h('ul', { class: 'challenges' });
  const items = {};
  for (const l of labs) {
    const li = h('li', { 'data-id': l.id },
      h('span', { class: 'tick', 'aria-hidden': 'true' }, '☐'),
      h('div', {}, h('b', {}, l.title), h('div', { class: 'insight', hidden: true }, '💡 ', l.insight), h('small', { class: 'count muted' })));
    items[l.id] = li; ul.append(li);
  }
  function update(disc, labs2) {
    for (const l of labs2 || labs) {
      const li = items[l.id]; if (!li) continue;
      const got = disc.includes(l.id);
      li.classList.toggle('done', got);
      li.querySelector('.tick').textContent = got ? '✅' : '☐';
      li.querySelector('.insight').hidden = !got;
      li.querySelector('.count').textContent = l.count != null ? `全班 ${l.count} 人發現` : '';
    }
  }
  update(disc);
  return { el: ul, update };
}

export function makeDiscover(ctx, labs) {
  const done = new Set(ctx.disc || []);
  return async (id) => {
    if (done.has(id)) return;
    done.add(id);
    const l = labs.find((x) => x.id === id);
    sfx.ok();
    showAha(l);
    try { await ctx.call('discover', { id }); } catch { /* 發現只是加分，不影響闖關 */ }
  };
}

function showAha(l) {
  const el = h('div', { class: 'aha', role: 'status' }, h('div', { class: 'aha-title' }, '💡 恍然大悟！'), h('div', {}, l.insight));
  document.body.append(el);
  setTimeout(() => el.remove(), settings.reduceMotion ? 3500 : 4200);
}

// ───────── 第一站：霓虹燈實驗室 ─────────
export function neonPanel({ onChange, initial = [0, 0, 0, 0, 0, 0, 0, 0], live = true, label = '實驗燈組' } = {}) {
  const bits = initial.slice();
  const sign = h('div', { class: 'neon-sign', 'aria-live': 'polite' });
  const num = h('div', { class: 'neon-num mono' });
  const lamps = h('div', { class: 'lamps', role: 'group', 'aria-label': label });
  const btns = PV.map((pv, i) => {
    const b = h('button', { class: 'lamp', type: 'button', 'aria-pressed': String(!!bits[i]), 'aria-label': `位值 ${pv}` },
      h('span', { class: 'pv' }, pv), h('span', { class: 'bulb', 'aria-hidden': 'true' }), h('span', { class: 'bit' }, bits[i]), h('span', { class: 'st' }, bits[i] ? '亮' : '暗'));
    b.addEventListener('click', () => { const prev = value(); bits[i] ^= 1; sfx.click(); render(); onChange?.(value(), prev, bits.slice()); });
    return b;
  });
  lamps.append(...btns);
  const value = () => bits.reduce((a, b, i) => a + (b ? PV[i] : 0), 0);
  function render() {
    btns.forEach((b, i) => { b.setAttribute('aria-pressed', String(!!bits[i])); b.querySelector('.bit').textContent = bits[i]; b.querySelector('.st').textContent = bits[i] ? '亮' : '暗'; });
    if (live) {
      const v = value();
      num.textContent = `${bits.join('')} ＝ ${PV.filter((_, i) => bits[i]).join(' + ') || '0'} ＝ ${v}`;
      sign.textContent = printable(v);
      sign.classList.toggle('on', v >= 33 && v <= 126);
    }
  }
  render();
  return { el: h('div', { class: 'stack' }, live ? h('div', { class: 'neon-wrap' }, sign, num) : null, lamps), bits, value, render, setSign: (t, on) => { sign.textContent = t; sign.classList.toggle('on', on); } };
}

function lab1(ctx, labs, discover) {
  const panel = neonPanel({
    onChange: (v, prev) => {
      if (v === 65) discover('s1a');
      if (prev === 65 && v === 97) discover('s1b');
      if (v === 90) discover('s1c');
    }
  });
  return h('div', { class: 'stack' }, h('p', { class: 'muted', style: { margin: 0 } }, '點下面的燈可以切換亮／暗。左邊的招牌會立刻顯示這組燈號代表的數字和字元。照著上面的挑戰試試看！'), panel.el);
}

// ───────── 第二站：電報鍵＋Base64 包裝機 ─────────
function telegraph(discover) {
  let down = 0, cur = '', text = '', timer = null;
  const symbols = h('div', { class: 'mono tele-symbols', 'aria-live': 'polite' }, '　');
  const out = h('div', { class: 'tele-out mono' }, '　');
  const key = h('button', { class: 'tele-key', type: 'button', 'aria-label': '電報鍵：短按是點，長按是線' }, '按住我', h('small', {}, '短按＝·　長按＝－'));
  const lamp = h('div', { class: 'beacon small', 'aria-hidden': 'true' });
  const start = (e) => { e.preventDefault(); if (down) return; down = performance.now(); lamp.classList.add('on'); clearTimeout(timer); toneOn(); };
  const end = (e) => {
    e.preventDefault(); if (!down) return;
    const dur = performance.now() - down; down = 0; lamp.classList.remove('on'); toneOff();
    cur += dur < 220 ? '.' : '-';
    symbols.textContent = morsePretty(cur);
    timer = setTimeout(commit, 800);
  };
  function commit() {
    const L = MORSE_REV[cur] || '?';
    text = (text + L).slice(-12); cur = '';
    out.textContent = text; symbols.textContent = '　';
    if (L === 'E') discover('s2a');
    if (text.endsWith('SOS')) discover('s2b');
  }
  // 聲音：按住期間持續的低音
  let osc = null, actx = null;
  function toneOn() {
    if (settings.mute) return;
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); osc = actx.createOscillator(); const g = actx.createGain(); g.gain.value = 0.08; osc.frequency.value = 330; osc.connect(g).connect(actx.destination); osc.start(); } catch { }
  }
  function toneOff() { try { osc?.stop(); } catch { } osc = null; }
  key.addEventListener('pointerdown', start); key.addEventListener('pointerup', end); key.addEventListener('pointerleave', (e) => down && end(e));
  key.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) start(e); });
  key.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') end(e); });
  const clear = h('button', { class: 'btn small', type: 'button', onclick: () => { text = ''; cur = ''; out.textContent = '　'; symbols.textContent = '　'; } }, '清除');
  // 也提供點擊輸入（無法長按的使用者）
  const dotBtn = h('button', { class: 'btn small', type: 'button', onclick: () => { cur += '.'; symbols.textContent = morsePretty(cur); clearTimeout(timer); timer = setTimeout(commit, 1200); } }, '· 點');
  const dashBtn = h('button', { class: 'btn small', type: 'button', onclick: () => { cur += '-'; symbols.textContent = morsePretty(cur); clearTimeout(timer); timer = setTimeout(commit, 1200); } }, '－ 線');
  return h('div', { class: 'stack' },
    h('div', { class: 'tele' }, lamp, key, h('div', {}, h('div', { class: 'muted' }, '正在敲：'), symbols, h('div', { class: 'muted' }, '燈塔收到：'), out)),
    h('div', { class: 'row' }, dotBtn, dashBtn, clear, h('span', { class: 'muted', style: { fontSize: '.85rem' } }, '停一下（約 1 秒）就換下一個字母')));
}

export const MYSTERY_B64 = '5a6Y5pa55bCP57eo';

function base64Machine(discover) {
  const input = h('input', { class: 'input', id: 'lab-b64-in', placeholder: '輸入任何文字，例如 MAPS', autocomplete: 'off', autocapitalize: 'off' });
  const output = h('div', { class: 'boxcontent', 'aria-live': 'polite' }, '　');
  const note = h('div', { class: 'feedback', 'aria-live': 'polite' });
  let mode = 'enc';
  const modeBtn = h('button', { class: 'btn small', type: 'button', onclick: () => { mode = mode === 'enc' ? 'dec' : 'enc'; modeBtn.textContent = mode === 'enc' ? '模式：包裝（文字 → Base64）' : '模式：拆開（Base64 → 文字）'; run(); } }, '模式：包裝（文字 → Base64）');
  function run() {
    const v = input.value;
    if (!v) { output.textContent = '　'; note.textContent = ''; note.className = 'feedback'; return; }
    if (mode === 'enc') {
      const enc = b64encode(v);
      output.textContent = enc;
      const pad = (enc.match(/=+$/) || [''])[0].length;
      note.className = 'feedback info';
      note.textContent = `${new TextEncoder().encode(v).length} 個位元組 → ${enc.length} 個字元${pad ? `，尾巴補了 ${pad} 個 =` : '（剛好湊滿，不用補 =）'}`;
      if (pad && /^[A-Za-z]{4}$/.test(v)) discover('s2c');
    } else {
      const r = b64decode(v);
      if (r.error) { output.textContent = '　'; note.className = 'feedback no'; note.textContent = r.error; return; }
      output.textContent = r.text; note.className = 'feedback ok'; note.textContent = '拆開了！沒有用到任何鑰匙。';
      if (v.replace(/\s/g, '') === MYSTERY_B64) discover('s2d');
    }
  }
  input.addEventListener('input', run);
  const mystery = h('button', { class: 'btn small', type: 'button', onclick: () => { mode = 'dec'; modeBtn.textContent = '模式：拆開（Base64 → 文字）'; input.value = MYSTERY_B64; run(); } }, `✉️ 神祕信件 ${MYSTERY_B64}`);
  return h('div', { class: 'stack' }, h('div', { class: 'row' }, modeBtn, mystery), h('label', { for: 'lab-b64-in', class: 'sr-only' }, '包裝機輸入'), input, output, note);
}

function lab2(ctx, labs, discover) {
  return h('div', { class: 'stack' },
    h('h4', { class: 'lab-sub' }, '📡 電報鍵：自己發摩斯碼'), h('p', { class: 'muted', style: { margin: 0, fontSize: '.88rem' } }, '按住黃色按鈕：短按＝·（點），長按＝－（線）。停約 1 秒，下方就會翻譯成字母。不方便長按的話，可以改按「· 點」「－ 線」。'), telegraph(discover),
    h('h4', { class: 'lab-sub' }, '📦 Base64 包裝機'), h('p', { class: 'muted', style: { margin: 0, fontSize: '.88rem' } }, '在框裡打字，馬上看到「包裝」後的樣子。按「模式」可以切換成「拆開」，把 Base64 還原成文字。'), base64Machine(discover));
}

// ───────── 第三站：密碼轉盤＋暴力破解 ─────────
export function cipherDisc({ initial = 0, onChange, size = 300 } = {}) {
  let k = initial;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '-150 -150 300 300'); svg.setAttribute('class', 'disc'); svg.setAttribute('role', 'img');
  const mk = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const [a, v] of Object.entries(attrs)) e.setAttribute(a, v); if (text != null) e.textContent = text; return e; };
  svg.append(mk('circle', { r: 146, class: 'disc-outer' }), mk('circle', { r: 108, class: 'disc-inner' }), mk('circle', { r: 64, class: 'disc-hub' }));
  const outer = mk('g', {}), inner = mk('g', { class: 'disc-rot' });
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 - Math.PI / 2;
    outer.append(mk('text', { x: Math.cos(a) * 127, y: Math.sin(a) * 127 + 6, class: 'disc-o' }, A_Z[i]));
    inner.append(mk('text', { x: Math.cos(a) * 87, y: Math.sin(a) * 87 + 6, class: 'disc-i' }, A_Z[i]));
  }
  svg.append(outer, inner, mk('path', { d: 'M0,-150 L-7,-136 L7,-136 Z', class: 'disc-ptr' }));
  const hubText = mk('text', { y: -4, class: 'disc-k' }), hubSub = mk('text', { y: 20, class: 'disc-ks' }, '金鑰');
  svg.append(hubText, hubSub);
  const out = h('output', { class: 'disc-out', 'aria-live': 'polite' });
  function render() {
    // 內圈（密文）相對外圈（原文）往後 k 格：外圈 A 對到內圈 A+k
    inner.setAttribute('transform', `rotate(${(-k * 360) / 26})`);
    hubText.textContent = k;
    svg.setAttribute('aria-label', `密碼轉盤，金鑰 ${k}：外圈原文 A 對到內圈密文 ${A_Z[k]}`);
    out.textContent = k === 0 ? '還沒轉（金鑰 0）' : `金鑰 ${k}：原文 A → 密文 ${A_Z[k]}（往後 ${k} 格）`;
  }
  function set(n) { k = ((n % 26) + 26) % 26; render(); onChange?.(k); }
  // 拖曳旋轉
  let drag = null;
  const ang = (e) => { const r = svg.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); };
  svg.addEventListener('pointerdown', (e) => { drag = { a: ang(e), k }; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', (e) => { if (!drag) return; let d = ang(e) - drag.a; d = Math.atan2(Math.sin(d), Math.cos(d)); const steps = Math.round((-d / (Math.PI * 2)) * 26); if (drag.k + steps !== k) { set(drag.k + steps); sfx.click(); } });
  svg.addEventListener('pointerup', () => { drag = null; });
  const wrap = h('div', { class: 'disc-wrap', tabindex: '0', 'aria-label': '密碼轉盤：左右方向鍵轉動' }, svg);
  wrap.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { set(k + 1); e.preventDefault(); } if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { set(k - 1); e.preventDefault(); } });
  render();
  const ctl = h('div', { class: 'shift-ctl' },
    h('button', { class: 'btn', type: 'button', 'aria-label': '金鑰減一', onclick: () => { set(k - 1); sfx.click(); } }, '◀ −1'), out,
    h('button', { class: 'btn', type: 'button', 'aria-label': '金鑰加一', onclick: () => { set(k + 1); sfx.click(); } }, '+1 ▶'));
  return { el: h('div', { class: 'stack' }, wrap, ctl, h('div', { class: 'muted', style: { fontSize: '.85rem' } }, '外圈＝原文、內圈＝密文。可以拖曳轉盤、按按鈕或用方向鍵。')), get k() { return k; }, set };
}

export function bruteForce({ initial = '', onPick, placeholder = '輸入密文' } = {}) {
  const input = h('input', { class: 'input mono', value: initial, placeholder, autocapitalize: 'characters', autocomplete: 'off', 'aria-label': '要破解的密文' });
  const list = h('div', { class: 'brute', role: 'list' });
  const fb = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const go = h('button', { class: 'btn', type: 'button', onclick: () => {
    list.innerHTML = '';
    const c = input.value.toUpperCase().replace(/[^A-Z]/g, '');
    if (!c) { fb.className = 'feedback no'; fb.textContent = '先輸入密文。'; return; }
    for (let k = 1; k <= 25; k++) {
      const plain = caesar(c, -k);
      const row = h('button', { type: 'button', role: 'listitem', class: 'brute-row', onclick: () => { list.querySelectorAll('.brute-row').forEach((x) => x.classList.remove('pick')); row.classList.add('pick'); onPick?.(k, plain, fb); } },
        h('span', { class: 'muted' }, `鑰匙 ${k}`), h('b', { class: 'mono' }, plain));
      list.append(row);
    }
    fb.className = 'feedback info'; fb.textContent = '25 把鑰匙全試完了！哪一行看起來像真正的英文字？點它。';
  } }, '🔑 25 把鑰匙全試');
  return { el: h('div', { class: 'stack' }, h('div', { class: 'row' }, input, go), fb, list) };
}

function lab3(ctx, labs, discover) {
  const input = h('input', { class: 'input mono', id: 'lab-c-in', value: 'ROSE', autocapitalize: 'characters', autocomplete: 'off' });
  const out = h('div', { class: 'boxcontent', 'aria-live': 'polite' });
  const disc = cipherDisc({ onChange: run });
  function run() {
    const v = input.value.toUpperCase().replace(/[^A-Z]/g, '');
    out.textContent = v ? `${v} → ${caesar(v, disc.k)}` : '　';
    if (disc.k === 3 && v === 'ROSE') discover('s3a');
    if (disc.k > 0 && /XYZ/.test(v)) discover('s3b');
  }
  input.addEventListener('input', run); run();
  const brute = bruteForce({ initial: 'FDW', onPick: (k, plain, fb) => {
    if (plain === 'CAT') { fb.className = 'feedback ok'; fb.textContent = `沒錯！鑰匙 ${k}，原文是 CAT。`; discover('s3c'); }
    else { fb.className = 'feedback no'; fb.textContent = `${plain}……這像英文單字嗎？再找找。`; }
  } });
  return h('div', { class: 'stack' },
    h('h4', { class: 'lab-sub' }, '🌀 密碼轉盤：設定金鑰來加密'), h('p', { class: 'muted', style: { margin: 0, fontSize: '.88rem' } }, '轉動轉盤設定金鑰（中間的數字），再在下面輸入英文字，就會看到加密後的結果。'), disc.el,
    h('div', { class: 'field' }, h('label', { for: 'lab-c-in' }, '要加密的字'), input), out,
    h('h4', { class: 'lab-sub' }, '🔨 暴力破解機：不知道金鑰也能破解？'), h('p', { class: 'muted', style: { margin: 0, fontSize: '.88rem' } }, '輸入一段密文，按下按鈕，機器會把 25 把鑰匙的結果全部列出來。找出唯一看起來像英文單字的那一行，點它。'), brute.el);
}

// ───────── 第四站：鑑識手電筒＋像素量尺 ─────────
function lab4(ctx, labs, discover) {
  const W = 640, H = 480, R = 70;
  const cv = h('canvas', { width: W, height: H, class: 'flash-canvas', role: 'img', 'aria-label': '練習畫框照片。移動滑鼠或手指當手電筒；方向鍵也可移動。' });
  const box = h('div', { class: 'viewer flash', tabindex: '0' }, cv);
  const readout = h('div', { class: 'feedback info', 'aria-live': 'polite' }, '🔦 手電筒模式：在照片上移動滑鼠或手指（鍵盤用方向鍵），照到的地方會把很小的顏色差異放大。沿著畫框照照看！');
  let mode = 'flash', lens = { x: 320, y: 240 }, src = null, proc = null, samples = [];
  const img = new Image();
  img.onload = () => {
    const c = cv.getContext('2d'); c.drawImage(img, 0, 0); src = c.getImageData(0, 0, W, H);
    const pc = document.createElement('canvas'); pc.width = W; pc.height = H; const pctx = pc.getContext('2d');
    const dst = pctx.createImageData(W, H); applyContrast(src, dst, 22); pctx.putImageData(dst, 0, 0); proc = pc; draw();
  };
  img.src = '/assets/practice.png';
  function draw() {
    if (!src) return;
    const c = cv.getContext('2d');
    c.putImageData(src, 0, 0);
    if (mode === 'flash') {
      c.save(); c.beginPath(); c.arc(lens.x, lens.y, R, 0, Math.PI * 2); c.clip(); c.drawImage(proc, 0, 0); c.restore();
      c.strokeStyle = '#ffe066'; c.lineWidth = 4; c.beginPath(); c.arc(lens.x, lens.y, R, 0, Math.PI * 2); c.stroke();
    }
    for (const [i, s] of samples.entries()) { c.strokeStyle = i ? '#4cc9f0' : '#ff4fa3'; c.lineWidth = 3; c.strokeRect(s.x - 6, s.y - 6, 12, 12); }
  }
  const toCanvas = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }; };
  function moveLens(p) { lens = p; draw(); if (Math.hypot(p.x - 328, p.y - 34) < 60) discover('s4a'); }
  box.addEventListener('pointermove', (e) => { if (mode === 'flash') moveLens(toCanvas(e)); });
  box.addEventListener('pointerdown', (e) => {
    const p = toCanvas(e);
    if (mode === 'flash') { moveLens(p); return; }
    const i = (Math.round(p.y) * W + Math.round(p.x)) * 4, d = src.data;
    samples.push({ x: p.x, y: p.y, rgb: [d[i], d[i + 1], d[i + 2]] }); if (samples.length > 2) samples.shift();
    draw(); measure();
  });
  box.addEventListener('keydown', (e) => {
    const m = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key];
    if (m && mode === 'flash') { moveLens({ x: Math.max(0, Math.min(W, lens.x + m[0])), y: Math.max(0, Math.min(H, lens.y + m[1])) }); e.preventDefault(); }
  });
  function measure() {
    const [a, b] = samples;
    if (!b) { readout.textContent = `第一點 RGB(${a.rgb.join(', ')})。再點第二點比較。`; return; }
    const diff = a.rgb.map((v, i) => Math.abs(v - b.rgb[i]));
    readout.textContent = `粉框 RGB(${a.rgb.join(', ')})　藍框 RGB(${b.rgb.join(', ')})　相差 ${diff.join(' / ')}`;
    const framey = (rgb) => rgb.every((v) => v > 105 && v < 150);
    const mx = Math.max(...diff);
    if (framey(a.rgb) && framey(b.rgb) && mx >= 2 && mx <= 9) discover('s4b');
  }
  const modeBtn = h('button', { class: 'btn small', type: 'button', onclick: () => {
    mode = mode === 'flash' ? 'ruler' : 'flash'; samples = [];
    modeBtn.textContent = mode === 'flash' ? '切換成 📏 像素量尺' : '切換成 🔦 手電筒';
    readout.textContent = mode === 'flash' ? '🔦 手電筒模式：在照片上移動。' : '📏 量尺模式：先點「字」的一點，再點旁邊「木紋」一點，比較 RGB 數字。（提示：先用手電筒找到字在哪）';
    draw();
  } }, '切換成 📏 像素量尺');
  return h('div', { class: 'stack' }, box, h('div', { class: 'row' }, modeBtn), readout);
}

// ───────── 組合 ─────────
const BUILDERS = [lab1, lab2, lab3, lab4];
export function labCard(ctx, station, labs, disc) {
  const discover = makeDiscover({ ...ctx, disc }, labs);
  const list = challengeList(labs, disc);
  const body = BUILDERS[station](ctx, labs, discover);
  const el = h('section', { class: 'section lab' },
    h('h3', {}, h('span', { class: 'step-no', 'aria-hidden': 'true' }, '🧪'), '實驗室：先玩，再發現'),
    h('p', { class: 'muted', style: { margin: '0 0 .5rem' } }, '照下面的挑戰動手試，成功時會跳出「💡 恍然大悟」卡，說明你剛剛發現的原理。實驗室不計分；大門只看任務交的旗子。'),
    list.el, body);
  return { el, update: (d, l) => list.update(d, l) };
}
