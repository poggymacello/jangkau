"""Gambar ikon PWA (PNG) dari bentuk logo di public/images/favicon.svg. Pakai: python scripts/pwa/icons.py"""
from PIL import Image, ImageDraw

BG, ORANGE, LIGHT = (42, 38, 34, 255), (240, 138, 28, 255), (251, 250, 248)

def draw(size, maskable=False):
    s = 4 * size
    k = s / 32
    img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, s, s], fill=BG)
        k *= 0.72
        off = (s - 32 * k) / 2
    else:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=9 * k, fill=BG)
        off = 0
    P = lambda x: off + x * k
    w = 2.6 * k
    for r, alpha in ((15.5, 140), (8.5, 255)):
        layer = Image.new('RGBA', (s, s), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        c = (*LIGHT, alpha)
        ld.arc([P(10 - r) - w / 2, P(22 - r) - w / 2, P(10 + r) + w / 2, P(22 + r) + w / 2], 270, 360, fill=c, width=round(w))
        for x, y in ((10, 22 - r), (10 + r, 22)):
            ld.ellipse([P(x) - w / 2, P(y) - w / 2, P(x) + w / 2, P(y) + w / 2], fill=c)
        img = Image.alpha_composite(img, layer)
        d = ImageDraw.Draw(img)
    d.ellipse([P(7), P(19), P(13), P(25)], fill=ORANGE)
    return img.resize((size, size), Image.LANCZOS)

for n in (192, 512):
    draw(n).save(f'public/images/icon-{n}.png', optimize=True)
draw(512, True).save('public/images/icon-maskable-512.png', optimize=True)
draw(180, True).save('public/images/apple-touch-icon.png', optimize=True)
print('ok')
