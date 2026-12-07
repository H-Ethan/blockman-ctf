// 活動引擎：九個活動的狀態、操作、判斷與學習事件
// 所有對錯判斷都在這裡（伺服器端）；view() 只回傳學生端需要、且不含答案的資料。
'use strict';
const K = require('./content');

class ActError extends Error { constructor(m, s = 400) { super(m); this.status = s; } }

// ───────── 共用 ─────────
function step(gs, key, ok) {
  const s = gs.steps[key] || (gs.steps[key] = { tries: 0, ok: false, firstOk: null });
  s.tries++;
  if (s.firstOk === null) s.firstOk = !!ok;
  if (ok && !s.ok) { s.ok = true; s.okAt = Date.now(); s.hintAtOk = gs.hint; }
  return ok;
}
const done = (gs, k) => !!(gs.steps[k] && gs.steps[k].ok);
function misc(gs, tag) { gs.misc[tag] = (gs.misc[tag] || 0) + 1; }
const sub = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (k === 'official' ? K.OFFICIAL : v[k] ?? ''));
const cleanText = (t, max = 300) => String(t || '').normalize('NFKC').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);
const ACCUSE = /(犯人|兇手|凶手|就是他|就是她|故意換|蓄意|是.{1,6}做的|是.{1,6}幹的)/;

// ───────── 證據卡（每張都有「能證明／還不能證明」）─────────
const EVIDENCE = {
  contacts: { icon: '📒', title: '可信聯絡簿', body: '工作室在事件前就存好的聯絡方式：{impostor} 手機 0900-000-1xx（虛構）、策展人林小姐 辦公室分機 2025、系辦 分機 1000。', proves: '這些號碼是事件發生「之前」就存好的，不是可疑訊息提供的。', notYet: '不能證明現在傳訊息的人是誰——要實際用這些方式聯絡才知道。' },
  evA_sender: { icon: '✉️', title: '寄件資訊', body: '顯示名「城市創作節 策展組」，實際寄件地址 curator@{spoof}，回覆地址 help@{spoof}。官方網域是 {official}。', proves: '實際寄件地址不是官方網域；顯示名稱和實際地址不一致。', notYet: '單獨這一點不能證明是詐騙（也可能是外包廠商），要搭配其他線索並查證。' },
  evA_link: { icon: '🔗', title: '連結實際目的地', body: '連結文字寫「登入確認參展資格」，實際前往 https://{spoof}/login。', proves: '按下去會到陌生網域，不是工作室書籤裡的 {official}。', notYet: '不能證明是誰架了這個網站。' },
  evA_image: { icon: '🖼️', title: '公開作品牆搜尋結果', body: '郵件附圖和城市公開作品牆上，你們小隊公開貼出的作品圖完全相同。', proves: '這張圖任何人都能在公開頁取得，「附上我們的作品」不能證明寄件者是主辦單位。', notYet: '不能證明寄件者一定是從公開頁拿的。' },
  bookmark: { icon: '🔖', title: '網址書籤', body: '工作室原本存的官方入口：https://{official}/studio', proves: '這是事件前就存好的官方入口，可以用來獨立查證。', notYet: '不能證明郵件的內容是真是假，需要從這裡登入查看官方公告。' },
  evB_flow: { icon: '➡️', title: '資料去向', body: '從郵件連結送出的道具資料卡，到了 collect.{spoof} 的收件箱；從書籤送出的，到了 {official} 的官方模擬平台。', proves: '兩個頁面外觀相同，但資料送到不同地方。', notYet: '不能證明收件箱背後的人是誰。' },
  notice: { icon: '🔔', title: '登入通知', body: '平台通知：「新裝置登入驗證碼，僅供帳號登入。請勿轉傳。」', proves: '驗證碼的用途是登入；給出去等於讓別人登入你的帳號。', notYet: '不能證明是誰正在嘗試登入。' },
  evC_verify: { icon: '📞', title: '本人確認', body: '用聯絡簿的原有號碼打給 {impostor}，本人說：「那不是我，我沒有開共同作者，也沒有請你傳驗證碼。」', proves: '群組裡的訊息不是本人發的（透過獨立管道確認）。', notYet: '不能證明冒充者是誰。' },
  timeline: { icon: '🕓', title: '事件時間線', body: '16:00 收到合作郵件 → 16:15 確認連結通往仿冒頁 → 16:32 群組有人冒充 {impostor} 索取驗證碼 → 16:40 原有管道確認非本人。', proves: '這些事件發生的先後順序。', notYet: '不能證明這些事是同一個人做的。' },
  zone: { icon: '📡', title: '收件區代號', body: '修復後的傳輸備份：收件區 {zone}。', proves: '攝影師的線索放在郵局 {zone} 收件區。', notYet: '還不知道是哪一格信箱。' },
  repair: { icon: '🧾', title: '郵局維修單', body: 'Base64 信封拆開後：OLD-{old}，也就是「舊招牌原名 {old}」。', proves: '舊招牌被打亂前寫的是 {old}。', notYet: '還不知道字母輪的位移。' },
  art: { icon: '🗄️', title: '作品名', body: '檔案櫃密文 {cabinet} 解開後是 {art}。', proves: '要找的封存圖是作品 {art}。', notYet: '還不知道哪個版本有授權。' },
  record: { icon: '📝', title: '核准紀錄', body: '封存圖畫框裡的隱藏紀錄：{record}', proves: '作者核准的是 V2，範圍只有「{scope}」。', notYet: '不能證明是誰把排程換成 V1。' }
};
function evidenceView(ids, v) {
  return ids.map((id) => { const e = EVIDENCE[id]; return { id, icon: e.icon, title: e.title, body: sub(e.body, v), proves: sub(e.proves, v), notYet: sub(e.notYet, v) }; });
}
function grant(group, ...ids) { for (const id of ids) if (!group.evidence.includes(id)) group.evidence.push(id); }

// ───────── 活動 A：郵件鑑識拼圖 ─────────
const A_CHIPS = [
  { id: 'from_name', label: '寄件顯示名：城市創作節 策展組', ok: ['source'] },
  { id: 'from_addr', label: '實際寄件地址：curator@{spoof}', ok: ['source'], hidden: true },
  { id: 'reply_to', label: '回覆地址：help@{spoof}', ok: ['source'], hidden: true },
  { id: 'sign', label: '署名：策展人 林小姐', ok: ['source', 'content'] },
  { id: 'subject', label: '主旨：【創作節】參展資格確認（今日截止）', ok: ['content', 'pressure'] },
  { id: 'greet', label: '「恭喜你們的作品入選城市創作節！」', ok: ['content'] },
  { id: 'attach', label: '附件：你們的投稿作品圖', ok: ['content'] },
  { id: 'link', label: '連結：〔登入確認參展資格〕', ok: ['request'] },
  { id: 'ask', label: '「登入後請回傳手機收到的驗證碼完成綁定」', ok: ['request'] },
  { id: 'deadline', label: '「今天 {deadline} 前未確認將取消資格」', ok: ['pressure'] },
  { id: 'secret', label: '「名額有限，請勿外流此信」', ok: ['pressure'] }
];
const A_ZONES = [['source', '來源'], ['content', '內容'], ['request', '要求'], ['pressure', '壓力手法']];
const A_TAGS = [['login', '要求登入'], ['deadline', '限時'], ['data', '索取資料'], ['none', '一般資訊']];
const A_LINES = [
  { id: 't1', text: '恭喜你們的作品入選城市創作節。', ok: 'none' },
  { id: 't2', text: '請點下方連結，以工作室帳號登入確認參展資格。', ok: 'login' },
  { id: 't3', text: '今天 {deadline} 前未確認，將取消參展資格。', ok: 'deadline' },
  { id: 't4', text: '登入後請回傳手機收到的驗證碼完成綁定。', ok: 'data' },
  { id: 't5', text: '附件為你們的投稿作品圖，請確認。', ok: 'none' }
];
const A_COLS = [['known', '已知（看到的）'], ['infer', '推測（推出來的）'], ['todo', '待查（還要確認）']];
const A_STMTS = [
  { id: 's1', text: '郵件附圖和公開作品牆上的圖一樣', ok: ['known'], need: 'image' },
  { id: 's2', text: '寄件者可能是從公開作品牆拿到圖片', ok: ['infer'] },
  { id: 's3', text: '連結文字寫「登入確認」，實際前往 {spoof}', ok: ['known'], need: 'link' },
  { id: 's4', text: '{spoof} 是不是主辦單位的網域', ok: ['todo'] },
  { id: 's5', text: '郵件要求在 {deadline} 前登入並回傳驗證碼', ok: ['known'] },
  { id: 's6', text: '這封郵件是詐騙集團寄的', ok: ['infer', 'todo'] },
  { id: 's7', text: '策展人林小姐本人有沒有寄這封信', ok: ['todo'] }
];
const A_REASONS = [
  { id: 'r1', text: '連結實際網址不是我們書籤裡的官方網址', ok: true },
  { id: 'r2', text: '實際寄件地址和官方網域不同，回覆地址也不一樣', ok: true },
  { id: 'r3', text: '郵件裡一定有錯字', ok: false, why: '這封信沒有錯字。只靠表面特徵容易誤判，要用你觀察到的事實。', tag: 'single_clue' },
  { id: 'r4', text: '附圖是我們的作品，所以應該是真的', ok: false, why: '公開作品牆上誰都拿得到這張圖，它不能證明寄件者身分。', tag: 'trust_look' }
];
const A_CHANNELS = [
  { id: 'c1', text: '工作室原本存的官方書籤，或聯絡簿裡策展人的分機', ok: true },
  { id: 'c2', text: '直接回覆這封郵件問清楚', ok: false, why: '回覆會寄到 help@{spoof}，同一個來源不能證明自己是真的。', tag: 'same_channel' },
  { id: 'c3', text: '打郵件署名下方附的電話', ok: false, why: '電話是這封可疑郵件提供的，不是獨立管道。', tag: 'same_channel' }
];

