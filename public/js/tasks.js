// 任務卡：集合、四站實作工具、出口決策、明信片
import { h, $, store, sfx, toast, MORSE, morsePretty, morseWords, playMorse, b64decode, applyContrast, settings, drawBlockman, roundRect } from './common.js';
import { labCard, cipherDisc, bruteForce, caesar } from './labs.js';

const PV = [128, 64, 32, 16, 8, 4, 2, 1];
const A_Z = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// ctx: { code, pid, token, call(action, body), img(path), draftKey(s) }
function draft(ctx, s) {
  const key = `ctf:draft:${ctx.code}:${ctx.pid}:${s}`;
  const d = store.get(key, {});
  return { d, save: () => store.set(key, d) };
}

function section(title, no, ...kids) {
  return h('section', { class: 'section' }, h('h3', {}, no ? h('span', { class: 'step-no', 'aria-hidden': 'true' }, no) : null, title), ...kids);
}

// ───────── 共用：交旗、提示、小導遊卡 ─────────
function flagBlock(ctx, s, { placeholder, prefill } = {}) {
  const { d, save } = draft(ctx, s);
  const input = h('input', { class: 'input flag', id: `flag-${s}`, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: placeholder || 'FLAG{答案}', value: d.flag || '' });
  const fb = h('div', { class: 'feedback', role: 'status', 'aria-live': 'polite' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, '交旗 🚩');
  input.addEventListener('input', () => { d.flag = input.value; save(); });
  const form = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    if (!input.value.trim()) { fb.className = 'feedback no'; fb.textContent = '先在框裡寫下你的旗子，例如 FLAG{B}。'; input.focus(); return; }
    btn.disabled = true;
    try {
      const r = await ctx.call('submit', { flag: input.value });
      fb.className = 'feedback ' + (r.correct ? 'ok' : 'no');
      fb.textContent = r.message;
      if (r.correct && !r.already) { sfx.ok(); ctx.onCorrect?.(); } else if (!r.correct) sfx.no();
    } catch (err) { fb.className = 'feedback no'; fb.textContent = err.message; }
    btn.disabled = false;
  } },
  h('div', { class: 'field' }, h('label', { for: `flag-${s}` }, '你的旗子'), input),
  h('div', { class: 'muted', style: { fontSize: '.85rem' } }, '格式：FLAG{答案}。只打答案、大小寫不同也可以。'),
  h('div', { class: 'row' }, btn), fb);
  return { el: section('交旗', '✓', form), setFlag: (v) => { input.value = v; d.flag = v; save(); input.focus(); } };
}

function hintBlock(ctx, task) {
  const list = h('ol', { class: 'hint-list' });
  const btn = h('button', { class: 'btn small', type: 'button', onclick: async () => {
    btn.disabled = true;
    try { await ctx.call('hint'); } catch (e) { toast(e.message, 'warn'); }
    btn.disabled = false;
  } }, '💡 需要提示');
  const el = section('提示', '?', h('div', { class: 'row' }, btn, h('span', { class: 'muted' }, '看提示不扣分')), list);
  function update(t) {
    list.innerHTML = '';
    (t.hints || []).forEach((x) => list.append(h('li', {}, x)));
    btn.disabled = t.hintLevel >= 2;
    btn.textContent = t.hintLevel >= 2 ? '提示都打開了' : (t.hintLevel ? '💡 再一個提示' : '💡 需要提示');
  }
  update(task);
  return { el, update };
}

function solvedBlock() {
  const card = h('div', { class: 'guide-card', hidden: true });
  const btn = h('button', { class: 'btn small ok', type: 'button', 'aria-expanded': 'false', onclick: () => {
    card.hidden = !card.hidden; btn.setAttribute('aria-expanded', String(!card.hidden));
  } }, '🧭 打開小導遊卡');
  const el = h('div', { class: 'stack', hidden: true },
    h('div', { class: 'solved-banner', role: 'status' }, '🎉 你已交對！', h('span', { class: 'muted', style: { fontWeight: 400 } }, '可以打開小導遊卡，去幫還沒完成的同伴（只教方法、不說答案）。')),
    btn, card);
  function update(t, progress) {
    el.hidden = !t.solved;
    if (t.guideCard) { card.innerHTML = ''; card.append(h('b', {}, '小導遊卡：方法說明'), h('ol', { class: 'hint-list' }, t.guideCard.map((x) => h('li', {}, x)))); }
  }
  return { el, update };
}

