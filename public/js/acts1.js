// 第一幕：A 郵件鑑識拼圖、B 資料去向模擬台、C 社交工程角色演練、D 共同調查板
import { h, sfx, toast, drawBlockman } from './common.js';
import { bindDnD } from './dnd.js';
import { section, fb, doneMark, btn, caller, chip, zone, scaffold, radioGroup, quoteBubble } from './ui.js';

// ───────── 活動 A ─────────
function artThumb(name, size = 120) {
  const cv = h('canvas', { width: size, height: size, class: 'art-thumb', role: 'img', 'aria-label': `作品圖 ${name}` });
  const c = cv.getContext('2d');
  c.fillStyle = '#fde2ef'; c.fillRect(0, 0, size, size);
  drawBlockman(c, size / 2, size * 0.92, size * 0.34, { head: '#ffd8b5', body: '#7b5ea7', feet: '#3d2b56', hair: 'bun', face: 'smile', acc: 'bow', pattern: 'dots' });
  c.fillStyle = '#3d2b56'; c.font = `700 ${size * 0.11}px sans-serif`; c.fillText(name, 6, size * 0.14);
  return cv;
}

export function renderA(el, act, ctx) {
  const v = act.view, L = ctx.local, st = act.steps || {};
  const call = (key, op, data) => caller(ctx, L, key, op, data)();
  bindDnD(el, (drag, drop) => {
    const [kind, id] = drag.split(':');
    if (kind === 'chip') call('sort', 'place', { chip: id, zone: drop === 'pool' ? null : drop });
    if (kind === 'stmt') call('board', 'board', { stmt: id, col: drop === 'pool' ? null : drop });
  });
  // 郵件本體
  const mail = h('article', { class: 'mail', 'aria-label': '合作邀約郵件' },
    h('div', { class: 'mail-head' },
      h('div', {}, h('b', {}, '寄件者：'), v.sender.name, ' ', v.revealed.header ? null : btn('展開寄件資訊', () => call('mail', 'reveal', { what: 'header' }), 'small')),
      v.revealed.header ? h('div', { class: 'mail-addr' }, h('div', {}, `實際寄件地址：${v.sender.addr}`), h('div', {}, `回覆地址：${v.sender.reply}`), h('div', { class: 'muted' }, `（工作室書籤裡的官方網域：${v.sender.official}）`)) : null,
      h('div', {}, h('b', {}, '主旨：'), '【創作節】參展資格確認（今日截止）')),
    h('div', { class: 'mail-body' },
      ...v.lines.map((l) => h('p', {}, l.text)),
      h('p', {}, btn('〔登入確認參展資格〕', () => call('mail', 'reveal', { what: 'link' }), 'linklike', { 'aria-label': '郵件裡的連結文字：登入確認參展資格（點擊只預覽實際目的地，不會連線）' })),
      v.linkTarget ? h('div', { class: 'link-preview' }, '🔎 連結預覽（不會真的連線）：', h('code', {}, v.linkTarget)) : null,
      h('p', { class: 'muted' }, '策展人 林小姐　敬上'),
      h('div', { class: 'attach' }, artThumb('作品'), h('div', {}, h('div', {}, '📎 附件：你們的投稿作品圖'),
        btn('🔍 放大，在城市公開作品牆搜尋相同圖片', () => call('mail', 'reveal', { what: 'image' }), 'small'))),
      v.wall ? h('div', { class: 'wall' }, h('b', {}, '城市公開作品牆：搜尋結果'),
        h('div', { class: 'wall-grid' }, [0, 1, 2, 3, 4, 5].map((i) => h('div', { class: 'wall-item' + (i === 2 ? ' match' : '') }, i === 2 ? artThumb('作品', 80) : h('div', { class: 'wall-ph' }), h('small', {}, i === 2 ? '✔ 相同圖片：你們小隊的公開貼文（3 天前）' : '其他市民作品')))),
        h('p', { class: 'muted', style: { margin: '.3rem 0 0' } }, '這張圖誰都看得到、存得到。')) : null),
    fb(L, 'mail'));

  // 1. 欄位分類
  const zones = v.zones.map(([z, label]) => zone(label, z, ...v.chips.filter((c) => c.at === z).map((c) => chip(c.label, `chip:${c.id}`, { wrong: v.wrongSort.includes(c.id) }))));
  const pool = zone('還沒分類的欄位', 'pool', ...v.chips.filter((c) => !c.at).map((c) => chip(c.label, `chip:${c.id}`)));
  // 2. 時間線
  const lines = v.lines.map((l) => h('div', { class: 'tagline' + (v.wrongTags.includes(l.id) ? ' wrong' : '') }, h('div', {}, l.text),
    h('div', { class: 'row', role: 'radiogroup', 'aria-label': '標記' }, v.tagOpts.map(([t, label]) => btn(label, () => call('tags', 'tag', { line: l.id, tag: t }), 'small' + (l.tag === t ? ' primary' : ''), { 'aria-pressed': String(l.tag === t) })))));
  // 3. 已知／推測／待查
  const cols = v.cols.map(([c, label]) => zone(label, c, ...v.stmts.filter((s) => s.at === c).map((s) => chip(s.text, `stmt:${s.id}`, { wrong: v.wrongBoard.includes(s.id) }))));
  const spool = zone('便條', 'pool', ...v.stmts.filter((s) => !s.at).map((s) => s.locked ? h('div', { class: 'chip locked' }, `🔒 ${s.text}（先查證才看得到）`) : chip(s.text, `stmt:${s.id}`)));
  // 4. 決定句
  L.reason = L.reason || ''; L.channel = L.channel || '';
  const decision = h('div', { class: 'stack' },
    h('div', { class: 'sentence' }, '現在先不登入，因為 ',
      h('select', { class: 'input inline', 'aria-label': '理由', onchange: (e) => { L.reason = e.target.value; } }, h('option', { value: '' }, '（選一個你觀察到的理由）'), v.reasons.map((r) => h('option', { value: r.id, selected: L.reason === r.id }, r.text))),
      '；我接下來要用 ',
      h('select', { class: 'input inline', 'aria-label': '確認方式', onchange: (e) => { L.channel = e.target.value; } }, h('option', { value: '' }, '（選一個確認方式）'), v.channels.map((c) => h('option', { value: c.id, selected: L.channel === c.id }, c.text))),
      ' 確認。'),
    btn('提交判斷', () => call('decide', 'decide', { reason: L.reason, channel: L.channel }), 'primary'), fb(L, 'decide'));

  el.append(
    section('讀郵件：先別急著判斷，把線索找出來', '✉️', mail),
    section('1. 把郵件欄位拖到四個區域', '1', h('p', { class: 'muted' }, '可以拖曳，也可以「點一下欄位，再點一下區域」。用鍵盤：Tab 到欄位按 Enter，再 Tab 到區域按 Enter。'),
      pool, h('div', { class: 'zones4' }, zones), btn('檢查分類', () => call('sort', 'checkSort'), ''), doneMark(st.sort), fb(L, 'sort')),
    section('2. 在事件時間線標記：這句話在要你做什麼？', '2', ...lines, btn('檢查標記', () => call('tags', 'checkTags')), doneMark(st.tags), fb(L, 'tags')),
    section('3. 整理判斷：已知、推測、待查', '3', h('p', { class: 'muted' }, '每張便條都問：這是我親眼看到的？推出來的？還是要問人才知道？'),
      spool, h('div', { class: 'zones3' }, cols), btn('檢查整理', () => call('board', 'checkBoard')), doneMark(st.board), fb(L, 'board')),
    section('4. 小組決定：說出理由和下一步', '4', decision, doneMark(st.decision))
  );
}

