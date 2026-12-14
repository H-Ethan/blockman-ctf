// 學生端：密室逃脫。每個畫面回答「我在哪裡？我要做什麼？做完會得到什麼？」
import { $, h, api, qs, store, settings, saveSettings, Live, connLabel, toast, sfx, drawBlockman, MORSE } from './common.js';
import { miniPanel } from './minigames.js';
import { TOOLS } from './tools.js';
import { bindDnD, dndBusy } from './dnd.js';

const code = (qs.get('room') || '').toUpperCase();
const team3 = store.get(`ctf:creds:${code}`); // 單人試玩：三位虛擬隊員
const creds = team3 || (store.get(`ctf:cred:${code}`) ? [store.get(`ctf:cred:${code}`)] : null);
if (!code || !creds) location.replace('/?room=' + encodeURIComponent(code));
let who = Number(store.get(`ctf:who:${code}`, 0)) || 0; if (!creds?.[who]) who = 0;
let cred = creds?.[who];

let state = null, prev = null, live = null, pane = null, pending = false;
const locals = {}; const local = (k) => (locals[k] = locals[k] || {});
const minis = new Map(); // 進行中的小遊戲（重新繪製時保留）
let drops = [];
const outs = {};
const app = $('#app');

const call = (op, data = {}) => api('/api/player/' + op, { code, pid: cred.id, token: cred.token, ...data });
const img = (path) => `${path}?${new URLSearchParams({ code, pid: cred.id, token: cred.token })}`;
async function act(op, data, { quiet } = {}) {
  try { const r = await call(op, data); if (r.msg && !quiet) toast(r.msg, r.ok === false ? 'warn' : ''); return r; }
  catch (e) { toast(e.message, 'warn'); return { ok: false, msg: e.message }; }
}

function connect() {
  live?.es?.close();
  live = new Live({ code, role: 'player', pid: cred.id, token: cred.token }, {
    onState: (s) => { prev = state; state = s; onState(); },
    onStatus: (st) => { const el = $('#conn'); el.className = 'conn c-' + st; el.title = connLabel(st); el.textContent = st === 'on' ? '●' : '○'; el.setAttribute('aria-label', connLabel(st)); },
    onFatal: () => { store.del(`ctf:cred:${code}`); store.del(`ctf:creds:${code}`); overlay(h('div', { class: 'panel stack' }, h('h2', {}, '房間已關閉'), h('p', {}, '這個房間可能已經結束或被清除。請回到入口重新加入。'), h('a', { class: 'btn primary', href: '/' }, '回到入口')), { dismiss: false }); }
  });
}
connect();

// ───────── 狀態更新 ─────────
function onState() {
  const s = state;
  if (s.muteAll) settings.mute = true;
  renderHud();
  renderPractice();
  togglePause(s.paused);
  if (prev && prev.replayNonce !== s.replayNonce) showScene();
  if (prev && prev.stage !== s.stage) { local('dlg').i = 0; toast(s.meta.title); }
  // 開門動畫：每一扇門只播一次
  const lv = s.level;
  if (lv?.open && s.team) {
    const k = `ctf:door:${code}:${s.team.id}:${lv.L}`;
    if (!store.get(k)) { store.set(k, 1); doorAnimation(lv); }
  }
  render();
}
function render(force) {
  if (!state) return;
  const ae = document.activeElement;
  if (!force && (dndBusy() || (ae && app.contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName) && ae.type !== 'range'))) { pending = true; return; }
  pending = false;
  const focusKey = ae && app.contains(ae) ? (ae.getAttribute('aria-label') || ae.textContent || '').trim().slice(0, 40) : null;
  const y = scrollY;
  drops = [];
  app.innerHTML = '';
  const s = state;
  if (!s.team) app.append(h('div', { class: 'panel' }, '正在分配隊伍……'));
  else if (s.exit) app.append(exitView(s));
  else if (s.stage === 0) app.append(lobbyView(s));
  else if (s.inPlay || s.level) app.append(playView(s));
  else app.append(briefView(s));
  scrollTo(0, y);
  if (focusKey) [...app.querySelectorAll('button,input,select,textarea,[tabindex]')].find((x) => (x.getAttribute('aria-label') || x.textContent || '').trim().slice(0, 40) === focusKey)?.focus({ preventScroll: true });
}
addEventListener('dnd-end', () => pending && setTimeout(() => render(), 30));
app.addEventListener('focusout', () => setTimeout(() => { if (pending && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) render(true); }, 80));
bindDnD(document.body, (d, z) => { for (const f of drops) if (f(d, z)) return; });