// ───────── 第一站：二進位 → ASCII ─────────
function station1(ctx, task) {
  const { d, save } = draft(ctx, 0);
  d.lamps = d.lamps || [0, 0, 0, 0, 0, 0, 0, 0];
  const target = task.pattern.split('').map(Number);
  const root = h('div');
  const patt = h('div', { class: 'pattern', role: 'img', 'aria-label': '任務卡亮暗順序：' + target.map((b) => (b ? '亮' : '暗')).join('、') },
    target.map((b) => h('span', { class: b ? 'on' : '' }, b ? '● 亮' : '○ 暗')));
  const match = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const lamps = h('div', { class: 'lamps', role: 'group', 'aria-label': '八盞燈開關' });
  const sumLine = h('div', { class: 'sumline', 'aria-live': 'polite' });
  const sumInput = h('input', { class: 'input', type: 'text', inputmode: 'numeric', id: 's1-sum', placeholder: '例如 66', value: d.sum || '', style: { maxWidth: '9em' } });
  const sumFb = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const lampBtns = PV.map((pv, i) => {
    const b = h('button', { class: 'lamp', type: 'button', 'aria-pressed': String(!!d.lamps[i]), 'aria-label': `第 ${i + 1} 盞，位值 ${pv}` },
      h('span', { class: 'pv' }, pv), h('span', { class: 'bulb', 'aria-hidden': 'true' }), h('span', { class: 'bit' }, d.lamps[i]), h('span', { class: 'st' }, d.lamps[i] ? '亮' : '暗'));
    b.addEventListener('click', () => { d.lamps[i] = d.lamps[i] ? 0 : 1; save(); sfx.click(); refresh(); });
    return b;
  });
  lamps.append(...lampBtns);
  function refresh() {
    lampBtns.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(!!d.lamps[i]));
      b.querySelector('.bit').textContent = d.lamps[i]; b.querySelector('.st').textContent = d.lamps[i] ? '亮' : '暗';
    });
    const same = d.lamps.every((v, i) => v === target[i]);
    match.className = 'feedback ' + (same ? 'ok' : 'info');
    match.textContent = same ? '✓ 燈號和任務卡一樣了！' : '把燈切成和任務卡一樣的亮暗。';
    const lit = PV.filter((_, i) => d.lamps[i]);
    sumLine.textContent = lit.length ? `亮燈的位值：${lit.join(' + ')} = ?` : '亮燈的位值：（還沒有亮燈）';
  }
  sumInput.addEventListener('input', () => { d.sum = sumInput.value; save(); });
  const checkSum = h('button', { class: 'btn small', type: 'button', onclick: () => {
    const lit = PV.filter((_, i) => d.lamps[i]).reduce((a, b) => a + b, 0);
    const v = Number(sumInput.value.normalize('NFKC').trim());
    if (!sumInput.value.trim()) { sumFb.className = 'feedback no'; sumFb.textContent = '先算出總和再檢查。'; return; }
    sumFb.className = 'feedback ' + (v === lit ? 'ok' : 'no');
    sumFb.textContent = v === lit ? `✓ 亮燈加總是 ${lit}。接著到 ASCII 表找 ${lit}。` : '還差一步：只加「亮」的燈上方的數字。';
  } }, '檢查加總');
  const picked = h('div', { class: 'feedback info', 'aria-live': 'polite' }, d.ch ? `你選的字元：${d.ch}` : '在表中點一個字元。');
  const ascii = h('div', { class: 'ascii', role: 'group', 'aria-label': 'ASCII 對照表' });
  const codes = [...Array(27).keys()].map((i) => 64 + i).concat([...Array(26).keys()].map((i) => 97 + i));
  const flag = flagBlock(ctx, 0, { placeholder: 'FLAG{字母}' });
  const fillBtn = h('button', { class: 'btn small', type: 'button', disabled: !d.ch, onclick: () => flag.setFlag(`FLAG{${d.ch}}`) }, '把這個字元填進旗子');
  for (const c of codes) {
    const ch = String.fromCharCode(c);
    const b = h('button', { type: 'button', 'aria-pressed': String(d.ch === ch), 'aria-label': `${c} 對應 ${ch}` }, h('small', {}, c), h('b', {}, ch));
    b.addEventListener('click', () => {
      d.ch = ch; save(); ascii.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true');
      picked.textContent = `你選的字元：${ch}（數值 ${c}）`; fillBtn.disabled = false;
    });
    ascii.append(b);
  }
  refresh();
  const sign = h('div', { class: 'neon-sign broken', 'aria-live': 'polite' }, '?');
  root.onUpdate = (t) => { if (t.solved) { const L = String.fromCharCode(parseInt(task.pattern, 2)); sign.textContent = L; sign.classList.add('on'); sign.classList.remove('broken'); sign.setAttribute('aria-label', `招牌亮了：${L}`); } };
  root.append(
    h('div', { class: 'neon-wrap mission' }, sign, h('div', { class: 'muted' }, '港口方向牌（斷電中）——交對旗子，它就會亮起你的投遞站代號。')),
    section('對照任務卡的亮暗順序', '1', patt),
    section('調整八盞燈', '2', lamps, match),
    section('讀出十進位總和', '3', h('div', { class: 'muted', style: { fontSize: '.85rem' } }, '小訣竅：實驗室發現「A=65，字母照順序排」——總和減 64 就是第幾個字母。'), sumLine, h('div', { class: 'row' }, h('label', { for: 's1-sum' }, '總和'), sumInput, checkSum), sumFb),
    section('在 ASCII 表選字元', '4', h('div', { class: 'muted' }, '上排小字是數值，下排是字元。'), ascii, picked, fillBtn),
    flag.el
  );
  return root;
}