const A = {
  init: () => ({ place: {}, tags: {}, board: {}, revealed: { header: false, link: false, image: false } }),
  view(gs, ctx) {
    const v = ctx.v;
    return {
      chips: A_CHIPS.filter((c) => !c.hidden || gs.revealed.header).map((c) => ({ id: c.id, label: sub(c.label, v), at: gs.place[c.id] || null })),
      zones: A_ZONES, revealed: gs.revealed,
      linkTarget: gs.revealed.link ? `https://${v.spoof}/login?event=fest` : null,
      wall: gs.revealed.image ? { match: true, post: '城市公開作品牆・你們小隊的公開貼文（3 天前）' } : null,
      sender: gs.revealed.header ? { name: '城市創作節 策展組', addr: `curator@${v.spoof}`, reply: `help@${v.spoof}`, official: K.OFFICIAL } : { name: '城市創作節 策展組' },
      lines: A_LINES.map((l) => ({ id: l.id, text: sub(l.text, v), tag: gs.tags[l.id] || null })), tagOpts: A_TAGS,
      stmts: A_STMTS.map((s) => ({ id: s.id, text: sub(s.text, v), at: gs.board[s.id] || null, locked: (s.need === 'image' && !gs.revealed.image) || (s.need === 'link' && !gs.revealed.link) })), cols: A_COLS,
      reasons: A_REASONS.map((r) => ({ id: r.id, text: r.text })), channels: A_CHANNELS.map((c) => ({ id: c.id, text: c.text })),
      wrongSort: gs.wrongSort || [], wrongTags: gs.wrongTags || [], wrongBoard: gs.wrongBoard || [],
      decision: gs.decision || null
    };
  },
  ops: {
    reveal(gs, d, ctx) {
      const k = d.what;
      if (!['header', 'link', 'image'].includes(k)) throw new ActError('未知的操作');
      gs.revealed[k] = true;
      if (k === 'header') grant(ctx.group, 'evA_sender');
      if (k === 'link') grant(ctx.group, 'evA_link');
      if (k === 'image') grant(ctx.group, 'evA_image');
      return { ok: true, msg: { header: '寄件資訊展開了：注意「顯示名」和「實際地址」。', link: '這只是預覽，不會真的連上網路。看清楚實際網址。', image: '在公開作品牆找到一模一樣的圖！' }[k] };
    },
    place(gs, d) {
      if (!A_CHIPS.some((c) => c.id === d.chip)) throw new ActError('沒有這個欄位');
      if (d.zone && !A_ZONES.some(([z]) => z === d.zone)) throw new ActError('沒有這個區域');
      if (d.zone) gs.place[d.chip] = d.zone; else delete gs.place[d.chip];
      return { ok: true };
    },
    checkSort(gs) {
      const vis = A_CHIPS.filter((c) => !c.hidden || gs.revealed.header);
      if (!gs.revealed.header) return { ok: false, msg: '還差一步：先按「展開寄件資訊」，看看完整的寄件地址。' };
      const missing = vis.filter((c) => !gs.place[c.id]);
      if (missing.length) return { ok: false, msg: `還有 ${missing.length} 個欄位沒有放進區域。` };
      const wrong = vis.filter((c) => !c.ok.includes(gs.place[c.id])).map((c) => c.id);
      gs.wrongSort = wrong;
      step(gs, 'sort', !wrong.length);
      return wrong.length ? { ok: false, msg: `有 ${wrong.length} 個欄位可以再想想（已用虛線框標出）。問自己：它是在說「誰寄的」「寫了什麼」「要你做什麼」，還是「催你」？` } : { ok: true, msg: '分類完成！注意：「來源」裡顯示名和實際地址不一樣。' };
    },
    tag(gs, d) {
      if (!A_LINES.some((l) => l.id === d.line) || !A_TAGS.some(([t]) => t === d.tag)) throw new ActError('標記不正確');
      gs.tags[d.line] = d.tag; return { ok: true };
    },
    checkTags(gs) {
      if (A_LINES.some((l) => !gs.tags[l.id])) return { ok: false, msg: '每一句都要標記，一般資訊也要標。' };
      const wrong = A_LINES.filter((l) => gs.tags[l.id] !== l.ok).map((l) => l.id);
      gs.wrongTags = wrong; step(gs, 'tags', !wrong.length);
      return wrong.length ? { ok: false, msg: `有 ${wrong.length} 句可以再看一次：這句話要你「登入」、「趕時間」、「交出資料」，還是只是告知？` } : { ok: true, msg: '時間線標好了：要求登入、限時、索取資料，三種手法都在同一封信裡。' };
    },
    board(gs, d) {
      const s = A_STMTS.find((x) => x.id === d.stmt);
      if (!s) throw new ActError('沒有這張便條');
      if (d.col && !A_COLS.some(([c]) => c === d.col)) throw new ActError('沒有這一欄');
      if (d.col) gs.board[d.stmt] = d.col; else delete gs.board[d.stmt];
      return { ok: true };
    },
    checkBoard(gs) {
      if (!gs.revealed.image || !gs.revealed.link) return { ok: false, msg: '還有證據沒查：先預覽連結、在公開作品牆搜尋附圖。' };
      if (A_STMTS.some((s) => !gs.board[s.id])) return { ok: false, msg: '每張便條都要放進一欄。' };
      const wrong = A_STMTS.filter((s) => !s.ok.includes(gs.board[s.id])).map((s) => s.id);
      gs.wrongBoard = wrong;
      if (wrong.includes('s6') || wrong.includes('s2')) misc(gs, 'fact_vs_inference');
      step(gs, 'board', !wrong.length);
      return wrong.length ? { ok: false, msg: `有 ${wrong.length} 張便條可以再想想：這是你「親眼看到」的，還是「推出來的」，或是「還要問人」才知道？` } : { ok: true, msg: '整理好了：至少一項支持證據、一項待確認資訊都有了。' };
    },
    decide(gs, d, ctx) {
      if (!done(gs, 'board')) return { ok: false, msg: '提交判斷前，先完成「已知／推測／待查」整理。' };
      const r = A_REASONS.find((x) => x.id === d.reason), c = A_CHANNELS.find((x) => x.id === d.channel);
      if (!r || !c) return { ok: false, msg: '兩個空格都要選。' };
      const ok = r.ok && c.ok;
      gs.decision = { reason: r.id, channel: c.id, ok };
      if (!r.ok) misc(gs, r.tag); if (!c.ok) misc(gs, c.tag);
      step(gs, 'decision', ok);
      if (!ok) return { ok: false, msg: sub([!r.ok && r.why, !c.ok && c.why].filter(Boolean).join(' '), ctx.v) };
      grant(ctx.group, 'bookmark');
      return { ok: true, msg: '判斷合理：先不登入，用原本存的書籤和分機查證。你們拿到了「網址書籤」。' };
    }
  },
  isDone: (gs) => ['sort', 'tags', 'board', 'decision'].every((k) => done(gs, k)),
  stepKeys: ['sort', 'tags', 'board', 'decision'],
  explainKey: 'decision'
};

