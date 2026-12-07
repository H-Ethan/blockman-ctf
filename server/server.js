// 《色塊人城市・數位應變小隊》伺服器（Node.js 18+，零外部套件）
// 學生端在 public/；教師端在 teacher/，只發給持有教師工作階段（HttpOnly Cookie）的瀏覽器。
// 即時通訊：Server-Sent Events（下行）＋ JSON POST（上行），校內網路與手機都穩定。
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const game = require('./game');

// ───────── 設定 ─────────
const ROOT = path.join(__dirname, '..');
loadEnv(path.join(ROOT, '.env'));
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DATA_FILE = path.resolve(ROOT, process.env.DATA_FILE || 'data/rooms.json');
// Render 會自動提供 RENDER_EXTERNAL_URL
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
const ROOM_TTL_H = Number(process.env.ROOM_TTL_HOURS || 24);
const PUBLIC_DIR = path.join(ROOT, 'public');
const PRIVATE_ASSETS = path.join(ROOT, 'private-assets');
const TEACHER_DIR = path.join(ROOT, 'teacher');
// 選用：設定後，建立正式房間需要輸入這組教師通行碼（建議部署到公開網路時設定）
const TEACHER_PASSCODE = process.env.TEACHER_PASSCODE || '';
const COOKIE = 'bct_host';
const SECURE_COOKIE = /^https:/.test(PUBLIC_URL) || process.env.COOKIE_SECURE === '1';

function loadEnv(file) {
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch { /* 沒有 .env 就用預設值 */ }
}

// ───────── 持久化 ─────────
const rooms = new Map();
let saveTimer = null;
function loadRooms() {
  try {
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    for (const r of raw.rooms || []) if (r.version === 2) rooms.set(r.code, r); // 舊版資料不載入
    console.log(`已載入 ${rooms.size} 個房間`);
  } catch { /* 首次啟動 */ }
}
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(saveNow, 300);
}
function saveNow() {
  saveTimer = null;
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ savedAt: Date.now(), rooms: [...rooms.values()] }));
    fs.renameSync(tmp, DATA_FILE); // 原子替換，避免寫到一半斷電
  } catch (e) { console.error('儲存失敗', e.message); }
}

// ───────── 即時連線 ─────────
// clients: code -> Set<{res, role, playerId, lite}>
const clients = new Map();
function onlineMap(code) {
  const m = new Map();
  for (const c of clients.get(code) || []) if (c.playerId) m.set(c.playerId, (m.get(c.playerId) || 0) + 1);
  return m;
}

function viewFor(room, c, om) {
  if (c.role === 'host') return game.hostView(room, om);
  if (c.role === 'projector') return game.projectorView(room, om);
  const p = room.players[c.playerId];
  return p ? game.playerView(room, p, om) : null;
}

const pendingBroadcast = new Set();
function broadcast(code) {
  if (pendingBroadcast.has(code)) return;
  pendingBroadcast.add(code);
  setTimeout(() => {
    pendingBroadcast.delete(code);
    const room = rooms.get(code);
    if (!room) return;
    const om = onlineMap(code);
    for (const c of clients.get(code) || []) {
      const v = viewFor(room, c, om);
      if (v) sseSend(c.res, 'state', v);
    }
  }, 40); // 合併同一瞬間的多次變更
}
function sseSend(res, event, data) {
  try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch { /* 已斷線 */ }
}

// 位置同步（只是好玩，不影響任何進度）
const posDirty = new Set();
setInterval(() => {
  for (const code of posDirty) {
    const room = rooms.get(code);
    if (!room) continue;
    const om = onlineMap(code);
    const list = Object.values(room.players).filter((p) => om.get(p.id)).map((p) => [p.id, Math.round(p.x), Math.round(p.y)]);
    for (const c of clients.get(code) || []) if (!c.lite) sseSend(c.res, 'pos', list);
  }
  posDirty.clear();
}, 250);

setInterval(() => {
  for (const set of clients.values()) for (const c of set) { try { c.res.write(': ping\n\n'); } catch { } }
}, 20000);

