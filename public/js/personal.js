// 個人畫面：角色工作室、前測、操作教學、幕後反思、後測與回饋、個人回顧明信片
import { h, api, store, toast, sfx, drawBlockman, roundRect } from './common.js';
import { section, btn, radioGroup } from './ui.js';

// 色票：有文字名稱與圖樣，不只靠顏色
const SWATCH = {
  head: [['#ffd166', '奶油黃', '●'], ['#ffadad', '蜜桃粉', '▲'], ['#caffbf', '薄荷綠', '■'], ['#9bf6ff', '天空藍', '◆'], ['#ffc6ff', '丁香紫', '★'], ['#f4a261', '杏桃橘', '✚'], ['#e9c46a', '芥末黃', '◐'], ['#d8e2dc', '霧灰', '○']],
  body: [['#4cc9f0', '湖水藍', '●'], ['#f72585', '桃紅', '▲'], ['#7209b7', '葡萄紫', '■'], ['#06d6a0', '翡翠綠', '◆'], ['#ef476f', '西瓜紅', '★'], ['#118ab2', '深海藍', '✚'], ['#ff9f1c', '南瓜橘', '◐'], ['#2b2d42', '墨黑', '○']],
  feet: [['#3a3a5c', '夜藍', '●'], ['#264653', '墨綠', '▲'], ['#6d597a', '灰紫', '■'], ['#9d0208', '磚紅', '◆'], ['#495057', '石灰', '★'], ['#7f5539', '咖啡', '✚'], ['#023047', '海軍', '◐'], ['#ffffff', '白', '○']]
};
const OPTS = {
  hair: [['none', '光頭'], ['short', '短髮'], ['pony', '馬尾'], ['spiky', '刺蝟頭'], ['bun', '包包頭'], ['cap', '鴨舌帽']],
  face: [['smile', '微笑'], ['wink', '眨眼'], ['wow', '驚訝'], ['cool', '墨鏡酷臉'], ['calm', '瞇眼']],
  acc: [['none', '無'], ['glasses', '眼鏡'], ['headset', '耳機'], ['bow', '蝴蝶結'], ['scarf', '圍巾']],
  pattern: [['none', '素面'], ['stripes', '斜紋'], ['dots', '圓點'], ['check', '格子'], ['star', '星星']]
};
export const DEFAULT_AVATAR = { head: '#ffd166', body: '#4cc9f0', feet: '#3a3a5c', hair: 'short', face: 'smile', acc: 'none', pattern: 'none', drawing: null };

