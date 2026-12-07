"""瀏覽器實機驗收（規格第七節第 5 項＋前端版的 1–4 項）。
教師、投影、三位觀光客（手機 390×844、桌機 1280×800、平板 820×1180）
透過真正的 UI 操作走完四站與出口，並截圖。
用法：先 npm start，再 python3 tests/ui_walkthrough.py [網址]
需要：pip install playwright；系統有 Chrome（或執行 playwright install chromium）。
"""
import asyncio, os, re, sys, base64
from playwright.async_api import async_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
OUT = os.environ.get('SHOT_DIR', '/tmp/ui-shots')
os.makedirs(OUT, exist_ok=True)
MORSE = {'.-': 'A', '-...': 'B', '-.-.': 'C', '-..': 'D', '.': 'E', '..-.': 'F', '--.': 'G', '....': 'H', '..': 'I', '.---': 'J', '-.-': 'K', '.-..': 'L', '--': 'M', '-.': 'N', '---': 'O', '.--.': 'P', '--.-': 'Q', '.-.': 'R', '...': 'S', '-': 'T', '..-': 'U', '...-': 'V', '.--': 'W', '-..-': 'X', '-.--': 'Y', '--..': 'Z'}
errors = []
step_no = 0

def log(msg):
    print('  ✔', msg, flush=True)

async def shot(page, name):
    global step_no
    step_no += 1
    await page.screenshot(path=f'{OUT}/{step_no:02d}-{name}.png')

def watch(page, tag):
    page.on('pageerror', lambda e: errors.append((tag, str(e))))
    page.on('console', lambda m: m.type == 'error' and 'favicon' not in m.text and errors.append((tag, m.text)))

async def wait_text(page, sel, pattern, timeout=8000):
    await expect(page.locator(sel).first).to_contain_text(re.compile(pattern), timeout=timeout)

async def teacher_click(t, label_regex):
    await t.get_by_role('button', name=re.compile(label_regex)).first.click()
    await t.wait_for_timeout(250)

async def ensure_sheet(page):
    if await page.locator('#sheet.min').count():
        await page.click('#btn-task')

async def submit_flag(page, s, flag=None):
    if flag is not None:
        await page.fill(f'#flag-{s}', flag)
    await page.click(f'#flag-{s} >> xpath=ancestor::form//button[@type="submit"]')

async def solve_s1(page, _=None):
    bits = [('on' in (await e.get_attribute('class') or '')) for e in await page.locator('.pattern span').all()]
    lamps = page.locator('.lamps .lamp')
    for i, b in enumerate(bits):
        if b: await lamps.nth(i).click()
    await wait_text(page, '.lamps + .feedback', '一樣了')
    total = sum(v for v, b in zip([128, 64, 32, 16, 8, 4, 2, 1], bits) if b)
    await page.fill('#s1-sum', str(total))
    await page.get_by_role('button', name='檢查加總').click()
    await wait_text(page, '#sheet-body', f'亮燈加總是 {total}')
    await page.click(f'.ascii button[aria-label^="{total} 對應"]')
    await page.get_by_role('button', name='把這個字元填進旗子').click()
    return chr(total)

async def solve_s2(page, _=None):
    await page.get_by_role('button', name=re.compile('播放')).click()
    await page.get_by_role('button', name='顯示文字版點線').click()
    txt = await page.locator('.boxcontent').first.text_content()
    code = txt.split('（')[0].replace('·', '.').replace('－', '-').replace(' ', '').strip()
    letter = MORSE[code]
    await page.click(f'.mailbox[aria-label="{letter} 號信箱"]')
    await page.get_by_role('button', name=re.compile('放進解碼機')).click()
    await page.get_by_role('button', name=re.compile('Base64 解碼')).click()
    await wait_text(page, '#s2-b64 ~ div.feedback', '解碼結果')
    await page.get_by_role('button', name='把結果填進旗子').click()
    return letter

