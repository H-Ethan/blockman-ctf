// 自動驗收（後端＋同步＋權限）：對應《密室逃脫 CTF》規格的驗收條件
// 用法：npm test（自動在隨機埠啟動獨立伺服器與暫存資料檔）
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const LV = require('../server/levels.js');
const PG = require('../server/poster.js');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PORT = 3900 + Math.floor(Math.random() * 90);
const DATA = path.join(os.tmpdir(), `ctf3-test-${Date.now()}.json`);
const BASE = `http://127.0.0.1:${PORT}`;
let srv, passed = 0;
const ok = (n) => { passed++; console.log('  ✔', n); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function start() {
  return new Promise((res, rej) => {
    srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_FILE: DATA, PUBLIC_URL: '' } });
    srv.stdout.on('data', (d) => { if (String(d).includes('已啟動')) res(); });
    srv.stderr.on('data', (d) => process.stderr.write(d));
    srv.on('exit', (c) => rej(new Error('server exited ' + c)));
  });
}
async function stop() { srv.removeAllListeners('exit'); srv.kill('SIGTERM'); await new Promise((r) => srv.once('exit', r)); }
async function post(p, b, cookie, ctype = 'application/json') { const r = await fetch(BASE + p, { method: 'POST', headers: { 'content-type': ctype, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(b) }); const out = { status: r.status, ...(await r.json()) }; Object.defineProperty(out, 'setCookie', { value: r.headers.get('set-cookie') }); return out; }
const cookieOf = (r) => (r.setCookie || '').split(';')[0];
const get = (p, cookie) => fetch(BASE + p, { redirect: 'manual', headers: cookie ? { cookie } : {} });
function sse(q, cookie) {
  const ctl = new AbortController(); const c = { state: null, close: () => ctl.abort(), w: [], cleared: false };
  (async () => { try {
    const r = await fetch(`${BASE}/api/events?${new URLSearchParams(q)}`, { signal: ctl.signal, headers: cookie ? { cookie } : {} }); c.status = r.status;
    const dec = new TextDecoder(); let buf = '';
    for await (const ch of r.body) { buf += dec.decode(ch, { stream: true }); let i;
      while ((i = buf.indexOf('\n\n')) >= 0) { const b = buf.slice(0, i); buf = buf.slice(i + 2); const ev = /event: (.*)/.exec(b)?.[1], d = /data: (.*)/.exec(b)?.[1];
        if (ev === 'state') { c.state = JSON.parse(d); c.w = c.w.filter((f) => !f()); } if (ev === 'cleared') c.cleared = true; } }
  } catch { } })();
  c.until = (pred, ms = 4000) => new Promise((res, rej) => { if (c.state && pred(c.state)) return res(c.state); const t = setTimeout(() => rej(new Error('逾時：' + pred)), ms); c.w.push(() => { if (c.state && pred(c.state)) { clearTimeout(t); res(c.state); return true; } return false; }); });
  return c;
}
// 從海報 PNG 讀出某區域某通道的藏字（用和素材相同的點陣字比對）
function readPoster(png, slot) {
  const { w, rgb } = PG.decodePNG(png);
  const ch = { R: 0, G: 1, B: 2 }[slot.channel.key];
  const m = PG.textMask(slot.answer, slot.region.c * PG.CW + PG.CW / 2, slot.region.r * PG.CH + PG.CH / 2, PG.CW - 56, 7);
  const [x0, y0, tw, th] = m.box; let bg = 0, n = 0, hit = 0, tot = 0;
  for (let y = y0; y < y0 + th; y++) for (let x = x0; x < x0 + tw; x++) if (!m.at(x, y)) { bg += rgb[(y * w + x) * 3 + ch]; n++; }
  bg /= n;
  for (let y = y0; y < y0 + th; y++) for (let x = x0; x < x0 + tw; x++) { if ((rgb[(y * w + x) * 3 + ch] > bg + 1.5) === m.at(x, y)) hit++; tot++; }
  return hit / tot;
}

async function main() {
  await start();
  console.log(`伺服器：${BASE}\n\n【題庫】`);
  // 3 人範例與規格完全一致
  const P = (L, n = 3) => LV.pieces('live', L, n);
  assert.deepEqual(P(1).zones[0].slots.map((s) => [s.card.cipher, s.answer]), [['Q1RG', 'CTF'], ['e0hFTA==', '{HEL'], ['TE99', 'LO}']]);
  assert.deepEqual(P(2).zones[0].slots.map((s) => [s.card.bits, s.answer]), [['01001101', 'M'], ['01000001', 'A'], ['01010000', 'P']]);
  assert.deepEqual(P(3).zones[0].slots.map((s) => [s.card.morse, s.answer]), [['-', 'T'], ['....', 'H'], ['.-. / . / .', 'REE']]);
  assert.deepEqual(P(3).zones[1].slots.map((s) => [s.card.cipher, s.answer]), [['R', 'O'], ['S', 'P'], ['HQ', 'EN']]);
  assert.deepEqual(P(4).zones[0].slots.map((s) => [s.answer, s.region.name, s.channel.key]), [['CHECK', '左上區域', 'R'], ['SOURCE', '中央畫框', 'G'], ['FIRST', '右下區域', 'B']]);
  // 2–8 人：每關每區合併正確、編號唯一、片段不空（levels.js 載入時也會自我驗證）
  for (let n = 2; n <= 8; n++) for (const L of [1, 2, 3, 4]) for (const z of P(L, n).zones) {
    assert.equal(z.slots.length, n); assert.equal(z.slots.map((s) => s.answer).join('').replace(/ /g, ''), z.show.replace(/ /g, ''));
    assert.deepEqual(z.slots.map((s) => s.no), [...Array(n)].map((_, i) => i + 1)); assert.ok(z.slots.every((s) => s.answer.trim()));
    if (L === 4) { const png = PG.poster('live', n); for (const s of z.slots) assert.ok(readPoster(png, s) > 0.99, `n${n} ${s.answer}`); }
  }
  // 示範題不與正式題重複
  assert.ok(!P(2).zones[0].slots.some((s) => s.card.bits === '01000010'));
  assert.ok(!P(1).zones[0].slots.some((s) => s.card.cipher === 'Q0s='));
  ok('3 人範例與規格一致；2–8 人每關切片合併正確、編號唯一、無空段；海報每個區域的藏字可從指定通道讀出；示範題不重複');

  console.log('\n【加入、編號、卡片】');
  const room = await post('/api/rooms', { mode: 'live' });
  const TC = cookieOf(room); assert.ok(/HttpOnly/.test(room.setCookie) && TC); assert.equal(room.hostToken, undefined);
  const H = (a, b = {}) => post('/api/host/' + a, { code: room.code, ...b }, TC);
  await H('regroup', { size: 3 });
  const host = sse({ code: room.code, role: 'host' }, TC);
  const proj = sse({ code: room.code, role: 'projector' }, TC);
  const J = [];
  for (const n of ['阿明', '小華', '美美']) J.push(await post('/api/join', { code: room.code, nickname: n }));
  const C = J.map((j) => sse({ code: room.code, role: 'player', pid: j.id, token: j.token }));
  const A = (i, op, b = {}) => post('/api/player/' + op, { code: room.code, pid: J[i].id, token: J[i].token, ...b });
  const st0 = await C[0].until((s) => s.team?.members.length === 3);
  assert.deepEqual(st0.team.members.map((m) => [m.n, m.no]), [['阿明', 1], ['小華', 2], ['美美', 3]]);
  assert.equal((await A(0, 'mini')).status, 409); // 關卡還沒開始
  await H('next'); await H('start');
  let v0 = await C[0].until((s) => s.level?.L === 1);
  assert.ok(v0.level.cards[0].locked && !v0.level.cards[0].items, '小遊戲前看不到卡');
  assert.equal((await A(0, 'place', { zone: 'main', slot: 1, value: 'CTF' })).status, 409);
  await A(0, 'mini', { mode: 'normal', tries: 3 }); await A(1, 'mini', { mode: 'assist', tries: 1 }); await A(2, 'mini', { mode: 'slow', tries: 2 });
  const cards = await Promise.all(C.map((c) => c.until((s) => s.level?.cards[0]?.items)));
  assert.deepEqual(cards.map((s) => s.level.cards[0].items[0].cipher), ['Q1RG', 'e0hFTA==', 'TE99']);
  assert.ok(!JSON.stringify(cards[0]).includes('e0hFTA==') && !JSON.stringify(cards[0]).includes('{HEL'), '看不到別人的密文或答案');
  ok('三位玩家依加入順序拿到固定編號 1、2、3；先完成小遊戲才看得到個人卡；每人卡片不同，看不到別人的密文；輔助／慢速模式一樣能領卡');

  console.log('\n【第一關：Base64 黑板】');
  let r = await A(0, 'place', { zone: 'main', slot: 2, value: 'CTF' }); assert.equal(r.status, 200); assert.equal(r.ok, false); assert.match(r.msg, /編號/);
  r = await A(1, 'place', { zone: 'main', slot: 1, value: '{HEL' }); // 兩人放反
  r = await A(2, 'place', { zone: 'main', slot: 3, value: 'LO}' });
  let s1 = await C[0].until((s) => s.level.zones[0].band === 'order');
  assert.equal(s1.level.zones[0].reveal, null); assert.equal(s1.level.open, false);
  assert.equal(s1.level.zones[0].slots[0].v, null, '隊友看不到別人放的內容'); assert.equal(s1.level.zones[0].slots[0].status, 'check');
  r = await A(0, 'place', { zone: 'main', slot: 1, value: 'CTF' }); assert.equal((await A(1, 'place', { zone: 'main', slot: 1, value: 'x' })).status, 409, '別人的格子不能覆蓋');
  r = await A(1, 'place', { zone: 'main', slot: 2, value: '{HEX' }); assert.equal(r.ok, false);
  s1 = await C[0].until((s) => s.level.zones[0].band === 'check');
  assert.equal(s1.level.open, false, '錯誤提交不能開門');
  await A(1, 'place', { zone: 'main', slot: 2, value: '{HEL' }); await A(1, 'place', { zone: 'main', slot: 2, value: '{HEL' }); // 重複提交
  s1 = await C[2].until((s) => s.level.zones[0].solved);
  assert.equal(s1.level.zones[0].reveal, 'CTF{HELLO}'); assert.equal(s1.level.open, false, '還要說出依據');
  r = await A(0, 'basis', { choice: 'guess' }); assert.equal(r.ok, false);
  for (const i of [0, 1, 2]) await A(i, 'basis', { choice: 'right' });
  const op = await Promise.all(C.map((c) => c.until((s) => s.level.open)));
  assert.ok(op.every((s) => s.team.doors[0].open && s.level.principle));
  const hv = await host.until((s) => s.hostTeams[0].open);
  assert.equal(hv.hostTeams[0].alloc[0].slots[1].board.v, '{HEL');
  const doorNonce = op[0].level.doorNonce;
  ok('錯位顯示「順序不一致」、錯誤不開門；隊友只看到「待確認」；重複提交不多算；全部正確才拼出 CTF{HELLO}；說出依據後全隊同步開門');

  console.log('\n【斷線重連】');
  C[1].close(); const C1b = sse({ code: room.code, role: 'player', pid: J[1].id, token: J[1].token });
  const re = await C1b.until((s) => s.level);
  assert.equal(re.me.no, 2); assert.equal(re.level.cards[0].items[0].cipher, 'e0hFTA=='); assert.equal(re.level.doorNonce, doorNonce);
  const rj = await post('/api/join', { code: room.code, pid: J[1].id, token: J[1].token }); assert.ok(rj.resumed);
  C[1] = C1b;
  ok('重新連線後編號、密文卡、小遊戲狀態與黑板一致');

  console.log('\n【第二關：二進位＋ASCII】');
  await H('next'); await H('start');
  await C[0].until((s) => s.level?.L === 2);
  for (const i of [0, 1, 2]) await A(i, 'mini', { mode: 'normal' });
  const bits = (await C[0].until((s) => s.level.cards[0].items)).level.cards[0].items[0].bits; assert.equal(bits, '01001101');
  await A(0, 'tool', { what: 'lamps', bits: '01001101' });
  r = await A(0, 'tool', { what: 'sum', value: 76 }); assert.equal(r.ok, false); assert.match(r.msg, /位值/);
  r = await A(0, 'tool', { what: 'sum', value: 77 }); assert.equal(r.ok, true);
  await A(0, 'tool', { what: 'ascii', ch: 'M' });
  await A(0, 'place', { zone: 'main', slot: 1, value: 'M' }); await A(1, 'place', { zone: 'main', slot: 2, value: '01000001' }); await A(2, 'place', { zone: 'main', slot: 3, value: 'p' });
  const s2 = await C[0].until((s) => s.level.zones[0].solved); assert.equal(s2.level.zones[0].reveal, 'MAP');
  for (const i of [0, 1, 2]) await A(i, 'basis', { choice: 'right' });
  await C[0].until((s) => s.level.open);
  ok('逐位點亮燈板、位值加總（錯誤提示位值）、ASCII 查表；字母或完整二進位都可提交；拼成 MAP');

  console.log('\n【第三關：摩斯＋凱薩】');
  await H('next'); await H('start'); await C[0].until((s) => s.level?.L === 3);
  for (const i of [0, 1, 2]) await A(i, 'mini', { mode: 'slow' });
  let s3 = await C[2].until((s) => s.level.cards[0].items);
  assert.equal(s3.level.cards[0].items.length, 1, '凱薩片段在摩斯完成前不發'); assert.equal(s3.level.cards[0].items[0].morse, '.-. / . / .');
  assert.equal((await A(0, 'place', { zone: 'caesar', slot: 1, value: 'O' })).status, 409);
  await A(0, 'place', { zone: 'morse', slot: 1, value: 'T' }); await A(1, 'place', { zone: 'morse', slot: 2, value: 'H' }); await A(2, 'place', { zone: 'morse', slot: 3, value: 'REE' });
  s3 = await C[2].until((s) => s.level.zones[0].solved && s.level.cards[0].items.length === 2);
  assert.equal(s3.level.zones[0].reveal, 'THREE'); assert.equal(s3.level.cards[0].items[1].cipher, 'HQ');
  await A(2, 'tool', { what: 'wheel', shift: 3, dir: 'back' }); await A(2, 'tool', { what: 'caesar', text: 'EN' });
  await A(0, 'place', { zone: 'caesar', slot: 1, value: 'O' }); await A(1, 'place', { zone: 'caesar', slot: 2, value: 'P' });
  r = await A(2, 'place', { zone: 'caesar', slot: 3, value: 'KT' }); assert.equal(r.ok, false); // 往前轉的錯誤
  await A(2, 'place', { zone: 'caesar', slot: 3, value: 'EN' });
  s3 = await C[0].until((s) => s.level.zones[1].solved); assert.equal(s3.level.zones[1].reveal, 'OPEN');
  for (const i of [0, 1, 2]) await A(i, 'basis', { choice: 'right' });
  await C[0].until((s) => s.level.open);
  ok('摩斯片段組出 THREE 後才發凱薩片段；往回 3 格解出 OPEN；兩區黑板分開');

  console.log('\n【第四關：隱寫術＋出口】');
  await H('next');
  assert.equal((await get(`/api/img/poster?code=${room.code}&pid=${J[0].id}&token=${J[0].token}`)).status, 403, '開始前拿不到海報');
  await H('start'); await C[0].until((s) => s.level?.L === 4);
  assert.equal((await get(`/api/img/poster?code=${room.code}&pid=${J[0].id}&token=${J[0].token}`)).status, 403, '領卡前拿不到海報');
  for (const i of [0, 1, 2]) await A(i, 'mini', { mode: 'assist' });
  const png = Buffer.from(await (await get(`/api/img/poster?code=${room.code}&pid=${J[0].id}&token=${J[0].token}`)).arrayBuffer());
  const slots4 = P(4).zones[0].slots; for (const s of slots4) assert.ok(readPoster(png, s) > 0.99);
  r = await A(1, 'tool', { what: 'view', text: true, region: 'mc', channel: 'R', contrast: 20 }); assert.match(r.read, /雜點/);
  r = await A(1, 'tool', { what: 'view', text: true, region: 'mc', channel: 'G', contrast: 5 }); assert.match(r.read, /對比還不夠/);
  r = await A(1, 'tool', { what: 'view', text: true, region: 'mc', channel: 'G', contrast: 20 }); assert.match(r.read, /S O U R C E/);
  await A(0, 'place', { zone: 'main', slot: 1, value: 'check' }); await A(1, 'place', { zone: 'main', slot: 2, value: 'SOURCE' }); await A(2, 'place', { zone: 'main', slot: 3, value: 'FIRST' });
  let s4 = await C[0].until((s) => s.level.zones[0].solved && s.level.publish.ready); assert.equal(s4.level.zones[0].reveal, 'CHECK SOURCE FIRST');
  for (const i of [0, 1, 2]) await A(i, 'basis', { choice: 'right' });
  s4 = await C[0].until((s) => s.level.cond.basis.done === 3); assert.equal(s4.level.open, false, '還要修正發布排程');
  r = await A(0, 'publish', { queue: ['V2'], choice: 'blame' }); assert.match(r.msg, /不能證明是誰修改排程/);
  r = await A(0, 'publish', { queue: ['V1', 'V2'], choice: 'ask' }); assert.equal(r.ok, false);
  r = await A(0, 'publish', { queue: ['V2'], choice: 'ask' }); assert.equal(r.ok, true);
  const ex = await C[2].until((s) => s.exit);
  assert.equal(ex.exit.rows[3].mine[0].answer, 'FIRST'); assert.equal(ex.exit.no, 3);
  await A(0, 'exit', { q1: '黑板編號', q2: '字母輪方向', q3: '先從原本的官網查證', via: 'text' });
  await A(1, 'exit', { q1: '解碼器', q2: '對比', q3: '先問作者', anonymous: true });
  ok('海報只發給已領卡的玩家；三個區域各自的通道可讀出 CHECK／SOURCE／FIRST；文字探索模式等效；指認修改者會被提醒；發布檢查完成後逃出並領到調查員卡；出口回饋可具名或匿名');

  console.log('\n【投影與報告】');
  const pv = await proj.until((s) => s.teams[0]?.escaped);
  const pjs = JSON.stringify(pv);
  for (const secret of ['Q1RG', 'e0hFTA==', 'CTF{HELLO}', 'CHECK', '字母輪方向', '阿明']) assert.ok(!pjs.includes(secret), '投影外洩：' + secret);
  const rep = await (await get(`/api/report?code=${room.code}`, TC)).json();
  const am = rep.students.find((x) => x.name === '阿明');
  assert.equal(am.levels[0].mini.mode, 'normal'); assert.equal(rep.students.find((x) => x.name === '小華').levels[0].mini.mode, 'assist');
  assert.ok(am.levels[0].followUp, '依據第一次答錯 → 教師可追問');
  assert.ok(am.levels[1].steps.find((x) => x.k === 'sum').ok);
  assert.equal(am.exit.q3, '先從原本的官網查證'); assert.equal(rep.anonFeedback[0].q2, '對比');
  assert.ok(!JSON.stringify(rep.students).includes('先問作者'), '匿名回饋不連到學生');
  assert.ok(rep.teams[0].escaped); assert.equal(rep.stepRates.length, 4);
  ok('投影只有彙總，沒有答案、密文、暱稱或文字；報告含小遊戲模式、中間步驟、教師可追問、出口回應；匿名回饋與學生分開');

  console.log('\n【教師介入：缺席、斷線、重新分配】');
  const r2 = await post('/api/rooms', { mode: 'live' }); const T2 = cookieOf(r2);
  const H2 = (a, b = {}) => post('/api/host/' + a, { code: r2.code, ...b }, T2);
  await H2('regroup', { size: 4 });
  const K2 = []; for (const n of ['甲', '乙', '丙', '丁']) K2.push(await post('/api/join', { code: r2.code, nickname: n }));
  const A2 = (i, op, b = {}) => post('/api/player/' + op, { code: r2.code, pid: K2[i].id, token: K2[i].token, ...b });
  await H2('setActive', { pid: K2[3].id, on: false }); // 丁缺席：開始前移出名單
  const h2 = sse({ code: r2.code, role: 'host' }, T2);
  await H2('next'); await H2('start');
  let hv2 = await h2.until((s) => s.hostTeams[0].alloc);
  assert.equal(hv2.hostTeams[0].alloc[0].slots.length, 3, '有效名單 3 人 → 3 片');
  await A2(0, 'mini'); await A2(1, 'mini');
  await H2('transfer', { gid: hv2.hostTeams[0].id, no: 3, to: K2[0].id }); // 丙的裝置壞了：卡交給甲代管
  const c2 = sse({ code: r2.code, role: 'player', pid: K2[0].id, token: K2[0].token });
  const held = await c2.until((s) => s.level?.cards.length === 2 && s.level.cards[1].items);
  assert.equal(held.level.cards[1].no, 3);
  const p3 = LV.pieces('live', 1, 3).zones[0].slots;
  await A2(0, 'place', { zone: 'main', slot: 1, value: p3[0].answer, no: 1 }); await A2(0, 'place', { zone: 'main', slot: 3, value: p3[2].answer, no: 3 }); await A2(1, 'place', { zone: 'main', slot: 2, value: p3[1].answer });
  await A2(0, 'basis', { choice: 'right' }); await A2(1, 'basis', { choice: 'right' });
  await H2('oral', { pid: K2[2].id });
  await c2.until((s) => s.level.open);
  await H2('next'); await H2('setActive', { pid: K2[3].id, on: true });
  const pre = await H2('realloc', { gid: hv2.hostTeams[0].id }); assert.equal(pre.preview.length, 4);
  await H2('realloc', { gid: hv2.hostTeams[0].id, confirm: true }); await H2('start');
  hv2 = await h2.until((s) => s.hostTeams[0].level === 2 && s.hostTeams[0].alloc?.[0].slots.length === 4);
  const tp = await H2('pass', { gid: hv2.hostTeams[0].id, no: 4 }); assert.ok(tp.ok);
  const fa = await H2('assistOpen', { gid: hv2.hostTeams[0].id }); assert.ok(fa.ok);
  const rp2 = await (await get(`/api/report?code=${r2.code}`, T2)).json();
  assert.ok(rp2.teams[0].levels[1].assisted);
  ok('開始前調整有效名單（3 人 → 3 片）；代管卡片可替隊友放格子；口頭確認依據；新編號表預覽後重新分配；備援卡與協助開門都會標記在報告');

  console.log('\n【暫停、2 人與 6 人隊伍】');
  await H('pause', { on: true }); assert.notEqual((await A(0, 'hint')).status, 423); assert.equal((await A(0, 'place', { zone: 'main', slot: 1, value: 'x' })).status, 423); await H('pause', { on: false });
  for (const n of [2, 6]) {
    const rr = await post('/api/rooms', { mode: 'live' }); const TT = cookieOf(rr);
    await post('/api/host/regroup', { code: rr.code, size: n }, TT);
    const ps = []; for (let i = 0; i < n; i++) ps.push(await post('/api/join', { code: rr.code, nickname: '隊員' + i }));
    await post('/api/host/next', { code: rr.code }, TT); await post('/api/host/start', { code: rr.code }, TT);
    const sl = LV.pieces('live', 1, n).zones[0].slots;
    for (let i = 0; i < n; i++) { const B = { code: rr.code, pid: ps[i].id, token: ps[i].token }; await post('/api/player/mini', B); await post('/api/player/place', { ...B, zone: 'main', slot: i + 1, value: sl[i].answer }); await post('/api/player/basis', { ...B, choice: 'right' }); }
    const cc = sse({ code: rr.code, role: 'player', pid: ps[0].id, token: ps[0].token });
    const sv = await cc.until((s) => s.level?.open); assert.equal(sv.level.zones[0].reveal, 'CTF{HELLO}'); assert.equal(sv.level.n, n); cc.close();
  }
  ok('暫停時學生不能操作（提示仍可看）；2 人、6 人隊伍都能切片並開門');

  console.log('\n【單人試玩】');
  const pr = await post('/api/rooms', { mode: 'practice', nickname: '試' });
  assert.equal(pr.players.length, 3); assert.ok(!pr.setCookie);
  assert.equal((await post('/api/join', { code: pr.code, nickname: 'x' })).status, 403);
  const PB = (i) => ({ code: pr.code, pid: pr.players[i].id, token: pr.players[i].token });
  await post('/api/player/practice', { ...PB(0), op: 'next' }); await post('/api/player/practice', { ...PB(0), op: 'start' });
  await post('/api/player/mini', PB(1));
  const pc = sse({ code: pr.code, role: 'player', pid: pr.players[1].id, token: pr.players[1].token });
  const ps1 = await pc.until((s) => s.level?.cards[0].items);
  assert.notEqual(ps1.level.cards[0].items[0].cipher, 'e0hFTA==', '試玩使用獨立測試資料'); pc.close();
  assert.equal((await post('/api/player/practice', { code: room.code, pid: J[0].id, token: J[0].token, op: 'next' })).status, 403);
  ok('試玩房一台裝置有三位隊員（可切換視角）、獨立測試資料、他人不能加入；正式房間的學生不能自己推進');

  console.log('\n【權限分離】');
  assert.equal((await post('/api/host/next', { code: room.code, pid: J[0].id, token: J[0].token })).status, 403);
  assert.equal((await post('/api/host/next', { code: room.code }, TC, 'text/plain')).status, 415);
  for (const u of ['/teacher/report?room=' + room.code, '/teacher/guide', '/teacher/projector?room=' + room.code, '/teacher/js/console.js', '/teacher/js/report.js', '/report.html?demo=1']) {
    const g = await get(u); if (g.status === 302) continue; assert.equal(g.status, 403, u); assert.match(await g.text(), /此頁提供教師使用/);
  }
  assert.equal((await get('/teacher/guide', TC)).status, 200);
  assert.equal((await get(`/api/report?code=${room.code}`)).status, 403);
  assert.equal((await get(`/api/img/poster?code=${room.code}&gid=g1`)).status, 403);
  const noProj = sse({ code: room.code, role: 'projector' }); await sleep(300); assert.equal(noProj.status, 403); noProj.close();
  for (const f of ['index.html', 'play.html', 'js/play.js', 'js/tools.js', 'js/minigames.js', 'js/common.js']) {
    const t = fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
    assert.ok(!/teacher\/report|teacher\/guide|\/api\/host\/|CTF\{HELLO\}|CHECK SOURCE|THREE|OPEN|MAP\b/.test(t), f);
  }
  ok('學生身分不能主持；教師頁面、報告、投影、教師海報預覽都要教師 Cookie；學生端檔案不含答案或教師連結');

  console.log('\n【重啟保留與清除】');
  await stop(); await start();
  const after = sse({ code: room.code, role: 'player', pid: J[2].id, token: J[2].token });
  const sa = await after.until((s) => s.exit); assert.equal(sa.me.no, 3); after.close();
  const cl = await post('/api/host/clear', { code: room.code }, TC); assert.ok(cl.ok);
  assert.equal((await post('/api/join', { code: room.code, nickname: 'z' })).status, 404);
  ok('伺服器重啟後房間、編號、進度都在；清除房間後資料刪除');

  for (const c of [...C, host, proj, h2, c2]) c.close();
  await stop();
  console.log(`\n全部通過：${passed} 項`);
}
main().catch(async (e) => { console.error('\n✘ 失敗：', e); try { await stop(); } catch { } process.exit(1); });
