// 題庫：四站各 10 組等難度變體 + 獨立示範題
// 所有 ASCII／摩斯／Base64／凱薩資料都由程式依正確規則產生，避免手打錯誤。
'use strict';

const MORSE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....',
  I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.',
  Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-',
  Y: '-.--', Z: '--..'
};

const toBinary = (ch) => ch.charCodeAt(0).toString(2).padStart(8, '0');
const toBase64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const caesar = (s, n) => s.replace(/[A-Z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 65 + n) % 26 + 26) % 26 + 65));

// ── 旅程變體（第一站＋第二站連動）：第一站解出的字母 = 第二站的信箱 ──
// 字母挑選：二進位亮燈 2–4 盞、摩斯 3–4 個符號，難度相近
const JOURNEY_RAW = [
  ['J1', 'B', 'MAP'],
  ['J2', 'C', 'PIER'],
  ['J3', 'D', 'DOCK'],
  ['J4', 'F', 'PORT'],
  ['J5', 'H', 'SHIP'],
  ['J6', 'J', 'BOAT'],
  ['J7', 'L', 'TOUR'],
  ['J8', 'P', 'ROAD'],
  ['J9', 'R', 'BELL'],
  ['J10', 'K', 'LAMP']
];

const MAILBOX_LETTERS = JOURNEY_RAW.map((j) => j[1]).sort();
// 非目標信箱的誘餌內容（皆為合法 Base64，但不是任何人的答案）
const DECOYS = ['WAIT', 'NOPE', 'SKIP', 'LATE', 'OOPS', 'NEXT', 'FAKE', 'SALE', 'HMM', 'TRY'];

const JOURNEYS = JOURNEY_RAW.map(([id, letter, word]) => {
  const code = letter.charCodeAt(0);
  const binary = toBinary(letter);
  const bits = binary.split('').map(Number);
  const places = [128, 64, 32, 16, 8, 4, 2, 1];
  const litPlaces = places.filter((p, i) => bits[i] === 1);
  return {
    id, letter, code, binary, litPlaces,
    morse: MORSE[letter],
    word, base64: toBase64(word)
  };
});

// ── 作品變體（第三站＋第四站連動）：第三站還原的檔名 = 第四站要查的作品 ──
// 每個檔名都含 1 個 X/Y/Z，使解密時恰好經過一次 A→X 的環繞，難度一致
const ARTWORK_RAW = [
  ['W1', 'HAZE', 'R7', '霧光眼妝', ['#7b5ea7', '#f2c6de', '#3d2b56']],
  ['W2', 'ZEST', 'K4', '柑橘清新妝', ['#f29b30', '#ffe08a', '#7a4b12']],
  ['W3', 'ZINC', 'M9', '銀灰金屬妝', ['#8f9aa6', '#dfe6ee', '#3b4450']],
  ['W4', 'YARN', 'T2', '毛線編髮', ['#d9534f', '#f7d1cd', '#5b2220']],
  ['W5', 'YOGA', 'P5', '清透裸妝', ['#e7b98f', '#fff1e2', '#7a5332']],
  ['W6', 'DOZE', 'N3', '慵懶睡顏妝', ['#9fb7e0', '#eef3fb', '#3c4f73']],
  ['W7', 'MAZE', 'W6', '迷宮辮髮', ['#4f8f5b', '#d5eed9', '#1f3d25']],
  ['W8', 'NAVY', 'H8', '海軍藍眼線', ['#2c4a8a', '#cdd8f0', '#111d38']],
  ['W9', 'ZONE', 'D9', '分區彩妝', ['#e0568f', '#fbd3e3', '#5c1736']],
  ['W10', 'LUXE', 'F6', '奢華晚宴妝', ['#b88a2e', '#f6e7bf', '#4a3610']]
];
const SHIFT = 3;
const ARTWORKS = ARTWORK_RAW.map(([id, file, code, theme, palette]) => ({
  id, file, cipher: caesar(file, SHIFT), shift: SHIFT, code, theme, palette,
  approved: 'V2', answer4: `V2-${code}`
}));

// ── 示範題（獨立，不會派給學生）──
const DEMO = {
  s1: { binary: '01000001', litPlaces: [64, 1], code: 65, letter: 'A' },
  s2: { morse: '.-', letter: 'A', base64: 'TE9PSw==', word: 'LOOK' },
  s3: { plain: 'ROSE', cipher: caesar('ROSE', 3), wrapFrom: 'Z', wrapTo: caesar('Z', 3) },
  s4: { reveal: '看右下角' }
};