// ───────── 活動 B：資料去向模擬台 ─────────
const B_NODES = [['mail', '郵件'], ['fake', '仿冒頁'], ['bad', '陌生收件箱'], ['bm', '原有書籤'], ['real', '官方模擬平台']];
const B_EDGES = ['mail>fake', 'fake>bad', 'bm>real'];
const B = {
  init: () => ({ info: {}, card: null, runs: {}, edges: [], first: null }),
  view(gs, ctx) {
    const v = ctx.v;
    const pages = {
      fake: { id: 'fake', from: '從郵件連結開啟', url: `https://${v.spoof}/login`, info: gs.info.fake ? { source: '來源標記：由郵件連結開啟（不在工作室書籤中）', action: `提交目的地：https://collect.${v.spoof}/inbox` } : null },
      real: { id: 'real', from: '從工作室原本存的書籤開啟', url: `https://${K.OFFICIAL}/studio`, info: gs.info.real ? { source: '來源標記：工作室書籤（事件前就存好）', action: `提交目的地：https://${K.OFFICIAL}/api/login（官方模擬平台）` } : null }
    };
    return {
      pages, card: gs.card, runs: gs.runs, nodes: B_NODES, edges: gs.edges, wrongEdges: gs.wrongEdges || [],
      sentence: gs.sentence || null,
      looksOpts: [['l1', '城市創作節的官方登入頁'], ['l2', '一個明顯的假網站'], ['l3', '一般的搜尋頁面']],
      destOpts: [['d1', `陌生收件箱（collect.${v.spoof}）`], ['d2', `官方模擬平台（${K.OFFICIAL}）`], ['d3', '不知道，看不出來']]
    };
  },
  ops: {
    info(gs, d) { if (!['fake', 'real'].includes(d.page)) throw new ActError('沒有這個頁面'); gs.info[d.page] = true; return { ok: true }; },
    drop(gs, d) { if (![null, 'fake', 'real'].includes(d.page ?? null)) throw new ActError('沒有這個頁面'); gs.card = d.page ?? null; return { ok: true }; },
    send(gs, d, ctx) {
      if (!gs.card || gs.card !== d.page) return { ok: false, msg: '先把「虛構測試資料卡」拖到這個頁面的送出區。' };
      if (!gs.first) gs.first = d.page;
      const v = ctx.v;
      gs.runs[d.page] = d.page === 'fake' ? { dest: `collect.${v.spoof}/inbox`, label: '陌生收件箱' } : { dest: `${K.OFFICIAL}/api/login`, label: '官方模擬平台' };
      gs.card = null;
      if (gs.runs.fake && gs.runs.real) { step(gs, 'runs', true); grant(ctx.group, 'evB_flow'); }
      return { ok: true, msg: d.page === 'fake' ? `道具資料被送到 collect.${v.spoof} 的陌生收件箱。（這是模擬，已自動撤回，沒有送出任何真實資料。）` : '道具資料送到官方模擬平台。（模擬資料，已自動撤回。）', run: gs.runs[d.page] };
    },
    retract(gs, d) { delete gs.runs[d.page]; return { ok: true, msg: '已撤回。可以重做一次。' }; },
    edge(gs, d) {
      const ids = B_NODES.map(([n]) => n);
      if (!ids.includes(d.from) || !ids.includes(d.to) || d.from === d.to) throw new ActError('箭頭不正確');
      const e = `${d.from}>${d.to}`;
      gs.edges = gs.edges.includes(e) ? gs.edges.filter((x) => x !== e) : [...gs.edges, e];
      return { ok: true };
    },
    checkEdges(gs) {
      if (!(gs.runs.fake && gs.runs.real)) return { ok: false, msg: '先把兩條路都「模擬送出」一次，再畫流向。' };
      const wrong = gs.edges.filter((e) => !B_EDGES.includes(e));
      const missing = B_EDGES.filter((e) => !gs.edges.includes(e));
      gs.wrongEdges = wrong;
      const ok = !wrong.length && !missing.length;
      step(gs, 'edges', ok);
      if (ok) return { ok: true, msg: '資料流向畫對了：外觀一樣，去向不同。' };
      return { ok: false, msg: [wrong.length && `有 ${wrong.length} 條箭頭和動畫看到的不一樣（紅色虛線）。`, missing.length && `還少 ${missing.length} 條：從「郵件」和「原有書籤」出發，一路畫到收件端。`].filter(Boolean).join(' ') };
    },
    sentence(gs, d) {
      if (!done(gs, 'edges')) return { ok: false, msg: '先畫好資料流向。' };
      const ok = d.looks === 'l1' && d.dest === 'd1';
      gs.sentence = { looks: d.looks, dest: d.dest, ok };
      step(gs, 'sentence', ok);
      if (ok) return { ok: true, msg: '說得好：畫面看起來像官方登入頁，但道具資料送到陌生收件箱。' };
      if (d.looks === 'l2') return { ok: false, msg: '再看一次截圖：它其實做得和官方幾乎一樣，這正是仿冒頁危險的地方。' };
      return { ok: false, msg: '回看動畫：從郵件連結送出的卡片，最後停在哪個收件端？' };
    }
  },
  isDone: (gs) => ['runs', 'edges', 'sentence'].every((k) => done(gs, k)),
  stepKeys: ['runs', 'edges', 'sentence'],
  explainKey: 'sentence'
};