// ───────── 頂部 HUD：第幾關／本關名稱／目前目標／全隊進度 ─────────
function renderHud() {
  const s = state, t = s.team;
  $('#hud-stage').textContent = s.stage === 0 ? '集合' : s.stage === 5 || s.exit ? '出口' : `第 ${t?.level && t.level <= 4 ? Math.min(t.level, 4) : s.stage} 關`;
  const L = s.level;
  $('#hud-title').textContent = s.exit ? '逃出控制室' : L ? `${L.name}｜${L.title}` : s.meta.title.replace(/^第 \d 關｜/, '');
  $('#hud-goal').textContent = s.exit ? '領取你的調查員卡' : L ? goalLine(L) : s.meta.goal;
  const doors = $('#hud-doors'); doors.innerHTML = '';
  if (t) doors.append(...t.doors.map((d) => h('span', { class: 'dm' + (d.open ? ' open' : d.current ? ' cur' : ''), title: `第 ${d.L} 道門${d.open ? '：已開' : ''}` }, d.L)));
  doors.setAttribute('aria-label', t ? `全隊進度：已開 ${t.doors.filter((d) => d.open).length} 道門` : '');
  $('#hud-team').textContent = t ? `${t.name}・你是 ${s.me.no ?? '—'} 號` : '';
}
function goalLine(L) {
  if (L.open) return '門開了！';
  const c = L.cond;
  return `全隊：卡片 ${c.mini.done}/${c.mini.total}・黑板 ${c.slots.done}/${c.slots.total}・依據 ${c.basis.done}/${c.basis.total}`;
}

// ───────── 集合（第 0 關） ─────────
const SW = ['#ffd166', '#ffadad', '#caffbf', '#9bf6ff', '#bdb2ff', '#ffc6ff', '#f4a261', '#ffffff'];
const SWB = ['#4cc9f0', '#f72585', '#7209b7', '#06d6a0', '#ef476f', '#3a86ff', '#fb8500', '#264653'];
const SWF = ['#3a3a5c', '#264653', '#6d597a', '#1d3557', '#5a189a', '#8d99ae', '#e76f51', '#2b2d42'];
const SWN = { '#ffd166': '黃', '#ffadad': '粉', '#caffbf': '淺綠', '#9bf6ff': '淺藍', '#bdb2ff': '淺紫', '#ffc6ff': '桃', '#f4a261': '橘', '#ffffff': '白', '#4cc9f0': '天藍', '#f72585': '桃紅', '#7209b7': '紫', '#06d6a0': '綠', '#ef476f': '紅', '#3a86ff': '藍', '#fb8500': '橙', '#264653': '深綠', '#3a3a5c': '深藍灰', '#6d597a': '灰紫', '#1d3557': '海軍藍', '#5a189a': '深紫', '#8d99ae': '灰', '#e76f51': '磚紅', '#2b2d42': '墨黑' };
function avatarCanvas(av, size = 80, no) {
  const c = h('canvas', { width: size, height: size * 1.3, class: 'av', 'aria-hidden': 'true' });
  const g = c.getContext('2d'); drawBlockman(g, size / 2, size * 1.2, size * 0.5, av);
  return no ? h('span', { class: 'av-wrap' }, c, h('b', { class: 'av-no' }, no)) : c;
}
function lobbyView(s) {
  const wrap = h('div', { class: 'scene lobby' });
  wrap.append(h('div', { class: 'scene-title' }, h('small', {}, '地下數位控制室'), h('h1', {}, '城市應變小隊，集合！')), dialogue(s.meta.scene));
  if (!s.me.avatarDone) wrap.append(avatarMaker(s));
  else wrap.append(teamBoard(s), h('p', { class: 'wait' }, '等導覽員帶大家前往第一道門。'), h('details', { class: 'more' }, h('summary', {}, '修改我的色塊人'), avatarMaker(s)));
  return wrap;
}
function avatarMaker(s) {
  const L = local('av'); L.av = L.av || { ...s.me.avatar };
  const prevBox = h('div', { class: 'av-preview' }, avatarCanvas(L.av, 110));
  const row = (part, list, label) => h('div', { class: 'field' }, h('span', { class: 'lbl' }, label), h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': label },
    list.map((c) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(L.av[part] === c), 'aria-label': SWN[c] || c, class: 'sw' + (L.av[part] === c ? ' on' : ''), style: { background: c }, onclick: () => { L.av[part] = c; render(true); } }))));
  const save = async (useDefault) => { if (useDefault) L.av = { head: '#ffd166', body: '#4cc9f0', feet: '#3a3a5c' }; await act('avatar', { avatar: L.av, done: true }, { quiet: true }); sfx.ok(); };
  return h('section', { class: 'panel avatar-maker', 'aria-labelledby': 'av-h' },
    h('h2', { id: 'av-h' }, '先做你的色塊人'),
    h('div', { class: 'av-grid' }, prevBox, h('div', { class: 'stack' }, row('head', SW, '頭部'), row('body', SWB, '身體'), row('feet', SWF, '雙腳'))),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary', onclick: () => save(false) }, '完成，加入小隊'), s.me.avatarDone ? null : h('button', { type: 'button', class: 'btn quiet', onclick: () => save(true) }, '使用預設角色')));
}
function teamBoard(s) {
  const t = s.team;
  return h('section', { class: 'panel team-board', 'aria-label': '隊伍' },
    h('h2', {}, `${t.name}（${t.members.length} 人）`),
    h('p', { class: 'muted' }, '編號依加入順序，只用來排黑板的格子，不是排名。'),
    h('div', { class: 'members' }, t.members.map((m) => h('div', { class: 'member' + (m.id === s.me.id ? ' me' : '') + (m.active ? '' : ' off') },
      avatarCanvas(m.avatar, 64, m.no ?? '…'), h('b', {}, m.n + (m.id === s.me.id ? '（你）' : '')), h('small', {}, m.no ? `${m.no} 號` : '下一關加入'), h('span', { class: 'dot ' + (m.online ? 'on' : 'off'), 'aria-label': m.online ? '在線' : '離線' })))));
}

