// 教師主持台：依「今天要做的事」分成四區——開始上課、帶活動、看學習情形、課後整理
// 這支檔案只發給有教師工作階段的瀏覽器；所有操作仍由伺服器逐一驗證。
import { h, api, Live, connLabel, toast, fmtTime } from '/js/common.js';
import { renderDemo } from '/js/demo.js';
import { bindDnD } from '/js/dnd.js';

const AREAS = [['start', '1', '開始上課'], ['lead', '2', '帶活動'], ['learn', '3', '看學習情形'], ['after', '4', '課後整理']];
const KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
const short = (g) => (g.key === 'create' ? '進城' : g.key === 'post' ? '回顧' : g.key);

export function mount(app, code, { onExit }) {
  let state = null, skew = 0, area = null, live = null, base = location.origin, alive = true;
  const ui = {};
  const host = (action, body = {}) => api('/api/host/' + action, { code, ...body });

  // 骨架
  app.innerHTML = '';
  ui.conn = h('span', { class: 'conn' }, h('span', { class: 'dot wait' }), ' 連線中…');
  ui.nav = h('nav', { class: 't3-nav', 'aria-label': '主持台分區' });
  ui.main = h('main', { class: 't3-main', id: 't3-main', tabindex: '-1' });
  ui.fb = h('div', { class: 't3-status', role: 'status', 'aria-live': 'polite' });
  app.append(
    h('header', { class: 't3-top' },
      h('div', { class: 't3-brand' }, h('small', {}, '色塊人城市｜主持台'), h('div', {}, '房間 ', h('b', { class: 'mono' }, code))),
      ui.conn,
      h('div', { class: 'row' },
        h('a', { class: 'btn small ghost-l', href: '/teacher?room=', onclick: (e) => { e.preventDefault(); stop(); onExit(' '); } }, '切換房間'),
        h('button', { class: 'btn small ghost-l', onclick: logout }, '登出'))),
    ui.nav, ui.main, ui.fb);

  fetch('/api/info').then((r) => r.json()).then((info) => {
    if (info.publicUrl) base = info.publicUrl;
    else if (/^(localhost|127\.)/.test(location.hostname) && info.lan.length) { base = info.lan[0]; ui.lanWarn = `你用 localhost 開主持台。學生裝置請連 ${info.lan.join(' 或 ')}（QR Code 已改用這個網址）。`; }
    if (state) render();
  }).catch(() => { });

  live = new Live({ code, role: 'host' }, {
    onState: (s) => { if (!alive) return; state = s; skew = s.t - Date.now(); if (!area) area = s.seg.key === 'create' && s.playerCount === 0 ? 'start' : 'lead'; render(); },
    onStatus: (st) => { ui.conn.innerHTML = ''; ui.conn.append(h('span', { class: 'dot ' + st }), ' ' + connLabel(st)); },
    onFatal: () => { if (!alive) return; stop(); onExit('主持權限已失效，或房間已清除。畫面上的主持資料已清除。'); }
  });
  const timer = setInterval(renderPace, 1000);
  function stop() { alive = false; clearInterval(timer); live?.es?.close(); app.innerHTML = ''; }
  async function logout() {
    if (!confirm('登出後，這個瀏覽器不能再主持任何房間（學生不受影響）。要換裝置主持，請先記下主持密鑰。確定登出？')) return;
    try { await api('/api/teacher/logout', {}); stop(); onExit('已登出教師身分，這台裝置上的主持資料已清除。'); }
    catch (e) { say(false, e.message); }
  }
  function say(ok, text) { ui.fb.className = 't3-status ' + (ok ? 'ok' : 'no'); ui.fb.textContent = text; clearTimeout(say.t); say.t = setTimeout(() => { ui.fb.textContent = ''; ui.fb.className = 't3-status'; }, 5000); }
  async function act(action, body = {}, confirmMsg) {
    if (confirmMsg && !confirm(confirmMsg)) return;
    try { const r = await host(action, body); say(true, r.msg || '完成'); return r; }
    catch (e) {
      if (action === 'regroup' && /強制/.test(e.message) && confirm(e.message)) return act('regroup', { ...body, force: true });
      say(false, e.message);
    }
  }
  const B = (label, action, cls = '', body, cm, attrs = {}) => h('button', { class: 'btn ' + cls, onclick: () => act(action, body, cm), ...attrs }, label);

  function render() {
    if (!state || !alive) return;
    const s = state;
    // 分區導覽（附當下提示）
    ui.nav.innerHTML = '';
    for (const [k, n, label] of AREAS) {
      const badge = k === 'start' ? `${s.playerCount} 人` : k === 'lead' ? short(s.seg) : k === 'learn' ? `${s.progress.done}/${s.progress.total}` : '';
      ui.nav.append(h('button', { class: 't3-navbtn' + (area === k ? ' on' : ''), 'aria-current': area === k ? 'page' : null, onclick: () => { area = k; render(); ui.main.focus({ preventScroll: true }); } },
        h('span', { class: 'n' }, n), label, badge ? h('small', {}, badge) : null));
    }
    const ae = document.activeElement; const keep = ae && ui.main.contains(ae) && /INPUT|SELECT|TEXTAREA/.test(ae.tagName);
    if (keep) return;
    ui.main.innerHTML = '';
    ({ start: areaStart, lead: areaLead, learn: areaLearn, after: areaAfter })[area]();
  }

  // ───────── 1 開始上課 ─────────
  function areaStart() {
    const s = state; const join = `${base}/?room=${code}`;
    const keyBox = h('div', { class: 'stack' });
    ui.main.append(
      ui.lanWarn ? h('div', { class: 'feedback info' }, ui.lanWarn) : null,
      h('section', { class: 't3-card t3-join' },
        h('div', {}, h('div', { class: 't3-label' }, '學生加入碼'), h('div', { class: 't3-code mono' }, code), h('div', { class: 'mono t3-url' }, join)),
        h('div', { class: 'stack' },
          h('div', { class: 'row' }, h('button', { class: 'btn primary big', onclick: showQr }, '投影加入 QR Code'),
            h('a', { class: 'btn big', href: `/teacher/projector?room=${code}`, target: '_blank', rel: 'noopener' }, '開啟投影畫面')),
          h('p', { class: 'muted' }, '投影畫面只顯示情境、示範和全班進度，不顯示個別學生的答案或文字。'))),
      h('section', { class: 't3-card stack' }, h('h2', {}, '學生就緒情形'),
        h('div', { class: 't3-stats' },
          stat(s.playerCount, '已加入'), stat(s.onlineCount, '在線'),
          stat(s.seg.key === 'create' ? s.progress.done : '—', '做好角色＋入城問卷')),
        h('p', {}, '學生打開網址 → 輸入加入碼和暱稱 → 做色塊人 → 回答三題入城問卷。大多數人就緒後，到「2 帶活動」。'),
        h('button', { class: 'btn', onclick: () => { area = 'lead'; render(); } }, '前往帶活動 →')),
      h('details', { class: 't3-card' }, h('summary', {}, '換裝置主持：主持密鑰'),
        h('p', {}, '換電腦時，在教師入口輸入「加入碼＋主持密鑰」就能繼續主持。', h('b', {}, '不要給學生。')),
        h('button', { class: 'btn small', onclick: async () => {
          keyBox.innerHTML = '';
          try { const r = await fetch(`/api/teacher/key?code=${code}`, { cache: 'no-store' }); const j = await r.json(); if (!r.ok) throw new Error(j.error);
            const k = h('code', { class: 't3-key' }, j.key);
            keyBox.append(k, h('button', { class: 'btn small', onclick: async () => { try { await navigator.clipboard.writeText(j.key); say(true, '已複製主持密鑰。'); } catch { say(false, '無法自動複製，請手動選取。'); } } }, '複製'));
            setTimeout(() => keyBox.innerHTML = '', 60000);
          } catch (e) { say(false, e.message || '無法取得主持密鑰'); }
        } }, '顯示主持密鑰（60 秒後隱藏）'), keyBox));
  }
  const stat = (n, label) => h('div', { class: 't3-stat' }, h('b', {}, n), h('span', {}, label));
  function showQr() {
    const join = `${base}/?room=${code}`;
    const qr = qrcode(0, 'M'); qr.addData(join); qr.make();
    const ov = h('div', { class: 'overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': '加入 QR Code', onclick: (e) => { if (e.target === ov) ov.remove(); } },
      h('div', { class: 'card stack t3-qr' }, h('div', { html: qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true }) }),
        h('div', { class: 't3-code mono' }, code), h('div', { class: 'mono t3-url' }, join), h('button', { class: 'btn big', onclick: () => ov.remove() }, '關閉')));
    document.body.append(ov); ov.querySelector('button').focus();
  }

  // ───────── 2 帶活動 ─────────
  function areaLead() {
    const s = state, sc = s.script, solo = ['create', 'post'].includes(s.seg.key);
    const next = s.segments[s.seg.index + 1];
    const phase = s.paused ? '暫停中' : solo ? '學生個人進行中' : s.segPhase === 'guide' ? '導覽與示範中' : '學生實作中';
    // 段落時間軸
    const line = h('div', { class: 'seg-line', role: 'list', 'aria-label': '課程段落' }, s.segments.map((g, i) => h('button', { role: 'listitem', class: 'seg-chip' + (i === s.seg.index ? ' cur' : i < s.seg.index ? ' past' : ''), title: g.title,
      onclick: () => i !== s.seg.index && act('goto', { seg: i, phase: i < s.seg.index ? 'work' : 'guide' }, `跳到「${g.title}」？學生畫面會一起切換。`) }, `${g.lesson ? `${g.lesson}・` : ''}${short(g)}`)));
    // 主要動作：一次只突出一個
    const big = h('div', { class: 't3-bigrow' });
    if (!solo && s.segPhase === 'guide') {
      big.append(B('開始實作', 'start', 'primary huge'));
    } else if (next) {
      big.append(B(`帶隊前進：${next.title}`, 'next', 'primary huge', {}, s.progress.done < s.progress.total ? `還有 ${s.progress.total - s.progress.done} ${s.progress.unit}沒完成這一段。前進後他們仍可回頭完成，也可以由你「補線索」。確定前進？` : null));
    }
    if (!solo) big.append(B(s.classHint >= 3 ? '全班提示已全部顯示' : `顯示全班提示（第 ${s.classHint + 1} 層）`, 'classHint', 'big', {}, null, { disabled: s.classHint >= 3 }));
    if (!solo && s.segPhase === 'guide' && next) big.append(B(`略過本段，前進：${next.title}`, 'next', 'quiet', {}, '這一段還沒開始實作。確定直接前進？'));
    const sec = h('div', { class: 't3-secrow' },
      B(s.paused ? '繼續' : '暫停全班', 'pause', 'small', { on: !s.paused }), B('加時 1 分', 'extend', 'small', { minutes: 1 }), B('加時 3 分', 'extend', 'small', { minutes: 3 }),
      B('重播情境給學生', 'replay', 'small'), B(s.muteAll ? '取消全班靜音' : '全班靜音', 'mute', 'small', { on: !s.muteAll }));
    // 示範步驟
    const demoBox = h('div', { class: 't3-demo' });
    if (sc.demo.length) renderDemo(demoBox, s.seg.key, s.demoStep, sc.demo);
    const demo = sc.demo.length ? h('div', { class: 'stack' }, h('h3', {}, '開始示範（投影和學生畫面會同步）'),
      h('div', { class: 't3-demosteps' }, sc.demo.map((d, i) => h('button', { class: 'btn' + (i === s.demoStep ? ' primary' : ''), 'aria-pressed': String(i === s.demoStep), onclick: () => act('demo', { step: i }) }, `${i + 1}. ${d}`))),
      h('details', {}, h('summary', {}, '預覽目前示範'), demoBox)) : null;

    ui.main.append(
      h('section', { class: 't3-card stack' },
        line,
        h('div', { class: 't3-now' },
          h('div', {}, h('div', { class: 't3-label' }, `第 ${s.seg.lesson || 1} 節・${phase}`), h('h2', { class: 't3-title' }, s.seg.title), h('span', { class: 'tag-chip' }, s.seg.tag)),
          h('div', { class: 't3-clock' }, h('div', { class: 'mono', id: 't3-time' }, '00:00'), h('small', { id: 't3-plan' }, ''), h('div', { class: 't3-prog' }, `${s.progress.done}／${s.progress.total} ${s.progress.unit}完成`))),
        h('div', { id: 't3-pace', class: 't3-pace' }),
        big, sec),
      h('section', { class: 't3-card stack t3-script' },
        h('h2', {}, '導覽台詞（可直接照讀）'),
        h('ol', { class: 't3-lines' }, sc.guide.map((x) => h('li', {}, x))),
        demo,
        h('h3', {}, '三層提示（「顯示全班提示」會依序送出）'),
        h('ol', { class: 't3-hints' }, sc.hints.map((x, i) => h('li', { class: i < s.classHint ? 'sent' : '' }, x, i < s.classHint ? h('small', {}, '　已送出') : null))),
        sc.errors.length ? h('div', {}, h('h3', {}, '常見迷思 → 怎麼引導'), h('ul', { class: 't3-lines small' }, sc.errors.map((x) => h('li', {}, x)))) : null,
        h('details', { class: 't3-more' }, h('summary', {}, '完整背景（備課參考）'),
          h('p', {}, h('b', {}, '學習目標：'), sc.objective, `（預計 ${sc.minutes} 分${sc.extra ? `＋加時 ${sc.extra} 分` : ''}）`),
          h('p', {}, h('b', {}, '情境卡：'), `${s.seg.card.time}｜${s.seg.card.head}——${s.seg.card.text}`),
          h('div', {}, h('b', {}, '學生看到的對話：'), h('ul', {}, s.seg.scene.map((l) => h('li', {}, `${l.who}（${l.when}）：${l.say}`)))),
          h('p', {}, h('b', {}, '正式素材：'), sc.material),
          h('p', {}, h('b', {}, '概念小結：'), sc.summary))),
      rosterSection());
    renderPace();
  }

  function renderPace() {
    const s = state; if (!s || area !== 'lead') return;
    const t = Date.now() + skew, el = t - s.timer.segStart;
    const tm = document.getElementById('t3-time'), pl = document.getElementById('t3-plan'), pc = document.getElementById('t3-pace');
    if (!tm) return;
    tm.textContent = fmtTime(el);
    pl.textContent = `建議 ${s.seg.minutes} 分・全課程 ${s.timer.classStart ? fmtTime(t - s.timer.classStart) : '00:00'}`;
    const over = el > s.seg.minutes * 60000;
    pc.textContent = over ? '已超過建議時間：可以加時、送出全班提示、幫卡住的組「補線索」，或帶隊前進。' : '';
  }

  // 名單與分組
  function rosterSection() {
    const s = state, cur = s.seg.key;
    const box = h('div', { class: 'gcards' });
    bindDnD(box, (pid, gid) => act('moveMember', { pid, gid }));
    for (const g of s.groups) {
      const a = g.acts[cur];
      box.append(h('div', { class: 'gcard', 'data-drop': g.id, tabindex: '0', 'aria-label': `放到 ${g.name}` },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('b', {}, g.name), h('span', { class: 'muted' }, a?.done ? (a.assisted ? '已完成（教師協助）' : '已完成') : a?.started ? '作答中' : '尚未開始')),
        ...g.members.map((m) => h('div', { class: 'gmember', 'data-drag': m.id, tabindex: '0', role: 'button', 'aria-label': `${m.n}，可拖到別組` },
          h('span', { class: 'dot ' + (m.online ? 'on' : 'off') }), h('span', {}, m.n), h('small', { class: 'muted' }, m.role || ''),
          h('select', { 'aria-label': `把 ${m.n} 移到`, onclick: (e) => e.stopPropagation(), onchange: (e) => e.target.value && act('moveMember', { pid: m.id, gid: e.target.value }) },
            h('option', { value: '' }, '移到…'), s.groups.filter((x) => x.id !== g.id).map((x) => h('option', { value: x.id }, x.name)), h('option', { value: 'new' }, '＋新的一組')))),
        a && !['create', 'post'].includes(cur) ? h('div', { class: 'row' },
          a.steps ? h('div', { class: 'stepdots', 'aria-label': '步驟' }, a.steps.map((st) => h('span', { class: st.ok ? 'ok' : st.tries ? 'try' : '', title: `${st.name}${st.ok ? '：完成' : st.tries ? `：嘗試 ${st.tries} 次` : ''}` }))) : null,
          !a.done ? h('button', { class: 'btn small quiet', onclick: () => act('assist', { gid: g.id, key: cur }, `直接給 ${g.name} 本段的線索？（裝置故障或卡太久時使用，報告會標記「教師協助」）`) }, '補線索') : null,
          cur === 'C' && !a.oral ? h('button', { class: 'btn small quiet', onclick: () => act('oral', { gid: g.id, key: 'C' }) }, '記錄口頭完成') : null) : null));
    }
    box.append(h('div', { class: 'gcard gnew', 'data-drop': 'new', tabindex: '0' }, '＋ 新的一組（把隊員拖到這裡）'));
    return h('section', { class: 't3-card stack' },
      h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('h2', {}, `名單與分組（${s.playerCount} 人）`),
        h('div', { class: 'row' }, B('重新平均分組：每組 4 人', 'regroup', 'small', { size: 4 }), B('每組 3 人', 'regroup', 'small', { size: 3 }))),
      h('p', { class: 'muted' }, '學生依加入順序自動分組。拖曳隊員可換組，也可以用隊員旁的選單。'),
      box);
  }

  // ───────── 3 看學習情形 ─────────
  function areaLearn() {
    const s = state;
    // 需要追問的概念（全班彙總）
    const misc = {};
    for (const g of s.groups) for (const k of KEYS) for (const m of g.acts[k]?.misc || []) { misc[m] = misc[m] || { n: 0, acts: new Set() }; misc[m].n++; misc[m].acts.add(k); }
    const miscList = Object.entries(misc).sort((a, b) => b[1].n - a[1].n);
    const t = h('table', { class: 'matrix' });
    t.append(h('thead', {}, h('tr', {}, h('th', {}, '小組'), h('th', {}, '人數'), ...KEYS.map((k) => h('th', {}, k)), h('th', {}, '入城／新情境問卷'))));
    t.append(h('tbody', {}, s.groups.map((g) => h('tr', {}, h('td', {}, g.name), h('td', {}, g.members.length),
      ...KEYS.map((k) => { const a = g.acts[k]; return h('td', {}, a?.done ? (a.assisted ? '協助' : '完成') : a?.started ? '進行中' : '—'); }),
      h('td', {}, `${g.members.filter((m) => m.pre).length}／${g.members.filter((m) => m.post).length}`)))));
    ui.main.append(
      h('section', { class: 't3-card stack' }, h('h2', {}, '全班概況'),
        h('div', { class: 't3-stats' }, stat(s.playerCount, '位學生'), stat(s.groups.filter((g) => g.members.length).length, '組'), stat(`${s.progress.done}/${s.progress.total}`, `${s.progress.unit}完成本段`)),
        h('div', { class: 't3-tablewrap' }, t),
        h('p', { class: 'muted' }, '「協助」表示由你補線索完成。未完成不等於答錯。')),
      h('section', { class: 't3-card stack' }, h('h2', {}, '需要追問的概念'),
        miscList.length ? h('ul', { class: 't3-misc' }, miscList.map(([k, v]) => h('li', {}, h('b', {}, s.miscInfo[k]?.name || k), h('small', { class: 'muted' }, `　出現 ${v.n} 次・活動 ${[...v.acts].join('、')}`), h('div', {}, '可以問：', s.miscInfo[k]?.ask || '')))) : h('p', { class: 'muted' }, '目前還沒有常見誤區紀錄。')),
      h('section', { class: 't3-card stack' }, h('h2', {}, '前後測與回饋'),
        s.prePost?.length ? h('ul', {}, s.prePost.map((c) => h('li', {}, `${c.label}：入城 ${c.pre == null ? '—' : Math.round(c.pre * 100) + '%'}（${c.preN} 人）→ 新情境 ${c.post == null ? '—' : Math.round(c.post * 100) + '%'}（${c.postN} 人）`))) : null,
        h('p', { class: 'muted' }, '個人學習紀錄、學生同意分享的文字和匿名遊戲回饋都在完整報告裡，預設不顯示自由文字。'),
        h('div', { class: 'row' }, h('a', { class: 'btn primary big', href: `/teacher/report?room=${code}`, target: '_blank', rel: 'noopener' }, '開啟完整學習報告'),
          B(s.anonymous ? '報告：目前匿名' : '報告改為匿名代號', 'anonymous', '', { on: !s.anonymous }))));
  }

  // ───────── 4 課後整理 ─────────
  function areaAfter() {
    const confirmIn = h('input', { class: 'input mono', placeholder: `輸入 ${code} 以確認`, 'aria-label': '輸入房間加入碼確認清除' });
    ui.main.append(
      h('section', { class: 't3-card stack' }, h('h2', {}, '整理與匯出'),
        h('div', { class: 't3-links' },
          h('a', { class: 'btn big', href: `/teacher/report?room=${code}`, target: '_blank', rel: 'noopener' }, '學習報告（可下載 CSV、列印）'),
          h('a', { class: 'btn big', href: '/teacher/guide', target: '_blank', rel: 'noopener' }, '教師手冊'),
          h('a', { class: 'btn big', href: '/teacher/guide#troubleshoot', target: '_blank', rel: 'noopener' }, '排障說明'),
          h('a', { class: 'btn', href: '/teacher/report?demo=1', target: '_blank', rel: 'noopener' }, '報告示範（模擬資料）'),
          h('a', { class: 'btn', href: '/teacher/report?blank=1', target: '_blank', rel: 'noopener' }, '空白報告樣例'))),
      h('details', { class: 't3-card t3-danger' }, h('summary', {}, '結束或清除（不可復原）'),
        h('div', { class: 'stack' },
          h('p', {}, '結束課程：學生不能再加入，但紀錄保留，可以繼續看報告。'),
          B('結束課程', 'end', 'danger', {}, '確定結束課程？學生將無法再加入。'),
          h('hr'),
          h('p', {}, '清除房間紀錄：刪除這個房間所有學習紀錄，學生會被登出。建議先下載報告。'),
          confirmIn,
          h('button', { class: 'btn danger', onclick: async () => {
            if (confirmIn.value.trim().toUpperCase() !== code) { say(false, `請先輸入房間加入碼 ${code}。`); return; }
            try { await host('clear'); stop(); onExit('房間與學習紀錄已清除。'); } catch (e) { say(false, e.message); }
          } }, '清除房間紀錄'))));
  }
}
