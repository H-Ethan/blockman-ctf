"""瀏覽器實機驗收：教師（獨立教師入口）、投影、三位隊員（手機 390×844、桌機 1280、平板 820）用真正的 UI 走完兩幕九個活動與回顧。
同時檢查：學生首頁沒有教師內容、學生打開教師網址被擋、一個畫面一個主要任務、抽屜不遮擋任務、三種螢幕沒有橫向捲動。
用法：先 npm start，再 python3 tests/ui_walkthrough.py [網址]
需要：pip install playwright；系統有 Chrome（或 playwright install chromium）。截圖存在 SHOT_DIR（預設 /tmp/ui3）。
"""
import asyncio, json, os, re, subprocess, sys
from playwright.async_api import async_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
OUT = os.environ.get('SHOT_DIR', '/tmp/ui3'); os.makedirs(OUT, exist_ok=True)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VAR = {v['id']: v for v in json.loads(subprocess.check_output(['node', '-e', "process.stdout.write(JSON.stringify(require('./server/content.js').VARIANTS))"], cwd=ROOT))}
errors, n = [], [0]

def log(m): print('  ✔', m, flush=True)
async def shot(pg, name, full=False):
    n[0] += 1; await pg.screenshot(path=f'{OUT}/{n[0]:02d}-{name}.png', full_page=full)
def watch(pg, tag):
    pg.on('response', lambda r: r.status == 404 and 'favicon' not in r.url and errors.append((tag, '404 ' + r.url)))
    pg.on('pageerror', lambda e: errors.append((tag, str(e))))
    pg.on('console', lambda m: m.type == 'error' and not re.search(r'favicon|status of (423|400|403|404)', m.text) and errors.append((tag, m.text)))
async def see(pg, sel, pat, t=8000): await expect(pg.locator(sel).first).to_contain_text(re.compile(pat), timeout=t)
async def no_hscroll(pg, where):
    w = await pg.evaluate('() => [document.documentElement.scrollWidth, innerWidth]')
    assert w[0] <= w[1] + 1, f'{where} 有橫向捲動 {w}'
async def one_primary(pg, where):
    # 任務區裡「看得到的」主要按鈕最多一個
    c = await pg.evaluate("() => [...document.querySelectorAll('#desk .btn.primary')].filter(b => b.offsetParent && !b.closest('details:not([open])')).length")
    assert c <= 1, f'{where} 同時有 {c} 個主要按鈕'
async def place(pg, chip_text, zone_label):
    await pg.locator('.step-current .chip', has_text=chip_text).first.click()
    await pg.locator(f'.step-current [aria-label="放置區：{zone_label}"]').first.click()
    await pg.wait_for_timeout(120)
async def T(t, label, confirm=False):
    h = lambda d: asyncio.ensure_future(d.accept())
    if confirm: t.once('dialog', h)
    await t.get_by_role('button', name=re.compile(label)).first.click(); await t.wait_for_timeout(350)
    if confirm: t.remove_listener('dialog', h)
async def area(t, name): await t.locator('.t3-navbtn', has_text=name).click(); await t.wait_for_timeout(150)
async def done(pg, k): await see(pg, '.done-box', f'活動 {k} 完成', 10000)
async def fb_ok(pg, pat): await see(pg, '.act-body', pat)

