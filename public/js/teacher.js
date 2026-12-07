// 導覽員主持台
import { $, h, api, qs, store, Live, connLabel, toast, fmtTime } from './common.js';
import { renderDemo } from './demo.js';
import { bindDnD } from './dnd.js';

const code = (qs.get('room') || '').toUpperCase();
const hashKey = new URLSearchParams(location.hash.slice(1)).get('key');
if (hashKey) { store.set(`ctf:hostroom:${code}`, hashKey); history.replaceState(null, '', location.pathname + location.search); }
const token = store.get(`ctf:hostroom:${code}`);
if (!code || !token) {
  document.body.innerHTML = '<main class="card" style="max-width:520px;margin:2rem auto"><h2>這台裝置沒有主持憑證</h2><p>請用建立房間的裝置開啟，或使用「複製主持連結」的網址。</p><a class="btn" href="/">回入口</a></main>';
  throw new Error('no host token');
}
store.set('ctf:lasthost', code);
let state = null, skew = 0, demoKey = '', base = location.origin;
const host = (action, body = {}) => api('/api/host/' + action, { code, token, ...body });
const joinUrl = () => `${base}/?room=${code}`;
$('#t-code').textContent = code;
$('#b-proj').href = `/projector.html?room=${code}`;
$('#b-report').href = `/report.html?room=${code}`;
const refreshJoin = () => { $('#t-join').textContent = '學生網址：' + joinUrl(); };
refreshJoin();
fetch('/api/info').then((r) => r.json()).then((info) => {
  if (info.publicUrl) { base = info.publicUrl; refreshJoin(); return; }
  if (/^(localhost|127\.)/.test(location.hostname) && info.lan.length) {
    base = info.lan[0]; refreshJoin();
    $('#t-warn').append(h('div', { class: 'feedback info', style: { margin: '1rem', borderRadius: '12px' } }, `你用 localhost 開啟主持台。學生裝置要連 ${info.lan.join(' 或 ')}（QR Code 已改用這個網址）。`));
  }
}).catch(() => { });
$('#b-qr').onclick = () => { const qr = qrcode(0, 'M'); qr.addData(joinUrl()); qr.make(); $('#qr-box').innerHTML = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true }); $('#qr-code').textContent = code; $('#qr-url').textContent = joinUrl(); $('#qr-ov').hidden = false; $('#qr-close').focus(); };
$('#qr-close').onclick = () => { $('#qr-ov').hidden = true; };
$('#b-key').onclick = async () => { const link = `${base}/teacher.html?room=${code}#key=${token}`; try { await navigator.clipboard.writeText(link); toast('已複製主持連結。請勿給學生。'); } catch { prompt('主持連結（請勿給學生）', link); } };
$('#b-regroup4').onclick = () => regroup(4); $('#b-regroup3').onclick = () => regroup(3);
async function regroup(size) {
  try { await act('regroup', { size }); } catch { }
}

new Live({ code, role: 'host', token }, {
  onState: (s) => { state = s; skew = s.t - Date.now(); render(); },
  onStatus: (st) => { const el = $('#t-conn'); el.innerHTML = ''; el.append(h('span', { class: 'dot ' + st }), ' ' + connLabel(st)); },
  onFatal: () => document.body.prepend(h('div', { class: 'feedback no', style: { margin: '1rem' } }, '主持憑證無效，或房間已清除。'))
});

async function act(action, body = {}, confirmMsg) {
  if (confirmMsg && !confirm(confirmMsg)) return;
  const fb = $('#t-fb');
  try { const r = await host(action, body); fb.className = 'feedback ok'; fb.textContent = r.msg || '完成'; return r; }
  catch (e) {
    if (action === 'regroup' && /強制/.test(e.message) && confirm(e.message)) return act('regroup', { ...body, force: true });
    fb.className = 'feedback no'; fb.textContent = e.message; throw e;
  }
}
const B = (label, action, cls = 'small', body, cm) => h('button', { class: 'btn ' + cls, onclick: () => act(action, body, cm).catch(() => { }) }, label);

