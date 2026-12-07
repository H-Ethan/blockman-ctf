// 學生端主程式：一個畫面只突出一個任務。情境卡 → 逐句對話 → 目前這一步 → 結果與追問。
// 背包、地圖、小組、設定放在側邊抽屜，預設關閉；桌機上抽屜靠邊停靠，不蓋住任務。
import { $, h, api, qs, store, settings, saveSettings, Live, connLabel, toast, sfx } from './common.js';
import { createCity, PLAZA, WORLD, SPOTS } from './city.js';
import { renderDemo } from './demo.js';
import { renderA, renderB, renderC, renderD } from './acts1.js';
import { renderE, renderF, renderG, renderH, renderI } from './acts2.js';
import { avatarStudio, pretestCard, reflectCard, postCard } from './personal.js';
import { btn, quoteBubble } from './ui.js';
import { dndBusy } from './dnd.js';

const code = (qs.get('room') || '').toUpperCase();
const cred = store.get(`ctf:cred:${code}`);
if (!code || !cred) location.replace('/?room=' + encodeURIComponent(code));
const RENDER = { A: renderA, B: renderB, C: renderC, D: renderD, E: renderE, F: renderF, G: renderG, H: renderH, I: renderI };
const ACT_NAMES = { A: '郵件鑑識', B: '資料去向', C: '社交工程', D: '調查板', E: '二進位', F: '摩斯＋Base64', G: '凱薩密碼', H: '隱寫術', I: '危機簡報' };
const ACT_KEYS = Object.keys(RENDER);

let state = null, prev = null, tab = null, selAct = null, pendingRender = false;
const locals = {}; // 各活動的本機暫存（選取、輸入中的文字）
const local = (k) => (locals[k] = locals[k] || {});
const SEEN_KEY = `ctf2:seen:${code}:${cred?.id}`;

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
  onStatus: (st) => { const el = $('#tb-conn'); el.innerHTML = ''; el.append(h('span', { class: 'dot ' + st }), h('span', { class: 'sr-only' }, connLabel(st))); el.title = connLabel(st); },
  onFatal: (status) => { store.del(`ctf:cred:${code}`); overlay(h('div', { class: 'card stack' }, h('h2', {}, status === 404 ? '找不到這個房間' : '身分已失效'), h('p', {}, '房間可能已經結束或清除。請回到入口重新加入。'), h('a', { class: 'btn primary', href: '/?room=' + code }, '回到入口')), { dismiss: false }); }
});

const actLabel = (s) => (s.seg.act === 0 ? '進城' : s.seg.act === 3 ? '回顧' : `第${s.seg.act === 1 ? '一' : '二'}幕`);
const shortTitle = (s) => s.seg.title.replace(/^活動 [A-I]｜/, '');
function onState() {
  const s = state;
  if (s.muteAll) settings.mute = true;
  $('#tb-act').textContent = actLabel(s);
  $('#tb-task').textContent = shortTitle(s);
  const done = ACT_KEYS.filter((k) => s.acts?.[k]?.done).length;
  $('#tb-prog').textContent = s.group ? `${done}／9 關` : '';
  $('#tb-prog').title = '小隊完成的活動數';
  updateBadge();
  togglePause(s.paused);
  if (prev && prev.replayNonce !== s.replayNonce) { local('scene').line = 0; showScene(true); }
  if (prev && prev.seg.index !== s.seg.index) { selAct = null; local('scene').line = 0; toast(`下一段：${s.seg.title}`); sfx.door?.(); }
  if (prev && prev.segPhase === 'guide' && s.segPhase === 'work' && prev.seg.index === s.seg.index) toast('任務開始了！');
  for (const k of ACT_KEYS) if (prev?.acts?.[k] && !prev.acts[k].done && s.acts[k].done) transition(k);
  updateCityState();
  if (tab === 'bag' || tab === 'team') renderDrawer();
  renderDesk(false);
  renderPractice();
}

