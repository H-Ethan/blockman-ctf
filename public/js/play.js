// 學生端主程式：調查桌、城市、背包、小組、場景對話、暫停與重播
import { $, h, api, qs, store, settings, saveSettings, Live, connLabel, toast, sfx } from './common.js';
import { createCity, PLAZA, WORLD, SPOTS } from './city.js';
import { renderDemo } from './demo.js';
import { renderA, renderB, renderC, renderD } from './acts1.js';
import { renderE, renderF, renderG, renderH, renderI } from './acts2.js';
import { avatarStudio, pretestCard, tutorialCard, reflectCard, postCard } from './personal.js';
import { section, btn, quoteBubble } from './ui.js';
import { dndBusy } from './dnd.js';

const code = (qs.get('room') || '').toUpperCase();
const cred = store.get(`ctf:cred:${code}`);
if (!code || !cred) location.replace('/?room=' + encodeURIComponent(code));
const hostToken = store.get(`ctf:host:${code}`);
const RENDER = { A: renderA, B: renderB, C: renderC, D: renderD, E: renderE, F: renderF, G: renderG, H: renderH, I: renderI };
const ACT_NAMES = { A: '郵件鑑識', B: '資料去向', C: '社交工程', D: '調查板', E: '二進位', F: '摩斯＋Base64', G: '凱薩', H: '隱寫', I: '危機簡報' };

let state = null, prev = null, tab = 'desk', selAct = null, selManual = false, pendingRender = false;
const locals = {}; // 各活動的本機暫存（選取、輸入中的文字），重新整理後保留在記憶體
const local = (k) => (locals[k] = locals[k] || {});

const callApi = (action, body = {}) => api('/api/player/' + action, { code, pid: cred.id, token: cred.token, ...body });
const imgUrl = (path, extra = {}) => `${path}?${new URLSearchParams({ code, pid: cred.id, token: cred.token, ...extra })}`;
function baseCtx(key) {
  return {
    code, pid: cred.id, me: state.me, group: state.group, local: local(key),
    call: (op, data) => callApi('act', { key, op, data }),
    personal: (action, body) => callApi(action, body),
    saveAvatar: (avatar, done) => callApi('avatar', { avatar, done }),
    img: imgUrl, rerender: () => renderDesk(true)
  };
}

// ───────── 即時連線 ─────────
const live = new Live({ code, role: 'player', pid: cred?.id, token: cred?.token }, {
  onState: (s) => { prev = state; state = s; onState(); },
  onPos: (list) => { if (!settings.lite) city.setPositions(list, cred.id); },
  onStatus: (st) => { const el = $('#tb-conn'); el.innerHTML = ''; el.append(h('span', { class: 'dot ' + st }), h('span', { class: 'sr-only' }, connLabel(st))); },
  onFatal: (status) => { store.del(`ctf:cred:${code}`); overlay(h('div', { class: 'card stack' }, h('h2', {}, status === 404 ? '找不到這個房間' : '身分已失效'), h('p', {}, '房間可能已清除，或請重新加入。'), h('a', { class: 'btn primary', href: '/?room=' + code }, '重新加入'))); }
});

function onState() {
  const s = state;
  if (s.muteAll) settings.mute = true;
  $('#tb-act').textContent = s.seg.act === 0 ? '進城' : s.seg.act === 3 ? '回顧' : `第${s.seg.act === 1 ? '一' : '二'}幕`;
  $('#tb-seg').textContent = s.seg.title;
  $('#tb-place').textContent = `📍 ${s.seg.place}`;
  $('#tb-group').textContent = s.group ? `${s.group.name}・${s.group.myRole?.name || ''}` : '等待分組';
  $('#bag-n').textContent = s.group?.evidence?.length || '';
  // 暫停／重播指示
  togglePause(s.paused);
  if (prev && prev.replayNonce !== s.replayNonce) showScene(true);
  if (prev && (prev.seg.index !== s.seg.index || prev.segPhase !== s.segPhase)) selManual = false;
  if (prev && prev.seg.index !== s.seg.index) { selAct = null; toast(`導覽員開啟：${s.seg.title}`); sfx.door?.(); showScene(false); }
  if (prev && prev.segPhase === 'guide' && s.segPhase === 'work' && prev.seg.index === s.seg.index) toast('活動開始！照著調查桌上的步驟做。');
  // 活動完成的劇情轉場（只在親眼看到時播放）
  for (const k of Object.keys(s.acts || {})) if (prev?.acts?.[k] && !prev.acts[k].done && s.acts[k].done) transition(k);
  updateCityState();
  if (tab === 'bag' || tab === 'team') renderDrawer();
  renderDesk(false);
  renderPractice();
}

