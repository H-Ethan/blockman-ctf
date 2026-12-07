// 第一幕：A 郵件鑑識拼圖、B 資料去向模擬台、C 社交工程角色演練、D 共同調查板
import { h, sfx, toast, drawBlockman } from './common.js';
import { bindDnD } from './dnd.js';
import { section, fb, doneMark, btn, caller, chip, zone, scaffold, radioGroup, quoteBubble, stepper, material } from './ui.js';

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
      h('div', {}, h('b', {}, '寄件者：'), v.sender.name, ' ', v.revealed.header ? null : btn('打開寄件者詳細資料', () => call('mail', 'reveal', { what: 'header' }), v.revealed.header ? 'small' : 'small primary')),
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
    btn('提交決定', () => call('decide', 'decide', { reason: L.reason, channel: L.channel }), 'primary'), fb(L, 'decide'));
  const looked = v.revealed.header && v.revealed.link && v.revealed.image;
  const dndTip = h('p', { class: 'tip' }, '可以拖曳，也可以點一下卡片、再點一下區域。');
  if (looked) el.append(material(L, 'mail', '📧 合作郵件（需要時打開來看）', false, mail));
  el.append(stepper(L, [
    { id: 'look', title: '查看信件', done: looked, fbKey: 'mail', body: looked ? [h('p', { class: 'muted' }, '信件放在上方「合作郵件」裡。')] : [mail],
      now: !v.revealed.header ? '打開寄件者詳細資料，看實際寄件地址。' : !v.revealed.link ? '點信裡的「登入確認參展資格」，看連結實際會去哪裡（不會真的連線）。' : '放大附圖，在城市公開作品牆搜尋相同圖片。',
      means: '顯示名稱可以隨便取；實際地址、連結目的地和圖片來源才是可以查的線索。' },
    { id: 'sort', title: '把郵件欄位分成四類', done: st.sort, fbKey: 'sort', means: '拆開來看，才分得出哪些是來源、哪些在要求你行動、哪些在製造壓力。',
      now: '把每個欄位拖到「來源、內容、要求、壓力」其中一區，再按「檢查分類」。',
      body: [dndTip, pool, h('div', { class: 'zones4' }, zones), btn('檢查分類', () => call('sort', 'checkSort'), 'primary'), fb(L, 'sort')] },
    { id: 'tags', title: '標記每句話在要你做什麼', done: st.tags, fbKey: 'tags', means: '把要求和限時壓力標出來，就看得出這封信想讓你「快點登入」。',
      now: '替每一句選一個標記，再按「檢查標記」。', body: [...lines, btn('檢查標記', () => call('tags', 'checkTags'), 'primary'), fb(L, 'tags')] },
    { id: 'board', title: '分清已知、推測、待查', done: st.board, fbKey: 'board', means: '單一線索不能證明真假；推測和待查的事，要用另一個管道確認。',
      now: '每張便條問自己：親眼看到的？推出來的？還是要問人才知道？拖好後按「檢查整理」。',
      body: [dndTip, spool, h('div', { class: 'zones3' }, cols), btn('檢查整理', () => call('board', 'checkBoard'), 'primary'), fb(L, 'board')] },
    { id: 'decision', title: '說出決定和下一步', done: st.decision, fbKey: 'decide', means: '先不登入，改用原本存好的獨立管道查證。',
      now: '選出「現在先不登入」的理由，和你要用哪個獨立管道確認，然後提交。', body: [decision] }
  ], ctx.rerender));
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
        btn('模擬送出', () => call('send', 'send', { page: p.id }), 'small')),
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
  el.append(stepper(L, [
    { id: 'runs', title: '並排試送兩個登入頁', done: st.runs, fbKey: 'send', means: '外觀可以複製，但資料送去的收件端不一樣。',
      now: '把虛構測試資料卡拖到一個頁面的送出區，按「模擬送出」。兩個頁面都要試。',
      body: [h('p', { class: 'tip' }, '卡片是遊戲道具，不是真的帳號密碼。可以拖曳，也可以點卡片再點送出區。'),
        h('div', { class: 'tray', 'data-drop': 'tray' }, v.card ? h('span', { class: 'muted' }, '（卡片在頁面上）') : card),
        h('div', { class: 'browsers' }, page(v.pages.fake), page(v.pages.real)), fb(L, 'send')] },
    { id: 'edges', title: '畫出資料流向', done: st.edges, fbKey: 'edges', means: '從可疑訊息給的連結進入，資料就會一路送到別人的收件箱。',
      now: '先點起點，再點終點，畫出資料從郵件一路到收件端的箭頭，再按「檢查流向」。',
      body: [h('p', { class: 'tip' }, '再點一次同樣的兩點可以刪掉箭頭。'),
        h('div', { class: 'nodes' }, v.nodes.map(nodeBtn)), L.from ? h('div', { class: 'muted' }, `起點：${v.nodes.find((n) => n[0] === L.from)[1]}，再點終點。`) : null,
        edgeList, btn('檢查流向', () => call('edges', 'checkEdges'), 'primary'), fb(L, 'edges')] },
    { id: 'sentence', title: '用一句話說出來', done: st.sentence, fbKey: 'sentence', means: '平常從自己存的書籤或官方 App 進入，不用訊息裡的連結。',
      now: '選出「看起來像什麼」和「資料實際送到哪裡」，再送出這句話。', body: [h('div', { class: 'sentence' }, '這個畫面看起來像 ',
      h('select', { class: 'input inline', onchange: (e) => { L.looks = e.target.value; }, 'aria-label': '看起來像' }, h('option', { value: '' }, '（選）'), v.looksOpts.map(([k, t]) => h('option', { value: k, selected: L.looks === k }, t))),
      '，但道具資料送到 ',
      h('select', { class: 'input inline', onchange: (e) => { L.dest = e.target.value; }, 'aria-label': '送到' }, h('option', { value: '' }, '（選）'), v.destOpts.map(([k, t]) => h('option', { value: k, selected: L.dest === k }, t))), '。'),
      btn('送出這句話', () => call('sentence', 'sentence', { looks: L.looks, dest: L.dest }), 'primary'), fb(L, 'sentence')] }
  ], ctx.rerender));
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
  const all = st.pause && st.verify && st.analysis && (st.reply || v.oral);
  el.append(
    h('p', { class: 'role-line' }, h('b', {}, `你這一段是：${cRole}`), '　每個人都可以操作，請輪流。'),
    material(L, 'chat', '💬 群組訊息與平台通知', !st.pause, chat, notice),
    stepper(L, [
      { id: 'pause', title: '值班人員：先做什麼', done: st.pause, fbKey: 'act', means: '被催的時候先停下來，不在同一個群組裡處理。',
        now: '讀完群組訊息和通知，選出現在最先做的一件事。',
        body: [h('div', { class: 'choice-list' },
          btn('把驗證碼貼到群組', () => call('act', 'act', { choice: 'paste' }), ''),
          btn(`在群組裡問「@${v.impostor} 真的是你嗎？」`, () => call('act', 'act', { choice: 'askGroup' }), ''),
          btn('先暫停，不在群組回應，交給查證員確認', () => call('act', 'act', { choice: 'pause' }), '')), fb(L, 'act')] },
      { id: 'verify', title: '查證員：換一條路確認', done: st.verify, fbKey: 'call', means: '原本存好的聯絡方式，才能確認對方是不是本人。',
        now: '打開可信聯絡簿，選一個事件前就存好的聯絡方式，問本人是不是真的需要驗證碼。',
        body: [h('p', { class: 'tip' }, '可信聯絡簿：事件發生前就存好的電話與信箱。'), h('div', { class: 'choice-list' }, v.contacts.map((c) => btn(c.label, () => call('call', 'call', { via: c.id }), ''))), fb(L, 'call')] },
      { id: 'analysis', title: '觀察員：分析訊息', done: st.analysis, fbKey: 'bins', means: '冒充訊息通常同時有：要你做的事、催你的壓力、阻止你查證的話。',
        now: '把訊息裡的句子拖到「要求、壓力、阻止查證」三區，再按「檢查分析」。',
        body: [pool, h('div', { class: 'zones3' }, bins), btn('檢查分析', () => call('bins', 'checkBins'), 'primary'), fb(L, 'bins')] },
      { id: 'reply', title: '全組寫一句回覆', done: st.reply || v.oral, fbKey: 'reply', means: '不轉傳驗證碼，用原本的方式確認本人。',
        now: '組合或自己寫一句回覆，要包含「不轉傳」和「用原有方式查證」。也可以口頭說給導覽員聽。',
        body: [h('div', { class: 'choice-list' }, partBtns), ta, btn('送出回覆', () => call('reply', 'reply', { parts: L.parts, text: L.reply }), 'primary'), v.oral ? h('span', { class: 'pill ok' }, '導覽員已記錄口頭完成') : null, fb(L, 'reply')] }
    ], ctx.rerender),
    all ? material(L, 'pressure', '個人小記（選填）：哪一句最讓你有壓力？', false, h('p', { class: 'muted' }, '給自己的練習，不計分。'), pressure) : null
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
  el.append(stepper(L, [
    { id: 'map', title: '把證據連成關係圖', done: st.map, fbKey: 'map', means: '每條線都標清楚，就不會把推測當成事實。',
      now: '點一個證據、再點另一個來連線，替每條線標「已觀察、合理推測或待確認」，再按「檢查關係圖」。',
      body: [h('div', { class: 'nodes grid3' }, v.nodes.map(nodeBtn)), L.pickA ? h('div', { class: 'muted' }, `已選：${name(L.pickA)}，再點要連的另一個。`) : null,
        h('ul', { class: 'edge-list' }, edges), btn('檢查關係圖', () => call('map', 'checkMap'), 'primary'), fb(L, 'map')] },
    { id: 'unknown', title: '挑一件還不能證明的事', done: st.unknown, fbKey: 'unknown', means: '誠實寫出不知道的事，下一班才知道還要查什麼。',
      now: '從下面選一件「目前還沒有證據」的事。',
      body: [h('div', { class: 'choice-list' }, v.unknownOpts.map((u) => btn(u.text, () => call('unknown', 'unknown', { pick: u.id }), ''))), fb(L, 'unknown')] },
    { id: 'summary', title: '寫交接摘要', done: st.summary, fbKey: 'summary', means: '好的交接分開寫「知道的」和「還不知道的」，也不指控沒有證據的人。',
      now: '照句型填空，寫出讓下一班一看就懂的摘要，再按「交接」。',
      body: [h('p', { class: 'tip' }, '不要寫出沒有證據的指控。'), scaffold(L, 'blanks', v.blanks), btn('交接', () => call('summary', 'summary', { blanks: L.blanks }), 'primary'), fb(L, 'summary')] }
  ], ctx.rerender));
  if (v.handoff) el.append(h('div', { class: 'handoff' }, quoteBubble(v.handoff.who, v.handoff.time, v.handoff.say, 'call')));
}
