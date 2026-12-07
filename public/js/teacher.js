// 導覽員（教師）主持台
import { $, h, api, qs, store, Live, connLabel, toast, fmtTime } from './common.js';
import { renderDemo } from './demo.js';

const code = (qs.get('room') || '').toUpperCase();
// 主持連結：#key=… 可在另一台裝置恢復主持
const hashKey = new URLSearchParams(location.hash.slice(1)).get('key');
if (hashKey) { store.set(`ctf:hostroom:${code}`, hashKey); history.replaceState(null, '', location.pathname + location.search); }
const token = store.get(`ctf:hostroom:${code}`);
if (!code || !token) {
  document.body.innerHTML = '<main class="card" style="max-width:520px;margin:2rem auto"><h2>這台裝置沒有主持憑證</h2><p>請用建立房間的裝置開啟，或使用「複製主持連結」得到的網址。</p><a class="btn" href="/">回入口</a></main>';
  throw new Error('no host token');
}
store.set('ctf:lasthost', code);

let state = null, skew = 0, demoKey = '';
let base = location.origin;
const joinUrl = () => `${base}/?room=${code}`;
const host = (action, body = {}) => api('/api/host/' + action, { code, token, ...body });

$('#t-code').textContent = code;
$('#b-proj').href = `/projector.html?room=${code}`;
function refreshJoin() { $('#t-join').textContent = '學生網址：' + joinUrl(); }
refreshJoin();

// 用 localhost 開啟時，提醒改用校內 IP，QR Code 才掃得到
fetch('/api/info').then((r) => r.json()).then((info) => {
  if (info.publicUrl) { base = info.publicUrl; refreshJoin(); return; }
  if (/^(localhost|127\.)/.test(location.hostname) && info.lan.length) {
    base = info.lan[0]; refreshJoin();
    $('#t-warn').append(h('div', { class: 'feedback info', style: { margin: '1rem', borderRadius: '12px' } },
      `你用 localhost 開啟主持台。學生裝置要連 ${info.lan.join(' 或 ')}（QR Code 已自動改用這個網址；投影電腦也請用這個網址）。`));
  }
}).catch(() => { });

$('#b-qr').onclick = () => {
  const qr = qrcode(0, 'M'); qr.addData(joinUrl()); qr.make();
  $('#qr-box').innerHTML = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
  $('#qr-code').textContent = code; $('#qr-url').textContent = joinUrl();
  $('#qr-ov').hidden = false; $('#qr-close').focus();
};
$('#qr-close').onclick = () => { $('#qr-ov').hidden = true; };
$('#b-key').onclick = async () => {
  const link = `${base}/teacher.html?room=${code}#key=${token}`;
  try { await navigator.clipboard.writeText(link); toast('已複製主持連結。請勿給學生。'); } catch { prompt('主持連結（請勿給學生）', link); }
};

new Live({ code, role: 'host', token }, {
  onState: (s) => { state = s; skew = s.t - Date.now(); render(); },
  onStatus: (st) => { const el = $('#t-conn'); el.innerHTML = ''; el.append(h('span', { class: 'dot ' + st }), ' ' + connLabel(st)); },
  onFatal: () => { document.body.prepend(h('div', { class: 'feedback no', style: { margin: '1rem' } }, '主持憑證無效或房間已不存在。')); }
});

async function act(action, body, confirmMsg) {
  if (confirmMsg && !confirm(confirmMsg)) return;
  try { const r = await host(action, body); const fb = $('#t-fb'); fb.className = 'feedback ok'; fb.textContent = r.msg || '完成'; }
  catch (e) { const fb = $('#t-fb'); fb.className = 'feedback no'; fb.textContent = e.message; }
}