// ───────── 調查桌 ─────────
function currentActKey() {
  const k = state.seg.key;
  return RENDER[k] ? k : null;
}
function renderDesk(force) {
  if (!state) return;
  const desk = $('#desk');
  const ae = document.activeElement;
  if (!force && ((ae && desk.contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) || dndBusy())) { pendingRender = true; return; }
  pendingRender = false;
  const focusKey = ae && desk.contains(ae) ? (ae.getAttribute('aria-label') || ae.textContent || '').trim().slice(0, 40) : null;
  const scroll = desk.scrollTop;
  desk.innerHTML = '';
  const s = state;
  desk.append(sceneCard(s));
  if (s.seg.key === 'create') desk.append(createDesk(s));
  else if (s.seg.key === 'post') desk.append(postDesk(s));
  else desk.append(actDesk(s));
  desk.scrollTop = scroll;
  if (focusKey) {
    const el = [...desk.querySelectorAll('button,input,select,textarea,[tabindex]')].find((x) => ((x.getAttribute('aria-label') || x.textContent || '').trim().slice(0, 40)) === focusKey);
    el?.focus({ preventScroll: true });
  }
}
addEventListener('dnd-end', () => { if (pendingRender) setTimeout(() => renderDesk(false), 50); });
$('#desk').addEventListener('focusout', () => setTimeout(() => { if (pendingRender && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) renderDesk(true); }, 60));

function sceneCard(s) {
  const open = local('scene').open ?? true;
  return h('details', { class: 'scene', open: open || null, ontoggle: (e) => { local('scene').open = e.target.open; } },
    h('summary', {}, h('b', {}, s.seg.actTitle ? `${s.seg.actTitle}　` : ''), `🎬 場景：${s.seg.title}`),
    h('div', { class: 'stack' }, s.seg.scene.map((l) => quoteBubble(l.who, l.when, l.say)),
      h('div', { class: 'objective' }, h('b', {}, '🎯 這一段要學會：'), s.seg.objective)));
}

function guidePanel(s) {
  const demo = h('div'); renderDemo(demo, s.seg.key, s.demoStep, s.seg.demo);
  return h('div', { class: 'stack' },
    section('導覽員說明中：請看投影或這裡', '👀', h('ul', { class: 'script-lines' }, s.seg.guide.map((g) => h('li', {}, g))), demo),
    h('p', { class: 'muted' }, '⏳ 導覽員按「開始活動」後，任務會出現在這裡。'));
}

function actDesk(s) {
  const wrap = h('div', { class: 'stack' });
  const keys = Object.keys(RENDER).filter((k) => s.acts?.[k]?.open);
  const cur = currentActKey();
  if (!s.group) { wrap.append(h('p', {}, '等待導覽員分組……')); return wrap; }
  if (s.segPhase === 'guide' && cur && !s.acts[cur]?.open) wrap.append(guidePanel(s));
  if (!keys.length) return wrap;
  // 預設：目前這一段；若被前置活動擋住，跳到該前置活動
  if (!selManual || !selAct || !keys.includes(selAct)) {
    const a = s.acts[cur];
    selAct = a?.open ? (a.locked ? a.lockedBy[0] : cur) : keys[keys.length - 1];
  }
  wrap.append(h('div', { class: 'act-tabs', role: 'tablist' }, keys.map((k) => {
    const a = s.acts[k];
    return h('button', { role: 'tab', class: 'act-tab' + (k === selAct ? ' on' : '') + (a.done ? ' done' : ''), 'aria-selected': String(k === selAct), onclick: () => { selAct = k; selManual = true; renderDesk(true); } },
      `${a.done ? '✅' : a.locked ? '🔒' : '●'} ${k}｜${ACT_NAMES[k]}`);
  })));
  const a = s.acts[selAct];
  const panel = h('div', { class: 'act-panel', role: 'tabpanel' });
  if (a.locked) {
    panel.append(h('div', { class: 'feedback info' }, `🔒 要先完成活動 ${a.lockedBy.join('、')}，拿到它的線索，才能開始這裡。`), btn(`前往活動 ${a.lockedBy[0]}`, () => { selAct = a.lockedBy[0]; selManual = true; renderDesk(true); }, 'primary'));
  } else {
    if (a.assisted) panel.append(h('div', { class: 'feedback info' }, '🧑‍🏫 導覽員已協助你們取得這一關的線索。'));
    if (s.seg.key !== selAct && !a.done) panel.append(h('div', { class: 'feedback info' }, `這是活動 ${selAct}，你們還沒完成。完成後再到目前進度的活動。`));
    const body = h('div', { class: 'act-body' });
    try { RENDER[selAct](body, a, baseCtx(selAct)); } catch (e) { console.error(e); body.append(h('div', { class: 'feedback no' }, '畫面發生錯誤，請重新整理。')); }
    panel.append(body);
    panel.append(hintBox(selAct, a));
    if (a.done && a.summary) panel.append(h('div', { class: 'summary' }, h('b', {}, '📘 概念小結：'), a.summary));
    if (selAct === 'D' && a.done) panel.append(reflectCard(baseCtx('rf1'), 1));
    if (selAct === 'I' && a.done) panel.append(reflectCard(baseCtx('rf2'), 2));
  }
  wrap.append(panel);
  return wrap;
}