// ───────── 第二站：摩斯 → 信箱 → Base64 ─────────
function station2(ctx, task) {
  const { d, save } = draft(ctx, 1);
  const root = h('div');
  const beacon = h('div', { class: 'beacon', 'aria-hidden': 'true' });
  const pulses = h('div', { class: 'pulses', 'aria-hidden': 'true' });
  let player;
  const playBtn = h('button', { class: 'btn', type: 'button', onclick: () => {
    player?.stop(); pulses.innerHTML = '';
    player = playMorse(task.morse, { onLight: (on, c) => {
      beacon.classList.toggle('on', on);
      if (on) pulses.append(h('i', { class: c === '.' ? 'dot' : 'dash' }));
    } });
  } }, '▶ 播放／重播燈塔訊號');
  const textVer = h('div', { class: 'boxcontent', hidden: !d.showText }, `${morsePretty(task.morse)}　（${morseWords(task.morse)}）`);
  const toggleText = h('button', { class: 'btn small', type: 'button', 'aria-expanded': String(!!d.showText), onclick: () => {
    d.showText = !d.showText; save(); textVer.hidden = !d.showText; toggleText.setAttribute('aria-expanded', String(!!d.showText));
    toggleText.textContent = d.showText ? '隱藏文字版點線' : '顯示文字版點線';
  } }, d.showText ? '隱藏文字版點線' : '顯示文字版點線');
  const table = h('div', { class: 'morse-table', role: 'table', 'aria-label': '摩斯對照表' },
    Object.entries(MORSE).map(([L, m]) => h('div', { role: 'row' }, h('b', { role: 'cell' }, L), h('span', { role: 'cell', 'aria-label': morseWords(m) }, morsePretty(m)))));
  const content = h('div', { class: 'boxcontent', 'aria-live': 'polite' }, d.box ? task.mailboxes[d.box] : '（還沒打開信箱）');
  const decodeIn = h('textarea', { class: 'input mono', id: 's2-b64', rows: 2, placeholder: '把信箱裡的文字貼到這裡', autocapitalize: 'off', spellcheck: 'false' }, d.b64 || '');
  const toDecoder = h('button', { class: 'btn small', type: 'button', disabled: !d.box, onclick: () => { decodeIn.value = task.mailboxes[d.box]; d.b64 = decodeIn.value; save(); decodeIn.focus(); } }, '放進解碼機 ↓');
  const boxes = h('div', { class: 'mailboxes', role: 'group', 'aria-label': '信箱' });
  for (const L of Object.keys(task.mailboxes)) {
    const b = h('button', { class: 'mailbox', type: 'button', 'aria-pressed': String(d.box === L), 'aria-label': `${L} 號信箱` }, L);
    b.addEventListener('click', () => {
      d.box = L; save(); sfx.click();
      boxes.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true');
      content.textContent = `${L} 號信箱：${task.mailboxes[L]}`; toDecoder.disabled = false;
    });
    boxes.append(b);
  }
  if (d.box) content.textContent = `${d.box} 號信箱：${task.mailboxes[d.box]}`;
  const out = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const flag = flagBlock(ctx, 1, { placeholder: 'FLAG{解出的英文字}' });
  decodeIn.addEventListener('input', () => { d.b64 = decodeIn.value; save(); });
  const decBtn = h('button', { class: 'btn', type: 'button', onclick: () => {
    const r = b64decode(decodeIn.value);
    if (r.error) { out.className = 'feedback no'; out.textContent = r.error; return; }
    out.className = 'feedback ok'; out.textContent = `解碼結果：${r.text}`;
    if (/驗證碼/.test(r.text)) { out.className = 'feedback no'; out.textContent = `解碼結果：「${r.text}」⚠ 包裝得很專業，拆開卻是在要驗證碼——還記得開場那則私訊嗎？這封不是你的地圖。`; useBtn.hidden = true; return; }
    useBtn.hidden = false; useBtn.onclick = () => flag.setFlag(`FLAG{${r.text}}`);
  } }, '🔓 Base64 解碼');
  const useBtn = h('button', { class: 'btn small', type: 'button', hidden: true }, '把結果填進旗子');
  root.append(
    section('接收燈塔訊號', '1', h('div', { class: 'beacon-wrap' }, beacon, h('div', { class: 'stack', style: { flex: 1 } }, playBtn, pulses)),
      h('div', { class: 'row' }, toggleText, h('span', { class: 'muted', style: { fontSize: '.85rem' } }, settings.mute ? '目前靜音，可看燈號或文字版' : '會有低音提示，可在設定靜音')), textVer),
    section('查摩斯對照表，找出信箱', '2', h('div', { class: 'muted' }, '·（點）＝短，－（線）＝長'), table),
    section('打開你的信箱', '3', boxes, content, toDecoder),
    section('Base64 解碼機', '4', h('label', { for: 's2-b64', class: 'sr-only' }, 'Base64 文字'), decodeIn, h('div', { class: 'row' }, decBtn, useBtn), out),
    flag.el
  );
  return root;
}

