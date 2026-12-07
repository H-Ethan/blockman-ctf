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