function hintBox(key, a) {
  return h('div', { class: 'section hints' },
    h('div', { class: 'row' }, h('b', {}, '💡 卡住了？'), btn(a.hintLevel >= 3 ? '提示都打開了' : `看第 ${a.hintLevel + 1} 層提示`, async () => { try { await callApi('hint', { key }); } catch (e) { toast(e.message, 'warn'); } }, 'small', { disabled: a.hintLevel >= 3 }),
      h('span', { class: 'muted' }, '提示共三層，不扣分，也不直接給答案。')),
    a.hints.length ? h('ol', { class: 'hint-list' }, a.hints.map((t) => h('li', {}, t))) : null);
}

function createDesk(s) {
  const ctx = baseCtx('create');
  return h('div', { class: 'stack' },
    section('進城任務清單', '✅', tutorialCard(ctx)),
    section('做出你的色塊人', '🎨', avatarStudio(ctx, () => { })),
    section('入城小問卷（3 題）', '📝', pretestCard(ctx, s.pretest || [])),
    s.segPhase === 'guide' ? h('p', { class: 'muted' }, '做完後可以先到「🗺 城市」走到應變中心，等導覽員開始第一幕。') : null);
}
function postDesk(s) {
  const ctx = baseCtx('post');
  return h('div', { class: 'stack' }, postCard(ctx, s));
}

// ───────── 場景／轉場／暫停 ─────────
function overlay(content, { dismiss = true, cls = '' } = {}) {
  const root = $('#overlay-root');
  const ov = h('div', { class: 'overlay ' + cls, role: 'dialog', 'aria-modal': 'true' }, content);
  if (dismiss) ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
  root.append(ov);
  ov.querySelector('button,a')?.focus();
  return ov;
}
function showScene(isReplay) {
  const s = state;
  const ov = overlay(h('div', { class: 'card stack scene-pop' }, h('div', { class: 'pill' }, isReplay ? '🔁 導覽員請大家重看指示' : `📍 ${s.seg.place}`), h('h2', {}, s.seg.title),
    ...s.seg.scene.map((l) => quoteBubble(l.who, l.when, l.say)), h('div', { class: 'objective' }, s.seg.objective),
    btn('我知道了', () => ov.remove(), 'primary')));
}
function transition(k) {
  const msg = { A: '📨 郵件拆解完成，拿到「網址書籤」！', B: '➡️ 資料去向看清楚了！', C: '📞 跨管道查證成功！', D: '📋 交接完成——策展人來電，第二幕即將開始。', E: '📡 訊號修復！收件區代號到手。', F: '✉️ 信封拆開了！拿到舊招牌原名。', G: '🗄️ 檔案櫃打開了！拿到作品名。', H: '🖼️ 找到核准紀錄！', I: '🎉 城市創作節開幕了！' }[k];
  sfx.door();
  const el = h('div', { class: 'celebrate', role: 'status' }, h('div', { class: 'msg' }, msg));
  document.body.append(el); setTimeout(() => el.remove(), 2800);
}
let pauseOv = null;
function togglePause(on) {
  if (on && !pauseOv) pauseOv = overlay(h('div', { class: 'card stack', style: { textAlign: 'center' } }, h('h2', {}, '⏸ 導覽員暫停中'), h('p', {}, '請看前面，等導覽員說明。你的進度都保留著。')), { dismiss: false, cls: 'pause' });
  if (!on && pauseOv) { pauseOv.remove(); pauseOv = null; }
}