// ───────── 活動 B ─────────
export function renderB(el, act, ctx) {
  const v = act.view, L = ctx.local, st = act.steps || {};
  const call = (key, op, data) => caller(ctx, L, key, op, data)();
  bindDnD(el, (drag, drop) => { if (drag === 'card') call('send', 'drop', { page: drop === 'tray' ? null : drop }); });
  const card = h('div', { class: 'prop-card', 'data-drag': 'card', tabindex: '0', role: 'button', 'aria-label': '虛構測試資料卡，可拖到頁面的送出區' }, '🪪 虛構測試資料卡', h('small', {}, '帳號 test-01／密碼 ●●●●（道具，不是真的）'));
  const page = (p) => {
    const run = v.runs[p.id];
    return h('div', { class: 'browser' },
      h('div', { class: 'browser-bar' }, h('span', { 'aria-hidden': 'true' }, '🔒'), h('code', { class: 'url' }, p.url), btn('ⓘ 頁面資訊', () => call('info' + p.id, 'info', { page: p.id }), 'small')),
      h('div', { class: 'browser-from muted' }, p.from),
      p.info ? h('div', { class: 'page-info' }, h('div', {}, p.info.source), h('div', {}, h('b', {}, p.info.action))) : null,
      h('div', { class: 'fake-login' }, h('div', { class: 'fake-logo' }, '🎨 城市創作節'), h('div', { class: 'muted' }, '工作室登入'), h('div', { class: 'fake-field' }, '帳號'), h('div', { class: 'fake-field' }, '密碼'),
        h('div', { class: 'submit-zone', 'data-drop': p.id, tabindex: '0', role: 'group', 'aria-label': '送出區' }, v.card === p.id ? card : h('span', { class: 'muted' }, '把道具資料卡拖到這裡')),
        btn('模擬送出', () => call('send', 'send', { page: p.id }), 'primary small')),
      run ? h('div', { class: 'flow-anim' + (p.id === 'fake' ? ' bad' : ' good') }, h('span', {}, '🪪'), h('i', {}), h('span', {}, `📥 ${run.label}`), h('code', {}, run.dest),
        btn('撤回', () => call('send', 'retract', { page: p.id }), 'small ghost')) : null);
  };
  // 資料流向畫板
  L.from = L.from || null;
  const nodeBtn = ([id, label]) => btn(label, () => {
    if (!L.from) { L.from = id; ctx.rerender(); return; }
    if (L.from === id) { L.from = null; ctx.rerender(); return; }
    const from = L.from; L.from = null; call('edges', 'edge', { from, to: id });
  }, 'node' + (L.from === id ? ' picked' : ''), { 'aria-pressed': String(L.from === id) });
  const edgeList = h('ul', { class: 'edge-list' }, v.edges.map((e) => {
    const [a, b] = e.split('>'); const n = (x) => v.nodes.find((k) => k[0] === x)[1];
    return h('li', { class: v.wrongEdges.includes(e) ? 'wrong' : '' }, `${n(a)} → ${n(b)} `, btn('✕', () => call('edges', 'edge', { from: a, to: b }), 'small ghost', { 'aria-label': `刪除 ${n(a)} 到 ${n(b)}` }));
  }));
  L.looks = L.looks || ''; L.dest = L.dest || '';
  el.append(
    section('並排比較兩個登入頁', '1', h('p', { class: 'muted' }, '把道具資料卡拖到頁面的送出區（或點卡片再點送出區），按「模擬送出」。兩條路都試試看。'),
      h('div', { class: 'tray', 'data-drop': 'tray' }, v.card ? h('span', { class: 'muted' }, '（卡片在頁面上）') : card),
      h('div', { class: 'browsers' }, page(v.pages.fake), page(v.pages.real)), doneMark(st.runs), fb(L, 'send')),
    section('2. 畫出資料怎麼流動', '2', h('p', { class: 'muted' }, '先點「起點」，再點「終點」，就會畫一條箭頭。再點一次同樣的兩點可以刪掉。'),
      h('div', { class: 'nodes' }, v.nodes.map(nodeBtn)), L.from ? h('div', { class: 'muted' }, `起點：${v.nodes.find((n) => n[0] === L.from)[1]}，再點終點。`) : null,
      edgeList, btn('檢查流向', () => call('edges', 'checkEdges')), doneMark(st.edges), fb(L, 'edges')),
    section('3. 用自己的話說出來', '3', h('div', { class: 'sentence' }, '這個畫面看起來像 ',
      h('select', { class: 'input inline', onchange: (e) => { L.looks = e.target.value; }, 'aria-label': '看起來像' }, h('option', { value: '' }, '（選）'), v.looksOpts.map(([k, t]) => h('option', { value: k, selected: L.looks === k }, t))),
      '，但道具資料送到 ',
      h('select', { class: 'input inline', onchange: (e) => { L.dest = e.target.value; }, 'aria-label': '送到' }, h('option', { value: '' }, '（選）'), v.destOpts.map(([k, t]) => h('option', { value: k, selected: L.dest === k }, t))), '。'),
      btn('送出這句話', () => call('sentence', 'sentence', { looks: L.looks, dest: L.dest }), 'primary'), doneMark(st.sentence), fb(L, 'sentence'))
  );
}

