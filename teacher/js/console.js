// 教師主持台（密室逃脫）：1 開始上課 → 2 帶關卡 → 3 看學習情形 → 4 課後整理
// 只發給有教師工作階段的瀏覽器；所有操作仍由伺服器逐一驗證。
import { h, api, Live, connLabel, fmtTime, store } from '/js/common.js';
import { miniPanel } from '/js/minigames.js';

const AREAS = [['start', '1', '開始上課'], ['lead', '2', '帶關卡'], ['learn', '3', '看學習情形'], ['after', '4', '課後整理']];
const MODE = { normal: '一般', slow: '慢速', assist: '輔助', teacher: '教師發卡' };
const cardText = (c) => ({ b64: c.cipher, bits: c.bits, morse: c.morse, caesar: c.cipher, stego: `${c.regionName}＋${c.channelName}` }[c.kind]);

export function mount(app, code, { onExit }) {
  let state = null, skew = 0, area = null, base = location.origin, alive = true, rep = null;
  const ui = {};
  const host = (action, body = {}) => api('/api/host/' + action, { code, ...body });
  app.innerHTML = '';
  ui.conn = h('span', { class: 't-conn' }, '連線中…');
  ui.nav = h('nav', { class: 't-nav', 'aria-label': '主持台分區' });
  ui.main = h('main', { class: 't-main', tabindex: '-1' });
  ui.fb = h('div', { class: 't-status', role: 'status', 'aria-live': 'polite' });
  app.append(h('header', { class: 't-top' },
    h('div', {}, h('small', {}, '色塊人城市｜密室逃脫・主持台'), h('div', { class: 't-room' }, '房間 ', h('b', { class: 'mono' }, code))),
    ui.conn,
    h('div', { class: 'row' }, h('button', { class: 'btn small quiet', onclick: () => { stop(); onExit(' '); } }, '切換房間'), h('button', { class: 'btn small quiet', onclick: logout }, '登出'))),
  ui.nav, ui.main, ui.fb);

  fetch('/api/info').then((r) => r.json()).then((i) => { if (i.publicUrl) base = i.publicUrl; else if (/^(localhost|127\.)/.test(location.hostname) && i.lan.length) { base = i.lan[0]; ui.lanWarn = `你用 localhost 開主持台。學生請連 ${i.lan.join(' 或 ')}（QR Code 已改用這個網址）。`; } if (state) render(); }).catch(() => { });
  const live = new Live({ code, role: 'host' }, {
    onState: (s) => { if (!alive) return; state = s; skew = s.t - Date.now(); if (!area) area = s.stage === 0 && s.playerCount === 0 ? 'start' : 'lead'; render(); },
    onStatus: (st) => { ui.conn.textContent = '● ' + connLabel(st); ui.conn.className = 't-conn c-' + st; },
    onFatal: () => { if (!alive) return; stop(); onExit('主持權限已失效，或房間已清除。畫面上的主持資料已清除。'); }
  });
  const timer = setInterval(pace, 1000);
  function stop() { alive = false; clearInterval(timer); live.es?.close(); app.innerHTML = ''; }
  async function logout() {
    if (!confirm('登出後，這個瀏覽器不能再主持任何房間（學生不受影響）。確定登出？')) return;
    try { await api('/api/teacher/logout', {}); stop(); onExit('已登出教師身分，這台裝置上的主持資料已清除。'); } catch (e) { say(false, e.message); }
  }
  function say(ok, text) { ui.fb.className = 't-status ' + (ok ? 'ok' : 'no'); ui.fb.textContent = text; clearTimeout(say.t); say.t = setTimeout(() => { ui.fb.textContent = ''; ui.fb.className = 't-status'; }, 5000); }
  async function act(action, body = {}, cm) {
    if (cm && !confirm(cm)) return;
    try { const r = await host(action, body); say(true, r.msg || '完成'); return r; }
    catch (e) { if (action === 'regroup' && e.status === 409 && confirm(e.message)) return act('regroup', { ...body, force: true }); say(false, e.message); }
  }
  const B = (label, action, cls = '', body, cm, attrs = {}) => h('button', { class: 'btn ' + cls, onclick: () => act(action, body, cm), ...attrs }, label);

  function render() {
    if (!state || !alive) return;
    const s = state;
    ui.nav.innerHTML = '';
    for (const [k, n, label] of AREAS) {
      const badge = k === 'start' ? `${s.playerCount} 人` : k === 'lead' ? (s.stage === 0 ? '集合' : s.stage === 5 ? '出口' : `第 ${s.stage} 關`) : k === 'learn' ? `${s.teams.filter((t) => t.escaped).length}/${s.teams.length} 隊逃出` : '';
      ui.nav.append(h('button', { class: 't-navbtn' + (area === k ? ' on' : ''), 'aria-current': area === k ? 'page' : null, onclick: () => { area = k; render(); if (k === 'learn') loadReport(); } }, h('span', { class: 'n' }, n), label, badge ? h('small', {}, badge) : null));
    }
    const ae = document.activeElement;
    if (ae && ui.main.contains(ae) && /INPUT|SELECT|TEXTAREA/.test(ae.tagName)) return;
    const y = scrollY;
    ui.main.innerHTML = '';
    ({ start: areaStart, lead: areaLead, learn: areaLearn, after: areaAfter })[area]();
    scrollTo(0, y);
  }

  // ───────── 1 開始上課 ─────────
  function areaStart() {
    const s = state, join = `${base}/?room=${code}`, set = s.settings, keyBox = h('div', { class: 'stack' });
    ui.main.append(
      ui.lanWarn ? h('div', { class: 'feedback info' }, ui.lanWarn) : null,
      h('section', { class: 't-card t-join' },
        h('div', {}, h('div', { class: 't-label' }, '學生加入碼'), h('div', { class: 't-code mono' }, code), h('div', { class: 'mono t-url' }, join)),
        h('div', { class: 'stack' }, h('div', { class: 'row' }, h('button', { class: 'btn primary big', onclick: showQr }, '投影加入 QR Code'), h('a', { class: 'btn big', href: `/teacher/projector?room=${code}`, target: '_blank', rel: 'noopener' }, '開啟投影畫面')),
          h('p', { class: 'muted' }, '投影只顯示劇情、示範和各隊開門進度，不顯示學生的答案或個人錯誤。'))),
      h('section', { class: 't-card stack' }, h('h2', {}, '隊伍設定'),
        h('div', { class: 'row' }, h('span', {}, '每隊人數'), [3, 4, 5, 6].map((n) => h('button', { class: 'btn small' + (set.teamSize === n ? ' on' : ''), onclick: () => act('regroup', { size: n }) }, `${n} 人`)),
          h('small', { class: 'muted' }, '按下會依加入順序重新分隊（建議 3–6 人；題庫支援 2–8 人）。')),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: set.allowHelp || null, onchange: (e) => act('settings', { allowHelp: e.target.checked }) }), '允許隊友協助修改「未完成」的黑板格子（會留下紀錄）'),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: set.selfPace || null, onchange: (e) => act('settings', { selfPace: e.target.checked }) }), '各隊開門後可自行前往下一關（不等全班）'),
        h('p', {}, `已加入 ${s.playerCount} 人，在線 ${s.onlineCount} 人，共 ${s.teams.length} 隊。學生打開網址 → 輸入加入碼和暱稱 → 做色塊人。`),
        h('button', { class: 'btn', onclick: () => { area = 'lead'; render(); } }, '前往帶關卡 →')),
      h('section', { class: 't-card stack' }, h('h2', {}, '展示模式（切換玩家視角）'),
        h('p', {}, '開一個單人示範房，可以切換三位隊員的視角，檢查卡片分配和小遊戲。使用獨立的測試資料，不影響這個房間。'),
        h('button', { class: 'btn', onclick: async () => { try { const r = await api('/api/rooms', { mode: 'practice', nickname: '老師' }); store.set(`ctf:creds:${r.code}`, r.players); store.set(`ctf:who:${r.code}`, 0); open('/play?room=' + r.code, '_blank'); } catch (e) { say(false, e.message); } } }, '開啟示範房')),
      h('details', { class: 't-card' }, h('summary', {}, '換裝置主持：主持密鑰'),
        h('p', {}, '換電腦時，在教師入口輸入「加入碼＋主持密鑰」就能繼續主持。', h('b', {}, '不要給學生。')),
        h('button', { class: 'btn small', onclick: async () => { keyBox.innerHTML = ''; try { const r = await fetch(`/api/teacher/key?code=${code}`, { cache: 'no-store' }); const j = await r.json(); if (!r.ok) throw new Error(j.error); keyBox.append(h('code', { class: 't-key' }, j.key)); setTimeout(() => { keyBox.innerHTML = ''; }, 60000); } catch (e) { say(false, e.message); } } }, '顯示主持密鑰（60 秒後隱藏）'), keyBox));
  }
  const showQr = () => {
    const join = `${base}/?room=${code}`; const qr = qrcode(0, 'M'); qr.addData(join); qr.make();
    const ov = h('div', { class: 'overlay', role: 'dialog', 'aria-modal': 'true', onclick: (e) => { if (e.target === ov) ov.remove(); } },
      h('div', { class: 'panel stack center t-qr' }, h('div', { html: qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true }) }), h('div', { class: 't-code mono' }, code), h('div', { class: 'mono t-url' }, join), h('button', { class: 'btn big', onclick: () => ov.remove() }, '關閉')));
    document.body.append(ov);
  };

  // ───────── 2 帶關卡 ─────────
  function areaLead() {
    const s = state, sc = s.script || {}, L = s.stage;
    const chips = h('div', { class: 't-chips' }, s.stages.map((x) => h('button', { class: 't-chip' + (x.s === L ? ' cur' : x.s < L ? ' past' : ''), onclick: () => x.s !== L && act('goto', { stage: x.s, phase: 'brief' }, `切換到「${x.name}」？學生畫面會一起切換。`) }, x.s >= 1 && x.s <= 4 ? `${x.s}. ${x.name}` : x.name)));
    const phase = s.paused ? '暫停中' : L === 0 ? '集合中' : L === 5 ? '出口' : s.phase === 'brief' ? '導覽與示範中' : '學生闖關中';
    const big = h('div', { class: 't-bigrow' });
    if (L >= 1 && L <= 4 && s.phase === 'brief') big.append(B('開放小遊戲，開始闖關', 'start', 'primary huge'));
    else if (L < 5) { const notDone = s.teams.filter((t) => t.level <= L && !t.open && !t.escaped).length; big.append(B(L === 0 ? '帶隊前往第 1 關' : L === 4 ? '帶隊前往出口' : `帶隊前往第 ${L + 1} 關`, 'next', 'primary huge', {}, L >= 1 && notDone ? `還有 ${notDone} 隊沒開門。他們會留在原關卡繼續，你可以協助。確定前進？` : null)); }
    if (L >= 1 && L <= 4) big.append(B(s.classHintLevel >= 2 ? '全班提示已全部顯示' : `顯示全班提示（第 ${s.classHintLevel + 1} 級）`, 'classHint', 'big', {}, null, { disabled: s.classHintLevel >= 2 }));
    const sec = h('div', { class: 't-secrow' }, B(s.paused ? '繼續' : '暫停全班', 'pause', 'small', { on: !s.paused }), B('延長 2 分', 'extend', 'small', { minutes: 2 }), B('重播情境', 'replay', 'small'), B(s.muteAll ? '取消靜音' : '全班靜音', 'mute', 'small', { on: !s.muteAll }));
    ui.main.append(h('section', { class: 't-card stack' }, chips,
      h('div', { class: 't-now' }, h('div', {}, h('div', { class: 't-label' }, phase), h('h2', { class: 't-title' }, s.meta.title), s.meta.goal ? h('p', { class: 'muted' }, s.meta.goal) : null),
        h('div', { class: 't-clock' }, h('div', { class: 'mono', id: 't-time' }, '00:00'), h('small', { id: 't-plan' }))),
      h('div', { id: 't-pace', class: 't-pace' }), big, sec));
    if (L >= 1 && L <= 4) ui.main.append(scriptCard(s, sc, L));
    else if (sc.teacherOpen) ui.main.append(h('section', { class: 't-card' }, h('h2', {}, '可照讀的台詞'), h('ol', { class: 't-lines' }, sc.teacherOpen.map((x) => h('li', {}, x)))));
    ui.main.append(teamsSection(s));
    pace();
  }
  function scriptCard(s, sc, L) {
    const demo = sc.demo;
    return h('section', { class: 't-card stack t-script' },
      h('h2', {}, '開場白（可直接照讀）'), h('ol', { class: 't-lines' }, sc.teacherOpen.map((x) => h('li', {}, x))),
      h('h3', {}, '名詞白話說明'), h('dl', { class: 't-terms' }, sc.terms.map((x) => [h('dt', {}, x.term), h('dd', {}, x.plain, '　例：', x.example)])),
      h('h3', {}, `示範（學生和投影會同步）　答案：${demo.answer}`),
      h('div', { class: 't-demo' }, demo.steps.map((d, i) => h('button', { class: 'btn' + (i === s.demoStep ? ' primary' : i < s.demoStep ? ' on' : ''), 'aria-pressed': String(i === s.demoStep), onclick: () => act('demo', { step: i }) }, `${i + 1}. ${d}`)),
        s.demoStep >= 0 ? h('button', { class: 'btn quiet small', onclick: () => act('demo', { step: -1 }) }, '清除示範') : null),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => miniDemo(L) }, `小遊戲示範：${sc.minigameName}`), h('small', { class: 'muted' }, '在你的畫面上試玩一次（可投影），不會發卡。')),
      h('h3', {}, '提示（全班提示會依序送出）'), h('ol', { class: 't-hints' }, sc.hints.map((x, i) => h('li', { class: i < s.classHintLevel ? 'sent' : '' }, `${i + 1} 級：${x}`, i < s.classHintLevel ? h('small', {}, '　已送出') : null))),
      h('h3', {}, '常見錯誤 → 追問句'), h('ul', { class: 't-lines small' }, sc.errors.map((e) => h('li', {}, `${e.wrong} → 「${e.ask}」`))),
      h('details', { class: 't-more' }, h('summary', {}, '開門後的原理說明與常見誤解'), h('p', {}, sc.principle), h('ul', {}, sc.myths.map((m) => h('li', {}, m)))));
  }
  function miniDemo(L) {
    const games = ['tiles', 'rope', 'orbs', 'pattern'], names = ['踏亮地板格', '節奏跳繩', '光球靶場', '尋找色塊圖樣'];
    const mp = miniPanel({ game: games[L - 1], name: names[L - 1], onWin: () => say(true, '示範完成') });
    const ov = h('div', { class: 'overlay', role: 'dialog', 'aria-modal': 'true' }, h('div', { class: 'panel stack' }, h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('b', {}, '小遊戲示範（不發卡）'), h('button', { class: 'btn small', onclick: () => { mp.stop(); ov.remove(); } }, '關閉')), mp));
    document.body.append(ov);
  }
  function pace() {
    const s = state; if (!s || area !== 'lead') return;
    const t = Date.now() + skew, el = t - s.timer.stageStart;
    const tm = document.getElementById('t-time'); if (!tm) return;
    tm.textContent = fmtTime(el);
    const plan = s.stage >= 1 && s.stage <= 4 ? 11 + (s.timer.extra || 0) : 5;
    document.getElementById('t-plan').textContent = `建議 ${plan} 分・全課程 ${s.timer.classStart ? fmtTime(t - s.timer.classStart) : '00:00'}`;
    document.getElementById('t-pace').textContent = s.stage >= 1 && s.stage <= 4 && el > plan * 60000 ? '已超過建議時間：可以延長、送出提示、幫卡住的隊伍發備援卡或協助開門。不會自動通關。' : '';
  }

  // 各隊：卡片分配預覽、黑板、操作
  function teamsSection(s) {
    const box = h('section', { class: 't-card stack' }, h('h2', {}, `各隊情形（${s.hostTeams.length} 隊）`),
      h('p', { class: 'muted' }, '這裡看得到每位學生的卡片與正解，只在主持台顯示。'));
    for (const t of s.hostTeams) {
      const c = t.cond;
      const card = h('div', { class: 't-team' + (t.open ? ' open' : '') + (t.escaped ? ' escaped' : '') },
        h('div', { class: 't-team-head' }, h('b', {}, t.name), h('span', { class: 'muted' }, t.escaped ? '已逃出 ✓' : `第 ${t.level} 關${t.open ? '・門已開' : t.started ? '' : '・尚未開始'}${t.assisted ? '・教師協助' : ''}`),
          c ? h('span', { class: 't-conds' }, `卡片 ${c.mini.done}/${c.mini.total}・黑板 ${c.slots.done}/${c.slots.total}・依據 ${c.basis.done}/${c.basis.total}${t.level === 4 ? `・發布 ${c.publish ? '✓' : '—'}` : ''}`) : null));
      if (t.alloc) {
        for (const z of t.alloc) {
          const tb = h('table', { class: 't-alloc' }, h('thead', {}, h('tr', {}, ['編號', '玩家', '卡片資料', '正解', '小遊戲', '黑板', '操作'].map((x) => h('th', {}, x)))),
            h('tbody', {}, z.slots.map((r) => h('tr', {},
              h('td', {}, h('b', {}, r.no)), h('td', {}, r.n, r.holders.length ? h('small', { class: 'muted' }, ` ／代管：${r.holders.join('、')}`) : null),
              h('td', {}, h('code', {}, cardText(r.card))), h('td', {}, h('code', {}, r.answer)),
              h('td', {}, r.mini?.done ? `✓ ${MODE[r.mini.mode] || ''}` : '—'),
              h('td', { class: r.board ? 'st-' + r.board.status : '' }, r.board ? `${r.board.v}（${{ ok: '符合', order: '順序錯', wrong: '待修正' }[r.board.status]}）` : '空'),
              h('td', {}, !r.mini?.done ? B('發放備援卡', 'pass', 'small', { gid: t.id, no: r.no }) : null,
                h('select', { 'aria-label': `把編號 ${r.no} 的卡交給`, onchange: (e) => e.target.value && act('transfer', { gid: t.id, no: r.no, to: e.target.value }) }, h('option', { value: '' }, '轉交給…'), t.members.filter((m) => m.active).map((m) => h('option', { value: m.id }, m.n))))))));
          card.append(h('div', { class: 't-zone' }, h('div', {}, h('b', {}, z.title), h('span', { class: 'muted' }, `　完整：${z.show}　${z.solved ? '✓ 已拼出' : { wait: '有空格', order: '順序不一致', check: '有格子待確認', ok: '全部符合' }[z.band]}${z.active ? '' : '（尚未開放）'}`)), h('div', { class: 't-tablewrap' }, tb)));
        }
        if (t.level === 4 && t.publish) card.append(h('p', { class: 'muted' }, `發布檢查：嘗試 ${t.publish.tries || 0} 次${t.publish.blamed ? `，其中 ${t.publish.blamed} 次想公布修改者（已提醒）` : ''}${t.publish.done ? '，已完成' : ''}`));
      }
      card.append(h('div', { class: 't-members' }, t.members.map((m) => h('div', { class: 't-mem' + (m.active ? '' : ' off') },
        h('span', { class: 'dot ' + (m.online ? 'on' : 'off') }), h('b', {}, `${m.no ?? '–'} ${m.n}`), m.waiting ? h('small', { class: 'muted' }, '（下一關加入）') : null,
        m.basis ? h('small', {}, m.basis.ok ? (m.basis.teacher ? '　依據：口頭' : '　依據 ✓') : `　依據嘗試 ${m.basis.tries}`) : null,
        m.hint ? h('small', { class: 'muted' }, `　提示 ${m.hint} 級`) : null,
        t.started && !m.basis?.ok && !m.waiting ? B('口頭確認', 'oral', 'small quiet', { pid: m.id }) : null,
        h('button', { class: 'btn small quiet', onclick: () => act('setActive', { pid: m.id, on: !m.active }) }, m.active ? '暫停' : '恢復'),
        h('select', { 'aria-label': `把 ${m.n} 移到`, onchange: (e) => e.target.value && act('moveMember', { pid: m.id, gid: e.target.value }) }, h('option', { value: '' }, '移到…'), s.hostTeams.filter((x) => x.id !== t.id).map((x) => h('option', { value: x.id }, x.name)), h('option', { value: 'new' }, '＋新的一隊'))))));
      card.append(h('div', { class: 'row' },
        t.started && !t.open ? B('協助開門', 'assistOpen', 'small quiet', { gid: t.id }, `直接幫 ${t.name} 開第 ${t.level} 道門？（報告會標記「教師協助」）`) : null,
        t.started && !t.open ? h('button', { class: 'btn small quiet', onclick: () => realloc(t) }, '重新分配本關') : null,
        !t.started ? h('small', { class: 'muted' }, `本關開始時的編號：${t.nextOrder.map((x) => `${x.no}.${x.n}`).join('　')}`) : null));
      box.append(card);
    }
    return box;
  }
  async function realloc(t) {
    const r = await act('realloc', { gid: t.id }); if (!r?.preview) return;
    if (confirm(`新的編號表：\n${r.preview.map((x) => `${x.no} 號：${x.n}`).join('\n')}\n\n重新分配會清空 ${t.name} 這一關的黑板和卡片。確定？`)) act('realloc', { gid: t.id, confirm: true });
  }

  // ───────── 3 看學習情形 ─────────
  async function loadReport() { try { const r = await fetch(`/api/report?code=${code}`, { cache: 'no-store' }); if (r.ok) { rep = await r.json(); if (area === 'learn') render(); } } catch { } }
  function areaLearn() {
    ui.main.append(h('section', { class: 't-card stack' }, h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('h2', {}, '全班概況'), h('button', { class: 'btn small', onclick: loadReport }, '重新整理')),
      h('div', { class: 't-tablewrap' }, h('table', { class: 't-alloc' }, h('thead', {}, h('tr', {}, h('th', {}, '隊伍'), h('th', {}, '人數'), ...[1, 2, 3, 4].map((L) => h('th', {}, `第 ${L} 門`)), h('th', {}, '目前卡在'))),
        h('tbody', {}, (rep?.teams || []).map((t) => h('tr', {}, h('td', {}, t.name), h('td', {}, t.size), ...t.levels.map((l) => h('td', {}, l.opened ? `✓${l.mins ? ` ${l.mins} 分` : ''}${l.assisted ? '（協助）' : ''}` : '—')), h('td', {}, t.escaped ? '已逃出' : t.stuck || '')))))),
      h('p', { class: 'muted' }, '開門時間只供參考，不做排名。')));
    if (rep) ui.main.append(h('section', { class: 't-card stack' }, h('h2', {}, '中間步驟通過情形'),
      h('div', { class: 't-steps' }, rep.stepRates.map((lv) => h('div', { class: 't-steplv' }, h('b', {}, `${lv.L}. ${lv.name}`),
        h('ul', {}, lv.steps.map((st) => h('li', {}, h('span', {}, st.name), h('span', { class: 'bar' }, h('i', { style: { width: st.n ? `${Math.round(st.ok / st.n * 100)}%` : '0' } })), h('small', {}, `${st.ok}/${st.n}`)))),
        lv.followUp ? h('p', { class: 'warnline' }, `教師可追問：${lv.followUp} 人（答對但依據還沒說清楚）`) : null,
        Object.keys(lv.modes).length ? h('small', { class: 'muted' }, '小遊戲模式：' + Object.entries(lv.modes).map(([k, v]) => `${MODE[k] || k} ${v}`).join('、')) : null)))));
    ui.main.append(h('section', { class: 't-card row' }, h('a', { class: 'btn primary big', href: `/teacher/report?room=${code}`, target: '_blank', rel: 'noopener' }, '開啟完整學習報告'), h('span', { class: 'muted' }, '個別學生紀錄、出口回饋和匿名回饋都在完整報告。')));
    if (!rep) loadReport();
  }

  // ───────── 4 課後整理 ─────────
  function areaAfter() {
    const ci = h('input', { class: 'input mono', placeholder: `輸入 ${code} 以確認`, 'aria-label': '輸入房間加入碼確認清除', style: { maxWidth: '16rem' } });
    ui.main.append(
      h('section', { class: 't-card stack' }, h('h2', {}, '整理與匯出'), h('div', { class: 'row' },
        h('a', { class: 'btn big', href: `/teacher/report?room=${code}`, target: '_blank', rel: 'noopener' }, '學習報告（CSV、列印）'),
        h('a', { class: 'btn big', href: '/teacher/guide', target: '_blank', rel: 'noopener' }, '教師手冊'),
        h('a', { class: 'btn big', href: '/teacher/guide#troubleshoot', target: '_blank', rel: 'noopener' }, '排障說明'),
        h('a', { class: 'btn', href: '/teacher/report?demo=1', target: '_blank', rel: 'noopener' }, '報告示範（模擬資料）'))),
      h('details', { class: 't-card t-danger' }, h('summary', {}, '結束或清除（不可復原）'), h('div', { class: 'stack' },
        h('p', {}, '結束課程：學生不能再加入，紀錄保留。'), B('結束課程', 'end', 'danger', {}, '確定結束課程？'),
        h('p', {}, '清除房間紀錄：刪除這個房間所有學習紀錄，學生會被登出。建議先下載報告。'), ci,
        h('button', { class: 'btn danger', onclick: async () => { if (ci.value.trim().toUpperCase() !== code) { say(false, `請先輸入房間加入碼 ${code}。`); return; } try { await host('clear'); stop(); onExit('房間與學習紀錄已清除。'); } catch (e) { say(false, e.message); } } }, '清除房間紀錄'))));
  }
}