// ───────── 第三站：已知明文推金鑰 → 轉盤解密 ─────────
function station3(ctx, task) {
  const { d, save } = draft(ctx, 2);
  d.letters = d.letters || Array(task.cipher.length).fill('');
  const root = h('div');
  const tiles = (txt, cls = '') => h('div', { class: 'cipher-tiles ' + cls }, txt.split('').map((c) => h('span', {}, c)));
  // 1. 比對招牌推出金鑰
  const keyIn = h('input', { class: 'input mono', id: 's3-key', inputmode: 'numeric', placeholder: '幾格？', value: d.key || '', style: { maxWidth: '7em' } });
  const keyFb = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const disc = cipherDisc({ initial: Number(d.disc) || 0, onChange: (k) => { d.disc = k; save(); } });
  const checkKey = h('button', { class: 'btn small', type: 'button', onclick: () => {
    const k = Number(String(keyIn.value).normalize('NFKC').trim());
    d.key = keyIn.value; save();
    if (!Number.isInteger(k) || k < 1 || k > 25) { keyFb.className = 'feedback no'; keyFb.textContent = '金鑰是 1～25 之間的整數。數數看 S 走到 ' + task.knownCipher[0] + ' 走了幾格。'; return; }
    if (caesar(task.knownPlain, k) === task.knownCipher) {
      keyFb.className = 'feedback ok'; keyFb.textContent = `✓ 金鑰是 ${k}！SIGN 每個字母都往後走了 ${k} 格。轉盤已轉好。`;
      disc.set(k); sfx.ok();
    } else { keyFb.className = 'feedback no'; keyFb.textContent = `用金鑰 ${k} 加密 SIGN 會得到 ${caesar(task.knownPlain, k)}，不是 ${task.knownCipher}。再數一次。`; }
  } }, '驗證金鑰');
  // 2. 逐字解密
  const inputs = task.cipher.split('').map((c, i) => {
    const inp = h('input', { maxlength: 1, autocapitalize: 'characters', autocomplete: 'off', 'aria-label': `第 ${i + 1} 個字（密文 ${c}）的原文`, value: d.letters[i] || '' });
    inp.addEventListener('input', () => {
      inp.value = inp.value.normalize('NFKC').replace(/[^a-z]/gi, '').slice(-1).toUpperCase();
      d.letters[i] = inp.value; save();
      if (inp.value && inputs[i + 1]) inputs[i + 1].focus();
    });
    return inp;
  });
  const flag = flagBlock(ctx, 2, { placeholder: 'FLAG{檔名}' });
  const compose = h('button', { class: 'btn small', type: 'button', onclick: () => {
    const word = d.letters.join('');
    if (word.length < task.cipher.length) { toast('還有字母沒填完', 'warn'); return; }
    flag.setFlag(`FLAG{${word}}`);
  } }, '組成旗子');
  const brute = bruteForce({ initial: task.cipher, onPick: (k, plain, fb) => { fb.className = 'feedback info'; fb.textContent = `鑰匙 ${k} 解出 ${plain}。這是作品檔名嗎？覺得是就填進下面。`; } });
  root.append(
    section('比對被打亂的招牌，推出金鑰', '1',
      h('div', { class: 'known' }, h('div', {}, h('small', { class: 'muted' }, '招牌原本'), tiles(task.knownPlain)), h('div', { class: 'arrow-big', 'aria-hidden': 'true' }, '→'), h('div', {}, h('small', { class: 'muted' }, '現在顯示'), tiles(task.knownCipher, 'warm'))),
      h('div', { class: 'row', style: { marginTop: '.6rem' } }, h('label', { for: 's3-key' }, '每個字母往後走了'), keyIn, h('span', {}, '格'), checkKey), keyFb),
    section('你的檔案櫃密文', '2', tiles(task.cipher), h('p', { class: 'muted', style: { margin: '.4rem 0 0' } }, '在轉盤「內圈」找到密文字母，讀它對到的「外圈」字母，就是原文（往回轉）。')),
    section('密碼轉盤', '3', disc.el),
    section('逐字寫下原文', '4', h('div', { class: 'letter-inputs' }, inputs), compose),
    h('details', { class: 'section' }, h('summary', { style: { fontWeight: 700, cursor: 'pointer', minHeight: '40px' } }, '🔨 卡住了？用暴力破解機把 25 把鑰匙全試'), brute.el),
    flag.el
  );
  return root;
}

