// 房間、段落、分組與角色輪替、權限視圖、學習紀錄
'use strict';
const crypto = require('crypto');
const K = require('./content');
const { ACTS, DEPS, OUTPUTS, evidenceView, grant, MISCONCEPTIONS, STEP_NAMES, ActError, cleanText } = require('./acts');

const SEG_KEYS = K.SEGMENTS.map((s) => s.key);
const ACT_KEYS = Object.keys(ACTS);
const rand = (n) => crypto.randomBytes(n).toString('base64url');
const now = () => Date.now();
class GameError extends Error { constructor(m, s = 400) { super(m); this.status = s; } }

// ───────── 建立 ─────────
function newRoom(code, mode) {
  return {
    code, mode, hostToken: rand(18), createdAt: now(), lastActivity: now(), version: 2,
    seg: 0, segPhase: 'guide', paused: false, replayNonce: 0, muteAll: false, anonymous: false, ended: false,
    hint: {}, extra: {}, demoStep: 0, segStart: now(), classStart: null,
    seatSeq: 0, groupSeq: 0, players: {}, groups: {}, events: []
  };
}

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const AV_OPTS = {
  hair: ['none', 'short', 'pony', 'spiky', 'cap', 'bun'],
  face: ['smile', 'wink', 'wow', 'cool', 'calm'],
  acc: ['none', 'glasses', 'headset', 'bow', 'scarf'],
  pattern: ['none', 'stripes', 'dots', 'check', 'star']
};
function sanitizeAvatar(a) {
  const d = { head: '#ffd166', body: '#4cc9f0', feet: '#3a3a5c', hair: 'short', face: 'smile', acc: 'none', pattern: 'none', drawing: null };
  if (!a || typeof a !== 'object') return d;
  for (const k of ['head', 'body', 'feet']) if (typeof a[k] === 'string' && COLOR_RE.test(a[k])) d[k] = a[k];
  for (const [k, opts] of Object.entries(AV_OPTS)) if (opts.includes(a[k])) d[k] = a[k];
  // 自由畫布：只接受小尺寸 PNG data URL（不接受照片上傳）
  if (typeof a.drawing === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(a.drawing) && a.drawing.length < 24000) d.drawing = a.drawing;
  return d;
}
function sanitizeNick(n) {
  return typeof n === 'string' ? n.normalize('NFKC').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12) : '';
}

function newGroup(room) {
  const n = ++room.groupSeq;
  const g = { id: 'g' + n, name: `第 ${n} 組`, members: [], variant: (n - 1) % K.VARIANTS.length, acts: {}, evidence: ['contacts'], assisted: {}, createdAt: now() };
  room.groups[g.id] = g;
  return g;
}
function autoGroup(room) {
  // 依加入順序：最新一組未滿 4 人就加入，否則開新組
  const gs = Object.values(room.groups).sort((a, b) => a.createdAt - b.createdAt);
  const last = gs[gs.length - 1];
  if (last && last.members.length < 4) return last;
  return newGroup(room);
}
function newPlayer(room, nickname, avatar) {
  const p = {
    id: 'p' + rand(5).replace(/[-_]/g, 'x'), token: rand(24), nickname, avatar: sanitizeAvatar(avatar), seat: room.seatSeq++,
    joinedAt: now(), joinedSeg: room.seg, x: 0, y: 0, gid: null,
    tutorial: {}, pre: null, post: null, learn: null, feedback: null, consent: false, reflect: {}, pressure: null, avatarDone: false
  };
  room.players[p.id] = p;
  const g = autoGroup(room); g.members.push(p.id); p.gid = g.id;
  return p;
}

