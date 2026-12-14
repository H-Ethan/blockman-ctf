// 《色塊人城市｜密室逃脫》遊戲狀態（伺服器是唯一真相）
// 房間 → 隊伍（3–6 人，編號依加入順序）→ 每關：小遊戲 → 個人卡 → 解碼 → 共用黑板 → 依據句 → 開門
'use strict';
const crypto = require('crypto');
const LV = require('./levels');
const { LEVELS, INTRO, EXIT, pieces, norm } = LV;
const { readRegion } = require('./poster');

class GameError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const rand = (n = 16) => crypto.randomBytes(n).toString('base64url');
const now = () => Date.now();
const clip = (s, n) => String(s ?? '').normalize('NFKC').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

// ───────── 房間與玩家 ─────────
function newRoom(code, mode = 'live') {
  return {
    version: 3, code, mode, hostToken: rand(18), hostSessions: [], createdAt: now(), lastActivity: now(), ended: false,
    stage: 0, phase: 'brief', demoStep: -1, paused: false, muteAll: false, replayNonce: 0, classHint: {}, extra: {}, stageStart: now(), classStart: null,
    settings: { teamSize: 4, allowHelp: false, selfPace: false, anonymous: false },
    players: {}, teams: [], seq: 0, anonFeedback: []
  };
}
function sanitizeNick(s) { const n = clip(s, 12); return n || null; }
const COLORS = /^#[0-9a-f]{6}$/i;
function sanitizeAvatar(a) {
  a = a || {};
  const pick = (v, d) => (COLORS.test(v || '') ? v : d);
  return { head: pick(a.head, '#ffd166'), body: pick(a.body, '#4cc9f0'), feet: pick(a.feet, '#3a3a5c'),
    hair: ['short', 'pony', 'cap', 'bun', 'none'].includes(a.hair) ? a.hair : 'short', face: ['smile', 'wow', 'cool', 'calm'].includes(a.face) ? a.face : 'smile', acc: 'none', pattern: 'none' };
}
function newTeam(room) {
  const id = 'g' + (room.teams.length + 1);
  const t = { id, name: `第 ${room.teams.length + 1} 隊`, members: [], order: [], level: 1, levels: {}, escaped: false, doorNonce: 0, log: [] };
  room.teams.push(t); return t;
}
function newPlayer(room, nickname, avatar) {
  const id = 'p' + (++room.seq) + rand(3);
  const p = { id, token: rand(18), nickname, avatar: sanitizeAvatar(avatar), avatarDone: false, teamId: null, joinedAt: now(), active: true, exit: null };
  room.players[id] = p;
  autoTeam(room, p);
  return p;
}
function autoTeam(room, p) {
  const size = room.settings.teamSize;
  let t = room.teams.find((x) => x.members.length < size);
  if (!t) t = newTeam(room);
  addToTeam(room, t, p);
}
function addToTeam(room, t, p) {
  const old = teamOf(room, p);
  if (old) { old.members = old.members.filter((x) => x !== p.id); old.order = old.order.filter((x) => x !== p.id); }
  p.teamId = t.id;
  t.members.push(p.id);
  // 本關還沒開始：直接排入編號；已開始：下一關才加入（避免中途重排）
  if (!levelStarted(t, t.level)) t.order.push(p.id);
}
const teamOf = (room, p) => room.teams.find((t) => t.id === p.teamId) || null;
const levelStarted = (t, L) => !!t.levels[L]?.alloc;
const numberOf = (t, pid) => { const i = t.order.indexOf(pid); return i < 0 ? null : i + 1; };

// ───────── 關卡狀態 ─────────
// 這一關對這隊是否在「實作」中
function inPlay(room, t) {
  const L = t.level;
  if (L > 4 || t.escaped) return false;
  if (room.settings.selfPace && L <= 4 && room.stage >= 1) return true;
  return L < room.stage || (L === room.stage && room.phase === 'play');
}
// 進入實作時鎖定編號與題目分配
function ensureLevel(room, t) {
  const L = t.level;
  if (!inPlay(room, t)) return null;
  let lv = t.levels[L];
  if (lv?.alloc) return lv;
  // 把等待中的隊員（上一關中途加入）排進來；排除停用的人
  for (const pid of t.members) if (!t.order.includes(pid)) t.order.push(pid);
  t.order = t.order.filter((pid) => room.players[pid]?.active !== false && t.members.includes(pid));
  const n = Math.max(LV.MIN_N, Math.min(LV.MAX_N, t.order.length));
  if (t.order.length < 1) return null;
  lv = t.levels[L] = {
    alloc: { pids: t.order.slice(0, LV.MAX_N), n, ds: room.mode === 'practice' ? 'practice' : 'live', at: now() },
    mini: {}, board: {}, basis: {}, steps: {}, hints: {}, submits: {}, holders: {}, open: false, openedAt: null, assisted: false, publish: null
  };
  // 少於 2 人時，多出的片段由教師代領或轉交（避免卡關）；1 人就由他一人持有全部
  if (t.order.length < n) for (let no = t.order.length + 1; no <= n; no++) lv.holders[no] = [t.order[0]];
  for (const z of pieces(lv.alloc.ds, L, n).zones) lv.board[z.key] = { slots: Array(n).fill(null), solved: false, solvedAt: null };
  return lv;
}
const P = (lv, L) => pieces(lv.alloc.ds, L, lv.alloc.n);
// 這位玩家在本關負責哪些卡片編號（自己的＋代管的）
function cardNos(lv, pid) {
  const out = []; const i = lv.alloc.pids.indexOf(pid);
  if (i >= 0) out.push(i + 1);
  for (const [no, hs] of Object.entries(lv.holders)) if (hs.includes(pid) && !out.includes(Number(no))) out.push(Number(no));
  return out;
}
const miniDone = (lv, no) => !!lv.mini[no]?.done;
function zoneActive(lv, L, zkey) { return !(L === 3 && zkey === 'caesar' && !lv.board.morse.solved); }

