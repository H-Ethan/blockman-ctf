// 學習報告：班級彙總、各關中間步驟、教師可追問、個人紀錄（授權檢視）、出口回應、匿名回饋、CSV
import { $, h, qs, api } from '/js/common.js';

const code = (qs.get('room') || '').toUpperCase();
const demo = qs.get('demo') === '1';
const MODE = { normal: '一般', slow: '慢速', assist: '輔助', teacher: '教師發卡' };
let R = null, showText = false;

async function load() {
  if (demo) return simulated();
  if (!code) throw new Error('請從教師主持台開啟報告。');
  const r = await fetch(`/api/report?code=${code}`, { cache: 'no-store' });
  const j = await r.json(); if (!r.ok) throw new Error(j.error || '無法讀取報告');
  return j;
}
function render() {
  const rep = $('#rep'); rep.innerHTML = '';
  rep.append(
    h('div', { class: 'row noprint', style: { justifyContent: 'space-between' } },
      h('div', { class: 'row' }, h('a', { class: 'btn small', href: code ? `/teacher?room=${code}` : '/teacher' }, '← 回主持台'), h('button', { class: 'btn small', onclick: () => print() }, '🖨 列印'), h('button', { class: 'btn small', onclick: csv }, '⬇ 下載 CSV')),
      !demo ? h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: async () => { await api('/api/host/settings', { code, anonymous: !R.anonymous }); R = await load(); render(); } }, R.anonymous ? '改回顯示暱稱' : '改為匿名代號'),
        h('button', { class: 'btn small', onclick: () => { showText = !showText; render(); } }, showText ? '隱藏學生文字' : '顯示學生文字')) : null),
    demo ? h('div', { class: 'demo-banner' }, '⚠ 模擬資料：以下是虛構的示範數據，用來說明報告怎麼讀。不是真實教學成果，也不含任何真實學生。') : null,
    h('h1', {}, '學習報告', h('small', {}, demo ? '　（示範）' : `　房間 ${R.code}`)),
    h('p', { class: 'muted' }, `${R.playerCount} 位學生・${R.teams.length} 隊・${R.teams.filter((t) => t.escaped).length} 隊逃出・產生於 ${new Date(R.generatedAt).toLocaleString('zh-TW')}`),
    h('p', { class: 'muted' }, '小遊戲只用來解鎖線索，速度不列入學習判斷。報告不排名，個人紀錄只供教師檢視。'),

    h('h2', {}, '一、全隊協作'),
    table(['隊伍', '人數', '第 1 門', '第 2 門', '第 3 門', '第 4 門', '目前卡在'], R.teams.map((t) => [t.name, t.size, ...t.levels.map((l) => (l.opened ? `✓${l.mins ? ` ${l.mins} 分` : ''}${l.assisted ? '（教師協助）' : ''}${l.blamed ? `（${l.blamed} 次想指認修改者）` : ''}` : '—')), t.escaped ? '已逃出' : t.stuck || '']), 'tbl'),

    h('h2', {}, '二、各關中間步驟'),
    h('div', { class: 'steps-grid' }, R.stepRates.map((lv) => h('div', { class: 'sheet' }, h('h3', {}, `第 ${lv.L} 關｜${lv.name}`),
      h('ul', { class: 'bars' }, lv.steps.map((st) => h('li', {}, h('span', {}, st.name), h('span', { class: 'bar' }, h('i', { style: { width: st.n ? `${Math.round(st.ok / st.n * 100)}%` : '0' } })), h('small', {}, `${st.ok}/${st.n}`)))),
      h('p', {}, h('b', {}, '教師可追問：'), lv.followUp ? `${lv.followUp} 人答對了，但還沒說清楚依據（或需要多次嘗試）。` : '目前沒有。'),
      h('p', { class: 'muted' }, '小遊戲與替代模式：', Object.keys(lv.modes).length ? Object.entries(lv.modes).map(([k, v]) => `${MODE[k] || k} ${v} 人`).join('、') : '—')))),

    h('h2', {}, '三、個人學習紀錄（教師授權檢視）'),
    h('p', { class: 'muted' }, '格式：小遊戲模式／提交次數／提示級數／中間步驟／依據。標示「追問」的學生答對了，但依據還要再確認，不代表已精熟。'),
    table(['學生', '隊伍', ...R.levels.map((l) => `第 ${l.n} 關`)], R.students.map((s) => [s.name, s.team, ...s.levels.map((l) => cell(l))]), 'tbl small'),

    h('h2', {}, '四、出口新情境與回饋'),
    h('p', { class: 'muted' }, `題目：${R.questions.map((q) => q.text).join('／')}`),
    showText ? studentText() : h('p', { class: 'muted' }, `學生文字預設隱藏（${R.students.filter((s) => s.exit && !s.exit.anonymous).length} 份具名、${R.anonFeedback.length} 份匿名）。按右上「顯示學生文字」檢視。`),
    h('p', { class: 'muted noprint' }, demo ? '' : '下課後若不需保存，請到主持台「課後整理」清除房間紀錄。房間閒置 24 小時也會自動清除。'));
}
function cell(l) {
  if (!l.reached) return '—';
  if (l.noCard) return '（未分到卡）';
  const st = l.steps.map((x) => (x.ok ? '✓' : '·') + x.name).join(' ');
  return h('div', { class: 'cell' }, h('div', {}, `${l.mini?.done ? MODE[l.mini.mode] : '未領卡'}／提交 ${l.submits}／提示 ${l.hint}`), h('div', { class: 'muted' }, st), l.followUp ? h('b', { class: 'warnline' }, '追問') : null, l.assisted ? h('small', {}, '（教師協助開門）') : null);
}
function studentText() {
  const named = R.students.filter((s) => s.exit && !s.exit.anonymous);
  return h('div', { class: 'stack' },
    table(['學生', '最確定的依據', '還困惑的地方', '新情境：會先做什麼', '方式'], named.map((s) => [s.name, s.exit.q1 || '', s.exit.q2 || '', s.exit.q3 || '', s.exit.via === 'voice' ? '語音' : s.exit.via === 'skip' ? '略過' : '文字'])),
    h('h3', {}, '匿名回饋'), R.anonFeedback.length ? h('ul', {}, R.anonFeedback.map((f) => h('li', {}, [f.q1, f.q2, f.q3].filter(Boolean).join('／') || '（略過）'))) : h('p', { class: 'muted' }, '沒有匿名回饋。'),
    h('h3', {}, '常見改善建議（「還困惑」彙整）'), h('ul', {}, [...named.map((s) => s.exit.q2), ...R.anonFeedback.map((f) => f.q2)].filter(Boolean).map((x) => h('li', {}, x))));
}
function table(head, rows, cls = 'tbl') {
  return h('div', { class: 'tablewrap' }, h('table', { class: cls }, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))))));
}
function csv() {
  const rows = [['學生', '隊伍', '關卡', '編號', '小遊戲模式', '提交次數', '提示級數', ...['步驟1', '步驟2', '步驟3', '步驟4', '步驟5'], '依據', '追問']];
  for (const s of R.students) for (const l of s.levels) {
    if (!l.reached || l.noCard) continue;
    const st = l.steps.map((x) => `${x.name}:${x.ok ? '✓' : '—'}`); while (st.length < 5) st.push('');
    rows.push([s.name, s.team, l.L, l.no, MODE[l.mini?.mode] || '', l.submits, l.hint, ...st, l.basis?.ok ? (l.basis.teacher ? '口頭' : '✓') : '—', l.followUp ? '是' : '']);
  }
  const text = '﻿' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: `學習報告_${R.code || '示範'}.csv` }); a.click();
}
// 模擬資料（明確標示，不含真實學生）
function simulated() {
  const names = ['示範甲', '示範乙', '示範丙', '示範丁', '示範戊', '示範己'];
  const mk = (L, ok, f) => ({ L, reached: true, no: 1, mini: { done: true, mode: f % 3 === 0 ? 'slow' : 'normal' }, submits: ok ? 1 + (f % 2) : 3, hint: f % 3, steps: [['a', '中間步驟一'], ['b', '中間步驟二'], ['slot', '放上黑板'], ['basis', '說出依據']].map(([k, name], i) => ({ k, name, ok: ok || i < 1 })), basis: { ok, tries: ok ? 1 : 2 }, followUp: f === 2 && L === 3 });
  const students = names.map((n, i) => ({ name: n, team: i < 3 ? '第 1 隊' : '第 2 隊', levels: [1, 2, 3, 4].map((L) => mk(L, !(i === 4 && L >= 3), i)), exit: i % 2 ? { q1: '黑板的編號提醒我放對位置', q2: '字母輪方向一開始搞混', q3: '先從原本存的官網或電話查證' } : null }));
  return { code: '示範', generatedAt: Date.now(), anonymous: false, playerCount: 6, students, questions: [{ text: '這次哪個動作讓你最確定答案有依據？' }, { text: '哪個工具或說明還讓你困惑？' }, { text: '下次收到陌生連結或要公開一張照片，你會先做什麼？' }],
    teams: [{ name: '第 1 隊', size: 3, escaped: true, levels: [1, 2, 3, 4].map((L) => ({ L, opened: true, mins: 8 + L })), stuck: null }, { name: '第 2 隊', size: 3, escaped: false, levels: [1, 2, 3, 4].map((L) => ({ L, opened: L < 3, mins: L < 3 ? 10 : null })), stuck: '第 3 關：黑板（4/6 格正確）' }],
    stepRates: [1, 2, 3, 4].map((L) => ({ L, name: ['Base64', '二進位＋ASCII', '摩斯碼＋凱薩密碼', '隱寫術'][L - 1], steps: [{ name: '中間步驟一', n: 6, ok: 6 }, { name: '中間步驟二', n: 6, ok: L === 3 ? 4 : 6 }, { name: '放上黑板', n: 6, ok: L >= 3 ? 5 : 6 }, { name: '說出依據', n: 6, ok: 5 }], modes: { normal: 4, slow: 2 }, followUp: L === 3 ? 1 : 0 })),
    levels: [1, 2, 3, 4].map((n) => ({ n })), anonFeedback: [{ q1: '解碼器', q2: '對比要拉多高', q3: '先問作者' }] };
}
load().then((j) => { R = j; render(); }).catch((e) => { const rep = $('#rep'); rep.innerHTML = ''; rep.append(h('h1', {}, '無法產生報告'), h('p', {}, e.message), h('a', { class: 'btn', href: '/teacher' }, '回主持台')); });
