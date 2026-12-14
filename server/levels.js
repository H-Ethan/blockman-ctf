// 《色塊人城市｜密室逃脫》四關題庫、故事、教師腳本與 2–8 人切片
// 所有切片由程式產生並在載入時自我驗證（npm test 也會逐一檢查）。
'use strict';

const MORSE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--',
  N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..'
};
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const unb64 = (s) => Buffer.from(s, 'base64').toString('utf8');
const bits8 = (ch) => ch.charCodeAt(0).toString(2).padStart(8, '0');
const caesar = (s, k) => s.replace(/[A-Z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 65 + k + 260) % 26) + 65));
const morseOf = (s) => [...s].map((c) => MORSE[c]).join(' / ');

// 把字串切成 n 段（不可有空段）。有預設切法就用預設，否則依字數平均切。
function splitChars(str, n) {
  const out = []; let i = 0;
  for (let k = 0; k < n; k++) { const len = Math.floor((str.length - i) / (n - k)); out.push(str.slice(i, i + len)); i += len; }
  return out;
}
// 以「單字」為單位切；人多時把最長的字對半切，人少時合併相鄰最短的兩段
function splitWords(phrase, n) {
  let t = phrase.split(' ');
  while (t.length < n) { let j = 0; t.forEach((w, i) => { if (w.length > t[j].length) j = i; }); const w = t[j], m = Math.ceil(w.length / 2); t.splice(j, 1, w.slice(0, m), w.slice(m)); }
  while (t.length > n) { let j = 0, best = Infinity; for (let i = 0; i < t.length - 1; i++) { const L = t[i].length + t[i + 1].length; if (L < best) { best = L; j = i; } } t.splice(j, 2, t[j] + ' ' + t[j + 1]); }
  return t;
}
const norm = (s) => String(s || '').normalize('NFKC').toUpperCase().replace(/\s+/g, '');

// 兩套資料：正式房間（2–8 人）與單人試玩（3 位虛擬隊員，獨立測試資料）
const DATASETS = {
  live: {
    l1: { answer: 'CTF{HELLO}', preset: { 3: ['CTF', '{HEL', 'LO}'] } },
    l2: { words: { 2: 'GO', 3: 'MAP', 4: 'GRID', 5: 'POWER', 6: 'SIGNAL', 7: 'NETWORK', 8: 'TERMINAL' } },
    l3: { shift: 3, morse: (n) => (n <= 5 ? 'THREE' : 'SHIFTTHREE'), morseShow: (n) => (n <= 5 ? 'THREE' : 'SHIFT THREE'), morsePreset: { 3: ['T', 'H', 'REE'] },
      caesar: (n) => (n <= 4 ? 'OPEN' : 'OPENDOOR'), caesarShow: (n) => (n <= 4 ? 'OPEN' : 'OPEN DOOR'), caesarPreset: { 3: ['O', 'P', 'EN'] } },
    l4: { phrase: 'CHECK SOURCE FIRST' }
  },
  practice: {
    l1: { answer: 'FUN{CITY}', preset: {} },
    l2: { words: { 3: 'SUN' } },
    l3: { shift: 4, morse: () => 'FOUR', morseShow: () => 'FOUR', morsePreset: { 3: ['F', 'O', 'UR'] }, caesar: () => 'GATE', caesarShow: () => 'GATE', caesarPreset: {} },
    l4: { phrase: 'LOOK CLOSER NOW' }
  }
};
const MIN_N = 2, MAX_N = 8;

// 海報區域（3×3 格）與色彩通道：玩家 1 左上＋紅、2 中央＋綠、3 右下＋藍……
const REGIONS = [
  { key: 'tl', name: '左上區域', c: 0, r: 0 }, { key: 'mc', name: '中央畫框', c: 1, r: 1 }, { key: 'br', name: '右下區域', c: 2, r: 2 },
  { key: 'tr', name: '右上區域', c: 2, r: 0 }, { key: 'bl', name: '左下區域', c: 0, r: 2 }, { key: 'tc', name: '上方中間', c: 1, r: 0 },
  { key: 'bc', name: '下方中間', c: 1, r: 2 }, { key: 'ml', name: '左側中間', c: 0, r: 1 }, { key: 'mr', name: '右側中間', c: 2, r: 1 }
];
const CHANNELS = [{ key: 'R', name: '紅色通道' }, { key: 'G', name: '綠色通道' }, { key: 'B', name: '藍色通道' }];

