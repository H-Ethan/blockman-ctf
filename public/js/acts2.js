// 第二幕：E 二進位、F 摩斯＋Base64、G 凱薩、H 隱寫、I 危機簡報
import { h, sfx, toast, MORSE, morsePretty, playMorse, b64decode, channelContrast, settings } from './common.js';
import { bindDnD } from './dnd.js';
import { section, fb, doneMark, btn, caller, chip, zone, scaffold, radioGroup, quoteBubble } from './ui.js';

const PV = [128, 64, 32, 16, 8, 4, 2, 1];
const A_Z = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function asciiTable(onPick, picked) {
  const codes = [...Array(26).keys()].map((i) => 65 + i).concat([...Array(26).keys()].map((i) => 97 + i));
  return h('div', { class: 'ascii', role: 'group', 'aria-label': 'ASCII 對照表' }, codes.map((c) => {
    const ch = String.fromCharCode(c);
    return h('button', { type: 'button', 'aria-pressed': String(picked === ch), 'aria-label': `${c} 對應 ${ch}`, onclick: () => onPick(ch) }, h('small', {}, c), h('b', {}, ch));
  }));
}
const bulbRow = (bits, label) => h('div', { class: 'bulbs', role: 'img', 'aria-label': `${label}：${[...bits].map((b) => (b === '1' ? '亮' : b === '0' ? '暗' : '?')).join('、')}` },
  [...bits].map((b, i) => h('div', { class: 'bulb-cell' }, h('small', {}, PV[i]), h('span', { class: 'bulb ' + (b === '1' ? 'on' : '') }), h('small', {}, b === '1' ? '亮' : '暗'))));

// ───────── 活動 E ─────────
export function renderE(el, act, ctx) {
  const v = act.view, L = ctx.local, st = act.steps || {};
  const call = (key, op, data) => caller(ctx, L, key, op, data)();
  L.solo = L.solo || 's1';
  const mine = h('div', { class: 'stack' },
    v.solo ? h('div', { class: 'row' }, h('span', {}, '單人模式：切換你手上的備份 →'), btn('備份一', () => { L.solo = 's1'; ctx.rerender(); }, 'small' + (L.solo === 's1' ? ' primary' : '')), btn('備份二', () => { L.solo = 's2'; ctx.rerender(); }, 'small' + (L.solo === 's2' ? ' primary' : ''))) :
      h('p', {}, `你手上只有「${v.mySource}」。另一份在隊友手上——要開口問才能補齊！`),
    ...v.mine.map((m, r) => { const key = v.solo ? L.solo : Object.keys(m)[0]; return h('div', {}, h('b', {}, `第 ${r + 1} 排・${key === 's1' ? '備份一' : '備份二'}`), bulbRow(m[key], `第 ${r + 1} 排${key === 's1' ? '備份一' : '備份二'}`)); }));
  const rows = v.rows.map((row, r) => {
    const cells = h('div', { class: 'bulbs edit' }, [...row.bits].map((b, c) => h('div', { class: 'bulb-cell' + (row.wrongCells.includes(c) ? ' wrong' : '') },
      h('small', {}, PV[c]),
      h('button', { type: 'button', class: 'bulb ' + (b === '1' ? 'on' : ''), 'aria-pressed': String(b === '1'), 'aria-label': `第 ${r + 1} 排位值 ${PV[c]}，${b === '1' ? '亮' : '暗'}`, disabled: row.bitsOk, onclick: () => call('bits' + r, 'toggle', { row: r, cell: c }) }),
      h('button', { type: 'button', class: 'mini', title: '比對兩份備份這一格', 'aria-label': `比對第 ${r + 1} 排位值 ${PV[c]} 這一格`, onclick: () => call('cmp', 'compare', { row: r, cell: c }) }, '⇄'))));
    L['sum' + r] = L['sum' + r] ?? '';
    const sumIn = h('input', { class: 'input', inputmode: 'numeric', value: row.sum ?? L['sum' + r], style: { maxWidth: '7em' }, 'aria-label': `第 ${r + 1} 排十進位總和`, oninput: (e) => { L['sum' + r] = e.target.value; } });
    const lit = PV.filter((_, i) => row.bits[i] === '1');
    return h('div', { class: 'erow' },
      h('b', {}, `第 ${r + 1} 排重建燈板`), cells,
      btn('檢查這一排', () => call('bits' + r, 'checkBits', { row: r }), 'small'), doneMark(row.bitsOk), fb(L, 'bits' + r),
      row.bitsOk ? h('div', { class: 'stack' },
        h('div', { class: 'sumline' }, `亮燈的位值：${lit.join(' + ')} = ?`),
        h('div', { class: 'row' }, sumIn, btn('檢查總和', () => call('sum' + r, 'sum', { row: r, value: L['sum' + r] || row.sum }), 'small'), doneMark(row.sumOk)), fb(L, 'sum' + r),
        row.sumOk ? h('div', {}, h('div', { class: 'muted' }, '在 ASCII 表點出這個數字對應的字元：'), asciiTable((ch) => call('letter' + r, 'letter', { row: r, ch }), row.letter), doneMark(row.letterOk), fb(L, 'letter' + r)) : null) : null);
  });
  const allLetters = v.rows.every((r) => r.letterOk);
  el.append(
    section('你手上的受損備份', '📼', mine, h('p', { class: 'muted' }, '每一格下方的「⇄」可以比對：系統只告訴你這一格兩份備份「相同／不同」，不會直接給答案。'), fb(L, 'cmp')),
    section('1. 重建燈板 → 2. 加總位值 → 3. 查 ASCII', '1', ...rows),
    allLetters ? section('4. 向隊友解釋：為什麼兩份受損的備份合併後就有用？', '4', h('div', { class: 'choice-list' }, v.explainOpts.map((o) => btn(o.text, () => call('explain', 'explain', { pick: o.id }), v.explain?.pick === o.id ? 'primary' : ''))), doneMark(st.explain), fb(L, 'explain'),
      st.explain ? h('div', { class: 'reveal-banner' }, `📡 收件區代號：${v.rows.map((r) => r.letter).join('')}　→ 前往郵局訊號台`) : null) : null
  );
}