// ───────── 第四站：隱寫圖像 ─────────
let viewerSeq = 0;
export function stegoViewer(src, { label = '核准紀錄畫框照片' } = {}) {
  const W = 760, H = 600, uid = ++viewerSeq;
  const cv = h('canvas', { width: W, height: H, role: 'img', 'aria-label': label + '（可放大、調對比；看不到畫面可改用下方文字探索）' });
  const view = h('div', { class: 'viewer', tabindex: '0', 'aria-label': '照片檢視器：方向鍵移動、＋／－放大縮小' }, cv);
  const img = new Image();
  const base = document.createElement('canvas'); base.width = W; base.height = H;
  const proc = document.createElement('canvas'); proc.width = W; proc.height = H;
  let zoom = 1, contrast = 1, ox = 0, oy = 0, srcData = null, flash = false, lens = { x: W / 2, y: H / 2 };
  const flashC = document.createElement('canvas'); flashC.width = W; flashC.height = H;
  const zoomR = h('input', { type: 'range', min: 1, max: 4, step: 0.5, value: 1, id: `zoom${uid}`, 'aria-valuetext': '1 倍' });
  const conR = h('input', { type: 'range', min: 1, max: 25, step: 1, value: 1, id: `contrast${uid}`, 'aria-valuetext': '1 倍' });
  const zOut = h('output', {}, '×1'), cOut = h('output', {}, '×1');
  function process() {
    if (!srcData) return;
    const pc = proc.getContext('2d');
    if (contrast <= 1) pc.putImageData(srcData, 0, 0);
    else { const dst = pc.createImageData(W, H); applyContrast(srcData, dst, contrast); pc.putImageData(dst, 0, 0); }
    draw();
  }
  function clampPan() { const mx = W - W / zoom, my = H - H / zoom; ox = Math.max(0, Math.min(mx, ox)); oy = Math.max(0, Math.min(my, oy)); }
  function draw() {
    clampPan();
    const c = cv.getContext('2d'); c.imageSmoothingEnabled = zoom < 2;
    c.clearRect(0, 0, W, H); c.drawImage(proc, ox, oy, W / zoom, H / zoom, 0, 0, W, H);
    if (flash) {
      const R = 90;
      c.save(); c.beginPath(); c.arc(lens.x, lens.y, R, 0, Math.PI * 2); c.clip();
      c.drawImage(flashC, ox, oy, W / zoom, H / zoom, 0, 0, W, H); c.restore();
      c.strokeStyle = '#ffe066'; c.lineWidth = 5; c.beginPath(); c.arc(lens.x, lens.y, R, 0, Math.PI * 2); c.stroke();
    }
  }
  img.onload = () => {
    const bc = base.getContext('2d'); bc.drawImage(img, 0, 0, W, H); srcData = bc.getImageData(0, 0, W, H);
    const fc = flashC.getContext('2d'); const dst = fc.createImageData(W, H); applyContrast(srcData, dst, 22); fc.putImageData(dst, 0, 0);
    process();
  };
  img.onerror = () => { const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.font = '28px sans-serif'; c.fillText('圖片載入失敗，請重新整理', 40, 60); };
  img.src = src;
  function setZoom(z, cx = 0.5, cy = 0.5) {
    const old = zoom; zoom = Math.max(1, Math.min(4, z));
    ox += (W / old - W / zoom) * cx; oy += (H / old - H / zoom) * cy;
    zoomR.value = zoom; zOut.textContent = '×' + zoom; zoomR.setAttribute('aria-valuetext', zoom + ' 倍'); draw();
  }
  zoomR.addEventListener('input', () => setZoom(Number(zoomR.value)));
  conR.addEventListener('input', () => { contrast = Number(conR.value); cOut.textContent = '×' + contrast; conR.setAttribute('aria-valuetext', contrast + ' 倍'); process(); });
  // 拖曳平移
  let drag = null;
  const toCanvas = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }; };
  view.addEventListener('pointerdown', (e) => { if (flash) { lens = toCanvas(e); draw(); return; } drag = { x: e.clientX, y: e.clientY, ox, oy }; view.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', (e) => {
    if (flash) { lens = toCanvas(e); draw(); return; }
    if (!drag) return; const r = cv.getBoundingClientRect(); const f = W / r.width / zoom;
    ox = drag.ox - (e.clientX - drag.x) * f; oy = drag.oy - (e.clientY - drag.y) * f; draw();
  });
  view.addEventListener('pointerup', () => { drag = null; });
  view.addEventListener('dblclick', (e) => { const r = cv.getBoundingClientRect(); setZoom(zoom >= 4 ? 1 : zoom + 1, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); });
  view.addEventListener('keydown', (e) => {
    const step = 60 / zoom;
    const m = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (m && flash) { lens = { x: Math.max(0, Math.min(W, lens.x + m[0] * zoom)), y: Math.max(0, Math.min(H, lens.y + m[1] * zoom)) }; draw(); e.preventDefault(); return; }
    if (m) { ox += m[0]; oy += m[1]; draw(); e.preventDefault(); }
    if (e.key === '+' || e.key === '=') { setZoom(zoom + 0.5); e.preventDefault(); }
    if (e.key === '-') { setZoom(zoom - 0.5); e.preventDefault(); }
  });
  const pan = (dx, dy) => h('button', { class: 'btn small', type: 'button', onclick: () => { ox += dx * W / zoom * 0.2; oy += dy * H / zoom * 0.2; draw(); } });
  const panRow = h('div', { class: 'row', role: 'group', 'aria-label': '移動視野' },
    Object.assign(pan(-1, 0), { textContent: '←', ariaLabel: '往左看' }), Object.assign(pan(1, 0), { textContent: '→', ariaLabel: '往右看' }),
    Object.assign(pan(0, -1), { textContent: '↑', ariaLabel: '往上看' }), Object.assign(pan(0, 1), { textContent: '↓', ariaLabel: '往下看' }),
    h('button', { class: 'btn small', type: 'button', onclick: () => { setZoom(1.8, 1, 1); } }, '看右下角'),
    h('button', { class: 'btn small', type: 'button', onclick: () => { setZoom(1); } }, '看全圖'));
  const flashBtn = h('button', { class: 'btn small', type: 'button', 'aria-pressed': 'false', onclick: () => {
    flash = !flash; flashBtn.setAttribute('aria-pressed', String(flash));
    flashBtn.textContent = flash ? '🔦 關閉手電筒（改成拖曳移動）' : '🔦 打開鑑識手電筒';
    view.style.cursor = flash ? 'crosshair' : 'grab'; draw();
  } }, '🔦 打開鑑識手電筒');
  const el = h('div', { class: 'stack' }, h('div', { class: 'row' }, flashBtn), view,
    h('div', { class: 'slider-row' }, h('label', { for: `zoom${uid}` }, '🔍 放大'), zoomR, zOut),
    h('div', { class: 'slider-row' }, h('label', { for: `contrast${uid}` }, '◐ 對比'), conR, cOut),
    panRow);
  return { el };
}