// ───────── 活動 C：社交工程角色演練 ─────────
const C_MSG = [
  { id: 'm1', text: '合作已確認。', ok: ['pressure'] },
  { id: 'm2', text: '我在幫大家開共同作者。', ok: ['request', 'pressure'] },
  { id: 'm3', text: '平台等一下會傳六位數，請貼到這裡。', ok: ['request'] },
  { id: 'm4', text: '五點截止，', ok: ['pressure'] },
  { id: 'm5', text: '先不要打電話問策展人，', ok: ['block'] },
  { id: 'm6', text: '會來不及。', ok: ['pressure'] }
];
const C_BINS = [['request', '要求的行動'], ['pressure', '施壓手法'], ['block', '阻止查證']];
const C_REPLY_PARTS = [
  { id: 'p1', text: '驗證碼只用來登入，我不會轉傳。', key: 'noforward' },
  { id: 'p2', text: '我會用聯絡簿裡原本存的方式跟你確認。', key: 'verify' },
  { id: 'p3', text: '好，等我一下馬上貼。', key: 'bad' },
  { id: 'p4', text: '你先說你的學號，我再給你。', key: 'bad2' },
  { id: 'p5', text: '我先暫停，不會在這個群組處理。', key: 'pause' }
];
const C = {
  init: () => ({ log: [], bins: {}, actions: [], verified: false, oral: false }),
  view(gs, ctx) {
    const v = ctx.v;
    return {
      impostor: v.impostor,
      chat: [
        { who: v.impostor, time: '16:32', text: `合作已確認。我在幫大家開共同作者。平台等一下會傳六位數，請貼到這裡。五點截止，先不要打電話問策展人，會來不及。`, src: 'group' },
        ...gs.log
      ],
      notice: '新裝置登入驗證碼 ●●●●●●（模糊道具，不可輸入）。僅供帳號登入，請勿轉傳。',
      contacts: [
        { id: 'phone', label: `📱 ${v.impostor}：手機 0900-000-1xx（聯絡簿，事件前存好）` },
        { id: 'office', label: '☎️ 策展人林小姐：辦公室分機 2025（聯絡簿）' },
        { id: 'groupdm', label: `💬 私訊群組裡的「${v.impostor}」帳號` },
        { id: 'callback', label: '📞 請對方留一支電話給你回撥' }
      ],
      msgs: C_MSG.map((m) => ({ id: m.id, text: m.text, at: gs.bins[m.id] || null })), bins: C_BINS,
      wrongBins: gs.wrongBins || [],
      parts: C_REPLY_PARTS.map((p) => ({ id: p.id, text: p.text })),
      reply: gs.reply || null, verified: gs.verified, oral: gs.oral,
      actions: gs.actions
    };
  },
  ops: {
    act(gs, d, ctx) {
      const v = ctx.v;
      gs.actions.push(d.choice);
      if (d.choice === 'paste') {
        misc(gs, 'pasted_code'); step(gs, 'pause', false);
        gs.log.push({ who: '系統模擬', time: '16:34', text: `⚠ 如果剛剛真的貼出驗證碼：「新裝置已登入你的工作室帳號」——對方可以改密碼、發文。這只是模擬，已全部撤回。`, src: 'sim' });
        return { ok: false, msg: '看到後果了嗎？驗證碼就是鑰匙。幸好這只是模擬，已撤回。再選一次你要先做什麼。' };
      }
      if (d.choice === 'askGroup') {
        misc(gs, 'identity_display'); step(gs, 'pause', false);
        gs.log.push({ who: '你們', time: '16:34', text: `@${v.impostor} 真的是你嗎？`, src: 'group' }, { who: v.impostor, time: '16:34', text: '是我，快點！', src: 'group' });
        return { ok: false, msg: '對方說「是我」——可是回答的帳號就是同一個發訊息的帳號。同一個來源不能證明自己。換一條獨立的路查證。' };
      }
      if (d.choice === 'pause') {
        step(gs, 'pause', true);
        return { ok: true, msg: '先暫停，不在群組裡回應。查證員：打開聯絡簿，用原本存的方式聯絡本人。' };
      }
      throw new ActError('沒有這個選項');
    },
    call(gs, d, ctx) {
      const v = ctx.v;
      if (d.via === 'phone' || d.via === 'office') {
        gs.verified = true; step(gs, 'verify', true); grant(ctx.group, 'evC_verify', 'notice', 'contacts');
        gs.log.push(d.via === 'phone'
          ? { who: `${v.impostor}（用聯絡簿號碼打通）`, time: '16:38', text: '那不是我，我沒有開共同作者，也沒有請你傳驗證碼。我的帳號可能被冒用了，我馬上處理！', src: 'phone' }
          : { who: '策展人林小姐（辦公室分機）', time: '16:38', text: '我沒有寄合作郵件，也沒有請任何人收驗證碼。謝謝你們先打來確認！', src: 'phone' });
        return { ok: true, msg: '獨立查證成功：用事件前就存好的聯絡方式，確認了本人沒有發出這個要求。' };
      }
      if (d.via === 'groupdm' || d.via === 'callback') {
        misc(gs, 'identity_display'); step(gs, 'verify', false);
        gs.log.push({ who: v.impostor, time: '16:37', text: d.via === 'groupdm' ? '就跟你說是我了，快貼！' : '你打 0911-xxx-xxx 給我（對方提供的號碼）。', src: 'group' });
        return { ok: false, msg: d.via === 'groupdm' ? '私訊的還是同一個帳號，答案當然是「是我」。' : '號碼是對方給的，打過去也只會打給對方。要用「你原本就存好」的聯絡方式。' };
      }
      throw new ActError('沒有這個聯絡方式');
    },
    bin(gs, d) {
      if (!C_MSG.some((m) => m.id === d.msg)) throw new ActError('沒有這句話');
      if (d.bin && !C_BINS.some(([b]) => b === d.bin)) throw new ActError('沒有這一欄');
      if (d.bin) gs.bins[d.msg] = d.bin; else delete gs.bins[d.msg];
      return { ok: true };
    },
    checkBins(gs) {
      if (C_MSG.some((m) => !gs.bins[m.id])) return { ok: false, msg: '每一句都要貼到分析板上。' };
      const wrong = C_MSG.filter((m) => !m.ok.includes(gs.bins[m.id])).map((m) => m.id);
      gs.wrongBins = wrong; step(gs, 'analysis', !wrong.length);
      return wrong.length ? { ok: false, msg: `有 ${wrong.length} 句可以再想想：它是要你「做什麼」、在「催你」，還是在「阻止你去查」？` } : { ok: true, msg: '分析完成：「先不要打電話問策展人」就是在阻止你查證——這本身就是警訊。' };
    },
    reply(gs, d) {
      const parts = (Array.isArray(d.parts) ? d.parts : []).filter((p) => C_REPLY_PARTS.some((x) => x.id === p));
      const text = cleanText(d.text, 200);
      const keys = parts.map((p) => C_REPLY_PARTS.find((x) => x.id === p).key);
      const hasNo = keys.includes('noforward') || /(不|不會|不能).{0,6}(轉傳|傳|給|貼)/.test(text);
      const hasVerify = keys.includes('verify') || /(原本|原有|聯絡簿|打電話|本人|查證|確認)/.test(text);
      const bad = keys.includes('bad') || keys.includes('bad2');
      const ok = hasNo && hasVerify && !bad;
      gs.reply = { parts, text, ok };
      step(gs, 'reply', ok);
      if (ok) return { ok: true, msg: '這句回覆包含兩個重點：不轉傳、用原有方式查證。' };
      if (bad) return { ok: false, msg: '回覆裡還有「答應給」的句子。對方要什麼資訊都不給，改用原有方式查證。' };
      return { ok: false, msg: `還差：${[!hasNo && '「不轉傳驗證碼」', !hasVerify && '「用原有方式查證」'].filter(Boolean).join('和')}。` };
    }
  },
  isDone: (gs) => done(gs, 'verify') && done(gs, 'analysis') && (done(gs, 'reply') || gs.oral),
  stepKeys: ['pause', 'verify', 'analysis', 'reply'],
  explainKey: 'reply'
};

// ───────── 活動 D：共同調查板與交接 ─────────
const D_NODES = [
  ['n1', '公開貼文中的圖片'], ['n2', '郵件附圖'], ['n3', '郵件連結'], ['n4', '仿冒登入頁'], ['n5', '測試資料收件端'],
  ['n6', '群組身分「{impostor}」'], ['n7', '原有聯絡管道確認非本人'], ['n8', '登入通知'], ['n9', '驗證碼用途：僅供登入']
];
const D_REQUIRED = { 'n1-n2': ['infer'], 'n3-n4': ['seen'], 'n4-n5': ['seen'], 'n6-n7': ['seen'], 'n8-n9': ['seen'] };
const D_LABELS = [['seen', '已觀察'], ['infer', '合理推測'], ['todo', '待確認']];
const D_UNKNOWN = [
  { id: 'u1', text: '誰建立了假登入頁', ok: true },
  { id: 'u2', text: '誰更換了展場排程裡的作品', ok: true },
  { id: 'u3', text: '郵件連結通往陌生網域', ok: false, why: '這一點我們在預覽和模擬裡已經「觀察到」了，不是未知。' },
  { id: 'u4', text: '{impostor} 本人有沒有要驗證碼', ok: false, why: '這一點已經用聯絡簿的原有號碼確認過了。' }
];
const D_BLANKS = ['我們收到＿＿', '我們透過＿＿確認＿＿', '目前證據顯示＿＿', '仍不知道＿＿', '下一步應＿＿'];
const ekey = (a, b) => [a, b].sort().join('-');
const D = {
  init: () => ({ edges: {} }),
  view(gs, ctx) {
    const v = ctx.v;
    return {
      nodes: D_NODES.map(([id, t]) => ({ id, text: sub(t, v) })), labels: D_LABELS,
      edges: gs.edges, wrongEdges: gs.wrongEdges || [],
      unknownOpts: D_UNKNOWN.map((u) => ({ id: u.id, text: sub(u.text, v) })), unknown: gs.unknown || null,
      blanks: D_BLANKS, summary: gs.summary || null,
      handoff: gs.handoffDone ? { who: '策展人林小姐（來電）', time: '下午 5:05', say: '邀約是假的，但城市展覽本身是真的。排程系統裡出現作品版本不一致。請協助核對作者核准的明信片。' } : null
    };
  },
  ops: {
    edge(gs, d) {
      const ids = D_NODES.map(([n]) => n);
      if (!ids.includes(d.a) || !ids.includes(d.b) || d.a === d.b) throw new ActError('連線不正確');
      const k = ekey(d.a, d.b);
      if (gs.edges[k] !== undefined) delete gs.edges[k]; else gs.edges[k] = null;
      return { ok: true };
    },
    label(gs, d) {
      if (!(d.edge in gs.edges)) throw new ActError('先連線再標記');
      if (!D_LABELS.some(([l]) => l === d.label)) throw new ActError('標記不正確');
      gs.edges[d.edge] = d.label; return { ok: true };
    },
    checkMap(gs) {
      const keys = Object.keys(gs.edges);
      const unlabeled = keys.filter((k) => !gs.edges[k]);
      if (unlabeled.length) return { ok: false, msg: `有 ${unlabeled.length} 條線還沒標記「已觀察／合理推測／待確認」。` };
      const extra = keys.filter((k) => !D_REQUIRED[k]);
      const missing = Object.keys(D_REQUIRED).filter((k) => !(k in gs.edges));
      const badLabel = keys.filter((k) => D_REQUIRED[k] && !D_REQUIRED[k].includes(gs.edges[k]));
      gs.wrongEdges = [...extra, ...badLabel];
      if (badLabel.includes('n1-n2')) misc(gs, 'fact_vs_inference');
      const ok = !extra.length && !missing.length && !badLabel.length;
      step(gs, 'map', ok);
      if (ok) return { ok: true, msg: '關係圖完成：「從公開貼文取得圖片」只是合理推測，其他四條都是親眼觀察到的。' };
      const tips = [];
      if (missing.length) tips.push(`還少 ${missing.length} 條線。每條都是「一個證據 → 它導向的結果」。`);
      if (extra.length) tips.push(`有 ${extra.length} 條線連到不相關的東西（紅色虛線）。`);
      if (badLabel.length) tips.push(`有 ${badLabel.length} 條線的標記再想想：是親眼看到，還是推出來的？`);
      return { ok: false, msg: tips.join(' ') };
    },
    unknown(gs, d, ctx) {
      const u = D_UNKNOWN.find((x) => x.id === d.pick);
      if (!u) throw new ActError('請選一項');
      gs.unknown = { pick: u.id, ok: u.ok };
      step(gs, 'unknown', u.ok);
      if (!u.ok) misc(gs, 'fact_vs_inference');
      return u.ok ? { ok: true, msg: '對，這件事目前沒有證據，不能把推測當事實。' } : { ok: false, msg: sub(u.why, ctx.v) };
    },
    summary(gs, d, ctx) {
      if (!done(gs, 'map') || !done(gs, 'unknown')) return { ok: false, msg: '先完成關係圖和「還不能證明的事」。' };
      const b = (Array.isArray(d.blanks) ? d.blanks : []).slice(0, 5).map((x) => cleanText(x, 120));
      const empty = D_BLANKS.filter((_, i) => (b[i] || '').length < 2);
      const accuse = b.some((x) => ACCUSE.test(x));
      const ok = !empty.length && !accuse;
      gs.summary = { blanks: b, ok };
      step(gs, 'summary', ok);
      if (accuse) { misc(gs, 'accusation'); return { ok: false, msg: '摘要裡有在指認「誰做的」。目前沒有證據，請改寫成「仍不知道誰……」。' }; }
      if (empty.length) return { ok: false, msg: `還有空格沒寫：${empty.map((x) => `「${x}」`).join('、')}。` };
      gs.handoffDone = true; grant(ctx.group, 'timeline');
      return { ok: true, msg: '交接完成！策展人來電了……' };
    }
  },
  isDone: (gs) => ['map', 'unknown', 'summary'].every((k) => done(gs, k)),
  stepKeys: ['map', 'unknown', 'summary'],
  explainKey: 'summary'
};