// 黑板狀態：每格 ok / order（答案屬於別格）/ wrong / empty
function slotStatus(lv, L, zkey, i) {
  const z = P(lv, L).zones.find((x) => x.key === zkey), s = lv.board[zkey].slots[i];
  if (!s) return 'empty';
  const ok = (sl, v) => norm(v) === norm(sl.answer) || (sl.alt && norm(v) === sl.alt);
  if (ok(z.slots[i], s.v)) return 'ok';
  if (z.slots.some((sl, j) => j !== i && ok(sl, s.v))) return 'order';
  return 'wrong';
}
function band(lv, L, zkey) {
  const st = lv.board[zkey].slots.map((_, i) => slotStatus(lv, L, zkey, i));
  if (st.every((x) => x === 'ok')) return 'ok';
  if (st.includes('empty')) return 'wait';
  if (st.every((x) => x === 'ok' || x === 'order')) return 'order';
  return 'check';
}

// 開門條件：有效玩家都領到卡（小遊戲）、每格正確、每人說出依據（或教師口頭確認）、第四關完成發布檢查
function conditions(lv, L) {
  const n = lv.alloc.n, nos = [...Array(n)].map((_, i) => i + 1);
  const zones = Object.keys(lv.board);
  const ownerPids = lv.alloc.pids;
  return {
    mini: { done: nos.filter((no) => miniDone(lv, no)).length, total: n },
    slots: { done: zones.reduce((a, z) => a + lv.board[z].slots.filter((_, i) => slotStatus(lv, L, z, i) === 'ok').length, 0), total: n * zones.length },
    basis: { done: ownerPids.filter((pid) => lv.basis[pid]?.ok).length, total: ownerPids.length },
    publish: L === 4 ? !!lv.publish?.done : true
  };
}
function tryOpen(room, t, lv, L) {
  if (lv.open) return false;
  const c = conditions(lv, L);
  if (c.mini.done === c.mini.total && c.slots.done === c.slots.total && c.basis.done === c.basis.total && c.publish) {
    lv.open = true; lv.openedAt = now(); t.doorNonce++;
    t.log.push({ at: now(), L, what: '開門' });
    if (L === 4) { t.escaped = true; t.level = 5; }
    return true;
  }
  return false;
}

