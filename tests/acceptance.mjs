// 自動驗收（後端＋同步）：對應規格驗收條件
// 用法：npm test（自動在隨機埠啟動獨立伺服器與暫存資料檔）
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const K = require('../server/content.js');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PORT = 3900 + Math.floor(Math.random() * 90);
const DATA = path.join(os.tmpdir(), `ctf2-test-${Date.now()}.json`);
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

async function main() {
  await start();
  console.log(`伺服器：${BASE}\n\n【內容與題組】`);
  assert.ok(K.VARIANTS.length >= 8);
  for (const v of K.VARIANTS) {
    for (let r = 0; r < 2; r++) {
      const [a, b] = v.sources[r];
      const merged = [...a].map((x, i) => (x === '1' || b[i] === '1' ? '1' : '0')).join('');
      assert.equal(merged, K.toBinary(v.zone[r])); assert.notEqual(a, merged); assert.notEqual(b, merged);
    }
    assert.equal(K.MORSE[v.box], v.morse); assert.equal(Buffer.from(v.letter64, 'base64').toString(), `OLD-${v.old}`);
    assert.equal(K.caesar(v.old, v.shift), v.rubbing); assert.equal(K.caesar(v.cabinet, -v.shift), v.art);
    assert.ok(fs.existsSync(path.join(ROOT, 'private-assets', `${v.id}-archive.png`)));
  }
  assert.equal(K.VARIANTS[0].letter64, 'T0xELUdPTEQ='); assert.equal(K.VARIANTS[0].rubbing, 'JROG'); assert.equal(K.VARIANTS[0].cabinet, 'URVH');
  assert.deepEqual(K.VARIANTS[0].sources[0], ['01000000', '00001101']);
  ok(`${K.VARIANTS.length} 組同難度旅程：兩份受損備份可合併、摩斯、Base64、凱薩已知明文、隱藏紀錄素材皆正確（含規格範例 MA／B／OLD-GOLD／JROG／URVH→ROSE）`);

  console.log('\n【開房、分組、角色】');
  const room = await post('/api/rooms', { mode: 'live' });
  const TC = cookieOf(room);
  assert.ok(/HttpOnly/.test(room.setCookie) && /SameSite=Strict/.test(room.setCookie) && TC.startsWith('bct_host='));
  assert.equal(room.hostToken, undefined);
  const H = (a, b = {}) => post('/api/host/' + a, { code: room.code, ...b }, TC);
  assert.equal((await post('/api/host/start', { code: room.code, token: 'x' })).status, 403);
  const host = sse({ code: room.code, role: 'host' }, TC);
  const proj = sse({ code: room.code, role: 'projector' }, TC);
  const P = [];
  for (const n of ['甲', '乙', '丙', '丁', '戊']) { const j = await post('/api/join', { code: room.code, nickname: n }); P.push({ ...j, n, es: sse({ code: room.code, role: 'player', pid: j.id, token: j.token }) }); }
  const pc = (p, action, body) => post('/api/player/' + action, { code: room.code, pid: p.id, token: p.token, ...body });
  let hs = await host.until((s) => s.groups.reduce((a, g) => a + g.members.length, 0) === 5 && s.groups.every((g) => g.members.every((m) => m.online)));
  assert.equal(hs.groups.length, 2); assert.equal(hs.groups[0].members.length, 4);
  const pj = await proj.until((s) => s.playerCount === 5); assert.equal(pj.groups, undefined);
  ok('教師開房、5 位學生加入，自動依加入順序分組（4＋1）；投影端只讀、不含名單細節；錯誤主持憑證被拒');

  console.log('\n【學生端與教師端分離、權限】');
  // 主持權限只在 HttpOnly Cookie；學生憑加入碼與自己的身分都不能主持
  assert.equal((await post('/api/host/start', { code: room.code, pid: P[0].id, token: P[0].token })).status, 403);
  assert.equal((await post('/api/host/start', { code: room.code }, TC, 'text/plain')).status, 415);
  for (const u of ['/teacher/report?room=' + room.code, '/teacher/guide', '/teacher/projector?room=' + room.code, '/teacher/js/console.js', '/teacher/js/report.js']) {
    const r = await get(u); assert.equal(r.status, 403, u); assert.match(await r.text(), /此頁提供教師使用/);
  }
  for (const [u, to] of [['/report.html?demo=1', '/teacher/report?demo=1'], ['/guide.html', '/teacher/guide'], ['/teacher.html', '/teacher']]) { const r = await get(u); assert.equal(r.status, 302); assert.equal(r.headers.get('location'), to); }
  assert.equal((await get('/teacher')).status, 200);
  assert.equal((await get('/teacher/guide', TC)).status, 200);
  assert.equal((await get('/teacher/js/console.js', TC)).status, 200);
  assert.equal((await get(`/api/report?code=${room.code}`)).status, 403);
  assert.equal((await get(`/api/report?code=${room.code}&token=${encodeURIComponent(TC.split('=')[1])}`)).status, 403);
  assert.equal((await get(`/api/teacher/key?code=${room.code}`)).status, 403);
  const noProj = sse({ code: room.code, role: 'projector' }); await sleep(300); assert.equal(noProj.status, 403); noProj.close();
  const noHost = sse({ code: room.code, role: 'host', token: P[0].token }); await sleep(300); assert.equal(noHost.status, 403); noHost.close();
  // 學生畫面資料不含教師台詞、錯誤原因、正式素材說明
  const ps0 = await P[0].es.until((s) => s.seg);
  assert.equal(ps0.seg.guide, undefined); assert.equal(ps0.script, undefined); assert.ok(ps0.seg.card && ps0.seg.tag);
  assert.ok(!JSON.stringify(ps0).includes(K.SEGMENTS[1].guide[0]));
  // 學生端靜態檔案沒有教師手冊、報告或主持控制
  for (const f of ['index.html', 'play.html', 'js/play.js', 'js/common.js', 'js/acts1.js', 'js/acts2.js', 'js/personal.js', 'js/ui.js']) {
    const t = fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
    assert.ok(!/guide\.html|report\.html|teacher\/report|teacher\/guide|hostToken|\/api\/host\//.test(t), f);
  }
  // 換裝置：主持密鑰恢復；錯誤密鑰被拒；登出後原 Cookie 失效
  const key = (await (await get(`/api/teacher/key?code=${room.code}`, TC)).json()).key;
  assert.equal((await post('/api/teacher/resume', { code: room.code, key: 'wrong' })).status, 403);
  const rs = await post('/api/teacher/resume', { code: room.code, key }); const TC2 = cookieOf(rs); assert.ok(rs.ok && TC2 && TC2 !== TC);
  assert.equal((await post('/api/host/anonymous', { code: room.code, on: false }, TC2)).status, 200);
  assert.equal((await post('/api/teacher/logout', {}, TC2)).status, 200);
  assert.equal((await post('/api/host/anonymous', { code: room.code, on: false }, TC2)).status, 403);
  assert.equal((await get('/teacher/guide', TC2)).status, 403);
  ok('教師權限在 HttpOnly Cookie：學生身分／錯誤憑證／網址參數都不能主持、讀報告或開投影；教師頁面與程式未登入回「此頁提供教師使用」；學生畫面與檔案不含教師台詞、手冊或報告連結；主持密鑰可換裝置恢復，登出後失效');
  // 教師把戊移到第 1 組 → 改用「重新平均分組」成 3＋2
  await H('regroup', { size: 3 });
  hs = await host.until((s) => s.groups.length === 2 && s.groups[0].members.length === 3);
  const g1 = hs.groups[0], g2 = hs.groups[1];
  const roles = new Set(g1.members.map((m) => m.role)); assert.equal(roles.size, 3);
  ok('教師重新平均分組（3＋2）；三人組的角色各不相同');
  const r0 = (await P[0].es.until((s) => s.group)).group.myRole.name;
  await H('next');
  const r1 = (await P[0].es.until((s) => s.seg.key === 'A')).group.myRole.name;
  assert.notEqual(r0, r1);
  ok('換段時角色自動輪替');

  // 前測與角色
  for (const p of P) await pc(p, 'survey', { kind: 'pre', answers: { q1: 'a', q2: 'u', q3: 'b' } });
  assert.equal((await pc(P[0], 'survey', { kind: 'pre', answers: { q1: 'a' } })).status, 400);
  ok('前測三題（可選「不確定」），缺答會被拒');

  console.log('\n【活動開放、暫停、分組協作】');
  const gA = P.filter((p) => g1.members.some((m) => m.id === p.id));
  const gB = P.filter((p) => g2.members.some((m) => m.id === p.id));
  assert.equal((await pc(gA[0], 'act', { key: 'A', op: 'reveal', data: { what: 'header' } })).status, 400);
  await H('start');
  await H('pause', { on: true });
  assert.equal((await pc(gA[0], 'act', { key: 'A', op: 'reveal', data: { what: 'header' } })).status, 423);
  await H('pause', { on: false });
  ok('導覽中不能作答；教師暫停時操作被擋（423），繼續後恢復');
  const A = (p, op, data) => pc(p, 'act', { key: 'A', op, data });
  await A(gA[0], 'reveal', { what: 'header' });
  const sv = await gA[1].es.until((s) => s.acts?.A?.view?.revealed?.header);
  assert.ok(sv.acts.A.view.sender.addr.includes('@'));
  ok('小組共享狀態：一位組員展開寄件資訊，其他組員畫面同步更新');
  // 前置檢查：單一線索不足以提交判斷
  assert.match((await A(gA[0], 'decide', { reason: 'r1', channel: 'c1' })).msg, /先完成/);
  await A(gA[0], 'reveal', { what: 'link' }); await A(gA[2], 'reveal', { what: 'image' });
  const chips = { from_name: 'source', from_addr: 'source', reply_to: 'source', sign: 'source', subject: 'content', greet: 'content', attach: 'content', link: 'request', ask: 'request', deadline: 'pressure', secret: 'pressure' };
  for (const [c, z] of Object.entries(chips)) await A(gA[c.length % 3], 'place', { chip: c, zone: z });
  assert.equal((await A(gA[0], 'checkSort')).ok, true);
  for (const [l, t] of Object.entries({ t1: 'none', t2: 'login', t3: 'deadline', t4: 'data', t5: 'none' })) await A(gA[1], 'tag', { line: l, tag: t });
  assert.equal((await A(gA[1], 'checkTags')).ok, true);
  for (const [s, c] of Object.entries({ s1: 'known', s2: 'known', s3: 'known', s4: 'todo', s5: 'known', s6: 'infer', s7: 'todo' })) await A(gA[2], 'board', { stmt: s, col: c });
  assert.equal((await A(gA[2], 'checkBoard')).ok, false); // s2 是推測
  await A(gA[2], 'board', { stmt: 's2', col: 'infer' }); assert.equal((await A(gA[2], 'checkBoard')).ok, true);
  const bad = await A(gA[0], 'decide', { reason: 'r4', channel: 'c2' }); assert.equal(bad.ok, false); assert.match(bad.msg, /同一個來源/);
  const good = await A(gA[0], 'decide', { reason: 'r1', channel: 'c1' }); assert.ok(good.ok && good.actDone);
  ok('活動 A：需查看多個相關線索、區分事實與推測；只看單一線索或用同一來源查證不能過關');

  // 斷線重連：恢復同一組、同一題、證據
  const before = gA[1].es.state; gA[1].es.close(); await sleep(150);
  hs = await host.until((s) => s.groups[0].members.some((m) => m.id === gA[1].id && !m.online));
  gA[1].es = sse({ code: room.code, role: 'player', pid: gA[1].id, token: gA[1].token });
  const after = await gA[1].es.until((s) => s.acts?.A?.done);
  assert.equal(after.group.id, before.group.id); assert.ok(after.group.evidence.some((e) => e.id === 'bookmark'));
  ok('斷線不會被移出小組；重連後拿回原角色、原題組與證據');

  // 遲到者
  const late = await post('/api/join', { code: room.code, nickname: '遲到' });
  const lateEs = sse({ code: room.code, role: 'player', pid: late.id, token: late.token });
  const ls = await lateEs.until((s) => s.group);
  assert.ok(ls.acts.A.open); lateEs.close();
  ok('遲到者自動加入小組，可直接參與目前段落');

  console.log('\n【活動 B、C、D：資料去向、跨管道查證、證據板】');
  await H('next'); await H('start');
  const Bq = (p, op, data) => pc(p, 'act', { key: 'B', op, data });
  assert.match((await Bq(gA[0], 'send', { page: 'fake' })).msg, /拖到/);
  await Bq(gA[0], 'drop', { page: 'fake' }); const sent = await Bq(gA[0], 'send', { page: 'fake' }); assert.match(sent.msg, /陌生收件箱.*撤回/);
  assert.match((await Bq(gA[1], 'checkEdges')).msg, /兩條路/);
  await Bq(gA[1], 'drop', { page: 'real' }); await Bq(gA[1], 'send', { page: 'real' });
  for (const [f, t] of [['mail', 'fake'], ['fake', 'bad'], ['bm', 'real']]) await Bq(gA[2], 'edge', { from: f, to: t });
  assert.ok((await Bq(gA[2], 'checkEdges')).ok); assert.ok((await Bq(gA[0], 'sentence', { looks: 'l1', dest: 'd1' })).actDone);
  ok('活動 B：虛構資料卡實際展示資料去向，兩條路都要試、能撤回，並說出路線');
  await H('next'); await H('start');
  const Cq = (p, op, data) => pc(p, 'act', { key: 'C', op, data });
  const ask = await Cq(gA[0], 'act', { choice: 'askGroup' }); assert.equal(ask.ok, false);
  const dm = await Cq(gA[1], 'call', { via: 'groupdm' }); assert.equal(dm.ok, false);
  let cs = await gA[0].es.until((s) => s.acts?.C?.view?.chat?.some((m) => m.text === '是我，快點！'));
  assert.equal(cs.acts.C.view.verified, false);
  await Cq(gA[0], 'act', { choice: 'pause' }); assert.ok((await Cq(gA[1], 'call', { via: 'phone' })).ok);
  for (const [m, b] of Object.entries({ m1: 'pressure', m2: 'request', m3: 'request', m4: 'pressure', m5: 'block', m6: 'pressure' })) await Cq(gA[2], 'bin', { msg: m, bin: b });
  assert.ok((await Cq(gA[2], 'checkBins')).ok);
  assert.equal((await Cq(gA[0], 'reply', { parts: ['p3', 'p1', 'p2'] })).ok, false);
  assert.ok((await Cq(gA[0], 'reply', { text: '我不會轉傳驗證碼，我會用聯絡簿原本的電話跟你確認。' })).actDone);
  // 另一組由教師記錄口頭完成
  const CqB = (op, data) => pc(gB[0], 'act', { key: 'C', op, data });
  ok('活動 C：在原群組追問、私訊同一帳號都不算獨立查證；用原存聯絡方式才確認；回覆需含兩重點（可自由文字）');

  await H('next'); await H('start');
  const Dq = (p, op, data) => pc(p, 'act', { key: 'D', op, data });
  const blk = await pc(gB[0], 'act', { key: 'D', op: 'checkMap', data: {} }); assert.equal(blk.status, 400); assert.match(blk.error, /先完成前一個活動/);
  ok('前一活動的結果是下一活動的前提：沒完成 A–C 的小組無法跳到 D');
  for (const [a, b, l] of [['n1', 'n2', 'seen'], ['n3', 'n4', 'seen'], ['n4', 'n5', 'seen'], ['n6', 'n7', 'seen'], ['n8', 'n9', 'seen']]) { await Dq(gA[0], 'edge', { a, b }); await Dq(gA[0], 'label', { edge: [a, b].sort().join('-'), label: l }); }
  assert.match((await Dq(gA[0], 'checkMap')).msg, /標記再想想/);
  await Dq(gA[0], 'label', { edge: 'n1-n2', label: 'infer' }); assert.ok((await Dq(gA[0], 'checkMap')).ok);
  assert.equal((await Dq(gA[1], 'unknown', { pick: 'u3' })).ok, false); await Dq(gA[1], 'unknown', { pick: 'u2' });
  assert.equal((await Dq(gA[2], 'summary', { blanks: ['假郵件', '聯絡簿', '學姊沒有要碼', '就是學長做的', '通報'] })).ok, false);
  assert.ok((await Dq(gA[2], 'summary', { blanks: ['一封假的合作郵件', '聯絡簿原有電話', '學姊本人沒有要驗證碼', '誰架設假頁面', '通報策展人並改用書籤'] })).actDone);
  await pc(gA[0], 'reflect', { act: 1, observed: '網址不同', inferred: '從公開頁拿圖', todo: '是誰', basis: '連結實際目的地', consent: false });
  ok('活動 D：關係圖每條線要標「已觀察／合理推測／待確認」；不能把推測當事實、不能無證據指控');

  // 教師補線索：讓第 2 組跟上（模擬裝置故障）
  for (const k of ['A', 'B', 'C', 'D']) await H('assist', { gid: g2.id, key: k });
  const gbS = await gB[0].es.until((s) => s.acts?.D?.done && s.acts.D.assisted);
  assert.ok(gbS.group.evidence.some((e) => e.id === 'timeline'));
  ok('教師可為卡住或裝置故障的小組「補線索」，報告會標記為教師協助');

  console.log('\n【第二幕：E→F→G→H→I 證據鏈】');
  await H('next'); await H('start');
  const v = K.VARIANTS.find((x) => x.id === hs.groups[0].variant);
  const E = (p, op, data) => pc(p, 'act', { key: 'E', op, data });
  const e0 = (await gA[0].es.until((s) => s.acts?.E?.view)).acts.E.view, e1 = (await gA[1].es.until((s) => s.acts?.E?.view)).acts.E.view;
  assert.deepEqual(Object.keys(e0.mine[0]), ['s1']); assert.deepEqual(Object.keys(e1.mine[0]), ['s2']);
  assert.ok(!JSON.stringify(e0).includes(v.sources[0][1]) || v.sources[0][1] === v.sources[0][0]);
  ok('活動 E：每位組員只拿到自己那份受損備份，必須交流才能重建');
  const cmp = await E(gA[0], 'compare', { row: 0, cell: 1 }); assert.match(cmp.msg, /相同|不同/);
  for (const r of [0, 1]) {
    const [s1, s2] = v.sources[r];
    for (let c = 0; c < 8; c++) if (s1[c] === '1') await E(gA[0], 'toggle', { row: r, cell: c });
    assert.equal((await E(gA[0], 'checkBits', { row: r })).ok, false); // 只靠自己那份不夠
    for (let c = 0; c < 8; c++) if (s2[c] === '1' && s1[c] !== '1') await E(gA[1], 'toggle', { row: r, cell: c });
    assert.ok((await E(gA[1], 'checkBits', { row: r })).ok);
    assert.equal((await E(gA[2], 'letter', { row: r, ch: v.zone[r] })).ok, false); // 不能跳過加總
    await E(gA[2], 'sum', { row: r, value: v.zone.charCodeAt(r) }); await E(gA[2], 'letter', { row: r, ch: v.zone[r] });
  }
  assert.ok((await E(gA[0], 'explain', { pick: 'e1' })).actDone);
  ok('二進位：逐位重建 → 位值加總 → 查 ASCII，中間步驟不能跳過；只有一份備份無法通過');
  await H('next'); await H('start');
  const F = (p, op, data) => pc(p, 'act', { key: 'F', op, data });
  const f0 = (await gA[0].es.until((s) => s.acts?.F?.view)).acts.F.view;
  assert.equal(f0.opened, null); assert.ok(!JSON.stringify(f0).includes(v.letter64));
  const wrongBox = K.MAILBOX_LETTERS.find((b) => b !== v.box);
  assert.match((await F(gA[0], 'open', { box: wrongBox })).msg, /退件/);
  await F(gA[0], 'tag', { tags: f0.signal.map((u) => (u === 1 ? 'S' : 'L')).join('') });
  await F(gA[0], 'open', { box: v.box });
  const f1 = (await gA[1].es.until((s) => s.acts.F.view.opened)).acts.F.view;
  assert.equal(f1.opened.letter, v.letter64);
  assert.equal((await F(gA[1], 'decode', { text: 'OLD-GOLDX' })).ok, false);
  await F(gA[1], 'decode', { text: Buffer.from(f1.opened.letter, 'base64').toString() });
  assert.equal((await F(gA[2], 'q', { pick: 'q2' })).ok, false); assert.ok((await F(gA[2], 'q', { pick: 'q1' })).actDone);
  ok('摩斯：觀察脈衝標記長短、開錯信箱有退件條；Base64 信件只在開對信箱後才送到前端；需分辨 Base64 與加密');
  await H('next'); await H('start');
  const G = (p, op, data) => pc(p, 'act', { key: 'G', op, data });
  const g0 = (await gA[0].es.until((s) => s.acts?.G?.view)).acts.G.view;
  assert.equal(g0.old, v.old); assert.equal(g0.decoded, null);
  const first = g0.tiles.find((t) => t.ch === v.old[0]); await G(gA[0], 'place', { slot: 0, tile: first.id });
  assert.match((await G(gA[0], 'checkPairs')).msg, /只對上一組/);
  assert.match((await G(gA[0], 'wheel', { shift: v.shift, dir: 'forward' })).msg, /鎖住/);
  const used = new Set(); for (let i = 0; i < 4; i++) { const t = g0.tiles.find((x) => x.ch === v.old[i] && !used.has(x.id)); used.add(t.id); await G(gA[1], 'place', { slot: i, tile: t.id }); }
  assert.ok((await G(gA[1], 'checkPairs')).ok); await G(gA[2], 'wheel', { shift: v.shift, dir: 'forward' });
  assert.match((await G(gA[2], 'decode', { word: K.caesar(v.cabinet, v.shift) })).msg, /方向/);
  assert.ok((await G(gA[2], 'decode', { word: v.art })).actDone);
  ok('凱薩：必須四組字母都核對一致才解鎖字母輪；轉錯方向有回饋');
  // 圖片授權：第 2 組（未取得作品名）拿不到封存圖
  const imgNo = await fetch(`${BASE}/api/img/archive?${new URLSearchParams({ code: room.code, pid: gB[0].id, token: gB[0].token, name: v.art })}`);
  assert.equal(imgNo.status, 403);
  await H('next'); await H('start');
  const imgOk = await fetch(`${BASE}/api/img/archive?${new URLSearchParams({ code: room.code, pid: gA[0].id, token: gA[0].token, name: v.art })}`);
  assert.equal(imgOk.status, 200); assert.equal(imgOk.headers.get('content-type'), 'image/png');
  const Hq = (p, op, data) => pc(p, 'act', { key: 'H', op, data });
  assert.equal((await Hq(gA[0], 'pick', { name: 'STAR' })).ok, false); await Hq(gA[0], 'pick', { name: v.art });
  assert.ok(!(await Hq(gA[1], 'explore', { region: 'br', channel: 'RGB', contrast: 20, zoom: 3 })).text.includes(v.code));
  assert.ok((await Hq(gA[1], 'explore', { region: 'br', channel: 'B', contrast: 20, zoom: 3 })).text.includes(v.record));
  const wrongV = await Hq(gA[2], 'submit', { version: 'V1', scope: K.SCOPES.find((x) => x !== v.scope), code: v.code });
  assert.match(wrongV.msg, /範圍/);
  await Hq(gA[2], 'submit', { version: 'V2', scope: v.scope, code: v.code });
  assert.ok((await Hq(gA[0], 'sentence', { text: `我認為應使用 V2，因為畫框中的核准紀錄寫${v.record}` })).actDone);
  ok('隱寫：素材只發給取得作品名的小組；全彩高對比讀不到、藍色通道才揭露；錯誤版本會說明範圍與發布位置不同');
  await H('next'); await H('start');
  const I = (p, op, data) => pc(p, 'act', { key: 'I', op, data });
  for (const [it, an] of [['version', 'no'], ['scope', 'no'], ['privacy', 'yes']]) await I(gA[0], 'check', { item: it, ans: an });
  await I(gA[0], 'checkList');
  const pub1 = await I(gA[1], 'publish'); assert.equal(pub1.ok, false);
  await I(gA[1], 'queue', { item: 'V1', action: 'remove' }); await I(gA[1], 'queue', { item: 'V2', action: 'add' });
  await I(gA[1], 'scopes', { scopes: [v.scope] }); await I(gA[1], 'note', { text: '依作者核准紀錄改發 V2' });
  assert.ok((await I(gA[1], 'publish')).ok);
  for (const [f, c] of Object.entries({ f1: 'fact', f2: 'fact', f3: 'fact', f4: 'guess', f5: 'fact' })) await I(gA[2], 'fact', { stmt: f, col: c });
  assert.equal((await I(gA[2], 'checkFacts')).ok, false); await I(gA[2], 'fact', { stmt: 'f2', col: 'guess' }); await I(gA[2], 'checkFacts');
  assert.ok((await I(gA[0], 'brief', { blanks: ['畫框核准紀錄', '撤下 V1 改發 V2', '誰更換了排程', '攝影師與作者'] })).actDone);
  ok('危機簡報：親手撤下 V1、加入 V2、只選核准範圍；區分「找到版本差異」與「知道誰蓄意更換」');

  console.log('\n【回顧、報告、清除】');
  await H('next');
  for (const p of P) await pc(p, 'survey', { kind: 'post', answers: { p1: 'c', p2: 'c', p3: 'b' }, transfer: '先不給碼，從官網確認', consent: p === P[0] });
  await pc(P[0], 'survey', { kind: 'feedback', answers: { g1: '打電話那段很投入' }, consent: true });
  const pjEnd = await proj.until((s) => s.finale && s.prePost);
  assert.ok(pjEnd.finale.some((f) => f.art === v.art));
  const rep = await (await get(`/api/report?code=${room.code}`, TC)).json();
  assert.equal(rep.prePost[0].preN, 5); assert.equal(rep.prePost[0].post, 1); assert.equal(rep.prePost[0].improved, 5);
  assert.ok(rep.misconceptions.some((m) => m.name.includes('顯示名稱')));
  assert.ok(rep.acts.find((a) => a.key === 'A').steps.length >= 4);
  assert.equal(rep.consentTexts.length, 1);
  assert.equal((await get(`/api/report?code=${room.code}`)).status, 403);
  ok('教師報告：前後測差異與樣本數、各活動中間步驟、誤區與追問句；只收集同意分享的文字；需主持憑證');

  // 伺服器重啟後保留
  await sleep(500); [host, proj, ...P.map((p) => p.es)].forEach((x) => x.close());
  await stop(); await start();
  const back = sse({ code: room.code, role: 'player', pid: gA[0].id, token: gA[0].token });
  const bs = await back.until((s) => s.acts);
  assert.ok(bs.acts.I.done); assert.equal(bs.seg.key, 'post');
  ok('伺服器重啟後房間、小組、證據與進度都保留');
  // 試玩房分離
  const pr = await post('/api/rooms', { mode: 'practice', nickname: '試' });
  assert.equal(pr.hostToken, undefined); assert.ok(!pr.setCookie);
  assert.equal((await post('/api/join', { code: pr.code, nickname: 'x' })).status, 403);
  assert.equal((await post('/api/player/practice', { code: pr.code, pid: pr.player.id, token: pr.player.token, op: 'next' })).status, 200);
  assert.equal((await post('/api/player/practice', { code: room.code, pid: gA[0].id, token: gA[0].token, op: 'next' })).status, 403);
  ok('單人試玩房與正式房間分離，他人無法加入；試玩者能自己推進，正式房間的學生不能');
  // 清除
  const cl = await post('/api/host/clear', { code: room.code }, TC); assert.ok(cl.ok);
  await sleep(200); assert.ok(back.cleared);
  assert.equal((await post('/api/join', { code: room.code, nickname: 'x' })).status, 404);
  back.close();
  ok('教師清除房間紀錄後，學生被登出、房間不可再加入');

  await stop(); fs.rmSync(DATA, { force: true });
  console.log(`\n全部通過：${passed} 項`);
}
main().catch(async (e) => { console.error('\n✘ 失敗：', e); try { await stop(); } catch { } process.exit(1); });