// ───────── 小工具 ─────────
const groupOf = (room, p) => room.groups[p.gid];
const variantOf = (g) => K.VARIANTS[g.variant];
function gsOf(g, key) {
  if (!g.acts[key]) g.acts[key] = { steps: {}, misc: {}, hint: 0, startedAt: null, doneAt: null, ...ACTS[key].init() };
  return g.acts[key];
}
function segIndex(key) { return SEG_KEYS.indexOf(key); }
function isOpen(room, key) {
  const i = segIndex(key);
  return room.seg > i || (room.seg === i && room.segPhase === 'work');
}
function actDone(g, key) { const gs = g.acts[key]; return !!(gs && (gs.doneAt || g.assisted[key])); }
function depsOk(g, key) { return (DEPS[key] || []).every((d) => actDone(g, d)); }
function roleOf(room, g, pid) {
  const members = g.members.slice();
  const n = members.length; const i = members.indexOf(pid);
  if (i < 0 || !n) return null;
  const roles = n >= 4 ? K.GROUP_ROLES : n === 3 ? [K.GROUP_ROLES[0], K.GROUP_ROLES[1], { key: 'ver', name: '查證員＋發言員', duty: K.GROUP_ROLES[2].duty + ' ' + K.GROUP_ROLES[3].duty }] :
    n === 2 ? [{ key: 'op', name: '操作員＋發言員', duty: '動手操作，也負責說明結論。' }, { key: 'ev', name: '證據員＋查證員', duty: '記下事實，也負責找獨立來源。' }] :
      [{ key: 'all', name: '全能隊員', duty: '一個人兼任所有角色：操作、記錄事實、查證、說明結論。' }];
  return roles[(i + room.seg) % roles.length]; // 每換一段輪替
}
function log(room, ev) {
  room.events.push({ t: now(), ...ev });
  if (room.events.length > 8000) room.events.splice(0, 2000);
}

// ───────── 教師動作 ─────────
function hostAction(room, action, b) {
  const seg = K.SEGMENTS[room.seg];
  switch (action) {
    case 'start': // 導覽 → 開始活動
      if (room.segPhase !== 'guide') throw new GameError('這一段已經開始活動了。');
      room.segPhase = 'work'; room.segStart = now(); room.classStart = room.classStart || now();
      return { msg: `${seg.title}：開始活動` };
    case 'next': // 開放下一段（不必等所有組完成，避免一台裝置拖住全班）
      if (room.seg >= SEG_KEYS.length - 1) throw new GameError('已經是最後一段了。');
      room.seg++; room.segPhase = 'guide'; room.demoStep = 0; room.segStart = now(); room.classStart = room.classStart || now();
      return { msg: `前往：${K.SEGMENTS[room.seg].title}` };
    case 'goto': {
      const i = Number(b.seg); if (!(i >= 0 && i < SEG_KEYS.length)) throw new GameError('沒有這一段。');
      room.seg = i; room.segPhase = b.phase === 'work' ? 'work' : 'guide'; room.demoStep = 0; room.segStart = now();
      return { msg: `跳到：${K.SEGMENTS[i].title}` };
    }
    case 'pause': room.paused = !!b.on; return { msg: room.paused ? '已暫停：學生畫面停止操作' : '繼續' };
    case 'extend': { const m = Math.max(1, Math.min(15, Number(b.minutes) || 1)); room.extra[seg.key] = (room.extra[seg.key] || 0) + m; return { msg: `本段延長 ${m} 分鐘` }; }
    case 'classHint': { const lv = Math.min(3, (room.hint[seg.key] || 0) + 1); room.hint[seg.key] = lv; return { msg: `已發出全班提示 ${lv}` }; }
    case 'replay': room.replayNonce++; return { msg: '已請所有學生重看本段指示' };
    case 'mute': room.muteAll = !!b.on; return { msg: room.muteAll ? '全班靜音' : '取消靜音' };
    case 'demo': { const n = Number(b.step); if (!(n >= 0 && n < 10)) throw new GameError('步驟不正確'); room.demoStep = n; return { msg: '示範步驟 ' + (n + 1) }; }
    case 'anonymous': room.anonymous = !!b.on; return { msg: room.anonymous ? '報告改用匿名代號' : '報告顯示暱稱' };
    case 'moveMember': {
      const p = room.players[b.pid]; if (!p) throw new GameError('找不到這位玩家', 404);
      const from = room.groups[p.gid];
      const to = b.gid === 'new' ? newGroup(room) : room.groups[b.gid];
      if (!to) throw new GameError('找不到這一組', 404);
      if (from) from.members = from.members.filter((x) => x !== p.id);
      if (!to.members.includes(p.id)) to.members.push(p.id);
      p.gid = to.id;
      for (const g of Object.values(room.groups)) if (!g.members.length && !Object.keys(g.acts).length) delete room.groups[g.id];
      return { msg: `${p.nickname} → ${to.name}` };
    }
    case 'rename': { const g = room.groups[b.gid]; if (!g) throw new GameError('找不到這一組', 404); g.name = sanitizeNick(b.name) || g.name; return { msg: '已改名' }; }
    case 'regroup': {
      // 重新依加入順序平均分組（每組 3–4 人），只建議在活動開始前使用
      const size = Math.max(2, Math.min(4, Number(b.size) || 4));
      const ps = Object.values(room.players).sort((a, b2) => a.seat - b2.seat);
      const started = Object.values(room.groups).some((g) => Object.keys(g.acts).length);
      if (started && !b.force) throw new GameError('已有小組開始作答，重新分組會讓他們換題。確定要做請再按一次「強制重新分組」。');
      room.groups = {}; room.groupSeq = 0;
      const nGroups = Math.max(1, Math.ceil(ps.length / size));
      const groups = Array.from({ length: nGroups }, () => newGroup(room));
      ps.forEach((p, i) => { const g = groups[i % nGroups]; g.members.push(p.id); p.gid = g.id; });
      return { msg: `已重新分成 ${nGroups} 組` };
    }
    case 'assist': {
      // 教師補線索：裝置故障或卡太久時直接給這一組該活動的產出，報告會標記為「教師協助」
      const g = room.groups[b.gid]; if (!g || !ACTS[b.key]) throw new GameError('找不到');
      g.assisted[b.key] = now(); grant(g, ...OUTPUTS[b.key]);
      log(room, { gid: g.id, key: b.key, op: 'teacherAssist', ok: null });
      return { msg: `已協助 ${g.name} 完成 ${b.key}` };
    }
    case 'oral': {
      const g = room.groups[b.gid]; if (!g) throw new GameError('找不到這一組');
      const gs = gsOf(g, b.key || 'C'); gs.oral = true;
      if (ACTS[b.key || 'C'].isDone(gs) && !gs.doneAt) gs.doneAt = now();
      return { msg: `${g.name}：已記錄口頭完成` };
    }
    case 'end': room.ended = true; return { msg: '課程結束' };
    default: throw new GameError('未知的主持動作', 404);
  }
}

