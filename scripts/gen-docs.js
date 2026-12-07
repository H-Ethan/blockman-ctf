// 由 server/content.js 產生教師手冊（teacher/guide.html，只發給教師工作階段；docs/教師手冊.md）與題組一覽（docs/題組一覽.md）
// 用法：npm run docs
'use strict';
const fs = require('fs');
const path = require('path');
const K = require('../server/content');
const { STEP_NAMES, MISCONCEPTIONS } = require('../server/acts');
const ROOT = path.join(__dirname, '..');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const lesson = (n) => K.SEGMENTS.filter((s) => s.lesson === n);
let t = 0; const timeline = (n) => { t = 0; return lesson(n).map((s) => { const a = t; t += s.minutes; return { s, from: a, to: t }; }); };
const OUT_MAP = { A: [2], B: [2], C: [1, 3], D: [1, 2, 3], E: [4], F: [4], G: [5], H: [6, 7], I: [7, 8], create: [], post: [8] };

let md = `# 教師手冊｜色塊人城市・數位應變小隊\n\n> 本檔由 \`npm run docs\` 從 \`server/content.js\` 自動產生，和遊戲內容一致。\n\n`;
md += `## 一、學習成果\n\n完成遊戲後，學生能在新情境做到以下行動，並說明判斷依據：\n\n${K.OUTCOMES.map((o, i) => `${i + 1}. ${o}`).join('\n')}\n\n`;
md += `## 二、兩節課流程（每節 50 分鐘）\n\n`;
for (const n of [1, 2]) {
  md += `### 第 ${n} 節\n\n| 時間 | 段落 | 地點 | 對應學習成果 |\n|---|---|---|---|\n`;
  for (const { s, from, to } of timeline(n)) md += `| ${from}–${to} 分 | ${s.title} | ${s.place} | ${(OUT_MAP[s.key] || []).join('、') || '—'} |\n`;
  md += '\n';
}
md += `第一節以第一幕為主；第二節從「活動 E」開始，學生的證據卡（可信聯絡簿、網址書籤、登入通知、事件時間線）會保留在背包裡。時間不夠時，可把活動 I 的危機簡報留作加時或課堂討論；也可以讓學生課後用同一個網址個人完成（進度都在伺服器上）。\n\n`;
md += `## 三、每一段的導覽台詞卡\n\n每段的流程都是：**念場景 → 示範（獨立範例）→ 按「開始活動」→ 巡視與提示 → 概念小結 → 開放下一段**。\n\n`;
for (const s of K.SEGMENTS) {
  md += `### ${s.title}（${s.place}，預計 ${s.minutes} 分）\n\n${s.actTitle ? `**${s.actTitle}**\n\n` : ''}**學習目標**：${s.objective}\n\n**場景（誰在什麼時間說了什麼）**\n\n${s.scene.map((l) => `- **${l.who}**（${l.when}）：「${l.say}」`).join('\n')}\n\n`;
  md += `**導覽台詞**\n\n${s.guide.map((g) => `- 「${g}」`).join('\n')}\n\n`;
  if (s.demo.length) md += `**示範素材（獨立範例，不是正式題；主持台按鈕會同步到投影與學生畫面）**\n\n${s.demo.map((d, i) => `${i + 1}. ${d}`).join('\n')}\n\n`;
  md += `**正式素材**：${s.material}\n\n`;
  if (s.errors.length) md += `**錯誤答案可能的原因 → 怎麼引導**\n\n${s.errors.map((e) => `- ${e}`).join('\n')}\n\n`;
  md += `**三層提示**（學生自己開，或你按「全班提示」依序發出；都不直接給答案）\n\n${s.hints.map((h, i) => `${i + 1}. ${h}`).join('\n')}\n\n**概念小結**：${s.summary}\n\n`;
}
md += `## 四、分組與角色\n\n- 每組 3–4 人。學生加入時依順序自動分組（滿 4 人開新組）；主持台可拖曳隊員換組，或按「重新平均分組」。\n- 角色每換一段自動輪替：${K.GROUP_ROLES.map((r) => `**${r.name}**（${r.duty}）`).join('、')}。三人組會把查證員和發言員合併；兩人組與單人試玩也有對應角色。\n- 每個角色都能操作，系統用角色輪替提示參與，不以速度計分。\n- 一機多人：同一組只開一台裝置也能完成，請學生輪流操作；活動 E 的兩份受損備份在單人裝置上可以切換。\n\n`;
md += `## 五、主持台操作\n\n教師入口是 \`/teacher\`（學生首頁只有一個不顯眼的「教師專用入口」連結）。建立房間後，主持權限存在這個瀏覽器的安全 Cookie 裡，不出現在網址；學生的加入碼不能打開主持台、報告或手冊。換裝置時，在「1 開始上課」按「顯示主持密鑰」，到新裝置的教師入口輸入加入碼＋主持密鑰即可。用公用電腦請在右上角「登出」。\n\n主持台分成四區：\n\n| 分區 | 內容 |\n|---|---|\n| 1 開始上課 | 加入碼、投影加入 QR Code、開啟投影畫面、學生就緒人數、主持密鑰 |\n| 2 帶活動 | 段落時間軸、計時、一個主要大按鈕（開始實作／帶隊前進）、顯示全班提示、可照讀的台詞、示範步驟、常見迷思、完整背景、名單與分組 |\n| 3 看學習情形 | 全班概況、需要追問的概念與追問句、前後測摘要、完整學習報告 |\n| 4 課後整理 | 學習報告、教師手冊、排障、報告示範（模擬資料）、結束課程與清除紀錄（需輸入加入碼確認） |\n\n| 按鈕 | 用途 |\n|---|---|\n| 開始示範（1. 2. 3.…） | 依序切換示範步驟，投影與學生畫面同步 |\n| 開始實作 | 示範完畢，學生的任務出現 |\n| 帶隊前進 | 不必等所有組完成；未完成的組仍可回頭做，避免一台裝置拖住全班 |\n| 顯示全班提示 | 依序送出三層提示 |\n| 暫停全班／繼續 | 學生畫面暫停操作（進度保留） |\n| 加時 | 只調整你看到的建議時間 |\n| 重播情境給學生 | 學生重新看到本段的情境卡與對話 |\n| 全班靜音 | 關閉學生端音效（摩斯仍有燈號與文字） |\n| 補線索 | 某組裝置故障或卡太久時，直接給該組本段產出；報告標記「教師協助」 |\n| 記錄口頭完成 | 活動 C 的回覆可口頭完成，由你記錄 |\n| 報告改為匿名代號 | 報告以「學生 1、2…」顯示 |\n| 清除房間紀錄 | 刪除這間教室的所有學習紀錄（不可復原，建議先下載報告） |\n\n`;
md += `## 六、教師報告怎麼讀\n\n- **前後測**：三題入城問卷 vs. 三題「沒出現過的新情境」，看能否遷移；顯示樣本數、由錯轉對人數與「不確定」變化。\n- **學習路徑**：每個活動拆成中間步驟，看「第一次就對」與「修正後通過」，而不是只看最後正確率。\n- **常見誤區**：系統記錄的典型錯誤與建議追問句：\n${Object.values(MISCONCEPTIONS).map((m) => `  - ${m.name} → ${m.ask}`).join('\n')}\n- **完成但說明需要追問**：活動完成，但「說明／解釋」那一步第一次不正確。\n- **未完成不等於答錯**；耗時以區間顯示，不排名。自由文字只在學生勾選同意後才保存，且預設不顯示。可下載 CSV 或列印。\n- 範例：主持台「4 課後整理」的「報告示範（模擬資料）」與「空白報告樣例」，只在教師端開得到。\n\n`;
md += `## 七、排障\n\n| 狀況 | 處理 |\n|---|---|\n| 學生手機打不開網址 | 確認同一個 Wi-Fi；用終端機印出的 192.168.x.x 網址，不要用 localhost；Windows 防火牆允許 Node；校園 Wi-Fi 若有「用戶端隔離」，改用雲端部署或手機熱點。 |\n| 學生重新整理或斷線 | 重開同一網址即可，會回到原組、原角色、原題組與證據。斷線不會被移出小組。 |\n| 學生換了手機 | 讓他用新裝置重新加入，再從主持台把他拖回原組。 |\n| 某組卡太久或裝置故障 | 先發全班提示；必要時按「🧩 補線索」，再「開放下一段」。 |\n| 投影畫面沒更新 | 重新整理投影頁；投影只讀，不會影響進度。投影頁要用主持的同一個瀏覽器開。 |\n| 主持台顯示「權限已失效」 | 可能換了瀏覽器、清了 Cookie 或按了登出。到教師入口用加入碼＋主持密鑰恢復。 |\n| 雲端免費方案第一次開很慢 | 免費方案閒置會休眠，上課前 5 分鐘先打開一次喚醒。 |\n| 課後要清資料 | 主持台「4 課後整理」→「清除房間紀錄」；或停伺服器後刪除 data/rooms.json。 |\n\n`;
md += `## 八、隱私與安全\n\n- 只需要暱稱；不收集真名、電話、照片、帳密或驗證碼。角色畫布只接受小尺寸繪圖，不能上傳照片。\n- 所有「登入頁」「驗證碼」「資料卡」都是遊戲內的虛構道具，不連任何外部網站，也不會真的送出資料。\n- 劇情在學生蒐集到證據前不公布答案，也不指控任何角色蓄意犯案。\n`;
fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'docs', '教師手冊.md'), md);