// ───────── 活動 F ─────────
export function renderF(el, act, ctx) {
  const v = act.view, L = ctx.local, st = act.steps || {};
  const call = (key, op, data) => caller(ctx, L, key, op, data)();
  bindDnD(el, (drag, drop) => { if (drag === 'letter' && drop === 'decoder') { L.b64 = v.opened.letter; L.steps = null; ctx.rerender(); } });
  L.tags = L.tags || Array(v.signal.length).fill('');
  if (L.tags.length !== v.signal.length) L.tags = Array(v.signal.length).fill('');
  const beacon = h('div', { class: 'beacon', 'aria-hidden': 'true' });
  const strip = h('div', { class: 'pulse-strip', 'aria-label': '訊號時間軸' }, v.signal.map((u, i) => h('div', { class: 'pulse-slot' + ((v.wrongTagPos || []).includes(i) ? ' wrong' : '') },
    h('i', { class: 'pulse', style: { width: `${u * 22}px`, opacity: L.played ? 1 : 0.15 } }),
    h('div', { class: 'row' }, btn('短', () => { L.tags[i] = 'S'; ctx.rerender(); }, 'small' + (L.tags[i] === 'S' ? ' primary' : ''), { 'aria-pressed': String(L.tags[i] === 'S'), 'aria-label': `第 ${i + 1} 段標為短` }),
      btn('長', () => { L.tags[i] = 'L'; ctx.rerender(); }, 'small' + (L.tags[i] === 'L' ? ' primary' : ''), { 'aria-pressed': String(L.tags[i] === 'L'), 'aria-label': `第 ${i + 1} 段標為長` })))));
  const play = btn('▶ 播放／重播燈塔訊號', () => {
    playMorse(v.signal.map((u) => (u === 1 ? '.' : '-')).join(''), { onLight: (on) => beacon.classList.toggle('on', on), unit: 320, freq: 300 });
    L.played = true; setTimeout(() => ctx.rerender(), 400);
  }, 'primary');
  const table = h('div', { class: 'morse-table' }, Object.entries(MORSE).map(([k, m]) => h('div', {}, h('b', {}, k), h('span', {}, morsePretty(m)))));
  const boxes = h('div', { class: 'mailboxes' }, v.boxes.map((b) => btn(b, () => call('box', 'open', { box: b }), 'mailbox' + (v.opened?.box === b ? ' open' : ''), { 'aria-label': `${v.zone} 收件區 ${b} 號信箱` })));
  // Base64 解碼器（逐步分組）
  L.b64 = L.b64 ?? '';
  const ta = h('textarea', { class: 'input mono', rows: 2, 'aria-label': 'Base64 解碼器輸入', placeholder: '把信件拖到這裡，或貼上／手動輸入' }, L.b64);
  ta.addEventListener('input', () => { L.b64 = ta.value; });
  const ALPH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let stepsView = null;
  if (L.steps) {
    const s = L.b64.replace(/\s/g, '');
    const groups = s.match(/.{1,4}/g) || [];
    stepsView = h('div', { class: 'b64-steps' },
      h('div', {}, h('b', {}, '① 每 4 個字元一組：'), groups.map((g) => h('code', { class: 'grp' }, g))),
      h('div', {}, h('b', {}, '② 每個字元換成 6 位元：'), h('code', { class: 'bits' }, [...s.replace(/=/g, '')].map((c) => ALPH.indexOf(c).toString(2).padStart(6, '0')).join(' '))),
      h('div', {}, h('b', {}, '③ 每 8 位元變一個字元：'), h('code', { class: 'grp' }, L.steps.text)));
  }
  const decoder = h('div', { class: 'decoder', 'data-drop': 'decoder', tabindex: '0', role: 'group', 'aria-label': 'Base64 解碼器，可把信件放到這裡' },
    h('b', {}, '🔓 Base64 解碼器'), ta,
    h('div', { class: 'row' },
      btn('拆開信封', () => { const r = b64decode(L.b64); if (r.error) { L.fb = L.fb || {}; L.fb.dec = { ok: false, msg: r.error }; L.steps = null; } else { L.steps = r; L.fb = L.fb || {}; L.fb.dec = { ok: true, msg: `轉換前：${L.b64.trim()}　→　轉換後：${r.text}` }; } ctx.rerender(); }, 'primary'),
      btn('複製結果', async () => { if (!L.steps) return; try { await navigator.clipboard.writeText(L.steps.text); toast('已複製'); } catch { toast('無法自動複製，請手動選取'); } }, 'small'),
      btn('復原', () => { L.b64 = v.opened?.letter || ''; L.steps = null; ctx.rerender(); }, 'small ghost')),
    fb(L, 'dec'), stepsView,
    L.steps ? btn('把拆開的內容交給郵局', () => call('decode', 'decode', { text: L.steps.text }), 'small') : null, doneMark(st.decode), fb(L, 'decode'));
  el.append(
    section('1. 看燈塔，把每一段閃光標成「短」或「長」', '1', h('div', { class: 'beacon-wrap' }, beacon, play),
      h('p', { class: 'muted' }, settings.mute ? '目前靜音：看燈號與下方時間軸。' : '有低音提示，可在設定靜音。時間軸上的長條寬度代表閃光長短。'), strip,
      btn('送出標記', () => call('tags', 'tag', { tags: L.tags.join('') })), doneMark(st.tags), fb(L, 'tags')),
    section('2. 查摩斯表，打開正確的信箱', '2', table, h('div', { class: 'zone-title' }, `📮 ${v.zone} 收件區`), boxes, doneMark(st.box), fb(L, 'box'),
      v.slips.length ? h('div', { class: 'slips' }, v.slips.map((s) => h('div', { class: 'slip' }, s))) : null),
    v.opened ? section('3. 拆開數位信件', '3', h('div', { class: 'row' }, h('div', { class: 'letter-env', 'data-drag': 'letter', tabindex: '0', role: 'button', 'aria-label': '數位信件，可拖到解碼器' }, '✉️ ', h('code', {}, v.opened.letter)), h('span', { class: 'muted' }, '← 拖進解碼器（或點信件，再點解碼器）')), decoder) : null,
    st.decode ? section('4. 想一想：Base64 是加密嗎？', '4', h('div', { class: 'choice-list' }, v.qOpts.map((q) => btn(q.text, () => call('q', 'q', { pick: q.id }), v.q?.pick === q.id ? 'primary' : ''))), doneMark(st.b64q), fb(L, 'q')) : null
  );
}