// 產生某一關在 n 人時的切片（每一片：玩家拿到的卡面資料、正解）
function pieces(ds, level, n) {
  const D = DATASETS[ds];
  if (level === 1) {
    const parts = D.l1.preset[n] || splitChars(D.l1.answer, n);
    return { zones: [{ key: 'main', title: '口令黑板', show: D.l1.answer, slots: parts.map((p, i) => ({ no: i + 1, answer: p, card: { kind: 'b64', cipher: b64(p) } })) }] };
  }
  if (level === 2) {
    const w = D.l2.words[n] || D.l2.words[3];
    return { zones: [{ key: 'main', title: '地點代碼', show: w, slots: [...w].map((ch, i) => ({ no: i + 1, answer: ch, alt: bits8(ch), card: { kind: 'bits', bits: bits8(ch) } })) }] };
  }
  if (level === 3) {
    const L = D.l3, mw = L.morse(n), cw = L.caesar(n);
    const mp = L.morsePreset[n] || splitChars(mw, n), cp = L.caesarPreset[n] || splitChars(cw, n);
    return {
      shift: L.shift,
      zones: [
        { key: 'morse', title: '① 摩斯口令', show: L.morseShow(n), slots: mp.map((p, i) => ({ no: i + 1, answer: p, card: { kind: 'morse', morse: morseOf(p), letters: p.length } })) },
        { key: 'caesar', title: '② 凱薩片段', show: L.caesarShow(n), slots: cp.map((p, i) => ({ no: i + 1, answer: p, card: { kind: 'caesar', cipher: caesar(p, L.shift) } })) }
      ]
    };
  }
  if (level === 4) {
    const parts = splitWords(D.l4.phrase, n);
    return { zones: [{ key: 'main', title: '核准指令', show: D.l4.phrase, slots: parts.map((p, i) => ({ no: i + 1, answer: p, region: REGIONS[i], channel: CHANNELS[i % 3],
      card: { kind: 'stego', region: REGIONS[i].key, regionName: REGIONS[i].name, channel: CHANNELS[i % 3].key, channelName: CHANNELS[i % 3].name } })) }] };
  }
  throw new Error('no level ' + level);
}

// ───────── 故事與教師腳本 ─────────
const INTRO = [
  { who: '廣播員', say: '暴雨造成停電，展演中心進入安全封鎖。' },
  { who: '廣播員', say: '控制室即將封鎖。四道門的通行碼被分散保管，每個人只拿得到一部分。' },
  { who: '導覽員', say: '每關先完成小遊戲，領取有編號的線索卡。' },
  { who: '導覽員', say: '查資料、解出答案，再放到黑板上對應編號的位置。全部正確，門才會開。' }
];