// ───────── 任務畫面 ─────────
function renderDesk(force) {
  if (!state) return;
  const desk = $('#desk');
  const ae = document.activeElement;
  if (!force && ((ae && desk.contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) || dndBusy())) { pendingRender = true; return; }
  pendingRender = false;
  const focusKey = ae && desk.contains(ae) ? (ae.getAttribute('aria-label') || ae.textContent || '').trim().slice(0, 40) : null;
  const scroll = desk.scrollTop, wy = scrollY;
  desk.innerHTML = '';
  const s = state;
  if (s.seg.key === 'create') desk.append(createDesk(s));
  else if (s.seg.key === 'post') desk.append(sceneMini(s), postCard(baseCtx('post'), s));
  else desk.append(actDesk(s));
  desk.scrollTop = scroll; if (!force) scrollTo(0, wy);
  if (focusKey) {
    const el = [...desk.querySelectorAll('button,input,select,textarea,[tabindex]')].find((x) => ((x.getAttribute('aria-label') || x.textContent || '').trim().slice(0, 40)) === focusKey);
    el?.focus({ preventScroll: true });
  }
}
addEventListener('dnd-end', () => { if (pendingRender) setTimeout(() => renderDesk(false), 50); });
$('#desk').addEventListener('focusout', () => setTimeout(() => { if (pendingRender && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) renderDesk(true); }, 60));

// 情境卡：時間＋一句標題＋一段背景
const sceneCardEl = (s) => h('div', { class: 'scene-card' }, h('div', { class: 'sc-time' }, s.seg.card.time), h('h2', { class: 'sc-head' }, s.seg.card.head), h('p', {}, s.seg.card.text));
// 本關練習短標籤，點開才看完整學習目標
const tagEl = (s) => h('details', { class: 'tag-more' }, h('summary', { class: 'tag-chip' }, s.seg.tag), h('p', {}, s.seg.objective));
// 已開始實作後，情境收成一行，需要時再展開
function sceneMini(s) {
  const L = local('scene');
  return h('div', { class: 'scene-mini' },
    h('details', { open: L.miniOpen || null, ontoggle: (e) => { L.miniOpen = e.target.open; } },
      h('summary', {}, h('span', { class: 'sc-time' }, s.seg.card.time), ' ', s.seg.card.head, h('span', { class: 'muted' }, '　情境')),
      h('div', { class: 'stack' }, h('p', {}, s.seg.card.text), ...s.seg.scene.map((l) => quoteBubble(l.who, l.when, l.say)))),
    tagEl(s));
}
// 對話逐句出現：一次一則，按「下一句」
function dialogue(s, onDone) {
  const L = local('scene');
  const n = s.seg.scene.length;
  L.line = Math.min(L.line ?? 0, n - 1);
  const shown = s.seg.scene.slice(0, L.line + 1);
  const more = L.line < n - 1;
  return h('div', { class: 'dialogue', 'aria-live': 'polite' }, ...shown.map((l) => quoteBubble(l.who, l.when, l.say)),
    more ? btn(`下一句 ▸（${L.line + 1}／${n}）`, () => { L.line++; renderDesk(true); }, onDone ? 'primary' : 'quiet') : onDone ? onDone() : null);
}