// ───────── 活動 E：修復失真的二進位訊號 ─────────
const PV = [128, 64, 32, 16, 8, 4, 2, 1];
const E_EXPLAIN = [
  { id: 'e1', text: '兩份備份各掉了不同的燈；任一份亮的格子，原本就是亮的', ok: true },
  { id: 'e2', text: '兩份的數字加起來比較大，比較準', ok: false },
  { id: 'e3', text: '只要有其中一份就夠了，另一份用不到', ok: false }
];
const E = {
  init: () => ({ rows: [{ bits: '00000000' }, { bits: '00000000' }], compares: 0 }),
  view(gs, ctx) {
    const v = ctx.v;
    // 每位組員只拿到自己那一份（單人或教師示範時兩份都有）
    const idx = ctx.memberIndex, solo = ctx.groupSize < 2;
    const mine = v.sources.map((pair) => (solo ? { s1: pair[0], s2: pair[1] } : idx % 2 === 0 ? { s1: pair[0] } : { s2: pair[1] }));
    return {
      rows: gs.rows.map((r, i) => ({ bits: r.bits, sum: r.sum ?? null, letter: r.letter ?? null, bitsOk: done(gs, `bits${i}`), sumOk: done(gs, `sum${i}`), letterOk: done(gs, `letter${i}`), wrongCells: r.wrongCells || [] })),
      mine, solo, mySource: solo ? '兩份' : idx % 2 === 0 ? '備份一' : '備份二', pv: PV,
      lastCompare: gs.lastCompare || null,
      explainOpts: E_EXPLAIN.map((e) => ({ id: e.id, text: e.text })), explain: gs.explain || null
    };
  },
  ops: {
    compare(gs, d, ctx) {
      const r = Number(d.row), c = Number(d.cell);
      if (![0, 1].includes(r) || !(c >= 0 && c < 8)) throw new ActError('沒有這一格');
      const [s1, s2] = ctx.v.sources[r];
      gs.compares++;
      const same = s1[c] === s2[c];
      gs.lastCompare = { row: r, cell: c, same };
      return { ok: true, msg: `第 ${r + 1} 排、位值 ${PV[c]} 這一格：兩份備份「${same ? '相同' : '不同'}」。${same ? '' : '問問拿另一份的隊友，那一格是亮還是暗。'}` };
    },
    toggle(gs, d) {
      const r = Number(d.row), c = Number(d.cell);
      if (![0, 1].includes(r) || !(c >= 0 && c < 8)) throw new ActError('沒有這一格');
      if (done(gs, `bits${r}`)) return { ok: false, msg: '這一排已經修好了。' };
      const b = gs.rows[r].bits.split(''); b[c] = b[c] === '1' ? '0' : '1'; gs.rows[r].bits = b.join('');
      return { ok: true };
    },
    checkBits(gs, d, ctx) {
      const r = Number(d.row); if (![0, 1].includes(r)) throw new ActError('沒有這一排');
      const want = ctx.v.sources[r][0].split('').map((x, i) => (x === '1' || ctx.v.sources[r][1][i] === '1' ? '1' : '0')).join('');
      const have = gs.rows[r].bits;
      const wrong = [...want].map((x, i) => (x !== have[i] ? i : -1)).filter((i) => i >= 0);
      const s = gs.steps[`bits${r}`];
      gs.rows[r].wrongCells = (s && s.tries >= 1) ? wrong : [];
      step(gs, `bits${r}`, !wrong.length);
      if (!wrong.length) return { ok: true, msg: `第 ${r + 1} 排修好了：${have}。接著把亮燈的位值加起來。` };
      if (have.split('').filter((x) => x === '1').length === 0) return { ok: false, msg: '燈板還是全暗的。把兩份備份中「有亮」的格子點亮。' };
      return { ok: false, msg: `還有 ${wrong.length} 格不對。${gs.rows[r].wrongCells.length ? '（已用虛線框標出要回看的格子）' : '用「比對」看看哪幾格兩份備份不同。'}` };
    },
    sum(gs, d, ctx) {
      const r = Number(d.row); if (!done(gs, `bits${r}`)) return { ok: false, msg: '先把這一排的燈修好。' };
      const want = ctx.v.zone.charCodeAt(r), n = Number(String(d.value).normalize('NFKC').trim());
      gs.rows[r].sum = n;
      const ok = n === want; step(gs, `sum${r}`, ok);
      if (ok) return { ok: true, msg: `加總正確：${n}。到 ASCII 表找 ${n} 對應的字元。` };
      return { ok: false, msg: n > want ? '數字太大了：是不是把暗燈的位值也加進去了？' : '數字太小了：檢查每盞亮燈上方的位值都有加到。' };
    },
    letter(gs, d, ctx) {
      const r = Number(d.row); if (!done(gs, `sum${r}`)) return { ok: false, msg: '先算出這一排的十進位總和。' };
      const ch = String(d.ch || '').normalize('NFKC').trim().slice(0, 1);
      gs.rows[r].letter = ch;
      const ok = ch === ctx.v.zone[r]; step(gs, `letter${r}`, ok);
      if (!ok && ch.toUpperCase() === ctx.v.zone[r]) return { ok: false, msg: '差一點：大寫和小寫在 ASCII 表裡是不同的數字。' };
      return ok ? { ok: true, msg: `第 ${r + 1} 個字母是 ${ch}。` } : { ok: false, msg: '再對一次 ASCII 表：找和你的總和「完全一樣」的數字。' };
    },
    explain(gs, d, ctx) {
      const e = E_EXPLAIN.find((x) => x.id === d.pick); if (!e) throw new ActError('請選一項');
      gs.explain = { pick: e.id, ok: e.ok }; step(gs, 'explain', e.ok);
      if (e.ok && E.allLetters(gs)) grant(ctx.group, 'zone');
      return e.ok ? { ok: true, msg: '說得好！這也是資料備援的道理：一份壞了，另一份可以補。' } : { ok: false, msg: e.id === 'e2' ? '一盞燈只有亮或暗，不會變成「2」。' : '試試看只用一份：會少掉哪幾盞燈？' };
    }
  },
  allLetters: (gs) => [0, 1].every((r) => done(gs, `letter${r}`)),
  isDone: (gs) => E.allLetters(gs) && done(gs, 'explain'),
  stepKeys: ['bits0', 'sum0', 'letter0', 'bits1', 'sum1', 'letter1', 'explain'],
  explainKey: 'explain'
};