// 對話：一次出現一句，按「下一句」
function dialogue(lines, { key = 'dlg' } = {}) {
  const L = local(key); L.i = Math.min(L.i ?? 0, lines.length - 1);
  const box = h('div', { class: 'dialogue', 'aria-live': 'polite' }, lines.slice(0, L.i + 1).map((l) => h('div', { class: 'bubble' }, h('b', { class: 'who' }, l.who), h('p', {}, l.say))));
  if (L.i < lines.length - 1) box.append(h('button', { type: 'button', class: 'btn quiet small', onclick: () => { L.i++; render(true); } }, `下一句 ▸ ${L.i + 1}/${lines.length}`));
  return box;
}

// ───────── 導覽與示範（關卡開始前） ─────────
function briefView(s) {
  const m = s.meta, L = s.stage, t = s.team;
  const waitingOther = t.level < s.stage; // 本隊還在上一關（極少見）
  const wrap = h('div', { class: 'scene brief' });
  wrap.append(h('div', { class: 'door-scene closed' }, h('div', { class: 'door-plate' }, h('small', {}, m.place || ''), h('b', {}, m.title)), h('div', { class: 'door' }, h('div', { class: 'leaf l' }), h('div', { class: 'leaf r' }), h('div', { class: 'lock', 'aria-hidden': 'true' }, '🔒'))),
    dialogue(m.scene, { key: 'dlg' + L }));
  if (m.demo) wrap.append(demoView(L, s.demoStep, m.demo));
  if (m.terms) wrap.append(h('details', { class: 'more panel' }, h('summary', {}, '名詞白話說明'), h('dl', { class: 'terms' }, m.terms.map((x) => [h('dt', {}, x.term), h('dd', {}, x.plain, h('br'), h('small', {}, '例：', x.example))]))));
  wrap.append(h('p', { class: 'wait' }, waitingOther ? '你們的隊伍還在上一關。' : `導覽員示範完，就會開放「${m.minigameName}」。完成後你會拿到自己的編號卡。`));
  return wrap;
}
// 示範（與正式題不同）：跟著導覽員一步步出現
function demoView(L, step, steps) {
  const box = h('section', { class: 'panel demo', 'aria-label': '導覽員示範' }, h('h2', {}, '導覽員示範', h('small', {}, '　示範題，不是正式題')));
  box.append(h('ol', { class: 'demo-steps' }, steps.map((x, i) => h('li', { class: i <= step ? 'on' : '' }, i <= step ? x : '……'))));
  const vis = h('div', { class: 'demo-vis' });
  if (L === 1) vis.append(h('span', { class: 'chip-card' }, 'Q0s='), h('span', { class: 'arrow' }, '→'), h('span', { class: 'decoder' + (step >= 1 ? ' filled' : '') }, step >= 1 && step < 3 ? 'Q0s=' : '解碼器'), h('span', { class: 'arrow' }, '→'), h('b', { class: 'big-code' }, step >= 2 && step < 3 ? 'OK' : '？'));
  if (L === 2) vis.append(h('div', { class: 'lamps' }, [128, 64, 32, 16, 8, 4, 2, 1].map((v, i) => h('div', { class: 'lamp-cell' }, h('small', {}, v), h('span', { class: 'lamp' + (step >= 1 && '01000010'[i] === '1' ? ' on' : '') }), h('code', {}, '01000010'[i])))),
    h('div', { class: 'adder' }, step >= 2 ? '64 ＋ 2 ＝ 66' : '？'), h('b', { class: 'big-code' }, step >= 3 ? '66 → B' : ''));
  if (L === 3) vis.append(h('div', { class: 'row' }, h('code', { class: 'big-code' }, '·－'), h('span', { class: 'arrow' }, '→'), h('b', { class: 'big-code' }, step >= 0 ? 'A' : '？')),
    h('div', { class: 'row' }, h('b', { class: 'big-code' }, 'A'), h('span', { class: 'arrow' }, step >= 1 ? '往後 2 格' : ''), h('b', { class: 'big-code' }, step >= 1 ? 'C' : '？'), step >= 3 ? h('span', { class: 'muted' }, '　Z 往後 2 格 → B') : null));
  if (L === 4) {
    const cv = h('canvas', { width: 480, height: 200, class: 'demo-img', role: 'img', 'aria-label': step >= 2 ? '練習圖拉高對比後出現 HI' : '練習圖：一片灰色' });
    const im = new Image(); im.onload = () => { const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); if (step >= 1) { const d = g.getImageData(0, 0, 480, 200); for (let i = 0; i < d.data.length; i += 4) for (let j = 0; j < 3; j++) d.data[i + j] = Math.max(0, Math.min(255, (d.data[i + j] - [122, 128, 134][j]) * 22 + 128)); g.putImageData(d, 0, 0); } };
    im.src = '/api/img/practice'; vis.append(cv);
  }
  box.append(vis);
  return box;
}

