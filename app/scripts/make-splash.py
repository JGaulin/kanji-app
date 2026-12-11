"""Generate iOS launch (splash) images: icon art centered on the app background.
Run: python3 scripts/make-splash.py  (stdlib only, row-run encoding)"""
import os, struct, zlib

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'icons')
os.makedirs(OUT, exist_ok=True)

# (css width, css height, scale) -> pixel sizes for common iPhones (portrait)
SIZES = [
    (320, 568, 2), (375, 667, 2), (414, 736, 3),
    (390, 844, 3), (393, 852, 3), (414, 896, 2),
    (414, 896, 3), (430, 932, 3),
]
BG = bytes((30, 30, 36))
RED = bytes((210, 60, 60))
YELLOW = bytes((240, 190, 40))


def splash(path, w, h, dev):
    cx, cy = w / 2, h * 0.45
    r = w * 0.28
    band_top = int(h * 0.92) if dev else None
    rows = []
    for y in range(h):
        if dev and y >= band_top:
            rows.append(b'\x00' + YELLOW * w)
            continue
        dy = y - cy
        rem = r * r - dy * dy
        if rem <= 0:
            rows.append(b'\x00' + BG * w)
        else:
            dx = int(rem ** 0.5)
            left = max(0, int(cx - dx))
            right = min(w, int(cx + dx))
            rows.append(b'\x00' + BG * left + RED * (right - left) + BG * (w - right))
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xFFFFFFFF)
    data = (b'\x89PNG\r\n\x1a\n'
            + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(b''.join(rows), 9))
            + chunk(b'IEND', b''))
    with open(path, 'wb') as f:
        f.write(data)


for cw, ch, scale in SIZES:
    w, h = cw * scale, ch * scale
    splash(os.path.join(OUT, f'splash-{cw}x{ch}.png'), w, h, False)
    splash(os.path.join(OUT, f'dev-splash-{cw}x{ch}.png'), w, h, True)
print('splash images written:', len(SIZES) * 2)
