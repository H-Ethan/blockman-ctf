"""產生第四站與出口用的圖片素材。
用法：python3 assets-src/make_images.py   （需 Pillow 與 Noto Sans CJK 字型）
- private-assets/<ID>-record.png  核准紀錄畫框照（線索以低對比寫入畫框像素）
- private-assets/<ID>-v1.png      原排程 V1（背景鏡面有虛構預約資訊）
- private-assets/<ID>-v2.png      核准的 V2（乾淨背景）
- public/assets/practice.png     示範用練習畫框（藏「看右下角」）
private-assets 只經後端授權 API 發給被分配到該作品的觀光客。
"""
import zlib, json, math, os, random, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PRIV = os.path.join(ROOT, 'private-assets')
PUB = os.path.join(ROOT, 'public', 'assets')
os.makedirs(PRIV, exist_ok=True)
os.makedirs(PUB, exist_ok=True)

arts = json.loads(subprocess.check_output(
    ['node', '-e', "process.stdout.write(JSON.stringify(require('./server/content.js').VARIANTS))"], cwd=ROOT))
PALETTES = [['#7b5ea7', '#f2c6de', '#3d2b56'], ['#f29b30', '#ffe08a', '#7a4b12'], ['#8f9aa6', '#dfe6ee', '#3b4450'], ['#d9534f', '#f7d1cd', '#5b2220'],
            ['#e7b98f', '#fff1e2', '#7a5332'], ['#9fb7e0', '#eef3fb', '#3c4f73'], ['#4f8f5b', '#d5eed9', '#1f3d25'], ['#2c4a8a', '#cdd8f0', '#111d38'],
            ['#e0568f', '#fbd3e3', '#5c1736'], ['#b88a2e', '#f6e7bf', '#4a3610']]
STYLES = ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8', 'W9', 'W10']

def find_font(bold=True):
    cands = ['/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
             '/usr/share/fonts/opentype/noto/NotoSansCJK-Black.ttc',
             '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc']
    for p in cands:
        if os.path.exists(p):
            for idx in range(10):
                try:
                    f = ImageFont.truetype(p, 20, index=idx)
                    if 'TC' in ' '.join(f.getname()):
                        return p, idx
                except Exception:
                    break
    sys.exit('找不到 Noto Sans CJK TC 字型')

FONT_PATH, FONT_IDX = find_font()
def font(size):
    return ImageFont.truetype(FONT_PATH, size, index=FONT_IDX)

def hexrgb(h):
    h = h.lstrip('#'); return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))

PIVOT = 124  # 前端對比工具以此為中心放大差異

