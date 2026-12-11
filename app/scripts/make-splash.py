"""Generate iOS launch (splash) images: the exact brush 字 from
scripts/assets/ji-brush-source.jpg in white on dark green.
Requires Pillow. Run: python3 scripts/make-splash.py"""
import os

from PIL import Image, ImageDraw

HERE = os.path.dirname(__file__)
OUT = os.path.join(HERE, '..', 'public', 'icons')
SOURCE = os.path.join(HERE, 'assets', 'ji-brush-source.jpg')
os.makedirs(OUT, exist_ok=True)

GREEN = (8, 76, 44)
YELLOW = (240, 190, 40)

# (css width, css height, scale) -> pixel sizes for common iPhones (portrait)
SIZES = [
    (320, 568, 2), (375, 667, 2), (414, 736, 3),
    (390, 844, 3), (393, 852, 3), (414, 896, 2),
    (414, 896, 3), (430, 932, 3),
]


def glyph(width):
    src = Image.open(SOURCE).convert('L')
    mask = src.point(lambda p: 255 if p < 180 else 0)
    crop = src.crop(mask.getbbox())
    lut = [max(0, min(255, (215 - p) * 255 // 185)) for p in range(256)]
    alpha = crop.point(lut)
    rgba = Image.new('RGBA', crop.size, (255, 255, 255, 255))
    rgba.putalpha(alpha)
    h = int(rgba.height * width / rgba.width)
    return rgba.resize((width, h), Image.LANCZOS)


def splash(path, w, h, dev):
    img = Image.new('RGB', (w, h), GREEN)
    if dev:
        ImageDraw.Draw(img).rectangle([0, int(h * 0.92), w, h], fill=YELLOW)
    g = glyph(int(w * 0.72))
    img.paste(g, ((w - g.width) // 2, int(h * 0.45 - g.height / 2)), g)
    img.save(path, optimize=True)


for cw, ch, scale in SIZES:
    splash(os.path.join(OUT, f'splash-{cw}x{ch}.png'), cw * scale, ch * scale, False)
    splash(os.path.join(OUT, f'dev-splash-{cw}x{ch}.png'), cw * scale, ch * scale, True)
print('splash images written:', len(SIZES) * 2)