// ───────── 活動 C ─────────
const ROLE_C = { op: '值班人員', all: '值班人員＋查證員＋觀察員', ev: '觀察員', ver: '查證員', sp: '觀察員' };
export function renderC(el, act, ctx) {
  const v = act.view, L = ctx.local, st = act.steps || {};
  const call = (key, op, data) => caller(ctx, L, key, op, data)();
  bindDnD(el, (drag, drop) => { const [, id] = drag.split(':'); call('bins', 'bin', { msg: id, bin: drop === 'pool' ? null : drop }); });
  const myRoleKey = ctx.group?.myRole?.key; const cRole = ROLE_C[myRoleKey] || '隊員';
  const chat = h('div', { class: 'chat', role: 'log', 'aria-label': '創作節工作群組' }, h('div', { class: 'chat-title' }, '💬 創作節工作群組'),
    v.chat.map((m) => h('div', { class: `msg ${m.src}` }, h('div', { class: 'msg-meta' }, h('b', {}, m.who), h('span', {}, m.time)), h('div', {}, m.text))));
  const notice = h('div', { class: 'notice', role: 'note' }, h('b', {}, '🔔 平台通知'), h('div', {}, v.notice));
  L.parts = L.parts || []; L.reply = L.reply || '';
  const partBtns = v.parts.map((p) => btn(p.text, () => { L.parts = L.parts.includes(p.id) ? L.parts.filter((x) => x !== p.id) : [...L.parts, p.id]; ctx.rerender(); }, 'small' + (L.parts.includes(p.id) ? ' primary' : ''), { 'aria-pressed': String(L.parts.includes(p.id)) }));
  const ta = h('textarea', { class: 'input', rows: 2, placeholder: '也可以自己寫（選填）', 'aria-label': '自己寫回覆' }, L.reply);
  ta.addEventListener('input', () => { L.reply = ta.value; });
  const bins = v.bins.map(([b, label]) => zone(label, b, ...v.msgs.filter((m) => m.at === b).map((m) => chip(m.text, `msg:${m.id}`, { wrong: v.wrongBins.includes(m.id) }))));
  const pool = zone('訊息裡的句子', 'pool', ...v.msgs.filter((m) => !m.at).map((m) => chip(m.text, `msg:${m.id}`)));
  // 個人：最有壓力的句子
  L.pmsg = L.pmsg || ''; L.ppause = L.ppause || '';
  const pressure = h('div', { class: 'stack' },
    h('select', { class: 'input', 'aria-label': '最讓你有壓力的句子', onchange: (e) => { L.pmsg = e.target.value; } }, h('option', { value: '' }, '（選一句最讓你有壓力的話）'), v.msgs.map((m) => h('option', { value: m.text, selected: L.pmsg === m.text }, m.text))),
    h('input', { class: 'input', placeholder: '那時候你會用哪個「暫停動作」？例如：先不回、打給本人', value: L.ppause, oninput: (e) => { L.ppause = e.target.value; }, 'aria-label': '暫停動作' }),
    btn(ctx.me.pressureDone ? '✓ 已記下（可更新）' : '記下來（只有你看得到全文）', async () => { await ctx.personal('pressure', { msg: L.pmsg, pause: L.ppause }); toast('已記下'); }, 'small'));
  el.append(
    h('div', { class: 'role-card' }, h('b', {}, `🎭 你這一段的角色：${cRole}`), h('div', { class: 'muted' }, '三個角色：值班人員決定先做什麼；查證員用聯絡簿發起另一條聯絡；觀察員把要求、壓力和阻止查證的句子貼到分析板。每個人都可以操作，請輪流。')),
    section('群組裡出現了什麼？', '💬', chat, notice),
    section('1. 值班人員：現在先做什麼？', '1', h('div', { class: 'choice-list' },
      btn('把驗證碼貼到群組', () => call('act', 'act', { choice: 'paste' }), ''),
      btn(`在群組裡問「@${v.impostor} 真的是你嗎？」`, () => call('act', 'act', { choice: 'askGroup' }), ''),
      btn('先暫停，不在群組回應，交給查證員確認', () => call('act', 'act', { choice: 'pause' }), '')), doneMark(st.pause), fb(L, 'act')),
    section('2. 查證員：打開可信聯絡簿，換一條路確認', '2', h('p', { class: 'muted' }, '📒 聯絡簿是事件發生前就存好的。'),
      h('div', { class: 'choice-list' }, v.contacts.map((c) => btn(c.label, () => call('call', 'call', { via: c.id }), ''))), doneMark(st.verify), fb(L, 'call')),
    section('3. 觀察員：把句子貼到分析板', '3', pool, h('div', { class: 'zones3' }, bins), btn('檢查分析', () => call('bins', 'checkBins')), doneMark(st.analysis), fb(L, 'bins')),
    section('4. 全組：寫一句回覆', '4', h('p', { class: 'muted' }, '要包含兩個重點：「不轉傳」和「用原有方式查證」。可以選句子組合，也可以自己寫。也可以口頭完成，由導覽員記錄。'),
      h('div', { class: 'choice-list' }, partBtns), ta, btn('送出回覆', () => call('reply', 'reply', { parts: L.parts, text: L.reply }), 'primary'), doneMark(st.reply || v.oral), v.oral ? h('span', { class: 'pill ok' }, '導覽員已記錄口頭完成') : null, fb(L, 'reply')),
    section('個人小記：哪一句最讓你有壓力？', '🫶', h('p', { class: 'muted' }, '這是給你自己的練習，不計分。'), pressure)
  );
}