function actDesk(s) {
  const wrap = h('div', { class: 'act-wrap' });
  const cur = RENDER[s.seg.key] ? s.seg.key : null;
  if (!s.group) { wrap.append(h('p', { class: 'waiting' }, '等待導覽員分組……')); return wrap; }
  const a0 = cur && s.acts[cur];
  // 導覽階段：情境卡＋逐句對話＋示範；任務還沒開始
  if (s.segPhase === 'guide' && cur && !a0?.open) {
    const demo = h('div');
    if (s.seg.demo.length) renderDemo(demo, s.seg.key, s.demoStep, s.seg.demo);
    wrap.append(h('div', { class: 'scene-stage' }, s.seg.actTitle ? h('p', { class: 'act-title' }, s.seg.actTitle) : null, sceneCardEl(s), dialogue(s, null)),
      s.seg.demo.length ? h('section', { class: 'demo-area' }, h('h3', {}, '導覽員示範'), h('p', { class: 'muted' }, '看投影或這裡。示範用的是另一個例子，不是正式題目。'), demo) : null,
      h('p', { class: 'waiting' }, '導覽員按「開始實作」後，任務就會出現在這裡。'));
    return wrap;
  }
  const open = ACT_KEYS.filter((k) => s.acts?.[k]?.open);
  if (!open.length) return wrap;
  // 預設看目前這一段；被前置活動擋住時，先做前置
  if (!selAct || !open.includes(selAct)) selAct = a0?.open ? (a0.locked ? a0.lockedBy[0] : cur) : open[open.length - 1];
  const a = s.acts[selAct];
  wrap.append(sceneMini(s));
  // 其他活動（回看或補做）：低調的一排
  const others = open.filter((k) => k !== selAct);
  if (others.length) wrap.append(h('div', { class: 'other-acts', role: 'group', 'aria-label': '其他活動' }, h('span', { class: 'muted' }, '其他活動：'),
    others.map((k) => h('button', { type: 'button', class: 'linkbtn', onclick: () => { selAct = k; renderDesk(true); scrollTo(0, 0); } }, `${s.acts[k].done ? '✓' : '○'} ${k} ${ACT_NAMES[k]}`))));
  const panel = h('section', { class: 'act-panel3', 'aria-label': `活動 ${selAct}：${ACT_NAMES[selAct]}` });
  if (selAct !== cur) panel.append(h('p', { class: 'act-note' }, a.done ? `你在回看活動 ${selAct}。` : `活動 ${selAct} 還沒完成，完成後才能做目前的活動。`));
  if (a.locked) {
    panel.append(h('p', { class: 'now-do' }, h('b', {}, '現在請做：'), `先完成活動 ${a.lockedBy.join('、')}，拿到它的線索。`), btn(`前往活動 ${a.lockedBy[0]}`, () => { selAct = a.lockedBy[0]; renderDesk(true); }, 'primary'));
  } else {
    if (a.assisted) panel.append(h('p', { class: 'act-note' }, '導覽員已協助你們取得這一關的線索。'));
    const body = h('div', { class: 'act-body' });
    try { RENDER[selAct](body, a, baseCtx(selAct)); } catch (e) { console.error(e); body.append(h('div', { class: 'feedback no' }, '畫面發生錯誤，請重新整理。')); }
    panel.append(body);
    if (!a.done) panel.append(hintBox(selAct, a));
    if (a.done) {
      panel.append(h('div', { class: 'done-box' }, h('b', {}, `✓ 活動 ${selAct} 完成`),
        a.summary ? h('details', { class: 'more' }, h('summary', {}, '回顧：完整解說'), h('p', {}, a.summary)) : null));
      if (selAct === 'D') panel.append(reflectCard(baseCtx('rf1'), 1));
      if (selAct === 'I') panel.append(reflectCard(baseCtx('rf2'), 2));
      if (selAct === cur) panel.append(h('p', { class: 'waiting' }, '等導覽員帶大家前往下一段。'));
    }
  }
  wrap.append(panel);
  return wrap;
}

function hintBox(key, a) {
  return h('details', { class: 'hint3', open: a.hints.length ? true : null },
    h('summary', {}, '卡住了？看提示', a.hintLevel ? h('small', {}, `　已開 ${a.hintLevel}／3 層`) : null),
    h('div', { class: 'stack' },
      a.hints.length ? h('ol', { class: 'hint-list' }, a.hints.map((t) => h('li', {}, t))) : h('p', { class: 'muted' }, '提示共三層，不扣分，也不會直接給答案。'),
      a.hintLevel < 3 ? btn(`打開第 ${a.hintLevel + 1} 層提示`, async () => { try { await callApi('hint', { key }); } catch (e) { toast(e.message, 'warn'); } }, 'small') : null));
}

// 進城：先做角色 → 入城問卷 → 等待開始（一次一件事）
function createDesk(s) {
  const ctx = baseCtx('create');
  const me = s.me;
  if (!me.avatarDone) return h('div', { class: 'create3' }, h('h1', { class: 'page-title' }, '先做你的色塊人'), h('p', { class: 'lead' }, '選頭部、身體、雙腳的顏色。不想花時間也可以直接用預設角色。'), avatarStudio(ctx, () => { }));
  if (!me.preDone) return h('div', { class: 'create3' }, h('p', { class: 'step-kicker' }, '進城前最後一步'), h('h1', { class: 'page-title' }, '入城小問卷（3 題）'), pretestCard(ctx, s.pretest || []));
  const L = local('scene');
  return h('div', { class: 'create3' },
    h('div', { class: 'scene-stage' }, sceneCardEl(s), dialogue(s, null)),
    h('div', { class: 'ready-box' }, h('b', {}, '✓ 你已經準備好了'), h('p', {}, '等導覽員開始第一幕。等待時可以打開右側的「地圖」逛逛城市，或修改你的角色。'),
      h('details', { class: 'more', open: L.editAv || null, ontoggle: (e) => { L.editAv = e.target.open; } }, h('summary', {}, '修改我的色塊人'), avatarStudio(ctx, () => { }))));
}