export function avatarStudio(ctx, onSaved) {
  const L = ctx.local;
  L.av = L.av || { ...DEFAULT_AVATAR, ...(ctx.me.avatar || {}) };
  const av = L.av;
  const preview = h('canvas', { width: 220, height: 280, class: 'av-preview', role: 'img', 'aria-label': '色塊人即時預覽' });
  const drawPreview = () => { const c = preview.getContext('2d'); c.clearRect(0, 0, 220, 280); drawBlockman(c, 110, 262, 100, av, {}); };
  // 自由畫布（身體圖案）
  const PW = 96, PH = 72;
  const pad = h('canvas', { width: PW * 4, height: PH * 4, class: 'draw-pad', 'aria-label': '自由畫布：在身體上畫圖案。可用滑鼠或手指。' });
  const pc = pad.getContext('2d');
  const hist = L.hist || (L.hist = []), redo = L.redo || (L.redo = []);
  let brush = L.brush || 3, color = L.pcolor || '#ffffff', erase = false, drawing = false, last = null;
  const restore = (url) => { pc.clearRect(0, 0, pad.width, pad.height); if (url) { const im = new Image(); im.onload = () => pc.drawImage(im, 0, 0, pad.width, pad.height); im.src = url; } };
  const snapshot = () => {
    const small = document.createElement('canvas'); small.width = PW; small.height = PH;
    small.getContext('2d').drawImage(pad, 0, 0, PW, PH);
    const blank = !pc.getImageData(0, 0, pad.width, pad.height).data.some((x, i) => i % 4 === 3 && x > 0);
    av.drawing = blank ? null : small.toDataURL('image/png');
    drawPreview();
  };
  restore(av.drawing);
  const pos = (e) => { const r = pad.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * pad.width, y: ((e.clientY - r.top) / r.height) * pad.height }; };
  pad.addEventListener('pointerdown', (e) => { drawing = true; last = pos(e); pad.setPointerCapture(e.pointerId); hist.push(av.drawing); if (hist.length > 30) hist.shift(); redo.length = 0; });
  pad.addEventListener('pointermove', (e) => {
    if (!drawing) return; const p = pos(e);
    pc.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
    pc.strokeStyle = color; pc.lineWidth = brush * 4; pc.lineCap = 'round';
    pc.beginPath(); pc.moveTo(last.x, last.y); pc.lineTo(p.x, p.y); pc.stroke(); last = p;
  });
  const end = () => { if (drawing) { drawing = false; snapshot(); } };
  pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
  const swatchRow = (part) => h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': { head: '頭的顏色', body: '身體的顏色', feet: '腳的顏色' }[part] },
    SWATCH[part].map(([c, name, mark]) => h('button', { type: 'button', class: 'swatch', role: 'radio', 'aria-checked': String(av[part] === c), 'aria-label': name, title: name, style: { background: c },
      onclick: () => { av[part] = c; drawPreview(); render(); } }, h('span', { class: 'sw-mark', 'aria-hidden': 'true' }, mark), h('span', { class: 'sw-name' }, name))));
  const optRow = (key, label) => h('div', { class: 'field' }, h('span', { class: 'lbl' }, label), h('div', { class: 'row', role: 'radiogroup', 'aria-label': label }, OPTS[key].map(([v, t]) => btn(t, () => { av[key] = v; drawPreview(); render(); }, 'small' + (av[key] === v ? ' on' : ''), { role: 'radio', 'aria-checked': String(av[key] === v) }))));
  const PARTS = [['head', '頭部'], ['body', '身體'], ['feet', '雙腳']];
  L.part = L.part || 'head';
  const box = h('div');
  const padTools = () => h('div', { class: 'pad-wrap' }, pad,
    h('div', { class: 'row' },
      h('label', {}, '筆刷 ', h('input', { type: 'range', min: 1, max: 8, value: brush, oninput: (e) => { brush = L.brush = Number(e.target.value); } })),
      h('input', { type: 'color', value: color, 'aria-label': '筆刷顏色', oninput: (e) => { color = L.pcolor = e.target.value; erase = false; } }),
      btn(erase ? '改回畫筆' : '橡皮擦', () => { erase = !erase; render(); }, 'small'),
      btn('撤銷', () => { if (!hist.length) return; redo.push(av.drawing); av.drawing = hist.pop(); restore(av.drawing); drawPreview(); }, 'small'),
      btn('重做', () => { if (!redo.length) return; hist.push(av.drawing); av.drawing = redo.pop(); restore(av.drawing); drawPreview(); }, 'small'),
      btn('清除畫布', () => { hist.push(av.drawing); av.drawing = null; restore(null); drawPreview(); }, 'small')));
  async function finish(useDefault) {
    if (useDefault) { Object.assign(av, DEFAULT_AVATAR); hist.length = 0; restore(null); drawPreview(); }
    try { await ctx.saveAvatar(av, true); sfx.ok(); toast(useDefault ? '已使用預設角色' : '角色完成！'); onSaved?.(); } catch (e) { toast(e.message, 'warn'); }
  }
  function render() {
    box.innerHTML = '';
    const part = L.part;
    const panel = h('div', { class: 'studio-panel', role: 'tabpanel', id: 'av-panel', 'aria-labelledby': 'av-tab-' + part },
      h('p', { class: 'studio-now' }, `選一個${PARTS.find((x) => x[0] === part)[1]}的顏色`),
      swatchRow(part),
      part === 'head' ? h('details', { class: 'more', open: L.moreHead || null, ontoggle: (e) => { L.moreHead = e.target.open; } }, h('summary', {}, '更多造型：髮型、表情、配件'), optRow('hair', '髮型'), optRow('face', '表情'), optRow('acc', '配件')) : null,
      part === 'body' ? h('details', { class: 'more', open: L.moreBody || null, ontoggle: (e) => { L.moreBody = e.target.open; } }, h('summary', {}, '更多造型：身體圖案'), optRow('pattern', '身體圖案')) : null,
      part === 'body' ? h('details', { class: 'more', open: L.padOpen || null, ontoggle: (e) => { L.padOpen = e.target.open; } }, h('summary', {}, '自由畫圖（選用）：在身體上畫自己的圖案'), padTools()) : null,
      part !== 'feet' ? btn(`下一步：${PARTS[PARTS.findIndex((x) => x[0] === part) + 1][1]} →`, () => { L.part = PARTS[PARTS.findIndex((x) => x[0] === part) + 1][0]; render(); }, 'quiet') : null);
    box.append(h('div', { class: 'studio' },
      h('div', { class: 'studio-preview' }, preview, h('p', { class: 'muted' }, '只用暱稱和這個角色，不需要真名或照片。')),
      h('div', { class: 'stack' },
        h('div', { class: 'seg-tabs', role: 'tablist', 'aria-label': '角色部位' }, PARTS.map(([k, t], i) => h('button', { type: 'button', role: 'tab', id: 'av-tab-' + k, 'aria-selected': String(part === k), 'aria-controls': 'av-panel', class: part === k ? 'on' : '', onclick: () => { L.part = k; render(); } }, `${i + 1} ${t}`))),
        panel,
        h('div', { class: 'studio-actions' },
          btn(ctx.me.avatarDone ? '儲存角色' : '完成角色，進入城市', () => finish(false), 'primary big'),
          ctx.me.avatarDone ? null : btn('使用預設角色', () => finish(true), 'quiet')))));
    drawPreview();
  }
  render();
  return box;
}