function station4(ctx, task) {
  const root = h('div');
  const viewer = stegoViewer(ctx.img(task.images.record));
  const flag = flagBlock(ctx, 3, { placeholder: 'FLAG{版本-確認碼}' });
  // 等效文字探索介面
  const exOut = h('div', { class: 'feedback info', role: 'status', 'aria-live': 'polite' }, '選一個區域，再選放大與對比，然後按「檢查」。');
  const region = h('select', { class: 'input', id: 'ex-region' },
    [['top', '畫框上緣'], ['left', '畫框左緣'], ['right', '畫框右緣'], ['bottom-left', '畫框左下角'], ['bottom-right', '畫框右下角'], ['photo', '照片中央']].map(([v, t]) => h('option', { value: v }, t)));
  const zoomSel = h('select', { class: 'input', id: 'ex-zoom' }, [['1', '原尺寸'], ['2', '放大 2 倍'], ['3', '放大 3 倍']].map(([v, t]) => h('option', { value: v }, t)));
  const conSel = h('select', { class: 'input', id: 'ex-con' }, [['1', '對比：原始'], ['5', '對比：中'], ['15', '對比：高']].map(([v, t]) => h('option', { value: v }, t)));
  const exBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
    try { const r = await ctx.call('explore', { region: region.value, zoom: Number(zoomSel.value), contrast: Number(conSel.value) }); exOut.textContent = r.text; }
    catch (e) { exOut.textContent = e.message; }
  } }, '檢查');
  const explore = h('details', {}, h('summary', { style: { fontWeight: 700, cursor: 'pointer', minHeight: '44px', display: 'flex', alignItems: 'center' } }, '♿ 文字探索模式（讀屏或看不清楚畫面時使用）'),
    h('div', { class: 'stack', style: { marginTop: '.5rem' } },
      h('div', { class: 'field' }, h('label', { for: 'ex-region' }, '檢查區域'), region),
      h('div', { class: 'field' }, h('label', { for: 'ex-zoom' }, '放大'), zoomSel),
      h('div', { class: 'field' }, h('label', { for: 'ex-con' }, '對比'), conSel), exBtn, exOut));
  root.append(
    section('同一作品的兩個版本', '1', h('div', { class: 'versions' },
      h('figure', {}, h('img', { src: ctx.img(task.images.v1), alt: `作品「${task.theme}」V1 版本` }), h('figcaption', {}, 'V1')),
      h('figure', {}, h('img', { src: ctx.img(task.images.v2), alt: `作品「${task.theme}」V2 版本` }), h('figcaption', {}, 'V2'))),
      h('p', { class: 'muted', style: { margin: '.5rem 0 0' } }, `作品檔名 ${task.file}。光看版本標示，看不出本人同意哪一版。`)),
    section('檢查核准紀錄畫框', '2', viewer.el, explore),
    flag.el
  );
  return root;
}

// ───────── 組合：實作卡 ─────────
export function stationCard(ctx, s, task, state) {
  const root = h('div', { class: 'stack' });
  root.append(h('div', { class: 'story' }, h('b', {}, `🎯 你的任務：`), state.here.goal));
  const solved = solvedBlock();
  root.append(solved.el);
  const body = [station1, station2, station3, station4][s](ctx, task);
  root.append(body);
  const hint = hintBlock(ctx, task);
  root.append(hint.el);
  const lab = labCard(ctx, s, state.labs, state.me.disc);
  root.append(h('details', { class: 'lab-details' }, h('summary', {}, '🧪 回實驗室再玩一次（不影響交旗）'), lab.el));
  solved.update(task); body.onUpdate?.(task);
  return {
    el: root,
    update(t, st) { hint.update(t); solved.update(t); body.onUpdate?.(t); if (st) lab.update(st.me.disc, st.labs); }
  };
}