// ───────── 場景重播／轉場／暫停 ─────────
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
  const ov = overlay(h('div', { class: 'card stack scene-pop' }, isReplay ? h('p', { class: 'muted' }, '導覽員請大家再看一次情境') : null, sceneCardEl(s),
    ...s.seg.scene.map((l) => quoteBubble(l.who, l.when, l.say)), btn('我看完了', () => ov.remove(), 'primary')));
}
function transition(k) {
  const msg = { A: '郵件拆解完成，拿到「網址書籤」', B: '資料去向看清楚了', C: '跨管道查證成功', D: '交接完成，第二幕即將開始', E: '訊號修復，拿到收件區代號', F: '信封拆開了，拿到舊招牌原名', G: '檔案櫃打開了，拿到作品名', H: '找到核准紀錄', I: '城市創作節開幕了！' }[k];
  sfx.door();
  if (settings.reduceMotion) { toast('✓ ' + msg); return; }
  const el = h('div', { class: 'celebrate', role: 'status', onclick: () => el.remove() }, h('div', { class: 'msg' }, '✓ ' + msg));
  document.body.append(el); setTimeout(() => el.remove(), 2200);
}
let pauseOv = null;
function togglePause(on) {
  if (on && !pauseOv) pauseOv = overlay(h('div', { class: 'card stack', style: { textAlign: 'center' } }, h('h2', {}, '導覽員暫停中'), h('p', {}, '請看前面。你的進度都保留著。')), { dismiss: false, cls: 'pause' });
  if (!on && pauseOv) { pauseOv.remove(); pauseOv = null; }
}

// ───────── 抽屜：背包、地圖、小組 ─────────
document.querySelectorAll('.rail-btn').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab === tab ? null : b.dataset.tab)));
function setTab(t) {
  if (t === 'set') { openSettings(); return; }
  tab = t;
  document.querySelectorAll('.rail-btn').forEach((b) => { const on = b.dataset.tab === t; b.classList.toggle('on', on); if (b.dataset.tab !== 'set') b.setAttribute('aria-expanded', String(on)); });
  const dr = $('#drawer');
  dr.hidden = !t;
  document.body.classList.toggle('drawer-open', !!t);
  $('#cityView').hidden = t !== 'map';
  $('#drawer-body').hidden = t === 'map';
  if (t === 'bag') { tutorial('bag'); markSeen(); }
  if (t === 'map') { $('#drawer-title').textContent = '城市地圖'; setTimeout(() => window.dispatchEvent(new Event('resize')), 30); }
  if (t === 'bag' || t === 'team') renderDrawer();
  if (t) $('#drawer-close').focus({ preventScroll: true });
}
$('#drawer-close').onclick = () => { const was = tab; setTab(null); document.querySelector(`.rail-btn[data-tab="${was}"]`)?.focus(); };
addEventListener('keydown', (e) => { if (e.key === 'Escape' && tab && !document.querySelector('.overlay')) $('#drawer-close').click(); });
function seenSet() { return new Set(store.get(SEEN_KEY, [])); }
function markSeen() { store.set(SEEN_KEY, (state?.group?.evidence || []).map((e) => e.id)); updateBadge(); }
function updateBadge() {
  const ev = state?.group?.evidence || []; const seen = seenSet();
  const n = ev.filter((e) => !seen.has(e.id)).length;
  const b = $('#bag-n'); b.textContent = n || ''; b.setAttribute('aria-label', n ? `${n} 張新證據` : '');
}
function renderDrawer() {
  const body = $('#drawer-body'); body.innerHTML = '';
  if (!state) return;
  if (tab === 'bag') {
    $('#drawer-title').textContent = '背包：小隊的證據卡';
    const ev = state.group?.evidence || [];
    const L = local('bag');
    body.append(h('p', { class: 'muted' }, '上一關的結果，會變成下一關的工具。點開卡片看「能證明什麼、還不能證明什麼」。'),
      ...ev.map((e) => h('details', { class: 'ev-card', open: L[e.id] || null, ontoggle: (x) => { L[e.id] = x.target.open; } },
        h('summary', { class: 'ev-head' }, h('span', { 'aria-hidden': 'true' }, e.icon), h('b', {}, e.title)),
        h('p', {}, e.body),
        h('div', { class: 'ev-note ok' }, h('b', {}, '能證明：'), e.proves), h('div', { class: 'ev-note' }, h('b', {}, '還不能證明：'), e.notYet))));
  }
  if (tab === 'team') {
    $('#drawer-title').textContent = state.group?.name || '小組';
    const g = state.group;
    if (!g) { body.append(h('p', {}, '等待導覽員分組。')); return; }
    body.append(h('p', { class: 'muted' }, '角色每一段會輪換。每個角色都可以操作，請輪流。'),
      ...g.members.map((m) => h('div', { class: 'member' }, h('span', { class: 'dot ' + (m.online ? 'on' : 'off') }), h('b', {}, m.n + (m.id === state.me.id ? '（你）' : '')), h('span', { class: 'pill' }, m.role?.name || ''), h('div', { class: 'muted' }, m.role?.duty || ''))),
      h('p', { class: 'muted' }, '合作時只分享遊戲裡的線索，不要分享真實的帳號、密碼或驗證碼。'));
  }
}
function tutorial(step) { if (state && !state.me.tutorial?.[step]) callApi('tutorial', { step }).catch(() => { }); }