// ───────── 活動 F：燈塔摩斯訊號＋Base64 信封 ─────────
const F_Q = [
  { id: 'q1', text: '不是加密：規則公開，沒有金鑰也能還原', ok: true },
  { id: 'q2', text: '是加密：看起來像亂碼，所以別人讀不懂', ok: false, tag: 'b64_is_encryption' },
  { id: 'q3', text: '是密碼：要有正確的密碼才能拆開', ok: false, tag: 'b64_is_encryption' }
];
const F = {
  init: () => ({ wrongBoxes: [] }),
  view(gs, ctx) {
    const v = ctx.v;
    return {
      zone: v.zone, signal: [...v.morse].map((c) => (c === '.' ? 1 : 3)),
      boxes: K.MAILBOX_LETTERS, tagsOk: done(gs, 'tags'), tags: gs.tags || '', wrongTagPos: gs.wrongTagPos || [],
      opened: done(gs, 'box') ? { box: v.box, letter: v.letter64 } : null, slips: gs.slips || [],
      decodeOk: done(gs, 'decode'), decoded: done(gs, 'decode') ? `OLD-${v.old}` : null,
      qOpts: F_Q.map((q) => ({ id: q.id, text: q.text })), q: gs.q || null
    };
  },
  ops: {
    tag(gs, d, ctx) {
      const t = String(d.tags || '').toUpperCase().replace(/[^SL]/g, '');
      const want = [...ctx.v.morse].map((c) => (c === '.' ? 'S' : 'L')).join('');
      gs.tags = t;
      const ok = t === want; step(gs, 'tags', ok);
      if (ok) return { ok: true, msg: `標記完成：${[...t].map((x) => (x === 'S' ? '短' : '長')).join('、')}。到摩斯表找同樣的組合。` };
      if (t.length !== want.length) { gs.wrongTagPos = []; return { ok: false, msg: `你標了 ${t.length} 段，燈塔一共閃了 ${want.length} 段。重播一次，數數看。` }; }
      gs.wrongTagPos = [...t].map((x, i) => (x !== want[i] ? i : -1)).filter((i) => i >= 0);
      return { ok: false, msg: `段數對了，但有 ${gs.wrongTagPos.length} 段的長短再看一次（已標出）。` };
    },
    open(gs, d, ctx) {
      const b = String(d.box || '');
      if (!K.MAILBOX_LETTERS.includes(b)) throw new ActError('沒有這個信箱');
      const ok = b === ctx.v.box; step(gs, 'box', ok);
      if (ok) return { ok: true, msg: `${b} 號信箱打開了！裡面有一封數位信件。` };
      const m = K.MORSE[b], mine = gs.tags || '';
      const slip = `退件：${b} 號信箱的燈號是 ${[...m].map((c) => (c === '.' ? '短' : '長')).join('、')}（${m.length} 段）。你標記的是 ${[...mine].map((x) => (x === 'S' ? '短' : '長')).join('、') || '（還沒標記）'}（${mine.length} 段）。比較訊號的數量和先後。`;
      gs.slips = [...(gs.slips || []), slip].slice(-3);
      return { ok: false, msg: slip };
    },
    decode(gs, d, ctx) {
      if (!done(gs, 'box')) return { ok: false, msg: '先打開正確的信箱。' };
      const t = String(d.text || '').normalize('NFKC').trim().toUpperCase().replace(/\s+/g, '');
      const ok = t === `OLD-${ctx.v.old}`; step(gs, 'decode', ok);
      if (ok) { grant(ctx.group, 'repair'); return { ok: true, msg: `拆開了：OLD-${ctx.v.old}。維修單寫著「舊招牌原名 ${ctx.v.old}」。` }; }
      return { ok: false, msg: '這不是信封拆開後的內容。把信件拖進解碼器，按「拆開信封」，再把結果交出來。' };
    },
    q(gs, d) {
      const q = F_Q.find((x) => x.id === d.pick); if (!q) throw new ActError('請選一項');
      gs.q = { pick: q.id, ok: q.ok }; if (!q.ok) misc(gs, q.tag); step(gs, 'b64q', q.ok);
      return q.ok ? { ok: true, msg: '沒錯。Base64 只是「換一種表示」；真正的加密需要金鑰。' } : { ok: false, msg: '剛剛你們拆開信封時，有用到任何金鑰或密碼嗎？' };
    }
  },
  isDone: (gs) => ['tags', 'box', 'decode', 'b64q'].every((k) => done(gs, k)),
  stepKeys: ['tags', 'box', 'decode', 'b64q'],
  explainKey: 'b64q'
};

// ───────── 活動 G：已知明文推凱薩位移 ─────────
function gTiles(v) {
  // 原名四個字母＋兩個干擾字母，順序固定打亂
  const extra = ['Q', 'X', 'Z', 'V'].filter((c) => !v.old.includes(c)).slice(0, 2);
  const all = [...v.old, ...extra];
  return all.map((c, i) => ({ id: `t${i}`, ch: c })).sort((a, b) => (a.ch + a.id).localeCompare(b.ch + b.id));
}
const G = {
  init: () => ({ slots: [null, null, null, null] }),
  view(gs, ctx) {
    const v = ctx.v, tiles = gTiles(v);
    const dist = (p, c) => (c.charCodeAt(0) - p.charCodeAt(0) + 26) % 26;
    return {
      old: v.old, rubbing: v.rubbing, cabinet: v.cabinet, tiles,
      slots: gs.slots.map((t, i) => { const tile = tiles.find((x) => x.id === t); return tile ? { tile: t, ch: tile.ch, dist: dist(tile.ch, v.rubbing[i]) } : null; }),
      conflicts: gs.conflicts || [], pairsOk: done(gs, 'pairs'), wheelOk: done(gs, 'wheel'), shift: done(gs, 'wheel') ? v.shift : null,
      decodeOk: done(gs, 'unlock'), decoded: done(gs, 'unlock') ? v.art : null
    };
  },
  ops: {
    place(gs, d, ctx) {
      const i = Number(d.slot); if (!(i >= 0 && i < 4)) throw new ActError('沒有這一格');
      const tiles = gTiles(ctx.v);
      if (d.tile && !tiles.some((t) => t.id === d.tile)) throw new ActError('沒有這張字母片');
      gs.slots = gs.slots.map((t) => (t === d.tile ? null : t));
      gs.slots[i] = d.tile || null;
      return { ok: true };
    },
    checkPairs(gs, d, ctx) {
      const v = ctx.v, tiles = gTiles(v);
      const filled = gs.slots.filter(Boolean).length;
      if (filled < 4) { misc(gs, 'caesar_one_letter'); step(gs, 'pairs', false); return { ok: false, msg: `目前只排了 ${filled} 組。只對上一組字母還不夠，四組都要核對，才能確定位移。` }; }
      const conf = gs.slots.map((t, i) => (tiles.find((x) => x.id === t).ch !== v.old[i] ? i : -1)).filter((i) => i >= 0);
      gs.conflicts = conf; const ok = !conf.length; step(gs, 'pairs', ok);
      if (ok) return { ok: true, msg: `四組都一致：每個字母都往後 ${v.shift} 格。現在可以設定字母輪了。` };
      return { ok: false, msg: `有 ${conf.length} 組的格數和其他組衝突（已閃爍標出）。字母片要放在「維修單原名同一個位置」的拓印字母下面。` };
    },
    wheel(gs, d, ctx) {
      if (!done(gs, 'pairs')) { misc(gs, 'caesar_one_letter'); return { ok: false, msg: '對照板四組都核對一致之前，字母輪是鎖住的。' }; }
      const n = Number(d.shift), dir = d.dir;
      const ok = n === ctx.v.shift && dir === 'forward'; step(gs, 'wheel', ok);
      if (ok) return { ok: true, msg: `字母輪設定：加密時往後 ${n} 格。要解檔案櫃，記得反方向轉。` };
      if (n === ctx.v.shift) return { ok: false, msg: '格數對了，但方向反了：原名 → 拓印是往後走。' };
      return { ok: false, msg: '再看一次對照板上每組的格數。' };
    },
    decode(gs, d, ctx) {
      if (!done(gs, 'wheel')) return { ok: false, msg: '先設定好字母輪。' };
      const w = String(d.word || '').normalize('NFKC').toUpperCase().replace(/[^A-Z]/g, '');
      const v = ctx.v, ok = w === v.art; step(gs, 'unlock', ok);
      if (ok) { grant(ctx.group, 'art'); return { ok: true, msg: `解開了：${v.art}！你們拿到作品名，可以去藝廊找封存圖了。` }; }
      if (w === K.caesar(v.cabinet, v.shift)) { misc(gs, 'caesar_direction'); return { ok: false, msg: '方向轉錯了：加密是往後，解密要往回。' }; }
      return { ok: false, msg: '用字母輪逐字對照：在「密文」那一圈找字母，讀它對應的「原文」。' };
    }
  },
  isDone: (gs) => ['pairs', 'wheel', 'unlock'].every((k) => done(gs, k)),
  stepKeys: ['pairs', 'wheel', 'unlock'],
  explainKey: 'pairs'
};

