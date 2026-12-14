// 各關解碼工具。工具只處理「自己的卡」；答案對不對由伺服器判斷。
// 解出的結果變成一張「結果晶片」，可拖到黑板（或按「放到第 n 格」）。
import { h, MORSE, b64decode, playMorse, sfx, settings, toast } from './common.js';

const btn = (label, onclick, cls = '', attrs = {}) => h('button', { type: 'button', class: 'btn ' + cls, onclick, ...attrs }, label);
// 結果晶片＋放上黑板按鈕
export function outChip(ctx, zone, value, { note } = {}) {
  const key = `out:${zone}:${ctx.no}`;
  ctx.outs[key] = value;
  const mySlot = ctx.no;
  return h('div', { class: 'out' },
    h('div', { class: 'out-head' }, '你的解碼結果', note ? h('small', {}, note) : null),
    h('div', { class: 'row' },
      h('span', { class: 'chip-out', 'data-drag': key, tabindex: '0', role: 'button', 'aria-label': `結果晶片：${value}。拖到黑板，或按右邊的按鈕` }, value),
      btn(`放到黑板第 ${mySlot} 格`, () => ctx.place(zone, mySlot, value), 'primary')),
    h('p', { class: 'tip' }, '也可以把晶片拖到黑板上的格子。'));
}

