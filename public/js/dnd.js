// 拖放：同時支援「拖曳」「點一下選取、再點放置區」「鍵盤 Enter」三種方式
// 用法：在元素上設 data-drag="值"，在放置區設 data-drop="值"，再 bindDnD(container, (dragVal, dropVal) => …)
let selected = null; // { value, el }
let handler = null;

function clearSel() {
  if (selected?.el) selected.el.classList.remove('picked');
  selected = null;
  document.body.classList.remove('dnd-picking');
}
function choose(el) {
  if (selected?.el === el) { clearSel(); return; }
  clearSel();
  selected = { value: el.dataset.drag, el };
  el.classList.add('picked');
  document.body.classList.add('dnd-picking');
  announce(`已選取「${el.textContent.trim().slice(0, 30)}」。再點一下要放的位置。`);
}
let live;
function announce(t) {
  if (!live) { live = document.createElement('div'); live.className = 'sr-only'; live.setAttribute('aria-live', 'polite'); document.body.append(live); }
  live.textContent = t;
}

let busy = false;
export const dndBusy = () => busy;
export function bindDnD(root, onDrop) {
  handler = onDrop;
  // 重新繪製後，把「已選取」的標記補回新的元素上
  if (selected) queueMicrotask(() => { const el = root.querySelector(`[data-drag="${CSS.escape(selected.value)}"]`); if (el) { el.classList.add('picked'); selected.el = el; } });
  if (root.__dnd) return;
  root.__dnd = true;
  let drag = null;
  root.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('[data-drag]');
    if (!el || !root.contains(el) || e.button > 0) return;
    drag = { el, x: e.clientX, y: e.clientY, moved: false, ghost: null, id: e.pointerId };
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) {
      drag.moved = true; busy = true;
      const g = drag.el.cloneNode(true); g.classList.add('drag-ghost'); g.removeAttribute('id');
      const r = drag.el.getBoundingClientRect(); g.style.width = r.width + 'px';
      document.body.append(g); drag.ghost = g; drag.el.classList.add('dragging');
    }
    if (drag.moved) {
      e.preventDefault();
      drag.ghost.style.transform = `translate(${e.clientX + 8}px, ${e.clientY + 8}px)`;
      document.querySelectorAll('.drop-hover').forEach((x) => x.classList.remove('drop-hover'));
      const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drop]');
      if (t) t.classList.add('drop-hover');
    }
  }, { passive: false });
  window.addEventListener('pointerup', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (busy) { busy = false; setTimeout(() => window.dispatchEvent(new Event('dnd-end')), 0); }
    document.querySelectorAll('.drop-hover').forEach((x) => x.classList.remove('drop-hover'));
    if (d.moved) {
      d.ghost.remove(); d.el.classList.remove('dragging');
      const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drop]');
      if (t) { clearSel(); handler?.(d.el.dataset.drag, t.dataset.drop); }
      suppressClick = true; setTimeout(() => { suppressClick = false; }, 50);
    }
  });
  let suppressClick = false;
  root.addEventListener('click', (e) => {
    if (suppressClick) return;
    const dz = e.target.closest('[data-drop]');
    const dg = e.target.closest('[data-drag]');
    if (dg && root.contains(dg) && !(selected && dz && dz.contains(dg) && selected.el !== dg)) { choose(dg); e.preventDefault(); return; }
    if (dz && selected && root.contains(dz)) { const v = selected.value; clearSel(); handler?.(v, dz.dataset.drop); e.preventDefault(); }
  });
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const dg = e.target.closest('[data-drag]'), dz = e.target.closest('[data-drop]');
    if (dz && selected && e.target === dz) { const v = selected.value; clearSel(); handler?.(v, dz.dataset.drop); e.preventDefault(); return; }
    if (dg && e.target === dg) { choose(dg); e.preventDefault(); }
  });
}
export const dndSelected = () => selected?.value || null;
export const dndClear = clearSel;
