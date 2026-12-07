// 教師報告：班級概覽、前後測、各活動中間步驟、常見誤區與追問、需要關心的小組、學生清單、回饋
import { $, h, qs, store, api, toast } from '/js/common.js';

const code = (qs.get('room') || '').toUpperCase();
const demo = qs.get('demo') === '1', blank = qs.get('blank') === '1';
const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);

async function load() {
  if (demo) return simulated();
  if (blank) return empty();
  if (!code) throw new Error('請從教師主持台的「看學習情形」開啟報告。');
  const r = await fetch(`/api/report?${new URLSearchParams({ code })}`, { cache: 'no-store' });
  const j = await r.json(); if (!r.ok) throw new Error(j.error || '讀取失敗');
  return j;
}

function render(R) {
  const el = $('#rep'); el.innerHTML = '';
  const showText = store.get('ctf:report:showText', false);
  const put = (...xs) => el.append(...xs.flat(Infinity).filter((x) => x != null && x !== false));
  put(
    h('div', { class: 'noprint row', style: { justifyContent: 'space-between' } },
      h('div', { class: 'row' }, h('a', { class: 'btn small', href: code ? `/teacher?room=${code}` : '/teacher' }, '← 回主持台'), h('button', { class: 'btn small', onclick: () => print() }, '🖨 列印'), h('button', { class: 'btn small', onclick: () => csv(R) }, '⬇ 下載 CSV')),
      code && !demo && !blank ? h('div', { class: 'row' },
        h('button', { class: 'btn small', onclick: async () => { await api('/api/host/anonymous', { code, on: !R.anonymous }); init(); } }, R.anonymous ? '顯示暱稱' : '改為匿名代號'),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: showText, onchange: (e) => { store.set('ctf:report:showText', e.target.checked); render(R); } }), '顯示學生同意分享的自由文字')) : null),
    demo ? h('div', { class: 'demo-banner' }, '⚠ 模擬資料：這是虛構的示範數據，用來說明報告怎麼讀，不是真實教學成果，也不含任何真實學生。') : null,
    blank ? h('div', { class: 'demo-banner' }, '這是空白報告樣例：課程開始後，數據會出現在對應欄位。') : null,
    h('h1', {}, '教師報告｜色塊人城市・數位應變小隊'),
    h('p', {}, `房間 ${R.room || '—'}｜${R.playerCount} 位學生、${R.groupCount} 組｜產生時間 ${new Date(R.generatedAt).toLocaleString('zh-TW')}${R.anonymous ? '｜匿名模式' : ''}`),
    h('p', { class: 'muted' }, R.note),

    h('h2', {}, '一、學到了嗎？前後測（生活決策題，不考術語）'),
    h('table', {}, h('thead', {}, h('tr', {}, ['學習成果', '入城（前測）', '離場新情境（後測）', '配對樣本', '由錯轉對', '選「不確定」前→後'].map((t) => h('th', {}, t)))),
      h('tbody', {}, R.prePost.map((c) => h('tr', {}, h('td', {}, c.label), h('td', {}, `${pct(c.pre)}（n=${c.preN}）`), h('td', {}, `${pct(c.post)}（n=${c.postN}）`), h('td', {}, c.pairedN), h('td', {}, c.improved), h('td', {}, `${c.unsurePre} → ${c.unsurePost}`))))),
    h('p', { class: 'muted' }, '後測使用今天沒出現過的情境（退款連結、客服要驗證碼、求職作品集），看是否能遷移。樣本數小時請謹慎解讀。'),

    h('h2', {}, '二、學習路徑：各活動的中間步驟'),
    ...R.acts.map((a) => h('div', { style: { marginBottom: '.8rem' } },
      h('b', {}, `${a.title}`), h('span', { class: 'muted' }, `　開始 ${a.groupsStarted} 組、完成 ${a.groupsDone} 組${a.assisted ? `（其中教師協助 ${a.assisted} 組）` : ''}、提示共 ${a.hintsUsed} 層${a.durations.length ? `、完成耗時：${summarizeDur(a.durations)}` : ''}`),
      h('table', {}, h('thead', {}, h('tr', {}, ['步驟', '作答組數', '通過', '第一次就對', '修正後通過'].map((t) => h('th', {}, t)))),
        h('tbody', {}, a.steps.map((s) => h('tr', {}, h('td', {}, s.name), h('td', {}, s.attempted), h('td', {}, s.passed), h('td', {}, s.firstTry), h('td', {}, s.revised)))))),
    ),

    h('h2', {}, '三、常見誤區與建議追問'),
    R.misconceptions.length ? h('table', {}, h('thead', {}, h('tr', {}, ['誤區', '次數', '出現在', '小組', '建議追問句'].map((t) => h('th', {}, t)))),
      h('tbody', {}, R.misconceptions.map((m) => h('tr', {}, h('td', {}, m.name), h('td', {}, m.count), h('td', {}, m.acts.join('、')), h('td', {}, m.groups.join('、')), h('td', {}, m.ask))))) : h('p', {}, '目前沒有紀錄。'),

    h('h2', {}, '四、完成了，但說明需要追問'),
    R.explainFollow.length ? h('ul', {}, R.explainFollow.map((x) => h('li', {}, `${x.group}｜活動 ${x.act}｜「${x.step}」第一次說明不正確，嘗試 ${x.tries} 次後完成。請請他們用自己的話再說一次。`))) : h('p', {}, '目前沒有紀錄。'),

    h('h2', {}, '五、需要關心的小組'),
    R.followUps.length ? R.followUps.map((f) => h('div', { style: { marginBottom: '.5rem' } }, h('b', {}, `${f.group}（${f.members.join('、')}）`), h('ul', {}, f.items.map((i) => h('li', {}, `活動 ${i.act}：${i.issue}　→ 追問：${i.ask}`))))) : h('p', {}, '目前沒有紀錄。'),

    h('h2', {}, '六、學生清單（未完成不等於答錯）'),
    h('table', {}, h('thead', {}, h('tr', {}, ['學生', '小組', '前測 ✓✗?', '後測 ✓✗?', '新情境短答', '第一幕回顧', '第二幕回顧', '小組完成活動數'].map((t) => h('th', {}, t)))),
      h('tbody', {}, R.students.map((s) => h('tr', {}, h('td', {}, s.name), h('td', {}, s.group), h('td', { class: 'mono' }, s.pre), h('td', { class: 'mono' }, s.post), h('td', {}, s.transferWritten), h('td', {}, s.reflect1), h('td', {}, s.reflect2), h('td', {}, `${s.actsDone}／9`))))),
    h('p', { class: 'muted' }, '✓＝符合學習目標的選擇、✗＝其他選擇、?＝選「不確定」。題目順序：查證、驗證碼、分享同意。'),

    showText ? h('div', {}, h('h2', {}, '七、學生同意分享的文字'), R.consentTexts.length ? h('ul', {}, R.consentTexts.map((t) => h('li', {}, h('b', {}, t.name), t.transfer ? h('div', {}, `新情境：${t.transfer}`) : null, t.learn ? h('div', {}, `學習回顧：${Object.values(t.learn).filter(Boolean).join('／')}`) : null))) : h('p', {}, '沒有學生同意分享文字。')) : h('p', { class: 'muted noprint' }, '（自由文字預設不顯示。勾選上方選項才會顯示「學生同意分享」的內容。）'),

    h('h2', {}, '八、課程意見（匿名、不計分）'),
    h('p', {}, `填寫 ${R.feedback.count} 人，其中 ${R.feedback.consented} 人同意分享文字。分類：${Object.entries(R.feedback.categories).map(([k, v]) => `${k} ${v}`).join('、') || '—'}`),
    R.feedback.samples.length ? h('ul', {}, R.feedback.samples.map((s) => h('li', {}, `【${s.cat}】${s.text}`))) : null,

    h('h2', {}, '附錄：學習成果對照'),
    h('ol', {}, R.outcomes.map((o) => h('li', {}, o))),
    code && !demo && !blank ? h('p', { class: 'muted noprint' }, '下課後若不需保存，請到主持台按「清除房間紀錄」。房間閒置 24 小時也會自動清除。') : null
  );
}
function summarizeDur(arr) { const c = {}; arr.forEach((d) => { c[d] = (c[d] || 0) + 1; }); return Object.entries(c).map(([k, v]) => `${k} ${v} 組`).join('、'); }

