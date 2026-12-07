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
// 位移 2～4 格因人而異（鄰座不能直接抄），每題都恰好經過一次環繞
const ARTWORK_RAW = [
  ['W1', 'HAZE', 3, 'R7', '霧光眼妝', ['#7b5ea7', '#f2c6de', '#3d2b56']],
  ['W2', 'ZEST', 2, 'K4', '柑橘清新妝', ['#f29b30', '#ffe08a', '#7a4b12']],
  ['W3', 'ZINC', 4, 'M9', '銀灰金屬妝', ['#8f9aa6', '#dfe6ee', '#3b4450']],
  ['W4', 'YARN', 3, 'T2', '毛線編髮', ['#d9534f', '#f7d1cd', '#5b2220']],
  ['W5', 'YOGA', 2, 'P5', '清透裸妝', ['#e7b98f', '#fff1e2', '#7a5332']],
  ['W6', 'DOZE', 4, 'N3', '慵懶睡顏妝', ['#9fb7e0', '#eef3fb', '#3c4f73']],
  ['W7', 'MAZE', 3, 'W6', '迷宮辮髮', ['#4f8f5b', '#d5eed9', '#1f3d25']],
  ['W8', 'NAVY', 2, 'H8', '海軍藍眼線', ['#2c4a8a', '#cdd8f0', '#111d38']],
  ['W9', 'ZONE', 4, 'D9', '分區彩妝', ['#e0568f', '#fbd3e3', '#5c1736']],
  ['W10', 'LUXE', 3, 'F6', '奢華晚宴妝', ['#b88a2e', '#f6e7bf', '#4a3610']]
];
const ARTWORKS = ARTWORK_RAW.map(([id, file, shift, code, theme, palette]) => ({
  id, file, cipher: caesar(file, shift), shift, signCipher: caesar('SIGN', shift), code, theme, palette,
  approved: 'V2', answer4: `V2-${code}`
}));

// ── 示範題（獨立，不會派給學生）──
const DEMO = {
  s1: { binary: '01000001', litPlaces: [64, 1], code: 65, letter: 'A' },
  s2: { morse: '.-', letter: 'A', base64: 'TE9PSw==', word: 'LOOK' },
  s3: { plain: 'ROSE', cipher: caesar('ROSE', 3), wrapFrom: 'Z', wrapTo: caesar('Z', 3) },
  s4: { reveal: '看右下角' }
};