// ───────── 分頁與抽屜 ─────────
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
function setTab(t) {
  if (t === 'set') { openSettings(); return; }
  tab = t;
  document.querySelectorAll('.tab').forEach((b) => { b.classList.toggle('on', b.dataset.tab === t); b.toggleAttribute('aria-current', b.dataset.tab === t); });
  $('#desk').hidden = t === 'city';
  $('#cityView').hidden = t !== 'city';
  $('#drawer').hidden = !(t === 'bag' || t === 'team');
  if (t === 'bag') tutorial('bag');
  if (t === 'desk' && state?.me?.tutorial?.moved) tutorial('task');
  if (t === 'bag' || t === 'team') renderDrawer();
  if (t === 'city') setTimeout(() => window.dispatchEvent(new Event('resize')), 30);
}
$('#drawer-close').onclick = () => setTab('desk');
function renderDrawer() {
  const body = $('#drawer-body'); body.innerHTML = '';
  if (!state) return;
  if (tab === 'bag') {
    $('#drawer-title').textContent = '🎒 背包：小隊的證據卡';
    const ev = state.group?.evidence || [];
    body.append(h('p', { class: 'muted' }, '每張證據都可以打開「這能證明什麼／還不能證明什麼」。上一關的結果會變成下一關的工具。'),
      ...ev.map((e) => { const L = local('bag'); return h('div', { class: 'ev-card' }, h('div', { class: 'ev-head' }, h('span', { 'aria-hidden': 'true' }, e.icon), h('b', {}, e.title)), h('p', {}, e.body),
        h('details', { open: L[e.id] || null, ontoggle: (x) => { L[e.id] = x.target.open; } }, h('summary', {}, '這能證明什麼？還不能證明什麼？'),
          h('div', { class: 'ev-note ok' }, '✔ 能證明：', e.proves), h('div', { class: 'ev-note' }, '？還不能證明：', e.notYet))); }));
  }
  if (tab === 'team') {
    $('#drawer-title').textContent = `👥 ${state.group?.name || '小組'}`;
    const g = state.group;
    if (!g) { body.append(h('p', {}, '等待導覽員分組。')); return; }
    body.append(h('p', { class: 'muted' }, '角色每段會輪換。每個角色都可以操作，請不要把裝置交給同一個人。'),
      ...g.members.map((m) => h('div', { class: 'member' }, h('span', { class: 'dot ' + (m.online ? 'on' : 'off') }), h('b', {}, m.n + (m.id === state.me.id ? '（你）' : '')), h('span', { class: 'pill' }, m.role?.name || ''), h('div', { class: 'muted' }, m.role?.duty || ''))),
      h('p', { class: 'muted' }, '合作時只分享遊戲裡的線索，不需要也不應該分享真實的帳號、密碼或驗證碼。'));
  }
}
function tutorial(step) { if (state && !state.me.tutorial?.[step]) callApi('tutorial', { step }).catch(() => { }); }