// 清除過期房間
setInterval(() => {
  const cutoff = Date.now() - ROOM_TTL_H * 3600e3;
  let n = 0;
  for (const [code, r] of rooms) if (r.lastActivity < cutoff && !(clients.get(code) || new Set()).size) { rooms.delete(code); n++; }
  if (n) scheduleSave();
}, 10 * 60e3);

// ───────── 工具 ─────────
function send(res, status, obj, headers = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 32 * 1024) { reject(new game.GameError('資料太大', 413)); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new game.GameError('資料格式不正確')); }
    });
    req.on('error', reject);
  });
}
const safeEq = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length &&
  crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

function getRoom(code) {
  const r = rooms.get(String(code || '').toUpperCase());
  if (!r) throw new game.GameError('找不到這個房間，請確認加入碼。', 404);
  return r;
}
// ───────── 教師工作階段 ─────────
// 瀏覽器只拿到 HttpOnly Cookie（JavaScript 讀不到、不出現在網址）；伺服器只存它的雜湊。
const sha = (x) => crypto.createHash('sha256').update(String(x)).digest('hex');
function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) { const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); }
  return out;
}
const sidOf = (req) => { const v = cookies(req)[COOKIE]; return /^[A-Za-z0-9_-]{30,80}$/.test(v || '') ? v : null; };
function setSidCookie(res, sid, maxAge = 3 * 86400) {
  res.setHeader('Set-Cookie', `${COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${SECURE_COOKIE ? '; Secure' : ''}`);
}
function hostsRoom(req, room) {
  const sid = sidOf(req);
  return !!sid && (room.hostSessions || []).includes(sha(sid));
}
function teacherRooms(req) {
  const sid = sidOf(req); if (!sid) return [];
  const h = sha(sid);
  return [...rooms.values()].filter((r) => r.mode === 'live' && (r.hostSessions || []).includes(h));
}
function grantHost(req, res, room) {
  let sid = sidOf(req);
  if (!sid) sid = crypto.randomBytes(32).toString('base64url');
  room.hostSessions = [...new Set([...(room.hostSessions || []), sha(sid)])].slice(-8);
  setSidCookie(res, sid);
}
function authHost(req, room) {
  if (!hostsRoom(req, room)) throw new game.GameError('此功能提供教師使用。請從教師入口登入這個房間。', 403);
}
// Cookie 驗證的寫入請求必須是 JSON（擋掉跨站表單送出）
function requireJson(req) {
  if (!/^application\/json/i.test(req.headers['content-type'] || '')) throw new game.GameError('請求格式不正確', 415);
}
function authPlayer(room, playerId, token) {
  const p = room.players[playerId];
  if (!p || !safeEq(token, p.token)) throw new game.GameError('身分已失效，請重新加入。', 401);
  return p;
}
function touch(room) { room.lastActivity = Date.now(); scheduleSave(); broadcast(room.code); }

function newCode(mode) {
  for (let i = 0; i < 200; i++) {
    const code = mode === 'practice'
      ? 'T' + crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6)
      : String(1000 + crypto.randomInt(9000));
    if (!rooms.has(code)) return code;
  }
  throw new game.GameError('房間已滿，請稍後再試。', 503);
}

// 簡易節流：每位玩家每 10 秒最多 20 次交旗
const rate = new Map();
function rateLimit(key, max = 20, windowMs = 10000) {
  const t = Date.now();
  const arr = (rate.get(key) || []).filter((x) => t - x < windowMs);
  if (arr.length >= max) throw new game.GameError('送出太快了，請稍等幾秒。', 429);
  arr.push(t); rate.set(key, arr);
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  return out;
}