// ───────── 學生動作 ─────────
function playerAction(room, p, action, b) {
  if (room.paused && !['tutorial', 'survey', 'reflect'].includes(action)) throw new GameError('導覽員暫停中，請看前面。', 423);
  const g = groupOf(room, p);
  switch (action) {
    case 'act': {
      const key = b.key, A = ACTS[key];
      if (!A) throw new GameError('沒有這個活動');
      if (!isOpen(room, key)) throw new GameError('這個活動還沒開放，請先聽導覽員說明。');
      if (!g) throw new GameError('你還沒有小組，請等導覽員分組。');
      if (!depsOk(g, key)) throw new GameError('要先完成前一個活動，拿到它的線索。');
      const op = A.ops[b.op]; if (!op) throw new GameError('沒有這個操作');
      const gs = gsOf(g, key);
      if (!gs.startedAt) gs.startedAt = now();
      const ctx = { v: variantOf(g), group: g, player: p, memberIndex: g.members.indexOf(p.id), groupSize: g.members.length, room };
      let r;
      try { r = op(gs, b.data || {}, ctx); } catch (e) { if (e instanceof ActError) throw new GameError(e.message, e.status); throw e; }
      log(room, { pid: p.id, gid: g.id, key, op: b.op, ok: r && typeof r.ok === 'boolean' ? r.ok : null });
      if (!gs.doneAt && A.isDone(gs)) { gs.doneAt = now(); r.actDone = true; }
      return r;
    }
    case 'hint': {
      const key = b.key; if (!ACTS[key] || !g) throw new GameError('沒有這個活動');
      const gs = gsOf(g, key); gs.hint = Math.min(3, gs.hint + 1);
      log(room, { pid: p.id, gid: g.id, key, op: 'hint', ok: null, level: gs.hint });
      return { ok: true, level: gs.hint };
    }
    case 'tutorial': {
      if (['moved', 'bag', 'task', 'center'].includes(b.step)) p.tutorial[b.step] = true;
      return { ok: true };
    }
    case 'survey': {
      const kind = b.kind;
      const set = kind === 'pre' ? K.PRETEST : kind === 'post' ? K.POSTTEST : null;
      if (set) {
        const ans = {};
        for (const q of set) { const a = b.answers?.[q.id]; if (!q.options.some(([o]) => o === a)) throw new GameError('每一題都要選（可以選「不確定」）。'); ans[q.id] = a; }
        const rec = { answers: ans, at: now() };
        if (kind === 'post') {
          p.consent = !!b.consent;
          rec.transferDone = cleanText(b.transfer, 400).length >= 4;
          if (p.consent) rec.transfer = cleanText(b.transfer, 400);
          p.post = rec;
        } else p.pre = rec;
        return { ok: true };
      }
      if (kind === 'learn' || kind === 'feedback') {
        const qs = kind === 'learn' ? K.LEARN_QS : K.FEEDBACK_QS;
        const ans = {}; for (const q of qs) ans[q.id] = cleanText(b.answers?.[q.id], 300);
        // 自由文字：只有在學生勾選同意後才保存內容；否則只記錄「已填寫」
        const consent = !!b.consent;
        p[kind] = consent ? { answers: ans, at: now(), consent } : { answered: Object.values(ans).filter(Boolean).length, at: now(), consent };
        return { ok: true };
      }
      throw new GameError('問卷種類不正確');
    }
    case 'reflect': {
      const act = b.act === 2 ? 2 : 1;
      const r = { at: now(), basis: cleanText(b.basis, 40), filled: ['observed', 'inferred', 'todo'].filter((k) => cleanText(b[k]).length >= 2).length };
      if (b.consent) Object.assign(r, { observed: cleanText(b.observed), inferred: cleanText(b.inferred), todo: cleanText(b.todo), consent: true });
      p.reflect[act] = r;
      return { ok: true };
    }
    case 'pressure': { p.pressure = { msg: cleanText(b.msg, 40), pause: cleanText(b.pause, 80), at: now() }; return { ok: true }; }
    default: throw new GameError('未知的動作', 404);
  }
}