// ───────── 集合廣場 ─────────
export function lobbyCard(ctx, state) {
  const me = state.me;
  const voteFb = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const choices = [['reply', '會回覆'], ['verify', '先查證'], ['unsure', '還不確定']];
  const voteRow = h('div', { class: 'row', role: 'group', 'aria-label': '你會怎麼做？' }, choices.map(([v, t]) =>
    h('button', { class: 'btn' + (me.warmup.vote === v ? ' primary' : ''), type: 'button', 'aria-pressed': String(me.warmup.vote === v), onclick: async () => {
      try { await ctx.call('vote', { choice: v }); voteFb.className = 'feedback ok'; voteFb.textContent = '已投票！全班只會看到彙總。'; } catch (e) { voteFb.className = 'feedback no'; voteFb.textContent = e.message; }
    } }, t)));
  const fIn = h('input', { class: 'input flag', id: 'warm', placeholder: 'FLAG{GO}', autocomplete: 'off', autocapitalize: 'characters' });
  const fFb = h('div', { class: 'feedback', 'aria-live': 'polite' }, me.warmup.flag ? '✓ 暖身旗已交。' : '');
  const fForm = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    try { const r = await ctx.call('warmup', { flag: fIn.value }); fFb.className = 'feedback ' + (r.correct ? 'ok' : 'no'); fFb.textContent = r.message; r.correct ? sfx.ok() : sfx.no(); }
    catch (err) { fFb.className = 'feedback no'; fFb.textContent = err.message; }
  } }, h('div', { class: 'field' }, h('label', { for: 'warm' }, '暖身旗（練習交旗的格式）'), fIn), h('div', { class: 'row' }, h('button', { class: 'btn primary' }, '交暖身旗')), fFb);
  return h('div', { class: 'stack' },
    section('城市螢幕', '📺', h('p', { class: 'story', style: { margin: 0 } }, '「恭喜！你的造型作品獲選登上城市明信片。請把手機收到的登入驗證碼傳給活動小編。」')),
    section('對講機', '📻', h('p', { style: { margin: 0 } }, '「預備公開的照片被調換了。核准紀錄留在藝廊，沿途請幫忙找出投遞站、地圖和作品檔案。」')),
    section('如果是你，會怎麼做？', '1', voteRow, voteFb),
    section('暖身：交出第一面旗', '2', h('p', { class: 'muted', style: { margin: '0 0 .4rem' } }, '旗子的格式是 FLAG{答案}。這面旗寫的是 GO。暖身旗不計入四站。'), fForm),
    h('p', { class: 'muted' }, '⏳ 等導覽員開始第一站。可以先用方向鍵或按鈕在廣場走走。'));
}

// ───────── 導覽中：劇情 → 原理 → 同步示範 → 實驗室 ─────────
export function guideCard(ctx, state, renderDemo) {
  const demoBox = h('div');
  renderDemo(demoBox, state.station, state.demoStep, state.demoSteps);
  const lab = labCard(ctx, state.station, state.labs, state.me.disc);
  const el = h('div', { class: 'stack' },
    h('div', { class: 'story-card' }, h('div', { class: 'story-tag' }, `${state.here.icon} ${state.here.short}・劇情`), h('p', {}, state.story)),
    section('原理：它是怎麼運作的？', '📘', h('ol', { class: 'script-lines' }, state.principle.map((x) => h('li', {}, x)))),
    section('導覽員示範（與投影同步）', '👀', demoBox),
    lab.el,
    h('p', { class: 'muted' }, '⏳ 示範完導覽員會發下你的任務。先在實驗室把挑戰全部解開，任務會輕鬆很多！'));
  return {
    el,
    updateDemo(st) { renderDemo(demoBox, st.station, st.demoStep, st.demoSteps); },
    updateLabs(st) { lab.update(st.me.disc, st.labs); }
  };
}

