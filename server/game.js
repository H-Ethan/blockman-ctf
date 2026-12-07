// 房間狀態機與規則。伺服器是唯一的真實進度來源。
'use strict';
const crypto = require('crypto');
const bank = require('./bank');

const NUM_STATIONS = 4;
const PHASES = ['lobby', 'guide', 'task', 'opened', 'exit', 'ended'];
const PHASE_LABEL = {
  lobby: '集合中', guide: '本站導覽', task: '本站實作', opened: '本站已開門', exit: '出口決策', ended: '課程結束'
};

const rand = (n) => crypto.randomBytes(n).toString('base64url');
const now = () => Date.now();

class GameError extends Error {
  constructor(msg, status = 400) { super(msg); this.status = status; }
}

function newRoom(code, mode) {
  return {
    code, mode, hostToken: rand(18), createdAt: now(), lastActivity: now(),
    phase: 'lobby', station: -1, seatSeq: 0,
    players: {},
    rosters: [null, null, null, null],
    opened: [false, false, false, false],
    openedAt: [null, null, null, null],
    classHint: [0, 0, 0, 0],
    demoStep: 0,
    timer: { classStart: null, phaseStart: now(), extra: [0, 0, 0, 0, 0] },
    log: []
  };
}

function newPlayer(room, nickname, avatar) {
  const seat = room.seatSeq++;
  const id = 'p' + rand(5).replace(/[-_]/g, 'x');
  const p = {
    id, token: rand(24), nickname, avatar: sanitizeAvatar(avatar), seat,
    journey: seat % bank.JOURNEYS.length,
    // 第三、四站與第一、二站錯開分配，鄰座各站都不同題
    artwork: (seat * 3 + 1) % bank.ARTWORKS.length,
    joinedAt: now(), active: true,
    lateFrom: null,
    x: 0, y: 0,
    warmup: { vote: null, flag: false },
    disc: [], // 實驗室發現

    st: [0, 1, 2, 3].map(() => ({ solved: false, solvedAt: null, attempts: 0, hints: 0, explored: 0 })),
    exit: { postFirst: null, postTries: 0, postPicked: null, postDone: false, dmFirst: null, dmTries: 0, dmDone: false, doneAt: null }
  };
  // 實作中途加入：預設下一站才列入分母，本站由教師決定
  if (room.phase === 'task' || room.phase === 'opened') p.lateFrom = room.station;
  room.players[id] = p;
  return p;
}

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
function sanitizeAvatar(a) {
  const d = { head: '#ffd166', body: '#4cc9f0', feet: '#3a3a5c' };
  if (!a || typeof a !== 'object') return d;
  for (const k of ['head', 'body', 'feet']) if (typeof a[k] === 'string' && COLOR_RE.test(a[k])) d[k] = a[k];
  return d;
}

function sanitizeNick(n) {
  if (typeof n !== 'string') return '';
  return n.normalize('NFKC').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12);
}

// ───────── 進度計算 ─────────
function rosterOf(room, s) { return room.rosters[s] || []; }
function progress(room, s) {
  if (s < 0 || s >= NUM_STATIONS) return null;
  const r = rosterOf(room, s);
  const solved = r.filter((id) => room.players[id] && room.players[id].st[s].solved).length;
  return { solved, total: r.length, issued: !!room.rosters[s] };
}

function tryOpen(room) {
  const s = room.station;
  if (room.phase !== 'task' || s < 0 || s >= NUM_STATIONS) return false;
  const pr = progress(room, s);
  if (pr.total > 0 && pr.solved === pr.total && !room.opened[s]) {
    room.opened[s] = true;
    room.openedAt[s] = now();
    room.phase = 'opened';
    room.timer.phaseStart = now();
    return true;
  }
  return false;
}