const LEVELS = [
  {
    n: 1, key: 'b64', name: 'Base64', title: '拼回控制室口令', place: '第一道門｜數位郵件閘門', minigame: 'tiles', minigameName: '踏亮地板格',
    goal: '解開自己的信件片段，依編號放上黑板，拼出口令。',
    scene: [
      { who: '廣播員', say: '第一道門是數位郵件閘門。黑板上有和隊員人數一樣多的格子。' },
      { who: '門旁的告示', say: '信件經過文字傳輸包裝。請拆開每一份，再依卡片編號排列。' },
      { who: '導覽員', say: '先踩亮地板格，領取你的信件片段。' }
    ],
    teacherOpen: ['第一道門要一段口令，口令被拆成幾份，每人一份。', '每一份都用 Base64 包裝過。先看我示範怎麼拆開。', '拆開後，依卡片上的編號放到黑板。'],
    terms: [{ term: 'Base64', plain: '把資料換成 A–Z、a–z、0–9、+、/ 這 64 種字元的寫法，方便在信件裡傳送。', example: 'Q0s= 拆開是 OK。' },
      { term: '解碼', plain: '照公開規則換回原本的樣子。', example: '把 Q0s= 放進解碼器得到 OK。' }],
    demo: { steps: ['示範卡 Q0s=（不是正式題）', '放進 Base64 解碼器', '得到 OK：知道規則就能解回來，所以它不會替資料保密', '清除解碼器，換你們'], answer: 'Q0s= → OK' },
    lookFor: '把卡上的文字放進 Base64 解碼器，看它變成什麼。',
    tool: 'b64',
    basisOptions: [{ id: 'right', text: 'Base64 解碼器（照公開規則換回文字）' }, { id: 'shift', text: '把每個字母往回移幾格' }, { id: 'sum', text: '把亮燈的位值加起來' }, { id: 'guess', text: '看起來像，就猜了' }],
    hints: ['先確認你把卡上的文字「完整」放進解碼器，包含最後的 =。', '解碼器的輸出就是你的片段。放到和卡片編號一樣的格子。'],
    errors: [{ wrong: '把卡上的密文直接放到黑板', ask: '黑板要的是拆開後的內容。解碼器輸出什麼？' }, { wrong: '漏打結尾的 =', ask: 'Base64 的長度是 4 的倍數，你的字數是多少？' }, { wrong: '放到別人的格子', ask: '你的卡片編號是幾號？' }],
    principle: '你們把同一段資料拆給不同隊員。每個人只拿到一截，解碼後依編號排序才有完整口令。Base64 改變資料的表示方式，並沒有把內容加密。',
    myths: ['Base64 不是加密：沒有金鑰，任何人照規則都能解回來。', '看不懂的字串不代表安全，可能只是換了寫法。']
  },
  {
    n: 2, key: 'bin', name: '二進位＋ASCII', title: '修復停電控制台', place: '第二道門｜停電控制台', minigame: 'rope', minigameName: '節奏跳繩',
    goal: '把自己的 8 位元訊號換成數字，再查 ASCII 表換成字母。',
    scene: [
      { who: '廣播員', say: '控制台電源不穩，感測器各留下一個 8 位元訊號。' },
      { who: '控制台', say: '需要地點代碼才能恢復城市地圖。' },
      { who: '導覽員', say: '先跟著節奏跳繩，啟動你的感測器。' }
    ],
    teacherOpen: ['控制台需要一個地點代碼，每人負責一個字母。', '字母藏在 8 個 0 和 1 裡。我先示範一個不同的字母。', '點亮燈、加位值、查表，三步各做一次。'],
    terms: [{ term: '二進位', plain: '只用 0 和 1 記錄數值，1 代表亮、0 代表暗。', example: '01000010：亮的是 64 和 2。' },
      { term: '位值', plain: '八個位置從左到右代表 128、64、32、16、8、4、2、1。', example: '64＋2＝66。' },
      { term: 'ASCII', plain: '一張公開的「數字對應字元」表。', example: '66 對應 B。' }],
    demo: { steps: ['示範訊號 01000010（不是正式題）', '點亮 1 的位置：64 和 2', '加起來 64＋2＝66', '查 ASCII 表：66 是 B'], answer: '01000010 → 66 → B' },
    lookFor: '照卡上的 0 和 1 點亮燈板，加總亮燈的位值，再查 ASCII 表。',
    tool: 'bits',
    basisOptions: [{ id: 'right', text: '亮燈的位值加總，再查 ASCII 表' }, { id: 'b64', text: '放進 Base64 解碼器' }, { id: 'count', text: '數有幾個 1' }, { id: 'guess', text: '看起來像，就猜了' }],
    hints: ['只有「1」的位置要點亮，位值從左到右是 128、64、32、16、8、4、2、1。', '先在加總器把亮燈的位值逐一加進去，再到 ASCII 表找那個數字。'],
    errors: [{ wrong: '從右邊開始對位值', ask: '最左邊那一格代表多少？' }, { wrong: '漏加一個亮燈', ask: '亮的燈有幾盞？每一盞都加了嗎？' }, { wrong: '把數字直接放上黑板', ask: '黑板要字母，這個數字在 ASCII 表對應哪個字？' }],
    principle: '0 和 1 表示資料的狀態；位值加總讓它成為數字；ASCII 再把數字對應成字元。這是三個不同的轉換。',
    myths: ['二進位不是密碼，只是電腦記錄數字的方式。', '位值有方向：最左邊最大。']
  },
  {
    n: 3, key: 'mc', name: '摩斯碼＋凱薩密碼', title: '找出字母輪的位移', place: '第三道門｜通訊室', minigame: 'orbs', minigameName: '光球靶場',
    goal: '先解出摩斯口令得到位移量，再用字母輪解開自己的凱薩片段。',
    scene: [
      { who: '廣播員', say: '通訊室收不到完整指令。牆上有閃光燈和一個卡住的字母輪。' },
      { who: '導覽員', say: '先從燈號找出字母輪的設定，再解讀每個人的密文片段。' },
      { who: '導覽員', say: '點亮光球，領取你的燈號卡。' }
    ],
    teacherOpen: ['這關有兩步。先把閃光訊號換成字母，組出一個數字。', '那個數字就是字母輪要轉的格數。', '再用它解開每個人的密文片段。'],
    terms: [{ term: '摩斯碼', plain: '用短訊號（點）和長訊號（線）代表字母。', example: '.- 是 A。' },
      { term: '凱薩密碼', plain: '每個字母都往同一方向移動固定格數。', example: '往後移 2 格，A 變 C；解密就往回移 2 格。' },
      { term: '位移量', plain: '字母要移動幾格。字母表是一圈，Z 的下一個是 A。', example: '往後移 2 格，Z 變 B。' }],
    demo: { steps: ['摩斯示範：.- 查表是 A（不是正式題）', '凱薩示範：往後移 2 格，A 變 C', '解密就往回移 2 格：C 回到 A', '字母表是一圈：Z 往後移 2 格是 B'], answer: '.- → A；A 移 2 → C' },
    lookFor: '先查摩斯表把燈號換成字母；等摩斯口令完成，再用字母輪解你的凱薩片段。',
    tool: 'morse',
    basisOptions: [{ id: 'right', text: '摩斯表把長短換成字母，得到位移，再用字母輪往回轉' }, { id: 'fwd', text: '把字母往後移，越移越多' }, { id: 'b64', text: '放進 Base64 解碼器' }, { id: 'guess', text: '看起來像，就猜了' }],
    hints: ['先把每個人的摩斯片段放上「摩斯口令」區，合起來是一個英文數字。', '用字母輪：讓密文字母對齊後往回轉同樣格數。示範：密文 D 往回 3 格是 A。'],
    errors: [{ wrong: '凱薩往後移而不是往回移', ask: '加密時往後移，解密要往哪個方向？' }, { wrong: '摩斯片段沒有分開字母', ask: '斜線 / 表示什麼？' }, { wrong: '把摩斯和凱薩答案放錯區', ask: '黑板上有兩區，這張卡屬於哪一區？' }],
    principle: '你們先把長短訊號轉成字母，得到位移量，再用同一個位移解密不同字母。摩斯碼和凱薩密碼是兩種不同規則。',
    myths: ['摩斯碼只是換寫法，不保密。', '凱薩密碼只有 25 種位移，很容易被試出來，所以不安全。']
  },
  {
    n: 4, key: 'stego', name: '隱寫術', title: '從展覽海報找出最後指令', place: '出口｜創作節海報牆', minigame: 'pattern', minigameName: '尋找色塊圖樣',
    goal: '在海報上自己負責的區域，切換顏色通道、拉高對比，讀出藏著的字。',
    scene: [
      { who: '廣播員', say: '出口前是一張城市創作節海報，看起來完整正常。' },
      { who: '展演系統', say: '請找出藏在海報裡的核准指令，才能解除封鎖。' },
      { who: '導覽員', say: '先找到閃過的色塊圖樣，領取你的海報區域卡。' }
    ],
    teacherOpen: ['這張海報看起來很普通，但裡面藏了字。', '每個人負責不同區域和顏色通道。先看練習圖怎麼找。', '找到後，還要想想這句話要我們做什麼。'],
    terms: [{ term: '隱寫術', plain: '把訊息藏在看起來普通的圖片、聲音或文字裡。', example: '字和背景顏色只差一點點，眼睛看不出來。' },
      { term: '顏色通道', plain: '螢幕上的顏色由紅、綠、藍三種光混合。單看其中一種，叫做一個通道。', example: '只看藍色通道。' },
      { term: '對比', plain: '把很接近的顏色差距放大。', example: '拉高對比後，藏起來的字浮出來。' }],
    demo: { steps: ['練習圖：看起來是一片灰（不是正式題）', '拉高對比', '藏起來的字 HI 浮出來了', '正式海報要先選區域和通道'], answer: '練習圖 → HI' },
    lookFor: '打開海報檢視器，選你卡上的區域和通道，拉高對比，讀出藏著的字。',
    tool: 'stego',
    basisOptions: [{ id: 'right', text: '切換卡片指定的顏色通道、拉高對比，看到藏著的字' }, { id: 'click', text: '點了海報上的按鈕' }, { id: 'b64', text: '放進 Base64 解碼器' }, { id: 'guess', text: '看起來像，就猜了' }],
    hints: ['先選卡片上的區域，再選卡片上的通道。只看全彩看不到。', '把對比拉到很高（10 以上），字會出現在區域中間。'],
    errors: [{ wrong: '選錯通道', ask: '你的卡片寫的是哪個通道？' }, { wrong: '對比太低', ask: '對比拉高後，畫面有什麼變化？' }, { wrong: '找到字就認定是誰做的', ask: '這句話能證明是誰改了排程嗎？' }],
    principle: '你們先發現訊息藏在普通海報裡，再用不同通道找到它。看到隱藏內容後，還要確認內容代表什麼、來源是否可信。',
    myths: ['找到藏著的訊息，不代表知道是誰放的。', '隱寫術不是加密：只要知道藏法就讀得到。']
  }
];