async def main():
    async with async_playwright() as p:
        exe = '/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None
        br = await p.chromium.launch(executable_path=exe)
        # ── 教師：獨立入口 ──
        tctx = await br.new_context(viewport={'width': 1400, 'height': 900})
        t = await tctx.new_page(); watch(t, '教師')
        await t.goto(BASE + '/teacher'); await see(t, 'h1', '教師專用入口'); await shot(t, '教師-入口')
        await t.get_by_role('button', name='建立正式房間').click(); await t.wait_for_url('**/teacher?room=*')
        code = (await t.locator('.t3-code').first.text_content()).strip(); print('房間', code)
        assert 'token' not in t.url and 'key' not in t.url
        await shot(t, '教師-1開始上課')
        pj = await tctx.new_page(); await pj.set_viewport_size({'width': 1920, 'height': 1080}); watch(pj, '投影')
        await pj.goto(f'{BASE}/teacher/projector?room={code}')
        specs = [('手機', dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2), '小藍'),
                 ('桌機', dict(viewport={'width': 1280, 'height': 860}), '阿杰'), ('平板', dict(viewport={'width': 820, 'height': 1180}, has_touch=True), '美美')]
        S = []
        for tag, opt, nick in specs:
            pg = await (await br.new_context(**opt)).new_page(); watch(pg, tag)
            await pg.goto(f'{BASE}/')
            body = await pg.locator('body').inner_text()
            assert '手冊' not in body and '報告' not in body and '建立正式房間' not in body, '學生首頁出現教師內容'
            await no_hscroll(pg, f'{tag}首頁'); await shot(pg, f'{tag}-首頁')
            await pg.fill('#code', code); await pg.fill('#nick', nick); await pg.click('.join3-go')
            await pg.wait_for_url('**/play?room=*'); await see(pg, '#tb-prog', '0／9'); S.append(pg)
        m, d, tb = S
        # 學生直接打開教師網址
        for u in ['/teacher/report?room=' + code, '/teacher/guide', '/report.html?demo=1', '/teacher/projector?room=' + code]:
            await m.goto(BASE + u); await see(m, 'body', '此頁提供教師使用')
        await m.goto(BASE + '/teacher'); await see(m, 'h1', '教師專用入口'); assert code not in await m.locator('body').inner_text()
        await m.goto(f'{BASE}/play?room={code}'); await see(m, '#tb-prog', '0／9')
        log('學生首頁只有加入流程與不顯眼的教師入口；學生開教師頁面被擋（報告、手冊、投影、舊網址），教師入口看不到任何房間')

        # ── 進城：角色（頭部／身體／雙腳分頁）、前測 ──
        await see(m, '.page-title', '先做你的色塊人'); await one_primary(m, '角色建立'); await no_hscroll(m, '手機角色')
        await m.get_by_role('radio', name='蜜桃粉').click()
        await m.locator('summary', has_text='更多造型：髮型').click(); await m.get_by_role('radio', name='馬尾').click(); await m.get_by_role('radio', name='眼鏡').click()
        await m.get_by_role('tab', name=re.compile('身體')).click(); await m.get_by_role('radio', name='桃紅').click()
        await m.locator('summary', has_text='自由畫圖').click()
        pad = m.locator('.draw-pad'); await pad.scroll_into_view_if_needed(); bb = await pad.bounding_box()
        await m.mouse.move(bb['x'] + 30, bb['y'] + 30); await m.mouse.down(); await m.mouse.move(bb['x'] + 150, bb['y'] + 120, steps=8); await m.mouse.up()
        await m.get_by_role('button', name='撤銷').click(); await m.get_by_role('button', name='重做').click()
        await m.get_by_role('tab', name=re.compile('雙腳')).click(); await m.get_by_role('radio', name='磚紅').click()
        await shot(m, '手機-角色工作室')
        await m.get_by_role('button', name='完成角色，進入城市').click()
        for pg in (d, tb): await pg.get_by_role('button', name='使用預設角色').click()
        await see(m, '.page-title', '入城小問卷')
        for pg in S:
            await see(pg, '.page-title', '入城小問卷')
            for q, a in (('pre-q1', 'a'), ('pre-q2', 'u'), ('pre-q3', 'b')): await pg.locator(f'input[name="{q}"][value="{a}"]').check()
            await pg.get_by_role('button', name='送出').click()
        await see(m, '.ready-box', '準備好了')
        await m.click('[data-tab="map"]'); await m.click('#btn-follow'); await m.wait_for_timeout(1500); await shot(m, '手機-地圖抽屜')
        await m.click('#drawer-close'); await m.click('[data-tab="bag"]'); await see(m, '#drawer-body', '可信聯絡簿'); await m.click('#drawer-close')
        assert await m.locator('#bag-n').text_content() == ''
        await see(t, '.t3-stat', '3')
        log('角色：頭部／身體／雙腳分頁、收合的進階造型與自由畫圖（撤銷重做）、使用預設角色；前測；地圖與背包抽屜；未讀數清除')

        # ── 第一幕 A ──
        await area(t, '帶活動'); await T(t, '帶隊前進'); await see(t, '.t3-title', '活動 A')
        await see(m, '.scene-card', '16:37'); await see(m, '.dialogue', '19:00 開幕')
        assert await m.locator('.dialogue .bubble').count() == 1, '對話應逐句出現'
        await m.get_by_role('button', name=re.compile('下一句')).click(); await m.get_by_role('button', name=re.compile('下一句')).click()
        assert await m.locator('.dialogue .bubble').count() == 3
        assert '寄件顯示名稱可能被仿冒' not in await m.locator('body').inner_text(), '教師台詞不應出現在學生端'
        for i in range(3): await t.locator('.t3-demosteps button', has_text=f'{i+1}.').first.click(); await t.wait_for_timeout(120)
        await see(t, '.t3-lines', '寄件顯示名稱可能被仿冒')
        await shot(m, '手機-A情境卡'); await shot(pj, '投影-A示範'); await shot(t, '教師-2帶活動', True)
        await T(t, '開始實作')
        await see(m, '.now-do', '打開寄件者詳細資料'); await one_primary(m, 'A 第一步'); await shot(m, '手機-A第一步')
        await m.get_by_role('button', name='打開寄件者詳細資料').click(); await fb_ok(m, '顯示名')
        await see(d, '.now-do', '連結'); await d.get_by_role('button', name=re.compile('郵件裡的連結文字')).click()
        await see(tb, '.now-do', '附圖'); await tb.get_by_role('button', name=re.compile('公開作品牆搜尋')).click()
        await see(m, '.result-card', '你做了什麼'); await see(m, '.now-do', '來源、內容、要求、壓力')
        sort = {'寄件顯示名': '來源', '實際寄件地址': '來源', '回覆地址': '來源', '署名': '來源', '主旨': '內容', '恭喜你們': '內容', '附件：你們': '內容', '連結：': '要求', '登入後請回傳': '要求', '未確認將取消': '壓力手法', '名額有限': '壓力手法'}
        for attempt in range(4):  # 桌機用真的拖曳放一個
            try:
                src = d.locator('.step-current .chip', has_text='寄件顯示名').first; dst = d.locator('.step-current [aria-label="放置區：來源"]').first
                await src.scroll_into_view_if_needed(timeout=3000); await d.evaluate('(y) => scrollBy(0, y - 110)', (await src.bounding_box())['y']); await d.wait_for_timeout(200)
                sb, db = await src.bounding_box(), await dst.bounding_box()
                await d.mouse.move(sb['x'] + 10, sb['y'] + 10); await d.mouse.down(); await d.mouse.move(db['x'] + 40, db['y'] + 30, steps=10); await d.mouse.up()
                break
            except Exception: await d.wait_for_timeout(500)
        await see(d, '[aria-label="放置區：來源"]', '寄件顯示名')
        for k, z in list(sort.items())[1:]: await place(d, k, z)
        await d.get_by_role('button', name='檢查分類').click(); await fb_ok(d, '分類完成')
        await see(d, '.result-card', '這代表什麼'); await shot(d, '桌機-A結果與下一步')
        lines = {'恭喜你們的作品入選城市創作節。': '一般資訊', '請點下方連結': '要求登入', '前未確認，將取消': '限時', '登入後請回傳': '索取資料', '附件為你們': '一般資訊'}
        for txt, tag in lines.items(): await tb.locator('.tagline', has_text=txt).get_by_role('button', name=tag).click(); await tb.wait_for_timeout(100)
        await tb.get_by_role('button', name='檢查標記').click(); await fb_ok(tb, '時間線標好了')
        board = {'郵件附圖和公開': '已知（看到的）', '寄件者可能是從': '推測（推出來的）', '連結文字寫': '已知（看到的）', '是不是主辦單位': '待查（還要確認）', '郵件要求在': '已知（看到的）', '詐騙集團寄的': '推測（推出來的）', '本人有沒有寄': '待查（還要確認）'}
        for k, z in board.items(): await place(m, k, z)
        await m.get_by_role('button', name='檢查整理').click(); await fb_ok(m, '整理好了')
        await m.select_option('select[aria-label="理由"]', 'r4'); await m.select_option('select[aria-label="確認方式"]', 'c2')
        await m.get_by_role('button', name='提交決定').click(); await fb_ok(m, '同一個來源')
        await m.select_option('select[aria-label="理由"]', 'r1'); await m.select_option('select[aria-label="確認方式"]', 'c1')
        await m.get_by_role('button', name='提交決定').click(); await done(m, 'A')
        await m.locator('.step-done .linkbtn').first.click(); await see(m, '.step-review', '合作郵件'); await m.locator('.step-done .linkbtn', has_text='收起').click()
        await shot(m, '手機-A完成', True)
        log('活動 A：情境卡＋逐句對話；一次只顯示一步與「現在請做」；你做了什麼→看到什麼→這代表什麼；完成步驟可回看；拖放與錯誤可修正')

        # 抽屜不遮擋（桌機停靠在旁）
        await d.click('[data-tab="bag"]'); await d.wait_for_timeout(300)
        db_ = await d.locator('#desk').bounding_box(); dr = await d.locator('#drawer').bounding_box()
        assert db_['x'] + db_['width'] <= dr['x'] + 1, f'桌機抽屜蓋住任務 {db_} {dr}'
        await see(d, '#drawer-body', '還不能證明'); await shot(d, '桌機-背包停靠'); await no_hscroll(d, '桌機抽屜')
        await d.click('#drawer-close')
        await tb.click('[data-tab="team"]'); await see(tb, '#drawer-body', '角色'); await shot(tb, '平板-小組抽屜'); await tb.click('#drawer-close')
        log('桌機抽屜停靠在任務旁、不遮擋；平板與手機開成全頁並有關閉按鈕')

        # ── B ──
        await T(t, '帶隊前進', True); await T(t, '開始實作')
        await d.locator('.prop-card').click(); await d.locator('.browser').nth(0).locator('.submit-zone').click()
        await d.locator('.browser').nth(0).get_by_role('button', name='模擬送出').click(); await fb_ok(d, '陌生收件箱')
        await d.locator('.prop-card').click(); await d.locator('.browser').nth(1).locator('.submit-zone').click()
        await d.locator('.browser').nth(1).get_by_role('button', name='模擬送出').click()
        await see(tb, '.now-do', '起點')
        for a, b in (('郵件', '仿冒頁'), ('仿冒頁', '陌生收件箱'), ('原有書籤', '官方模擬平台')):
            await tb.get_by_role('button', name=a, exact=True).click(); await tb.get_by_role('button', name=b, exact=True).click(); await tb.wait_for_timeout(120)
        await tb.get_by_role('button', name='檢查流向').click(); await fb_ok(tb, '外觀一樣')
        await m.locator('select[aria-label="看起來像"]').select_option('l1'); await m.locator('select[aria-label="送到"]').select_option('d1')
        await m.get_by_role('button', name='送出這句話').click(); await done(m, 'B')
        log('活動 B：道具資料卡兩條路徑模擬送出、畫資料流向、說出去向')

        # ── C ──
        await T(t, '帶隊前進', True); await T(t, '開始實作')
        await see(m, '.material', '群組訊息')
        await m.get_by_role('button', name=re.compile('真的是你嗎')).click(); await fb_ok(m, '同一個來源')
        await m.get_by_role('button', name=re.compile('先暫停，不在群組回應')).click()
        await d.get_by_role('button', name=re.compile('私訊群組裡')).click(); await fb_ok(d, '同一個帳號')
        await d.get_by_role('button', name=re.compile('手機 0900')).click(); await fb_ok(d, '獨立查證成功')
        bins = {'合作已確認。': '施壓手法', '我在幫大家開共同作者。': '要求的行動', '請貼到這裡': '要求的行動', '五點截止': '施壓手法', '先不要打電話': '阻止查證', '會來不及': '施壓手法'}
        for k, z in bins.items(): await place(tb, k, z)
        await tb.get_by_role('button', name='檢查分析').click(); await fb_ok(tb, '阻止你查證')
        await m.get_by_role('button', name='驗證碼只用來登入，我不會轉傳。').click(); await m.get_by_role('button', name='我會用聯絡簿裡原本存的方式跟你確認。').click()
        await m.get_by_role('button', name='送出回覆').click(); await done(m, 'C')
        log('活動 C：群組內自我確認無效、原存聯絡方式跨管道查證、分析板、回覆含兩重點')

        # ── D ──
        await T(t, '帶隊前進', True); await T(t, '開始實作')
        pairs = [('公開貼文中的圖片', '郵件附圖', '合理推測'), ('郵件連結', '仿冒登入頁', '已觀察'), ('仿冒登入頁', '測試資料收件端', '已觀察'), ('群組身分', '原有聯絡管道確認非本人', '已觀察'), ('登入通知', '驗證碼用途：僅供登入', '已觀察')]
        for a, b, lab in pairs:
            await d.locator('.btn.node', has_text=a).first.click(); await d.locator('.btn.node', has_text=b).first.click(); await d.wait_for_timeout(150)
            await d.locator('.edge-list li', has_text=a).last.get_by_role('button', name=lab).click(); await d.wait_for_timeout(120)
        await d.get_by_role('button', name='檢查關係圖').click(); await fb_ok(d, '關係圖完成')
        await tb.get_by_role('button', name='誰更換了展場排程裡的作品').click()
        await see(m, '.now-do', '句型')
        for i, txt in enumerate(['一封假的合作郵件', '聯絡簿原有電話', '學姊本人沒有要驗證碼', '誰架設了假頁面', '通報策展人並改用書籤']):
            await m.locator('.scaffold input').nth(i).fill(txt)
        await m.get_by_role('button', name='交接').click(); await done(m, 'D')
        await see(m, '.handoff', '邀約是假的')
        await m.locator('.act-panel3 textarea').first.fill('連結網址不是官方網域'); await m.get_by_role('button', name='完成回顧').click()
        log('活動 D：關係圖連線與三種標記、還不能證明的事、交接摘要、策展人來電、個人回顧')

        # ── 第二幕 E ──
        await area(t, '看學習情形'); await shot(t, '教師-3看學習情形', True); await area(t, '帶活動')
        await T(t, '帶隊前進', True)
        for i in range(5): await t.locator('.t3-demosteps button', has_text=f'{i+1}.').first.click(); await t.wait_for_timeout(100)
        await shot(pj, '投影-E示範')
        await T(t, '開始實作')
        await see(m, '.material', '備份一'); await see(d, '.material', '備份二')
        v = VAR['T1']  # 第一組固定拿到題組 T1
        await m.locator('.mini').first.click(); await fb_ok(m, '相同|不同')
        for r in range(2):
            s1, s2 = v['sources'][r]
            for c in range(8):
                if s1[c] == '1': await m.locator('.step-current .bulbs.edit button.bulb').nth(c).click(); await m.wait_for_timeout(80)
            for c in range(8):
                if s2[c] == '1' and s1[c] != '1': await d.locator('.step-current .bulbs.edit button.bulb').nth(c).click(); await d.wait_for_timeout(80)
            await d.get_by_role('button', name='檢查這一排').click(); await fb_ok(d, '修好了')
            await see(tb, '.now-do', '位值相加'); await tb.locator('.step-current input').fill(str(ord(v['zone'][r]))); await tb.get_by_role('button', name='檢查總和').click()
            await fb_ok(tb, '加總正確'); await tb.get_by_role('button', name=f"{ord(v['zone'][r])} 對應 {v['zone'][r]}").click(); await tb.wait_for_timeout(250)
        await m.get_by_role('button', name=re.compile('各掉了不同的燈')).click(); await done(m, 'E')
        await shot(m, '手機-E二進位', True)
        log(f"活動 E：手機與桌機各持一份受損備份、比對、逐位重建、加總、ASCII → {v['zone']}")

        # ── F ──
        await T(t, '帶隊前進', True); await T(t, '開始實作')
        await d.get_by_role('button', name=re.compile('播放／重播')).click(); await d.wait_for_timeout(500)
        for i, c in enumerate(v['morse']): await d.get_by_role('button', name=f"第 {i+1} 段標為{'短' if c == '.' else '長'}").click()
        await d.get_by_role('button', name='送出標記').click(); await fb_ok(d, '標記完成')
        await d.get_by_role('button', name=f"{v['zone']} 收件區 C 號信箱" if v['box'] != 'C' else f"{v['zone']} 收件區 D 號信箱").click(); await see(d, '.slips', '退件')
        await d.get_by_role('button', name=f"{v['zone']} 收件區 {v['box']} 號信箱").click(); await see(d, '.act-body', '數位信件')
        await d.locator('.letter-env').click(); await d.locator('.decoder').click(); await d.get_by_role('button', name='拆開信封').click()
        await see(d, '.decoder', f"OLD-{v['old']}"); await one_primary(d, 'F 解碼'); await d.get_by_role('button', name='把拆開的內容交給郵局').click(); await fb_ok(d, '維修單')
        await d.get_by_role('button', name=re.compile('不是加密')).click(); await done(d, 'F')
        log('活動 F：燈塔訊號標記長短、開錯信箱退件條、拖信件進解碼器、分辨 Base64 與加密')

        # ── G ──
        await T(t, '帶隊前進', True); await T(t, '開始實作')
        for i, ch in enumerate(v['old']):
            await tb.locator('.tile-pool .tile', has_text=ch).first.click(); await tb.locator(f'[data-drop="slot{i}"]').click(); await tb.wait_for_timeout(150)
        await tb.get_by_role('button', name='核對四組').click(); await fb_ok(tb, '四組都一致')
        for _ in range(v['shift']): await tb.get_by_role('button', name='+1 ▶').click()
        await tb.get_by_role('button', name='設定字母輪').click(); await fb_ok(tb, '字母輪設定')
        for i, ch in enumerate(v['art']): await tb.locator('.letter-inputs input').nth(i).fill(ch)
        await tb.get_by_role('button', name='送出作品名').click(); await done(tb, 'G')
        await shot(tb, '平板-G凱薩', True)
        log(f"活動 G：字母片對照四組、字母輪推位移 {v['shift']}、反向解出 {v['art']}")

        # ── H ──
        await T(t, '帶隊前進', True); await T(t, '開始實作')
        await d.get_by_role('button', name='封存圖 STAR').click(); await fb_ok(d, '回看背包')
        await d.get_by_role('button', name=f"封存圖 {v['art']}").click(); await fb_ok(d, '裁切記號')
        await d.wait_for_timeout(800)
        await d.get_by_role('button', name='藍色通道').click()
        con = d.locator('#h-con'); await con.focus()
        for _ in range(20): await d.keyboard.press('ArrowRight')
        await d.get_by_role('button', name='移到裁切記號附近').click(); await d.wait_for_timeout(500)
        await d.locator('.viewer').screenshot(path=f'{OUT}/H-藍色通道高對比.png')
        await m.locator('summary', has_text='文字探索模式').click()
        sel = m.locator('details.section select')
        await sel.nth(0).select_option('br'); await sel.nth(1).select_option('B'); await sel.nth(2).select_option('20'); await sel.nth(3).select_option('3')
        await m.get_by_role('button', name='檢查這個區域').click(); await see(m, 'details.section .feedback', v['code'])
        ev = d.locator('.step-current .grid3')
        await ev.locator('select').nth(0).select_option('V1'); await ev.locator('select').nth(1).select_option(v['scope']); await ev.locator('input').fill(v['code'])
        await d.get_by_role('button', name='放進證據板').click(); await fb_ok(d, '版本')
        await ev.locator('select').nth(0).select_option('V2')
        await d.get_by_role('button', name='放進證據板').click(); await fb_ok(d, '證據板完成')
        await d.locator('input[aria-label="核准紀錄寫了什麼"]').fill(f"核准 V2，僅限{v['scope']}，簽收碼 {v['code']}")
        await d.get_by_role('button', name='送出說明').click(); await done(d, 'H')
        log('活動 H：選錯封存圖有回饋、藍色通道＋對比、讀屏文字探索讀出同一證據、錯誤版本回饋、證據板與說明句')

        # ── I ──
        await T(t, '帶隊前進', True); await T(t, '開始實作')
        for qi, ans in (('ck-version', 'no'), ('ck-scope', 'no'), ('ck-privacy', 'yes')): await m.locator(f'input[name="{qi}"][value="{ans}"]').check(); await m.wait_for_timeout(150)
        await m.get_by_role('button', name='完成檢查').click(); await fb_ok(m, '三項檢查完成')
        await m.get_by_role('button', name='預覽並發布').click(); await see(m, '.consequences', '預約資訊')
        await m.locator('[aria-label="版本 V1"]').click(); await m.locator('[data-drop="out"]').click(); await m.wait_for_timeout(200)
        await m.locator('[aria-label="版本 V2"]').click(); await m.locator('[data-drop="queue"]').click(); await m.wait_for_timeout(200)
        for sc in ['城市展覽主頁面', '展場大螢幕', '創作節官方帳號']:
            box = m.locator('.scopes label', has_text=sc).locator('input')
            if (sc == v['scope']) != await box.is_checked(): await box.click(); await m.wait_for_timeout(200)
        await m.locator('.step-current textarea').first.fill('依作者核准紀錄改發 V2，只放在核准範圍'); await m.locator('.step-current textarea').first.blur()
        await m.get_by_role('button', name='預覽並發布').click(); await fb_ok(m, '發布設定完成')
        facts = {'排程中的版本': '事實（有證據）', '有人蓄意更換': '推測（還沒證據）', '核准的範圍只有': '事實（有證據）', '假郵件和換照片': '推測（還沒證據）', '化妝鏡照出': '事實（有證據）'}
        for k, z in facts.items(): await place(d, k, z)
        await d.get_by_role('button', name='檢查事實板').click(); await fb_ok(d, '分清楚了')
        for i, txt in enumerate(['畫框藍色通道的核准紀錄', '撤下 V1 改發 V2', '是誰更換了排程', '攝影師與作者']): await tb.locator('.scaffold input').nth(i).fill(txt)
        await tb.get_by_role('button', name='提交簡報').click(); await see(tb, '.act-body', '開幕了')
        log('活動 I：三項檢查、發布預覽後果、撤下 V1 加入 V2、只選核准範圍、事實板、危機簡報、開幕結局')

        # ── 回顧 ──
        await T(t, '帶隊前進', True)
        for pg in S:
            for q, a in (('post-p1', 'c'), ('post-p2', 'c'), ('post-p3', 'b')): await pg.locator(f'input[name="{q}"][value="{a}"]').check()
            await pg.locator('.qcard textarea').fill('先不給驗證碼，從活動官網或原存電話確認退款是否真的存在。')
            await pg.get_by_role('button', name='送出').click(); await pg.wait_for_timeout(300)
        await m.locator('#desk textarea').first.fill('打電話給學姊那一步'); await m.get_by_role('button', name='送出').click(); await m.wait_for_timeout(300)
        await m.locator('#desk textarea').first.fill('拆信封那段很有趣'); await m.locator('#desk label.check input').check(); await m.get_by_role('button', name='送出').click()
        await see(m, '#desk', '完成課程'); await m.wait_for_timeout(500)
        await m.locator('.postcard canvas').screenshot(path=f'{OUT}/明信片.png'); await shot(m, '手機-個人回顧', True)
        await see(pj, '.proj-panel', '開幕'); await pj.wait_for_timeout(500); await shot(pj, '投影-結局')
        pjt = await pj.locator('body').inner_text()
        assert '拆信封那段很有趣' not in pjt and '先不給驗證碼' not in pjt, '投影不應出現學生文字'
        rep = await t.context.new_page(); watch(rep, '報告')
        await rep.goto(f'{BASE}/teacher/report?room={code}'); await see(rep, '#rep', '前後測'); await shot(rep, '教師報告', True)
        await rep.goto(f'{BASE}/teacher/report?demo=1'); await see(rep, '.demo-banner', '模擬資料')
        await rep.goto(f'{BASE}/teacher/guide'); await see(rep, 'h1', '教師手冊')
        await area(t, '課後整理'); await shot(t, '教師-4課後整理', True)
        for tag, pg in zip(['手機', '桌機', '平板'], S): await no_hscroll(pg, f'{tag}回顧頁')
        # 平板、手機看教師主持台也不橫向捲動
        for w, hgt in ((820, 1180), (390, 844)):
            await t.set_viewport_size({'width': w, 'height': hgt}); await area(t, '帶活動'); await no_hscroll(t, f'主持台 {w}px')
        await shot(t, '教師-手機寬度')
        # 登出後主持台清空
        t.once('dialog', lambda dlg: asyncio.ensure_future(dlg.accept()))
        await t.get_by_role('button', name='登出').click(); await see(t, 'body', '已登出教師身分')
        bt = await t.locator('body').inner_text(); assert code not in bt, bt
        log('後測、回顧、明信片；投影只有彙總不含學生文字；教師報告、模擬資料示範、手冊只在教師端；主持台三種寬度無橫向捲動；登出後畫面清空')
        await br.close()
    if errors:
        print('\n瀏覽器錯誤：'); [print('  ✘', e) for e in errors]; sys.exit(1)
    print(f'\nUI 驗收通過，截圖在 {OUT}')

asyncio.run(main())