// ───────── 城市 ─────────
const city = createCity($('#city'), { mode: 'player' });
const PKEY = `ctf2:pos:${code}:${cred?.id}`;
let pos = store.get(PKEY) || { x: PLAZA.x - 300 + Math.random() * 80, y: PLAZA.y + 60 };
let autoTarget = null, facing = 1, moving = false; const keys = new Set(); let padDir = null;
const PLACE_IDX = { create: -1, A: -1, B: -1, C: -1, D: -1, E: 0, F: 1, G: 2, H: 3, I: 4, post: 4 };
function meet() { const i = PLACE_IDX[state?.seg.key] ?? -1; return i < 0 ? PLAZA : SPOTS[i].meet; }
function updateCityState() {
  const s = state; const i = s.seg.index;
  const idx = (k) => s.segments.findIndex((x) => x.key === k);
  city.setState({ station: PLACE_IDX[s.seg.key] ?? -1, phase: s.segPhase, opened: ['E', 'F', 'G', 'H'].map((k) => i > idx(k)), progress: { solved: s.progress.done, total: s.progress.total, issued: true },
    screen: [s.seg.place, s.seg.title.split('｜')[0], `${s.progress.done}／${s.progress.total} ${s.progress.unit}完成`] });
  const m = meet(); const far = Math.hypot(pos.x - m.x, pos.y - m.y) > 220;
  const w = $('#walk'); w.hidden = !far; w.textContent = far ? `前往 ${s.seg.place}：${s.seg.title}` : '';
}
$('#btn-follow').onclick = () => { const m = meet(); autoTarget = { x: m.x + (Math.random() * 80 - 40), y: m.y + 40 }; toast('跟上隊伍 🚶'); };
const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
addEventListener('keydown', (e) => { if (tab !== 'city' || typing()) return; const k = e.key.toLowerCase(); if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) { keys.add(k); autoTarget = null; e.preventDefault(); } });
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
document.querySelectorAll('.dpad button').forEach((b) => {
  const [dx, dy] = b.dataset.dir.split(',').map(Number);
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); padDir = [dx, dy]; autoTarget = null; b.setPointerCapture(e.pointerId); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => b.addEventListener(ev, () => { padDir = null; }));
  b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { pos.x += dx * 40; pos.y += dy * 40; e.preventDefault(); } });
});
$('#city').addEventListener('click', (e) => { const r = e.currentTarget.getBoundingClientRect(); autoTarget = city.screenToWorld(e.clientX - r.left, e.clientY - r.top); });
let lastT = performance.now(), lastSent = 0, lastPos = { x: 0, y: 0 };
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  let dx = 0, dy = 0;
  if (keys.has('arrowleft') || keys.has('a')) dx--; if (keys.has('arrowright') || keys.has('d')) dx++;
  if (keys.has('arrowup') || keys.has('w')) dy--; if (keys.has('arrowdown') || keys.has('s')) dy++;
  if (padDir) { dx += padDir[0]; dy += padDir[1]; }
  if (!dx && !dy && autoTarget) { const ax = autoTarget.x - pos.x, ay = autoTarget.y - pos.y, d = Math.hypot(ax, ay); if (d < 6) autoTarget = null; else { dx = ax / d; dy = ay / d; } }
  const len = Math.hypot(dx, dy); moving = len > 0;
  if (moving) { pos.x = Math.max(20, Math.min(WORLD.w - 20, pos.x + (dx / len) * 280 * dt)); pos.y = Math.max(60, Math.min(WORLD.h - 10, pos.y + (dy / len) * 280 * dt)); if (dx) facing = dx > 0 ? 1 : -1; }
  city.setMe({ x: pos.x, y: pos.y, avatar: state?.me?.avatar, nick: state?.me?.nickname, facing, moving });
  if (now - lastSent > 300 && Math.hypot(pos.x - lastPos.x, pos.y - lastPos.y) > 4) {
    lastSent = now; lastPos = { ...pos }; store.set(PKEY, pos);
    if (state) {
      tutorial('moved');
      if (Math.hypot(pos.x - PLAZA.x, pos.y - PLAZA.y) < 160) tutorial('center');
      updateCityState();
      if (!settings.lite) fetch('/api/player/move', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, pid: cred.id, token: cred.token, x: pos.x, y: pos.y }) }).catch(() => { });
    }
  }
}
requestAnimationFrame(tick);

// ───────── 設定 ─────────
function openSettings() {
  const ov = overlay(h('div', { class: 'card stack' }, h('h2', { style: { margin: 0 } }, '設定'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!settings.reduceMotion, onchange: (e) => { settings.reduceMotion = e.target.checked; saveSettings(); } }), '減少動態效果'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!settings.mute, onchange: (e) => { settings.mute = e.target.checked; saveSettings(); } }), '靜音（摩斯訊號仍有燈號與文字）'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!settings.lite, onchange: (e) => { settings.lite = e.target.checked; saveSettings(); live.connect(); if (settings.lite) city.clearOthers(); } }), '低網速模式（不顯示其他人走動）'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!settings.big, onchange: (e) => { settings.big = e.target.checked; saveSettings(); document.documentElement.classList.toggle('big-text', settings.big); } }), '放大文字'),
    h('p', { class: 'muted' }, state ? `暱稱：${state.me.nickname}　房間：${code}` : ''),
    h('div', { class: 'row' }, btn('完成', () => ov.remove(), 'primary'), h('a', { class: 'btn ghost', href: '/' }, '回入口'))));
}
document.documentElement.classList.toggle('big-text', !!settings.big);

// ───────── 單人試玩：自己當導覽員 ─────────
function renderPractice() {
  if (!hostToken || !state?.practice) return;
  const bar = $('#practice-bar'); bar.hidden = false; bar.innerHTML = '';
  const act = (label, action, body = {}) => btn(label, async () => { try { await api('/api/host/' + action, { code, token: hostToken, ...body }); } catch (e) { toast(e.message, 'warn'); } }, 'small');
  bar.append(h('span', {}, '🧪 試玩：你也是導覽員'));
  if (state.segPhase === 'guide') {
    if (state.demoStep < state.seg.demo.length - 1) bar.append(act('示範 ▶', 'demo', { step: state.demoStep + 1 }));
    if (!['create', 'post'].includes(state.seg.key)) bar.append(act('開始活動', 'start'));
  }
  if (state.seg.index < state.segments.length - 1) bar.append(act('開放下一段 ⏭', 'next'));
}
