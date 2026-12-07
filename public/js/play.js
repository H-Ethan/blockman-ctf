// 觀光客（學生）畫面
import { $, h, api, qs, store, settings, saveSettings, Live, connLabel, toast, sfx } from './common.js';
import { createCity, meetPoint, PLAZA, WORLD } from './city.js';
import { renderDemo } from './demo.js';
import { stationCard, lobbyCard, guideCard, exitCard } from './tasks.js';

const code = (qs.get('room') || '').toUpperCase();
const cred = store.get(`ctf:cred:${code}`);
if (!code || !cred) location.replace('/?room=' + encodeURIComponent(code));
const hostToken = store.get(`ctf:host:${code}`); // 只有單人試玩才會有
const PKEY = `ctf:pos:${code}:${cred?.id}`;

const city = createCity($('#city'), { mode: 'player' });
let state = null, prev = null;
let pos = store.get(PKEY) || { x: PLAZA.x - 120 + Math.random() * 240, y: PLAZA.y + Math.random() * 60 };
let facing = 1, moving = false, autoTarget = null;
const keys = new Set();
let padDir = null;

const ctx = {
  code, pid: cred?.id, token: cred?.token,
  call: (action, body = {}) => api('/api/player/' + action, { code, pid: cred.id, token: cred.token, ...body }),
  img: (p) => `${p}?${new URLSearchParams({ code, pid: cred.id, token: cred.token })}`,
  onCorrect: () => { city.sparkle(); }
};

// ───────── 即時連線 ─────────
const live = new Live({ code, role: 'player', pid: cred?.id, token: cred?.token }, {
  onState: (s) => { prev = state; state = s; render(); },
  onPos: (list) => { if (!settings.lite) city.setPositions(list, cred.id); },
  onStatus: (st) => { const el = $('#hud-conn'); el.innerHTML = ''; el.append(h('span', { class: 'dot ' + st }), h('span', {}, connLabel(st))); },
  onFatal: (status) => {
    store.del(`ctf:cred:${code}`);
    const ov = h('div', { class: 'overlay', role: 'alertdialog', 'aria-modal': 'true' }, h('div', { class: 'card stack' },
      h('h2', { style: { margin: 0 } }, status === 404 ? '找不到這個房間' : '身分已失效'),
      h('p', {}, status === 404 ? '房間可能已結束或加入碼有誤。' : '請重新加入房間。'),
      h('a', { class: 'btn primary', href: '/?room=' + code }, '重新加入')));
    document.body.append(ov);
  }
});

// ───────── 畫面更新 ─────────
let cardKey = '', card = null;
function render() {
  const s = state;
  city.setState(s);
  // HUD
  $('#hud-station').textContent = s.station < 0 || s.station > 3 ? `${s.here.icon} ${s.here.name}` : `${s.here.icon} ${s.here.short}｜${s.here.name}`;
  $('#hud-phase').textContent = s.phaseLabel;
  const pr = s.progress;
  let progText = '';
  if (pr && pr.issued) progText = pr.total ? `${pr.solved}／${pr.total} 位觀光客已交旗` : '待加入觀光客';
  else if (s.phase === 'exit' || s.phase === 'ended') progText = `${s.exitProgress.done}／${s.exitProgress.total} 位領到明信片`;
  else progText = `${s.onlineCount} 位觀光客在線`;
  $('#hud-prog').textContent = progText;
  if (s.me.inRoster === false && (s.phase === 'task' || s.phase === 'opened')) $('#hud-prog').textContent += '（你是中途加入，下一站列入）';

  // 任務卡
  const issued = s.task ? 1 : 0;
  const exitStage = s.exit ? `${s.exit.postPicked}|${s.exit.postDone}|${s.exit.dmDone}` : '';
  const key = `${s.phase}|${s.station}|${issued}|${exitStage}`;
  if (key !== cardKey) {
    cardKey = key;
    const body = $('#sheet-body');
    body.innerHTML = '';
    card = null;
    let title = '任務卡';
    if (s.phase === 'lobby') { title = '集合廣場'; body.append(lobbyCard(ctx, s)); }
    else if (s.phase === 'guide') { title = `${s.here.short}｜${s.here.name}`; card = guideCard(ctx, s, renderDemo); card.demoStep = s.demoStep; body.append(card.el); }
    else if ((s.phase === 'task' || s.phase === 'opened') && s.task) {
      title = `${s.here.short}｜${s.here.name}`;
      card = stationCard(ctx, s.station, s.task, s);
      if (s.phase === 'opened') body.append(h('div', { class: 'solved-banner', style: { marginBottom: '.8rem' } }, `🚪 全班都交對了，大門打開了！${s.openedMsg}（下面是本站回顧，請等導覽員帶隊出發。）`));
      body.append(card.el);
    } else if (s.phase === 'exit' || (s.phase === 'ended' && s.exit)) {
      title = '城市出口';
      body.append(exitCard(ctx, s));
    } else if (s.phase === 'ended') { title = '課程結束'; body.append(h('p', {}, '謝謝參與！')); }
    $('#sheet-title').textContent = title;
    // 進入新階段時自動展開
    if (!prev || prev.phase !== s.phase || prev.station !== s.station) setSheet(true);
  } else if (card && s.task && card.update) card.update(s.task, s);
  else if (card && card.updateDemo) {
    if (card.demoStep !== s.demoStep) { card.demoStep = s.demoStep; card.updateDemo(s); }
    card.updateLabs(s);
  }
  // 任務卡上的大門
  const gate = $('#gate');
  if (s.progress && s.progress.issued && (s.phase === 'task' || s.phase === 'opened')) {
    const open = s.opened[s.station];
    gate.hidden = false; gate.className = 'gate ' + (open ? 'open' : '');
    gate.textContent = open ? '🔓 大門已開' : `🔒 大門 ${s.progress.solved}／${s.progress.total}`;
    gate.setAttribute('aria-label', open ? '本站大門已開啟' : `本站大門上鎖，已收到 ${s.progress.solved} 面旗，需要 ${s.progress.total} 面`);
  } else gate.hidden = true;
  $('#btn-task').hidden = !$('#sheet').classList.contains('min');

  // 開門慶祝（只在本次連線親眼看到時播放，重連不重播）
  if (prev && prev.station === s.station && !prev.opened[s.station] && s.opened[s.station]) {
    const k = `ctf:cel:${code}:${s.station}`;
    if (!store.get(k)) { store.set(k, 1); celebrate('🚪 全班到齊，門開了！'); }
  }
  if (prev && prev.phase !== s.phase && s.phase === 'task') { toast('任務發下來了！看任務卡 📋'); sfx.click(); }
  if (prev && prev.station !== s.station && s.phase === 'guide') { toast(`前往${s.here.short}：${s.here.name}`); autoTarget = null; }
  updateWalkBanner();
  renderPractice();
}