// ───────── 教師動作 ─────────
function hostAction(room, action, body) {
  const s = room.station;
  switch (action) {
    case 'startGuide': {
      if (room.phase !== 'lobby') throw new GameError('只有在集合廣場時才能開始第一站導覽。');
      room.phase = 'guide'; room.station = 0; room.demoStep = 0;
      room.timer.classStart = room.timer.classStart || now();
      room.timer.phaseStart = now();
      return { msg: '開始第一站導覽' };
    }
    case 'startTask': {
      if (room.phase !== 'guide') throw new GameError('請先進行本站導覽，再開始實作。');
      // 發題當下的參與名單 = 本關通關分母
      room.rosters[s] = Object.values(room.players).filter((p) => p.active).map((p) => p.id);
      room.phase = 'task';
      room.timer.phaseStart = now();
      tryOpen(room);
      return { msg: `已發題，本站分母 ${room.rosters[s].length} 人` };
    }
    case 'classHint': {
      if (!(room.phase === 'task' || room.phase === 'opened')) throw new GameError('實作開始後才能發全班提示。');
      room.classHint[s] = Math.min(2, room.classHint[s] + 1);
      return { msg: `已發出全班提示 ${room.classHint[s]}` };
    }
    case 'roster': {
      if (!(room.phase === 'task' || room.phase === 'opened') || !room.rosters[s]) throw new GameError('本站尚未發題。');
      const p = room.players[body.playerId];
      if (!p) throw new GameError('找不到這位觀光客。', 404);
      const set = new Set(room.rosters[s]);
      if (body.include) set.add(p.id); else set.delete(p.id);
      room.rosters[s] = [...set];
      const opened = tryOpen(room);
      return { msg: `本站分母更新為 ${room.rosters[s].length} 人`, total: room.rosters[s].length, opened };
    }
    case 'active': {
      const p = room.players[body.playerId];
      if (!p) throw new GameError('找不到這位觀光客。', 404);
      p.active = !!body.active;
      return { msg: p.active ? `${p.nickname} 恢復參與（下一站起列入）` : `${p.nickname} 設為缺席（之後各站不列入）` };
    }
    case 'demo': {
      const n = Number(body.step);
      if (!Number.isInteger(n) || n < 0 || n > 9) throw new GameError('示範步驟不正確。');
      room.demoStep = n;
      return { msg: '示範步驟 ' + n };
    }
    case 'extend': {
      const m = Math.max(1, Math.min(10, Number(body.minutes) || 1));
      const idx = s >= 0 && s < NUM_STATIONS ? s : 4;
      room.timer.extra[idx] += m;
      return { msg: `已延長 ${m} 分鐘` };
    }
    case 'next': {
      if (room.phase !== 'opened') throw new GameError('本站門還沒開，無法帶隊前往下一站。');
      if (s < NUM_STATIONS - 1) {
        room.station = s + 1; room.phase = 'guide'; room.demoStep = 0;
      } else {
        room.station = NUM_STATIONS; room.phase = 'exit';
      }
      room.timer.phaseStart = now();
      return { msg: room.phase === 'exit' ? '前往城市出口' : `前往${bank.STATIONS[room.station].short}` };
    }
    case 'end': {
      room.phase = 'ended';
      room.timer.phaseStart = now();
      return { msg: '課程結束' };
    }
    default:
      throw new GameError('未知的主持動作。', 404);
  }
}