// ───────── 活動 H：圖像取證（隱寫術）─────────
const DECOY_ARCHIVES = ['STAR', 'MOON'];
const H = {
  init: () => ({ channels: [], maxContrast: 1 }),
  archives: (v) => [v.art, ...DECOY_ARCHIVES].sort(),
  view(gs, ctx) {
    const v = ctx.v;
    return {
      art: v.art, archives: H.archives(v), picked: gs.picked || null, pickOk: done(gs, 'pick'),
      cropLog: `剪裁記錄：封存圖「${v.art}」畫框右下角保留裁切記號 ⌟；V1、V2 發布預覽都把這一角裁掉了。`,
      scopes: K.SCOPES, publishPlan: 'V1 → 展場大螢幕、城市展覽主頁面、創作節官方帳號（排程中）',
      submitted: gs.submitted || null, submitOk: done(gs, 'submit'), channels: gs.channels, sentence: gs.sentence || null
    };
  },
  ops: {
    pick(gs, d, ctx) {
      const n = String(d.name || '');
      if (!H.archives(ctx.v).includes(n)) throw new ActError('背包裡沒有這張圖');
      gs.picked = n; const ok = n === ctx.v.art; step(gs, 'pick', ok);
      return ok ? { ok: true, msg: `取出封存圖「${n}」。剪裁記錄說畫框右下角有裁切記號。` } : { ok: false, msg: `這是「${n}」的封存圖。回看背包裡的「作品名」證據：你們在舊招牌店解出的是哪個名字？` };
    },
    tool(gs, d) {
      if (['R', 'G', 'B', 'RGB'].includes(d.channel) && !gs.channels.includes(d.channel)) gs.channels.push(d.channel);
      if (Number(d.contrast) > gs.maxContrast) gs.maxContrast = Math.min(40, Number(d.contrast));
      return { ok: true };
    },
    explore(gs, d, ctx) {
      // 讀屏等效路線：選區域、通道、對比，伺服器描述「同一份證據」
      if (!done(gs, 'pick')) return { ok: false, msg: '先從背包選出正確的封存圖。' };
      const region = d.region, ch = d.channel, k = Number(d.contrast) || 1, z = Number(d.zoom) || 1;
      if (['R', 'G', 'B', 'RGB'].includes(ch) && !gs.channels.includes(ch)) gs.channels.push(ch);
      const names = { tl: '畫框左上角', tr: '畫框右上角', bl: '畫框左下角', br: '畫框右下角（有裁切記號 ⌟）', center: '作品主體' };
      if (!names[region]) throw new ActError('請選區域');
      if (region === 'center') return { ok: true, text: `作品主體「${ctx.v.art}」，看不到文字。` };
      if (region !== 'br') return { ok: true, text: `${names[region]}：木紋，切換通道、調高對比也沒有字。` };
      if (z < 2) return { ok: true, text: '畫框右下角：裁切記號 ⌟ 旁邊的木紋看起來很普通，現在太小。' };
      if (ch === 'R' || ch === 'G') return { ok: true, text: `畫框右下角（${ch === 'R' ? '紅' : '綠'}色通道）：只有雜亂的顆粒，${k >= 8 ? '對比越高越亂' : '看不出筆畫'}。` };
      if (ch === 'RGB') return { ok: true, text: `畫框右下角（全彩）：${k >= 8 ? '彩色雜點很多，隱約有東西但被雜點蓋住。' : '普通木紋。'}試試分別看單一通道。` };
      if (k < 8) return { ok: true, text: '畫框右下角（藍色通道）：顆粒變乾淨了，好像有很淡的筆畫，對比還不夠。' };
      return { ok: true, text: `畫框右下角（藍色通道、高對比）：浮現一行字「${ctx.v.record}」。` };
    },
    submit(gs, d, ctx) {
      if (!done(gs, 'pick')) return { ok: false, msg: '先從背包選出正確的封存圖。' };
      const v = ctx.v;
      const ver = d.version, scope = d.scope, code = String(d.code || '').normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const okV = ver === 'V2', okS = scope === v.scope, okC = code === v.code;
      gs.submitted = { version: ver, scope, code, okV, okS, okC };
      const ok = okV && okS && okC; step(gs, 'submit', ok);
      if (!(gs.channels.includes('B'))) misc(gs, 'skipped_channels');
      if (ok) { grant(ctx.group, 'record'); return { ok: true, msg: '證據板完成：版本、授權範圍、簽收碼都和隱藏紀錄一致。' }; }
      const tips = [];
      if (!okV) tips.push(`版本：排程用的是 ${ver || '（未選）'}，但作者核准紀錄寫的版本和它不同。`);
      if (!okS) tips.push(`範圍：發布預覽排在三個平台，作者核准的範圍和你選的「${scope || '未選'}」不同。`);
      if (!okC) tips.push('簽收碼：回到畫框右下角，把字讀清楚（注意相似的字母和數字）。');
      return { ok: false, msg: tips.join(' ') + ' 回看證據後再調整。' };
    },
    sentence(gs, d, ctx) {
      if (!done(gs, 'submit')) return { ok: false, msg: '先把版本、範圍、簽收碼放進證據板。' };
      const t = cleanText(d.text, 200);
      const ok = /V2/i.test(t) && (t.includes(ctx.v.scope) || t.toUpperCase().includes(ctx.v.code) || /核准/.test(t)) && t.length >= 6;
      gs.sentence = { text: t, ok }; step(gs, 'explainH', ok);
      return ok ? { ok: true, msg: '說明清楚：你用畫框裡的核准紀錄支持了 V2。' } : { ok: false, msg: '句子要說出你在畫框紀錄看到什麼，例如核准的版本和範圍。' };
    }
  },
  isDone: (gs) => ['pick', 'submit', 'explainH'].every((k) => done(gs, k)),
  stepKeys: ['pick', 'submit', 'explainH'],
  explainKey: 'explainH'
};