// ───────── 視圖 ─────────
function segMeta(i, room) {
  const s = K.SEGMENTS[i];
  // 學生與投影看得到的段落資訊：不含教師台詞、錯誤原因與正式素材說明（那些只在 hostView.script）
  return { index: i, key: s.key, act: s.act, lesson: s.lesson, title: s.title, actTitle: s.actTitle || null, place: s.place, tag: s.tag, card: s.card, objective: s.objective, scene: s.scene, demo: s.demo, minutes: s.minutes + (room.extra[s.key] || 0) };
}
const segTitle = (room) => K.SEGMENTS[room.seg]?.title || '';
function groupProgress(room, key) {
  const gs = Object.values(room.groups).filter((g) => g.members.length);
  if (key === 'create') {
    const ps = Object.values(room.players);
    return { done: ps.filter((p) => p.avatarDone && p.pre).length, total: ps.length, unit: '人' };
  }
  if (key === 'post') {
    const ps = Object.values(room.players);
    return { done: ps.filter((p) => p.post).length, total: ps.length, unit: '人' };
  }
  return { done: gs.filter((g) => actDone(g, key)).length, total: gs.length, unit: '組' };
}
function crowd(room, online) {
  return Object.values(room.players).filter((p) => online.get(p.id)).map((p) => ({ id: p.id, n: p.nickname, a: p.avatar, g: p.gid }));
}
function publicView(room, online) {
  const seg = segMeta(room.seg, room);
  return {
    code: room.code, mode: room.mode, seg, segPhase: room.segPhase, paused: room.paused, replayNonce: room.replayNonce, muteAll: room.muteAll, ended: room.ended,
    demoStep: room.demoStep, segments: K.SEGMENTS.map((s, i) => ({ key: s.key, title: s.title, act: s.act, lesson: s.lesson, place: s.place })),
    progress: groupProgress(room, seg.key), crowd: crowd(room, online), onlineCount: online.size, playerCount: Object.keys(room.players).length,
    classHint: room.hint[seg.key] || 0, quote: K.QUOTE, t: now()
  };
}