// ───────── 觀光客動作 ─────────
function playerAction(room, p, action, body) {
  const s = room.station;
  switch (action) {
    case 'vote': {
      if (!['reply', 'verify', 'unsure'].includes(body.choice)) throw new GameError('請選擇一個選項。');
      if (room.phase !== 'lobby' && p.warmup.vote) throw new GameError('暖身投票已結束。');
      p.warmup.vote = body.choice;
      return { ok: true };
    }
    case 'warmup': {
      if (bank.normalizeFlag(body.flag) === 'GO') {
        p.warmup.flag = true;
        return { ok: true, correct: true, message: '✓ 暖身旗正確！之後每一站都用這個格式交旗。現在等導覽員帶大家出發。' };
      }
      return { ok: true, correct: false, message: '還差一步：請輸入 FLAG{GO}——FLAG 加上大括號，裡面寫 GO。' };
    }
    case 'submit': {
      if (s < 0 || s >= NUM_STATIONS || !(room.phase === 'task' || room.phase === 'opened') || !room.rosters[s]) {
        throw new GameError('本站還沒開始實作，請先聽導覽員說明。');
      }
      const st = p.st[s];
      if (st.solved) return { ok: true, correct: true, already: true, message: '你已經交對了，可以打開小導遊卡幫忙同伴。' };
      st.attempts++;
      if (bank.checkAnswer(s, p, body.flag)) {
        st.solved = true; st.solvedAt = now();
        const counted = room.rosters[s].includes(p.id);
        const opened = tryOpen(room);
        return {
          ok: true, correct: true, counted, opened,
          message: counted ? '答對了！你的旗已送達。' : '答對了！（你是本站中途加入，導覽員會決定是否列入本站名單）'
        };
      }
      return { ok: true, correct: false, message: '還差一步！檢查每個步驟，或按下方「💡 需要提示」。答錯不扣分，可以一直重試。' };
    }
    case 'hint': {
      if (s < 0 || s >= NUM_STATIONS || !room.rosters[s]) throw new GameError('實作開始後才能看提示。');
      p.st[s].hints = Math.min(2, p.st[s].hints + 1);
      return { ok: true, level: p.st[s].hints };
    }
    case 'explore': {
      // 第四站：給讀屏者的等效文字探索介面
      if (s !== 3 || !room.rosters[3]) throw new GameError('這個工具在第四站實作時開放。');
      p.st[3].explored++;
      const region = String(body.region || '');
      const zoom = Number(body.zoom) || 1;
      const contrast = Number(body.contrast) || 1;
      const art = bank.ARTWORKS[p.artwork];
      const names = { top: '畫框上緣', left: '畫框左緣', right: '畫框右緣', 'bottom-left': '畫框左下角', 'bottom-right': '畫框右下角', photo: '照片中央' };
      if (!names[region]) throw new GameError('請選擇要檢查的區域。');
      let text;
      if (region === 'photo') text = `照片中央是作品「${art.theme}」，看不到文字。`;
      else if (region !== 'bottom-right') text = `${names[region]}：只有灰褐色木紋，放大、調對比後也沒有字。`;
      else if (zoom < 2) text = '畫框右下角：看起來是普通木紋，現在太小，看不清楚。';
      else if (contrast < 8) text = '畫框右下角（已放大）：木紋裡好像有很淡的筆畫，但對比太低，讀不出來。';
      else text = `畫框右下角（已放大、高對比）：浮現一行字「核准公開 V2／確認碼 ${art.code}」。`;
      return { ok: true, text };
    }
    case 'discover': {
      // 實驗室的「恍然大悟」：只影響全班發現統計，不影響交旗或開門
      if (s < 0 || s >= NUM_STATIONS || !(room.phase === 'guide' || room.phase === 'task' || room.phase === 'opened')) {
        throw new GameError('實驗室在導覽與實作時開放。');
      }
      const id = String(body.id || '');
      if (!bank.LAB_IDS[s].includes(id)) throw new GameError('這不是本站的挑戰。');
      p.disc = p.disc || [];
      const first = !p.disc.includes(id);
      if (first) p.disc.push(id);
      return { ok: true, first };
    }
    case 'exit': return exitAction(room, p, body);
    default:
      throw new GameError('未知的動作。', 404);
  }
}

