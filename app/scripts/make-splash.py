"""Generate iOS launch (splash) images: white brush-calligraphy 字 on dark green.
Requires Pillow (`pip install pillow`). Run: python3 scripts/make-splash.py"""
import glob
import os

from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'icons')
os.makedirs(OUT, exist_ok=True)
FONTS = os.path.join(os.path.dirname(__file__), 'fonts')

GREEN = (8, 76, 44)
YELLOW = (240, 190, 40)

# (css width, css height, scale) -> pixel sizes for common iPhones (portrait)
SIZES = [
    (320, 568, 2), (375, 667, 2), (414, 736, 3),
    (390, 844, 3), (393, 852, 3), (414, 896, 2),
    (414, 896, 3), (430, 932, 3),
]


def find_glyph_font(size):
    local = os.path.join(FONTS, 'YujiSyuku-Regular.ttf')
    if os.path.exists(local):
        return ImageFont.truetype(local, size)
    candidates = glob.glob('/System/Library/Fonts/*ProN*.ttc') + glob.glob(
        '/System/Library/Fonts/*丸ゴ*W4.ttc')
    for path in candidates:
        for index in range(8):
            try:
                font = ImageFont.truetype(path, size, index=index)
            except Exception:
                break
            if 'Maru' in font.getname()[0]:
                return font
    raise RuntimeError('No glyph font found (scripts/fonts/YujiSyuku-Regular.ttf or macOS Maru Gothic)')


def splash(path, w, h, dev):
    img = Image.new('RGB', (w, h), GREEN)
    d = ImageDraw.Draw(img)
    if dev:
        d.rectangle([0, int(h * 0.92), w, h], fill=YELLOW)
    font = find_glyph_font(int(w * 0.55))
    d.text((w / 2, h * 0.45), '字', font=font, fill=(255, 255, 255), anchor='mm')
    img.save(path)


for cw, ch, scale in SIZES:
    splash(os.path.join(OUT, f'splash-{cw}x{ch}.png'), cw * scale, ch * scale, False)
    splash(os.path.join(OUT, f'dev-splash-{cw}x{ch}.png'), cw * scale, ch * scale, True)
print('splash images written:', len(SIZES) * 2)