const STATIONS = [
  {
    key: 's1', name: '霓虹招牌街', short: '第一站', icon: '💡',
    goal: '港口方向牌斷電了，找回你的投遞站代號（一個英文字母）。',
    teach: 'Binary Code（二進位）與 ASCII',
    script: [
      'Binary Code 是用 0 和 1 表示資料。這一站用二進位表示數值。',
      'ASCII 規定某個數值對應哪個字元。',
      '你看到的 01000001、65 和 A，在這個例子裡是三個連續步驟。'
    ],
    demoSteps: ['八盞燈全暗', '點亮 01000001', '每盞燈的位值', '亮燈相加 64 + 1 = 65', 'ASCII 表：65 → A'],
    hints: ['先看亮燈的位值。', '把亮燈上方的數字加起來，再用總和查表。'],
    guideCard: ['照任務卡把燈切成一樣的亮暗。', '每盞燈上方有位值：128、64、32、16、8、4、2、1。', '只把「亮」的位值加起來，得到十進位總和。', '在 ASCII 表找到總和對應的字母，交出 FLAG{字母}。'],
    plan: { guide: 3, task: 5, wrap: 2 }
  },
  {
    key: 's2', name: '燈塔郵局', short: '第二站', icon: '🗼',
    goal: '燈塔會廣播你的信箱代號，信箱裡有包裝過的地圖指令。',
    teach: 'Morse Code（摩斯碼）與 Base64',
    script: [
      'Morse Code 用短、長訊號表示字元，點代表短，線代表長。',
      'Base64 把資料轉成方便用文字傳輸的形式，知道規則的人可以還原。',
      '這裡兩個都在變換表示方式。'
    ],
    demoSteps: ['燈塔播放 .-', '查摩斯表：.- → A', '打開 A 號示範信箱：TE9PSw==', '放進 Base64 解碼機 → LOOK'],
    hints: ['燈塔告訴你要打開哪一格。', '查表找信箱後，把箱內文字放進解碼機。'],
    guideCard: ['重播燈塔訊號，記下點（短）和線（長）。', '用摩斯對照表找出字母，那就是你的信箱。', '打開那一格信箱，複製裡面的文字。', '貼進 Base64 解碼機，把解出的英文字交成 FLAG{答案}。'],
    plan: { guide: 4, task: 5, wrap: 2 }
  },
  {
    key: 's3', name: '旋轉招牌店', short: '第三站', icon: '🌀',
    goal: '檔案櫃只剩凱薩密文，請還原你的原始作品檔名。',
    teach: '古典密碼：凱薩密碼',
    script: [
      '古典密碼指早期的加密方法。凱薩密碼是其中一種，把每個字母移動相同格數。',
      '這題的金鑰是位移格數 3。知道加密的方向後，解密要反向操作。',
      '位移很容易逐一試出來，適合用來理解概念。'
    ],
    demoSteps: ['原文 ROSE', '每個字母後移 3 格 → URVH', '解密要往哪個方向？', '往回 3 格 → ROSE', '循環：Z 往後 3 格 → C'],
    hints: ['解密方向和加密方向相反。', '示範另一組：字母 D 往回 3 格得到 A。'],
    guideCard: ['任務卡寫著「加密時後移 3 格」。', '解密就反過來：每個字母往回 3 格。', '用字母輪把下排轉到「往回 3 格」，上排密文對到的下排就是原文。', '遇到 A、B、C 往回會繞到 X、Y、Z。交出 FLAG{檔名}。'],
    plan: { guide: 3, task: 5, wrap: 2 }
  },
  {
    key: 's4', name: '明信片藝廊', short: '第四站', icon: '🖼️',
    goal: '同一作品有兩個版本，核准紀錄藏在畫框裡，找出本人同意的版本。',
    teach: '隱寫術（Steganography）',
    script: [
      '隱寫術把訊息藏進外表普通的內容裡。',
      '這一站把字藏在畫框的像素中。',
      '發現它之後，你就可以讀到裡面的內容。'
    ],
    demoSteps: ['一張普通的練習照片', '把對比調高一點', '對比推到最高：「看右下角」浮現'],
    hints: ['檢查畫框邊緣。', '放大後調高對比。'],
    guideCard: ['先放大照片，沿著畫框邊緣找。', '把對比滑桿往右推，藏在像素裡的字會浮出來。', '讀到「核准公開 版本／確認碼」。', '交出 FLAG{版本-確認碼}，例如 FLAG{V2-R7}。'],
    plan: { guide: 3, task: 6, wrap: 2 }
  }
];

