// 導覽示範：每段都用「獨立範例」，不是正式題。教師逐步推進，投影與學生畫面同步。
import { h, morsePretty, playMorse, channelContrast, settings } from './common.js';

const PV = [128, 64, 32, 16, 8, 4, 2, 1];
let practice = null;

const TEXT = {
  create: ['點選頭、身體、腳的顏色。每個色票都有名字和圖樣。', '打開「自由畫布」，在身體上畫自己的圖案，可以撤銷、重做。', '按「🗺 城市」，用方向鍵或「跟上隊伍」走到黃色光圈的應變中心。'],
  A: [
    '示範郵件（不是正式題）：寄件顯示名寫著「快遞小幫手」。',
    '展開寄件資訊：實際地址是 notice@kuaidi-help.xyz。顯示名稱誰都可以隨便取。',
    '把滑鼠移到連結上（或長按）：實際網址和連結文字不一樣。只看單一線索還不夠，要問「這能證明什麼？還不能證明什麼？」'
  ],
  B: ['這是一張「虛構測試資料卡」，不是真的帳密。', '看地址列，再按「頁面資訊」看提交目的地。', '模擬送出後可以撤回；這裡只處理道具資料。'],
  C: ['示範（不同情境）：「我是班長，快把投票連結的驗證碼給我，不要問老師，來不及了！」', '找出三種句子：要你做什麼（給驗證碼）、催你（來不及了）、阻止你查證（不要問老師）。', '暫停動作：先不回，用你原本存的電話打給班長本人。'],
  D: ['「兩張圖片一樣」是已觀察。', '「對方是從公開頁拿到圖」是合理推測。', '「是誰做的」目前待確認——沒有證據不能指控。'],
  I: ['發布前三件事：版本、授權範圍、未授權個資。', '事實：「排程版本和核准紀錄不同」。', '推測：「有人故意換的」——還沒有證據。'],
  post: ['想一想：今天哪一步讓你先停下來？']
};