// ───────── 關卡實作 ─────────
function playView(s) {
  const lv = s.level;
  if (!lv) return h('div', { class: 'panel' }, h('p', {}, '你這一關沒有卡片：你是在關卡開始後才加入的。'), h('p', {}, '先幫隊友看黑板、一起討論。下一關開始時你會拿到自己的編號。'), boardPane(s));
  const ownOk = lv.zones.every((z) => z.slots.some((x) => x.mine && x.myStatus === 'ok'));
  if (!pane) pane = 'mine';
  const wrap = h('div', { class: 'play-grid show-' + pane });
  wrap.append(minePane(s, lv, ownOk), boardPane(s));
  return h('div', {}, wrap, dock(lv));
}
function dock(lv) {
  const tabs = [['mine', '我的卡片'], ['board', '共用黑板']];
  return h('nav', { class: 'dock', 'aria-label': '切換畫面' }, tabs.map(([k, t]) => h('button', { type: 'button', class: pane === k ? 'on' : '', 'aria-pressed': String(pane === k), onclick: () => { pane = k; render(true); scrollTo(0, 0); } }, t, k === 'board' ? h('small', {}, ` ${lv.cond.slots.done}/${lv.cond.slots.total}`) : null)));
}

function minePane(s, lv, ownOk) {
  const sec = h('section', { class: 'pane mine', 'aria-labelledby': 'mine-h' });
  // 我在哪裡／要做什麼／會得到什麼
  const ownCard = lv.cards.find((c) => c.own) || lv.cards[0];
  let now, get;
  if (lv.open) { now = '門開了！看看這一關的原理。'; get = lv.L < 4 ? '下一道門' : '出口'; }
  else if (!ownCard) { now = '幫隊友看黑板，一起討論。'; get = '下一關的編號卡'; }
  else if (ownCard.locked) { now = `完成小遊戲「${lv.minigameName}」。`; get = `你的編號 ${ownCard.no} 密文卡`; }
  else if (!ownOk) { now = ownCard.lookFor; get = `黑板第 ${ownCard.no} 格`; }
  else if (lv.basis.needed && !lv.basis.ok) { now = '說說你是依據什麼解出這張卡。'; get = '開門條件之一'; }
  else { now = '等隊友完成，一起看黑板。'; get = '門打開'; }
  sec.append(h('div', { class: 'pane-head' }, h('h2', { id: 'mine-h' }, '我的任務', ownCard ? h('span', { class: 'no-badge' }, `${ownCard.no} 號`) : null),
    h('dl', { class: 'now' }, h('dt', {}, '現在要做'), h('dd', {}, now), h('dt', {}, '做完會得到'), h('dd', {}, get))));
  if (lv.open) { sec.append(openPanel(lv)); return sec; }
  for (const card of lv.cards) sec.append(cardBlock(s, lv, card));
  if (lv.basis.needed && lv.basis.ready && !lv.basis.ok) sec.append(basisPanel(lv));
  if (lv.basis.ok) sec.append(h('div', { class: 'feedback ok' }, lv.basis.teacher ? '✓ 導覽員已記錄你的口頭說明。' : '✓ 你的依據已記錄。'));
  if (lv.hints.length || lv.canHint) sec.append(h('details', { class: 'more hint' }, h('summary', {}, `卡住了？看提示（${lv.hintLevel}/2）`),
    lv.hints.length ? h('ol', {}, lv.hints.map((x) => h('li', {}, x))) : null,
    lv.canHint ? h('button', { type: 'button', class: 'btn small quiet', onclick: () => act('hint', {}, { quiet: true }) }, `打開第 ${Math.min(2, lv.hintLevel + 1)} 級提示`) : null));
  return sec;
}
function cardBlock(s, lv, card) {
  const key = `${lv.L}:${card.no}`;
  if (card.locked) {
    if (!card.own) return h('div', { class: 'panel' }, `編號 ${card.no} 的卡等待領取。`);
    let mp = minis.get(key);
    if (!mp) {
      mp = miniPanel({ game: lv.minigame, name: lv.minigameName, onWin: async ({ mode, tries }) => {
        const r = await act('mini', { no: card.no, mode, tries }, { quiet: true });
        if (r.ok !== false) { cardIssued(card.no); minis.delete(key); mp.stop?.(); }
      } });
      minis.set(key, mp);
    }
    return h('div', { class: 'locked-card' }, h('div', { class: 'card-back', 'aria-hidden': 'true' }, h('span', {}, card.no), h('small', {}, '完成小遊戲後翻開')), mp);
  }
  const box = h('div', { class: 'card-block' });
  const items = card.items;
  box.append(h('div', { class: 'id-card' + (card.own ? '' : ' held') },
    h('div', { class: 'id-top' }, h('b', { class: 'id-no' }, card.no), h('div', {}, h('small', {}, card.own ? '玩家編號' : '代管隊友的卡'), h('div', {}, `第 ${lv.L} 關｜${lv.name}`))),
    h('dl', {}, h('dt', {}, '本關資料'), h('dd', {}, items.map((it) => h('code', { class: 'card-data' }, cardData(it)))), h('dt', {}, '要查什麼'), h('dd', {}, card.lookFor))));
  for (const it of items) {
    const zone = it.zone, z = lv.zones.find((x) => x.key === zone);
    const done = z.slots.some((x) => x.mine && x.v != null && x.myStatus === 'ok');
    const tool = h('div', { class: 'tool' + (done ? ' done' : '') });
    const ctx = { no: card.no, L: local(`${key}:${zone}`), outs, call: (op, d) => act(op, d, { quiet: true }), place: (zone2, slot, value) => place(zone2, slot, value, card.no), rerender: () => render(true), regDrop: (f) => drops.push(f), img };
    if (done) tool.append(h('div', { class: 'feedback ok' }, `✓ ${z.title}：第 ${z.slots.find((x) => x.mine && x.myStatus === 'ok').no} 格已符合`));
    else TOOLS[toolKind(it)](tool, it, ctx);
    box.append(done ? tool : h('div', { class: 'tool-wrap' }, h('h3', {}, toolName(it)), tool));
  }
  return box;
}
const toolKind = (it) => ({ b64: 'b64', bits: 'bits', morse: 'morse', caesar: 'caesar', stego: 'stego' }[it.kind]);
const toolName = (it) => ({ b64: 'Base64 解碼器', bits: '燈板與位值加總器', morse: '摩斯播放器與摩斯表', caesar: '字母輪', stego: '海報檢視器' }[it.kind]);
const cardData = (it) => ({ b64: () => it.cipher, bits: () => it.bits, morse: () => it.morse.replace(/\./g, '·').replace(/-/g, '－'), caesar: () => it.cipher, stego: () => `${it.regionName}＋${it.channelName}` }[it.kind]());
function cardIssued(no) {
  if (settings.reduceMotion) { toast(`領到編號 ${no} 的卡片！`); return; }
  const el = h('div', { class: 'card-fly', role: 'status' }, h('div', { class: 'id-no' }, no), h('div', {}, '領到你的密文卡！'));
  document.body.append(el); setTimeout(() => el.remove(), 1600);
}
async function place(zone, slot, value, no) {
  const r = await act('place', { zone, slot, value, no }, { quiet: true });
  if (r.slotStatus === 'ok') { sfx.click(); toast(`已放上第 ${slot} 格`); }
  else if (r.msg) toast(r.msg, 'warn');
  if (r.zoneSolved) sfx.ok();
}
function basisPanel(lv) {
  const L = local('basis' + lv.L);
  return h('section', { class: 'panel basis', 'aria-labelledby': 'basis-h' },
    h('h3', { id: 'basis-h' }, '說出依據'),
    h('p', { class: 'sentence' }, '我是依據 ', h('span', { class: 'blank' }, lv.basis.options.find((o) => o.id === L.pick)?.text || '＿＿＿＿'), ' 解出這張卡。'),
    h('div', { class: 'choice' }, lv.basis.options.map((o) => h('button', { type: 'button', class: 'btn small' + (L.pick === o.id ? ' on' : ''), 'aria-pressed': String(L.pick === o.id), onclick: () => { L.pick = o.id; render(true); } }, o.text))),
    h('input', { class: 'input', placeholder: '（選填）用自己的話補一句', 'aria-label': '用自己的話補一句', value: L.text || '', maxlength: 80, oninput: (e) => { L.text = e.target.value; } }),
    h('button', { type: 'button', class: 'btn primary', disabled: !L.pick, onclick: async () => { const r = await act('basis', { choice: L.pick, text: L.text }, { quiet: true }); L.msg = r.msg; L.ok = r.ok; render(true); } }, '送出'),
    L.msg && !L.ok ? h('div', { class: 'feedback no' }, L.msg) : null,
    h('p', { class: 'tip' }, '也可以直接說給導覽員聽，由導覽員記錄。'));
}
function openPanel(lv) {
  return h('section', { class: 'panel opened' },
    h('h3', {}, `第 ${lv.L} 道門打開了`),
    h('p', { class: 'principle' }, lv.principle),
    h('h4', {}, '常見誤解'), h('ul', {}, lv.myths.map((m) => h('li', {}, m))),
    lv.L < 4 ? (lv.canAdvance ? h('button', { type: 'button', class: 'btn primary big', onclick: () => act('advance', {}, { quiet: true }) }, `前往第 ${lv.L + 1} 道門 →`) : h('p', { class: 'wait' }, '等導覽員帶大家前往下一道門。')) : null);
}