function celebrate(msg) {
  sfx.door();
  const el = h('div', { class: 'celebrate', role: 'status' }, h('div', { class: 'msg' }, msg));
  document.body.append(el);
  setTimeout(() => el.remove(), 2600);
}

function setSheet(open) {
  $('#sheet').classList.toggle('min', !open);
  $('#game').classList.toggle('sheet-open', open);
  $('#btn-min').textContent = open ? '收起 ▾' : '展開 ▴';
  $('#btn-min').setAttribute('aria-expanded', String(open));
  $('#btn-task').hidden = open;
  updateInsets?.();
}
$('#btn-min').onclick = () => setSheet($('#sheet').classList.contains('min'));
$('#btn-task').onclick = () => { setSheet(true); $('#sheet-body').focus?.(); };

function myMeet() {
  const m = meetPoint(state);
  const seat = state?.me?.seat || 0;
  const ang = (seat * 2.4) % (Math.PI * 2), r = 50 + (seat % 4) * 22;
  return { x: m.x + Math.cos(ang) * r, y: m.y + 40 + Math.sin(ang) * r * 0.5 };
}
function updateWalkBanner() {
  const el = $('#walk');
  if (!state || state.phase === 'ended') { el.hidden = true; return; }
  const m = meetPoint(state);
  const far = Math.hypot(pos.x - m.x, pos.y - m.y) > 220;
  const goingNext = state.phase === 'opened' && state.station < 4;
  if (far || goingNext) {
    const tgt = goingNext ? state.next : state.here;
    el.hidden = false; el.innerHTML = '';
    el.append(goingNext ? h('span', {}, '門開了！等導覽員帶隊前往 ') : h('span', {}, '前往 '), h('b', {}, `${tgt.icon} ${tgt.name}`), h('br'), h('span', { class: 'muted' }, tgt.goal));
  } else el.hidden = true;
}

// ───────── 移動 ─────────
$('#btn-follow').onclick = () => { autoTarget = myMeet(); toast('跟著導覽員走 🚶'); };
const isTyping = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable); };
window.addEventListener('keydown', (e) => {
  if (isTyping() || e.target.closest?.('.sheet,.overlay,.viewer,.wheel')) return;
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) { keys.add(k); autoTarget = null; e.preventDefault(); }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());
document.querySelectorAll('.dpad button').forEach((b) => {
  const [dx, dy] = b.dataset.dir.split(',').map(Number);
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); padDir = [dx, dy]; autoTarget = null; b.setPointerCapture(e.pointerId); });
  const stop = () => { padDir = null; };
  b.addEventListener('pointerup', stop); b.addEventListener('pointercancel', stop); b.addEventListener('lostpointercapture', stop);
  b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { pos.x += dx * 30; pos.y += dy * 30; e.preventDefault(); } });
});
// 點地圖也能走過去
$('#city').addEventListener('click', (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  autoTarget = city.screenToWorld(e.clientX - r.left, e.clientY - r.top);
});