function render() {
  const s = state;
  $('#t-station').textContent = `${s.here.icon} ${s.here.short}｜${s.here.name}`;
  $('#t-phase').textContent = s.phaseLabel;
  const inStation = s.station >= 0 && s.station < 4;
  const door = inStation ? (s.opened[s.station] ? ['ok', '🚪 已開門'] : ['lock', '🔒 鎖門']) : ['', ''];
  $('#t-door').className = 'pill ' + door[0]; $('#t-door').textContent = door[1]; $('#t-door').hidden = !inStation;
  const pr = s.progress;
  if (pr && pr.issued) {
    $('#t-prog').textContent = `${pr.solved}／${pr.total}`;
    $('#t-prog-sub').textContent = pr.total ? '位觀光客已交旗' : '分母為 0：請在名單勾選觀光客';
    $('#t-bar').style.width = pr.total ? `${(pr.solved / pr.total) * 100}%` : '0';
  } else if (s.phase === 'exit' || s.phase === 'ended') {
    $('#t-prog').textContent = `${s.exitProgress.done}／${s.exitProgress.total}`; $('#t-prog-sub').textContent = '位領到明信片';
    $('#t-bar').style.width = s.exitProgress.total ? `${(s.exitProgress.done / s.exitProgress.total) * 100}%` : '0';
  } else {
    $('#t-prog').textContent = `${s.onlineCount}／${s.playerCount}`; $('#t-prog-sub').textContent = '位觀光客在線';
    $('#t-bar').style.width = '0';
  }

  // 主要按鈕
  const main = $('#t-main'); main.innerHTML = '';
  const sec = $('#t-sec'); sec.innerHTML = '';
  const B = (label, action, cls = 'primary big', body, cm) => h('button', { class: 'btn ' + cls, onclick: () => act(action, body, cm) }, label);
  if (s.phase === 'lobby') main.append(B('▶ 開始導覽：第一站', 'startGuide'));
  if (s.phase === 'guide') main.append(B(`📋 開始實作（發題，鎖定分母 ${s.players.filter((p) => p.active).length} 人）`, 'startTask'));
  if (s.phase === 'task') main.append(h('span', { class: 'muted' }, '等全班交旗…最後一人交對時會自動同步開門。'));
  if (s.phase === 'opened') main.append(B(s.station < 3 ? `🚶 帶隊前往${['第二站', '第三站', '第四站'][s.station]}` : '🚶 帶隊前往城市出口', 'next'));
  if (s.phase === 'exit') main.append(h('span', { class: 'muted' }, '觀光客正在出口做決策。完成後可結束課程。'));
  if (s.phase === 'task' || s.phase === 'opened') {
    const lv = s.classHint;
    sec.append(B(lv >= 2 ? '全班提示已全開' : `💡 全班提示 ${lv + 1}：「${s.hintsText[lv] || ''}」`, 'classHint', 'small'));
    if (lv >= 2) sec.lastChild.disabled = true;
  }
  if (s.phase !== 'ended') {
    sec.append(B('⏱ 延長 1 分', 'extend', 'small', { minutes: 1 }), B('⏱ 延長 3 分', 'extend', 'small', { minutes: 3 }));
    sec.append(B('■ 結束課程', 'end', 'small danger', {}, '確定結束課程？學生將無法再加入。'));
  }

  renderPace();
  renderDemoPanel();
  renderRoster();
  renderAggs();
}