// ───────── 共用黑板 ─────────
const revealed = new Set();
function boardPane(s) {
  const lv = s.level, t = s.team;
  const sec = h('section', { class: 'pane board', 'aria-labelledby': 'board-h' });
  sec.append(h('div', { class: 'pane-head' }, h('h2', { id: 'board-h' }, '共用黑板'),
    h('div', { class: 'crew' }, t.members.filter((m) => m.active).map((m) => h('span', { class: 'crew-m' + (m.ready ? ' ready' : ''), title: `${m.no ?? ''} 號 ${m.n}${m.ready ? '：已領卡' : ''}` }, avatarCanvas(m.avatar, 34, m.no ?? '·'), m.ready ? h('i', { 'aria-hidden': 'true' }, '✓') : null)))));
  if (!lv) return sec;
  const chalk = h('div', { class: 'chalkboard' });
  for (const z of lv.zones) {
    const zb = h('div', { class: 'zone' + (z.active ? '' : ' dim') + (z.solved ? ' solved' : '') },
      h('div', { class: 'zone-title' }, z.title, z.active ? null : h('small', {}, '　（完成摩斯口令後開放）')));
    const slots = h('div', { class: 'slots', style: { '--n': z.len } }, z.slots.map((x) => {
      const label = x.status === 'empty' ? '空' : x.status === 'ok' ? '符合' : '待確認';
      const val = z.solved ? x.v : x.mine ? x.v : x.status === 'empty' ? '' : '■■■';
      return h('div', { class: `slot st-${x.status}` + (x.mine ? ' mine' : '') + (x.mine && x.myStatus !== 'ok' && x.status !== 'empty' ? ' my-' + x.myStatus : ''), 'data-drop': z.active && !z.solved ? `slot:${z.key}:${x.no}` : null, tabindex: z.active && !z.solved ? '0' : null, 'aria-label': `${z.title} 第 ${x.no} 格：${label}${x.mine ? '（你放的）' : ''}` },
        h('b', { class: 'slot-no' }, x.no), h('span', { class: 'slot-v' }, val || ''), h('small', { class: 'slot-st' }, x.mine && x.status !== 'empty' ? (x.myStatus === 'ok' ? '✓ 符合' : x.myStatus === 'order' ? '看看卡片編號' : '再檢查一次') : label));
    }));
    zb.append(slots);
    // 校驗光帶
    const bandText = { ok: '全部符合', wait: `還有 ${z.slots.filter((x) => x.status === 'empty').length} 格是空的`, order: '順序不一致：看看卡片上的編號', check: '有格子待確認' }[z.band];
    zb.append(h('div', { class: 'band b-' + z.band, role: 'status' }, bandText));
    if (z.solved) {
      const first = !revealed.has(`${lv.L}:${z.key}`); revealed.add(`${lv.L}:${z.key}`);
      let k = 0; // 逐字點亮；以「單字」為單位換行，不會把一個字拆到兩行
      zb.append(h('div', { class: 'reveal' + (first && !settings.reduceMotion ? ' anim' : ''), 'aria-label': `拼出：${z.reveal}` }, z.reveal.split(' ').map((w) => h('span', { class: 'word' }, [...w].map((ch) => h('span', { style: { '--d': `${(k++) * 0.12}s` } }, ch))))));
    }
    chalk.append(zb);
  }
  sec.append(chalk);
  drops.push((d, z) => {
    if (!d.startsWith('out:') || !z.startsWith('slot:')) return false;
    const [, zone, no] = d.split(':'); const [, zone2, slot] = z.split(':');
    if (zone !== zone2) { toast('這張晶片屬於另一區黑板。', 'warn'); return true; }
    place(zone, Number(slot), outs[d], Number(no)); return true;
  });
  // 第 4 關：用指令檢查發布排程
  if (lv.publish?.ready) sec.append(publishPanel(lv));
  // 開門條件
  const c = lv.cond;
  sec.append(h('ul', { class: 'conds', 'aria-label': '開門條件' },
    h('li', { class: c.mini.done === c.mini.total ? 'ok' : '' }, `每人領到卡片 ${c.mini.done}/${c.mini.total}`),
    h('li', { class: c.slots.done === c.slots.total ? 'ok' : '' }, `黑板格子符合 ${c.slots.done}/${c.slots.total}`),
    h('li', { class: c.basis.done === c.basis.total ? 'ok' : '' }, `說出依據 ${c.basis.done}/${c.basis.total}`),
    lv.L === 4 ? h('li', { class: lv.publish?.done ? 'ok' : '' }, '修正發布排程') : null));
  return sec;
}
function publishPanel(lv) {
  const P = lv.publish, L = local('pub');
  L.q = L.q || ['V1']; L.choice = L.choice || null;
  if (P.done) return h('div', { class: 'feedback ok' }, '✓ 發布排程已修正：先向作者確認，再發布 V2。');
  const card = (v) => h('span', { class: 'ver ver-' + v, 'data-drag': `ver:${v}`, tabindex: '0', role: 'button', 'aria-label': `版本 ${v}` }, v === 'V1' ? 'V1（錯誤排程）' : 'V2（核准版本）');
  drops.push((d, z) => {
    if (!d.startsWith('ver:')) return false;
    const v = d.slice(4); L.q = L.q.filter((x) => x !== v); if (z === 'pub:queue') L.q.push(v); render(true); return true;
  });
  return h('section', { class: 'panel publish' },
    h('h3', {}, '控制台：核准紀錄'), h('ul', { class: 'console' }, P.panel.map((x) => h('li', {}, x))),
    h('p', {}, '用黑板上剛拼出的指令檢查發布排程：把 V1 移出發布框、放入 V2，再選擇做法。'),
    h('div', { class: 'pub-row' },
      h('div', { class: 'pubbox', 'data-drop': 'pub:queue', tabindex: '0', 'aria-label': '發布框' }, h('small', {}, '發布框'), L.q.map(card)),
      h('div', { class: 'pubbox out', 'data-drop': 'pub:out', tabindex: '0', 'aria-label': '移出區' }, h('small', {}, '移出區'), ['V1', 'V2'].filter((v) => !L.q.includes(v)).map(card))),
    h('div', { class: 'choice', role: 'radiogroup', 'aria-label': '做法' }, P.choices.map((c) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(L.choice === c.id), class: 'btn small' + (L.choice === c.id ? ' on' : ''), onclick: () => { L.choice = c.id; render(true); } }, c.text))),
    h('button', { type: 'button', class: 'btn primary', onclick: async () => { const r = await act('publish', { queue: L.q, choice: L.choice }, { quiet: true }); L.msg = r.ok ? null : r.msg; render(true); } }, '送出發布設定'),
    L.msg ? h('div', { class: 'feedback no' }, L.msg) : null);
}

