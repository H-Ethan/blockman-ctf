// 由 server/levels.js 產生教師手冊（teacher/guide.html，只發給教師；docs/教師手冊.md）與題庫一覽（docs/題庫一覽.md，含 2–8 人的切片與答案）
// 用法：npm run docs
'use strict';
const fs = require('fs');
const path = require('path');
const LV = require('../server/levels');
const ROOT = path.join(__dirname, '..');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cardText = (c) => ({ b64: c.cipher, bits: c.bits, morse: c.morse, caesar: c.cipher, stego: `${c.regionName}＋${c.channelName}` }[c.kind]);

let md = `# 教師手冊｜色塊人城市・密室逃脫 CTF\n\n> 本檔由 \`npm run docs\` 從 \`server/levels.js\` 自動產生，內容和遊戲一致。\n\n`;
md += `## 一、遊戲概要\n\n暴雨讓城市創作節的展演中心停電並封鎖。學生以色塊人身分組成「城市應變小隊」（每隊 3–6 人，題庫支援 2–8 人），被困在地下控制室。四道門的通行碼被拆成幾份，每人只拿到一份。\n\n每一關的循環：\n\n1. 導覽員說明危機、示範一個**不同的**簡單例子。\n2. 學生完成 30–90 秒的小遊戲（開鎖裝置），領到**只有自己看得到**的編號密文卡。\n3. 各自用工具解碼，把結果放到共用黑板上**和卡片編號一樣**的格子。\n4. 黑板全部正確、每人說出「我是依據＿＿解出這張卡」（或由你口頭確認），門才會打開。\n5. 開門後顯示本關原理與常見誤解，再前往下一關。\n\n隊友只看得到某格「已放上／待確認／符合」，看不到別人的答案；全部正確後才逐字點亮完整通行碼。若每格答案都對但順序放錯，校驗光帶會顯示「順序不一致：看看卡片上的編號」。\n\n`;
md += `## 二、節奏（約 50 分鐘，可分兩節）\n\n| 段落 | 時間 | 內容 |\n|---|---|---|\n| 集合 | 5 分 | 加入、做色塊人、認識隊友與編號 |\n| 第 1–4 關 | 各 10–12 分 | 1–2 分說明、1 分示範、1 分小遊戲、4–5 分個別解碼與協作、2 分黑板核對與回饋 |\n| 出口 | 3–5 分 | 修正發布排程、領調查員卡、三題回饋 |\n\n不強制倒數，也不會自動通關。時間不夠時，可縮短討論、延長關卡，或把第 3、4 關放到下一節。\n\n`;
md += `## 三、每一關的導覽卡\n\n`;
for (const L of LV.LEVELS) {
  const P3 = LV.pieces('live', L.n, 3);
  md += `### 第 ${L.n} 關｜${L.name}：${L.title}\n\n**場景**：${L.place}。小遊戲：${L.minigameName}。\n\n**開場白（可照讀）**\n\n${L.teacherOpen.map((x) => `- 「${x}」`).join('\n')}\n\n**名詞白話說明**\n\n${L.terms.map((t) => `- **${t.term}**：${t.plain}例：${t.example}`).join('\n')}\n\n**示範（獨立例子，不是正式題）**：${L.demo.steps.join(' → ')}。答案：${L.demo.answer}\n\n**學生畫面對話**\n\n${L.scene.map((s) => `- **${s.who}**：${s.say}`).join('\n')}\n\n`;
  md += `**3 人範例**\n\n| 編號 | 卡片資料 | 解出 |\n|---|---|---|\n${P3.zones.flatMap((z) => z.slots.map((s) => `| ${z.key === 'caesar' ? '凱薩 ' : z.key === 'morse' ? '摩斯 ' : ''}${s.no} | \`${cardText(s.card)}\` | \`${s.answer}\` |`)).join('\n')}\n\n黑板拼出：${P3.zones.map((z) => `**${z.show}**`).join('，再拼出 ')}\n\n`;
  md += `**提示**（學生可自己開，你也可以送出全班提示）\n\n${L.hints.map((h, i) => `${i + 1}. ${h}`).join('\n')}\n\n**常見錯誤 → 追問句**\n\n${L.errors.map((e) => `- ${e.wrong} → 「${e.ask}」`).join('\n')}\n\n**開門後的原理**：${L.principle}\n\n**常見誤解**\n\n${L.myths.map((m) => `- ${m}`).join('\n')}\n\n`;
}
md += `### 出口：用指令檢查發布排程\n\n第 4 關黑板拼出 CHECK SOURCE FIRST 後，控制台顯示：${LV.EXIT.panel.join(' ')}學生要把錯誤排程 V1 移出發布框、放入 V2，並選「先向作者確認再發布」。若選「找出是誰改了排程，公布名字」，系統會提醒：「${LV.EXIT.blameMsg}」\n\n出口三題（可文字、語音輸入或匿名，也可略過）：${LV.EXIT.questions.map((q) => q.text).join('／')}\n\n`;
md += `## 四、主持台操作\n\n教師入口是 \`/teacher\`。建立房間後，主持權限存在這個瀏覽器的安全 Cookie 裡，不在網址上；學生的加入碼不能打開主持台、報告或手冊。\n\n| 分區 | 內容 |\n|---|---|\n| 1 開始上課 | 加入碼、QR Code、投影畫面、每隊人數（3–6）、協助修改與自行前進設定、展示模式、主持密鑰 |\n| 2 帶關卡 | 關卡切換、計時、主要按鈕（開放小遊戲／帶隊前往下一關）、全班提示、暫停、延長、重播、開場白、名詞說明、示範步驟、小遊戲示範、提示、追問句、各隊卡片分配預覽與黑板 |\n| 3 看學習情形 | 各隊開門情形與卡關位置、各關中間步驟通過率、教師可追問人數、小遊戲替代模式 |\n| 4 課後整理 | 學習報告（CSV、列印）、手冊、排障、報告示範（模擬資料）、結束課程、清除紀錄 |\n\n**當學生缺席、斷線或裝置故障**\n\n- **發放備援卡**：替某個編號完成小遊戲（報告標記「教師發卡」）。\n- **轉交給…**：把某個編號的卡交給同隊另一位學生代管，他可以替這格放答案。\n- **口頭確認**：學生口頭說出依據，由你記錄。\n- **暫停／恢復**某位學生：在關卡開始前調整有效名單；關卡開始後要改編號，用「重新分配本關」（會先顯示新編號表，確認後清空該隊本關黑板）。\n- **協助開門**：最後手段，報告會標記「教師協助」。\n\n編號依加入順序，同一個房間內固定；重新整理或斷線後保留原編號、原卡片和已完成的小遊戲。關卡開始後才加入的學生，會在下一關開始時排入編號。\n\n`;
md += `## 五、小遊戲與無障礙\n\n| 關卡 | 小遊戲 | 慢速 | 輔助模式 |\n|---|---|---|---|\n| 1 | 踏亮地板格：看三格依序亮起，再照順序踩 | 亮得更久 | 路徑保持顯示（照 1、2、3 踩） |\n| 2 | 節奏跳繩：燈變綠時按「跳」，跳過三次 | 節奏更慢、判定更寬 | 點按節奏：燈亮時點一下 |\n| 3 | 光球靶場：點亮依序出現的三顆光球 | 光球停留 6 秒 | 光球不會跑、而且更大 |\n| 4 | 尋找色塊圖樣：找出和目標一樣的圖樣兩次 | 換位置較慢 | 靜態尋找：圖樣不會移動 |\n\n每個小遊戲都有「練習（不計）」、「重新開始」，失敗不扣分、不會失去線索；都能用滑鼠、觸控或鍵盤（Tab＋Enter、空白鍵）完成。報告記錄學生用了哪種模式，但不把速度當作學習成績。\n\n其他：摩斯有點線文字、靜態長短條、慢速播放；海報檢視器的通道按鈕有文字標籤，另有「文字探索模式」可用區域＋通道＋對比讀出同一份內容；設定裡有減少動態、靜音、高對比、放大文字。\n\n`;
md += `## 六、學習報告怎麼讀\n\n- **全隊協作**：每隊開了哪幾道門、花多久（只供參考）、目前卡在哪個條件（領卡、黑板、依據、發布檢查）。\n- **中間步驟**：Base64 解碼、點亮燈板、位值加總、ASCII 查表、摩斯解讀、凱薩位移推理、凱薩解密、切換通道、找到藏字、放上黑板、說出依據。\n- **教師可追問**：答對了，但依據第一次沒說對、需要多次嘗試，或由你口頭確認。這不代表已精熟。\n- **個人紀錄**：只在教師端看得到；可改為匿名代號、下載 CSV。學生文字預設隱藏，匿名回饋不連到任何學生。\n\n`;
md += `## 七、排障\n\n| 狀況 | 處理 |\n|---|---|\n| 學生手機打不開網址 | 確認同一個 Wi-Fi；用主持台顯示的 192.168.x.x 網址；校園 Wi-Fi 若有用戶端隔離，改用雲端部署或手機熱點。 |\n| 學生重新整理或斷線 | 重開同一網址即可，會回到原隊伍、原編號、原卡片。 |\n| 某位學生的裝置壞了 | 主持台「轉交給…」把他的卡交給隊友代管，或「發放備援卡」。 |\n| 某隊一直卡住 | 先送全班提示；再看主持台黑板哪一格「待修正」，用追問句引導；必要時協助開門。 |\n| 隊伍人數臨時改變 | 關卡開始前調整（移到別隊、暫停）；開始後用「重新分配本關」。 |\n| 投影沒更新 | 投影頁要用主持的同一個瀏覽器開，重新整理即可。 |\n| 主持台顯示權限失效 | 在教師入口用加入碼＋主持密鑰恢復。 |\n| 雲端免費方案第一次開很慢 | 免費方案閒置會休眠，上課前 5 分鐘先打開一次。 |\n| 課後清除資料 | 主持台「4 課後整理」→ 清除房間紀錄；或停伺服器後刪除 data/rooms.json。 |\n\n`;
md += `## 八、隱私與安全\n\n- 只需要暱稱；不收集真名、電話、照片、帳號、密碼或驗證碼。\n- 所有信件、海報、網址、排程都是虛構教具，不連任何真實登入頁。\n- 正解只存在伺服器；學生頁面只拿得到自己的卡，看不到別人的密文；海報圖片只發給已領到第 4 關卡片的學生。\n`;
fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'docs', '教師手冊.md'), md);