// ───────── 教師動作 ─────────
function hostAction(room, action, b) {
  const stageMax = 5;
  switch (action) {
    case 'next': {
      if (room.stage >= stageMax) throw new GameError('已經到出口了');
      room.stage++; room.phase = room.stage === 5 ? 'play' : 'brief'; room.demoStep = -1; room.stageStart = now();
      if (!room.classStart) room.classStart = now();
      // 已經開門的隊伍跟著前進
      for (const t of room.teams) if (t.level < room.stage && t.levels[t.level]?.open) t.level = Math.min(room.stage, 5);
      return { msg: room.stage === 5 ? '已帶隊到出口。' : `已帶隊前往第 ${room.stage} 關（導覽中）。` };
    }
    case 'goto': {
      const s = Math.max(0, Math.min(5, Number(b.stage)));
      room.stage = s; room.phase = b.phase === 'play' ? 'play' : 'brief'; room.demoStep = -1; room.stageStart = now();
      return { msg: '已切換關卡。' };
    }
    case 'start': if (room.stage < 1 || room.stage > 4) throw new GameError('目前沒有可開始的關卡'); room.phase = 'play'; room.stageStart = now(); for (const t of room.teams) ensureLevel(room, t); return { msg: '已開始實作：小遊戲開放了。' };
    case 'demo': room.demoStep = Math.max(-1, Math.min(5, Number(b.step))); return { msg: '已同步示範步驟。' };
    case 'pause': room.paused = !!b.on; return { msg: room.paused ? '全班暫停中。' : '已繼續。' };
    case 'extend': room.extra[room.stage] = (room.extra[room.stage] || 0) + Math.max(1, Math.min(10, Number(b.minutes) || 1)); return { msg: '已延長建議時間。' };
    case 'replay': room.replayNonce++; return { msg: '已請學生重看情境。' };
    case 'mute': room.muteAll = !!b.on; return { msg: room.muteAll ? '全班靜音。' : '已取消靜音。' };
    case 'classHint': { const L = room.stage; if (L < 1 || L > 4) throw new GameError('目前沒有關卡'); room.classHint[L] = Math.min(2, (room.classHint[L] || 0) + 1); return { msg: `已顯示全班提示第 ${room.classHint[L]} 級。` }; }
    case 'settings': {
      const s = room.settings;
      if (b.teamSize != null) s.teamSize = Math.max(2, Math.min(8, Number(b.teamSize) || 4));
      if (b.allowHelp != null) s.allowHelp = !!b.allowHelp;
      if (b.selfPace != null) s.selfPace = !!b.selfPace;
      if (b.anonymous != null) s.anonymous = !!b.anonymous;
      return { msg: '設定已更新。' };
    }
    case 'regroup': {
      if (room.teams.some((t) => Object.keys(t.levels).length) && !b.force) throw new GameError('已有隊伍開始闖關。重新分組會重置所有隊伍的進度，確定要強制重新分組嗎？', 409);
      const size = Math.max(2, Math.min(8, Number(b.size) || room.settings.teamSize));
      room.settings.teamSize = size;
      const ps = Object.values(room.players).filter((p) => p.active !== false).sort((a, c) => a.joinedAt - c.joinedAt);
      room.teams = [];
      const k = Math.max(1, Math.round(ps.length / size));
      for (let i = 0; i < k; i++) newTeam(room);
      ps.forEach((p, i) => { p.teamId = null; addToTeam(room, room.teams[i % k], p); });
      return { msg: `已重新分成 ${k} 隊。` };
    }
    case 'moveMember': {
      const p = room.players[b.pid]; if (!p) throw new GameError('找不到這位學生');
      const t = b.gid === 'new' ? newTeam(room) : room.teams.find((x) => x.id === b.gid);
      if (!t) throw new GameError('找不到這一隊');
      addToTeam(room, t, p);
      return { msg: levelStarted(t, t.level) ? `${p.nickname} 已移到 ${t.name}，下一關開始時排入編號。` : `${p.nickname} 已移到 ${t.name}。` };
    }
    case 'setActive': {
      const p = room.players[b.pid]; if (!p) throw new GameError('找不到這位學生');
      p.active = !!b.on; const t = teamOf(room, p);
      if (t && !levelStarted(t, t.level)) { if (!p.active) t.order = t.order.filter((x) => x !== p.id); else if (!t.order.includes(p.id)) t.order.push(p.id); }
      return { msg: p.active ? `${p.nickname} 已列入有效名單。` : `${p.nickname} 已暫停（本關已開始的話，請代領他的卡或重新分配）。` };
    }
    case 'realloc': {
      const t = room.teams.find((x) => x.id === b.gid); if (!t) throw new GameError('找不到這一隊');
      if (!b.confirm) {
        const order = [...t.order, ...t.members.filter((x) => !t.order.includes(x))].filter((pid) => room.players[pid]?.active !== false);
        return { preview: order.map((pid, i) => ({ no: i + 1, n: room.players[pid].nickname })), msg: '請確認新的編號表。' };
      }
      delete t.levels[t.level];
      t.order = [...t.order, ...t.members.filter((x) => !t.order.includes(x))].filter((pid) => room.players[pid]?.active !== false);
      return { msg: `${t.name} 本關已依新名單重新分配（黑板清空）。` };
    }
    case 'pass': { // 發放備援卡：替學生完成小遊戲（例如裝置故障）
      const { t, lv, no } = locate(room, b);
      lv.mini[no] = { done: true, mode: 'teacher', tries: lv.mini[no]?.tries || 0, at: now() };
      t.log.push({ at: now(), L: t.level, what: `教師發放備援卡 編號 ${no}` });
      return { msg: `已發放編號 ${no} 的通行卡。` };
    }
    case 'transfer': { // 代領後轉交：讓另一位隊員代管這張卡
      const { t, lv, no } = locate(room, b);
      const to = room.players[b.to]; if (!to || to.teamId !== t.id) throw new GameError('請選同隊的隊員');
      lv.holders[no] = [...new Set([...(lv.holders[no] || []), to.id])];
      if (!miniDone(lv, no)) lv.mini[no] = { done: true, mode: 'teacher', tries: 0, at: now() };
      t.log.push({ at: now(), L: t.level, what: `編號 ${no} 的卡轉交 ${to.nickname} 代管` });
      return { msg: `編號 ${no} 的卡已交給 ${to.nickname} 代管。` };
    }
    case 'oral': { // 教師口頭確認依據
      const p = room.players[b.pid]; const t = p && teamOf(room, p); const lv = t && ensureLevel(room, t);
      if (!lv) throw new GameError('這位學生目前不在關卡中');
      lv.basis[p.id] = { ...(lv.basis[p.id] || { tries: 0 }), ok: true, teacher: true };
      tryOpen(room, t, lv, t.level);
      return { msg: `已記錄 ${p.nickname} 口頭說明依據。` };
    }
    case 'assistOpen': {
      const t = room.teams.find((x) => x.id === b.gid); const lv = t && ensureLevel(room, t);
      if (!lv) throw new GameError('這一隊目前不在關卡中');
      if (t.level === 4 && !lv.publish?.done) lv.publish = { done: true, assisted: true };
      for (const pid of lv.alloc.pids) if (!lv.basis[pid]?.ok) lv.basis[pid] = { ...(lv.basis[pid] || { tries: 0 }), ok: true, teacher: true };
      const n = lv.alloc.n;
      for (let no = 1; no <= n; no++) if (!miniDone(lv, no)) lv.mini[no] = { done: true, mode: 'teacher', tries: 0, at: now() };
      for (const z of P(lv, t.level).zones) { z.slots.forEach((s, i) => { if (slotStatus(lv, t.level, z.key, i) !== 'ok') lv.board[z.key].slots[i] = { v: s.answer, by: 'teacher', at: now() }; }); lv.board[z.key].solved = true; }
      lv.assisted = true;
      tryOpen(room, t, lv, t.level);
      return { msg: `已協助 ${t.name} 開門（報告會標記「教師協助」）。` };
    }
    case 'end': room.ended = true; return { msg: '課程已結束：學生不能再加入，紀錄保留。' };
    default: throw new GameError('未知的教師動作', 404);
  }
}
function locate(room, b) {
  const t = room.teams.find((x) => x.id === b.gid); const lv = t && ensureLevel(room, t);
  if (!lv) throw new GameError('這一隊目前不在關卡中');
  const no = Number(b.no); if (!(no >= 1 && no <= lv.alloc.n)) throw new GameError('編號不正確');
  return { t, lv, no };
}