// ───────── 開門動畫 ─────────
function doorAnimation(lv) {
  sfx.door();
  if (settings.reduceMotion) { toast(`第 ${lv.L} 道門打開了！`); return; }
  const ov = h('div', { class: 'door-open', role: 'status', 'aria-live': 'assertive', onclick: () => ov.remove() },
    h('div', { class: 'door big' }, h('div', { class: 'leaf l' }), h('div', { class: 'leaf r' }), h('div', { class: 'lock' }, '🔓')),
    h('div', { class: 'door-msg' }, h('b', {}, lv.L < 4 ? `第 ${lv.L} 道門打開了！` : '封鎖解除！'), h('small', {}, '點一下繼續')));
  document.body.append(ov); setTimeout(() => ov.remove(), 3200);
}

// ───────── 出口 ─────────
function exitView(s) {
  const e = s.exit, L = local('exit');
  const wrap = h('div', { class: 'scene exit' });
  wrap.append(h('div', { class: 'scene-title' }, h('small', {}, '城市創作節恢復供電'), h('h1', {}, '你們逃出控制室了！')), dialogue(s.meta.scene && s.stage === 5 ? s.meta.scene : [{ who: '廣播員', say: '封鎖解除。出口門打開了。' }, { who: '導覽員', say: '城市創作節恢復供電。謝謝你們，應變小隊。' }], { key: 'exitdlg' }));
  wrap.append(h('section', { class: 'panel badge-card', 'aria-label': '密室調查員卡' },
    h('div', { class: 'badge-top' }, avatarCanvas(s.me.avatar, 70, e.no), h('div', {}, h('small', {}, '密室調查員卡'), h('h2', {}, e.nickname), h('div', {}, `${e.team}・${e.no} 號`))),
    h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '關卡'), h('th', {}, '我的密文'), h('th', {}, '我解出'), h('th', {}, '依據'))),
      h('tbody', {}, e.rows.map((r) => h('tr', {}, h('td', {}, `${r.L}. ${r.name}`), h('td', {}, (r.mine || []).map((m) => h('code', {}, m.cipher)).flatMap((x, i) => (i ? [' ／ ', x] : [x]))), h('td', {}, (r.mine || []).map((m) => m.answer).join(' ／ ') || '—'), h('td', {}, r.basis))))),
    h('p', { class: 'muted' }, '你採取的查證行動：先拆開、對照、再放到正確位置；發布前先向作者確認。')));
  if (e.done || s.me.exitDone) wrap.append(h('p', { class: 'wait' }, '謝謝你的回饋！'));
  else {
    const qs2 = e.questions.map((q) => {
      const ta = h('textarea', { class: 'input', rows: 2, maxlength: 200, 'aria-label': q.text, oninput: (x) => { L[q.id] = x.target.value; } }, L[q.id] || '');
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const mic = SR ? h('button', { type: 'button', class: 'btn small quiet', onclick: () => { const r = new SR(); r.lang = 'zh-TW'; r.onresult = (ev) => { L[q.id] = (L[q.id] || '') + ev.results[0][0].transcript; L.via = 'voice'; render(true); }; r.start(); toast('請說話……'); } }, '🎤 語音輸入') : null;
      return h('div', { class: 'field' }, h('label', {}, q.text), ta, mic);
    });
    wrap.append(h('section', { class: 'panel feedback-form' }, h('h2', {}, '三個小問題（不計分）'), ...qs2,
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: L.anon || null, onchange: (x) => { L.anon = x.target.checked; } }), '匿名送出（老師只看到內容，不知道是誰寫的）'),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary', onclick: () => act('exit', { q1: L.q1, q2: L.q2, q3: L.q3, anonymous: !!L.anon, via: L.via || 'text' }) }, '送出'),
        h('button', { type: 'button', class: 'btn quiet', onclick: () => act('exit', { anonymous: true, via: 'skip' }) }, '略過'))));
  }
  return wrap;
}