// ───────── 活動 G ─────────
function wheelSvg(k, onSet) {
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (t, a, txt) => { const e = document.createElementNS(NS, t); for (const [x, y] of Object.entries(a)) e.setAttribute(x, y); if (txt != null) e.textContent = txt; return e; };
  const svg = mk('svg', { viewBox: '-150 -150 300 300', class: 'disc', role: 'img', 'aria-label': `字母輪：外圈原文 A 對到內圈 ${A_Z[k]}，往後 ${k} 格` });
  svg.append(mk('circle', { r: 146, class: 'disc-outer' }), mk('circle', { r: 108, class: 'disc-inner' }), mk('circle', { r: 62, class: 'disc-hub' }));
  const inner = mk('g', { transform: `rotate(${(-k * 360) / 26})` });
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 - Math.PI / 2;
    svg.append(mk('text', { x: Math.cos(a) * 127, y: Math.sin(a) * 127 + 6, class: 'disc-o' }, A_Z[i]));
    inner.append(mk('text', { x: Math.cos(a) * 86, y: Math.sin(a) * 86 + 6, class: 'disc-i' }, A_Z[i]));
  }
  svg.append(inner, mk('path', { d: 'M0,-150 L-7,-136 L7,-136 Z', class: 'disc-ptr' }), mk('text', { y: 8, class: 'disc-k' }, `+${k}`));
  let drag = null;
  const ang = (e) => { const r = svg.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); };
  svg.addEventListener('pointerdown', (e) => { drag = { a: ang(e), k }; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', (e) => { if (!drag) return; let d = ang(e) - drag.a; d = Math.atan2(Math.sin(d), Math.cos(d)); const s = Math.round((-d / (Math.PI * 2)) * 26); const nk = ((drag.k + s) % 26 + 26) % 26; if (nk !== k) onSet(nk); });
  svg.addEventListener('pointerup', () => { drag = null; });
  return svg;
}
export function renderG(el, act, ctx) {
  const v = act.view, L = ctx.local, st = act.steps || {};
  const call = (key, op, data) => caller(ctx, L, key, op, data)();
  bindDnD(el, (drag, drop) => {
    const tile = drag.replace('tile:', '');
    if (drop === 'pool') { const i = v.slots.findIndex((s) => s && s.tile === tile); if (i >= 0) call('pairs', 'place', { slot: i, tile: null }); return; }
    call('pairs', 'place', { slot: Number(drop.replace('slot', '')), tile });
  });
  const used = v.slots.filter(Boolean).map((s) => s.tile);
  const board = h('div', { class: 'pairboard' }, [...v.rubbing].map((c, i) => {
    const s = v.slots[i];
    return h('div', { class: 'pair' + (v.conflicts.includes(i) ? ' conflict' : '') },
      h('div', { class: 'tile cipher' }, c), h('div', { class: 'muted' }, '↑'),
      h('div', { class: 'slot', 'data-drop': `slot${i}`, tabindex: '0', role: 'group', 'aria-label': `拓印第 ${i + 1} 個字母 ${c} 下方的位置` }, s ? h('div', { class: 'tile', 'data-drag': `tile:${s.tile}`, tabindex: '0', role: 'button' }, s.ch) : '　'),
      h('div', { class: 'dist' }, s ? `往後 ${s.dist} 格` : ''));
  }));
  const pool = h('div', { class: 'tile-pool', 'data-drop': 'pool' }, v.tiles.filter((t) => !used.includes(t.id)).map((t) => h('div', { class: 'tile', 'data-drag': `tile:${t.id}`, tabindex: '0', role: 'button', 'aria-label': `字母片 ${t.ch}` }, t.ch)));
  L.k = L.k ?? 0; L.dir = L.dir || 'forward';
  const wheel = h('div', { class: 'stack' + (v.pairsOk ? '' : ' locked-area') },
    v.pairsOk ? null : h('div', { class: 'lock-note' }, '🔒 對照板四組都核對一致後才會解鎖'),
    h('div', { class: 'disc-wrap' }, wheelSvg(L.k, (nk) => { L.k = nk; ctx.rerender(); })),
    h('div', { class: 'row' }, btn('◀ −1', () => { L.k = (L.k + 25) % 26; ctx.rerender(); }, 'small'), h('b', {}, `位移 ${L.k} 格`), btn('+1 ▶', () => { L.k = (L.k + 1) % 26; ctx.rerender(); }, 'small')),
    h('div', { class: 'row' }, h('span', {}, '原名 → 拓印 的方向：'), btn('往後（字母表後面）', () => { L.dir = 'forward'; ctx.rerender(); }, 'small' + (L.dir === 'forward' ? ' primary' : '')), btn('往回（字母表前面）', () => { L.dir = 'back'; ctx.rerender(); }, 'small' + (L.dir === 'back' ? ' primary' : ''))),
    btn('設定字母輪', () => call('wheel', 'wheel', { shift: L.k, dir: L.dir }), 'primary', { disabled: !v.pairsOk }), doneMark(st.wheel), fb(L, 'wheel'));
  L.word = L.word || ['', '', '', ''];
  const inputs = [...v.cabinet].map((c, i) => { const inp = h('input', { maxlength: 1, value: L.word[i], autocapitalize: 'characters', 'aria-label': `密文 ${c} 的原文` }); inp.addEventListener('input', () => { inp.value = inp.value.replace(/[^a-z]/gi, '').slice(-1).toUpperCase(); L.word[i] = inp.value; }); return inp; });
  el.append(
    section('手上的線索', '🧾', h('div', { class: 'row' }, h('div', { class: 'note-card' }, h('small', {}, '維修單（活動 F）'), h('b', { class: 'mono big' }, v.old)), h('div', { class: 'note-card dark' }, h('small', {}, '舊招牌拓印'), h('b', { class: 'mono big' }, v.rubbing)), h('div', { class: 'note-card' }, h('small', {}, '檔案櫃標籤（密文）'), h('b', { class: 'mono big' }, v.cabinet)))),
    section('1. 對照板：把原名的字母片放到拓印下面', '1', h('p', { class: 'muted' }, '每組會顯示「往後幾格」。四組都一致，才能確定位移。'), board, pool, btn('核對四組', () => call('pairs', 'checkPairs')), doneMark(st.pairs), fb(L, 'pairs')),
    section('2. 設定字母輪（外圈＝原文，內圈＝打亂後）', '2', wheel),
    v.wheelOk ? section('3. 反方向轉，解開檔案櫃', '3', h('p', { class: 'muted' }, '在內圈找到密文字母，讀它對到的外圈字母。'), h('div', { class: 'letter-inputs' }, inputs), btn('送出作品名', () => call('decode', 'decode', { word: L.word.join('') }), 'primary'), doneMark(st.unlock), fb(L, 'decode')) : null
  );
}

// ───────── 活動 H ─────────
export function renderH(el, act, ctx) {
  const v = act.view, L = ctx.local, st = act.steps || {};
  const call = (key, op, data) => caller(ctx, L, key, op, data)();
  const picker = h('div', { class: 'archives' }, v.archives.map((n) => h('button', { type: 'button', class: 'archive' + (v.picked === n ? ' on' : ''), onclick: () => call('pick', 'pick', { name: n }), 'aria-label': `封存圖 ${n}` },
    h('img', { src: ctx.img('/api/img/archive', { name: n }), alt: '', loading: 'lazy' }), h('b', {}, n))));
  el.append(section('1. 從背包選出正確的封存圖', '1', picker, doneMark(st.pick), fb(L, 'pick')));
  if (!v.pickOk) return;
  // 檢視器：放大、平移、通道、對比
  const W = 900, H = 700;
  L.ch = L.ch || 'RGB'; L.k = L.k || 1; L.z = L.z || 1; L.ox = L.ox || 0; L.oy = L.oy || 0;
  const cv = h('canvas', { width: W, height: H, role: 'img', 'aria-label': `封存圖 ${v.art}，目前通道 ${L.ch}，對比 ${L.k} 倍，放大 ${L.z} 倍。看不到畫面時請用下方文字探索模式。` });
  const view = h('div', { class: 'viewer', tabindex: '0', 'aria-label': '檢視器：方向鍵移動、+／- 放大縮小' }, cv);
  const draw = () => {
    const src = L.src; if (!src) return;
    const off = L.off || (L.off = document.createElement('canvas')); off.width = W; off.height = H;
    const oc = off.getContext('2d'); const dst = oc.createImageData(W, H); channelContrast(src, dst, L.ch === 'RGB' ? null : L.ch, L.k); oc.putImageData(dst, 0, 0);
    const mx = W - W / L.z, my = H - H / L.z; L.ox = Math.max(0, Math.min(mx, L.ox)); L.oy = Math.max(0, Math.min(my, L.oy));
    const c = cv.getContext('2d'); c.imageSmoothingEnabled = L.z < 2; c.drawImage(off, L.ox, L.oy, W / L.z, H / L.z, 0, 0, W, H);
  };
  if (L.src && L.srcName === v.picked) requestAnimationFrame(draw);
  else { const im = new Image(); im.onload = () => { const t = document.createElement('canvas'); t.width = W; t.height = H; const tc = t.getContext('2d'); tc.drawImage(im, 0, 0, W, H); L.src = tc.getImageData(0, 0, W, H); L.srcName = v.picked; draw(); }; im.src = ctx.img('/api/img/archive', { name: v.picked }); }
  let tTimer;
  const report = () => { clearTimeout(tTimer); tTimer = setTimeout(() => ctx.call('tool', { channel: L.ch, contrast: L.k }).catch(() => { }), 500); };
  const setZ = (z, cx = 0.5, cy = 0.5) => { const o = L.z; L.z = Math.max(1, Math.min(5, z)); L.ox += (W / o - W / L.z) * cx; L.oy += (H / o - H / L.z) * cy; draw(); zOut.textContent = `×${L.z}`; };
  let drag = null;
  view.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, ox: L.ox, oy: L.oy }; view.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', (e) => { if (!drag) return; const r = cv.getBoundingClientRect(); const f = W / r.width / L.z; L.ox = drag.ox - (e.clientX - drag.x) * f; L.oy = drag.oy - (e.clientY - drag.y) * f; draw(); });
  view.addEventListener('pointerup', () => { drag = null; });
  view.addEventListener('keydown', (e) => { const s = 80 / L.z; const m = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key]; if (m) { L.ox += m[0]; L.oy += m[1]; draw(); e.preventDefault(); } if (e.key === '+' || e.key === '=') { setZ(L.z + 0.5); e.preventDefault(); } if (e.key === '-') { setZ(L.z - 0.5); e.preventDefault(); } });
  const zOut = h('output', {}, `×${L.z}`);
  const zoomR = h('input', { type: 'range', min: 1, max: 5, step: 0.5, value: L.z, id: 'h-zoom', oninput: (e) => setZ(Number(e.target.value)) });
  const conOut = h('output', {}, `×${L.k}`);
  const conR = h('input', { type: 'range', min: 1, max: 30, step: 1, value: L.k, id: 'h-con', oninput: (e) => { L.k = Number(e.target.value); conOut.textContent = `×${L.k}`; draw(); report(); } });
  const chBtns = h('div', { class: 'row', role: 'radiogroup', 'aria-label': '顏色通道' }, [['RGB', '全彩'], ['R', '紅色通道'], ['G', '綠色通道'], ['B', '藍色通道']].map(([c, t]) =>
    btn(t, () => { L.ch = c; ctx.rerender(); report(); }, 'small chbtn ch-' + c + (L.ch === c ? ' primary' : ''), { 'aria-pressed': String(L.ch === c) })));
  // 文字探索（讀屏等效路線）
  L.ex = L.ex || { region: 'br', channel: 'RGB', contrast: '1', zoom: '1' };
  const sel = (key, opts, label) => h('label', { class: 'field' }, h('span', {}, label), h('select', { class: 'input', onchange: (e) => { L.ex[key] = e.target.value; } }, opts.map(([v2, t]) => h('option', { value: v2, selected: L.ex[key] === v2 }, t))));
  const explore = h('details', { class: 'section', open: L.exOpen || null, ontoggle: (e) => { L.exOpen = e.target.open; } }, h('summary', {}, '♿ 文字探索模式（讀屏或看不清畫面時使用，會讀出同一份證據）'),
    h('div', { class: 'grid2' }, sel('region', [['tl', '畫框左上角'], ['tr', '畫框右上角'], ['bl', '畫框左下角'], ['br', '畫框右下角（裁切記號）'], ['center', '作品主體']], '區域'),
      sel('channel', [['RGB', '全彩'], ['R', '紅色通道'], ['G', '綠色通道'], ['B', '藍色通道']], '通道'),
      sel('contrast', [['1', '原始'], ['5', '中'], ['20', '高']], '對比'), sel('zoom', [['1', '原尺寸'], ['3', '放大 3 倍']], '放大')),
    btn('檢查這個區域', async () => { try { const r = await ctx.call('explore', { region: L.ex.region, channel: L.ex.channel, contrast: Number(L.ex.contrast), zoom: Number(L.ex.zoom) }); L.exText = r.text || r.msg; ctx.rerender(); } catch (e) { L.exText = e.message; ctx.rerender(); } }),
    h('div', { class: 'feedback info', role: 'status', 'aria-live': 'polite' }, L.exText || ''));
  // 證據板
  L.ver = L.ver || ''; L.scope = L.scope || ''; L.code = L.code || '';
  const evb = h('div', { class: 'stack' },
    h('div', { class: 'grid3' },
      h('label', { class: 'field' }, h('span', {}, '核准的版本'), h('select', { class: 'input', onchange: (e) => { L.ver = e.target.value; } }, [['', '（選）'], ['V1', 'V1'], ['V2', 'V2']].map(([a, t]) => h('option', { value: a, selected: L.ver === a }, t)))),
      h('label', { class: 'field' }, h('span', {}, '授權範圍'), h('select', { class: 'input', onchange: (e) => { L.scope = e.target.value; } }, h('option', { value: '' }, '（選）'), v.scopes.map((s) => h('option', { value: s, selected: L.scope === s }, s)))),
      h('label', { class: 'field' }, h('span', {}, '簽收碼'), h('input', { class: 'input mono', value: L.code, oninput: (e) => { L.code = e.target.value; }, autocapitalize: 'characters' }))),
    btn('放進證據板，和發布預覽比較', () => call('submit', 'submit', { version: L.ver, scope: L.scope, code: L.code }), 'primary'), doneMark(st.submit), fb(L, 'submit'));
  L.sent = L.sent || '';
  el.append(
    section('2. 檢查封存圖', '2', h('p', { class: 'story' }, v.cropLog),
      h('div', { class: 'tools' }, chBtns, h('div', { class: 'slider-row' }, h('label', { for: 'h-con' }, '◐ 對比'), conR, conOut), h('div', { class: 'slider-row' }, h('label', { for: 'h-zoom' }, '🔍 放大'), zoomR, zOut),
        h('div', { class: 'row' }, btn('移到裁切記號附近', () => { L.z = 1.5; L.ox = W; L.oy = H; draw(); zOut.textContent = '×1.5'; }, 'small'), btn('看全圖', () => { L.z = 1; L.ox = 0; L.oy = 0; draw(); zOut.textContent = '×1'; }, 'small'))),
      view, explore),
    section('3. 比較發布預覽', '3', h('p', { class: 'muted' }, `排程：${v.publishPlan}`), h('div', { class: 'versions' },
      h('figure', {}, h('img', { src: ctx.img('/api/img/v1'), alt: `V1 發布預覽：背景有化妝鏡` }), h('figcaption', {}, 'V1（排程中）')),
      h('figure', {}, h('img', { src: ctx.img('/api/img/v2'), alt: 'V2 發布預覽：素面背景' }), h('figcaption', {}, 'V2')))),
    section('4. 把發現放進證據板', '4', evb),
    v.submitOk ? section('5. 交給策展人前，用一句話說明', '5', h('div', { class: 'sentence' }, '我認為應使用 V2，因為畫框中的核准紀錄寫 ',
      h('input', { class: 'input', value: L.sent, oninput: (e) => { L.sent = e.target.value; }, 'aria-label': '核准紀錄寫了什麼', placeholder: '把你讀到的內容寫進來' })),
      btn('送出說明', () => call('sentence', 'sentence', { text: `我認為應使用 V2，因為畫框中的核准紀錄寫 ${L.sent}` }), 'primary'), doneMark(st.explainH), fb(L, 'sentence')) : null
  );
}

