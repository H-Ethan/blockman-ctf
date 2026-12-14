// 四種開鎖小遊戲（30–90 秒）。不靠手速：每個都有慢速與輔助模式、可重來、失敗不扣分。
// mount(el, { mode, onWin, onMiss }) → 回傳 stop()
import { h, sfx, settings } from './common.js';

const rnd = (n) => Math.floor(Math.random() * n);
const T = (mode, normal, slow, assist) => (mode === 'assist' ? assist : mode === 'slow' ? slow : normal);

// ① 踏亮地板格：看三格路徑依序亮起，再照順序踩
function tiles(el, { mode, onWin, onMiss, say }) {
  const N = 4; let path = [], step = 0, showing = false, timers = [];
  const grid = h('div', { class: 'mg-tiles', role: 'grid', 'aria-label': '4×4 地板格' });
  const cells = [...Array(N * N)].map((_, i) => h('button', { type: 'button', class: 'tile', 'aria-label': `第 ${Math.floor(i / N) + 1} 排第 ${(i % N) + 1} 格`, onclick: () => press(i) }));
  grid.append(...cells); el.append(grid);
  function newPath() {
    let cur = rnd(N * N); path = [cur];
    while (path.length < 3) { const r = Math.floor(cur / N), c = cur % N; const nb = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < N && b < N).map(([a, b]) => a * N + b).filter((x) => !path.includes(x)); cur = nb[rnd(nb.length)]; path.push(cur); }
  }
  function show() {
    showing = true; step = 0; cells.forEach((c) => { c.className = 'tile'; c.textContent = ''; });
    say('看好：三格會依序亮起。');
    const gap = T(mode, 650, 1100, 900);
    path.forEach((i, k) => timers.push(setTimeout(() => { cells[i].classList.add('lit'); cells[i].textContent = k + 1; sfx.click(); }, 300 + k * gap)));
    timers.push(setTimeout(() => {
      showing = false;
      if (mode !== 'assist') cells.forEach((c) => { c.classList.remove('lit'); c.textContent = ''; });
      say(mode === 'assist' ? '照數字 1、2、3 的順序踩。' : '換你：照剛才的順序踩這三格。');
      cells[path[0]].focus({ preventScroll: true });
    }, 300 + path.length * gap + T(mode, 300, 700, 0)));
  }
  function press(i) {
    if (showing) return;
    if (i === path[step]) { cells[i].classList.add('stepped'); cells[i].textContent = step + 1; sfx.click(); step++; if (step === path.length) { say('三格都踩亮了！'); onWin(); } }
    else { cells[i].classList.add('miss'); sfx.no(); onMiss(); say('踩到別格了，沒關係。再看一次。'); timers.push(setTimeout(show, 900)); }
  }
  newPath(); show();
  return () => timers.forEach(clearTimeout);
}