// ───────── 選單：隊伍、地圖、完整說明、設定 ─────────
$('#btn-menu').onclick = () => {
  const s = state; if (!s) return;
  const ov = overlay(h('div', { class: 'panel drawer-menu stack' },
    h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('h2', {}, '選單'), h('button', { type: 'button', class: 'btn small', onclick: () => ov.remove() }, '關閉 ✕')),
    s.team ? h('details', { open: true }, h('summary', {}, '隊伍與編號'), teamBoard(s)) : null,
    s.team ? h('details', {}, h('summary', {}, '控制室地圖'), floorMap(s)) : null,
    h('details', {}, h('summary', {}, '這一關的完整說明'), h('div', { class: 'stack' }, ...(s.meta.scene || []).map((l) => h('p', {}, h('b', {}, l.who, '：'), l.say)), s.meta.terms ? h('dl', { class: 'terms' }, s.meta.terms.map((x) => [h('dt', {}, x.term), h('dd', {}, x.plain)])) : null)),
    h('details', {}, h('summary', {}, '設定'), settingsBox())));
};
function floorMap(s) {
  const d = s.team.doors;
  return h('div', { class: 'floor', 'aria-label': '控制室地圖' }, d.map((x) => h('div', { class: 'room' + (x.open ? ' open' : '') + (x.current ? ' cur' : '') }, h('b', {}, `${x.L}`), h('small', {}, ['郵件閘門', '停電控制台', '通訊室', '海報牆'][x.L - 1]), h('span', {}, x.open ? '已開' : x.current ? '你們在這' : '封閉'))), h('div', { class: 'room exit' + (s.team.escaped ? ' open' : '') }, h('b', {}, '出口')));
}
function settingsBox() {
  const ck = (k, t, after) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!settings[k] || null, onchange: (e) => { settings[k] = e.target.checked; saveSettings(); after?.(); } }), t);
  return h('div', { class: 'stack' }, ck('reduceMotion', '減少動態（略過動畫）'), ck('mute', '靜音（摩斯仍有燈號和長短條）'), ck('hc', '高對比', applyLook), ck('big', '放大文字', applyLook),
    h('p', { class: 'muted' }, state ? `暱稱：${state.me.nickname}　房間：${code}` : ''), h('a', { class: 'linkbtn', href: '/' }, '回到入口'));
}
function applyLook() { document.documentElement.classList.toggle('hc', !!settings.hc); document.documentElement.classList.toggle('big-text', !!settings.big); }
applyLook();