// ───────── 活動 I：危機簡報與最終決定 ─────────
const I_CHECKS = [
  { id: 'version', q: '準備發布的版本，和作者核准記錄一致嗎？', opts: [['yes', '一致'], ['no', '不一致：排程是 V1，核准的是 V2']], ok: 'no' },
  { id: 'scope', q: '作者的授權範圍，涵蓋所有準備發布的平台嗎？', opts: [['yes', '全部涵蓋'], ['no', '沒有：只核准了其中一個平台']], ok: 'no' },
  { id: 'privacy', q: '排程中的圖片，有沒有未經授權的個人資訊？', opts: [['yes', '有：V1 背景鏡子照出預約資訊'], ['no', '沒有']], ok: 'yes' }
];
const I_FACTS = [
  { id: 'f1', text: '排程中的版本和作者核准紀錄不同', ok: 'fact' },
  { id: 'f2', text: '有人蓄意更換了作品', ok: 'guess' },
  { id: 'f3', text: '作者核准的範圍只有一個平台', ok: 'fact' },
  { id: 'f4', text: '假郵件和換照片是同一個人做的', ok: 'guess' },
  { id: 'f5', text: 'V1 背景的化妝鏡照出預約資訊', ok: 'fact' }
];
const I_BLANKS = ['我們的證據是＿＿', '我們的決定是＿＿', '仍然未知的是＿＿', '下一步要向＿＿確認'];
const I = {
  init: () => ({ checks: {}, queue: ['V1'], scopes: [...K.SCOPES], note: '', facts: {} }),
  view(gs, ctx) {
    return {
      checks: I_CHECKS.map((c) => ({ id: c.id, q: c.q, opts: c.opts, ans: gs.checks[c.id] || null })), wrongChecks: gs.wrongChecks || [],
      queue: gs.queue, pool: ['V1', 'V2'].filter((x) => !gs.queue.includes(x)), scopes: K.SCOPES, chosenScopes: gs.scopes, note: gs.note,
      publish: gs.publish || null, consequences: gs.consequences || [],
      facts: I_FACTS.map((f) => ({ id: f.id, text: f.text, at: gs.facts[f.id] || null })), wrongFacts: gs.wrongFacts || [],
      blanks: I_BLANKS, brief: gs.brief || null, finale: I.isDone(gs) ? { art: ctx.v.art, scope: ctx.v.scope } : null
    };
  },
  ops: {
    check(gs, d) {
      const c = I_CHECKS.find((x) => x.id === d.item); if (!c || !c.opts.some(([o]) => o === d.ans)) throw new ActError('請選一項');
      gs.checks[c.id] = d.ans; return { ok: true };
    },
    checkList(gs) {
      if (I_CHECKS.some((c) => !gs.checks[c.id])) return { ok: false, msg: '三項都要回答。' };
      const wrong = I_CHECKS.filter((c) => gs.checks[c.id] !== c.ok).map((c) => c.id);
      gs.wrongChecks = wrong; step(gs, 'checklist', !wrong.length);
      return wrong.length ? { ok: false, msg: '有項目和證據板不一致：回看背包裡的「核准紀錄」，以及 V1 預覽的背景。' } : { ok: true, msg: '三項檢查完成。現在到發布工作台動手處理。' };
    },
    queue(gs, d) {
      if (!['V1', 'V2'].includes(d.item)) throw new ActError('沒有這個版本');
      if (d.action === 'remove') gs.queue = gs.queue.filter((x) => x !== d.item);
      else if (d.action === 'add' && !gs.queue.includes(d.item)) gs.queue.push(d.item);
      return { ok: true };
    },
    scopes(gs, d) { gs.scopes = (Array.isArray(d.scopes) ? d.scopes : []).filter((s) => K.SCOPES.includes(s)); return { ok: true }; },
    note(gs, d) { gs.note = cleanText(d.text, 200); return { ok: true }; },
    publish(gs, d, ctx) {
      if (!done(gs, 'checklist')) return { ok: false, msg: '先完成三項檢查。' };
      const v = ctx.v, cons = [];
      if (gs.queue.includes('V1')) cons.push('預覽：V1 背景鏡子裡的預約資訊會被投上大螢幕。');
      if (!gs.queue.includes('V2')) cons.push('預覽：佇列裡沒有作者核准的 V2。');
      const extra = gs.scopes.filter((s) => s !== v.scope);
      if (extra.length) cons.push(`預覽：作品會出現在「${extra.join('、')}」，但作者沒有授權這些地方。`);
      if (!gs.scopes.includes(v.scope)) cons.push('預覽：沒有選到作者核准的範圍。');
      if ((gs.note || '').length < 4) cons.push('事件備註還沒寫：交班的人會不知道為什麼換版本。');
      gs.consequences = cons;
      const ok = !cons.length; step(gs, 'publish', ok);
      if (gs.scopes.length > 1) misc(gs, 'scope_ignored');
      gs.publish = { ok };
      return ok ? { ok: true, msg: '發布設定完成：V2、只在核准範圍、附上事件備註。' } : { ok: false, msg: '發布前預覽發現問題，請調整後再送出。' };
    },
    fact(gs, d) {
      if (!I_FACTS.some((f) => f.id === d.stmt) || !['fact', 'guess', null, undefined].includes(d.col)) throw new ActError('不正確');
      if (d.col) gs.facts[d.stmt] = d.col; else delete gs.facts[d.stmt]; return { ok: true };
    },
    checkFacts(gs) {
      if (I_FACTS.some((f) => !gs.facts[f.id])) return { ok: false, msg: '每一句都要放進「事實」或「推測」。' };
      const wrong = I_FACTS.filter((f) => gs.facts[f.id] !== f.ok).map((f) => f.id);
      gs.wrongFacts = wrong; if (wrong.includes('f2') || wrong.includes('f4')) misc(gs, 'fact_vs_inference');
      step(gs, 'facts', !wrong.length);
      return wrong.length ? { ok: false, msg: '有句子可以再想想：找到版本差異，不等於知道「誰」「為什麼」。' } : { ok: true, msg: '事實和推測分清楚了。' };
    },
    brief(gs, d) {
      if (!done(gs, 'publish') || !done(gs, 'facts')) return { ok: false, msg: '先完成發布工作台和事實板。' };
      const b = (Array.isArray(d.blanks) ? d.blanks : []).slice(0, 4).map((x) => cleanText(x, 160));
      const empty = I_BLANKS.filter((_, i) => (b[i] || '').length < 2);
      const accuse = b.some((x) => ACCUSE.test(x));
      const ok = !empty.length && !accuse; gs.brief = { blanks: b, ok }; step(gs, 'brief', ok);
      if (accuse) { misc(gs, 'accusation'); return { ok: false, msg: '簡報裡指認了「誰做的」，目前沒有證據，請寫成「仍未知」。' }; }
      return ok ? { ok: true, msg: '危機簡報完成！' } : { ok: false, msg: `還有空格沒寫：${empty.map((x) => `「${x}」`).join('、')}。` };
    }
  },
  isDone: (gs) => ['checklist', 'publish', 'facts', 'brief'].every((k) => done(gs, k)),
  stepKeys: ['checklist', 'publish', 'facts', 'brief'],
  explainKey: 'brief'
};

const ACTS = { A, B, C, D, E, F, G, H, I };
const DEPS = { B: ['A'], D: ['A', 'B', 'C'], F: ['E'], G: ['F'], H: ['G'], I: ['H'] };
// 教師「補線索」時，直接給該活動的產出
const OUTPUTS = { A: ['evA_sender', 'evA_link', 'evA_image', 'bookmark'], B: ['evB_flow'], C: ['evC_verify', 'notice', 'contacts'], D: ['timeline'], E: ['zone'], F: ['repair'], G: ['art'], H: ['record'], I: [] };

const MISCONCEPTIONS = {
  identity_display: { name: '把顯示名稱當成已驗證的身分', ask: '「如果我把我的暱稱改成校長，你會相信我是校長嗎？要怎麼確認？」' },
  same_channel: { name: '用可疑訊息本身提供的管道查證', ask: '「你打給的電話是誰給你的？如果是對方給的，會打給誰？」' },
  pasted_code: { name: '願意轉交驗證碼', ask: '「驗證碼通知上寫了什麼？它是用來做什麼的？」' },
  b64_is_encryption: { name: '把 Base64 當成加密', ask: '「拆開信封時，你們有用到金鑰或密碼嗎？」' },
  caesar_one_letter: { name: '只用一組字母就推位移，沒有檢查全字', ask: '「如果第二組字母的格數不一樣，代表什麼？」' },
  caesar_direction: { name: '解密時轉錯方向', ask: '「加密往後走，解密應該往哪走？」' },
  fact_vs_inference: { name: '把推測當成事實', ask: '「這一點是你親眼看到的，還是推出來的？還要問誰才能確定？」' },
  single_clue: { name: '只靠單一表面線索判斷真偽', ask: '「如果這封信沒有錯字，你還會怎麼判斷？」' },
  trust_look: { name: '因為外觀或內容熟悉就相信', ask: '「你的作品圖在哪些地方公開過？誰都拿得到嗎？」' },
  accusation: { name: '沒有證據就指認是誰做的', ask: '「哪一項證據能證明是這個人？還是只是推測？」' },
  scope_ignored: { name: '忽略作者同意的範圍', ask: '「作者同意放在哪裡？其他平台呢？」' },
  skipped_channels: { name: '沒有實際操作像素通道', ask: '「分別看紅、綠、藍三個通道，哪一個的字最清楚？為什麼？」' }
};
const STEP_NAMES = {
  sort: '郵件欄位分類', tags: '時間線標記', board: '已知／推測／待查', decision: '決定句',
  runs: '兩條路徑模擬送出', edges: '資料流向箭頭', sentence: '說出資料去向',
  pause: '先暫停', verify: '跨管道查證', analysis: '要求／施壓／阻止查證分析', reply: '回覆兩重點',
  map: '關係圖與標記', unknown: '還不能證明的事', summary: '交接摘要',
  bits0: '第 1 排燈板重建', sum0: '第 1 排位值加總', letter0: '第 1 排查 ASCII', bits1: '第 2 排燈板重建', sum1: '第 2 排位值加總', letter1: '第 2 排查 ASCII', explain: '解釋為何合併有用',
  box: '開對信箱', decode: 'Base64 拆信封', b64q: '分辨 Base64 與加密',
  pairs: '四組字母對照', wheel: '設定字母輪', unlock: '反向解出作品名', pick: '選對封存圖', submit: '版本／範圍／簽收碼', explainH: '用核准紀錄說明版本',
  checklist: '三項發布檢查', publish: '發布工作台', facts: '事實與推測', brief: '危機簡報'
};

module.exports = { ACTS, DEPS, OUTPUTS, EVIDENCE, evidenceView, grant, MISCONCEPTIONS, STEP_NAMES, ActError, cleanText, sub };
