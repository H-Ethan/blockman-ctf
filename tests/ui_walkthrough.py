"""瀏覽器實機驗收：教師（獨立入口）＋投影＋三位玩家（手機 390、桌機 1280、平板 820），用真正的 UI 走完四關與出口。
檢查：小遊戲（一般／慢速／輔助）、個人卡、拖放與點選放置、黑板錯位提示、說出依據、開門動畫、手機「我的卡片／共用黑板」切換、無橫向捲動。
用法：先 npm start，再 python3 tests/ui_walkthrough.py [網址]；截圖存在 SHOT_DIR（預設 /tmp/ui4）。
"""
import asyncio, os, re, sys
from playwright.async_api import async_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
OUT = os.environ.get('SHOT_DIR', '/tmp/ui4'); os.makedirs(OUT, exist_ok=True)
errors, n = [], [0]
def log(m): print('  ✔', m, flush=True)
async def shot(pg, name, full=False): n[0] += 1; await pg.screenshot(path=f'{OUT}/{n[0]:02d}-{name}.png', full_page=full)
def watch(pg, tag):
    pg.on('pageerror', lambda e: errors.append((tag, str(e))))
    pg.on('console', lambda m: m.type == 'error' and not re.search(r'favicon|status of (4\d\d)', m.text) and errors.append((tag, m.text)))
async def see(pg, sel, pat, t=10000): await expect(pg.locator(sel).first).to_contain_text(re.compile(pat), timeout=t)
async def no_hscroll(pg, where):
    w = await pg.evaluate('() => [document.documentElement.scrollWidth, innerWidth]'); assert w[0] <= w[1] + 1, f'{where} 橫向捲動 {w}'
async def T(t, label, confirm=False):
    h = lambda d: asyncio.ensure_future(d.accept())
    if confirm: t.once('dialog', h)
    await t.get_by_role('button', name=re.compile(label)).first.click(); await t.wait_for_timeout(400)
    if confirm: t.remove_listener('dialog', h)
async def dismiss_door(pg):
    try: await pg.locator('.door-open').click(timeout=2500)
    except Exception: pass
async def pane(pg, name):  # 手機：切換「我的卡片／共用黑板」
    if await pg.locator('.dock').is_visible(): await pg.locator('.dock button', has_text=name).click(); await pg.wait_for_timeout(150)

async def play_mini(pg, game, mode):
    await pane(pg, '我的卡片')
    await see(pg, '.mini-head', '開鎖裝置')
    if mode != 'normal': await pg.locator('.mini .seg button', has_text={'slow': '慢速', 'assist': '輔助'}[mode]).click()
    await pg.get_by_role('button', name='開始（領卡）').click(); await pg.wait_for_timeout(200)
    if game == 'tiles':
        if mode == 'assist':
            await pg.wait_for_timeout(3200)
            for k in '123': await pg.locator('.tile', has_text=k).first.click(); await pg.wait_for_timeout(120)
        else:
            order = None
            for _ in range(80):
                lit = await pg.evaluate("() => [...document.querySelectorAll('.tile')].map((t,i)=>[i,t.textContent]).filter(x=>x[1])")
                if len(lit) == 3: order = [i for i, _ in sorted(lit, key=lambda x: x[1])]; break
                await pg.wait_for_timeout(100)
            await see(pg, '.mini-say', '換你')
            for i in order: await pg.locator('.tile').nth(i).click(); await pg.wait_for_timeout(120)
    elif game == 'rope':
        for _ in range(500):
            if await pg.locator('.beat.go').count():
                await pg.locator('.mg-jump').click(); await pg.wait_for_timeout(500)
                if await pg.locator('.mg-count', has_text='3／3').count(): break
            await pg.wait_for_timeout(40)
    elif game == 'orbs':
        for _ in range(3): await pg.locator('.orb:not(.pop)').first.click(force=True); await pg.wait_for_timeout(450)
    elif game == 'pattern':
        for _ in range(2):
            target = (await pg.locator('.mg-target small').text_content()).strip()
            await pg.locator(f'.pat-btn[aria-label$="{target}"]').first.click(); await pg.wait_for_timeout(250)
    await see(pg, '.id-card', '要查什麼', 8000)