// ───────── 靜態檔案 ─────────
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};
function sendFile(res, file, cache) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('找不到頁面'); }
    const ext = path.extname(file);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': cache || (ext === '.png' ? 'public, max-age=3600' : 'no-cache'),
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin'
    });
    fs.createReadStream(file).pipe(res);
  });
}
function teacherOnlyPage(res) {
  res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(`<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>此頁提供教師使用</title><link rel="stylesheet" href="/css/style.css"></head>
<body><main class="gate card stack"><h1>此頁提供教師使用</h1><p>請返回學生入口，輸入老師給的房間加入碼。</p><p><a class="btn primary big" href="/">返回學生入口</a></p><p class="muted">老師請從 <a href="/teacher">教師專用入口</a> 建立或恢復房間後再開啟。</p></main></body></html>`);
}
// 舊網址改到新位置
const LEGACY = { '/teacher.html': '/teacher', '/report.html': '/teacher/report', '/guide.html': '/teacher/guide', '/projector.html': '/teacher/projector', '/cheatsheet.html': '/teacher/guide' };
function serveStatic(req, res, url) {
  let pathname = url.pathname;
  if (LEGACY[pathname]) { res.writeHead(302, { Location: LEGACY[pathname] + url.search }); return res.end(); }
  if (pathname === '/play') pathname = '/play.html';
  // 教師端：/teacher 是入口（未登入看到建立／恢復房間）；其餘教師頁面與程式需要教師工作階段
  if (pathname === '/teacher' || pathname === '/teacher/') return sendFile(res, path.join(TEACHER_DIR, 'index.html'), 'no-store');
  if (pathname.startsWith('/teacher/')) {
    const ok = teacherRooms(req).length > 0;
    if (pathname === '/teacher/js/entry.js') return sendFile(res, path.join(TEACHER_DIR, 'js/entry.js'), 'no-store');
    if (!ok) return teacherOnlyPage(res);
    let rel = decodeURIComponent(pathname.slice('/teacher/'.length));
    if (!path.extname(rel)) rel += '.html';
    const file = path.normalize(path.join(TEACHER_DIR, rel));
    if (!file.startsWith(TEACHER_DIR + path.sep)) { res.writeHead(403); return res.end(); }
    return sendFile(res, file, 'no-store');
  }
  if (pathname === '/') pathname = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(pathname)));
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  sendFile(res, file);
}