function actView(room, g, p, key) {
  const A = ACTS[key], i = segIndex(key), segDef = K.SEGMENTS[i];
  const open = isOpen(room, key);
  if (!open) return { key, open: false };
  const ok = depsOk(g, key);
  const gs = gsOf(g, key);
  const level = Math.max(gs.hint, room.hint[key] || 0);
  const out = {
    key, open: true, locked: !ok, lockedBy: ok ? null : (DEPS[key] || []).filter((d) => !actDone(g, d)),
    done: actDone(g, key), assisted: !!g.assisted[key], hints: segDef.hints.slice(0, level), hintLevel: level,
    summary: actDone(g, key) ? segDef.summary : null
  };
  out.steps = Object.fromEntries(Object.entries(gs.steps).map(([k, st]) => [k, st.ok]));
  if (ok) out.view = A.view(gs, { v: variantOf(g), group: g, player: p, memberIndex: g.members.indexOf(p.id), groupSize: g.members.length, room });
  return out;
}

function playerView(room, p, online) {
  const v = publicView(room, online);
  const g = groupOf(room, p);
  v.me = { id: p.id, nickname: p.nickname, avatar: p.avatar, seat: p.seat, tutorial: p.tutorial, preDone: !!p.pre, postDone: !!p.post, avatarDone: p.avatarDone,
    learnDone: !!p.learn, feedbackDone: !!p.feedback, reflect: { 1: !!p.reflect[1], 2: !!p.reflect[2] }, pressureDone: !!p.pressure };
  if (g) {
    const role = roleOf(room, g, p.id);
    v.group = {
      id: g.id, name: g.name, myRole: role,
      members: g.members.map((id) => { const m = room.players[id]; return m && { id, n: m.nickname, a: m.avatar, online: !!online.get(id), role: roleOf(room, g, id) }; }).filter(Boolean),
      evidence: evidenceView(g.evidence, variantOf(g))
    };
    v.acts = {};
    for (const key of ACT_KEYS) v.acts[key] = actView(room, g, p, key);
  }
  if (room.seg === 0) v.pretest = K.PRETEST.map((q) => ({ id: q.id, text: q.text, options: q.options }));
  if (K.SEGMENTS[room.seg].key === 'post' || room.ended) {
    v.posttest = K.POSTTEST.map((q) => ({ id: q.id, text: q.text, options: q.options }));
    v.transferPrompt = K.TRANSFER_PROMPT; v.learnQs = K.LEARN_QS; v.feedbackQs = K.FEEDBACK_QS;
  }
  if (room.mode === 'practice') v.practice = true;
  return v;
}

function projectorView(room, online) {
  const v = publicView(room, online);
  const segKey = K.SEGMENTS[room.seg].key;
  v.groupsBoard = Object.values(room.groups).filter((g) => g.members.length).map((g) => ({ name: g.name, done: actDone(g, segKey), n: g.members.length }));
  if (segKey === 'post' || room.ended) {
    v.finale = Object.values(room.groups).filter((g) => actDone(g, 'I')).map((g) => ({ name: g.name, art: variantOf(g).art, scope: variantOf(g).scope, members: g.members.map((id) => room.players[id] && { n: room.players[id].nickname, a: room.players[id].avatar }).filter(Boolean) }));
    v.prePost = prePostSummary(room);
  }
  return v;
}