// 每站：劇情 → 原理 → 導覽示範 → 實驗室（親手發現）→ 任務（用發現解題）→ 大門
const STATIONS = [
  {
    key: 's1', openedMsg: '線索 1 到手：全班的投遞站代號都找到了！港口路線亮起來了，下一站：② 燈塔郵局。', name: '霓虹招牌街', short: '第一站', icon: '💡',
    goal: '把任務卡上的 8 盞燈號換算成數字，再查出對應的英文字母，交出 FLAG{字母}。',
    teach: 'Binary Code（二進位）與 ASCII',
    story: '【線索 1／4：投遞站代號】港口的霓虹方向牌斷電了，沒人知道明信片該送到哪一個投遞站（信箱）。方向牌上的每個字母都由 8 盞燈組成。你的任務卡會給你一組燈號（哪幾盞亮、哪幾盞暗），把它換算成數字、再換成英文字母，就是你的投遞站代號。記住它：第二站要用這個字母打開你的信箱。',
    principle: [
      '電腦只認得「開」和「關」，寫成 1 和 0，這就是二進位（Binary）。8 個開關叫做 1 個位元組。',
      '每盞燈有固定的「位值」：128、64、32、16、8、4、2、1。把亮燈的位值加起來，就是十進位數字。',
      'ASCII 是一張「數字 ↔ 字元」對照表：65 是 A、66 是 B……照字母順序排。'
    ],
    script: [
      'Binary Code 是用 0 和 1 表示資料。這一站用二進位表示數值。',
      'ASCII 規定某個數值對應哪個字元。',
      '你看到的 01000001、65 和 A，在這個例子裡是三個連續步驟。'
    ],
    demoSteps: ['八盞燈全暗', '點亮 01000001', '每盞燈的位值', '亮燈相加 64 + 1 = 65', 'ASCII 表：65 → A'],
    labs: [
      { id: 's1a', title: '讓招牌亮出 A', insight: 'A 的燈號是 01000001，也就是 64 + 1 = 65。' },
      { id: 's1b', title: '只動「一盞燈」，把 A 變成小寫 a', insight: '大小寫只差 32 那一盞燈！電腦就是靠這一盞燈分辨大小寫。' },
      { id: 's1c', title: '讓招牌亮出 Z，看看數字是多少', insight: 'A=65、B=66……Z=90，字母照順序排。數字減 64，就是第幾個字母，不查表也算得出來！' }
    ],
    prompts: [
      '「A 是 65，那 B 是多少？Z 呢？」——讓學生先猜，再到實驗室驗證。',
      '「誰能只動一盞燈，就讓 A 變成小寫？是哪一盞？」',
      '「8 盞燈全亮是多少？為什麼最多只到 255？」'
    ],
    hints: ['先看亮燈的位值。', '把亮燈上方的數字加起來，再用總和查表（或減 64 算第幾個字母）。'],
    guideCard: ['照任務卡把燈切成一樣的亮暗。', '每盞燈上方有位值：128、64、32、16、8、4、2、1。', '只把「亮」的位值加起來，得到十進位總和。', '總和減 64 就是第幾個字母（或查 ASCII 表），交出 FLAG{字母}。'],
    links: [{ label: 'CyberChef：From Binary（把 0 和 1 轉回文字）', url: 'https://gchq.github.io/CyberChef/' }],
    plan: { guide: 3, task: 5, wrap: 2 }
  },
  {
    key: 's2', openedMsg: '線索 2 到手：郵局展開了城市地圖，上面標出下一站：③ 旋轉招牌店。', name: '燈塔郵局', short: '第二站', icon: '🗼',
    goal: '看燈塔閃光（摩斯碼）找出你的信箱號碼 → 打開信箱 → 把裡面的 Base64 解碼，交出 FLAG{解出的英文字}。',
    teach: 'Morse Code（摩斯碼）與 Base64',
    story: '【線索 2／4：城市地圖】去藝廊的地圖指令放在燈塔郵局的信箱裡。燈塔會用一長一短的閃光（摩斯碼）告訴你是哪一格信箱——它應該和你在第一站找到的字母一樣，可以互相檢查。打開信箱後，裡面的字被 Base64「包裝」成一串英數字，放進解碼機才看得懂，解出的英文字就是地圖指令。小心：信箱牆上還有一格「★ 官方」信箱，裡面的信不是你的。',
    principle: [
      '摩斯碼用「短（·）」和「長（－）」的組合代表字母，可以用燈光、聲音、甚至敲桌子傳送。',
      '越常用的字母碼越短：英文最常見的 E 只要一個「·」。',
      'Base64 把任何資料（文字、圖片、中文）轉成 64 種安全字元，方便在網路上傳送。',
      'Base64 不是加密：沒有鑰匙，任何人都能拆開。結尾的「=」是補位用的。'
    ],
    script: [
      'Morse Code 用短、長訊號表示字元，點代表短，線代表長。',
      'Base64 把資料轉成方便用文字傳輸的形式，知道規則的人可以還原。',
      '這裡兩個都在變換表示方式。'
    ],
    demoSteps: ['燈塔播放 .-', '查摩斯表：.- → A', '打開 A 號示範信箱：TE9PSw==', '放進 Base64 解碼機 → LOOK'],
    labs: [
      { id: 's2a', title: '用電報鍵敲出 E', insight: 'E 是英文最常用的字母，所以只用一個點——最常用的給最短的碼，省時間！' },
      { id: 's2b', title: '敲出求救訊號 SOS', insight: '··· －－－ ···：節奏好記，隔著大海、用燈光也認得出來。' },
      { id: 's2c', title: '用包裝機包一個 4 個字母的字（例如 MAPS），看看尾巴', insight: '每 3 個字元變成 4 個；湊不滿 3 個就用 = 補位。' },
      { id: 's2d', title: '拆開神祕信件', insight: 'Base64 連中文都能包——而且誰都拆得開。它只是換個樣子，不是密碼！' }
    ],
    prompts: [
      '「為什麼 E 這麼短？你覺得 Q 會長還是短？」',
      '「Base64 需要鑰匙嗎？那它算是加密嗎？」',
      '「一串看起來很專業的亂碼，就代表訊息可信嗎？」（連回開場的私訊）'
    ],
    hints: ['燈塔告訴你要打開哪一格。', '查表找信箱後，把箱內文字放進解碼機。'],
    guideCard: ['重播燈塔訊號，記下點（短）和線（長）。', '用摩斯對照表找出字母，那就是你的信箱。', '打開那一格信箱，複製裡面的文字。', '貼進 Base64 解碼機，把解出的英文字交成 FLAG{答案}。'],
    links: [{ label: 'CyberChef：From Morse Code、From Base64', url: 'https://gchq.github.io/CyberChef/' }],
    plan: { guide: 4, task: 5, wrap: 2 }
  },
  {
    key: 's3', openedMsg: '線索 3 到手：大家的作品檔名都還原了，作品已經掛上藝廊牆面。下一站：④ 明信片藝廊。', name: '旋轉招牌店', short: '第三站', icon: '🌀',
    goal: '比對招牌 SIGN 和它的密文算出金鑰 → 用密碼轉盤把你的檔名往回轉 → 交出 FLAG{檔名}。',
    teach: '古典密碼：凱薩密碼',
    story: '【線索 3／4：作品檔名】地圖帶大家來到旋轉招牌店。你的作品照存在店裡的檔案櫃，但檔名被「凱薩密碼」打亂了：每個字母都往後移了同樣的格數，這個格數叫做「金鑰」，而且每個人的金鑰都不一樣。好消息：你櫃子上的小招牌原本寫著 SIGN，也被同一把金鑰打亂了。比較 SIGN 打亂前後，就能算出金鑰，再用它把你的檔名轉回來。',
    principle: [
      '凱薩密碼把每個字母沿著字母圈移動同樣的格數，這個格數就是「金鑰」。',
      '加密往後轉幾格，解密就往回轉幾格。字母表是一個圈：Z 的下一個是 A。',
      '只要知道一組「原文 ↔ 密文」，就能推出金鑰（已知明文攻擊）。',
      '凱薩只有 25 把鑰匙，全部試一遍不用一分鐘——所以它不安全，現代密碼不再這樣用。'
    ],
    script: [
      '古典密碼指早期的加密方法。凱薩密碼是其中一種，把每個字母移動相同格數。',
      '示範的金鑰是位移格數 3。知道加密的方向後，解密要反向操作。',
      '位移很容易逐一試出來，適合用來理解概念。'
    ],
    demoSteps: ['原文 ROSE', '每個字母後移 3 格 → URVH', '解密要往哪個方向？', '往回 3 格 → ROSE', '循環：Z 往後 3 格 → C'],
    labs: [
      { id: 's3a', title: '把轉盤轉到 3，加密 ROSE', insight: 'ROSE → URVH：每個字母都往後走 3 格，這個 3 就是金鑰。' },
      { id: 's3b', title: '加密 XYZ，看看發生什麼事', insight: '字母表是一個圈！轉過 Z 會繞回 A。' },
      { id: 's3c', title: '用「25 把鑰匙全試」破解 FDW，點出唯一像英文的那一行', insight: '只有一行是 CAT——凱薩密碼一下就被暴力破解，所以它不安全。' }
    ],
    prompts: [
      '「SIGN 變成 VLJQ，S 走到 V 走了幾格？」',
      '「解密要往哪邊轉？轉幾格？」',
      '「只有 25 種可能，用手試要多久？電腦呢？」'
    ],
    hints: ['先比對招牌：原文第一個字母走到密文第一個字母，走了幾格？那就是金鑰。', '解密時每個字母往回走同樣格數；走過 A 會繞到 Z。也可以用「25 把鑰匙全試」。'],
    guideCard: ['比對招牌 SIGN 和它的密文，數出每個字母走了幾格＝金鑰。', '把轉盤轉到那個金鑰。', '找出你的密文字母在內圈的位置，讀它對應的外圈字母＝原文。', '遇到繞圈要往回接 Z、Y、X。交出 FLAG{檔名}。'],
    links: [{ label: 'CyberChef：ROT13（可設定位移量）', url: 'https://gchq.github.io/CyberChef/' }],
    plan: { guide: 3, task: 5, wrap: 2 }
  },
  {
    key: 's4', openedMsg: '線索 4 到手：大家都找到自己的核准紀錄了！可是明信片排程即將自動發佈……前往城市出口做最後決定。', name: '明信片藝廊', short: '第四站', icon: '🖼️',
    goal: '用鑑識手電筒或調高對比，在畫框裡找出隱藏的「核准公開 版本／確認碼」，交出 FLAG{版本-確認碼}。',
    teach: '隱寫術（Steganography）',
    story: '【線索 4／4：核准紀錄】用剛剛還原的檔名，你在藝廊找到自己的作品。牆上掛著 V1、V2 兩個版本，看起來幾乎一樣——到底哪一張是你本人同意公開的？答案寫在你簽過名的「核准紀錄」上，但它被藏進畫框的像素裡，肉眼看不到。用鑑識手電筒或調高對比把它找出來：紀錄上會寫「核准公開的版本」和一組「確認碼」。',
    principle: [
      '數位照片由一格格像素組成，每格是紅、綠、藍三個 0～255 的數字。',
      '隱寫術把訊息藏在看起來很普通的內容裡：這裡把字的顏色調得和木紋只差 3～4。',
      '人眼分不出這麼小的差，但把差距放大（調對比）字就浮出來。',
      '加密讓人「看不懂」；隱寫讓人「看不到」。'
    ],
    script: [
      '隱寫術把訊息藏進外表普通的內容裡。',
      '這一站把字藏在畫框的像素中。',
      '發現它之後，你就可以讀到裡面的內容。'
    ],
    demoSteps: ['一張普通的練習照片', '把對比調高一點', '對比推到最高：「看右下角」浮現'],
    labs: [
      { id: 's4a', title: '用鑑識手電筒照練習畫框，找出祕密', insight: '畫框上緣藏著「看右下角」——它一直都在，只是你看不見。' },
      { id: 's4b', title: '用像素量尺量「字」和「木紋」，比較兩組數字', insight: '顏色只差 3～4！眼睛看不出來，但數字騙不了人。' }
    ],
    prompts: [
      '「加密和隱寫有什麼不同？」（看不懂 vs. 看不到）',
      '「如果有人把訊息藏在你分享的照片裡，你會發現嗎？」',
      '「你上傳的照片裡，還可能『不小心』藏了什麼？」（反光、背景、定位）'
    ],
    hints: ['檢查畫框邊緣，尤其是四個角落。', '打開手電筒或把對比調高，再放大畫框右下角。'],
    guideCard: ['打開鑑識手電筒，沿著畫框邊緣照。', '或把對比滑桿往右推，藏在像素裡的字會浮出來。', '讀到「核准公開 版本／確認碼」。', '交出 FLAG{版本-確認碼}，例如 FLAG{V2-R7}。'],
    links: [{ label: 'Aperi’Solve：線上圖片隱寫分析（教師示範用）', url: 'https://www.aperisolve.com/' }],
    plan: { guide: 3, task: 6, wrap: 2 }
  }
];