PAGES = {}
async def main():
  try:
    await run()
  except Exception:
    for k, pg in PAGES.items():
      try: await pg.screenshot(path=f'{OUT}/失敗-{k}.png', full_page=True)
      except Exception: pass
    raise
async def run():
    if True:
        p = await async_playwright().start()
        exe = '/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None
        br = await p.chromium.launch(executable_path=exe)
        tctx = await br.new_context(viewport={'width': 1440, 'height': 900})
        t = await tctx.new_page(); watch(t, '教師')
        await t.goto(BASE + '/teacher'); await see(t, 'h1', '教師專用入口')
        await t.get_by_role('button', name='建立正式房間').click(); await t.wait_for_url('**/teacher?room=*')
        code = (await t.locator('.t-code').first.text_content()).strip(); print('房間', code); assert 'token' not in t.url
        await shot(t, '教師-開始上課')
        pj = await tctx.new_page(); await pj.set_viewport_size({'width': 1920, 'height': 1080}); watch(pj, '投影')
        await pj.goto(f'{BASE}/teacher/projector?room={code}')
        specs = [('手機', dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2), '小藍'),
                 ('桌機', dict(viewport={'width': 1280, 'height': 860}), '阿杰'), ('平板', dict(viewport={'width': 820, 'height': 1180}, has_touch=True), '美美')]
        S = []
        for tag, opt, nick in specs:
            pg = await (await br.new_context(**opt)).new_page(); watch(pg, tag)
            await pg.goto(BASE + '/'); body = await pg.locator('body').inner_text()
            assert '手冊' not in body and '報告' not in body
            await no_hscroll(pg, tag + '首頁'); await shot(pg, tag + '-首頁')
            await pg.fill('#code', code); await pg.fill('#nick', nick); await pg.get_by_role('button', name='進入控制室').click()
            await pg.wait_for_url('**/play?room=*'); S.append(pg); PAGES[tag] = pg
        m, d, tb = S
        for u in ['/teacher/report?room=' + code, '/teacher/guide', '/teacher/projector?room=' + code]:
            await m.goto(BASE + u); await see(m, 'body', '此頁提供教師使用')
        await m.goto(f'{BASE}/play?room={code}')
        log('學生首頁沒有教師內容；學生開教師頁面被擋')

        await see(m, '.avatar-maker h2', '先做你的色塊人')
        await m.get_by_role('radio', name='粉', exact=True).click(); await m.get_by_role('radio', name='紫', exact=True).click(); await m.get_by_role('radio', name='磚紅').click()
        await m.get_by_role('button', name='完成，加入小隊').click()
        for pg in (d, tb): await pg.get_by_role('button', name='使用預設角色').click()
        await see(m, '.team-board', '小藍'); await see(m, '.team-board', '3 號')
        await m.get_by_role('button', name=re.compile('下一句')).click()
        await shot(m, '手機-集合', True); await no_hscroll(m, '手機集合')
        nums = {}
        for pg, nick in zip(S, ['小藍', '阿杰', '美美']): nums[nick] = int(re.search(r'你是 (\d) 號', await pg.locator('#hud-team').text_content()).group(1))
        assert nums == {'小藍': 1, '阿杰': 2, '美美': 3}, nums
        log('做色塊人（自訂或預設）；隊伍顯示色塊人、暱稱、依加入順序的編號 1–3')

        # ── 第 1 關 ──
        await t.locator('.t-navbtn', has_text='帶關卡').click()
        await T(t, '帶隊前往第 1 關'); await see(d, '.door-plate', '第 1 關')
        for i in range(3): await t.locator('.t-demo button', has_text=f'{i+1}.').click(); await t.wait_for_timeout(150)
        await see(d, '.demo-vis', 'OK'); await shot(d, '桌機-第1關示範'); await shot(pj, '投影-第1關示範')
        await see(t, '.t-lines', '口令被拆成幾份'); await shot(t, '教師-帶關卡', True)
        await T(t, '開放小遊戲')
        await see(m, '.now', '踏亮地板格'); await shot(m, '手機-小遊戲')
        await play_mini(d, 'tiles', 'normal'); await play_mini(m, 'tiles', 'assist'); await play_mini(tb, 'tiles', 'slow')
        await see(d, '.id-card', 'e0hFTA=='); await see(m, '.id-card', 'Q1RG'); await see(tb, '.id-card', 'TE99')
        assert 'Q1RG' not in await d.locator('body').inner_text()
        await shot(d, '桌機-領到卡片')
        src, dst = d.locator('.chip-card').first, d.locator('.decoder').first
        await src.scroll_into_view_if_needed(); sb, db = await src.bounding_box(), await dst.bounding_box()
        await d.mouse.move(sb['x'] + 10, sb['y'] + 10); await d.mouse.down(); await d.mouse.move(db['x'] + 40, db['y'] + 20, steps=10); await d.mouse.up()
        await see(d, '.decoder', 'e0hFTA=='); await d.get_by_role('button', name='解碼', exact=True).click(); await see(d, '.chip-out', '{HEL')
        for pg in (m, tb): await pg.get_by_role('button', name=re.compile('不用拖曳')).click(); await pg.get_by_role('button', name='解碼', exact=True).click()
        await m.locator('.chip-out').click(); await pane(m, '共用黑板'); await m.locator('.slot').nth(1).click(); await m.wait_for_timeout(400)
        await see(m, '.slot.mine', '看看卡片編號'); await shot(m, '手機-放錯格子', True)
        await d.get_by_role('button', name='放到黑板第 2 格').click()
        await pane(m, '我的卡片'); await m.get_by_role('button', name='放到黑板第 1 格').click()
        await tb.get_by_role('button', name='放到黑板第 3 格').click()
        await see(d, '.band', '全部符合')
        assert (await d.locator('.reveal').get_attribute('aria-label')).endswith('CTF{HELLO}')
        await shot(d, '桌機-黑板拼出', True)
        await m.get_by_role('button', name='看起來像，就猜了').click(); await m.get_by_role('button', name='送出', exact=True).click(); await see(m, '.basis .feedback', '想一想')
        for pg in S: await pg.get_by_role('button', name=re.compile('Base64 解碼器（照公開規則')).click(); await pg.get_by_role('button', name='送出', exact=True).click()
        await see(d, '.door-open', '打開了', 6000); await shot(d, '桌機-開門動畫'); await dismiss_door(d)
        for pg in (m, tb): await dismiss_door(pg)
        await see(d, '.opened', '並沒有把內容加密'); await see(d, '#hud-doors .dm.open', '1')
        log('第 1 關：三種小遊戲模式都能領卡；桌機真拖曳進解碼器；手機錯放出現「看看卡片編號」，放回自己的格子即修正；拼出 CTF{HELLO}；猜測依據被追問；全隊同步開門')

        # ── 第 2 關 ──
        await T(t, '帶隊前往第 2 關'); await T(t, '開放小遊戲')
        await play_mini(d, 'rope', 'normal'); await play_mini(m, 'rope', 'assist'); await play_mini(tb, 'rope', 'slow')
        for pg, bits, ch in ((m, '01001101', 'M'), (d, '01000001', 'A'), (tb, '01010000', 'P')):
            lamps = pg.locator('.lamp')
            for i, b in enumerate(bits):
                if b == '1': await lamps.nth(i).click(); await pg.wait_for_timeout(60)
            await pg.get_by_role('button', name='核對燈板').click(); await see(pg, '.tool', '燈板和卡片一致')
            vals = [v for v, b in zip([128, 64, 32, 16, 8, 4, 2, 1], bits) if b == '1']
            if pg is m:
                await pg.get_by_role('button', name=f'＋{vals[0]}').click(); await pg.get_by_role('button', name='送出總和').click(); await see(pg, '.tool .feedback.no', '位值')
                for v in vals[1:]: await pg.get_by_role('button', name=f'＋{v}').click()
            else:
                for v in vals: await pg.get_by_role('button', name=f'＋{v}').click()
            await pg.get_by_role('button', name='送出總和').click(); await see(pg, '.tool', f'代表數字 {ord(ch)}')
            await pg.get_by_role('button', name=f'{ord(ch)} 對應 {ch}').click()
            if pg is m: await shot(m, '手機-二進位', True)
            await pg.get_by_role('button', name=re.compile('放到黑板第')).click(); await pg.wait_for_timeout(250)
        await pane(d, '共用黑板'); await see(d, '.band', '全部符合')
        for pg in S: await pane(pg, '我的卡片'); await pg.get_by_role('button', name=re.compile('亮燈的位值加總')).click(); await pg.get_by_role('button', name='送出', exact=True).click()
        await see(d, '.opened', 'ASCII'); [await dismiss_door(pg) for pg in S]
        log('第 2 關：逐位點亮燈板、位值加總（漏加會提示）、ASCII 查表、拼出 MAP')

        # ── 第 3 關 ──
        await T(t, '帶隊前往第 3 關'); await T(t, '開放小遊戲')
        await play_mini(d, 'orbs', 'normal'); await play_mini(m, 'orbs', 'assist'); await play_mini(tb, 'orbs', 'slow')
        await tb.get_by_role('button', name='▶ 慢速播放').click()
        for pg, word in ((m, 'T'), (d, 'H'), (tb, 'REE')):
            for ch in word: await pg.locator('.mt', has=pg.locator('b', has_text=re.compile(f'^{ch}$'))).first.click(); await pg.wait_for_timeout(80)
            await pg.get_by_role('button', name=re.compile('放到黑板第')).first.click(); await pg.wait_for_timeout(250)
        await see(tb, '.tool-wrap h3', '字母輪', 8000)
        await shot(tb, '平板-摩斯完成', True)
        for pg, cipher in ((m, 'R'), (d, 'S'), (tb, 'HQ')):
            for _ in range(3): await pg.get_by_role('button', name='◀ 往回轉 1 格').click()
            for ch in cipher: await pg.locator('.tool button', has_text=re.compile(f'^{ch} → ')).first.click(); await pg.wait_for_timeout(80)
            await pg.get_by_role('button', name=re.compile('放到黑板第')).first.click(); await pg.wait_for_timeout(250)
        await see(d, '.conds li.ok >> nth=1', '黑板')
        for pg in S: await pg.get_by_role('button', name=re.compile('摩斯表把長短')).click(); await pg.get_by_role('button', name='送出', exact=True).click()
        await see(d, '.opened', '摩斯碼和凱薩密碼'); [await dismiss_door(pg) for pg in S]
        log('第 3 關：慢速播放燈號、查摩斯表組出 THREE；字母輪往回 3 格解出 OPEN；兩區黑板分開')

        # ── 第 4 關 ──
        await T(t, '帶隊前往第 4 關')
        await t.locator('.t-demo button', has_text='3.').click(); await see(d, '.demo', '練習圖'); await d.wait_for_timeout(600); await shot(d, '桌機-隱寫示範')
        await T(t, '開放小遊戲')
        await play_mini(d, 'pattern', 'normal'); await play_mini(m, 'pattern', 'assist'); await play_mini(tb, 'pattern', 'slow')
        for pg, reg, ch, word in ((d, '中央畫框', '綠色通道', 'SOURCE'), (tb, '右下區域', '藍色通道', 'FIRST')):
            await pg.locator('.reg-grid button', has_text=reg).click(); await pg.locator('.tool .seg button', has_text=ch).click()
            await pg.locator('#contrast').fill('30'); await pg.wait_for_timeout(600)
            await pg.locator('.viewer').screenshot(path=f'{OUT}/海報-{word}.png')
            await pg.locator('input[aria-label="看到的字"]').fill(word); await pg.get_by_role('button', name='做成結果晶片').click()
            await pg.get_by_role('button', name=re.compile('放到黑板第')).click(); await pg.wait_for_timeout(250)
        await m.locator('summary', has_text='文字探索模式').click()
        await m.select_option('select[aria-label="區域"]', 'tl'); await m.select_option('select[aria-label="通道"]', 'R'); await m.select_option('select[aria-label="對比"]', '20')
        await m.get_by_role('button', name='讀取這個區域').click(); await see(m, '.readout', 'C H E C K')
        await shot(m, '手機-文字探索', True)
        await m.locator('input[aria-label="看到的字"]').fill('CHECK'); await m.get_by_role('button', name='做成結果晶片').click(); await m.get_by_role('button', name=re.compile('放到黑板第')).click()
        await see(d, '.publish', '核准版本 V2')
        for pg in S: await pane(pg, '我的卡片'); await pg.get_by_role('button', name=re.compile('切換卡片指定的顏色通道')).click(); await pg.get_by_role('button', name='送出', exact=True).click()
        await d.locator('.pubbox', has_text='移出區').locator('.ver-V2').click(); await d.locator('.pubbox', has_text='發布框').click()
        await d.locator('.pubbox', has_text='發布框').locator('.ver-V1').click(); await d.locator('.pubbox', has_text='移出區').click()
        await d.get_by_role('radio', name=re.compile('公布名字')).click(); await d.get_by_role('button', name='送出發布設定').click()
        await see(d, '.publish .feedback.no', '不能證明是誰修改排程'); await shot(d, '桌機-發布排程', True)
        await d.get_by_role('radio', name='先向作者確認再發布').click(); await d.get_by_role('button', name='送出發布設定').click()
        log('第 4 關：海報檢視器選區域＋通道＋對比讀出藏字；手機用文字探索模式讀出同一內容；指認修改者被提醒；修正發布排程')

        for pg in S: await dismiss_door(pg)
        await see(m, '.badge-card', '密室調查員卡'); await see(m, '.badge-card', 'Q1RG')
        await shot(m, '手機-調查員卡', True)
        await m.locator('textarea').nth(0).fill('黑板編號提醒我放對位置'); await m.locator('textarea').nth(2).fill('先從原本存的官網或電話查證')
        await m.get_by_role('button', name='送出', exact=True).click(); await see(m, '.exit', '謝謝你的回饋')
        await d.locator('textarea').nth(1).fill('字母輪方向'); await d.locator('label.check input').check(); await d.get_by_role('button', name='送出', exact=True).click()
        await tb.get_by_role('button', name='略過').click()
        await pj.wait_for_timeout(500); pjt = await pj.locator('body').inner_text(); await shot(pj, '投影-逃出')
        for sec in ['Q1RG', 'CTF{HELLO}', '字母輪方向', '小藍']: assert sec not in pjt, '投影外洩 ' + sec
        rep = await tctx.new_page(); watch(rep, '報告')
        await rep.goto(f'{BASE}/teacher/report?room={code}'); await see(rep, '#rep', '各關中間步驟'); await see(rep, '#rep', '追問')
        await rep.get_by_role('button', name='顯示學生文字').click(); await see(rep, '#rep', '先從原本存的官網'); await see(rep, '#rep', '字母輪方向')
        await shot(rep, '教師-學習報告', True)
        await rep.goto(f'{BASE}/teacher/report?demo=1'); await see(rep, '.demo-banner', '模擬資料')
        await rep.goto(f'{BASE}/teacher/guide'); await see(rep, 'h1', '教師手冊'); await shot(rep, '教師-手冊')
        await t.locator('.t-navbtn', has_text='看學習情形').click(); await see(t, '.t-main', '中間步驟通過情形'); await shot(t, '教師-看學習情形', True)
        for tag, pg in zip(['手機', '桌機', '平板'], S): await no_hscroll(pg, tag + '出口')
        for w, hh in ((820, 1180), (390, 844)):
            await t.set_viewport_size({'width': w, 'height': hh}); await t.locator('.t-navbtn', has_text='帶關卡').click(); await no_hscroll(t, f'主持台 {w}')
        t.once('dialog', lambda dl: asyncio.ensure_future(dl.accept()))
        await t.get_by_role('button', name='登出').click(); await see(t, 'body', '已登出教師身分')
        log('出口：調查員卡摘要自己的解碼；回饋可具名、匿名或略過；投影不外洩；報告顯示步驟、追問與回饋；手冊與模擬報告只在教師端；登出清空')
        await br.close()
    if errors:
        print('\n瀏覽器錯誤：'); [print('  ✘', e) for e in errors]; sys.exit(1)
    print(f'\nUI 驗收通過，截圖在 {OUT}')

asyncio.run(main())