// ② 節奏跳繩：繩子轉到最下面（燈變綠）時按「跳」，跳過三次
function rope(el, { mode, onWin, onMiss, say }) {
  const period = T(mode, 1700, 2600, 2400), win = T(mode, 0.22, 0.32, 0.6);
  let jumps = 0, t0 = performance.now(), raf = 0, cool = 0, done = false;
  const cv = h('canvas', { class: 'mg-rope', width: 360, height: 200, 'aria-hidden': 'true' });
  const lamp = h('div', { class: 'beat', 'aria-hidden': 'true' });
  const count = h('div', { class: 'mg-count', 'aria-live': 'polite' }, '跳過 0／3 次');
  const btn = h('button', { type: 'button', class: 'btn primary big mg-jump', onclick: jump }, mode === 'assist' ? '燈亮時點一下' : '跳！（空白鍵）');
  el.append(h('div', { class: 'mg-ropewrap' }, cv, lamp), count, btn);
  const g = cv.getContext('2d');
  const key = (e) => { if (e.code === 'Space' && document.activeElement?.tagName !== 'INPUT') { e.preventDefault(); jump(); } };
  addEventListener('keydown', key);
  say(mode === 'assist' ? '點按節奏模式：燈變綠時點一下就好。' : '繩子轉到最下面、燈變綠時，按「跳」。');
  const phase = () => (((performance.now() - t0) % period) / period); // 0.5 = 最下面
  const inWin = () => Math.abs(phase() - 0.5) < win / 2;
  function draw() {
    const ph = phase(), W = 360, H = 200, cx = W / 2;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#1b2530'; g.fillRect(0, H - 18, W, 18);
    const yRope = 40 + Math.sin(ph * Math.PI) * 130; // 0→上，0.5→下
    g.strokeStyle = '#ffd166'; g.lineWidth = 5; g.beginPath(); g.moveTo(40, 100); g.quadraticCurveTo(cx, yRope * 1.4 - 40, W - 40, 100); g.stroke();
    g.fillStyle = '#9aa6b2'; g.fillRect(30, 90, 12, 40); g.fillRect(W - 42, 90, 12, 40);
    const air = cool > performance.now() ? 24 : 0;
    g.fillStyle = '#ffd166'; g.fillRect(cx - 12, H - 92 - air, 24, 22); g.fillStyle = '#4cc9f0'; g.fillRect(cx - 14, H - 70 - air, 28, 32); g.fillStyle = '#3a3a5c'; g.fillRect(cx - 12, H - 38 - air, 24, 18);
    lamp.className = 'beat' + (inWin() ? ' go' : '');
    if (!done) raf = requestAnimationFrame(draw);
  }
  function jump() {
    if (done || cool > performance.now()) return;
    if (inWin()) {
      jumps++; cool = performance.now() + 420; sfx.click(); count.textContent = `跳過 ${jumps}／3 次`;
      if (jumps >= 3) { done = true; say('跳過三次了！'); draw(); onWin(); }
    } else { cool = performance.now() + 250; sfx.no(); onMiss(); say(mode === 'normal' ? '差一點！等燈變綠再按。也可以改用慢速模式。' : '等燈變綠再按。'); }
  }
  draw();
  return () => { done = true; cancelAnimationFrame(raf); removeEventListener('keydown', key); };
}

// ③ 光球靶場：點亮依序出現的三顆光球（滑鼠、觸控、Tab＋Enter 都可）
function orbs(el, { mode, onWin, onMiss, say }) {
  const life = T(mode, 2600, 6000, Infinity);
  let hits = 0, timer = 0, stopped = false;
  const arena = h('div', { class: 'mg-arena', 'aria-label': '光球靶場' });
  const count = h('div', { class: 'mg-count', 'aria-live': 'polite' }, '點亮 0／3 顆');
  el.append(arena, count);
  say('光球出現時點它一下。用鍵盤時按 Tab 移到光球，再按 Enter。');
  function spawn() {
    if (stopped) return;
    arena.innerHTML = '';
    const o = h('button', { type: 'button', class: 'orb' + (mode === 'assist' ? ' big' : ''), 'aria-label': `光球 ${hits + 1}`, style: { left: `${8 + rnd(76)}%`, top: `${10 + rnd(66)}%` }, onclick: () => hit(o) });
    arena.append(o); o.focus({ preventScroll: true });
    clearTimeout(timer);
    if (life !== Infinity) timer = setTimeout(() => { onMiss(); say('光球換位置了，再試一次。'); spawn(); }, life);
  }
  function hit(o) {
    clearTimeout(timer); o.classList.add('pop'); sfx.click(); hits++; count.textContent = `點亮 ${hits}／3 顆`;
    if (hits >= 3) { say('三顆光球都點亮了！'); stopped = true; setTimeout(onWin, 250); }
    else setTimeout(spawn, 350);
  }
  spawn();
  return () => { stopped = true; clearTimeout(timer); };
}