// ───────── 活動 D ─────────
export function renderD(el, act, ctx) {
  const v = act.view, L = ctx.local, st = act.steps || {};
  const call = (key, op, data) => caller(ctx, L, key, op, data)();
  L.pickA = L.pickA || null;
  const nodeBtn = (n) => btn(n.text, () => {
    if (!L.pickA) { L.pickA = n.id; ctx.rerender(); return; }
    if (L.pickA === n.id) { L.pickA = null; ctx.rerender(); return; }
    const a = L.pickA; L.pickA = null; call('map', 'edge', { a, b: n.id });
  }, 'node' + (L.pickA === n.id ? ' picked' : ''), { 'aria-pressed': String(L.pickA === n.id) });
  const name = (id) => v.nodes.find((n) => n.id === id).text;
  const edges = Object.entries(v.edges).map(([k, lab]) => {
    const [a, b] = k.split('-');
    return h('li', { class: v.wrongEdges.includes(k) ? 'wrong' : '' },
      h('div', {}, `${name(a)} ⟷ ${name(b)}`),
      h('div', { class: 'row' }, v.labels.map(([l, t]) => btn(t, () => call('map', 'label', { edge: k, label: l }), 'small' + (lab === l ? ' primary' : ''), { 'aria-pressed': String(lab === l) })),
        btn('✕ 刪除', () => call('map', 'edge', { a, b }), 'small ghost')));
  });
  const parts = [
    section('1. 把證據連成關係圖，並標記每一條線', '1', h('p', { class: 'muted' }, '先點一個證據，再點另一個，就會連一條線。每條線都要標「已觀察／合理推測／待確認」。'),
      h('div', { class: 'nodes grid3' }, v.nodes.map(nodeBtn)), L.pickA ? h('div', { class: 'muted' }, `已選：${name(L.pickA)}，再點要連的另一個。`) : null,
      h('ul', { class: 'edge-list' }, edges), btn('檢查關係圖', () => call('map', 'checkMap')), doneMark(st.map), fb(L, 'map')),
    section('2. 挑一件「還不能證明的事」', '2', h('div', { class: 'choice-list' }, v.unknownOpts.map((u) => btn(u.text, () => call('unknown', 'unknown', { pick: u.id }), v.unknown?.pick === u.id ? 'primary' : ''))), doneMark(st.unknown), fb(L, 'unknown')),
    section('3. 全組寫交接摘要', '3', h('p', { class: 'muted' }, '照句型寫，讓下一班的人一看就懂。不要寫出沒有證據的指控。'),
      scaffold(L, 'blanks', v.blanks), btn('交接', () => call('summary', 'summary', { blanks: L.blanks }), 'primary'), doneMark(st.summary), fb(L, 'summary'))
  ];
  el.append(...parts);
  if (v.handoff) el.append(section('交接之後……電話響了', '📞', quoteBubble(v.handoff.who, v.handoff.time, v.handoff.say, 'call'), h('p', { class: 'muted' }, '第一幕結束。請完成下面的個人回顧，再等導覽員開啟第二幕。')));
}