function render() {
  const s = state;
  // 段落時間軸
  $('#t-segs').innerHTML = '';
  s.segments.forEach((g, i) => $('#t-segs').append(h('button', { class: 'seg-chip' + (i === s.seg.index ? ' cur' : i < s.seg.index ? ' past' : ''), title: g.title,
    onclick: () => i !== s.seg.index && act('goto', { seg: i, phase: i < s.seg.index ? 'work' : 'guide' }, `跳到「${g.title}」？`).catch(() => { }) }, `${g.lesson ? `第${g.lesson}節・` : ''}${g.key === 'create' ? '進城' : g.key === 'post' ? '回顧' : g.key}`)));
  $('#t-segtitle').textContent = s.seg.title;
  const solo = ['create', 'post'].includes(s.seg.key);
  $('#t-phase').textContent = s.paused ? '⏸ 暫停中' : solo ? '個人進行中' : s.segPhase === 'guide' ? '導覽中（學生看示範）' : '活動中';
  $('#t-lesson').textContent = `第 ${s.seg.lesson || 1} 節`;
  $('#t-prog').textContent = `${s.progress.done}／${s.progress.total}`;
  $('#t-prog-sub').textContent = `${s.progress.unit}完成本段（${s.onlineCount} 人在線）`;
  const main = $('#t-main'); main.innerHTML = '';
  if (s.segPhase === 'guide' && !['create', 'post'].includes(s.seg.key)) main.append(B('▶ 開始活動', 'start', 'primary big'));
  if (s.seg.index < s.segments.length - 1) main.append(B(`⏭ 開放下一段：${s.segments[s.seg.index + 1].title}`, 'next', s.segPhase === 'work' || ['create', 'post'].includes(s.seg.key) ? 'primary' : '', {},
    s.progress.done < s.progress.total ? `還有 ${s.progress.total - s.progress.done} ${s.progress.unit}沒完成本段。開放下一段後他們仍可回頭完成（或由你「補線索」）。確定嗎？` : null));
  const sec = $('#t-sec'); sec.innerHTML = '';
  sec.append(B(s.paused ? '▶ 繼續' : '⏸ 暫停', 'pause', 'small', { on: !s.paused }), B('⏱ 加時 1 分', 'extend', 'small', { minutes: 1 }), B('⏱ 加時 3 分', 'extend', 'small', { minutes: 3 }),
    B(s.classHint >= 3 ? '全班提示已全開' : `💡 全班提示 ${s.classHint + 1}`, 'classHint', 'small'), B('🔁 重播指示', 'replay', 'small'), B(s.muteAll ? '🔈 取消全班靜音' : '🔇 全班靜音', 'mute', 'small', { on: !s.muteAll }),
    B(s.anonymous ? '👤 報告：匿名中' : '👤 報告改匿名', 'anonymous', 'small', { on: !s.anonymous }),
    B('■ 結束課程', 'end', 'small danger', {}, '確定結束課程？學生將無法再加入。'),
    h('button', { class: 'btn small danger', onclick: async () => { if (!confirm('清除這個房間的所有學習紀錄？清除後無法復原，學生會被登出。建議先下載報告。')) return; try { await host('clear'); store.del(`ctf:hostroom:${code}`); location.href = '/'; } catch (e) { toast(e.message, 'warn'); } } }, '🗑 清除房間紀錄'));
  renderPace(); renderScript(); renderGroups(); renderMatrix();
}

function renderPace() {
  const s = state; if (!s) return;
  const t = Date.now() + skew; const el = t - s.timer.segStart;
  $('#t-time').textContent = fmtTime(el); $('#t-class').textContent = s.timer.classStart ? fmtTime(t - s.timer.classStart) : '00:00';
  $('#t-plan').textContent = `${s.seg.minutes} 分`;
  const over = el > s.seg.minutes * 60000;
  $('#t-pace').textContent = over ? '⚠ 已超過建議時間：可加時、發全班提示、補線索，或開放下一段。' : '';
  $('#t-pace').style.color = over ? 'var(--warn)' : '';
}
setInterval(renderPace, 1000);

function renderScript() {
  const s = state, sc = s.script;
  const box = $('#t-script'); box.innerHTML = '';
  const demoBox = h('div');
  box.append(...[
    h('div', { class: 'objective' }, h('b', {}, '學習目標：'), sc.objective, `（預計 ${sc.minutes} 分${sc.extra ? `＋加時 ${sc.extra} 分` : ''}）`),
    h('div', { class: 'muted', style: { marginTop: '.6rem' } }, '① 場景（念給全班聽，誰在什麼時間說了什麼）'),
    ...s.seg.scene.map((l) => h('p', { style: { margin: '.2rem 0' } }, h('b', {}, `${l.who}（${l.when}）：`), l.say)),
    h('div', { class: 'muted', style: { marginTop: '.6rem' } }, '② 導覽台詞'), h('ul', { class: 'script-lines' }, sc.guide.map((x) => h('li', {}, `「${x}」`))),
    sc.demo.length ? h('div', {}, h('div', { class: 'muted', style: { marginTop: '.6rem' } }, '③ 示範素材（獨立範例，按下會同步到投影與學生畫面）'),
      h('div', { class: 'row' }, sc.demo.map((d, i) => h('button', { class: 'btn small' + (i === s.demoStep ? ' primary' : ''), onclick: () => act('demo', { step: i }).catch(() => { }) }, `${i + 1}. ${d}`))), h('details', {}, h('summary', {}, '預覽示範'), demoBox)) : null,
    h('div', { class: 'muted', style: { marginTop: '.6rem' } }, '④ 正式素材'), h('p', { style: { margin: '.2rem 0' } }, sc.material),
    sc.errors.length ? h('div', {}, h('div', { class: 'muted', style: { marginTop: '.6rem' } }, '⑤ 錯誤答案可能的原因 → 怎麼引導'), h('ul', { class: 'script-lines' }, sc.errors.map((x) => h('li', {}, x)))) : null,
    h('div', { class: 'muted', style: { marginTop: '.6rem' } }, '⑥ 三層提示（全班提示會依序發出）'), h('ol', { class: 'script-lines' }, sc.hints.map((x, i) => h('li', { style: { fontWeight: i < s.classHint ? 800 : 400 } }, x))),
    h('div', { class: 'summary' }, h('b', {}, '⑦ 概念小結：'), sc.summary)].filter(Boolean));
  const k = `${s.seg.key}|${s.demoStep}`;
  renderDemo(demoBox, s.seg.key, s.demoStep, sc.demo); demoKey = k;
}

