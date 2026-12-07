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
    ['node', '-e', "process.stdout.write(JSON.stringify(require('./server/bank.js').ARTWORKS))"], cwd=ROOT))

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

def make_version(art, ver):
    W, H = 640, 480
    img = Image.new('RGB', (W, H), (240, 240, 240))
    mirror = None
    if ver == 'V1':
        mirror = ['預約確認單', '12/19 (六) 14:30', '星光造型 2 號座', '小林　#A-1129', '（虛構資料）']
    studio_bg(img, (0, 0, W, H), art['palette'], mirror)
    draw_portrait(img, (60, 40, W - 60, H - 10), art['palette'], art['id'], seed=zlib.crc32(art["id"].encode()))
    version_tag(img, ver)
    img.save(os.path.join(PRIV, f"{art['id']}-{ver.lower()}.png"), optimize=True)

def wood_frame(img, inner, seed):
    """畫一個灰褐木紋畫框，平均亮度接近 PIVOT。"""
    rnd = random.Random(seed)
    W, H = img.size
    px = img.load()
    ix0, iy0, ix1, iy1 = inner
    phase = rnd.random() * 6
    for y in range(H):
        for x in range(W):
            if ix0 <= x < ix1 and iy0 <= y < iy1:
                continue
            g = 2.0 * math.sin((x * 0.05 + y * 0.013) + phase) + rnd.uniform(-1.2, 1.2)
            px[x, y] = (int(PIVOT + 2 + g), int(PIVOT + g), int(PIVOT - 2 + g))

def hide_text(img, text, pos, size, delta):
    """把文字以 +delta 色階寫進像素：肉眼幾乎看不見，調高對比後浮現。"""
    mask = Image.new('L', img.size, 0)
    ImageDraw.Draw(mask).text(pos, text, font=font(size), fill=255)
    px = img.load(); mk = mask.load()
    W, H = img.size
    for y in range(H):
        for x in range(W):
            a = mk[x, y]
            if a:
                r, g, b = px[x, y]
                k = delta * a / 255
                px[x, y] = (int(r + k), int(g + k), int(b + k))

def make_record(art):
    W, H, B = 760, 600, 70
    img = Image.new('RGB', (W, H))
    wood_frame(img, (B, B, W - B, H - B), seed=zlib.crc32((art["id"]+"f").encode()))
    inner = Image.new('RGB', (W - 2 * B, H - 2 * B), (240, 240, 240))
    studio_bg(inner, (0, 0, inner.width, inner.height), art['palette'])
    draw_portrait(inner, (50, 30, inner.width - 50, inner.height - 10), art['palette'], art['id'], seed=7)
    img.paste(inner, (B, B))
    # 內框陰影線
    d = ImageDraw.Draw(img)
    d.rectangle([B - 4, B - 4, W - B + 3, H - B + 3], outline=(PIVOT - 18,) * 3, width=4)
    # 右下角畫框內藏核准紀錄
    hide_text(img, f"核准公開 V2／確認碼 {art['code']}", (W - 410, H - 54), 28, delta=3)
    img.save(os.path.join(PRIV, f"{art['id']}-record.png"), optimize=True)

def make_practice():
    W, H, B = 640, 480, 64
    img = Image.new('RGB', (W, H))
    wood_frame(img, (B, B, W - B, H - B), seed=99)
    d = ImageDraw.Draw(img)
    # 內畫：海港風景
    d.rectangle([B, B, W - B, H - B], fill=(170, 210, 236))
    d.rectangle([B, H - B - 120, W - B, H - B], fill=(70, 130, 180))
    d.ellipse([W - B - 140, B + 30, W - B - 70, B + 100], fill=(255, 214, 102))
    d.polygon([(B + 80, H - B - 120), (B + 150, H - B - 260), (B + 220, H - B - 120)], fill=(240, 240, 240))
    d.rectangle([B + 140, H - B - 240, B + 160, H - B - 120], fill=(200, 60, 60))
    d.rectangle([B - 4, B - 4, W - B + 3, H - B + 3], outline=(PIVOT - 18,) * 3, width=4)
    hide_text(img, '看右下角', (W // 2 - 64, 12), 34, delta=4)
    img.save(os.path.join(PUB, 'practice.png'), optimize=True)

for a in arts:
    make_version(a, 'V1'); make_version(a, 'V2'); make_record(a)
    print('ok', a['id'], a['file'], a['code'])
make_practice()
print('practice ok')