function exitAction(room, p, body) {
  if (room.phase !== 'exit') throw new GameError('還沒抵達城市出口。');
  const e = p.exit;
  const E = bank.EXIT;
  switch (body.step) {
    case 'post': {
      const c = body.choice;
      if (!['keep', 'crop', 'v2'].includes(c)) throw new GameError('請選擇一個發文決策。');
      if (!e.postFirst) e.postFirst = c;
      e.postTries++;
      if (c === 'v2') { e.postPicked = 'v2'; return { ok: true, correct: true, message: '✓ 你選了核准的 V2。送出前，請再檢查一次照片的背景和反光。' }; }
      e.postPicked = null;
      return { ok: true, correct: false, message: E.postFeedback[c] };
    }
    case 'confirmPost': {
      if (e.postPicked !== 'v2') throw new GameError('請先選擇要發佈的版本。');
      const items = Array.isArray(body.checked) ? body.checked : [];
      if (!(items.includes('bg') && items.includes('mirror'))) {
        return { ok: true, correct: false, message: '還差一步：請看過照片後，把「背景」和「鏡面反光」兩個檢查框都勾起來再送出。' };
      }
      e.postDone = true;
      return { ok: true, correct: true, message: '模擬發文已送出：V2 背景乾淨、沒有反光資訊。' };
    }
    case 'dm': {
      if (!e.postDone) throw new GameError('請先完成發文決策。');
      const c = body.choice;
      if (!E.dmOptions.some((o) => o.id === c)) throw new GameError('請選擇一個回應。');
      if (!e.dmFirst) e.dmFirst = c;
      e.dmTries++;
      if (c === E.dmCorrect) {
        e.dmDone = true; e.doneAt = e.doneAt || now();
        return { ok: true, correct: true, message: '做得好！驗證碼留在自己手上，從你原本就知道的官方管道查證。' };
      }
      return { ok: true, correct: false, message: E.dmFeedback };
    }
    default: throw new GameError('未知的出口步驟。');
  }
}

// ───────── 視圖（只送該角色需要的資料）─────────
function stationMeta(i) {
  if (i < 0) return { idx: -1, short: '集合', name: '集合廣場', icon: '📍', goal: '在廣場大螢幕前集合，看完開場訊息後投票、交暖身旗，等導覽員出發。' };
  if (i >= NUM_STATIONS) return { idx: 4, short: '出口', name: '城市出口', icon: '📮', goal: '決定明信片要發佈哪一張、回覆開場那則私訊，完成後領取明信片。' };
  const st = bank.STATIONS[i];
  return { idx: i, short: st.short, name: st.name, icon: st.icon, goal: st.goal, teach: st.teach };
}

function isOnline(online, id) { return (online.get(id) || 0) > 0; }

function publicView(room, online) {
  const s = room.station;
  const players = Object.values(room.players);
  const nextIdx = room.phase === 'lobby' ? 0 : (room.phase === 'opened' ? s + 1 : s);
  const exitDone = players.filter((p) => p.exit.dmDone).length;
  const galleryFiles = room.opened[2]
    ? players.filter((p) => p.st[2].solved).map((p) => bank.ARTWORKS[p.artwork].file)
    : [];
  return {
    code: room.code, mode: room.mode, phase: room.phase, phaseLabel: PHASE_LABEL[room.phase],
    station: s, here: stationMeta(s), next: stationMeta(Math.min(nextIdx, NUM_STATIONS)),
    opened: room.opened.slice(),
    progress: progress(room, s),
    exitProgress: { done: exitDone, total: players.filter((p) => p.active).length },
    demoStep: room.demoStep,
    classHint: s >= 0 && s < NUM_STATIONS ? room.classHint[s] : 0,
    script: s >= 0 && s < NUM_STATIONS ? bank.STATIONS[s].script : [],
    story: s >= 0 && s < NUM_STATIONS ? bank.STATIONS[s].story : '',
    openedMsg: s >= 0 && s < NUM_STATIONS ? bank.STATIONS[s].openedMsg : '',
    principle: s >= 0 && s < NUM_STATIONS ? bank.STATIONS[s].principle : [],
    labs: s >= 0 && s < NUM_STATIONS ? bank.STATIONS[s].labs.map((l) => ({ ...l, count: players.filter((p) => (p.disc || []).includes(l.id)).length })) : [],
    demoSteps: s >= 0 && s < NUM_STATIONS ? bank.STATIONS[s].demoSteps : [],
    crowd: players.filter((p) => isOnline(online, p.id)).map((p) => ({ id: p.id, n: p.nickname, a: p.avatar })),
    onlineCount: players.filter((p) => isOnline(online, p.id)).length,
    playerCount: players.length,
    galleryFiles: [...new Set(galleryFiles)],
    t: now()
  };
}

function tally(players, fn, keys) {
  const out = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const p of players) { const v = fn(p); if (v && v in out) out[v]++; }
  return out;
}