// ───────── 學生動作 ─────────
function playerAction(room, p, op, b) {
  if (room.paused && !['exit', 'hint'].includes(op)) throw new GameError('導覽員暫停中，請看前面。', 423);
  const t = teamOf(room, p); if (!t) throw new GameError('還沒有隊伍');
  if (op === 'exit') return exitFeedback(room, p, b);
  if (op === 'advance') {
    const lv0 = t.levels[t.level];
    if (!lv0?.open) throw new GameError('門還沒打開。');
    if (t.level < room.stage || room.settings.selfPace) { t.level++; return { ok: true, msg: '前往下一關！' }; }
    throw new GameError('等導覽員帶隊前往下一關。', 409);
  }
  const lv = ensureLevel(room, t);
  if (!lv) throw new GameError('這一關還沒開始，請等導覽員。', 409);
  const L = t.level, pz = P(lv, L);
  const mine = cardNos(lv, p.id);
  const st = (lv.steps[p.id] = lv.steps[p.id] || {});
  const ownNo = lv.alloc.pids.indexOf(p.id) + 1;
  const needCard = (no) => { if (!mine.includes(no)) throw new GameError('這張卡不是你負責的。', 403); if (!miniDone(lv, no)) throw new GameError('先完成小遊戲，領取你的卡片。', 409); };
  switch (op) {
    case 'mini': { // 小遊戲完成：伺服器記錄模式與嘗試次數，然後發卡
      const no = Number(b.no) || ownNo; if (!mine.includes(no)) throw new GameError('這張卡不是你負責的。', 403);
      const mode = ['normal', 'slow', 'assist'].includes(b.mode) ? b.mode : 'normal';
      // 一位玩家代管多張卡時（例如只有一人），一次小遊戲領取全部
      for (const k of mine) if (!lv.mini[k]?.done) lv.mini[k] = { done: true, mode, tries: Math.max(1, Math.min(99, Number(b.tries) || 1)), at: now(), by: p.id };
      return { ok: true, msg: `通行卡已發出：編號 ${mine.join('、')}。` };
    }
    case 'tool': { // 解碼工具操作紀錄（伺服器自己判斷是否是這張卡）
      const no = Number(b.no) || ownNo; needCard(no);
      const sl = pz.zones.find((z) => z.key === (b.zone || pz.zones[0].key)).slots[no - 1];
      const w = String(b.what || '');
      if (L === 1 && w === 'b64') { if (clip(b.input, 80) === sl.card.cipher) st.decoded = true; }
      if (L === 2) {
        if (w === 'lamps') st.lamps = String(b.bits) === sl.card.bits;
        if (w === 'sum') { st.sumTries = (st.sumTries || 0) + 1; st.sum = Number(b.value) === sl.answer.charCodeAt(0); return { ok: st.sum, msg: st.sum ? '位值加總正確。' : '和還不對：檢查每一盞亮燈的位值，最左邊是 128。' }; }
        if (w === 'ascii') st.ascii = norm(b.ch) === sl.answer;
      }
      if (L === 3) {
        if (w === 'morse') st.morseDecoded = norm(b.text) === norm(pz.zones[0].slots[no - 1].answer);
        if (w === 'wheel') { st.wheelTries = (st.wheelTries || 0) + 1; st.wheel = Number(b.shift) === pz.shift && b.dir === 'back'; }
        if (w === 'caesar') st.caesarDecoded = lv.board.morse.solved && norm(b.text) === norm(pz.zones[1].slots[no - 1].answer);
      }
      if (L === 4 && w === 'view') {
        st.views = (st.views || 0) + 1;
        st.channels = [...new Set([...(st.channels || []), String(b.channel || '')])].filter(Boolean).slice(0, 4);
        const r = readRegion(lv.alloc.ds, lv.alloc.n, String(b.region || ''), String(b.channel || ''), Number(b.contrast) || 1);
        if (r.found && sl.card.region === b.region) st.found = true;
        if (b.text) return { ok: true, read: r.text }; // 文字探索模式
      }
      return { ok: true };
    }
    case 'place': { // 放上黑板
      const zkey = String(b.zone || 'main'); const z = lv.board[zkey];
      if (!z) throw new GameError('黑板沒有這一區');
      if (!zoneActive(lv, L, zkey)) throw new GameError('先完成「摩斯口令」區，才會拿到凱薩片段。', 409);
      if (z.solved) throw new GameError('這一區已經完成了。');
      const slot = Number(b.slot) - 1; if (!(slot >= 0 && slot < lv.alloc.n)) throw new GameError('格子不正確');
      const no = Number(b.no) || ownNo; needCard(no);
      const v = clip(b.value, 24); if (!v) throw new GameError('請先寫下或拖入你的解碼結果。');
      const cur = z.slots[slot];
      if (cur && cur.no !== no) {
        // 放回「自己編號的格子」一定可以：佔錯位置的晶片會退回給它的主人
        if (slot + 1 === no) t.log.push({ at: now(), L, what: `第 ${slot + 1} 格的錯位晶片（編號 ${cur.no}）退回` });
        else {
          const curOk = slotStatus(lv, L, zkey, slot) === 'ok';
          if (!room.settings.allowHelp || curOk) throw new GameError(`第 ${slot + 1} 格已經有人放了。請放到和你卡片編號一樣的格子。`, 409);
          t.log.push({ at: now(), L, what: `${p.nickname} 協助修改第 ${slot + 1} 格` });
        }
      }
      // 同一張卡只能佔一格：先移走原本的位置
      const changed = !cur || cur.v !== v || cur.no !== no;
      z.slots.forEach((s, i) => { if (s && s.no === no && i !== slot) z.slots[i] = null; });
      z.slots[slot] = { v, no, by: p.id, at: now() };
      if (changed) lv.submits[no] = (lv.submits[no] || 0) + 1;
      const status = slotStatus(lv, L, zkey, slot);
      const bd = band(lv, L, zkey);
      if (bd === 'ok' && !z.solved) { z.solved = true; z.solvedAt = now(); t.log.push({ at: now(), L, what: `黑板 ${zkey} 完成` }); }
      tryOpen(room, t, lv, L);
      const msgs = { ok: `已放上第 ${slot + 1} 格。`, order: '這一格的答案好像屬於別的編號。看看卡片上的編號。', wrong: L === 2 ? '這一格還不符合：檢查亮燈的位值有沒有漏加，或位值方向。' : L === 1 ? '這一格還不符合：檢查解碼器輸出有沒有完整，和卡片編號對不對。' : '這一格還不符合：再檢查一次你的解碼步驟。' };
      return { ok: status === 'ok', msg: msgs[status] || '', slotStatus: status, zoneSolved: z.solved };
    }
    case 'remove': {
      const zkey = String(b.zone || 'main'); const z = lv.board[zkey]; if (!z || z.solved) throw new GameError('這一區不能修改');
      const no = Number(b.no) || ownNo; z.slots.forEach((s, i) => { if (s && s.no === no) z.slots[i] = null; });
      return { ok: true };
    }
    case 'basis': {
      if (!ownNo) throw new GameError('你這一關沒有卡片。');
      const ownOk = Object.keys(lv.board).every((zk) => lv.board[zk].slots.some((s, i) => s && s.no === ownNo && slotStatus(lv, L, zk, i) === 'ok'));
      if (!ownOk) throw new GameError('先把你的答案正確放上黑板。', 409);
      const B = lv.basis[p.id] = lv.basis[p.id] || { tries: 0 };
      if (B.ok) return { ok: true, msg: '已記錄。' };
      B.tries++; B.choice = String(b.choice || ''); B.text = clip(b.text, 80);
      if (B.choice === 'right') { B.ok = true; B.firstTry = B.tries === 1; tryOpen(room, t, lv, L); return { ok: true, msg: '依據記下了。' }; }
      return { ok: false, msg: B.choice === 'guess' ? '猜對也很好，但想一想：你剛才用了哪個工具或規則？' : '這不是你剛才用的方法。回想一下你在工具上做了什麼。' };
    }
    case 'publish': {
      if (L !== 4) throw new GameError('還沒到這一步。');
      if (!lv.board.main.solved) throw new GameError('先在黑板拼出核准指令。', 409);
      const q = Array.isArray(b.queue) ? b.queue.map(String) : [];
      const choice = String(b.choice || '');
      lv.publish = lv.publish || { tries: 0 };
      lv.publish.tries++;
      if (choice === 'blame') { lv.publish.blamed = (lv.publish.blamed || 0) + 1; return { ok: false, msg: EXIT.blameMsg }; }
      if (q.includes('V1')) return { ok: false, msg: 'V1 是錯誤排程，請先移出發布框。' };
      if (!q.includes('V2')) return { ok: false, msg: '發布框裡還沒有核准的版本。' };
      if (choice !== 'ask') return { ok: false, msg: '指令說「CHECK SOURCE FIRST」：發布前要先跟作者確認。' };
      lv.publish.done = true; lv.publish.by = p.id;
      tryOpen(room, t, lv, L);
      return { ok: true, msg: '發布排程已修正：先向作者確認，再發布 V2。' };
    }
    case 'hint': {
      lv.hints[p.id] = Math.min(2, (lv.hints[p.id] || 0) + 1);
      return { ok: true };
    }
    default: throw new GameError('未知的動作', 404);
  }
}
function exitFeedback(room, p, b) {
  const t = teamOf(room, p);
  if (!t?.escaped) throw new GameError('還沒逃出控制室。', 409);
  const ans = {}; for (const q of EXIT.questions) ans[q.id] = clip(b[q.id], 200);
  const via = ['text', 'voice', 'skip'].includes(b.via) ? b.via : 'text';
  if (b.anonymous) { room.anonFeedback.push({ ...ans, via, at: now() }); p.exit = { done: true, anonymous: true, at: now() }; }
  else p.exit = { done: true, anonymous: false, ...ans, via, at: now() };
  return { ok: true, msg: '謝謝你！回饋已送出。' };
}