export function pretestCard(ctx, questions) {
  const L = ctx.local; L.pre = L.pre || {};
  if (ctx.me.preDone) return h('div', { class: 'solved-banner' }, '✓ 入城小問卷完成，謝謝！');
  return h('div', { class: 'stack' },
    h('p', { class: 'muted' }, '三題生活小情境，憑直覺選。可以選「不確定」，不計分。'),
    ...questions.map((q, i) => h('div', { class: 'qcard' }, h('b', {}, `${i + 1}. ${q.text}`), radioGroup('pre-' + q.id, q.options, L.pre[q.id], (v) => { L.pre[q.id] = v; ctx.rerender(); }))),
    btn('送出', async () => { try { await ctx.personal('survey', { kind: 'pre', answers: L.pre }); sfx.ok(); } catch (e) { toast(e.message, 'warn'); } }, 'primary'));
}

export function tutorialCard(ctx) {
  const t = ctx.me.tutorial || {};
  const item = (ok, text) => h('li', { class: ok ? 'done' : '' }, ok ? '✅ ' : '⬜ ', text);
  return h('ol', { class: 'tutorial' },
    item(ctx.me.avatarDone, '做好（或略過）你的色塊人'),
    item(t.moved && t.center, '按上方「🗺 城市」，用方向鍵、畫面方向鈕或「跟上隊伍」走到黃色光圈的「應變中心」'),
    item(t.bag, '按上方「🎒 背包」看看證據卡'),
    item(t.task, '按上方「🗂 調查桌」回到這裡查看任務'),
    item(ctx.me.preDone, '完成入城小問卷'));
}