function aggregates(room) {
  const players = Object.values(room.players);
  return {
    votes: tally(players, (p) => p.warmup.vote, ['reply', 'verify', 'unsure']),
    warmupFlags: players.filter((p) => p.warmup.flag).length,
    exitPostFirst: tally(players, (p) => p.exit.postFirst, ['keep', 'crop', 'v2']),
    exitDmFirst: tally(players, (p) => p.exit.dmFirst, ['send', 'name', 'verify'])
  };
}

function playerView(room, p, online) {
  const v = publicView(room, online);
  const s = room.station;
  const me = {
    id: p.id, nickname: p.nickname, avatar: p.avatar, seat: p.seat,
    inRoster: s >= 0 && s < NUM_STATIONS && room.rosters[s] ? room.rosters[s].includes(p.id) : null,
    lateFrom: p.lateFrom,
    solved: p.st.map((x) => x.solved),
    warmup: p.warmup,
    disc: p.disc || []
  };
  v.me = me;
  if (s >= 0 && s < NUM_STATIONS && room.rosters[s] && (room.phase === 'task' || room.phase === 'opened')) {
    const st = bank.STATIONS[s];
    const level = Math.max(p.st[s].hints, room.classHint[s]);
    v.task = bank.taskFor(s, p);
    v.task.hints = st.hints.slice(0, level);
    v.task.hintLevel = level;
    v.task.solved = p.st[s].solved;
    v.task.attempts = p.st[s].attempts;
    if (p.st[s].solved) v.task.guideCard = st.guideCard;
    if (s === 3) v.task.images = { record: `/api/img/record`, v1: `/api/img/v1`, v2: `/api/img/v2` };
  }
  if (room.phase === 'exit' || room.phase === 'ended') {
    v.exit = {
      ...p.exit,
      art: { file: bank.ARTWORKS[p.artwork].file, theme: bank.ARTWORKS[p.artwork].theme },
      images: { v1: '/api/img/v1', v2: '/api/img/v2' },
      postOptions: bank.EXIT.postOptions,
      dmOptions: bank.EXIT.dmOptions,
      quote: bank.QUOTE, recap: bank.RECAP
    };
  }
  if (room.mode === 'practice') v.agg = aggregates(room);
  return v;
}

function projectorView(room, online) {
  const v = publicView(room, online);
  v.agg = aggregates(room);
  return v;
}

function hostView(room, online) {
  const v = publicView(room, online);
  const s = room.station;
  v.agg = aggregates(room);
  v.timer = room.timer;
  v.plan = bank.STATIONS.map((x) => x.plan);
  v.hintsText = s >= 0 && s < NUM_STATIONS ? bank.STATIONS[s].hints : [];
  v.prompts = s >= 0 && s < NUM_STATIONS ? bank.STATIONS[s].prompts : [];
  v.links = s >= 0 && s < NUM_STATIONS ? bank.STATIONS[s].links : [];
  v.rosterIssued = s >= 0 && s < NUM_STATIONS ? !!room.rosters[s] : false;
  v.players = Object.values(room.players).sort((a, b) => a.seat - b.seat).map((p) => ({
    id: p.id, nickname: p.nickname, seat: p.seat, online: isOnline(online, p.id), active: p.active,
    lateFrom: p.lateFrom, avatar: p.avatar,
    variant: { journey: bank.JOURNEYS[p.journey].id, artwork: bank.ARTWORKS[p.artwork].id },
    inRoster: s >= 0 && s < NUM_STATIONS && room.rosters[s] ? room.rosters[s].includes(p.id) : null,
    st: p.st.map((x) => ({ solved: x.solved, attempts: x.attempts, hints: x.hints })),
    explain: s >= 0 && s < NUM_STATIONS ? bank.explain(s, p) : '',
    warmup: p.warmup,
    exit: { postDone: p.exit.postDone, dmDone: p.exit.dmDone, postTries: p.exit.postTries, dmTries: p.exit.dmTries }
  }));
  return v;
}

module.exports = {
  GameError, newRoom, newPlayer, hostAction, playerAction, playerView, hostView, projectorView,
  publicView, sanitizeNick, sanitizeAvatar, progress, tryOpen, NUM_STATIONS, PHASES, rand
};