async def solve_s3(page, _=None):
    tiles = lambda sel: page.locator(sel).all()
    known = page.locator('.known .cipher-tiles')
    plain = ''.join([await t.text_content() for t in await known.nth(0).locator('span').all()])
    ciph = ''.join([await t.text_content() for t in await known.nth(1).locator('span').all()])
    k = (ord(ciph[0]) - ord(plain[0])) % 26
    await page.fill('#s3-key', str(k))
    await page.get_by_role('button', name='驗證金鑰').click()
    await wait_text(page, '#s3-key >> xpath=ancestor::section//div[contains(@class,"feedback")]', f'金鑰是 {k}')
    secs = page.locator('#sheet-body section')
    cipher = ''.join([await t.text_content() for t in await page.locator('xpath=//section[h3[contains(., "你的檔案櫃密文")]]//div[contains(@class,"cipher-tiles")]/span').all()])
    word = ''.join(chr((ord(c) - 65 - k) % 26 + 65) for c in cipher)
    inputs = page.locator('.letter-inputs input')
    for i, ch in enumerate(word):
        await inputs.nth(i).fill(ch)
    await page.get_by_role('button', name='組成旗子').click()
    return word

async def play_labs(page, s):
    """在導覽階段玩實驗室，驗證「恍然大悟」卡出現。"""
    lab = page.locator('#sheet-body section.lab').first
    if s == 0:
        lamps = lab.locator('.lamp')
        await lamps.nth(1).click(); await lamps.nth(7).click()          # 01000001 = A
        await wait_text(page, '.challenges li[data-id="s1a"]', '64 \\+ 1')
        await lamps.nth(2).click()                                       # 只動 32 那盞 → a
        await wait_text(page, '.challenges li[data-id="s1b"]', '大小寫只差 32')
    if s == 1:
        await lab.get_by_role('button', name='· 點').click()
        await wait_text(page, '.challenges li[data-id="s2a"]', '最常用', timeout=5000)
        await lab.get_by_role('button', name=re.compile('神祕信件')).click()
        await wait_text(page, '.challenges li[data-id="s2d"]', '不是密碼')
    if s == 2:
        await lab.get_by_role('button', name='🔑 25 把鑰匙全試').click()
        await lab.locator('.brute-row', has_text='CAT').click()
        await wait_text(page, '.challenges li[data-id="s3c"]', '暴力破解')
        for _ in range(3): await lab.get_by_role('button', name='金鑰加一').click()
        await wait_text(page, '.challenges li[data-id="s3a"]', 'URVH')
    if s == 3:
        cv = lab.locator('canvas.flash-canvas')
        await cv.scroll_into_view_if_needed()
        await page.wait_for_timeout(500)
        box = await cv.bounding_box()
        await page.mouse.move(box['x'] + box['width'] * 328 / 640, box['y'] + box['height'] * 34 / 480)
        await wait_text(page, '.challenges li[data-id="s4a"]', '看右下角')
        await page.wait_for_timeout(300)
        await cv.screenshot(path=f'{OUT}/實驗室-手電筒.png')
    await page.wait_for_timeout(300)

async def solve_s4(page, visual_shot=None):
    await page.wait_for_function('() => { const c = document.querySelector(".viewer canvas"); return c && c.getContext("2d").getImageData(380,300,1,1).data[3] > 0; }')
    if visual_shot:
        zoom = page.locator('input[id^="zoom"]').first
        await page.get_by_role('button', name='看右下角').click()
        con = page.locator('input[id^="contrast"]').first
        await con.focus()
        for _ in range(20): await page.keyboard.press('ArrowRight')
        await page.locator('.viewer:not(.flash)').scroll_into_view_if_needed()
        await page.wait_for_timeout(300)
        await page.locator('.viewer:not(.flash)').screenshot(path=f'{OUT}/{visual_shot}')
    # 等效文字探索介面
    await page.locator('details summary').filter(has_text='文字探索').first.click()
    await page.select_option('select[id="ex-region"]', 'bottom-right')
    await page.select_option('select[id="ex-zoom"]', '3')
    await page.select_option('select[id="ex-con"]', '15')
    await page.get_by_role('button', name='檢查', exact=True).click()
    await wait_text(page, 'details .feedback', '確認碼')
    txt = await page.locator('details .feedback').first.text_content()
    code = re.search(r'確認碼 ([A-Z0-9]+)', txt).group(1)
    await page.fill('#flag-3', f'flag{{v2-{code.lower()}}}')
    return code

SOLVERS = [solve_s1, solve_s2, solve_s3, solve_s4]