// ④ 尋找色塊圖樣：在一群色塊中，找出和目標一樣的圖樣（一般模式會定時換位置；靜態模式不會動）
const COLS = ['#ef476f', '#ffd166', '#06d6a0', '#4cc9f0', '#9b5de5'];
function pattern(el, { mode, onWin, onMiss, say }) {
  const every = T(mode, 2200, 4200, Infinity);
  let found = 0, timer = 0, stopped = false;
  const mk = () => [...Array(4)].map(() => rnd(COLS.length));
  let target = mk();
  const pat = (p, big) => h('span', { class: 'pat' + (big ? ' big' : ''), 'aria-hidden': 'true' }, p.map((c) => h('i', { style: { background: COLS[c] } })));
  const names = ['紅', '黃', '綠', '藍', '紫'];
  const desc = (p) => `左上${names[p[0]]}、右上${names[p[1]]}、左下${names[p[2]]}、右下${names[p[3]]}`;
  const tgt = h('div', { class: 'mg-target' }, h('span', {}, '目標圖樣'), pat(target, true), h('small', {}, desc(target)));
  const field = h('div', { class: 'mg-field' });
  const count = h('div', { class: 'mg-count', 'aria-live': 'polite' }, '找到 0／2 次');
  el.append(tgt, field, count);
  say(mode === 'assist' ? '靜態尋找模式：圖樣不會移動，慢慢找。' : '圖樣會換位置。找到和目標一樣的，就點它。');
  function deal() {
    if (stopped) return;
    field.innerHTML = '';
    const at = rnd(12);
    for (let i = 0; i < 12; i++) {
      let p = i === at ? target : mk();
      if (i !== at && p.join() === target.join()) p = [(p[0] + 1) % 5, p[1], p[2], p[3]];
      field.append(h('button', { type: 'button', class: 'pat-btn', 'aria-label': `圖樣 ${i + 1}：${desc(p)}`, onclick: () => pick(i === at) }, pat(p)));
    }
    clearTimeout(timer);
    if (every !== Infinity) timer = setTimeout(deal, every);
  }
  function pick(ok) {
    if (ok) {
      found++; sfx.click(); count.textContent = `找到 ${found}／2 次`;
      if (found >= 2) { stopped = true; clearTimeout(timer); say('找到了！'); onWin(); return; }
      target = mk(); tgt.replaceChildren(h('span', {}, '新的目標圖樣'), pat(target, true), h('small', {}, desc(target))); deal();
    } else { sfx.no(); onMiss(); say('不是這個，再比對四個角的顏色。'); }
  }
  deal();
  return () => { stopped = true; clearTimeout(timer); };
}

export const GAMES = { tiles, rope, orbs, pattern };
export const MODE_NAMES = { normal: '一般', slow: '慢速', assist: '輔助' };
export const ASSIST_NAMES = { tiles: '路徑保持顯示', rope: '點按節奏', orbs: '光球不會跑', pattern: '靜態尋找' };

// 小遊戲面板：說明 → 練習（不計）→ 正式；隨時可換模式或重來
export function miniPanel({ game, name, onWin }) {
  const L = { mode: settings.reduceMotion ? 'slow' : 'normal', tries: 0, practice: true, stop: null };
  const box = h('div', { class: 'mini' });
  const stage = h('div', { class: 'mini-stage' });
  const msg = h('p', { class: 'mini-say', role: 'status', 'aria-live': 'polite' });
  const say = (t) => { msg.textContent = t; };
  const modeRow = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': '遊戲模式' });
  const runBtns = h('div', { class: 'row' });
  function renderModes() {
    modeRow.replaceChildren(...Object.entries(MODE_NAMES).map(([k, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(L.mode === k), class: L.mode === k ? 'on' : '', onclick: () => { L.mode = k; renderModes(); run(L.practice); } }, k === 'assist' ? `${t}：${ASSIST_NAMES[game]}` : t)));
  }
  function run(practice) {
    L.stop?.(); stage.innerHTML = ''; L.practice = practice;
    box.classList.toggle('is-practice', practice);
    runBtns.replaceChildren(...[
      practice ? h('button', { type: 'button', class: 'btn primary', onclick: () => run(false) }, '開始（領卡）') : h('span', { class: 'mini-tag' }, '正式'),
      h('button', { type: 'button', class: 'btn quiet', onclick: () => run(practice) }, '重新開始'),
      practice ? null : h('button', { type: 'button', class: 'btn quiet', onclick: () => run(true) }, '回到練習')].filter(Boolean));
    if (!practice) L.tries++;
    L.stop = GAMES[game](stage, { mode: L.mode, say,
      onMiss: () => { if (!practice && L.mode === 'normal' && (L.miss = (L.miss || 0) + 1) === 3) say('可以改用上方的「慢速」或「輔助」模式，一樣能領卡。'); },
      onWin: () => {
        if (practice) { sfx.ok(); say('練習成功！按「開始（領卡）」正式來一次。'); runBtns.firstChild?.focus(); return; }
        sfx.ok(); box.classList.add('won'); onWin({ mode: L.mode, tries: L.tries });
      } });
  }
  renderModes();
  box.append(h('div', { class: 'mini-head' }, h('b', {}, `開鎖裝置：${name}`), modeRow), msg, stage, runBtns);
  run(true);
  box.stop = () => L.stop?.();
  return box;
}