function renderGroups() {
  const s = state; const box = $('#t-groups'); box.innerHTML = '';
  const cur = s.seg.key;
  bindDnD(box, (pid, gid) => act('moveMember', { pid, gid }).catch(() => { }));
  for (const g of s.groups) {
    const a = g.acts[cur];
    box.append(h('div', { class: 'gcard', 'data-drop': g.id, tabindex: '0', 'aria-label': `放到 ${g.name}` },
      h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('b', {}, g.name), h('span', { class: 'muted', style: { fontSize: '.8rem' } }, `題組 ${g.variant}`)),
      ...g.members.map((m) => h('div', { class: 'gmember', 'data-drag': m.id, tabindex: '0', role: 'button', 'aria-label': `${m.n}，可拖到別組` },
        h('span', { class: 'dot ' + (m.online ? 'on' : 'off') }), h('span', {}, m.n), h('small', { class: 'muted' }, m.role || ''),
        h('select', { 'aria-label': `把 ${m.n} 移到`, onclick: (e) => e.stopPropagation(), onchange: (e) => e.target.value && act('moveMember', { pid: m.id, gid: e.target.value }).catch(() => { }) },
          h('option', { value: '' }, '移到…'), s.groups.filter((x) => x.id !== g.id).map((x) => h('option', { value: x.id }, x.name)), h('option', { value: 'new' }, '＋新的一組')))),
      a && a.steps ? h('div', { style: { marginTop: '.4rem' } }, h('div', { class: 'muted', style: { fontSize: '.8rem' } }, `${cur} 步驟：`),
        h('div', { class: 'stepdots' }, a.steps.map((st) => h('span', { class: st.ok ? 'ok' : st.tries ? 'try' : '', title: `${st.name}${st.ok ? '：完成' : st.tries ? `：嘗試 ${st.tries} 次` : ''}` }))),
        h('div', { class: 'muted', style: { fontSize: '.8rem' } }, `提示 ${a.hint || 0} 層${a.misc?.length ? `｜誤區：${a.misc.length}` : ''}${a.done ? '｜✅ 完成' : ''}${a.assisted ? '（教師協助）' : ''}`)) : null,
      a && !['create', 'post'].includes(cur) ? h('div', { class: 'row', style: { marginTop: '.3rem' } },
        !a.done ? h('button', { class: 'btn small ghost', onclick: () => act('assist', { gid: g.id, key: cur }, `直接給 ${g.name} 本段線索？（裝置故障或卡太久時使用，報告會標記「教師協助」）`).catch(() => { }) }, '🧩 補線索') : null,
        cur === 'C' && !a.oral ? h('button', { class: 'btn small ghost', onclick: () => act('oral', { gid: g.id, key: 'C' }).catch(() => { }) }, '🗣 記錄口頭完成') : null) : null));
  }
  box.append(h('div', { class: 'gcard', 'data-drop': 'new', tabindex: '0', style: { display: 'grid', placeItems: 'center', borderStyle: 'dashed' } }, '＋ 新的一組（把隊員拖到這裡）'));
}

function renderMatrix() {
  const s = state; const t = $('#t-matrix'); t.innerHTML = '';
  const keys = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
  t.append(h('thead', {}, h('tr', {}, h('th', {}, '小組'), h('th', {}, '人數'), ...keys.map((k) => h('th', {}, k)), h('th', {}, '前測／後測'))));
  const tb = h('tbody');
  for (const g of s.groups) tb.append(h('tr', {}, h('td', {}, g.name), h('td', {}, g.members.length),
    ...keys.map((k) => { const a = g.acts[k]; return h('td', { title: a?.misc?.join('、') || '' }, a?.done ? (a.assisted ? '🧩' : '✅') : a?.started ? '🟡' : '—'); }),
    h('td', {}, `${g.members.filter((m) => m.pre).length}／${g.members.filter((m) => m.post).length}`)));
  t.append(tb);
}
