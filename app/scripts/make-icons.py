"""Generate app icons: the exact brush 字 from scripts/assets/ji-brush-source.jpg
(white strokes extracted from the black-on-white source), on dark green.
Requires Pillow. Run: python3 scripts/make-icons.py
DEV variant adds a yellow band at the bottom (glyph sized to clear it)."""
import os

from PIL import Image

HERE = os.path.dirname(__file__)
OUT = os.path.join(HERE, '..', 'public', 'icons')
SOURCE = os.path.join(HERE, 'assets', 'ji-brush-source.jpg')
os.makedirs(OUT, exist_ok=True)

GREEN = (8, 76, 44)
YELLOW = (240, 190, 40)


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


def icon(path, n, dev):
    img = Image.new('RGB', (n, n), GREEN)
    if dev:
        from PIL import ImageDraw
        ImageDraw.Draw(img).rectangle([0, int(n * 0.88), n, n], fill=YELLOW)
    g = glyph(int(n * (0.66 if dev else 0.76)))
    img.paste(g, ((n - g.width) // 2, (n - g.height) // 2), g)
    img.save(path, optimize=True)


for size in (180, 512):
    icon(os.path.join(OUT, f'icon-{size}.png'), size, False)
    icon(os.path.join(OUT, f'dev-icon-{size}.png'), size, True)
print('icons written to public/icons')