// ───────── 地圖（城市）─────────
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
addEventListener('keydown', (e) => { if (tab !== 'map' || typing()) return; const k = e.key.toLowerCase(); if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) { keys.add(k); autoTarget = null; e.preventDefault(); } });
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
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!settings.reduceMotion, onchange: (e) => { settings.reduceMotion = e.target.checked; saveSettings(); document.documentElement.classList.toggle('reduce-motion', settings.reduceMotion); } }), '減少動態效果（略過動畫）'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!settings.mute, onchange: (e) => { settings.mute = e.target.checked; saveSettings(); } }), '靜音（摩斯訊號仍有燈號與文字）'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!settings.big, onchange: (e) => { settings.big = e.target.checked; saveSettings(); document.documentElement.classList.toggle('big-text', settings.big); } }), '放大文字'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!settings.lite, onchange: (e) => { settings.lite = e.target.checked; saveSettings(); live.connect(); if (settings.lite) city.clearOthers(); } }), '低網速模式（地圖上不顯示其他人走動）'),
    h('p', { class: 'muted' }, state ? `暱稱：${state.me.nickname}　房間：${code}` : ''),
    h('div', { class: 'row' }, btn('完成', () => ov.remove(), 'primary'), h('a', { class: 'linkbtn', href: '/' }, '回到入口'))));
}
document.documentElement.classList.toggle('big-text', !!settings.big);
document.documentElement.classList.toggle('reduce-motion', !!settings.reduceMotion);

// ───────── 單人試玩：自己推進段落（伺服器只允許試玩房使用）─────────
function renderPractice() {
  if (!state?.practice) return;
  const bar = $('#practice-bar'); bar.hidden = false; bar.innerHTML = '';
  const act = (label, op, body = {}) => btn(label, async () => { try { await callApi('practice', { op, ...body }); } catch (e) { toast(e.message, 'warn'); } }, 'small');
  bar.append(h('span', {}, '試玩：你自己推進'));
  if (state.segPhase === 'guide') {
    if (state.demoStep < state.seg.demo.length - 1) bar.append(act('下一個示範', 'demo', { step: state.demoStep + 1 }));
    if (!['create', 'post'].includes(state.seg.key)) bar.append(act('開始實作', 'start'));
  }
  if (state.seg.index < state.segments.length - 1) bar.append(act('前往下一段', 'next'));
}