def draw_portrait(img, box, pal, art_id, seed):
    """畫一個色塊人造型作品（頭、髮、妝、身體）。"""
    rnd = random.Random(seed)
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    main, light, dark = (hexrgb(c) for c in pal)
    cx = x0 + w // 2
    # 身體
    bw, bh = int(w * 0.46), int(h * 0.30)
    d.rounded_rectangle([cx - bw // 2, y1 - bh, cx + bw // 2, y1 + 20], 18, fill=dark)
    d.rectangle([cx - bw // 2 + 18, y1 - bh + 10, cx + bw // 2 - 18, y1 - bh + 22], fill=light)
    # 脖子
    d.rectangle([cx - 22, y1 - bh - 26, cx + 22, y1 - bh + 4], fill=(240, 205, 175))
    # 頭
    hs = int(min(w, h) * 0.46)
    hx0, hy0 = cx - hs // 2, y1 - bh - 26 - hs
    d.rounded_rectangle([hx0, hy0, hx0 + hs, hy0 + hs], 22, fill=(246, 214, 186))
    # 髮型（依作品不同）
    style = art_id
    if style in ('W4', 'W7'):  # 編髮
        for i in range(7):
            yy = hy0 + 10 + i * 24
            d.ellipse([hx0 - 30, yy, hx0 + 6, yy + 28], fill=main)
            d.ellipse([hx0 + hs - 6, yy, hx0 + hs + 30, yy + 28], fill=main)
        d.rounded_rectangle([hx0 - 8, hy0 - 26, hx0 + hs + 8, hy0 + 34], 20, fill=main)
    elif style in ('W2', 'W5'):  # 包頭
        d.ellipse([cx - 46, hy0 - 70, cx + 46, hy0 + 6], fill=main)
        d.rounded_rectangle([hx0 - 6, hy0 - 18, hx0 + hs + 6, hy0 + 28], 18, fill=main)
    else:  # 短髮
        d.rounded_rectangle([hx0 - 10, hy0 - 24, hx0 + hs + 10, hy0 + 40], 22, fill=main)
        d.rectangle([hx0 - 10, hy0 + 20, hx0 + 14, hy0 + hs - 30], fill=main)
        d.rectangle([hx0 + hs - 14, hy0 + 20, hx0 + hs + 10, hy0 + hs - 30], fill=main)
    # 眼妝
    ey = hy0 + int(hs * 0.48)
    for ex in (cx - hs // 4, cx + hs // 4):
        d.ellipse([ex - 26, ey - 22, ex + 26, ey + 8], fill=main)
        d.ellipse([ex - 14, ey - 10, ex + 14, ey + 10], fill=(255, 255, 255))
        d.ellipse([ex - 7, ey - 7, ex + 7, ey + 7], fill=(40, 30, 40))
    # 腮紅、唇
    by = hy0 + int(hs * 0.68)
    d.ellipse([cx - hs // 2 + 14, by - 10, cx - hs // 2 + 50, by + 12], fill=light)
    d.ellipse([cx + hs // 2 - 50, by - 10, cx + hs // 2 - 14, by + 12], fill=light)
    d.rounded_rectangle([cx - 22, hy0 + int(hs * 0.78), cx + 22, hy0 + int(hs * 0.78) + 12], 6, fill=dark)
    # 小亮片
    for _ in range(14):
        sx = rnd.randint(hx0 - 20, hx0 + hs + 20); sy = rnd.randint(hy0 - 30, hy0 + hs)
        d.ellipse([sx - 3, sy - 3, sx + 3, sy + 3], fill=light)

def studio_bg(img, box, pal, mirror_text=None):
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    main, light, dark = (hexrgb(c) for c in pal)
    # 柔和漸層背景
    for y in range(y0, y1):
        t = (y - y0) / max(1, (y1 - y0))
        c = tuple(int(light[i] * (1 - t) + 236 * t) for i in range(3))
        d.line([x0, y, x1, y], fill=c)
    # 地板
    d.rectangle([x0, y1 - 60, x1, y1], fill=(220, 212, 204))
    if mirror_text:
        # 背景化妝鏡，鏡面反射出虛構預約單
        mx0, my0, mx1, my1 = x1 - 210, y0 + 40, x1 - 30, y0 + 290
        d.rounded_rectangle([mx0 - 10, my0 - 10, mx1 + 10, my1 + 10], 26, fill=(196, 168, 110))
        d.rounded_rectangle([mx0, my0, mx1, my1], 20, fill=(214, 230, 238))
        for i in range(5):
            d.line([mx0 + 20 + i * 30, my0 + 10, mx0 + 60 + i * 30, my1 - 10], fill=(232, 242, 247), width=6)
        # 預約單（鏡像文字，模擬反射）
        card = Image.new('RGBA', (150, 118), (255, 255, 255, 235))
        cd = ImageDraw.Draw(card)
        f = font(15)
        yy = 6
        for line in mirror_text:
            cd.text((8, yy), line, font=f, fill=(60, 60, 70)); yy += 21
        card = card.transpose(Image.FLIP_LEFT_RIGHT)
        img.paste(card, (mx0 + 16, my0 + 96), card)
    else:
        # 素面背景：幾片圓點裝飾
        for i in range(6):
            r = 14 + i * 3
            cx = x0 + 60 + i * 95; cy = y0 + 50 + (i % 2) * 40
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=tuple(min(255, v + 18) for v in light))

def version_tag(img, text):
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([14, 14, 84, 52], 10, fill=(255, 255, 255))
    d.text((26, 16), text, font=font(26), fill=(40, 40, 50))

# 畫框：紅、綠通道是高頻雜訊，藍通道乾淨；隱藏文字只寫進藍通道（+5），
# 所以必須「只看藍色通道」並拉高對比才讀得清楚。前端工具用同一組中心值。
BASE = (140, 120, 124)
def channel_frame(img, inner, seed):
    rnd = random.Random(seed)
    W, H = img.size; px = img.load()
    ix0, iy0, ix1, iy1 = inner
    for y in range(H):
        for x in range(W):
            if ix0 <= x < ix1 and iy0 <= y < iy1: continue
            px[x, y] = (BASE[0] + rnd.randint(-9, 9), BASE[1] + rnd.randint(-9, 9), BASE[2] + rnd.choice((-1, 0, 0, 1)))

def hide_blue(img, text, pos, size, delta=5):
    mask = Image.new('L', img.size, 0)
    ImageDraw.Draw(mask).text(pos, text, font=font(size), fill=255)
    px = img.load(); mk = mask.load(); W, H = img.size
    for y in range(H):
        for x in range(W):
            a = mk[x, y]
            if a:
                r, g, b = px[x, y]
                px[x, y] = (r, g, int(b + delta * a / 255))

def crop_mark(img, x, y):
    d = ImageDraw.Draw(img)
    d.line([x, y - 26, x, y], fill=(40, 40, 40), width=4); d.line([x - 26, y, x, y], fill=(40, 40, 40), width=4)

def framed(name, pal, style, hidden, out):
    W, H, Bd = 900, 700, 84
    img = Image.new('RGB', (W, H))
    channel_frame(img, (Bd, Bd, W - Bd, H - Bd), seed=zlib.crc32(name.encode()))
    inner = Image.new('RGB', (W - 2 * Bd, H - 2 * Bd), (240, 240, 240))
    studio_bg(inner, (0, 0, inner.width, inner.height), pal)
    draw_portrait(inner, (60, 30, inner.width - 60, inner.height - 10), pal, style, seed=7)
    ImageDraw.Draw(inner).text((18, 12), name, font=font(30), fill=(60, 60, 70))
    img.paste(inner, (Bd, Bd))
    d = ImageDraw.Draw(img)
    d.rectangle([Bd - 4, Bd - 4, W - Bd + 3, H - Bd + 3], outline=(70, 60, 60), width=4)
    crop_mark(img, W - 18, H - 14)
    hide_blue(img, hidden, (W - 610, H - 60), 26)
    img.save(out, optimize=True)

def preview(v, pal, style, ver, out):
    W, H = 640, 480
    img = Image.new('RGB', (W, H), (240, 240, 240))
    mirror = ['預約確認單', '12/20 (六) 14:30', '星光造型 2 號座', '小林　#A-1129', '（虛構資料）'] if ver == 'V1' else None
    studio_bg(img, (0, 0, W, H), pal, mirror)
    draw_portrait(img, (60, 40, W - 60, H - 10), pal, style, seed=zlib.crc32(v['art'].encode()))
    version_tag(img, ver)
    ImageDraw.Draw(img).text((W - 150, 20), v['art'], font=font(26), fill=(60, 60, 70))
    img.save(out, optimize=True)

for f in os.listdir(PRIV):
    if f.endswith('.png'): os.remove(os.path.join(PRIV, f))
for i, v in enumerate(arts):
    pal, style = PALETTES[i % 10], STYLES[i % 10]
    framed(v['art'], pal, style, v['record'], os.path.join(PRIV, f"{v['id']}-archive.png"))
    preview(v, pal, style, 'V1', os.path.join(PRIV, f"{v['id']}-v1.png"))
    preview(v, pal, style, 'V2', os.path.join(PRIV, f"{v['id']}-v2.png"))
    print('ok', v['id'], v['art'], v['record'])
for j, name in enumerate(['STAR', 'MOON']):
    framed(name, PALETTES[(j + 3) % 10], STYLES[(j + 5) % 10], '這張不是你們要找的作品，請回看作品名', os.path.join(PRIV, f'decoy-{name}.png'))
# 示範用練習圖（公開）
W, H, Bd = 640, 480, 64
img = Image.new('RGB', (W, H))
channel_frame(img, (Bd, Bd, W - Bd, H - Bd), seed=99)
d = ImageDraw.Draw(img)
d.rectangle([Bd, Bd, W - Bd, H - Bd], fill=(170, 210, 236)); d.rectangle([Bd, H - Bd - 120, W - Bd, H - Bd], fill=(70, 130, 180))
d.ellipse([W - Bd - 140, Bd + 30, W - Bd - 70, Bd + 100], fill=(255, 214, 102))
d.polygon([(Bd + 80, H - Bd - 120), (Bd + 150, H - Bd - 260), (Bd + 220, H - Bd - 120)], fill=(240, 240, 240))
hide_blue(img, '查看右下角', (W // 2 - 85, 14), 34, delta=6)
img.save(os.path.join(PUB, 'practice.png'), optimize=True)
print('practice ok')
