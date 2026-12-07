// 自動驗收：對應規格第七節 1–4 項（後端／同步邏輯）。
// 用法：npm test   （會自動在隨機埠啟動一個獨立伺服器與暫存資料檔）
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const bank = require('../server/bank.js');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PORT = 3900 + Math.floor(Math.random() * 90);
const DATA = path.join(os.tmpdir(), `ctf-test-${Date.now()}.json`);
const BASE = `http://127.0.0.1:${PORT}`;
let srv;
let passed = 0;

function startServer() {
  return new Promise((resolve, reject) => {
    srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_FILE: DATA } });
    srv.stdout.on('data', (d) => { if (String(d).includes('已啟動')) resolve(); });
    srv.stderr.on('data', (d) => process.stderr.write(d));
    srv.on('exit', (c) => reject(new Error('server exited ' + c)));
  });
}
async function stopServer() { srv.removeAllListeners('exit'); srv.kill('SIGTERM'); await new Promise((r) => srv.once('exit', r)); }

async function post(p, body) {
  const r = await fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  return { status: r.status, ...j };
}

// 最小 SSE 客戶端：持續保存最新 state
function sse(query) {
  const ctl = new AbortController();
  const client = { state: null, events: 0, close: () => ctl.abort(), waiters: [] };
  (async () => {
    try {
      const r = await fetch(`${BASE}/api/events?${new URLSearchParams(query)}`, { signal: ctl.signal });
      const dec = new TextDecoder(); let buf = '';
      for await (const chunk of r.body) {
        buf += dec.decode(chunk, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const ev = /event: (.*)/.exec(block)?.[1]; const data = /data: (.*)/.exec(block)?.[1];
          if (ev === 'state') { client.state = JSON.parse(data); client.events++; client.waiters = client.waiters.filter((w) => !w()); }
        }
      }
    } catch { /* aborted */ }
  })();
  client.until = (pred, ms = 3000) => new Promise((res, rej) => {
    if (client.state && pred(client.state)) return res(client.state);
    const t = setTimeout(() => rej(new Error('等待逾時：' + pred.toString())), ms);
    client.waiters.push(() => { if (client.state && pred(client.state)) { clearTimeout(t); res(client.state); return true; } return false; });
  });
  return client;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function ok(name) { passed++; console.log('  ✔', name); }

// 依變體算出正確答案（測試端自行解題，不讀伺服器答案）
function solve(stationIdx, task) {
  switch (task.type) {
    case 'binary': return 'FLAG{' + String.fromCharCode(parseInt(task.pattern, 2)) + '}';
    case 'morse-base64': {
      const L = Object.entries(bank.MORSE).find(([, m]) => m === task.morse)[0];
      return 'flag{' + Buffer.from(task.mailboxes[L], 'base64').toString() + '}';
    }
    case 'caesar': {
      // 由已知明文推出金鑰
      const k = (task.knownCipher.charCodeAt(0) - task.knownPlain.charCodeAt(0) + 26) % 26;
      assert.equal(bank.caesar(task.knownPlain, k), task.knownCipher);
      return '  ' + bank.caesar(task.cipher, -k).toLowerCase() + ' ';
    }
    default: return null;
  }
}

async function main() {
  await startServer();
  console.log(`伺服器：${BASE}\n`);

  // ── 題庫正確性（第 4 項的資料面）──
  console.log('【題庫】');
  for (const j of bank.JOURNEYS) {
    assert.equal(parseInt(j.binary, 2), j.code); assert.equal(String.fromCharCode(j.code), j.letter);
    assert.equal(j.litPlaces.reduce((a, b) => a + b, 0), j.code);
    assert.equal(bank.MORSE[j.letter], j.morse);
    assert.equal(Buffer.from(j.base64, 'base64').toString(), j.word);
  }
  ok(`${bank.JOURNEYS.length} 組旅程變體：二進位、ASCII、摩斯、Base64 對照正確`);
  for (const a of bank.ARTWORKS) {
    assert.equal(bank.caesar(a.cipher, -a.shift), a.file);
    assert.ok(a.shift >= 2 && a.shift <= 4);
    assert.equal([...a.file].filter((c) => c.charCodeAt(0) - 65 + a.shift > 25).length, 1, '每題恰好經過一次環繞');
    assert.equal(bank.caesar('SIGN', a.shift), a.signCipher);
    assert.ok(fs.existsSync(path.join(ROOT, 'private-assets', `${a.id}-record.png`)));
  }
  ok(`${bank.ARTWORKS.length} 組作品變體：位移 2～4 因人而異、可由 SIGN 推出金鑰、恰好一次環繞、圖片素材齊全`);
  for (const st of bank.STATIONS) assert.ok(st.story && st.principle.length >= 3 && st.labs.length >= 2 && st.prompts.length >= 2);
  assert.equal(Buffer.from('5a6Y5pa55bCP57eo', 'base64').toString(), '官方小編');
  ok('四站皆有劇情、原理、實驗室挑戰與導覽提問；神祕信件 Base64 正確');
  assert.equal(bank.caesar('ROSE', 3), 'URVH'); assert.equal(bank.caesar('Z', 3), 'C');
  assert.equal(Buffer.from('TE9PSw==', 'base64').toString(), 'LOOK'); assert.equal(bank.toBinary('A'), '01000001');
  ok('示範題：01000001→65→A、.-→A、TE9PSw==→LOOK、ROSE→URVH、Z→C');
  for (const s of ['FLAG{B}', 'flag{b}', '  B ', 'Ｆｌａｇ｛ｂ｝', 'b']) assert.equal(bank.normalizeFlag(s), 'B');
  assert.equal(bank.normalizeFlag('FLAG{v2-r7}'), 'V2R7'); assert.equal(bank.normalizeFlag('V2－R7'), 'V2R7');
  ok('交旗正規化：大小寫、外圍空白、全形、純答案皆可');

  // ── 1. 教師開房，三個獨立工作階段加入 ──
  console.log('\n【1】開房與加入');
  const room = await post('/api/rooms', { mode: 'live' });
  assert.ok(/^\d{4}$/.test(room.code));
  const host = sse({ code: room.code, role: 'host', token: room.hostToken });
  const proj = sse({ code: room.code, role: 'projector' });
  const bad = await fetch(`${BASE}/api/events?code=${room.code}&role=host&token=wrong`);
  assert.equal(bad.status, 403);
  const badAct = await post('/api/host/startGuide', { code: room.code, token: 'nope' });
  assert.equal(badAct.status, 403);
  ok('投影端只讀；錯誤主持憑證被拒（403）');

  const names = ['小安', '阿杰', '美美'];
  const P = [];
  for (const n of names) {
    const j = await post('/api/join', { code: room.code, nickname: n, avatar: { head: '#ff0000', body: '#00ff00', feet: '#0000ff' } });
    assert.equal(j.status, 200);
    P.push({ ...j, nick: n, es: sse({ code: room.code, role: 'player', pid: j.id, token: j.token }) });
  }
  await host.until((s) => s.players.length === 3 && s.players.every((p) => p.online));
  ok('三位觀光客加入，教師端看到在線狀態');

  // 暖身
  for (const [i, p] of P.entries()) await post('/api/player/vote', { code: room.code, pid: p.id, token: p.token, choice: ['reply', 'verify', 'unsure'][i] });
  const w = await post('/api/player/warmup', { code: room.code, pid: P[0].id, token: P[0].token, flag: 'flag{go}' });
  assert.ok(w.correct);
  const pj = await proj.until((s) => s.agg.warmupFlags === 1 && s.agg.votes.reply === 1);
  assert.equal(pj.players, undefined, '投影端不可拿到個人名單');
  ok('暖身投票只呈現彙總、暖身旗 FLAG{GO} 不計入四站');

  // ── 2. 四站：前兩人交對維持鎖門，最後一人才同步開門 ──
  console.log('\n【2】同步開門與計數');
  await post('/api/host/startGuide', { code: room.code, token: room.hostToken });
  for (let s = 0; s < 4; s++) {
    await post('/api/host/demo', { code: room.code, token: room.hostToken, step: 2 });
    await P[0].es.until((st) => st.station === s && st.phase === 'guide' && st.demoStep === 2);
    assert.equal(P[0].es.state.task, undefined, '導覽時不應發題');
    const labId = bank.STATIONS[s].labs[0].id;
    const d1 = await post('/api/player/discover', { code: room.code, pid: P[0].id, token: P[0].token, id: labId });
    const d2 = await post('/api/player/discover', { code: room.code, pid: P[0].id, token: P[0].token, id: labId });
    assert.deepEqual([d1.first, d2.first], [true, false]);
    const bad = await post('/api/player/discover', { code: room.code, pid: P[0].id, token: P[0].token, id: 'zzz' });
    assert.equal(bad.status, 400);
    await proj.until((x) => x.labs && x.labs[0].count === 1);
    const t = await post('/api/host/startTask', { code: room.code, token: room.hostToken });
    assert.ok(t.ok);
    await Promise.all(P.map((p) => p.es.until((st) => st.phase === 'task' && st.station === s && st.task)));
    // 隔離：各人只拿到自己的題目、不含答案
    const tasks = P.map((p) => p.es.state.task);
    assert.ok(new Set(tasks.map((x) => x.variant)).size === 3, '三人拿到不同變體');
    const blob = JSON.stringify(P[0].es.state);
    const ans1 = bank.answerFor(s, { journey: bank.JOURNEYS.findIndex((j) => j.id === tasks[0].variant), artwork: bank.ARTWORKS.findIndex((a) => a.id === tasks[0].variant) });
    if (s === 0 || s === 2) assert.ok(!blob.includes(`"${ans1}"`), '題目資料不得含答案');

    let answers;
    if (s < 3) answers = tasks.map((tk) => solve(s, tk));
    else {
      // 第四站用等效文字探索介面取得確認碼
      answers = [];
      for (const p of P) {
        const r0 = await post('/api/player/explore', { code: room.code, pid: p.id, token: p.token, region: 'bottom-right', zoom: 1, contrast: 1 });
        assert.ok(!/確認碼/.test(r0.text));
        const r1 = await post('/api/player/explore', { code: room.code, pid: p.id, token: p.token, region: 'bottom-right', zoom: 3, contrast: 12 });
        const code = /確認碼 ([A-Z0-9]+)/.exec(r1.text)[1];
        answers.push(`FLAG{V2-${code}}`);
        const img = await fetch(`${BASE}/api/img/record?code=${room.code}&pid=${p.id}&token=${p.token}`);
        assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/png');
      }
    }
    // 第一人：先答錯、再答對、再重送
    const wrong = await post('/api/player/submit', { code: room.code, pid: P[0].id, token: P[0].token, flag: 'FLAG{NOPE}' });
    assert.equal(wrong.correct, false); assert.match(wrong.message, /還差一步/);
    await post('/api/player/submit', { code: room.code, pid: P[0].id, token: P[0].token, flag: answers[0] });
    const dup = await post('/api/player/submit', { code: room.code, pid: P[0].id, token: P[0].token, flag: answers[0] });
    assert.ok(dup.already);
    await post('/api/player/submit', { code: room.code, pid: P[1].id, token: P[1].token, flag: answers[1] });
    let st = await proj.until((x) => x.progress.solved === 2);
    assert.equal(st.phase, 'task'); assert.equal(st.opened[s], false);
    // 最後一人：同時重複送出 5 次，開門只觸發一次
    const burst = await Promise.all(Array.from({ length: 5 }, () => post('/api/player/submit', { code: room.code, pid: P[2].id, token: P[2].token, flag: answers[2] })));
    assert.equal(burst.filter((r) => r.opened).length, 1, '開門只觸發一次');
    st = await proj.until((x) => x.phase === 'opened');
    assert.deepEqual(st.progress, { solved: 3, total: 3, issued: true });
    await Promise.all(P.map((p) => p.es.until((x) => x.phase === 'opened' && x.opened[s])));
    const hp = (await host.until((x) => x.phase === 'opened')).players;
    assert.equal(hp[0].st[s].attempts, 2, '答錯一次＋答對一次，重送不重算');
    ok(`${bank.STATIONS[s].short}：實驗室發現只計一次並同步到投影；2/3 維持鎖門、3/3 同步開門；答錯／重送／同時送出計數正確`);
    await post('/api/host/next', { code: room.code, token: room.hostToken });
  }

  // 多人同時答對也只開一次門（另開房間測）
  {
    const r2 = await post('/api/rooms', { mode: 'live' });
    const ps = [];
    for (let i = 0; i < 12; i++) ps.push(await post('/api/join', { code: r2.code, nickname: 'u' + i }));
    await post('/api/host/startGuide', { code: r2.code, token: r2.hostToken });
    await post('/api/host/startTask', { code: r2.code, token: r2.hostToken });
    const results = await Promise.all(ps.map((p, i) => post('/api/player/submit', {
      code: r2.code, pid: p.id, token: p.token, flag: bank.JOURNEYS[i % bank.JOURNEYS.length].letter
    })));
    assert.equal(results.filter((r) => r.correct).length, 12);
    assert.equal(results.filter((r) => r.opened).length, 1);
    ok('12 人同時答對：全部記錄、開門只觸發一次');
  }

  // ── 3. 刷新、斷線、遲到、改分母、教師回房 ──
  console.log('\n【3】斷線與恢復');
  const r3 = await post('/api/rooms', { mode: 'live' });
  const h3 = sse({ code: r3.code, role: 'host', token: r3.hostToken });
  const a = await post('/api/join', { code: r3.code, nickname: '甲' });
  const b = await post('/api/join', { code: r3.code, nickname: '乙' });
  await post('/api/host/startGuide', { code: r3.code, token: r3.hostToken });
  await post('/api/host/startTask', { code: r3.code, token: r3.hostToken });
  let ea = sse({ code: r3.code, role: 'player', pid: a.id, token: a.token });
  const before = await ea.until((s) => s.task);
  await post('/api/player/submit', { code: r3.code, pid: a.id, token: a.token, flag: solve(0, before.task) });
  // 刷新：關掉連線、用同一身分重連
  ea.close(); await sleep(150);
  const hs = await h3.until((s) => s.players.find((p) => p.id === a.id && !p.online));
  assert.ok(hs.players.find((p) => p.id === a.id).inRoster, '斷線不自動移出名單');
  const rej = await post('/api/join', { code: r3.code, pid: a.id, token: a.token });
  assert.ok(rej.resumed);
  ea = sse({ code: r3.code, role: 'player', pid: a.id, token: a.token });
  const after = await ea.until((s) => s.task);
  assert.equal(after.task.variant, before.task.variant); assert.equal(after.task.solved, true);
  assert.equal(after.phase, 'task');
  ok('刷新後領回原題與已通關狀態');
  const forged = await post('/api/player/submit', { code: r3.code, pid: a.id, token: b.token, flag: 'X' });
  assert.equal(forged.status, 401);
  ok('冒用他人身分被拒（401）；暱稱只作顯示');

  // 遲到加入：預設不列入本站
  const c = await post('/api/join', { code: r3.code, nickname: '丙' });
  const ec = sse({ code: r3.code, role: 'player', pid: c.id, token: c.token });
  const cs = await ec.until((s) => s.task);
  assert.equal(cs.me.inRoster, false);
  let hst = await h3.until((s) => s.players.length === 3);
  assert.equal(hst.progress.total, 2);
  ok('遲到者可加入、拿到題目，預設不列入本站分母');
  // 老師把遲到者補入 → 分母 3；乙仍未完成
  const add = await post('/api/host/roster', { code: r3.code, token: r3.hostToken, playerId: c.id, include: true });
  assert.equal(add.total, 3);
  // 乙無法參與 → 移出；分母 2，甲已完成、丙未完成 → 鎖門
  const rm = await post('/api/host/roster', { code: r3.code, token: r3.hostToken, playerId: b.id, include: false });
  assert.equal(rm.total, 2); assert.equal(rm.opened, false);
  // 丙答對 → 2/2 開門
  const cr = await post('/api/player/submit', { code: r3.code, pid: c.id, token: c.token, flag: solve(0, cs.task) });
  assert.ok(cr.counted && cr.opened);
  ok('教師補入／移出更新分母，達標時才開門');
  // 移出最後一位未完成者也會觸發開門
  await post('/api/host/next', { code: r3.code, token: r3.hostToken });
  await post('/api/host/startTask', { code: r3.code, token: r3.hostToken });
  hst = await h3.until((s) => s.station === 1 && s.phase === 'task');
  assert.equal(hst.progress.total, 3, '下一站起遲到者自動列入');
  const tA = (await ea.until((s) => s.station === 1 && s.task)).task;
  await post('/api/player/submit', { code: r3.code, pid: a.id, token: a.token, flag: solve(1, tA) });
  const tC = (await ec.until((s) => s.station === 1 && s.task)).task;
  await post('/api/player/submit', { code: r3.code, pid: c.id, token: c.token, flag: solve(1, tC) });
  const last = await post('/api/host/roster', { code: r3.code, token: r3.hostToken, playerId: b.id, include: false });
  assert.ok(last.opened);
  ok('移出最後一位未完成者後同步開門（無自動交旗、無時間到強制開門）');
  // 分母為零維持待發題／待加入
  const r4 = await post('/api/rooms', { mode: 'live' });
  await post('/api/host/startGuide', { code: r4.code, token: r4.hostToken });
  await post('/api/host/startTask', { code: r4.code, token: r4.hostToken });
  const p4 = sse({ code: r4.code, role: 'projector' });
  const z = await p4.until((s) => s.phase === 'task');
  assert.deepEqual([z.progress.total, z.opened[0]], [0, false]);
  p4.close();
  ok('分母為零時維持待加入，不會開門');

  // 教師回到房間（新的工作階段）
  h3.close(); await sleep(100);
  const h3b = sse({ code: r3.code, role: 'host', token: r3.hostToken });
  const back = await h3b.until((s) => s.players);
  assert.equal(back.station, 1); assert.equal(back.phase, 'opened');
  ok('教師斷線後用主持憑證恢復主持');

  // 伺服器重啟後資料仍在
  await sleep(500);
  [ea, ec, h3b, host, proj, ...P.map((p) => p.es)].forEach((x) => x.close());
  await stopServer();
  await startServer();
  const rr = await post('/api/join', { code: r3.code, pid: a.id, token: a.token });
  assert.ok(rr.resumed);
  const ea2 = sse({ code: r3.code, role: 'player', pid: a.id, token: a.token });
  const s2 = await ea2.until((s) => s.me);
  assert.deepEqual([s2.station, s2.phase, s2.me.solved[0], s2.me.solved[1]], [1, 'opened', true, true]);
  ea2.close();
  ok('伺服器重啟後房間、進度、題目分配皆保留');

  // ── 出口 ──
  console.log('\n【出口】');
  {
    const pr = await post('/api/rooms', { mode: 'practice', nickname: '試玩' });
    const H = { code: pr.code, token: pr.hostToken };
    const me = { code: pr.code, pid: pr.player.id, token: pr.player.token };
    const joinPractice = await post('/api/join', { code: pr.code, nickname: '路人' });
    assert.equal(joinPractice.status, 403);
    const es = sse({ code: pr.code, role: 'player', pid: me.pid, token: me.token });
    await post('/api/host/startGuide', H);
    for (let s = 0; s < 4; s++) {
      await post('/api/host/startTask', H);
      const tk = (await es.until((x) => x.station === s && x.task)).task;
      let flag = solve(s, tk);
      if (s === 3) {
        const r = await post('/api/player/explore', { ...me, region: 'bottom-right', zoom: 2, contrast: 10 });
        flag = 'V2-' + /確認碼 ([A-Z0-9]+)/.exec(r.text)[1];
      }
      const r = await post('/api/player/submit', { ...me, flag });
      assert.ok(r.opened, '單人試玩：自己答對即開門');
      await post('/api/host/next', H);
    }
    await es.until((x) => x.phase === 'exit' && x.exit);
    const crop = await post('/api/player/exit', { ...me, step: 'post', choice: 'crop' });
    assert.equal(crop.message, '裁切移除了背景，但核准紀錄對應的是 V2。');
    const keep = await post('/api/player/exit', { ...me, step: 'post', choice: 'keep' });
    assert.equal(keep.correct, false);
    await post('/api/player/exit', { ...me, step: 'post', choice: 'v2' });
    const nocheck = await post('/api/player/exit', { ...me, step: 'confirmPost', checked: ['bg'] });
    assert.equal(nocheck.correct, false);
    assert.ok((await post('/api/player/exit', { ...me, step: 'confirmPost', checked: ['bg', 'mirror'] })).correct);
    const dm1 = await post('/api/player/exit', { ...me, step: 'dm', choice: 'name' });
    assert.match(dm1.message, /仍不足以證明身分/);
    assert.ok((await post('/api/player/exit', { ...me, step: 'dm', choice: 'verify' })).correct);
    const fin = await es.until((x) => x.exit && x.exit.dmDone);
    assert.equal(fin.exit.quote, bank.QUOTE);
    assert.equal(fin.agg.exitPostFirst.crop, 1); assert.equal(fin.agg.exitDmFirst.name, 1);
    es.close();
    ok('出口：裁切 V1 回饋正確、保留 V1 可重選、需檢查背景與反光；驗證碼選項可重試；首次選擇計入彙總');
  }

  await stopServer();
  fs.rmSync(DATA, { force: true });
  console.log(`\n全部通過：${passed} 項`);
}

main().catch(async (e) => {
  console.error('\n✘ 失敗：', e);
  try { await stopServer(); } catch { }
  process.exit(1);
});