// ───────── 出口 ─────────
export function exitCard(ctx, state, onDone) {
  const ex = state.exit;
  const root = h('div', { class: 'stack' });
  const fb = h('div', { class: 'feedback', role: 'status', 'aria-live': 'polite' });
  if (!ex.postDone) {
    root.append(h('p', { class: 'story' }, '📮 城市出口：明信片排程即將自動發佈。發佈前，請對照核准紀錄做出決定。'));
    root.append(section('原排程預覽（即將發佈）', '1', h('img', { class: 'preview-img', src: ctx.img(ex.images.v1), alt: `排程中的作品「${ex.art.theme}」V1：背景有化妝鏡，鏡面反射出一張預約單` }),
      h('p', { class: 'muted', style: { margin: '.4rem 0 0' } }, '提示：放大看看背景和鏡子。')));
    const evidence = h('div', { hidden: true });
    const back = h('button', { class: 'btn small', type: 'button', onclick: () => {
      if (!evidence.childElementCount) evidence.append(stegoViewer(ctx.img('/api/img/record'), { label: '藝廊的核准紀錄畫框照片' }).el);
      evidence.hidden = !evidence.hidden;
    } }, '🔎 回看藝廊證據');
    if (ex.postPicked === 'v2') {
      const checks = [['bg', '我檢查過背景，沒有個資或預約資訊'], ['mirror', '我檢查過鏡面與反光，沒有映出資訊']].map(([v, t]) =>
        h('label', { class: 'check' }, h('input', { type: 'checkbox', value: v }), t));
      root.append(section('發佈前檢查 V2', '2', h('img', { class: 'preview-img', src: ctx.img(ex.images.v2), alt: `作品「${ex.art.theme}」V2：素面背景` }), ...checks,
        h('button', { class: 'btn primary', type: 'button', onclick: async () => {
          const checked = checks.map((c) => c.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
          try { const r = await ctx.call('exit', { step: 'confirmPost', checked }); fb.className = 'feedback ' + (r.correct ? 'ok' : 'no'); fb.textContent = r.message; r.correct ? sfx.ok() : sfx.no(); }
          catch (e) { fb.className = 'feedback no'; fb.textContent = e.message; }
        } }, '送出模擬發文'), fb));
    } else {
      root.append(section('你的發文決策', '2', h('div', { class: 'choice-list' }, ex.postOptions.map((o) => h('button', { class: 'btn', type: 'button', onclick: async () => {
        try { const r = await ctx.call('exit', { step: 'post', choice: o.id }); fb.className = 'feedback ' + (r.correct ? 'ok' : 'no'); fb.textContent = r.message; r.correct ? sfx.ok() : sfx.no(); }
        catch (e) { fb.className = 'feedback no'; fb.textContent = e.message; }
      } }, o.text))), fb, back, evidence));
    }
    return root;
  }
  if (!ex.dmDone) {
    root.append(h('div', { class: 'solved-banner' }, '✓ 發文決策完成'));
    root.append(section('還記得開場那則私訊嗎？', '3',
      h('p', { class: 'story', style: { margin: '0 0 .6rem' } }, '「恭喜！你的造型作品獲選登上城市明信片。請把手機收到的登入驗證碼傳給活動小編。」'),
      h('div', { class: 'choice-list' }, ex.dmOptions.map((o) => h('button', { class: 'btn', type: 'button', onclick: async () => {
        try { const r = await ctx.call('exit', { step: 'dm', choice: o.id }); fb.className = 'feedback ' + (r.correct ? 'ok' : 'no'); fb.textContent = r.message; r.correct ? sfx.ok() : sfx.no(); }
        catch (e) { fb.className = 'feedback no'; fb.textContent = e.message; }
      } }, o.text))), fb));
    return root;
  }
  // 明信片
  const cv = h('canvas', { width: 1200, height: 800, role: 'img', 'aria-label': `通關明信片。靜思語：${ex.quote}` });
  drawPostcard(cv, state, ex);
  const dl = h('button', { class: 'btn', type: 'button', onclick: () => {
    const a = document.createElement('a'); a.download = '色塊人城市明信片.png'; a.href = cv.toDataURL('image/png'); a.click();
  } }, '⬇ 下載明信片');
  root.append(h('div', { class: 'solved-banner' }, '📮 領取明信片！'),
    h('div', { class: 'postcard' }, cv),
    section('今天的三句話', '★', h('ol', { class: 'script-lines' }, ex.recap.map((x) => h('li', {}, x)))),
    h('p', { class: 'story' }, ex.quote), h('div', { class: 'row' }, dl));
  onDone?.();
  return root;
}

function drawPostcard(cv, state, ex) {
  const c = cv.getContext('2d');
  const F = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
  const g = c.createLinearGradient(0, 0, 1200, 800); g.addColorStop(0, '#fff4d6'); g.addColorStop(1, '#ffd9ec');
  c.fillStyle = g; c.fillRect(0, 0, 1200, 800);
  c.strokeStyle = '#1f1d2e'; c.lineWidth = 6; c.strokeRect(20, 20, 1160, 760);
  // 城市剪影
  const cols = ['#ff4fa3', '#19b3a6', '#ff8c1a', '#8b5cf6', '#e0a800'];
  for (let i = 0; i < 14; i++) { c.fillStyle = cols[i % 5]; const w = 60, hh = 80 + ((i * 53) % 140); c.fillRect(40 + i * 80, 760 - hh, w, hh); c.fillStyle = 'rgba(255,255,255,.6)'; c.fillRect(52 + i * 80, 780 - hh, 14, 14); }
  // 郵票
  c.fillStyle = '#fff'; c.fillRect(1000, 50, 150, 180); c.strokeStyle = '#e03131'; c.setLineDash([8, 6]); c.strokeRect(1008, 58, 134, 164); c.setLineDash([]);
  drawBlockman(c, 1075, 200, 60, state.me.avatar, {});
  // 文字
  c.fillStyle = '#1f1d2e'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  c.font = `900 56px ${F}`; c.fillText('色塊人城市明信片', 70, 120);
  c.font = `700 30px ${F}`; c.fillText(`觀光客 ${state.me.nickname}　完成《失蹤的明信片》`, 70, 175);
  c.font = `500 28px ${F}`;
  ex.recap.forEach((x, i) => c.fillText(`${i + 1}. ${x}`, 90, 250 + i * 46));
  c.fillStyle = 'rgba(255,255,255,.85)'; roundRect(c, 60, 410, 900, 150, 20); c.fill();
  c.fillStyle = '#1f1d2e'; c.font = `800 34px ${F}`;
  const q = ex.quote.split('。').filter(Boolean);
  q.forEach((x, i) => c.fillText(x + '。', 90, 470 + i * 56));
  c.font = `500 22px ${F}`; c.fillStyle = '#4a4766'; c.fillText(new Date().toLocaleDateString('zh-TW'), 70, 600);
}