export function renderDemo(container, key, step, steps = []) {
  container.innerHTML = '';
  const box = h('div', { class: 'demo', role: 'region', 'aria-label': '導覽示範（獨立範例）' });
  box.append(h('h3', {}, '導覽員示範・獨立範例，不是正式題'));
  const body = h('div'); box.append(body);
  const cap = h('div', { class: 'caption', 'aria-live': 'polite' }); box.append(cap);
  if (key === 'E') demoE(body, step, cap);
  else if (key === 'F') demoF(body, step, cap);
  else if (key === 'G') demoG(body, step, cap);
  else if (key === 'H') demoH(body, step, cap);
  else { const lines = TEXT[key] || []; cap.textContent = lines[Math.min(step, lines.length - 1)] || ''; if (key === 'A') body.append(demoMail(step)); if (key === 'C') body.append(h('div', { class: 'big' }, step >= 1 ? '要求｜施壓｜阻止查證' : '💬')); }
  if (steps.length) box.append(h('div', { class: 'steps', 'aria-hidden': 'true' }, steps.map((s, i) => h('span', { class: i === step ? 'cur' : '' }, `${i + 1}. ${s}`))));
  container.append(box);
}
function demoMail(step) {
  return h('div', { class: 'demo-mail' }, h('div', {}, '寄件者：快遞小幫手', step >= 1 ? h('span', { class: 'hl' }, '　<notice@kuaidi-help.xyz>') : null),
    h('div', {}, '「您的包裹地址有誤，請 30 分鐘內 ', h('u', {}, '點此更新'), '」'), step >= 2 ? h('div', { class: 'hl' }, '實際網址：http://kuaidi-help.xyz/pay') : null);
}
function demoE(body, step, cap) {
  const bits = '01000001';
  body.append(h('div', { class: 'bulbs' }, [...bits].map((b, i) => h('div', { class: 'bulb-cell' }, h('small', { style: { visibility: step >= 2 ? 'visible' : 'hidden' } }, PV[i]), h('span', { class: 'bulb ' + (step >= 1 && b === '1' ? 'on' : '') }), h('small', {}, step >= 1 ? b : '0')))));
  if (step >= 3) body.append(h('div', { class: 'big' }, '64 + 1 = 65'));
  if (step >= 4) body.append(h('div', { class: 'big' }, 'ASCII 65 → A'));
  cap.textContent = ['八盞燈，每盞只有亮（1）或暗（0）。', '照順序點亮：0 1 0 0 0 0 0 1。', '每盞燈有位值：128、64、32、16、8、4、2、1。', '只把亮燈的位值加起來：64 + 1 = 65。', 'ASCII 規定 65 對應 A。燈號 → 數值 → 字元。'][Math.min(step, 4)];
}
function demoF(body, step, cap) {
  const beacon = h('div', { class: 'beacon', 'aria-hidden': 'true' });
  const run = () => playMorse('.-', { onLight: (on) => beacon.classList.toggle('on', on && !settings.reduceMotion) });
  body.append(h('div', { class: 'beacon-wrap' }, beacon, h('button', { class: 'btn small', onclick: run }, '▶ 重播'), step >= 1 ? h('div', { class: 'big' }, '短、長') : null));
  if (step === 0) setTimeout(run, 300);
  if (step >= 2) body.append(h('div', { class: 'big' }, `${morsePretty('.-')} → A`));
  if (step >= 3) body.append(h('div', { class: 'big' }, 'SEk= → HI'));
  cap.textContent = ['燈塔播放示範訊號，看清楚亮多久。', '標記：第一段短、第二段長。', '查摩斯表：短長 = A。正式訊號和這個不一樣。', 'Base64 示範：SEk= 拆開是 HI。規則公開，誰都能還原，不是加密。'][Math.min(step, 3)];
}
function demoG(body, step, cap) {
  const row = (t, warm) => h('div', { class: 'cipher-tiles' }, [...t].map((c) => h('span', { style: warm ? { background: '#ff8c1a' } : {} }, c)));
  body.append(row('CAT'));
  if (step >= 1) body.append(h('div', { class: 'big' }, '↓ 每個字母往後 2 格'), row('ECV', true));
  if (step >= 2) body.append(h('div', { class: 'big' }, 'Y→A　Z→B'));
  if (step >= 3) body.append(h('div', { class: 'big' }, '解密：ECV 往回 2 格 → CAT'));
  cap.textContent = ['示範原文 CAT。', 'C→E、A→C、T→V：每個字母都往後 2 格。', '字母表是一個圈：Y 往後 2 格是 A，Z 是 B。', '加密往後，解密往回。'][Math.min(step, 3)];
}
function demoH(body, step, cap) {
  const W = 640, H = 480;
  const cv = h('canvas', { width: W, height: H, role: 'img', 'aria-label': step >= 2 ? '練習圖的藍色通道，浮現「查看右下角」' : '練習圖' });
  body.append(cv);
  const draw = () => {
    const c = cv.getContext('2d'); c.drawImage(practice, 0, 0);
    if (step >= 1) { const src = c.getImageData(0, 0, W, H); const dst = c.createImageData(W, H); channelContrast(src, dst, 'B', step >= 2 ? 22 : 1); c.putImageData(dst, 0, 0); }
  };
  if (practice && practice.complete) draw(); else { practice = new Image(); practice.onload = draw; practice.src = '/assets/practice.png'; }
  body.append(h('div', { class: 'row' }, ['全彩', '藍色通道', '藍色通道＋高對比'].map((t, i) => h('span', { class: 'pill' + (i === Math.min(step, 2) ? ' ok' : '') }, t))));
  cap.textContent = ['一張普通的練習圖。', '只看藍色通道：畫面變了，但字還不清楚。', '再拉高對比：「查看右下角」浮現。找到後還要讀懂內容、確認來源。'][Math.min(step, 2)];
}
