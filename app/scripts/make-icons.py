"""Generate app icons: white 字 (Hiragino Maru Gothic) on deep green.
Requires Pillow (`pip install pillow`). Run: python3 scripts/make-icons.py
DEV variant adds a yellow band at the bottom (as before)."""
import glob
import os

from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'icons')
os.makedirs(OUT, exist_ok=True)

GREEN = (15, 94, 55)  # matches the darkest step of the known-status gradient
YELLOW = (240, 190, 40)


def find_marufont(size):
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
    raise RuntimeError('Hiragino Maru Gothic font not found on this Mac')


def icon(path, n, dev):
    img = Image.new('RGB', (n, n), GREEN)
    d = ImageDraw.Draw(img)
    if dev:
        d.rectangle([0, int(n * 0.88), n, n], fill=YELLOW)
    font = find_marufont(int(n * 0.72))
    d.text((n / 2, n / 2), '字', font=font, fill=(255, 255, 255), anchor='mm')
    img.save(path)


for size in (180, 512):
    icon(os.path.join(OUT, f'icon-{size}.png'), size, False)
    icon(os.path.join(OUT, f'dev-icon-{size}.png'), size, True)
print('icons written to public/icons')
