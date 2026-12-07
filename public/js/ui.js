// 活動畫面共用元件
import { h, sfx } from './common.js';

export function section(title, badge, ...kids) {
  return h('section', { class: 'section' }, h('h3', {}, badge != null ? h('span', { class: 'step-no', 'aria-hidden': 'true' }, badge) : null, title), ...kids);
}
// 每個區塊的回饋：存在 local.fb[key]
export function fb(local, key) {
  const f = local.fb?.[key];
  return h('div', { class: 'feedback ' + (f ? (f.ok ? 'ok' : 'no') : ''), role: 'status', 'aria-live': 'polite' }, f ? f.msg : '');
}
export function doneMark(ok) { return ok ? h('span', { class: 'pill ok', style: { marginLeft: '.4em' } }, '✓ 完成') : null; }
export function btn(label, onclick, cls = '', attrs = {}) {
  return h('button', { type: 'button', class: 'btn ' + cls, onclick, ...attrs }, label);
}
// 呼叫活動操作並記錄回饋
export function caller(ctx, local, key, op, getData) {
  return async () => {
    try {
      const r = await ctx.call(op, typeof getData === 'function' ? getData() : getData || {});
      if (r && r.msg) { local.fb = local.fb || {}; local.fb[key] = { ok: !!r.ok, msg: r.msg }; }
      if (r && r.ok === true && r.msg) sfx.ok(); else if (r && r.ok === false) sfx.no();
      ctx.rerender();
      return r;
    } catch (e) { local.fb = local.fb || {}; local.fb[key] = { ok: false, msg: e.message }; ctx.rerender(); }
  };
}
export function chip(text, drag, { cls = '', wrong = false, title } = {}) {
  return h('div', { class: `chip ${cls} ${wrong ? 'wrong' : ''}`, tabindex: '0', role: 'button', 'data-drag': drag, title, 'aria-label': `${text}${wrong ? '（可再想想）' : ''}，可拖曳或點選後放到區域` }, text);
}
export function zone(label, drop, ...kids) {
  return h('div', { class: 'zone', 'data-drop': drop, tabindex: '0', role: 'group', 'aria-label': `放置區：${label}` }, h('div', { class: 'zone-label' }, label), h('div', { class: 'zone-body' }, ...kids));
}
export function scaffold(local, key, blanks, prefill = []) {
  local[key] = local[key] || blanks.map((_, i) => prefill[i] || '');
  return h('div', { class: 'stack' }, blanks.map((b, i) => {
    const [pre, post] = b.split('＿＿');
    const inp = h('input', { class: 'input', value: local[key][i], 'aria-label': b.replace('＿＿', '……'), placeholder: '自己寫寫看' });
    inp.addEventListener('input', () => { local[key][i] = inp.value; });
    return h('label', { class: 'scaffold' }, h('span', {}, pre), inp, post ? h('span', {}, post) : null);
  }));
}
export function radioGroup(name, opts, value, onchange) {
  return h('div', { class: 'choice-list', role: 'radiogroup' }, opts.map(([v, t]) =>
    h('label', { class: 'radio' + (value === v ? ' on' : '') }, h('input', { type: 'radio', name, value: v, checked: value === v, onchange: () => onchange(v) }), h('span', {}, t))));
}
export function quoteBubble(who, when, say, cls = '') {
  return h('div', { class: 'bubble ' + cls }, h('div', { class: 'bubble-meta' }, h('b', {}, who), h('span', {}, when)), h('div', {}, say));
}

// ───────── 逐步呈現 ─────────
// 一次只展開「目前這一步」；完成的步驟收成一行（可回看）；後面的步驟先不出現。
// items: [{ id, title, now, done, body: [...], means, fbKey }]
export function stepper(L, items, rerender) {
  const list = items.filter(Boolean);
  const curIdx = list.findIndex((x) => !x.done);
  const N = list.length;
  L.look = L.look || null;
  const wrap = h('div', { class: 'stepper' });
  wrap.append(h('div', { class: 'step-progress', 'aria-label': `共 ${N} 步，${curIdx < 0 ? '全部完成' : `目前第 ${curIdx + 1} 步`}` },
    h('span', {}, curIdx < 0 ? `${N} 步都完成了` : `第 ${curIdx + 1}／${N} 步`),
    h('span', { class: 'step-dots', 'aria-hidden': 'true' }, list.map((x, i) => h('i', { class: x.done ? 'ok' : i === curIdx ? 'cur' : '' })))));
  list.forEach((it, i) => {
    if (it.done) {
      const open = L.look === it.id;
      wrap.append(h('div', { class: 'step-done' + (open ? ' open' : '') },
        h('div', { class: 'step-done-row' }, h('span', { class: 'tick', 'aria-hidden': 'true' }, '✓'), h('span', {}, it.title),
          h('button', { type: 'button', class: 'linkbtn', 'aria-expanded': String(open), onclick: () => { L.look = open ? null : it.id; rerender(); } }, open ? '收起' : '回看')),
        open ? h('div', { class: 'step-review' }, ...it.body) : null));
      // 剛完成的這一步：你做了什麼 → 看到什麼 → 這代表什麼
      const f = it.fbKey && L.fb?.[it.fbKey];
      if (i === curIdx - 1 || (curIdx < 0 && i === N - 1)) if (f && f.ok && !open) wrap.append(resultCard(it.title, f.msg, it.means));
      return;
    }
    if (i !== curIdx) return;
    wrap.append(h('section', { class: 'step-current', 'aria-labelledby': 'step-cur-h' },
      h('h3', { id: 'step-cur-h' }, h('span', { class: 'step-no' }, i + 1), it.title),
      h('p', { class: 'now-do' }, h('b', {}, '現在請做：'), it.now),
      ...it.body));
    if (N - curIdx - 1 > 0) wrap.append(h('p', { class: 'step-left muted' }, `這一步完成後，還有 ${N - curIdx - 1} 步。`));
  });
  return wrap;
}
export function resultCard(did, saw, means) {
  return h('div', { class: 'result-card', role: 'status' },
    h('div', {}, h('small', {}, '你做了什麼'), h('div', {}, did)),
    h('div', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
    h('div', {}, h('small', {}, '看到什麼'), h('div', {}, saw)),
    means ? h('div', { class: 'arrow', 'aria-hidden': 'true' }, '→') : null,
    means ? h('div', {}, h('small', {}, '這代表什麼'), h('div', {}, means)) : null);
}
// 情境素材（郵件、群組訊息、線索卡）：需要時展開，預設依階段決定
export function material(L, key, title, open, ...kids) {
  const k = 'mat_' + key;
  const isOpen = L[k] ?? open;
  return h('details', { class: 'material', open: isOpen || null, ontoggle: (e) => { L[k] = e.target.open; } }, h('summary', {}, title), h('div', { class: 'material-body' }, ...kids));
}