// 題組一覽（含答案）
let q = `# 題組一覽（教師用・含答案，請勿放到學生可存取的位置）\n\n由 \`npm run docs\` 自動產生。所有對照都由程式依標準規則計算，\`npm test\` 逐題驗證。共 ${K.VARIANTS.length} 組同難度旅程，依小組建立順序循環分配；重連後同一組拿回同一題組。\n\n`;
q += `| 題組 | 冒充者 | 仿冒網域 | E 受損備份（第 1 排／第 2 排）| E 收件區 | F 信箱（摩斯）| F 信件 Base64 | G 拓印 → 原名（位移）| G 檔案櫃 → 作品 | H 隱藏紀錄 |\n|---|---|---|---|---|---|---|---|---|---|\n`;
for (const v of K.VARIANTS) q += `| ${v.id} | ${v.impostor} | ${v.spoof} | ${v.sources.map((p) => p.join(' + ')).join('／')} | ${v.zone} | ${v.box}（\`${v.morse}\`）| \`${v.letter64}\` → OLD-${v.old} | ${v.rubbing} → ${v.old}（後移 ${v.shift}）| ${v.cabinet} → ${v.art} | ${v.record} |\n`;
q += `\n各活動的判斷步驟：${Object.entries(STEP_NAMES).map(([k, n]) => n).join('、')}。\n`;
fs.writeFileSync(path.join(ROOT, 'docs', '題組一覽.md'), q);