// ───────── 重播、暫停、浮層 ─────────
function overlay(content, { dismiss = true } = {}) {
  const ov = h('div', { class: 'overlay', role: 'dialog', 'aria-modal': 'true' }, content);
  if (dismiss) ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
  $('#overlay').append(ov); ov.querySelector('button,a')?.focus(); return ov;
}
function showScene() {
  const s = state; if (!s.meta.scene) return;
  const ov = overlay(h('div', { class: 'panel stack' }, h('p', { class: 'muted' }, '導覽員請大家再看一次'), h('h2', {}, s.meta.title), ...s.meta.scene.map((l) => h('div', { class: 'bubble' }, h('b', { class: 'who' }, l.who), h('p', {}, l.say))), h('button', { type: 'button', class: 'btn primary', onclick: () => ov.remove() }, '我看完了')));
}
let pauseOv = null;
function togglePause(on) {
  if (on && !pauseOv) pauseOv = overlay(h('div', { class: 'panel stack center' }, h('h2', {}, '⏸ 導覽員暫停中'), h('p', {}, '請看前面。你的進度都保留著。')), { dismiss: false });
  if (!on && pauseOv) { pauseOv.remove(); pauseOv = null; }
}

// ───────── 單人試玩：切換隊員視角、自己推進 ─────────
function renderPractice() {
  const bar = $('#practice-bar');
  if (!state?.practice) { bar.hidden = true; return; }
  bar.hidden = false; bar.innerHTML = '';
  const s = state;
  const go = (op, b = {}) => act('practice', { op, ...b }, { quiet: true });
  bar.append(...[h('span', { class: 'pb-label' }, '試玩：切換隊員視角'),
    h('div', { class: 'seg' }, creds.map((c, i) => h('button', { type: 'button', class: i === who ? 'on' : '', 'aria-pressed': String(i === who), onclick: () => { if (i === who) return; who = i; cred = creds[i]; store.set(`ctf:who:${code}`, i); pane = null; minis.clear(); state = null; app.innerHTML = '<p class="panel">切換中……</p>'; connect(); } }, `隊員 ${i + 1}`))),
    s.stage >= 1 && s.stage <= 4 && s.phase === 'brief' && s.demoStep < (s.meta.demo?.length || 0) - 1 ? h('button', { type: 'button', class: 'btn small', onclick: () => go('demo', { step: s.demoStep + 1 }) }, '下一個示範') : null,
    s.stage >= 1 && s.stage <= 4 && s.phase === 'brief' ? h('button', { type: 'button', class: 'btn small primary', onclick: () => go('start') }, '開始實作') : null,
    s.stage < 5 && (s.stage === 0 || s.level?.open) ? h('button', { type: 'button', class: 'btn small primary', onclick: () => go('next') }, s.stage === 0 ? '前往第 1 關' : '帶隊前往下一關') : null].filter(Boolean));
}
