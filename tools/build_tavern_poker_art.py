"""Compose the native Hi-Res 1280 x 680 HD-2D warm-lit tavern stage and sprites."""
from pathlib import Path
import math
import random
from PIL import Image, ImageDraw, ImageFilter

root = Path(__file__).resolve().parents[1] / 'clients/cocos/assets/resources'
out = root / 'tavern'
out.mkdir(exist_ok=True)


def art(path: str) -> Image.Image:
    return Image.open(root / 'pixel' / (path + '.png')).convert('RGBA')


def save(im: Image.Image, name: str) -> None:
    im.save(out / (name + '.png'))


def up2(im: Image.Image) -> Image.Image:
    return im.resize((im.width * 2, im.height * 2), Image.NEAREST)


def sel_out(im: Image.Image, warm_rim: bool = False, dark_thresh: int = 58) -> Image.Image:
    """Replace harsh near-black pixel outlines with colored dark edges (sel-out) and optional top warm rim."""
    src = im.convert('RGBA')
    w, h = src.size
    px = src.load()
    res = src.copy()
    out_px = res.load()

    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            out_px[x, y] = (0, 0, 0, 0) if a < 160 else (r, g, b, 255)
    px = res.load()
    final = res.copy()
    fpx = final.load()

    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            is_border = False
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                nx, ny = x + dx, y + dy
                if nx < 0 or ny < 0 or nx >= w or ny >= h or px[nx, ny][3] == 0:
                    is_border = True
                    break
            if lum < dark_thresh:
                sr = sg = sb = cnt = 0
                for dy in range(-2, 3):
                    for dx in range(-2, 3):
                        if dx == 0 and dy == 0:
                            continue
                        nx, ny = x + dx, y + dy
                        if 0 <= nx < w and 0 <= ny < h:
                            nr, ng, nb, na = px[nx, ny]
                            if na > 0 and (0.299 * nr + 0.587 * ng + 0.114 * nb) >= dark_thresh + 10:
                                sr += nr
                                sg += ng
                                sb += nb
                                cnt += 1
                if cnt > 0:
                    ar, ag, ab = sr / cnt, sg / cnt, sb / cnt
                    fpx[x, y] = (
                        int(min(255, ar * 0.48 + 14)),
                        int(min(255, ag * 0.42 + 10)),
                        int(min(255, ab * 0.36 + 6)),
                        255,
                    )
            if warm_rim and is_border and y > 0 and px[x, y - 1][3] == 0:
                cr, cg, cb, ca = fpx[x, y]
                fpx[x, y] = (
                    int(min(255, cr * 0.72 + 255 * 0.28)),
                    int(min(255, cg * 0.72 + 224 * 0.28)),
                    int(min(255, cb * 0.72 + 150 * 0.28)),
                    ca,
                )
    return final


def make_radial_glow(w: int, h: int, rgb: tuple[int, int, int], peak_alpha: float, power: float = 1.85) -> Image.Image:
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    px = im.load()
    cx, cy = w / 2.0, h / 2.0
    rx, ry = w / 2.0, h / 2.0
    for y in range(h):
        dy = (y - cy) / ry
        dy2 = dy * dy
        for x in range(w):
            dx = (x - cx) / rx
            dist = math.sqrt(dx * dx + dy2)
            if dist < 1.0:
                t = (1.0 - dist) ** power
                a = int(round(255 * peak_alpha * t))
                if a > 0:
                    px[x, y] = (rgb[0], rgb[1], rgb[2], a)
    return im


from build_tavern_room import build as build_room
build_room()

# 8. Native Hi-Res soft radial warm Additive glows
save(make_radial_glow(440, 340, (255, 224, 152), peak_alpha=0.26, power=1.9), 'lamp')
save(make_radial_glow(296, 248, (242, 118, 52), peak_alpha=0.35, power=1.8), 'hearth')
save(make_radial_glow(148, 136, (255, 214, 122), peak_alpha=0.34, power=1.9), 'candle')

# 9. Animated fireplace & candle frames (2x nearest, sel-out)
for i in range(4):
    a = sel_out(art('props/prop_fireplace_0' + str(i)))
    a = up2(a.crop(a.getbbox()))
    save(a, 'fire' + str(i))
for i in range(3):
    save(up2(sel_out(art('props/prop_candle_0' + str(i)))), 'wick' + str(i))

# 10. Characters (2x nearest, sel-out + warm lantern rim)
for name in ['ghost', 'cat', 'robot', 'spirit', 'bird', 'mushroom']:
    a = sel_out(art('chars/char_' + name + '_bust'), warm_rim=True)
    save(up2(a), name)
    eyes = {
        'ghost': [(25, 38), (39, 38)],
        'cat': [(24, 29), (40, 29)],
        'robot': [(24, 36), (40, 36)],
        'spirit': [(26, 37), (38, 37)],
        'bird': [(30, 28), (39, 28)],
        'mushroom': [(26, 44), (38, 44)],
    }
    blink = a.copy()
    bp = ImageDraw.Draw(blink)
    for ex, ey in eyes[name]:
        bp.rectangle((ex - 2, ey - 2, ex + 2, ey + 1), fill=blink.getpixel((ex - 4, ey)))
        bp.line((ex - 2, ey + 1, ex + 2, ey + 1), fill=(72, 52, 40, 255))
    save(up2(blink), name + 'blink')

# 11. Native Hi-Res portrait frames (136 / 148 / 156)
# 12. Native Hi-Res staggered poker chips (32x26)
chip = Image.new('RGBA', (32, 26), (0, 0, 0, 0))
cp = ImageDraw.Draw(chip)
cp.ellipse((2, 16, 30, 26), fill=(12, 16, 10, 135))
for cy in (14, 8, 2):
    cp.ellipse((2, cy, 28, cy + 8), fill=(134, 48, 42, 255))
    cp.ellipse((2, cy - 2, 28, cy + 4), fill=(198, 80, 68, 255))
    cp.line((6, cy, 12, cy), fill=(243, 236, 223, 255), width=2)
    cp.line((20, cy + 2, 24, cy + 2), fill=(242, 196, 107, 255), width=2)
    cp.line((8, cy + 6, 12, cy + 6), fill=(224, 206, 178, 220), width=2)
    cp.line((20, cy + 6, 24, cy + 6), fill=(224, 206, 178, 220), width=2)
save(chip, 'chip')

# The deck uses the same rank and suit mapping as the public projection.
from build_tavern_deck import build as build_deck
build_deck()

slot = Image.new('RGBA', (76, 100), (0, 0, 0, 0))
p = ImageDraw.Draw(slot)
p.rounded_rectangle((1, 1, 70, 93), radius=5, fill=(11, 20, 42, 74), outline=(185, 141, 89, 178))
p.rounded_rectangle((3, 3, 68, 91), radius=4, outline=(124, 109, 87, 128))
for x in (8, 63):
    for y in (8, 86):
        p.line((x-2, y, x+2, y), fill=(214, 176, 108, 205))
        p.line((x, y-2, x, y+2), fill=(214, 176, 108, 205))
save(slot, 'slot')


print('Hi-Res 1280x680 HD-2D tavern assets built successfully.')