// ───────── 視圖 ─────────
const stageMeta = (room) => {
  const s = room.stage;
  if (s === 0) return { stage: 0, title: '集合：地下控制室', short: '集合', goal: '做好你的色塊人，認識隊友和自己的編號。', scene: INTRO };
  if (s === 5) return { stage: 5, title: '出口', short: '出口', goal: '逃出控制室。', scene: EXIT.scene };
  const L = LEVELS[s - 1];
  return { stage: s, title: `第 ${s} 關｜${L.title}`, short: L.name, goal: L.goal, place: L.place, scene: L.scene, demo: L.demo.steps, terms: L.terms, minigameName: L.minigameName };
};
function memberList(room, t, om, lv) {
  return t.members.map((pid) => {
    const q = room.players[pid]; const no = numberOf(t, pid); const card = lv ? lv.alloc.pids.indexOf(pid) + 1 : 0;
    return { id: pid, n: q.nickname, avatar: q.avatar, no, online: !!om.get(pid), active: q.active !== false, waiting: !!lv && !card && q.active !== false, ready: !!lv && !!card && miniDone(lv, card) };
  });
}
function levelView(room, t, p, lv) {
  const L = t.level, meta = LEVELS[L - 1], pz = P(lv, L), mine = cardNos(lv, p.id), ownNo = lv.alloc.pids.indexOf(p.id) + 1;
  const zones = pz.zones.map((z) => {
    const B = lv.board[z.key], active = zoneActive(lv, L, z.key);
    return { key: z.key, title: z.title, active, solved: B.solved, band: band(lv, L, z.key), reveal: B.solved ? z.show : null, len: z.slots.length,
      slots: B.slots.map((s, i) => {
        const status = slotStatus(lv, L, z.key, i), my = s && mine.includes(s.no);
        // 隊友只看到「已提交／待確認／符合」；自己的格子看到內容與是否符合；完成後才顯示字
        return { no: i + 1, status: status === 'empty' ? 'empty' : status === 'ok' ? 'ok' : 'check', mine: !!my, by: s ? room.players[s.by]?.nickname || '教師' : null, v: my || B.solved ? s?.v : null,
          myStatus: my ? status : null };
      }) };
  });
  const cards = mine.map((no) => {
    if (!miniDone(lv, no)) return { no, locked: true, own: no === ownNo, mini: lv.mini[no] || null };
    const cs = pz.zones.map((z) => ({ zone: z.key, ...z.slots[no - 1].card, active: zoneActive(lv, L, z.key) })).filter((c) => c.active);
    return { no, own: no === ownNo, items: cs, lookFor: meta.lookFor };
  });
  const B = lv.basis[p.id];
  const ownOk = ownNo && Object.keys(lv.board).every((zk) => lv.board[zk].slots.some((s, i) => s && s.no === ownNo && slotStatus(lv, L, zk, i) === 'ok'));
  const hl = Math.max(lv.hints[p.id] || 0, room.classHint[L] || 0);
  return {
    L, key: meta.key, name: meta.name, title: meta.title, place: meta.place, tool: meta.tool, minigame: meta.minigame, minigameName: meta.minigameName,
    n: lv.alloc.n, ownNo, cards, zones, cond: conditions(lv, L),
    basis: { needed: !!ownNo, ready: !!ownOk, ok: !!B?.ok, teacher: !!B?.teacher, options: meta.basisOptions.map(({ id, text }) => ({ id, text })) },
    hints: meta.hints.slice(0, hl), hintLevel: hl, canHint: (lv.hints[p.id] || 0) < 2,
    publish: L === 4 ? { ready: lv.board.main.solved, done: !!lv.publish?.done, panel: EXIT.panel, choices: EXIT.choices } : null,
    open: lv.open, doorNonce: t.doorNonce, principle: lv.open ? meta.principle : null, myths: lv.open ? meta.myths : null,
    canAdvance: lv.open && L < 4 && (t.level < room.stage || room.settings.selfPace), allowHelp: room.settings.allowHelp
  };
}
function publicBase(room) {
  return { t: now(), code: room.code, mode: room.mode, stage: room.stage, phase: room.phase, meta: stageMeta(room), demoStep: room.demoStep, paused: room.paused, muteAll: room.muteAll, replayNonce: room.replayNonce, ended: room.ended,
    stages: [0, 1, 2, 3, 4, 5].map((s) => ({ s, name: s === 0 ? '集合' : s === 5 ? '出口' : LEVELS[s - 1].name })) };
}
function playerView(room, p, om) {
  const t = teamOf(room, p);
  const v = publicBase(room);
  v.practice = room.mode === 'practice';
  v.me = { id: p.id, nickname: p.nickname, avatar: p.avatar, avatarDone: p.avatarDone, active: p.active !== false, exitDone: !!p.exit?.done };
  if (!t) return v;
  const lv = ensureLevel(room, t);
  v.me.no = numberOf(t, p.id);
  v.team = { id: t.id, name: t.name, level: t.level, escaped: t.escaped, members: memberList(room, t, om, lv),
    doors: [1, 2, 3, 4].map((L) => ({ L, open: !!t.levels[L]?.open, current: t.level === L })) };
  v.inPlay = inPlay(room, t);
  if (lv) v.level = levelView(room, t, p, lv);
  else if (t.level <= 4 && t.levels[t.level]?.open) v.level = null;
  // 已開門、正在等導覽員：顯示原理
  const prevOpen = t.levels[t.level]?.open ? t.levels[t.level] : null;
  if (!lv && prevOpen) v.level = levelView(room, t, p, prevOpen);
  if (t.escaped) v.exit = investigatorCard(room, t, p);
  return v;
}
const cardText = (c) => ({ b64: c.cipher, bits: c.bits, morse: c.morse, caesar: c.cipher, stego: `${c.regionName}＋${c.channelName}` }[c.kind]);
function investigatorCard(room, t, p) {
  const rows = [1, 2, 3, 4].map((L) => {
    const lv = t.levels[L]; if (!lv) return { L, name: LEVELS[L - 1].name, done: false };
    const no = lv.alloc.pids.indexOf(p.id) + 1;
    const pz = P(lv, L);
    return { L, name: LEVELS[L - 1].name, done: lv.open, no, mine: no ? pz.zones.map((z) => ({ cipher: cardText(z.slots[no - 1].card), answer: z.slots[no - 1].answer })) : [],
      basis: lv.basis[p.id]?.ok ? (lv.basis[p.id].teacher ? '口頭說明' : '說出依據') : '—' };
  });
  return { team: t.name, nickname: p.nickname, no: numberOf(t, p.id), rows, questions: EXIT.questions, done: !!p.exit?.done };
}
function projectorView(room, om) {
  const v = publicBase(room);
  v.playerCount = Object.keys(room.players).length;
  v.teams = room.teams.filter((t) => t.members.length).map((t) => {
    const lv = t.levels[t.level];
    const c = lv?.alloc ? conditions(lv, t.level) : null;
    return { name: t.name, level: t.level, escaped: t.escaped, size: t.members.length, slots: c ? `${c.slots.done}/${c.slots.total}` : '—', cards: c ? `${c.mini.done}/${c.mini.total}` : '—', open: !!lv?.open, doors: [1, 2, 3, 4].map((L) => !!t.levels[L]?.open) };
  });
  v.classHint = room.stage >= 1 && room.stage <= 4 ? LEVELS[room.stage - 1].hints.slice(0, room.classHint[room.stage] || 0) : [];
  return v;
}
function hostView(room, om) {
  const v = projectorView(room, om);
  v.settings = room.settings;
  v.onlineCount = Object.values(room.players).filter((p) => om.get(p.id)).length;
  v.timer = { stageStart: room.stageStart, classStart: room.classStart, extra: room.extra[room.stage] || 0 };
  const L = room.stage;
  v.script = L >= 1 && L <= 4 ? (({ teacherOpen, terms, demo, hints, errors, principle, myths, minigameName, lookFor }) => ({ teacherOpen, terms, demo, hints, errors, principle, myths, minigameName, lookFor }))(LEVELS[L - 1]) : L === 0 ? { teacherOpen: INTRO.map((x) => `${x.who}：${x.say}`) } : { teacherOpen: EXIT.scene.map((x) => x.say), exit: EXIT };
  v.classHintLevel = room.classHint[L] || 0;
  v.hostTeams = room.teams.map((t) => {
    const lv = t.levels[t.level]?.alloc ? t.levels[t.level] : null;
    const tl = t.level;
    const alloc = lv ? P(lv, tl).zones.map((z) => ({ key: z.key, title: z.title, show: z.show, slots: z.slots.map((s, i) => {
      const pid = lv.alloc.pids[i]; const cur = lv.board[z.key].slots[i];
      return { no: i + 1, pid: pid || null, n: pid ? room.players[pid]?.nickname : '（代領）', holders: (lv.holders[i + 1] || []).map((x) => room.players[x]?.nickname), card: s.card, answer: s.answer, mini: lv.mini[i + 1] || null,
        board: cur ? { v: cur.v, by: room.players[cur.by]?.nickname || '教師', status: slotStatus(lv, tl, z.key, i) } : null };
    }), band: band(lv, tl, z.key), solved: lv.board[z.key].solved, active: zoneActive(lv, tl, z.key) })) : null;
    return { id: t.id, name: t.name, level: tl, escaped: t.escaped, started: !!lv, open: !!lv?.open, assisted: !!lv?.assisted,
      cond: lv ? conditions(lv, tl) : null, alloc, publish: lv?.publish || null,
      members: t.members.map((pid) => { const q = room.players[pid]; return { id: pid, n: q.nickname, no: numberOf(t, pid), online: !!om.get(pid), active: q.active !== false, basis: lv?.basis[pid] || null, hint: lv?.hints[pid] || 0, steps: lv?.steps[pid] || {}, waiting: !!lv && !lv.alloc.pids.includes(pid) }; }),
      nextOrder: [...t.order, ...t.members.filter((x) => !t.order.includes(x))].filter((pid) => room.players[pid]?.active !== false).map((pid, i) => ({ no: i + 1, n: room.players[pid].nickname })),
      log: t.log.slice(-12) };
  });
  v.unassigned = Object.values(room.players).filter((p) => !p.teamId).map((p) => ({ id: p.id, n: p.nickname }));
  return v;
}