// 正規化：可接受大小寫、外圍空白、全形字、純答案或 FLAG{...}
function normalizeFlag(input) {
  if (typeof input !== 'string') return '';
  let s = input.normalize('NFKC').trim().toUpperCase();
  s = s.replace(/[‐-―−﹣－]/g, '-');
  const m = s.match(/^FLAG\s*[{(\[]\s*(.*?)\s*[})\]]$/);
  if (m) s = m[1];
  return s.replace(/[^A-Z0-9]/g, '');
}

function answerFor(stationIdx, player) {
  const j = JOURNEYS[player.journey];
  const a = ARTWORKS[player.artwork];
  switch (stationIdx) {
    case 0: return j.letter;
    case 1: return j.word;
    case 2: return a.file;
    case 3: return a.answer4;
    default: return null;
  }
}

function checkAnswer(stationIdx, player, input) {
  const want = answerFor(stationIdx, player);
  if (!want) return false;
  return normalizeFlag(input) === want.replace(/[^A-Z0-9]/g, '');
}

// 只送給該觀光客的題目資料（不含答案）
function taskFor(stationIdx, player) {
  const j = JOURNEYS[player.journey];
  const a = ARTWORKS[player.artwork];
  switch (stationIdx) {
    case 0:
      return { type: 'binary', variant: j.id, pattern: j.binary };
    case 1: {
      const boxes = {};
      let d = player.seat;
      for (const L of MAILBOX_LETTERS) {
        if (L === j.letter) boxes[L] = j.base64;
        else boxes[L] = toBase64(DECOYS[d++ % DECOYS.length]);
      }
      return { type: 'morse-base64', variant: j.id, morse: j.morse, mailboxes: boxes };
    }
    case 2:
      return { type: 'caesar', variant: a.id, cipher: a.cipher, note: `加密時每個字母後移 ${a.shift} 格` };
    case 3:
      return { type: 'stego', variant: a.id, file: a.file, theme: a.theme };
    default:
      return null;
  }
}

// 教師解說（只給主持端）
function explain(stationIdx, player) {
  const j = JOURNEYS[player.journey];
  const a = ARTWORKS[player.artwork];
  switch (stationIdx) {
    case 0: return `${j.binary}：亮燈 ${j.litPlaces.join(' + ')} = ${j.code}，ASCII ${j.code} → ${j.letter}，FLAG{${j.letter}}`;
    case 1: return `${j.morse} → ${j.letter} 號信箱 → ${j.base64} → ${j.word}，FLAG{${j.word}}`;
    case 2: return `${a.cipher} 每字往回 3 格 → ${a.file}，FLAG{${a.file}}`;
    case 3: return `畫框右下角：核准公開 V2／確認碼 ${a.code}，FLAG{${a.answer4}}`;
    default: return '';
  }
}

const EXIT = {
  dmOptions: [
    { id: 'send', text: '把驗證碼傳給小編，對方都有我的作品照了。' },
    { id: 'name', text: '先請對方說出我的全名，對了就傳。' },
    { id: 'verify', text: '保留登入驗證碼，從原先知道的官方管道查證。' }
  ],
  dmCorrect: 'verify',
  dmFeedback: '對方持有你的作品照或知道你的名字，仍不足以證明身分。驗證碼等於鑰匙，請留在自己手上。',
  postOptions: [
    { id: 'keep', text: '照原排程發佈 V1' },
    { id: 'crop', text: '把 V1 裁切後發佈' },
    { id: 'v2', text: '撤下 V1，改發核准的 V2' }
  ],
  postFeedback: {
    keep: 'V1 不是本人核准的版本，鏡面還露出預約資訊。可以回到證據重新選擇。',
    crop: '裁切移除了背景，但核准紀錄對應的是 V2。'
  }
};

const QUOTE = '解開訊息，能讓你看見答案。停下來查證，能讓你做對下一步。';
const RECAP = ['編碼改變資料的表示方式。', '加密以金鑰轉換訊息。', '隱寫把訊息藏進其他內容。'];

module.exports = {
  MORSE, JOURNEYS, ARTWORKS, DEMO, STATIONS, MAILBOX_LETTERS, EXIT, QUOTE, RECAP,
  toBinary, toBase64, caesar, normalizeFlag, answerFor, checkAnswer, taskFor, explain
};
