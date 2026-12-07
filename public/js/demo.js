// 導覽示範（獨立示範題，教師逐步推進，投影與學生畫面同步）
import { h, MORSE, morsePretty, morseWords, applyContrast, playMorse, settings } from './common.js';

const PV = [128, 64, 32, 16, 8, 4, 2, 1];
let practiceImg = null;

export function renderDemo(container, station, step, steps = []) {
  container.innerHTML = '';
  const box = h('div', { class: 'demo', role: 'region', 'aria-label': '導覽示範' });
  const title = ['示範：01000001 → 65 → A', '示範：.- → A 號信箱 → LOOK', '示範：ROSE ⇄ URVH', '示範：藏在畫框裡的字'][station] || '';
  box.append(h('h3', {}, title));
  const body = h('div');
  box.append(body);
  const cap = h('div', { class: 'caption', 'aria-live': 'polite' });
  if (station === 0) demo1(body, step, cap);
  if (station === 1) demo2(body, step, cap);
  if (station === 2) demo3(body, step, cap);
  if (station === 3) demo4(body, step, cap);
  box.append(cap);
  if (steps.length) box.append(h('div', { class: 'steps', 'aria-hidden': 'true' }, steps.map((s, i) => h('span', { class: i === step ? 'cur' : '' }, `${i + 1}. ${s}`))));
  container.append(box);
}

function demo1(body, step, cap) {
  const bits = '01000001'.split('').map(Number);
  const lamps = h('div', { class: 'lamps' });
  PV.forEach((pv, i) => {
    const on = step >= 1 && bits[i] === 1;
    lamps.append(h('div', { class: 'lamp', 'aria-pressed': String(on), 'aria-label': `位值 ${pv}，${on ? '亮' : '暗'}` },
      h('span', { class: 'pv', style: { visibility: step >= 2 ? 'visible' : 'hidden' } }, pv),
      h('span', { class: 'bulb' }), h('span', { class: 'bit' }, step >= 1 ? bits[i] : 0)));
  });
  body.append(lamps);
  if (step >= 3) body.append(h('div', { class: 'big', style: { marginTop: '.6rem' } }, '64 + 1 = 65'));
  if (step >= 4) body.append(h('div', { class: 'big' }, 'ASCII 65 → A'));
  cap.textContent = [
    '八盞燈，每盞只有亮（1）或暗（0）。',
    '照順序點亮：0 1 0 0 0 0 0 1。',
    '每盞燈有位值：128、64、32、16、8、4、2、1。',
    '只把亮燈的位值加起來：64 + 1 = 65。',
    'ASCII 規定數值 65 對應字元 A。01000001、65、A 是三個連續步驟。'
  ][Math.min(step, 4)];
}

function demo2(body, step, cap) {
  const beacon = h('div', { class: 'beacon', 'aria-hidden': 'true' });
  const pulses = h('div', { class: 'pulses' }, '.-'.split('').map((c) => h('i', { class: c === '.' ? 'dot' : 'dash' })));
  const replay = h('button', { class: 'btn small', onclick: () => run() }, '▶ 重播訊號');
  function run() { playMorse('.-', { onLight: (on) => beacon.classList.toggle('on', on && !settings.reduceMotion) }); }
  body.append(h('div', { class: 'beacon-wrap' }, beacon, h('div', {}, pulses, h('div', { class: 'big' }, `${morsePretty('.-')}`), h('div', {}, `（${morseWords('.-')}）`)), replay));
  if (step === 0) setTimeout(run, 300);
  if (step >= 1) body.append(h('div', { class: 'big', style: { marginTop: '.5rem' } }, `${morsePretty(MORSE.A)} → A`));
  if (step >= 2) body.append(h('div', { class: 'row', style: { marginTop: '.5rem' } }, h('span', { class: 'mailbox', style: { width: '64px', background: '#fff3bf' } }, 'A'), h('span', { class: 'big' }, 'TE9PSw==')));
  if (step >= 3) body.append(h('div', { class: 'big' }, 'Base64 → LOOK'));
  cap.textContent = [
    '燈塔播放訊號：一個短、一個長。點代表短，線代表長。',
    '查摩斯表：·－ 是 A。所以要打開 A 號信箱。',
    'A 號示範信箱裡是一串文字：TE9PSw==。',
    '放進 Base64 解碼機，還原成 LOOK。兩者都在變換表示方式。'
  ][Math.min(step, 3)];
}

function demo3(body, step, cap) {
  const plain = 'ROSE', cipher = 'URVH';
  const row = (txt, hl) => h('div', { class: 'cipher-tiles', style: { margin: '.3rem 0' } }, txt.split('').map((c) => h('span', { style: hl ? { background: '#ff8c1a' } : {} }, c)));
  if (step <= 1 || step === 3) body.append(row(plain));
  if (step >= 1 && step !== 4) body.append(h('div', { class: 'big' }, step >= 2 ? '↑ 往回 3 格（解密）' : '↓ 每個字母後移 3 格（加密）'), row(cipher, true));
  if (step === 2) body.append(h('div', { class: 'row', style: { marginTop: '.5rem' } }, h('span', { class: 'pill' }, '← 往回 3 格？'), h('span', { class: 'pill' }, '往後 3 格 →？')));
  if (step === 4) body.append(h('div', { class: 'big' }, 'X Y Z → A B C'), h('div', { class: 'big' }, 'Z +3：Z→A→B→C'));
  cap.textContent = [
    '原文是 ROSE。金鑰是位移格數 3。',
    '加密：每個字母往後 3 格，R→U、O→R、S→V、E→H，變成 URVH。',
    '要解密，該往哪個方向？想一想再回答。',
    '解密要反向操作：每個字母往回 3 格，URVH 又變回 ROSE。',
    '字母表是一個圈：Z 往後 3 格會繞回 C。'
  ][Math.min(step, 4)];
}

function demo4(body, step, cap) {
  const k = [1, 6, 22][Math.min(step, 2)];
  const cv = h('canvas', { width: 640, height: 480, 'aria-label': step >= 2 ? '練習照片，畫框上緣浮現「看右下角」' : '練習照片' });
  body.append(cv);
  const draw = () => {
    const c = cv.getContext('2d');
    c.drawImage(practiceImg, 0, 0);
    if (k > 1) {
      const src = c.getImageData(0, 0, 640, 480); const dst = c.createImageData(640, 480);
      applyContrast(src, dst, k); c.putImageData(dst, 0, 0);
    }
  };
  if (practiceImg && practiceImg.complete) draw();
  else { practiceImg = new Image(); practiceImg.onload = draw; practiceImg.src = '/assets/practice.png'; }
  body.append(h('div', { class: 'row', style: { marginTop: '.4rem' } }, h('span', {}, '對比'), h('div', { class: 'bar', style: { flex: 1 } }, h('i', { style: { width: `${(k / 22) * 100}%` } })), h('b', {}, `×${k}`)));
  cap.textContent = [
    '這是一張普通的練習照片，看起來沒什麼特別。',
    '把對比調高一點，畫框好像有東西……',
    '對比推到最高：畫框裡浮現「看右下角」。字一直藏在像素裡。'
  ][Math.min(step, 2)];
}