function renderPace() {
  const s = state; if (!s) return;
  const t = Date.now() + skew;
  $('#t-class').textContent = s.timer.classStart ? fmtTime(t - s.timer.classStart) : '00:00';
  const el = t - s.timer.phaseStart;
  $('#t-phase-time').textContent = fmtTime(el);
  let plan = null, tip = '';
  const st = s.station;
  const extra = (st >= 0 && st < 4 ? s.timer.extra[st] : s.timer.extra[4]) || 0;
  if (s.phase === 'lobby') { plan = 4; tip = '0–4 分：念開場（你是誰）→ 大螢幕私訊 → 請大家投票 → 念館長對講機與四個線索 → 練習交 FLAG{GO}。'; }
  if (s.phase === 'guide') { plan = s.plan[st].guide; tip = '逐步按示範步驟，念台詞，問學生「下一步是什麼？」。'; }
  if (s.phase === 'task') { plan = s.plan[st].task + extra; tip = '巡視提示使用多的同學；解完的人可打開小導遊卡幫忙。'; }
  if (s.phase === 'opened') { plan = s.plan[st].wrap; tip = '本站回顧一句話，然後帶隊前往下一站。'; }
  if (s.phase === 'exit') { plan = 4 + extra; tip = '46–50 分：發文決策、回應開場私訊、領明信片。結尾可投影彙總。'; }
  $('#t-plan').textContent = plan ? `${plan} 分` : '--';
  const over = plan && el > plan * 60000;
  const pace = $('#t-pace');
  pace.className = 'pace' + (over ? ' over' : '');
  pace.textContent = over && s.phase === 'task'
    ? '⚠ 已超過建議時間：可以延長、發全班提示，或在名單移除確實無法參與的成員。系統不會自動交旗或強制開門。'
    : (over ? '⚠ 已超過建議時間。' : '') + tip;
}
setInterval(renderPace, 1000);

function renderDemoPanel() {
  const s = state;
  const card = $('#demo-card');
  card.hidden = !(s.station >= 0 && s.station < 4) || !s.labs;
  if (card.hidden) return;
  const steps = $('#t-steps'); steps.innerHTML = '';
  s.demoSteps.forEach((label, i) => steps.append(h('button', { class: 'btn small', 'aria-current': i === s.demoStep ? 'step' : null, onclick: () => act('demo', { step: i }) }, `${i + 1}. ${label}`)));
  const sc = $('#t-script'); sc.innerHTML = '';
  sc.append(
    h('div', { class: 'muted', style: { fontSize: '.85rem' } }, '① 劇情（念給全班聽）'), h('p', { style: { margin: '.2rem 0 .6rem' } }, s.story),
    h('div', { class: 'muted', style: { fontSize: '.85rem' } }, `② 原理：${s.here.teach}`), h('ol', { class: 'script-lines' }, s.principle.map((x) => h('li', {}, x))),
    h('div', { class: 'muted', style: { fontSize: '.85rem', marginTop: '.6rem' } }, '③ 示範台詞'), h('ul', { class: 'script-lines' }, s.script.map((x) => h('li', {}, `「${x}」`))),
    h('div', { class: 'muted', style: { fontSize: '.85rem', marginTop: '.6rem' } }, '④ 提問（先問，再請學生到實驗室驗證）'), h('ul', { class: 'script-lines' }, s.prompts.map((x) => h('li', {}, x))),
    h('div', { class: 'muted', style: { fontSize: '.85rem', marginTop: '.6rem' } }, '⑤ 實驗室：全班恍然大悟進度'),
    h('ul', { class: 'script-lines' }, s.labs.map((l) => h('li', {}, h('b', {}, `${l.title}　`), h('span', { class: 'pill ok' }, `${l.count}／${s.playerCount} 人`), h('div', { class: 'muted', style: { fontSize: '.88rem' } }, `💡 ${l.insight}`)))),
    s.links.length ? h('div', { style: { marginTop: '.6rem' } }, h('span', { class: 'muted', style: { fontSize: '.85rem' } }, '⑥ 延伸實作連結（教師選用）：'), ...s.links.map((l) => h('div', {}, h('a', { href: l.url, target: '_blank', rel: 'noopener' }, l.label)))) : null);
  const k = `${s.station}|${s.demoStep}`;
  if (k !== demoKey) { demoKey = k; renderDemo($('#t-demo'), s.station, s.demoStep, s.demoSteps); }
}