// ───────── 活動 I ─────────
export function renderI(el, act, ctx) {
  const v = act.view, L = ctx.local, st = act.steps || {};
  const call = (key, op, data) => caller(ctx, L, key, op, data)();
  bindDnD(el, (drag, drop) => {
    const item = drag.replace('ver:', ''); const fact = drag.startsWith('fact:') ? drag.replace('fact:', '') : null;
    if (fact) { call('facts', 'fact', { stmt: fact, col: drop === 'pool' ? null : drop }); return; }
    if (drop === 'queue') call('pub', 'queue', { item, action: 'add' });
    if (drop === 'out') call('pub', 'queue', { item, action: 'remove' });
  });
  const checks = v.checks.map((c) => h('div', { class: 'check-q' + (v.wrongChecks.includes(c.id) ? ' wrong' : '') }, h('b', {}, c.q),
    radioGroup('ck-' + c.id, c.opts, c.ans, (a) => call('checks', 'check', { item: c.id, ans: a }))));
  const verChip = (x) => h('div', { class: 'tile wide', 'data-drag': `ver:${x}`, tabindex: '0', role: 'button', 'aria-label': `版本 ${x}` }, x);
  L.note = L.note ?? v.note ?? '';
  const work = h('div', { class: 'stack' },
    h('div', { class: 'grid2' },
      h('div', { class: 'zone', 'data-drop': 'queue', tabindex: '0', 'aria-label': '發布佇列' }, h('div', { class: 'zone-label' }, '📤 發布佇列（今晚 19:00 上線）'), h('div', { class: 'zone-body' }, v.queue.map(verChip))),
      h('div', { class: 'zone', 'data-drop': 'out', tabindex: '0', 'aria-label': '撤下區' }, h('div', { class: 'zone-label' }, '🗂 撤下／備用'), h('div', { class: 'zone-body' }, v.pool.map(verChip)))),
    h('fieldset', { class: 'scopes' }, h('legend', {}, '公開範圍（只勾作者核准的）'), v.scopes.map((s) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: v.chosenScopes.includes(s), onchange: (e) => { const set = new Set(v.chosenScopes); e.target.checked ? set.add(s) : set.delete(s); call('pub', 'scopes', { scopes: [...set] }); } }), s))),
    h('label', { class: 'field' }, h('span', {}, '事件備註（給下一班）'), h('textarea', { class: 'input', rows: 2, oninput: (e) => { L.note = e.target.value; }, onchange: () => call('pub', 'note', { text: L.note }) }, L.note)),
    btn('預覽並發布', async () => { await ctx.call('note', { text: L.note }).catch(() => { }); call('pub', 'publish'); }, 'primary'), doneMark(st.publish), fb(L, 'pub'),
    v.consequences.length ? h('ul', { class: 'consequences' }, v.consequences.map((c) => h('li', {}, c))) : null);
  const facts = h('div', {}, zone('句子', 'pool', ...v.facts.filter((f) => !f.at).map((f) => chip(f.text, `fact:${f.id}`))),
    h('div', { class: 'zones2' }, [['fact', '事實（有證據）'], ['guess', '推測（還沒證據）']].map(([c, t]) => zone(t, c, ...v.facts.filter((f) => f.at === c).map((f) => chip(f.text, `fact:${f.id}`, { wrong: v.wrongFacts.includes(f.id) }))))));
  el.append(
    section('1. 發布前檢查三件事', '1', ...checks, btn('完成檢查', () => call('checks', 'checkList')), doneMark(st.checklist), fb(L, 'checks')),
    section('2. 發布工作台：親手撤下 V1、加入 V2、選範圍、寫備註', '2', work),
    section('3. 事實板：分清楚事實和推測', '3', facts, btn('檢查事實板', () => call('facts', 'checkFacts')), doneMark(st.facts), fb(L, 'facts')),
    section('4. 危機簡報（每組一位用 30 秒口頭報告）', '4', scaffold(L, 'brief', v.blanks), btn('提交簡報', () => call('brief', 'brief', { blanks: L.brief }), 'primary'), doneMark(st.brief), fb(L, 'brief'))
  );
  if (v.finale) el.append(h('div', { class: 'finale' }, h('div', { class: 'finale-title' }, '🎉 城市創作節開幕了！'),
    h('p', {}, `大螢幕輪播的是作者核准的「${v.finale.art}」V2，只出現在「${v.finale.scope}」。你們的色塊人站在作品旁邊。`),
    h('p', { class: 'quote' }, '看見線索，先查證；看見作品，也尊重作者的同意。')));
}
