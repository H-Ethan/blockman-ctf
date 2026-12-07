// 教師專用入口：建立或恢復房間。這支檔案不含任何教師資料；登入後才載入 console.js（伺服器會檢查教師工作階段）。
import { $, h, api } from '/js/common.js';

// 舊版把主持憑證存在 localStorage：先換成安全 Cookie（伺服器驗證），再從瀏覽器刪掉
async function migrateLegacy() {
  let keys = [];
  try { keys = Object.keys(localStorage).filter((k) => k.startsWith('ctf:hostroom:') || k.startsWith('ctf:host:') || k === 'ctf:lasthost'); } catch { return; }
  for (const k of keys) {
    if (k.startsWith('ctf:hostroom:')) { try { const key = JSON.parse(localStorage.getItem(k)); await api('/api/teacher/resume', { code: k.slice(13), key }); } catch { } }
    try { localStorage.removeItem(k); } catch { }
  }
}

const app = $('#app');

export async function boot(msg) {
  let info;
  try {
    const r = await fetch('/api/teacher/rooms', { cache: 'no-store' });
    info = await r.json();
  } catch { app.innerHTML = ''; app.append(h('main', { class: 'gate card stack' }, h('h1', {}, '連不上伺服器'), h('p', {}, '請確認網路後重新整理。'))); return; }
  const want = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
  const active = info.rooms.filter((r) => !r.ended);
  const pick = info.rooms.find((r) => r.code === want) || (!want && active.length === 1 ? active[0] : null);
  if (pick && !msg) {
    history.replaceState(null, '', '/teacher?room=' + pick.code);
    const m = await import('/teacher/js/console.js');
    m.mount(app, pick.code, { onExit: (text) => { history.replaceState(null, '', '/teacher'); boot(text || ' '); } });
    return;
  }
  renderEntry(info, want, msg);
}

function renderEntry(info, want, msg) {
  app.innerHTML = '';
  const fb = h('div', { class: 'feedback', role: 'status', 'aria-live': 'polite' }, msg && msg.trim() ? msg : '');
  if (msg && msg.trim()) fb.className = 'feedback info';
  const say = (ok, text) => { fb.className = 'feedback ' + (ok ? 'ok' : 'no'); fb.textContent = text; };

  const pass = h('input', { class: 'input', id: 'passcode', type: 'password', autocomplete: 'off', placeholder: '學校設定的教師通行碼' });
  const create = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    try { const r = await api('/api/rooms', { mode: 'live', passcode: pass.value }); location.href = '/teacher?room=' + r.code; }
    catch (err) { say(false, err.message); }
  } },
  info.needPasscode ? h('div', { class: 'field' }, h('label', { for: 'passcode' }, '教師通行碼'), pass) : null,
  h('button', { class: 'btn primary big', type: 'submit' }, '建立正式房間'));

  const rc = h('input', { class: 'input mono', id: 'rc', value: want || '', inputmode: 'numeric', autocomplete: 'off', placeholder: '例如 4821' });
  const rk = h('input', { class: 'input mono', id: 'rk', type: 'password', autocomplete: 'off', placeholder: '主持台「開始上課」裡的主持密鑰' });
  const resume = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    try { const r = await api('/api/teacher/resume', { code: rc.value.trim(), key: rk.value.trim() }); location.href = '/teacher?room=' + r.code; }
    catch (err) { say(false, err.message); }
  } },
  h('div', { class: 'field' }, h('label', { for: 'rc' }, '房間加入碼'), rc),
  h('div', { class: 'field' }, h('label', { for: 'rk' }, '主持密鑰'), rk),
  h('button', { class: 'btn', type: 'submit' }, '恢復主持'));

  const mine = info.rooms.length ? h('section', { class: 't3-card stack' }, h('h2', {}, '這個瀏覽器主持中的房間'),
    h('ul', { class: 't3-roomlist' }, info.rooms.map((r) => h('li', {},
      h('div', {}, h('b', { class: 'mono' }, r.code), h('span', { class: 'muted' }, `　${r.players} 位學生・${r.ended ? '已結束' : r.seg}`)),
      h('a', { class: 'btn small', href: '/teacher?room=' + r.code }, '打開主持台'))))) : null;

  app.append(h('main', { class: 't3-entry' },
    h('header', { class: 't3-entry-head' },
      h('p', { class: 't3-kicker' }, '色塊人城市・數位應變小隊'),
      h('h1', {}, '教師專用入口'),
      h('p', { class: 't3-notice' }, '這裡提供教師建立和主持課程。學生請回到 ', h('a', { href: '/' }, '學生入口'), '，輸入老師給的加入碼。')),
    want && !info.rooms.some((r) => r.code === want) ? h('div', { class: 'feedback info' }, `這個瀏覽器沒有房間 ${want} 的主持權限。換了裝置的話，請用下方「恢復主持」輸入主持密鑰。`) : null,
    fb,
    mine,
    h('div', { class: 't3-entry-grid' },
      h('section', { class: 't3-card stack' }, h('h2', {}, '開新課程'), h('p', { class: 'muted' }, '建立後會拿到學生加入碼、QR Code 和投影畫面。'), create),
      h('section', { class: 't3-card stack' }, h('h2', {}, '換裝置繼續主持'), h('p', { class: 'muted' }, '在原本的主持台按「顯示主持密鑰」，抄下後在這裡輸入。'), resume)),
    h('p', { class: 'muted t3-foot' }, '主持權限存在這個瀏覽器的安全 Cookie 裡，不會出現在網址上。用公用電腦主持完請按主持台右上角「登出」。')));
}

migrateLegacy().finally(() => boot());