const LAB_IDS = STATIONS.map((s) => s.labs.map((l) => l.id));
const KNOWN_PLAIN = 'SIGN';
const PHISH_BOX = { label: '★', text: '我是官方小編，請回傳登入驗證碼' };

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
      boxes[PHISH_BOX.label] = toBase64(PHISH_BOX.text);
      return { type: 'morse-base64', variant: j.id, morse: j.morse, mailboxes: boxes };
    }
    case 2:
      return { type: 'caesar', variant: a.id, cipher: a.cipher, knownPlain: KNOWN_PLAIN, knownCipher: a.signCipher };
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
    case 2: return `SIGN→${a.signCipher} 推出金鑰 ${a.shift}；${a.cipher} 每字往回 ${a.shift} 格 → ${a.file}，FLAG{${a.file}}`;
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
    keep: 'V1 不是你核准的版本，而且背景鏡子裡照出了預約資訊。按「🔎 回看藝廊證據」確認核准紀錄，再重新選一次。',
    crop: '裁切移除了背景，但核准紀錄對應的是 V2。'
  }
};

const QUOTE = '解開訊息，能讓你看見答案。停下來查證，能讓你做對下一步。';
const RECAP = ['編碼改變資料的表示方式。', '加密以金鑰轉換訊息。', '隱寫把訊息藏進其他內容。'];

module.exports = {
  MORSE, JOURNEYS, ARTWORKS, DEMO, STATIONS, MAILBOX_LETTERS, EXIT, QUOTE, RECAP, LAB_IDS, KNOWN_PLAIN, PHISH_BOX,
  toBinary, toBase64, caesar, normalizeFlag, answerFor, checkAnswer, taskFor, explain
};