const EXIT = {
  panel: ['核准版本 V2。', '發布範圍：城市創作節官方展場。', '尚未確認：誰曾修改排程。'],
  choices: [{ id: 'ask', text: '先向作者確認再發布' }, { id: 'now', text: '直接發布 V2' }, { id: 'blame', text: '找出是誰改了排程，公布名字' }],
  blameMsg: '目前證據可確認版本與授權，不能證明是誰修改排程。',
  scene: [{ who: '廣播員', say: '封鎖解除。出口門打開了。' }, { who: '導覽員', say: '城市創作節恢復供電。謝謝你們，應變小隊。' }],
  questions: [{ id: 'q1', text: '這次哪個動作讓你最確定答案有依據？' }, { id: 'q2', text: '哪個工具或說明還讓你困惑？' }, { id: 'q3', text: '下次收到陌生連結或要公開一張照片，你會先做什麼？' }]
};

// 載入時自我驗證：每一關在 2–8 人（試玩為 3 人）合併答案正確、編號唯一、沒有空白或缺字
function selfCheck() {
  const fails = [];
  for (const ds of Object.keys(DATASETS)) {
    const ns = ds === 'live' ? [2, 3, 4, 5, 6, 7, 8] : [3];
    for (const n of ns) for (const L of [1, 2, 3, 4]) {
      const P = pieces(ds, L, n);
      for (const z of P.zones) {
        if (z.slots.length !== n) fails.push(`${ds} L${L} n${n} ${z.key} 片數`);
        if (z.slots.map((s) => s.answer).join('').replace(/ /g, '') !== z.show.replace(/ /g, '')) fails.push(`${ds} L${L} n${n} 合併`);
        z.slots.forEach((s, i) => {
          if (s.no !== i + 1) fails.push('編號');
          if (!s.answer || s.answer !== s.answer.trim() || /\s{2,}/.test(s.answer)) fails.push(`${ds} L${L} n${n} 空段`);
          if (s.card.kind === 'b64' && unb64(s.card.cipher) !== s.answer) fails.push('b64');
          if (s.card.kind === 'bits' && String.fromCharCode(parseInt(s.card.bits, 2)) !== s.answer) fails.push('bits');
          if (s.card.kind === 'morse') { const inv = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k])); if (s.card.morse.split(' / ').map((m) => inv[m]).join('') !== s.answer) fails.push('morse'); }
          if (s.card.kind === 'caesar' && caesar(s.card.cipher, -P.shift) !== s.answer) fails.push('caesar');
        });
      }
    }
  }
  if (fails.length) throw new Error('題庫驗證失敗：' + fails.join('、'));
}
selfCheck();

module.exports = { LEVELS, INTRO, EXIT, DATASETS, MIN_N, MAX_N, REGIONS, CHANNELS, MORSE, pieces, splitChars, splitWords, norm, b64, unb64, bits8, caesar, morseOf };