function renderRoster() {
  const s = state;
  const tbl = $('#t-roster'); tbl.innerHTML = '';
  const showExplain = $('#t-explain').checked;
  const inStation = s.station >= 0 && s.station < 4;
  tbl.append(h('thead', {}, h('tr', {},
    h('th', {}, '分母'), h('th', {}, '暱稱'), h('th', {}, '在線'), h('th', {}, '本站'), h('th', {}, '嘗試／提示'), h('th', {}, '四站'), h('th', {}, ''))));
  const tb = h('tbody');
  const total = s.progress?.total ?? 0;
  for (const p of s.players) {
    const cur = inStation ? p.st[s.station] : null;
    const cb = h('input', { type: 'checkbox', 'aria-label': `${p.nickname} 列入本站分母`, checked: !!p.inRoster, disabled: !s.rosterIssued });
    cb.addEventListener('change', async () => {
      const next = total + (cb.checked ? 1 : -1);
      if (!confirm(`${cb.checked ? '列入' : '移出'}「${p.nickname}」\n調整後本站分母：${next} 人${next === 0 ? '（為 0 時維持待加入，不會開門）' : ''}\n確定嗎？`)) { cb.checked = !cb.checked; return; }
      await act('roster', { playerId: p.id, include: cb.checked });
    });
    let status = '—';
    if (s.phase === 'exit' || s.phase === 'ended') status = p.exit.dmDone ? '📮 已領' : p.exit.postDone ? '私訊中' : '發文決策';
    else if (cur && s.rosterIssued) status = cur.solved ? '✅ 已交對' : '…';
    else if (s.phase === 'lobby') status = (p.warmup.vote ? '🗳' : '') + (p.warmup.flag ? '🚩' : '');
    const row = h('tr', { class: p.active ? '' : 'absent' },
      h('td', {}, cb),
      h('td', {}, h('b', {}, p.nickname), p.lateFrom != null ? h('span', { class: 'pill warn', style: { marginLeft: '.3em' } }, '中途') : null,
        showExplain && p.explain ? h('div', { class: 'explain' }, p.explain) : null),
      h('td', {}, h('span', { class: 'dot ' + (p.online ? 'on' : 'off'), title: p.online ? '在線' : '離線' }), h('span', { class: 'sr-only' }, p.online ? '在線' : '離線')),
      h('td', {}, status),
      h('td', { class: 'mono' }, cur ? `${cur.attempts}／${cur.hints}` : '—'),
      h('td', {}, p.st.map((x) => (x.solved ? '●' : '○')).join('')),
      h('td', {}, h('button', { class: 'btn small ghost', onclick: () => act('active', { playerId: p.id, active: !p.active }, p.active ? `將「${p.nickname}」設為缺席？之後各站發題不列入（本站請用勾選調整）。` : null) }, p.active ? '設缺席' : '恢復')));
    tb.append(row);
  }
  if (!s.players.length) tb.append(h('tr', {}, h('td', { colspan: 7, class: 'muted' }, '還沒有觀光客加入。請顯示 QR Code 或加入碼。')));
  tbl.append(tb);
}
$('#t-explain').addEventListener('change', () => state && renderRoster());

function renderAggs() {
  const a = state.agg;
  const box = $('#t-aggs'); box.innerHTML = '';
  const item = (label, v) => h('div', { class: 'agg' }, h('b', {}, v), label);
  box.append(item('開場：會回覆', a.votes.reply), item('開場：先查證', a.votes.verify), item('開場：還不確定', a.votes.unsure), item('暖身旗', a.warmupFlags));
  if (state.station >= 4) {
    box.append(item('出口首選：發 V1', a.exitPostFirst.keep), item('出口首選：裁切 V1', a.exitPostFirst.crop), item('出口首選：改 V2', a.exitPostFirst.v2));
    box.append(item('私訊首選：傳驗證碼', a.exitDmFirst.send), item('私訊首選：對名字就傳', a.exitDmFirst.name), item('私訊首選：官方管道查證', a.exitDmFirst.verify));
  }
}