function csv(R) {
  const rows = [['學生', '小組', '前測', '後測', '新情境短答', '第一幕回顧', '第二幕回顧', '完成活動數']];
  R.students.forEach((s) => rows.push([s.name, s.group, s.pre, s.post, s.transferWritten, s.reflect1, s.reflect2, s.actsDone]));
  rows.push([]); rows.push(['活動', '步驟', '作答組數', '通過', '第一次就對', '修正後通過']);
  R.acts.forEach((a) => a.steps.forEach((s) => rows.push([a.title, s.name, s.attempted, s.passed, s.firstTry, s.revised])));
  rows.push([]); rows.push(['學習成果', '前測正確率', '前測 n', '後測正確率', '後測 n', '由錯轉對']);
  R.prePost.forEach((c) => rows.push([c.label, pct(c.pre), c.preN, pct(c.post), c.postN, c.improved]));
  rows.push([]); rows.push(['誤區', '次數', '活動', '小組', '建議追問']);
  R.misconceptions.forEach((m) => rows.push([m.name, m.count, m.acts.join(' '), m.groups.join(' '), m.ask]));
  const text = '﻿' + rows.map((r) => r.map((x) => `"${String(x ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = `教師報告_${R.room || 'demo'}.csv`; a.click();
}

// 空白樣例
function empty() {
  const acts = 'ABCDEFGHI'.split('').map((k) => ({ key: k, title: `活動 ${k}`, groupsStarted: 0, groupsDone: 0, assisted: 0, steps: [{ name: '（步驟）', attempted: 0, passed: 0, firstTry: 0, revised: 0 }], hintsUsed: 0, durations: [] }));
  return { room: '', generatedAt: Date.now(), playerCount: 0, groupCount: 0, note: '未完成不等於答錯；耗時以區間呈現，不做排名。', prePost: ['先暫停、用獨立管道查證', '不轉交驗證碼', '分享前確認同意與個資'].map((label) => ({ label, pre: null, post: null, preN: 0, postN: 0, pairedN: 0, improved: 0, unsurePre: 0, unsurePost: 0 })), acts, misconceptions: [], explainFollow: [], followUps: [], students: [], consentTexts: [], feedback: { count: 0, consented: 0, categories: {}, samples: [] }, outcomes: [] };
}
// 模擬數據（明確標示，不冒充真實成果）
function simulated() {
  const R = empty(); R.room = 'DEMO'; R.playerCount = 12; R.groupCount = 3;
  R.prePost = [
    { label: '先暫停、用獨立管道查證', pre: 0.42, post: 0.83, preN: 12, postN: 12, pairedN: 12, improved: 5, unsurePre: 3, unsurePost: 1 },
    { label: '不轉交驗證碼', pre: 0.58, post: 0.92, preN: 12, postN: 12, pairedN: 12, improved: 4, unsurePre: 2, unsurePost: 0 },
    { label: '分享前確認同意與個資', pre: 0.33, post: 0.75, preN: 12, postN: 12, pairedN: 12, improved: 5, unsurePre: 4, unsurePost: 1 }];
  const names = { A: ['郵件欄位分類', '時間線標記', '已知／推測／待查', '決定句'], E: ['第 1 排燈板重建', '第 1 排位值加總', '第 1 排查 ASCII', '解釋為何合併有用'], G: ['四組字母對照', '設定字母輪', '解密'] };
  R.acts = R.acts.map((a) => ({ ...a, title: `活動 ${a.key}`, groupsStarted: 3, groupsDone: a.key === 'I' ? 2 : 3, hintsUsed: 2, durations: ['5–10 分鐘', '5–10 分鐘', '10–15 分鐘'],
    steps: (names[a.key] || ['步驟一', '步驟二', '步驟三']).map((n, i) => ({ name: n, attempted: 3, passed: 3, firstTry: i === 0 ? 1 : 2, revised: i === 0 ? 2 : 1 })) }));
  R.misconceptions = [
    { name: '把顯示名稱當成已驗證的身分', count: 3, acts: ['C'], groups: ['第 1 組', '第 3 組'], ask: '「如果我把我的暱稱改成校長，你會相信我是校長嗎？」' },
    { name: '只用一組字母就推位移，沒有檢查全字', count: 2, acts: ['G'], groups: ['第 2 組'], ask: '「如果第二組字母的格數不一樣，代表什麼？」' },
    { name: '把 Base64 當成加密', count: 1, acts: ['F'], groups: ['第 3 組'], ask: '「拆開信封時，你們有用到金鑰嗎？」' }];
  R.explainFollow = [{ group: '第 2 組', act: 'E', step: '解釋為何合併有用', tries: 2 }];
  R.followUps = [{ group: '第 3 組', members: ['學生 9', '學生 10', '學生 11', '學生 12'], items: [{ act: 'C', issue: '在原群組追問身分', ask: '「回答你的人，和發訊息的是同一個帳號嗎？」' }] }];
  R.students = Array.from({ length: 12 }, (_, i) => ({ name: `學生 ${i + 1}`, group: `第 ${Math.floor(i / 4) + 1} 組`, pre: ['✗✓?', '✓✓✗', '?✗✗', '✓✓✓'][i % 4], post: ['✓✓✓', '✓✓✗', '✓✓✓', '✓✓✓'][i % 4], transferWritten: '是', reflect1: '3/3', reflect2: i % 3 ? '3/3' : '2/3', actsDone: i < 8 ? 9 : 8 }));
  R.feedback = { count: 12, consented: 6, categories: { 投入: 4, 困惑: 1, 建議: 1 }, samples: [{ cat: '投入', text: '（模擬）打電話給學姊那段很像真的。' }, { cat: '困惑', text: '（模擬）一開始不知道要先展開寄件資訊。' }] };
  R.outcomes = ['（示範）學習成果對照請見正式報告附錄。'];
  return R;
}

async function init() {
  try { render(await load()); } catch (e) { $('#rep').innerHTML = ''; $('#rep').append(h('h1', {}, '無法產生報告'), h('p', {}, e.message), h('a', { class: 'btn', href: '/teacher/report?demo=1' }, '看模擬數據示範'), ' ', h('a', { class: 'btn', href: '/teacher/report?blank=1' }, '看空白樣例')); }
}
init();