// 每幕結束的個人反思：我觀察到／我推論／我還需要確認＋依據哪項線索
export function reflectCard(ctx, act) {
  const L = ctx.local; const k = 'rf' + act; L[k] = L[k] || { observed: '', inferred: '', todo: '', basis: '', consent: false };
  const R = L[k];
  if (ctx.me.reflect?.[act]) return h('div', { class: 'solved-banner' }, `✓ 第${act === 1 ? '一' : '二'}幕個人回顧完成。內容存在你的「個人回顧」裡。`);
  const input = (key, label, ph) => h('label', { class: 'field' }, h('span', {}, label), h('textarea', { class: 'input', rows: 2, placeholder: ph, oninput: (e) => { R[key] = e.target.value; } }, R[key]));
  return section(`第${act === 1 ? '一' : '二'}幕個人回顧（不計分）`, '🪞',
    input('observed', '我觀察到……', act === 1 ? '例如：連結實際網址不是官方網域' : '例如：畫框藍色通道裡有核准紀錄'),
    input('inferred', '我推論……', '例如：寄件者可能從公開頁拿圖'),
    input('todo', '我還需要確認……', '例如：是誰換了作品'),
    h('label', { class: 'field' }, h('span', {}, '你依據哪一項線索做決定？'), h('select', { class: 'input', onchange: (e) => { R.basis = e.target.value; } }, h('option', { value: '' }, '（選一張證據卡）'), (ctx.group?.evidence || []).map((e) => h('option', { value: e.title, selected: R.basis === e.title }, `${e.icon} ${e.title}`)))),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: R.consent, onchange: (e) => { R.consent = e.target.checked; } }), '我同意老師看到我寫的文字（用來改善教學）。不勾也可以，文字只留在你的裝置上。'),
    btn('完成回顧', async () => { store.set(`ctf2:reflect:${ctx.code}:${ctx.pid}:${act}`, R); await ctx.personal('reflect', { act, ...R }); sfx.ok(); }, 'primary'));
}

// 後測（新情境）、學習回顧、遊戲回饋、個人回顧與明信片
export function postCard(ctx, s) {
  const L = ctx.local; L.post = L.post || {}; L.learn = L.learn || {}; L.fbk = L.fbk || {};
  const out = h('div', { class: 'stack' });
  if (!ctx.me.postDone) {
    L.transfer = L.transfer || '';
    out.append(section('新情境挑戰（今天沒出現過的情況）', '1',
      ...s.posttest.map((q, i) => h('div', { class: 'qcard' }, h('b', {}, `${i + 1}. ${q.text}`), radioGroup('post-' + q.id, q.options, L.post[q.id], (v) => { L.post[q.id] = v; ctx.rerender(); }))),
      h('div', { class: 'qcard' }, h('b', {}, '4. ' + s.transferPrompt), h('textarea', { class: 'input', rows: 3, oninput: (e) => { L.transfer = e.target.value; }, placeholder: '第一步……第二步……我會用……確認' }, L.transfer)),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!L.consent, onchange: (e) => { L.consent = e.target.checked; } }), '我同意老師看到第 4 題我寫的文字（用來看大家能不能用在新情境）。'),
      btn('送出', async () => { try { await ctx.personal('survey', { kind: 'post', answers: L.post, transfer: L.transfer, consent: !!L.consent }); store.set(`ctf2:transfer:${ctx.code}:${ctx.pid}`, L.transfer); sfx.ok(); } catch (e) { toast(e.message, 'warn'); } }, 'primary')));
    return out;
  }
  if (!ctx.me.learnDone) {
    out.append(section('學習回顧', '2', ...s.learnQs.map((q) => h('label', { class: 'field' }, h('span', {}, q.text), h('textarea', { class: 'input', rows: 2, oninput: (e) => { L.learn[q.id] = e.target.value; } }, L.learn[q.id] || ''))),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!L.lconsent, onchange: (e) => { L.lconsent = e.target.checked; } }), '我同意老師看到這些文字。'),
      btn('送出', async () => { await ctx.personal('survey', { kind: 'learn', answers: L.learn, consent: !!L.lconsent }); sfx.ok(); }, 'primary')));
    return out;
  }
  if (!ctx.me.feedbackDone) {
    out.append(section('遊戲意見回饋（匿名、不計分，用來改善課程）', '3', ...s.feedbackQs.map((q) => h('label', { class: 'field' }, h('span', {}, q.text), h('textarea', { class: 'input', rows: 2, oninput: (e) => { L.fbk[q.id] = e.target.value; } }, L.fbk[q.id] || ''))),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!L.fconsent, onchange: (e) => { L.fconsent = e.target.checked; } }), '我同意匿名提供這些意見給老師。'),
      btn('送出', async () => { await ctx.personal('survey', { kind: 'feedback', answers: L.fbk, consent: !!L.fconsent }); sfx.ok(); }, 'primary'), btn('略過', async () => { await ctx.personal('survey', { kind: 'feedback', answers: {}, consent: false }); }, 'ghost')));
    return out;
  }
  out.append(reviewCard(ctx, s));
  return out;
}

