"""Generate app icons (no dependencies). Run: python3 scripts/make-icons.py
Normal icon: red circle on dark. DEV icon: same plus a yellow band at the bottom."""
import os, struct, zlib

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'icons')
os.makedirs(OUT, exist_ok=True)


def png(path, n, dev):
    rows = []
    for y in range(n):
        r = bytearray([0])
        for x in range(n):
            dx, dy = x - n / 2, y - n * 0.45
            if dev and y > n * 0.78:
                r += bytes((240, 190, 40))
            elif dx * dx + dy * dy < (n * 0.28) ** 2:
                r += bytes((210, 60, 60))
            else:
                r += bytes((30, 30, 36))
        rows.append(bytes(r))

    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xFFFFFFFF)

    data = (b'\x89PNG\r\n\x1a\n'
            + chunk(b'IHDR', struct.pack('>IIBBBBB', n, n, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(b''.join(rows), 9))
            + chunk(b'IEND', b''))
    with open(path, 'wb') as f:
        f.write(data)


for size in (180, 512):
    png(os.path.join(OUT, f'icon-{size}.png'), size, False)
    png(os.path.join(OUT, f'dev-icon-{size}.png'), size, True)
print('icons written to public/icons')