// ───────── 第 1 關：Base64 解碼器 ─────────
export function b64Tool(el, item, ctx) {
  const L = ctx.L;
  const card = h('span', { class: 'chip-card', 'data-drag': `card:${ctx.no}`, tabindex: '0', role: 'button', 'aria-label': `你的信件片段 ${item.cipher}，拖進解碼器` }, item.cipher);
  const slot = h('div', { class: 'decoder' + (L.inDec ? ' filled' : ''), 'data-drop': `decoder:${ctx.no}`, tabindex: '0', 'aria-label': '解碼器入口' },
    L.inDec ? h('code', {}, L.inDec) : h('span', { class: 'muted' }, '把信件片段拖到這裡'));
  ctx.regDrop((d, z) => { if (d === `card:${ctx.no}` && z === `decoder:${ctx.no}`) { L.inDec = item.cipher; L.res = null; ctx.rerender(); return true; } });
  const run = () => {
    const r = b64decode(L.inDec || '');
    if (r.error) { L.res = { error: r.error }; } else { L.res = { text: r.text }; ctx.call('tool', { what: 'b64', input: L.inDec, no: ctx.no }); sfx.click(); }
    ctx.rerender();
  };
  el.append(
    h('div', { class: 'tool-row' }, h('div', {}, h('small', { class: 'lbl' }, '你的信件片段'), card),
      h('div', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
      h('div', { class: 'grow' }, h('small', { class: 'lbl' }, 'Base64 解碼器'), slot)),
    h('div', { class: 'row' }, btn('放進解碼器', () => { L.inDec = item.cipher; L.res = null; ctx.rerender(); }, 'quiet small', { 'aria-label': '不用拖曳，直接把卡片放進解碼器' }),
      btn('解碼', run, L.inDec && !L.res ? 'primary' : '', { disabled: !L.inDec }), L.inDec ? btn('清空', () => { L.inDec = null; L.res = null; ctx.rerender(); }, 'quiet small') : null),
    L.res?.error ? h('div', { class: 'feedback no' }, L.res.error) : null,
    L.res?.text != null ? outChip(ctx, 'main', L.res.text, { note: '解碼器輸出' }) : null);
}

// ───────── 第 2 關：燈板＋位值加總器＋ASCII 表 ─────────
const PV = [128, 64, 32, 16, 8, 4, 2, 1];
export function bitsTool(el, item, ctx) {
  const L = ctx.L;
  L.lamps = L.lamps || '00000000';
  L.adds = L.adds || [];
  const lampsOk = !!L.lampsChecked && L.lamps === item.bits; // 要按「核對燈板」，伺服器才記錄這一步
  const lamps = h('div', { class: 'lamps', role: 'group', 'aria-label': '燈板' }, PV.map((v, i) => h('div', { class: 'lamp-cell' },
    h('small', {}, v),
    h('button', { type: 'button', class: 'lamp' + (L.lamps[i] === '1' ? ' on' : ''), 'aria-pressed': String(L.lamps[i] === '1'), 'aria-label': `位值 ${v} 的燈，${L.lamps[i] === '1' ? '亮' : '暗'}`, disabled: lampsOk,
      onclick: () => { L.lamps = L.lamps.slice(0, i) + (L.lamps[i] === '1' ? '0' : '1') + L.lamps.slice(i + 1); sfx.click(); ctx.rerender(); } }),
    h('code', {}, L.lamps[i]))));
  const checkLamps = () => { ctx.call('tool', { what: 'lamps', bits: L.lamps, no: ctx.no }); if (L.lamps === item.bits) { sfx.ok(); L.lampMsg = null; L.lampsChecked = true; } else { sfx.no(); const diff = [...item.bits].findIndex((b, i) => b !== L.lamps[i]); L.lampMsg = `還沒對齊：從左邊數第 ${diff + 1} 格（位值 ${PV[diff]}）和卡片不一樣。`; } ctx.rerender(); };
  const parts = [h('div', { class: 'step-h' }, h('b', {}, '1. 照卡片點亮燈板'), h('small', {}, '1＝亮，0＝暗')), lamps];
  if (!lampsOk) parts.push(btn('核對燈板', checkLamps, 'primary'), L.lampMsg ? h('div', { class: 'feedback no' }, L.lampMsg) : null);
  else {
    const sum = L.adds.reduce((a, b) => a + b, 0);
    const lit = PV.filter((_, i) => item.bits[i] === '1');
    parts.push(h('div', { class: 'feedback ok' }, '✓ 燈板和卡片一致'),
      h('div', { class: 'step-h' }, h('b', {}, '2. 位值加總器'), h('small', {}, '點亮燈上方的位值，把它們加進來')),
      h('div', { class: 'row' }, lit.map((v) => btn(`＋${v}`, () => { if (!L.adds.includes(v)) { L.adds.push(v); sfx.click(); ctx.rerender(); } }, L.adds.includes(v) ? 'on small' : 'small', { disabled: L.sumOk || L.adds.includes(v) })),
        L.adds.length && !L.sumOk ? btn('清除', () => { L.adds = []; ctx.rerender(); }, 'quiet small') : null),
      h('div', { class: 'adder', 'aria-live': 'polite' }, L.adds.length ? `${L.adds.join(' ＋ ')} ＝ ${sum}` : '還沒加入任何位值'),
      !L.sumOk ? btn('送出總和', async () => { const r = await ctx.call('tool', { what: 'sum', value: sum, no: ctx.no }); L.sumOk = r.ok; L.sumMsg = r.ok ? null : r.msg; (r.ok ? sfx.ok : sfx.no)(); ctx.rerender(); }, 'primary', { disabled: !L.adds.length }) : null,
      L.sumMsg ? h('div', { class: 'feedback no' }, L.sumMsg) : null);
    if (L.sumOk) {
      parts.push(h('div', { class: 'feedback ok' }, `✓ 這一排代表數字 ${sum}`),
        h('div', { class: 'step-h' }, h('b', {}, '3. 查 ASCII 表'), h('small', {}, `找到數字 ${sum}，點它對應的字母`)),
        asciiTable((ch) => { L.ch = ch; ctx.call('tool', { what: 'ascii', ch, no: ctx.no }); ctx.rerender(); }, L.ch));
      if (L.ch) parts.push(outChip(ctx, 'main', L.ch, { note: `也可以放完整二進位：${item.bits}` }));
    }
  }
  el.append(...parts);
}
function asciiTable(pick, chosen) {
  const cells = [];
  for (let c = 65; c <= 90; c++) cells.push(h('button', { type: 'button', class: 'ascii' + (chosen === String.fromCharCode(c) ? ' on' : ''), 'aria-label': `${c} 對應 ${String.fromCharCode(c)}`, onclick: () => pick(String.fromCharCode(c)) }, h('small', {}, c), h('b', {}, String.fromCharCode(c))));
  return h('div', { class: 'ascii-table', role: 'group', 'aria-label': 'ASCII 對照表（65 到 90）' }, cells);
}

// ───────── 第 3 關：摩斯播放器＋摩斯表；字母輪 ─────────
export function morseTool(el, item, ctx) {
  const L = ctx.L; L.m = L.m || '';
  const letters = item.morse.split(' / ');
  const light = h('div', { class: 'flash', 'aria-hidden': 'true' });
  const bars = h('div', { class: 'bars', 'aria-label': `靜態長短條：${letters.map((g) => g.split('').map((c) => (c === '.' ? '短' : '長')).join('')).join('，下一個字母，')}` },
    letters.map((g, i) => [i ? h('span', { class: 'gap' }, '/') : null, ...g.split('').map((c) => h('i', { class: c === '.' ? 'dot' : 'dash' }))]));
  let player = null;
  const play = (slow) => { player?.stop(); const code = letters.join(' '); player = playMorse(code, { unit: slow ? 480 : 260, onLight: (on) => light.classList.toggle('on', on) }); };
  const table = h('div', { class: 'morse-table', role: 'group', 'aria-label': '摩斯表：點一個字母把它加到結果' }, Object.entries(MORSE).map(([k, v]) =>
    h('button', { type: 'button', class: 'mt', 'aria-label': `${k}：${v.split('').map((c) => (c === '.' ? '短' : '長')).join('')}`, onclick: () => { L.m += k; sfx.click(); ctx.call('tool', { what: 'morse', text: L.m, no: ctx.no }); ctx.rerender(); } }, h('b', {}, k), h('code', {}, v.replace(/\./g, '·').replace(/-/g, '－')))));
  el.append(
    h('div', { class: 'morse-card' }, h('div', { class: 'row' }, light, h('div', {}, h('small', { class: 'lbl' }, '你的燈號（點線版）'), h('code', { class: 'big-code' }, item.morse.replace(/\./g, '·').replace(/-/g, '－')), h('div', { class: 'muted' }, `共 ${letters.length} 個字母，用 / 分開`)))),
    bars,
    h('div', { class: 'row' }, btn('▶ 播放燈號', () => play(false), 'small'), btn('▶ 慢速播放', () => play(true), 'small'), settings.mute ? h('small', { class: 'muted' }, '目前靜音：看燈號和長短條') : null),
    h('div', { class: 'step-h' }, h('b', {}, '查摩斯表'), h('small', {}, '·＝短，－＝長')), table,
    h('div', { class: 'row' }, h('span', { class: 'adder' }, L.m || '（還沒有字母）'), L.m ? btn('⌫ 刪一個', () => { L.m = L.m.slice(0, -1); ctx.rerender(); }, 'quiet small') : null),
    L.m.length === letters.length ? outChip(ctx, 'morse', L.m) : h('p', { class: 'tip' }, `再查 ${letters.length - L.m.length} 個字母，就能放上黑板。`));
}
export function caesarTool(el, item, ctx) {
  const L = ctx.L; L.off = L.off ?? 0; L.c = L.c || '';
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const plainOf = (ch) => A[(A.indexOf(ch) + L.off + 26) % 26];
  const wheel = h('div', { class: 'wheel', 'aria-label': `字母輪：目前${L.off < 0 ? `往回 ${-L.off} 格` : L.off > 0 ? `往前 ${L.off} 格` : '沒有移動'}` },
    h('div', { class: 'ring' }, [...A].map((ch) => h('span', { class: item.cipher.includes(ch) ? 'hl' : '' }, ch))),
    h('div', { class: 'ring inner' }, [...A].map((ch) => h('span', {}, plainOf(ch)))));
  const setOff = (d) => { L.off = Math.max(-25, Math.min(25, L.off + d)); L.c = ''; sfx.click(); ctx.call('tool', { what: 'wheel', shift: Math.abs(L.off), dir: L.off < 0 ? 'back' : 'fwd', no: ctx.no }); ctx.rerender(); };
  el.append(
    h('div', { class: 'tool-row' }, h('div', {}, h('small', { class: 'lbl' }, '你的凱薩片段'), h('span', { class: 'chip-card' }, item.cipher))),
    h('div', { class: 'step-h' }, h('b', {}, '轉字母輪'), h('small', {}, '上排是密文，下排是轉回去的字母')),
    wheel,
    h('div', { class: 'row' }, btn('◀ 往回轉 1 格', () => setOff(-1), 'small'), h('b', { class: 'wheel-state', 'aria-live': 'polite' }, L.off === 0 ? '沒有移動' : L.off < 0 ? `往回 ${-L.off} 格` : `往前 ${L.off} 格`), btn('往前轉 1 格 ▶', () => setOff(1), 'small')),
    h('details', { class: 'more' }, h('summary', {}, '看字母表怎麼繞一圈'), h('p', {}, '字母表是一圈：Z 往後一格是 A。例如往後移 3 格：X→A、Y→B、Z→C；往回 3 格：A→X、B→Y、C→Z。')),
    h('div', { class: 'step-h' }, h('b', {}, '逐字轉換'), h('small', {}, '點你的密文字母，下排對到哪個就加進結果')),
    h('div', { class: 'row' }, [...item.cipher].map((ch, i) => btn(`${ch} → ${plainOf(ch)}`, () => { if (L.c.length === i) { L.c += plainOf(ch); ctx.call('tool', { what: 'caesar', text: L.c, no: ctx.no }); ctx.rerender(); } }, L.c.length > i ? 'on small' : 'small', { disabled: L.c.length !== i }))),
    h('div', { class: 'row' }, h('span', { class: 'adder' }, L.c || '（還沒有字母）'), L.c ? btn('重來', () => { L.c = ''; ctx.rerender(); }, 'quiet small') : null),
    L.c.length === item.cipher.length ? outChip(ctx, 'caesar', L.c) : null);
}

// ───────── 第 4 關：海報檢視器 ─────────
const REG = { tl: [0, 0], tc: [1, 0], tr: [2, 0], ml: [0, 1], mc: [1, 1], mr: [2, 1], bl: [0, 2], bc: [1, 2], br: [2, 2] };
const REG_NAME = { tl: '左上區域', tc: '上方中間', tr: '右上區域', ml: '左側中間', mc: '中央畫框', mr: '右側中間', bl: '左下區域', bc: '下方中間', br: '右下區域' };
const CH = { all: '全彩', R: '紅色通道', G: '綠色通道', B: '藍色通道' };
let posterImg = null, posterSrc = '';
export function stegoTool(el, item, ctx) {
  const L = ctx.L; L.reg = L.reg || null; L.ch = L.ch || 'all'; L.k = L.k || 1;
  const cv = h('canvas', { class: 'viewer', width: 640, height: 480, role: 'img', 'aria-label': L.reg ? `海報 ${REG_NAME[L.reg]}，${CH[L.ch]}，對比 ${L.k}` : '整張海報' });
  const draw = () => {
    const g = cv.getContext('2d', { willReadFrequently: true });
    if (!posterImg?.complete || !posterImg.naturalWidth) return;
    if (!L.reg) { cv.width = 960; cv.height = 720; g.drawImage(posterImg, 0, 0); return; }
    const [c, r] = REG[L.reg]; cv.width = 320; cv.height = 240;
    g.drawImage(posterImg, c * 320, r * 240, 320, 240, 0, 0, 320, 240);
    if (L.ch === 'all' && L.k === 1) return;
    const im = g.getImageData(0, 0, 320, 240), d = im.data;
    const ci = { R: 0, G: 1, B: 2 }[L.ch];
    // 以區域中間的平均值為中心，放大差距
    const avg = [0, 0, 0]; let n = 0;
    for (let y = 70; y < 170; y += 2) for (let x = 40; x < 280; x += 2) { const o = (y * 320 + x) * 4; avg[0] += d[o]; avg[1] += d[o + 1]; avg[2] += d[o + 2]; n++; }
    avg.forEach((_, i) => { avg[i] /= n; });
    for (let i = 0; i < d.length; i += 4) {
      if (ci === undefined) for (let j = 0; j < 3; j++) d[i + j] = Math.max(0, Math.min(255, (d[i + j] - avg[j]) * L.k + 128));
      else { const v = Math.max(0, Math.min(255, (d[i + ci] - avg[ci]) * L.k + 128)); d[i] = d[i + 1] = d[i + 2] = v; }
    }
    g.putImageData(im, 0, 0);
  };
  const src = ctx.img('/api/img/poster');
  if (posterSrc !== src) { posterSrc = src; posterImg = new Image(); posterImg.onload = () => draw(); posterImg.src = src; }
  let sendT = 0;
  const report = () => { clearTimeout(sendT); sendT = setTimeout(() => ctx.call('tool', { what: 'view', region: L.reg, channel: L.ch === 'all' ? 'all' : L.ch, contrast: L.k, no: ctx.no }), 400); };
  const regBtns = h('div', { class: 'reg-grid', role: 'group', 'aria-label': '選擇海報區域' }, Object.keys(REG).sort((a, b) => (REG[a][1] - REG[b][1]) || (REG[a][0] - REG[b][0])).map((k) =>
    h('button', { type: 'button', class: (L.reg === k ? 'on ' : '') + (item.region === k ? 'mine' : ''), 'aria-pressed': String(L.reg === k), onclick: () => { L.reg = k; report(); ctx.rerender(); } }, REG_NAME[k], item.region === k ? h('small', {}, '你的卡') : null)));
  const chBtns = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': '顏色通道' }, Object.entries(CH).map(([k, t]) =>
    h('button', { type: 'button', role: 'radio', 'aria-checked': String(L.ch === k), class: (L.ch === k ? 'on ' : '') + 'ch-' + k, onclick: () => { L.ch = k; report(); ctx.rerender(); } }, t)));
  const slider = h('input', { type: 'range', min: 1, max: 40, value: L.k, id: 'contrast', 'aria-label': '對比', oninput: (e) => { L.k = Number(e.target.value); lab.textContent = `對比 ${L.k}`; draw(); report(); } });
  const lab = h('b', {}, `對比 ${L.k}`);
  // 文字探索模式（讀屏、非視覺）：伺服器依「區域＋通道＋對比」讀出同一份內容
  const tm = h('details', { class: 'more textmode', open: L.tmOpen || null, ontoggle: (e) => { L.tmOpen = e.target.open; } }, h('summary', {}, '文字探索模式（讀屏可用）'),
    h('div', { class: 'row' },
      h('label', {}, '區域 ', h('select', { 'aria-label': '區域', onchange: (e) => { L.tReg = e.target.value; } }, h('option', { value: '' }, '選擇'), Object.entries(REG_NAME).map(([k, t]) => h('option', { value: k, selected: L.tReg === k || null }, t)))),
      h('label', {}, '通道 ', h('select', { 'aria-label': '通道', onchange: (e) => { L.tCh = e.target.value; } }, h('option', { value: '' }, '選擇'), ['R', 'G', 'B', 'all'].map((k) => h('option', { value: k, selected: L.tCh === k || null }, CH[k])))),
      h('label', {}, '對比 ', h('select', { 'aria-label': '對比', onchange: (e) => { L.tK = e.target.value; } }, [1, 5, 10, 20, 30].map((k) => h('option', { value: k, selected: String(L.tK) === String(k) || null }, k)))),
      btn('讀取這個區域', async () => { const r = await ctx.call('tool', { what: 'view', text: true, region: L.tReg, channel: L.tCh, contrast: L.tK || 1, no: ctx.no }); L.tRead = r.read; ctx.rerender(); }, 'small')),
    L.tRead ? h('p', { class: 'readout', role: 'status' }, L.tRead) : null);
  const word = h('input', { class: 'input mono', value: L.word || '', placeholder: '把看到的字寫在這裡', 'aria-label': '看到的字', maxlength: 20, oninput: (e) => { L.word = e.target.value.toUpperCase(); } });
  el.append(
    h('div', { class: 'tool-row' }, h('div', {}, h('small', { class: 'lbl' }, '你的區域卡'), h('span', { class: 'chip-card' }, `${item.regionName}＋${item.channelName}`))),
    h('div', { class: 'step-h' }, h('b', {}, '1. 選區域'), L.reg ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { L.reg = null; ctx.rerender(); } }, '看整張海報') : null), regBtns,
    h('div', { class: 'step-h' }, h('b', {}, '2. 選通道'), h('small', {}, '按鈕上有文字，不用分辨顏色')), chBtns,
    h('div', { class: 'step-h' }, h('b', {}, '3. 拉高對比'), lab), slider,
    h('div', { class: 'viewer-wrap' }, cv),
    tm,
    h('div', { class: 'step-h' }, h('b', {}, '4. 寫下你看到的字')),
    h('div', { class: 'row' }, word, btn('做成結果晶片', () => { if (!(L.word || '').trim()) { toast('先寫下你看到的字'); return; } L.chip = L.word.trim(); ctx.rerender(); }, 'small')),
    L.chip ? outChip(ctx, 'main', L.chip) : null);
  queueMicrotask(draw);
}

export const TOOLS = { b64: b64Tool, bits: bitsTool, morse: morseTool, caesar: caesarTool, stego: stegoTool };