// ───────── 教師報告 ─────────
const STEP_NAMES = {
  1: [['decoded', 'Base64 解碼'], ['slot', '放上黑板'], ['basis', '說出依據']],
  2: [['lamps', '點亮燈板'], ['sum', '位值加總'], ['ascii', 'ASCII 查表'], ['slot', '放上黑板'], ['basis', '說出依據']],
  3: [['morseDecoded', '摩斯解讀'], ['wheel', '凱薩位移推理'], ['caesarDecoded', '凱薩解密'], ['slot', '放上黑板'], ['basis', '說出依據']],
  4: [['channels', '切換通道'], ['found', '找到藏字'], ['slot', '放上黑板'], ['basis', '說出依據']]
};
function report(room) {
  const anon = room.settings.anonymous;
  const ids = Object.keys(room.players);
  const label = (pid) => (anon ? `學生 ${ids.indexOf(pid) + 1}` : room.players[pid].nickname);
  const students = [];
  for (const t of room.teams) for (const pid of t.members) {
    const p = room.players[pid];
    const levels = [1, 2, 3, 4].map((L) => {
      const lv = t.levels[L]; if (!lv?.alloc) return { L, reached: false };
      const no = lv.alloc.pids.indexOf(pid) + 1; if (!no) return { L, reached: true, noCard: true };
      const st = lv.steps[pid] || {}; const zk = Object.keys(lv.board);
      const slotOk = zk.every((z) => lv.board[z].slots.some((s, i) => s && s.no === no && slotStatus(lv, L, z, i) === 'ok'));
      const B = lv.basis[pid];
      const steps = STEP_NAMES[L].map(([k, name]) => ({ k, name, ok: k === 'slot' ? slotOk : k === 'basis' ? !!B?.ok : k === 'channels' ? (st.channels || []).length > 0 : !!st[k] }));
      const followUp = slotOk && (!B?.ok || !B.firstTry || B.teacher);
      return { L, reached: true, no, mini: lv.mini[no] || null, submits: lv.submits[no] || 0, hint: lv.hints[pid] || 0, steps, basis: B ? { ok: !!B.ok, tries: B.tries, teacher: !!B.teacher, firstTry: !!B.firstTry } : null, followUp, opened: lv.open, assisted: lv.assisted };
    });
    students.push({ id: pid, name: label(pid), team: t.name, levels, exit: p.exit && !p.exit.anonymous ? { q1: p.exit.q1, q2: p.exit.q2, q3: p.exit.q3, via: p.exit.via } : p.exit ? { anonymous: true } : null });
  }
  const teams = room.teams.filter((t) => t.members.length).map((t) => {
    const stuck = (() => {
      if (t.escaped) return null;
      const lv = t.levels[t.level]; if (!lv?.alloc) return `第 ${t.level} 關尚未開始`;
      const c = conditions(lv, t.level);
      if (c.mini.done < c.mini.total) return `第 ${t.level} 關：小遊戲／領卡（${c.mini.done}/${c.mini.total}）`;
      if (c.slots.done < c.slots.total) return `第 ${t.level} 關：黑板（${c.slots.done}/${c.slots.total} 格正確）`;
      if (c.basis.done < c.basis.total) return `第 ${t.level} 關：說出依據（${c.basis.done}/${c.basis.total}）`;
      if (!c.publish) return '第 4 關：發布檢查';
      return `第 ${t.level} 關：等待帶隊`;
    })();
    return { name: t.name, size: t.members.length, escaped: t.escaped, level: t.level, stuck,
      levels: [1, 2, 3, 4].map((L) => { const lv = t.levels[L]; return { L, opened: !!lv?.open, assisted: !!lv?.assisted, mins: lv?.openedAt && lv.alloc ? Math.max(1, Math.round((lv.openedAt - lv.alloc.at) / 60000)) : null, blamed: lv?.publish?.blamed || 0 }; }) };
  });
  // 各關中間步驟通過率
  const stepRates = [1, 2, 3, 4].map((L) => ({ L, name: LEVELS[L - 1].name, steps: STEP_NAMES[L].map(([k, name]) => {
    const rows = students.map((s) => s.levels[L - 1]).filter((x) => x.reached && !x.noCard);
    return { name, n: rows.length, ok: rows.filter((r) => r.steps.find((st) => st.k === k)?.ok).length };
  }), modes: (() => { const m = {}; for (const s of students) { const mm = s.levels[L - 1].mini?.mode; if (mm) m[mm] = (m[mm] || 0) + 1; } return m; })(),
    followUp: students.filter((s) => s.levels[L - 1].followUp).length }));
  return { code: room.code, generatedAt: now(), anonymous: anon, playerCount: ids.length, teams, students, stepRates,
    anonFeedback: room.anonFeedback, questions: EXIT.questions, levels: LEVELS.map((l) => ({ n: l.n, name: l.name, title: l.title })) };
}

module.exports = { GameError, newRoom, newPlayer, sanitizeNick, sanitizeAvatar, hostAction, playerAction, playerView, projectorView, hostView, report, teamOf, ensureLevel, cardNos, miniDone, P, stageMeta, LEVELS };