async def main():
    async with async_playwright() as p:
        exe = '/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None
        browser = await p.chromium.launch(executable_path=exe)
        T = await (await browser.new_context(viewport={'width': 1280, 'height': 860})).new_page(); watch(T, '教師')
        await T.goto(BASE + '/')
        await T.click('#create'); await T.wait_for_url('**/teacher.html*')
        await T.wait_for_selector('#t-code')
        code = (await T.text_content('#t-code')).strip()
        print(f'房間 {code}')
        P = await (await browser.new_context(viewport={'width': 1920, 'height': 1080})).new_page(); watch(P, '投影')
        await P.goto(f'{BASE}/projector.html?room={code}')

        specs = [('手機', dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2), '小藍'),
                 ('桌機', dict(viewport={'width': 1280, 'height': 800}), '阿杰'),
                 ('平板', dict(viewport={'width': 820, 'height': 1180}, has_touch=True), '美美')]
        S = []
        for tag, opts, nick in specs:
            ctx = await browser.new_context(**opts)
            pg = await ctx.new_page(); watch(pg, tag)
            await pg.goto(f'{BASE}/?room={code}')
            await pg.fill('#nick', nick)
            await pg.locator('.swatches[data-part="body"] .swatch').nth(len(S) + 1).click()
            await pg.click('#join button[type=submit]')
            await pg.wait_for_url('**/play.html*')
            await wait_text(pg, '#hud-conn', '已連線')
            S.append((tag, pg))
        await wait_text(T, '#t-prog', '3／3')
        log('教師開房，三個獨立瀏覽器工作階段加入（手機、桌機、平板）')

        # 集合：投票＋暖身旗
        m = S[0][1]
        await m.get_by_role('button', name='先查證').click()
        await m.fill('#warm', 'flag{go}'); await m.get_by_role('button', name='交暖身旗').click()
        await wait_text(m, '#warm >> xpath=ancestor::form//div[contains(@class,"feedback")]', '暖身旗正確')
        await S[1][1].get_by_role('button', name='會回覆').click()
        await m.click('#btn-min')  # 收起任務卡看地圖
        await m.get_by_role('button', name=re.compile('跟上導覽員')).click()
        await m.wait_for_timeout(900)
        await shot(m, '手機-集合廣場地圖')
        await m.click('#btn-task')
        await shot(m, '手機-集合任務卡')
        await wait_text(P, '#p-panel', '會回覆')
        await shot(P, '投影-集合')
        log('暖身投票與 FLAG{GO}（投影只顯示彙總）')

        await teacher_click(T, '開始導覽')
        for s in range(4):
            # 導覽：逐步示範
            await T.wait_for_selector('#t-steps button')
            n = await T.locator('#t-steps button').count()
            for i in range(n):
                await T.locator('#t-steps button').nth(i).click(); await T.wait_for_timeout(150)
            await wait_text(P, '.demo .steps .cur', f'^{n}\\.')
            await play_labs(S[0][1], s)
            await shot(S[0][1], f'手機-第{s+1}站實驗室')
            await P.wait_for_timeout(400)
            await shot(P, f'投影-第{s+1}站示範')
            if s == 0:
                await shot(m, '手機-第1站導覽同步')
                await shot(T, '教師-第1站導覽')
            await teacher_click(T, '開始實作')
            for tag, pg in S:
                await wait_text(pg, '#sheet-title', ['第一站', '第二站', '第三站', '第四站'][s])
                await ensure_sheet(pg)
            # 錯誤提交與提示
            tag0, p0 = S[0]
            await p0.get_by_role('button', name=re.compile('需要提示')).click()
            await wait_text(p0, '.hint-list', '.')
            await submit_flag(p0, s, 'FLAG{WRONG}')
            await wait_text(p0, f'#flag-{s} >> xpath=ancestor::form//div[contains(@class,"feedback")]', '還差一步')
            # 前兩人交對 → 仍鎖門
            for i, (tag, pg) in enumerate(S[:2]):
                ans = await SOLVERS[s](pg, f'第4站-{tag}-高對比.png' if s == 3 else None)
                if i == 0:
                    await shot(pg, f'手機-第{s+1}站工具')
                await submit_flag(pg, s)
                await wait_text(pg, f'#flag-{s} >> xpath=ancestor::form//div[contains(@class,"feedback")]', '答對')
            # 重複提交
            await submit_flag(S[0][1], s)
            await wait_text(P, '#p-prog', '2／3')
            assert '鎖' in (await T.text_content('#t-door')), '前兩人交對仍應鎖門'
            if s == 1: await shot(S[0][1], '手機-第2站交對與小導遊卡')
            if s == 3: await shot(S[1][1], '桌機-第4站')
            await shot(T, f'教師-第{s+1}站實作中')
            # 第一站中途重新整理：領回原題與草稿
            if s == 0:
                tag2, p2 = S[2]
                pat_before = await p2.locator('.pattern').get_attribute('aria-label')
                await p2.locator('.lamps .lamp').nth(1).click()
                await p2.reload(); await wait_text(p2, '#hud-conn', '已連線'); await ensure_sheet(p2)
                assert pat_before == await p2.locator('.pattern').get_attribute('aria-label'), '重新整理後題目應相同'
                assert await p2.locator('.lamps .lamp').nth(1).get_attribute('aria-pressed') == 'true', '應保留輸入'
                await p2.locator('.lamps .lamp').nth(1).click()
                log('平板重新整理：領回同一題、保留已調整的燈')
            # 最後一人 → 同步開門
            await SOLVERS[s](S[2][1])
            await submit_flag(S[2][1], s)
            for tag, pg in S:
                await wait_text(pg, '#hud-phase', '已開門')
            await wait_text(P, '#p-prog', '3／3')
            await P.wait_for_timeout(700)
            await shot(P, f'投影-第{s+1}站開門')
            log(f'第{s+1}站：UI 解題，2/3 鎖門、3/3 三台裝置同步開門')
            await teacher_click(T, '帶隊前往')

        # 出口
        for tag, pg in S:
            await wait_text(pg, '#sheet-title', '城市出口'); await ensure_sheet(pg)
        await shot(m, '手機-出口預覽V1')
        fb = '#sheet-body .feedback'
        await m.get_by_role('button', name='把 V1 裁切後發佈').click()
        await wait_text(m, fb, '裁切移除了背景，但核准紀錄對應的是 V2')
        await m.get_by_role('button', name='照原排程發佈 V1').click()
        await wait_text(m, fb, '可以回到證據')
        await m.get_by_role('button', name=re.compile('回看藝廊證據')).click()
        await m.get_by_role('button', name='撤下 V1，改發核准的 V2').click()
        await wait_text(m, '#sheet-body', '發佈前檢查 V2')
        await m.get_by_role('button', name='送出模擬發文').click()
        await wait_text(m, fb, '都要檢查')
        for cb in await m.locator('#sheet-body input[type=checkbox]').all(): await cb.check()
        await m.get_by_role('button', name='送出模擬發文').click()
        await wait_text(m, '#sheet-body', '還記得開場那則私訊')
        await m.get_by_role('button', name=re.compile('先請對方說出我的全名')).click()
        await wait_text(m, fb, '仍不足以證明身分')
        await m.get_by_role('button', name=re.compile('保留登入驗證碼')).click()
        await wait_text(m, '#sheet-body', '領取明信片')
        await m.wait_for_timeout(500)
        await shot(m, '手機-明信片')
        await m.locator('.postcard canvas').screenshot(path=f'{OUT}/明信片.png')
        log('出口：裁切／保留 V1 可重選、需檢查背景與反光、驗證碼選項可修正、明信片與靜思語')
        for tag, pg in S[1:]:
            await pg.get_by_role('button', name='撤下 V1，改發核准的 V2').click()
            await wait_text(pg, '#sheet-body', '發佈前檢查')
            for cb in await pg.locator('#sheet-body input[type=checkbox]').all(): await cb.check()
            await pg.get_by_role('button', name='送出模擬發文').click()
            await wait_text(pg, '#sheet-body', '還記得開場')
            await pg.get_by_role('button', name=re.compile('保留登入驗證碼')).click()
            await wait_text(pg, '#sheet-body', '領取明信片')
        await wait_text(P, '#p-prog', '3／3 位領到明信片')
        await shot(P, '投影-出口彙總')
        await shot(T, '教師-出口')
        T.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await teacher_click(T, '結束課程')
        await wait_text(P, '#p-phase', '課程結束')
        log('教師結束課程，投影顯示開場投票與出口首次選擇彙總')
        await browser.close()

    if errors:
        print('\n瀏覽器錯誤：'); [print('  ✘', e) for e in errors]; sys.exit(1)
    print(f'\nUI 驗收通過，截圖在 {OUT}')

asyncio.run(main())