function hostView(room, online) {
  const v = publicView(room, online);
  const s = K.SEGMENTS[room.seg];
  v.script = { guide: s.guide, demo: s.demo, material: s.material, errors: s.errors, hints: s.hints, summary: s.summary, objective: s.objective, minutes: s.minutes, extra: room.extra[s.key] || 0 };
  v.timer = { segStart: room.segStart, classStart: room.classStart };
  v.miscInfo = MISCONCEPTIONS;
  v.prePost = prePostSummary(room);
  v.anonymous = room.anonymous;
  v.groups = Object.values(room.groups).sort((a, b) => a.createdAt - b.createdAt).map((g) => ({
    id: g.id, name: g.name, variant: variantOf(g).id,
    members: g.members.map((id) => { const m = room.players[id]; return m && { id, n: m.nickname, online: !!online.get(id), role: roleOf(room, g, id)?.name, pre: !!m.pre, post: !!m.post, avatar: m.avatarDone }; }).filter(Boolean),
    acts: Object.fromEntries(ACT_KEYS.map((k) => {
      const gs = g.acts[k];
      return [k, gs ? { started: !!gs.startedAt, done: actDone(g, k), assisted: !!g.assisted[k], hint: gs.hint, oral: !!gs.oral,
        steps: ACTS[k].stepKeys.map((sk) => ({ key: sk, name: STEP_NAMES[sk], ok: !!gs.steps[sk]?.ok, tries: gs.steps[sk]?.tries || 0 })),
        misc: Object.keys(gs.misc) } : { started: false, done: !!g.assisted[k], assisted: !!g.assisted[k] }];
    }))
  }));
  return v;
}