let lastSent = 0, lastSentPos = { x: 0, y: 0 }, lastT = performance.now();
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  let dx = 0, dy = 0;
  if (keys.has('arrowleft') || keys.has('a')) dx--; if (keys.has('arrowright') || keys.has('d')) dx++;
  if (keys.has('arrowup') || keys.has('w')) dy--; if (keys.has('arrowdown') || keys.has('s')) dy++;
  if (padDir) { dx += padDir[0]; dy += padDir[1]; }
  if (!dx && !dy && autoTarget) {
    const ddx = autoTarget.x - pos.x, ddy = autoTarget.y - pos.y, dist = Math.hypot(ddx, ddy);
    if (dist < 6) autoTarget = null; else { dx = ddx / dist; dy = ddy / dist; }
  }
  const len = Math.hypot(dx, dy);
  moving = len > 0;
  if (moving) {
    const sp = 280;
    pos.x = Math.max(20, Math.min(WORLD.w - 20, pos.x + (dx / len) * sp * dt));
    pos.y = Math.max(60, Math.min(WORLD.h - 10, pos.y + (dy / len) * sp * dt));
    if (dx) facing = dx > 0 ? 1 : -1;
  }
  city.setMe({ x: pos.x, y: pos.y, avatar: state?.me?.avatar, nick: state?.me?.nickname, facing, moving });
  if (now - lastSent > 300 && Math.hypot(pos.x - lastSentPos.x, pos.y - lastSentPos.y) > 4) {
    lastSent = now; lastSentPos = { ...pos };
    store.set(PKEY, pos);
    if (!settings.lite) fetch('/api/player/move', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, pid: cred.id, token: cred.token, x: pos.x, y: pos.y }) }).catch(() => { });
    if (state) updateWalkBanner();
  }
}
requestAnimationFrame(tick);

// 讓自己的色塊人留在任務卡上方可見的區域
function updateInsets() {
  const hud = $('.hud').getBoundingClientRect().height;
  const sh = $('#sheet');
  const wide = innerWidth >= 900;
  const bottom = wide ? 0 : sh.getBoundingClientRect().height;
  const right = wide && !sh.classList.contains('min') ? sh.getBoundingClientRect().width + 16 : 0;
  city.setInsets(hud, Math.min(bottom, innerHeight * 0.8), right);
  const lift = wide ? '' : `calc(${Math.round(bottom)}px + .6rem)`;
  $('#actions').style.bottom = lift; $('#controls').style.bottom = lift;
}
new ResizeObserver(updateInsets).observe($('#sheet'));
addEventListener('resize', updateInsets);
updateInsets();

// ───────── 設定 ─────────
const coarse = matchMedia('(pointer: coarse)').matches;
settings.dpad = settings.dpad ?? coarse;
function applySettingsUI() { $('#controls').hidden = !settings.dpad; }
applySettingsUI();
$('#btn-settings').onclick = () => {
  $('#set-motion').checked = !!settings.reduceMotion; $('#set-mute').checked = !!settings.mute; $('#set-lite').checked = !!settings.lite; $('#set-dpad').checked = !!settings.dpad;
  $('#set-me').textContent = state ? `暱稱：${state.me.nickname}　房間：${code}` : '';
  $('#settings').hidden = false; $('#set-close').focus();
};
$('#set-close').onclick = () => {
  const liteChanged = settings.lite !== $('#set-lite').checked;
  settings.reduceMotion = $('#set-motion').checked; settings.mute = $('#set-mute').checked; settings.lite = $('#set-lite').checked; settings.dpad = $('#set-dpad').checked;
  saveSettings(); applySettingsUI();
  if (liteChanged) { if (settings.lite) city.clearOthers(); live.connect(); }
  $('#settings').hidden = true; $('#btn-settings').focus();
};
$('#settings').addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#set-close').click(); });

// ───────── 單人試玩：自己當導覽員 ─────────
function renderPractice() {
  if (!hostToken || state?.mode !== 'practice') return;
  const bar = $('#practice-bar'); bar.hidden = false; $('#walk').style.top = '118px';
  const box = $('#practice-btns'); box.innerHTML = '';
  const act = (label, action, body = {}) => h('button', { class: 'btn small', onclick: async () => {
    try { await api('/api/host/' + action, { code, token: hostToken, ...body }); } catch (e) { toast(e.message, 'warn'); }
  } }, label);
  const s = state;
  if (s.phase === 'lobby') box.append(act('▶ 開始第一站導覽', 'startGuide'));
  if (s.phase === 'guide') {
    if (s.demoStep > 0) box.append(act('◀ 示範', 'demo', { step: s.demoStep - 1 }));
    if (s.demoStep < s.demoSteps.length - 1) box.append(act('示範 ▶', 'demo', { step: s.demoStep + 1 }));
    box.append(act('📋 開始實作', 'startTask'));
  }
  if (s.phase === 'opened') box.append(act(s.station < 3 ? '🚶 前往下一站' : '🚶 前往城市出口', 'next'));
  if (s.phase === 'exit') box.append(h('span', { style: { fontSize: '.85rem' } }, '完成出口任務就能領明信片'));
  if (s.phase === 'ended') bar.hidden = true;
}