// 題庫一覽：2–8 人每關切片與答案
let q = `# 題庫一覽（教師用・含答案，請勿放到學生可存取的位置）\n\n由 \`npm run docs\` 從 \`server/levels.js\` 產生；每一列都經程式驗證（Base64、二進位、摩斯、凱薩可解，合併正確，編號唯一）。\n\n`;
for (const L of LV.LEVELS) {
  q += `## 第 ${L.n} 關｜${L.name}\n\n| 人數 | 黑板答案 | 各編號卡片 → 解出 |\n|---|---|---|\n`;
  for (let n = LV.MIN_N; n <= LV.MAX_N; n++) {
    const P = LV.pieces('live', L.n, n);
    q += `| ${n} | ${P.zones.map((z) => `\`${z.show}\``).join(' ＋ ')} | ${P.zones.map((z) => z.slots.map((s) => `${s.no}. \`${cardText(s.card)}\`→\`${s.answer}\``).join('；')).join(' ‖ ')} |\n`;
  }
  q += '\n';
}
q += `單人試玩使用獨立測試資料：${LV.LEVELS.map((L) => `${L.n}. ${LV.pieces('practice', L.n, 3).zones.map((z) => z.show).join('＋')}`).join('；')}\n`;
fs.writeFileSync(path.join(ROOT, 'docs', '題庫一覽.md'), q);

// guide.html（簡易 Markdown → HTML）
function inline(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>'); }
const toHtml = (m) => m.split('\n\n').map((blk) => {
  if (blk.startsWith('# ')) return `<h1>${inline(blk.slice(2))}</h1>`;
  if (blk.startsWith('## ')) return `<h2${/排障/.test(blk) ? ' id="troubleshoot"' : ''}>${inline(blk.slice(3))}</h2>`;
  if (blk.startsWith('### ')) return `<h3>${inline(blk.slice(4))}</h3>`;
  if (blk.startsWith('> ')) return `<p class="muted">${inline(blk.slice(2))}</p>`;
  if (blk.startsWith('|')) { const rows = blk.trim().split('\n').filter((r) => !/^\|[-|]+\|$/.test(r)); return '<div class="tablewrap"><table class="tbl">' + rows.map((r, i) => '<tr>' + r.slice(1, -1).split(' | ').map((c) => (i ? `<td>${inline(c.trim())}</td>` : `<th>${inline(c.trim())}</th>`)).join('') + '</tr>').join('') + '</table></div>'; }
  if (/^(- |\d+\. )/.test(blk)) { const ol = /^\d/.test(blk); return `<${ol ? 'ol' : 'ul'}>` + blk.split('\n').map((l) => `<li>${inline(l.replace(/^(- |\d+\. )/, ''))}</li>`).join('') + `</${ol ? 'ol' : 'ul'}>`; }
  return `<p>${inline(blk)}</p>`;
}).join('\n');
const html = `<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>教師手冊｜色塊人城市｜密室逃脫</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/css/room.css"></head><body class="room paper"><main class="report"><div class="noprint row" style="justify-content:space-between"><a class="btn small" href="/teacher">← 回主持台</a><button class="btn small" onclick="print()">🖨 列印</button></div>\n${toHtml(md)}\n</main></body></html>\n`;
fs.writeFileSync(path.join(ROOT, 'teacher', 'guide.html'), html);
console.log('已產生 teacher/guide.html、docs/教師手冊.md、docs/題庫一覽.md');