// ───────── 報告 ─────────
const bucket = (ms) => (ms == null ? '—' : ms < 5 * 60e3 ? '5 分鐘內' : ms < 10 * 60e3 ? '5–10 分鐘' : ms < 15 * 60e3 ? '10–15 分鐘' : '15 分鐘以上');
function prePostSummary(room) {
  const ps = Object.values(room.players);
  return ['verify', 'code', 'consent'].map((c) => {
    const pq = K.PRETEST.find((q) => q.construct === c), qq = K.POSTTEST.find((q) => q.construct === c);
    const pre = ps.filter((p) => p.pre), post = ps.filter((p) => p.post), both = ps.filter((p) => p.pre && p.post);
    const rate = (arr, q, key) => (arr.length ? arr.filter((p) => p[key].answers[q.id] === q.good).length / arr.length : null);
    return {
      construct: c, label: { verify: '先暫停、用獨立管道查證', code: '不轉交驗證碼', consent: '分享前確認同意與個資' }[c],
      preN: pre.length, postN: post.length, pairedN: both.length,
      pre: rate(pre, pq, 'pre'), post: rate(post, qq, 'post'),
      unsurePre: pre.filter((p) => p.pre.answers[pq.id] === 'u').length, unsurePost: post.filter((p) => p.post.answers[qq.id] === 'u').length,
      improved: both.filter((p) => p.pre.answers[pq.id] !== pq.good && p.post.answers[qq.id] === qq.good).length
    };
  });
}
function report(room) {
  const groups = Object.values(room.groups).filter((g) => g.members.length || Object.keys(g.acts).length);
  const anon = room.anonymous;
  const ps = Object.values(room.players).sort((a, b) => a.seat - b.seat);
  const nameOf = (p, i) => (anon ? `學生 ${i + 1}` : p.nickname);
  const acts = ACT_KEYS.map((k) => {
    const seg = K.SEGMENTS[segIndex(k)];
    const started = groups.filter((g) => g.acts[k]?.startedAt);
    return {
      key: k, title: seg.title, groupsStarted: started.length, groupsDone: groups.filter((g) => g.acts[k]?.doneAt).length,
      assisted: groups.filter((g) => g.assisted[k]).length,
      steps: ACTS[k].stepKeys.map((sk) => {
        const ss = started.map((g) => g.acts[k].steps[sk]).filter(Boolean);
        return { key: sk, name: STEP_NAMES[sk], attempted: ss.length, passed: ss.filter((s) => s.ok).length, firstTry: ss.filter((s) => s.firstOk).length, revised: ss.filter((s) => s.ok && !s.firstOk).length };
      }),
      hintsUsed: started.reduce((a, g) => a + g.acts[k].hint, 0),
      durations: started.filter((g) => g.acts[k].doneAt).map((g) => bucket(g.acts[k].doneAt - g.acts[k].startedAt))
    };
  });
  const miscCounts = {};
  for (const g of groups) for (const [k, gs] of Object.entries(g.acts)) for (const [m, n] of Object.entries(gs.misc)) {
    miscCounts[m] = miscCounts[m] || { key: m, name: MISCONCEPTIONS[m]?.name || m, ask: MISCONCEPTIONS[m]?.ask || '', count: 0, groups: new Set(), acts: new Set() };
    miscCounts[m].count += n; miscCounts[m].groups.add(g.name); miscCounts[m].acts.add(k);
  }
  const misconceptions = Object.values(miscCounts).map((m) => ({ ...m, groups: [...m.groups], acts: [...m.acts] })).sort((a, b) => b.count - a.count);
  // 完成但說明需要追問：活動完成，但「說明／解釋」步驟第一次就錯
  const explainFollow = [];
  for (const g of groups) for (const k of ACT_KEYS) {
    const gs = g.acts[k]; if (!gs?.doneAt) continue;
    const ek = ACTS[k].explainKey, s = gs.steps[ek];
    if (s && s.firstOk === false) explainFollow.push({ group: g.name, act: k, step: STEP_NAMES[ek], tries: s.tries });
  }
  const followUps = groups.map((g) => {
    const items = [];
    for (const [k, gs] of Object.entries(g.acts)) {
      for (const m of Object.keys(gs.misc)) items.push({ act: k, issue: MISCONCEPTIONS[m]?.name || m, ask: MISCONCEPTIONS[m]?.ask || '' });
      if (gs.hint >= 3 && !gs.doneAt) items.push({ act: k, issue: '提示用到第三層仍未完成', ask: '「你們卡在哪一步？哪一項證據還沒看？」' });
    }
    return { group: g.name, members: g.members.map((id) => { const i = ps.findIndex((p) => p.id === id); return i >= 0 ? nameOf(ps[i], i) : '?'; }), items };
  }).filter((f) => f.items.length);
  const students = ps.map((p, i) => {
    const g = room.groups[p.gid];
    return {
      name: nameOf(p, i), group: g?.name || '—',
      pre: p.pre ? K.PRETEST.map((q) => (p.pre.answers[q.id] === q.good ? '✓' : p.pre.answers[q.id] === 'u' ? '?' : '✗')).join('') : '—',
      post: p.post ? K.POSTTEST.map((q) => (p.post.answers[q.id] === q.good ? '✓' : p.post.answers[q.id] === 'u' ? '?' : '✗')).join('') : '—',
      transferWritten: p.post ? (p.post.transferDone ? '是' : '否') : '—',
      reflect1: p.reflect[1] ? `${p.reflect[1].filled}/3` : '—', reflect2: p.reflect[2] ? `${p.reflect[2].filled}/3` : '—',
      actsDone: g ? ACT_KEYS.filter((k) => actDone(g, k)).length : 0
    };
  });
  const consentTexts = ps.map((p, i) => ({ name: nameOf(p, i), transfer: p.post?.transfer || null, learn: p.learn?.consent ? p.learn.answers : null })).filter((x) => x.transfer || x.learn);
  const fb = ps.map((p) => p.feedback).filter((f) => f && f.consent).map((f) => f.answers);
  const categorize = (t) => (/(好玩|投入|有趣|喜歡|緊張|刺激)/.test(t) ? '投入' : /(不懂|不知道|卡|看不懂|找不到|太難)/.test(t) ? '困惑' : /(改|希望|建議|如果|可以)/.test(t) ? '建議' : '其他');
  const feedback = { count: ps.filter((p) => p.feedback).length, consented: fb.length, categories: {}, samples: [] };
  for (const f of fb) for (const t of Object.values(f)) if (t) { const c = categorize(t); feedback.categories[c] = (feedback.categories[c] || 0) + 1; if (feedback.samples.length < 6) feedback.samples.push({ cat: c, text: t }); }
  return {
    room: room.code, mode: room.mode, generatedAt: now(), anonymous: anon, playerCount: ps.length, groupCount: groups.length,
    prePost: prePostSummary(room), acts, misconceptions, explainFollow, followUps, students, consentTexts, feedback,
    outcomes: K.OUTCOMES, note: '未完成不等於答錯；耗時以區間呈現，不做排名。'
  };
}

module.exports = {
  GameError, segTitle, newRoom, newPlayer, newGroup, hostAction, playerAction, playerView, projectorView, hostView, publicView, report,
  sanitizeNick, sanitizeAvatar, rand, SEG_KEYS, ACT_KEYS, isOpen, depsOk, gsOf, variantOf, groupOf
};