// ───────── 路由 ─────────
async function handleApi(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]
  const q = Object.fromEntries(url.searchParams);

  // SSE
  if (parts[1] === 'events' && req.method === 'GET') {
    const room = getRoom(q.code);
    const role = q.role;
    let playerId = null;
    if (role === 'host' || role === 'projector') authHost(req, room);
    else if (role === 'player') playerId = authPlayer(room, q.pid, q.token).id;
    else throw new game.GameError('角色不正確');
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store',
      Connection: 'keep-alive', 'X-Accel-Buffering': 'no'
    });
    res.write('retry: 2000\n\n');
    const c = { res, role, playerId, lite: q.lite === '1' };
    if (!clients.has(room.code)) clients.set(room.code, new Set());
    clients.get(room.code).add(c);
    const v = viewFor(room, c, onlineMap(room.code));
    if (v) sseSend(res, 'state', v);
    broadcast(room.code); // 在線狀態更新
    req.on('close', () => {
      clients.get(room.code)?.delete(c);
      broadcast(room.code);
    });
    return;
  }

  if (parts[1] === 'healthz') return send(res, 200, { ok: true, rooms: rooms.size });

  if (parts[1] === 'info' && req.method === 'GET') {
    return send(res, 200, { publicUrl: PUBLIC_URL || null, lan: lanAddresses().map((ip) => `http://${ip}:${PORT}`), port: PORT });
  }

  // 圖片：依小組進度授權，只發給被分配到該題組的玩家
  if (parts[1] === 'img' && req.method === 'GET') {
    const room = getRoom(q.code);
    const p = authPlayer(room, q.pid, q.token);
    const g = game.groupOf(room, p);
    if (!g) throw new game.GameError('還沒有小組', 403);
    const v = game.variantOf(g);
    const kind = parts[2];
    const reachedH = g.evidence.includes('art') && game.isOpen(room, 'H');
    let file;
    if (kind === 'archive') {
      if (!reachedH) throw new game.GameError('還沒取得作品名。', 403);
      const name = String(q.name || '');
      if (name === v.art) file = `${v.id}-archive.png`;
      else if (['STAR', 'MOON'].includes(name)) file = `decoy-${name}.png`;
      else throw new game.GameError('背包裡沒有這張圖', 404);
    } else if (kind === 'v1' || kind === 'v2') {
      if (!reachedH) throw new game.GameError('還沒到藝廊。', 403);
      file = `${v.id}-${kind}.png`;
    } else throw new game.GameError('找不到圖片', 404);
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=3600' });
    return fs.createReadStream(path.join(PRIVATE_ASSETS, file)).on('error', () => res.end()).pipe(res);
  }

  // 教師報告（教師工作階段）
  if (parts[1] === 'report' && req.method === 'GET') {
    const room = getRoom(q.code);
    authHost(req, room);
    return send(res, 200, game.report(room));
  }
  // 教師：目前這個瀏覽器主持的房間
  if (parts[1] === 'teacher' && parts[2] === 'rooms' && req.method === 'GET') {
    return send(res, 200, { needPasscode: !!TEACHER_PASSCODE, rooms: teacherRooms(req).map((r) => ({ code: r.code, createdAt: r.createdAt, players: Object.keys(r.players).length, seg: game.segTitle(r), ended: !!r.ended })) });
  }
  // 教師：顯示主持密鑰（換裝置恢復房間用）
  if (parts[1] === 'teacher' && parts[2] === 'key' && req.method === 'GET') {
    const room = getRoom(q.code); authHost(req, room);
    return send(res, 200, { key: room.hostToken });
  }

  if (req.method !== 'POST') throw new game.GameError('不支援的方法', 405);
  const body = await readBody(req);

  // 建立房間：正式房間只在教師入口建立，主持權限放在 HttpOnly Cookie；試玩房只回傳玩家身分
  if (parts[1] === 'rooms' && parts.length === 2) {
    const mode = body.mode === 'practice' ? 'practice' : 'live';
    if (mode === 'live') {
      requireJson(req);
      rateLimit('create:' + (req.socket.remoteAddress || ''), 10, 60000);
      if (TEACHER_PASSCODE && !safeEq(String(body.passcode || ''), TEACHER_PASSCODE)) throw new game.GameError('教師通行碼不正確。', 403);
    }
    const code = newCode(mode);
    const room = game.newRoom(code, mode);
    rooms.set(code, room);
    const out = { code, mode };
    if (mode === 'practice') {
      const nick = game.sanitizeNick(body.nickname) || '試玩者';
      const p = game.newPlayer(room, nick, body.avatar);
      out.player = { id: p.id, token: p.token };
    } else grantHost(req, res, room);
    touch(room);
    return send(res, 200, out);
  }

  // 教師：用房間加入碼＋主持密鑰恢復主持（換裝置時）
  if (parts[1] === 'teacher' && parts[2] === 'resume') {
    requireJson(req);
    rateLimit('resume:' + (req.socket.remoteAddress || ''), 8, 60000);
    const room = rooms.get(String(body.code || '').toUpperCase());
    if (!room || room.mode !== 'live' || !safeEq(String(body.key || '').trim(), room.hostToken)) throw new game.GameError('加入碼或主持密鑰不正確。', 403);
    grantHost(req, res, room); scheduleSave();
    return send(res, 200, { ok: true, code: room.code, msg: `已恢復房間 ${room.code} 的主持權限。` });
  }
  // 教師：登出（這台瀏覽器不再主持任何房間）
  if (parts[1] === 'teacher' && parts[2] === 'logout') {
    requireJson(req);
    const sid = sidOf(req);
    if (sid) { const hh = sha(sid); for (const r of rooms.values()) if (r.hostSessions) r.hostSessions = r.hostSessions.filter((x) => x !== hh); scheduleSave(); }
    setSidCookie(res, '', 0);
    return send(res, 200, { ok: true, msg: '已登出教師身分。' });
  }

  // 加入
  if (parts[1] === 'join') {
    const room = getRoom(body.code);
    if (room.mode === 'practice') throw new game.GameError('這是單人試玩房，無法加入。', 403);
    if (room.ended) throw new game.GameError('這堂課已經結束了。', 410);
    // 重新加入：憑可恢復的玩家身分領回原題
    if (body.pid && body.token) {
      const p = authPlayer(room, body.pid, body.token);
      return send(res, 200, { id: p.id, token: p.token, resumed: true, nickname: p.nickname });
    }
    const nick = game.sanitizeNick(body.nickname);
    if (!nick) throw new game.GameError('請輸入暱稱（最多 12 字）。');
    if (Object.keys(room.players).length >= 80) throw new game.GameError('房間人數已滿。', 409);
    rateLimit('join:' + (req.socket.remoteAddress || ''), 20, 10000);
    const p = game.newPlayer(room, nick, body.avatar);
    touch(room);
    return send(res, 200, { id: p.id, token: p.token, resumed: false, nickname: p.nickname });
  }

  // 教師動作
  if (parts[1] === 'host' && parts[2]) {
    requireJson(req);
    const room = getRoom(body.code);
    authHost(req, room);
    if (parts[2] === 'clear') {
      // 清除房間全部紀錄（不可復原）
      rooms.delete(room.code);
      for (const c of clients.get(room.code) || []) { sseSend(c.res, 'cleared', {}); try { c.res.end(); } catch { } }
      clients.delete(room.code); scheduleSave();
      return send(res, 200, { ok: true, msg: '房間與學習紀錄已清除' });
    }
    const r = game.hostAction(room, parts[2], body);
    touch(room);
    return send(res, 200, { ok: true, ...r });
  }

  // 觀光客動作
  if (parts[1] === 'player' && parts[2]) {
    const room = getRoom(body.code);
    const p = authPlayer(room, body.pid, body.token);
    const action = parts[2];
    if (action === 'move') {
      const x = Number(body.x), y = Number(body.y);
      if (Number.isFinite(x) && Number.isFinite(y)) { p.x = Math.max(0, Math.min(3000, x)); p.y = Math.max(0, Math.min(3000, y)); posDirty.add(room.code); }
      return send(res, 200, { ok: true });
    }
    if (action === 'avatar') {
      p.avatar = game.sanitizeAvatar(body.avatar);
      if (body.done) p.avatarDone = true;
      touch(room);
      return send(res, 200, { ok: true });
    }
    if (action === 'practice') {
      // 單人試玩：玩家自己推進段落（只限試玩房）
      if (room.mode !== 'practice') throw new game.GameError('此功能提供教師使用。', 403);
      const op = String(body.op || '');
      if (!['demo', 'start', 'next'].includes(op)) throw new game.GameError('未知的動作', 404);
      const r = game.hostAction(room, op, body);
      touch(room);
      return send(res, 200, { ok: true, ...r });
    }
    if (action === 'act' || action === 'hint') rateLimit(p.id, 60, 10000);
    const r = game.playerAction(room, p, action, body);
    touch(room);
    return send(res, 200, r);
  }

  throw new game.GameError('找不到 API', 404);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
    else if (req.method === 'GET' || req.method === 'HEAD') serveStatic(req, res, url);
    else { res.writeHead(405); res.end(); }
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) send(res, status, { ok: false, error: status === 500 ? '伺服器發生錯誤，請重試。' : e.message });
    else res.end();
  }
});

if (require.main === module) {
  loadRooms();
  server.listen(PORT, HOST, () => {
    console.log(`\n《色塊人城市・數位應變小隊》已啟動：http://localhost:${PORT}`);
    for (const u of lanAddresses()) console.log(`  校內其他裝置請用：http://${u}:${PORT}`);
    if (PUBLIC_URL) console.log(`  對外網址：${PUBLIC_URL}`);
    console.log('');
  });
  const shutdown = () => { saveNow(); process.exit(0); };
  process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
}

module.exports = { server, rooms, saveNow, loadRooms };