export function reviewCard(ctx, s) {
  const r1 = store.get(`ctf2:reflect:${ctx.code}:${ctx.pid}:1`), r2 = store.get(`ctf2:reflect:${ctx.code}:${ctx.pid}:2`);
  const cv = h('canvas', { width: 1200, height: 800, role: 'img', 'aria-label': `通關明信片：${s.quote}` });
  const c = cv.getContext('2d'); const F = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
  const g = c.createLinearGradient(0, 0, 1200, 800); g.addColorStop(0, '#fff4d6'); g.addColorStop(1, '#dbe4ff'); c.fillStyle = g; c.fillRect(0, 0, 1200, 800);
  c.strokeStyle = '#1f1d2e'; c.lineWidth = 6; c.strokeRect(20, 20, 1160, 760);
  const cols = ['#ff4fa3', '#19b3a6', '#ff8c1a', '#8b5cf6', '#e0a800'];
  for (let i = 0; i < 14; i++) { c.fillStyle = cols[i % 5]; const hh = 80 + ((i * 53) % 140); c.fillRect(40 + i * 80, 760 - hh, 60, hh); }
  c.fillStyle = '#fff'; c.fillRect(980, 50, 170, 200); c.strokeStyle = '#e03131'; c.setLineDash([8, 6]); c.strokeRect(988, 58, 154, 184); c.setLineDash([]);
  drawBlockman(c, 1065, 228, 64, ctx.me.avatar, {});
  c.fillStyle = '#1f1d2e'; c.font = `900 52px ${F}`; c.fillText('色塊人城市・數位應變小隊', 70, 120);
  c.font = `700 30px ${F}`; c.fillText(`隊員 ${ctx.me.nickname}　${ctx.group?.name || ''}`, 70, 172);
  c.font = `500 26px ${F}`;
  ['先暫停，用原本存好的管道查證。', '外觀可以複製，資料去向不行。', '編碼換表示、加密靠金鑰、隱寫藏在內容裡。', '分享作品前，確認作者同意的版本與範圍。'].forEach((t, i) => c.fillText(`✔ ${t}`, 90, 240 + i * 44));
  c.fillStyle = 'rgba(255,255,255,.88)'; roundRect(c, 60, 430, 880, 120, 20); c.fill();
  c.fillStyle = '#1f1d2e'; c.font = `800 34px ${F}`; c.fillText('看見線索，先查證；', 90, 480); c.fillText('看見作品，也尊重作者的同意。', 90, 528);
  return h('div', { class: 'stack' },
    h('div', { class: 'solved-banner' }, '🎉 完成課程！這是你的個人回顧。'),
    h('div', { class: 'postcard' }, cv),
    btn('⬇ 下載明信片', () => { const a = document.createElement('a'); a.download = '色塊人城市明信片.png'; a.href = cv.toDataURL('image/png'); a.click(); }),
    section('你們小隊收集的證據', '🎒', h('ul', { class: 'script-lines' }, (ctx.group?.evidence || []).map((e) => h('li', {}, `${e.icon} ${e.title}：${e.proves}`)))),
    r1 || r2 ? section('你的回顧（只存在你的裝置上）', '🪞', ...[r1, r2].filter(Boolean).map((r, i) => h('div', { class: 'qcard' }, h('b', {}, `第${i ? '二' : '一'}幕`), h('div', {}, `我觀察到：${r.observed || '—'}`), h('div', {}, `我推論：${r.inferred || '—'}`), h('div', {}, `我還需要確認：${r.todo || '—'}`)))) : null,
    h('p', { class: 'quote' }, s.quote));
}