// guide.html（簡易 Markdown → HTML）
const toHtml = (m) => m.split('\n\n').map((blk) => {
  if (blk.startsWith('# ')) return `<h1>${esc(blk.slice(2))}</h1>`;
  if (blk.startsWith('## ')) return `<h2${/排障/.test(blk) ? ' id="troubleshoot"' : ''}>${esc(blk.slice(3))}</h2>`;
  if (blk.startsWith('### ')) return `<h3>${esc(blk.slice(4))}</h3>`;
  if (blk.startsWith('> ')) return `<p class="muted">${esc(blk.slice(2))}</p>`;
  if (blk.startsWith('|')) {
    const rows = blk.trim().split('\n').filter((r) => !/^\|[-|]+\|$/.test(r));
    return '<table>' + rows.map((r, i) => '<tr>' + r.slice(1, -1).split(' | ').map((c) => (i ? `<td>${inline(c.trim())}</td>` : `<th>${inline(c.trim())}</th>`)).join('') + '</tr>').join('') + '</table>';
  }
  if (/^(- |\d+\. )/.test(blk)) { const ol = /^\d/.test(blk); return `<${ol ? 'ol' : 'ul'}>` + blk.split('\n').map((l) => `<li>${inline(l.replace(/^(\s*- |\d+\. )/, ''))}</li>`).join('') + `</${ol ? 'ol' : 'ul'}>`; }
  return `<p>${inline(blk)}</p>`;
}).join('\n');
function inline(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>'); }
const html = `<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>教師手冊｜色塊人城市</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/css/style.css"><style>body{background:#eee}</style></head><body><main class="sheetdoc"><div class="noprint row" style="justify-content:space-between;margin-bottom:1rem"><a class="btn small" href="/teacher">← 回主持台</a><button class="btn small" onclick="print()">🖨 列印</button></div>\n${toHtml(md)}\n</main></body></html>\n`;
fs.writeFileSync(path.join(ROOT, 'teacher', 'guide.html'), html);
console.log('已產生 teacher/guide.html、docs/教師手冊.md、docs/題組一覽.md');
