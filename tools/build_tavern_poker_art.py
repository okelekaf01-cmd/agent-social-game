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


def paste_with_shadow(base: Image.Image, sprite: Image.Image, x: int, y: int,
                      drop_offset: tuple[int, int] | None = None,
                      contact: bool = False) -> None:
    bbox = sprite.getbbox()
    if bbox and contact:
        l, t, r, b = bbox
        sh = Image.new('RGBA', base.size, (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh)
        sd.ellipse((x + l - 4, y + b - 10, x + r + 6, y + b + 6), fill=(10, 14, 9, 130))
        sd.ellipse((x + l + 4, y + b - 6, x + r + 2, y + b + 2), fill=(7, 10, 6, 155))
        sh = sh.filter(ImageFilter.GaussianBlur(2.4))
        base.alpha_composite(sh)
    if drop_offset is not None:
        ox, oy = drop_offset
        sil = Image.new('RGBA', sprite.size, (10, 14, 9, 105))
        sil.putalpha(sprite.getchannel('A').point(lambda a: int(a * 0.42)))
        sil = sil.filter(ImageFilter.GaussianBlur(2.2))
        base.alpha_composite(sil, (x + ox, y + oy))
    base.alpha_composite(sprite, (x, y))


# Native Hi-Res 1280 x 680 (1.882 aspect, matches 1920x1024 16:9 minus top bar)
W, H = 1280, 680
rng = random.Random(29)

# 1. Warm olive-moss wall rendered natively at 1280x680 with silky lighting & fine plaster grain
stage = Image.new('RGBA', (W, H), (33, 45, 30, 255))
spx = stage.load()
for y in range(H):
    dy_v = (y - 265.0) / 445.0
    dy_v2 = dy_v * dy_v
    dy_l = (y - 92.0) / 280.0
    dy_l2 = dy_l * dy_l
    dy_f = (y - 344.0) / 235.0
    dy_f2 = dy_f * dy_f
    dy_c = (y - 392.0) / 130.0
    dy_c2 = dy_c * dy_c
    dy_w = (y - 220.0) / 190.0
    dy_w2 = dy_w * dy_w
    ao_top = (36 - y) / 36.0 if y < 36 else 0.0
    for x in range(W):
        dx_v = (x - 640.0) / 680.0
        dist = math.sqrt(dx_v * dx_v + dy_v2)
        vig = max(0.0, dist - 0.28) * 0.62

        r = 42.0 * (1.0 - vig)
        g = 56.0 * (1.0 - vig)
        b = 36.0 * (1.0 - vig)

        if ao_top > 0.0:
            r -= 11 * ao_top
            g -= 13 * ao_top
            b -= 9 * ao_top
        if x < 54:
            ao = (54 - x) / 54.0
            r -= 9 * ao
            g -= 10 * ao
            b -= 8 * ao
        elif x > W - 54:
            ao = (x - (W - 54)) / 54.0
            r -= 9 * ao
            g -= 10 * ao
            b -= 8 * ao

        # Lantern bounce (640, 92)
        dx_l = (x - 640.0) / 350.0
        dl2 = dx_l * dx_l + dy_l2
        if dl2 < 1.0:
            t = (1.0 - math.sqrt(dl2)) ** 2.1
            r += 32 * t
            g += 24 * t
            b += 10 * t
        # Fireplace bounce (1148, 344)
        dx_f = (x - 1148.0) / 295.0
        df2 = dx_f * dx_f + dy_f2
        if df2 < 1.0:
            t = (1.0 - math.sqrt(df2)) ** 2.0
            r += 46 * t
            g += 20 * t
            b += 5 * t
        # Candle bounce (136, 392)
        dx_c = (x - 136.0) / 150.0
        dc2 = dx_c * dx_c + dy_c2
        if dc2 < 1.0:
            t = (1.0 - math.sqrt(dc2)) ** 2.1
            r += 28 * t
            g += 18 * t
            b += 6 * t
        # Twilight window bounce (96, 220)
        dx_w = (x - 96.0) / 175.0
        dw2 = dx_w * dx_w + dy_w2
        if dw2 < 1.0:
            t = (1.0 - math.sqrt(dw2)) ** 2.2
            r += 10 * t
            g += 5 * t
            b += 15 * t

        # Fine high-res matte plaster/felt grain
        n = rng.randint(-2, 2)
        if ((x >> 1) + (y >> 1)) % 4 == 0:
            n += 1
        spx[x, y] = (
            max(10, min(255, int(r + n))),
            max(14, min(255, int(g + n))),
            max(9, min(255, int(b + n))),
            255,
        )

d = ImageDraw.Draw(stage)

# 2. Arched window & dusk town
win = up2(sel_out(art('bg/bg_window_arch')))
sky = up2(art('bg/bg_sky_dusk'))
mask = Image.new('L', sky.size)
m = ImageDraw.Draw(mask)
wl, wt, wr, wb = win.getbbox()
m.ellipse((wl + 12, wt + 8, wr - 12, wt + 172), fill=255)
m.rectangle((wl + 12, wt + 94, wr - 12, wb - 14), fill=255)
sky.putalpha(mask)
stage.alpha_composite(sky, (-12, 48))
paste_with_shadow(stage, win, -12, 48, drop_offset=(4, 4))

# 3. Rustic warm wooden side posts & top ceiling beam (hi-res wood grain)
for side, x0 in (('l', 0), ('r', W - 36)):
    for x in range(x0, x0 + 36):
        rel = (x - x0) / 35.0
        lit = 1.0 - abs(rel - (0.72 if side == 'l' else 0.28)) * 0.95
        d.line((x, 0, x, H), fill=(int(52 + 46 * lit), int(34 + 31 * lit), int(23 + 19 * lit), 255))
    for _ in range(180):
        kx = x0 + rng.randrange(4, 32)
        ky = rng.randrange(0, H - 10)
        kl = rng.randrange(8, 46)
        c = rng.choice([(76, 49, 32, 255), (112, 74, 46, 255), (46, 30, 19, 255)])
        d.line((kx, ky, kx, ky + kl), fill=c)

for y in range(16):
    lit = 1.0 - abs(y - 10) / 12.0
    d.line((0, y, W - 1, y), fill=(int(54 + 36 * lit), int(36 + 24 * lit), int(24 + 15 * lit), 255))

# 4. Bookshelf above fireplace
paste_with_shadow(stage, up2(sel_out(art('props/prop_bookshelf'))), 1104, 48, drop_offset=(-4, 6))

# 5. Substantial wooden bar-ledge (y=428..460) + deep 20px drop shadow onto lower wall
LEDGE_Y = 428
for dy in range(22):
    alpha = int(148 * ((22 - dy) / 22.0) ** 1.6)
    sh_line = Image.new('RGBA', (W - 68, 1), (10, 14, 9, alpha))
    stage.alpha_composite(sh_line, (34, LEDGE_Y + 32 + dy))

for y in range(LEDGE_Y, LEDGE_Y + 18):
    t = (y - LEDGE_Y) / 17.0
    d.line((28, y, W - 29, y), fill=(int(104 + 48 * t), int(69 + 33 * t), int(44 + 19 * t), 255))
for y in range(LEDGE_Y + 18, LEDGE_Y + 32):
    t = (y - (LEDGE_Y + 18)) / 13.0
    d.line((28, y, W - 29, y), fill=(int(98 - 42 * t), int(64 - 28 * t), int(40 - 17 * t), 255))
for _ in range(950):
    gx = rng.randint(30, W - 38)
    gy = rng.randint(LEDGE_Y + 2, LEDGE_Y + 29)
    gl = rng.randrange(6, 24)
    c = rng.choice([(134, 91, 56, 255), (170, 120, 74, 255), (84, 55, 35, 255)])
    d.line((gx, gy, min(W - 30, gx + gl), gy), fill=c)
d.line((30, LEDGE_Y + 17, W - 31, LEDGE_Y + 17), fill=(196, 146, 92, 255))

# Woven red-and-gold geometric table runner on ledge (x=372..908)
for x in range(372, 908):
    edge_fade = min(1.0, (x - 372) / 20.0, (908 - x) / 20.0)
    for y in range(LEDGE_Y, LEDGE_Y + 20):
        sx = (x - (y - LEDGE_Y)) // 2
        if y in (LEDGE_Y, LEDGE_Y + 1, LEDGE_Y + 18, LEDGE_Y + 19):
            col = (198, 154, 84) if sx % 4 < 2 else (132, 54, 44)
        else:
            pat = abs((sx % 12) - 6) + abs(((y - LEDGE_Y) / 2.0 - 4.5) * 1.4)
            if pat < 2.2:
                col = (234, 188, 104)
            elif pat < 3.6:
                col = (176, 74, 58)
            else:
                col = (128, 46, 40)
        shade = 0.85 + 0.18 * (1.0 - abs(y - (LEDGE_Y + 10)) / 10.0)
        cr = int(min(255, col[0] * shade))
        cg = int(min(255, col[1] * shade))
        cb = int(min(255, col[2] * shade))
        if edge_fade < 1.0:
            br, bg, bb, _ = spx[x, y]
            cr = int(br * (1 - edge_fade) + cr * edge_fade)
            cg = int(bg * (1 - edge_fade) + cg * edge_fade)
            cb = int(bb * (1 - edge_fade) + cb * edge_fade)
        spx[x, y] = (cr, cg, cb, 255)

# 6. Tabletop props (sel-out + hi-res contact shadows)
paste_with_shadow(stage, up2(sel_out(art('props/prop_rug'))), 1092, LEDGE_Y - 14, drop_offset=(-2, 6))
paste_with_shadow(stage, up2(sel_out(art('props/prop_mug'), warm_rim=True)), 996, LEDGE_Y - 34, contact=True)
paste_with_shadow(stage, up2(sel_out(art('props/prop_books'), warm_rim=True)), 128, LEDGE_Y - 40, contact=True)
paste_with_shadow(stage, up2(sel_out(art('props/prop_vase_flowers'), warm_rim=True)), 28, LEDGE_Y - 124, contact=True)
paste_with_shadow(stage, up2(sel_out(art('props/prop_lantern_00'))), 598, -8, drop_offset=(0, 6))

# 7. Lush foreground ivy framing
ivy_a = up2(sel_out(art('props/prop_ivy_top_a')))
ivy_b = up2(sel_out(art('props/prop_ivy_top_b')))
ivy_c = up2(sel_out(art('props/prop_ivy_top_c')))
for im_ivy, ix, iy in (
    (ivy_a, -8, -10), (ivy_b, 172, -18), (ivy_c, 364, -26),
    (ivy_b, 736, -26), (ivy_c, 912, -18), (ivy_a, 1096, -10),
):
    paste_with_shadow(stage, im_ivy, ix, iy, drop_offset=(0, 4))
paste_with_shadow(stage, up2(sel_out(art('props/prop_ivy_side_l'))), -10, -6, drop_offset=(4, 4))
paste_with_shadow(stage, up2(sel_out(art('props/prop_ivy_side_r'))), W - 68, -6, drop_offset=(-4, 4))
paste_with_shadow(stage, up2(sel_out(art('props/prop_ivy_corner_bl'))), -36, H - 88, drop_offset=(4, -2))
paste_with_shadow(stage, up2(sel_out(art('props/prop_ivy_corner_br'))), W - 88, H - 88, drop_offset=(-4, -2))

# Bottom wood rim
for y in range(H - 12, H):
    lit = 1.0 - (y - (H - 12)) / 12.0
    d.line((36, y, W - 37, y), fill=(int(74 + 44 * lit), int(50 + 29 * lit), int(32 + 19 * lit), 255))
d.line((36, H - 12, W - 37, H - 12), fill=(176, 130, 80, 255))

save(stage, 'stage')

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
ring = Image.new('RGBA', (136, 136), (0, 0, 0, 0))
rp = ImageDraw.Draw(ring)
rp.ellipse((6, 6, 129, 129), fill=(38, 48, 34, 210))
rp.ellipse((10, 10, 125, 125), fill=(46, 56, 40, 190))
rp.ellipse((4, 4, 131, 131), outline=(146, 122, 82, 205), width=2)
rp.arc((4, 4, 131, 131), 210, 330, fill=(228, 202, 142, 225), width=2)
save(ring, 'brass')

me = Image.new('RGBA', (148, 148), (0, 0, 0, 0))
mp = ImageDraw.Draw(me)
for w_ring, al in ((6, 55), (4, 110), (2, 215)):
    pad = 8 - w_ring
    mp.ellipse((pad, pad, 147 - pad, 147 - pad), outline=(242, 196, 107, al), width=2)
save(me, 'me')

act = Image.new('RGBA', (156, 156), (0, 0, 0, 0))
ap = ImageDraw.Draw(act)
ap.ellipse((10, 10, 145, 145), outline=(132, 232, 178, 240), width=4)
act_glow = act.filter(ImageFilter.GaussianBlur(4.2))
act_out = Image.new('RGBA', (156, 156), (0, 0, 0, 0))
act_out.alpha_composite(act_glow)
ad = ImageDraw.Draw(act_out)
ad.ellipse((12, 12, 143, 143), outline=(137, 255, 200, 255), width=4)
orb = Image.new('RGBA', (156, 156), (0, 0, 0, 0))
od = ImageDraw.Draw(orb)
od.ellipse((70, 136, 86, 152), fill=(154, 246, 192, 225))
orb = orb.filter(ImageFilter.GaussianBlur(3.0))
act_out.alpha_composite(orb)
ad.ellipse((73, 139, 83, 149), fill=(235, 255, 242, 255))
save(act_out, 'active')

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

# 13. Native Hi-Res warm ivory cards (76x100) with crisp gold filigree & soft drop shadow
ranks = art('cards/card_ranks')
suits = art('cards/card_suits')
for v in range(52):
    a = Image.new('RGBA', (76, 100), (0, 0, 0, 0))
    p = ImageDraw.Draw(a)
    p.rounded_rectangle((4, 4, 74, 98), radius=5, fill=(10, 14, 9, 135))
    p.rounded_rectangle((0, 0, 70, 92), radius=5, fill=(214, 196, 154, 255))
    p.rounded_rectangle((2, 2, 68, 90), radius=3, fill=(244, 236, 218, 255))
    p.rectangle((5, 5, 65, 87), outline=(228, 212, 178, 255), width=1)
    for xx, yy, sx, sy in ((6, 6, 1, 1), (64, 6, -1, 1), (6, 86, 1, -1), (64, 86, -1, -1)):
        for u, w_off in ((0, 0), (1, 0), (3, 0), (4, 0), (0, 1), (2, 1), (1, 2), (0, 3), (0, 4)):
            p.rectangle((xx + sx * u * 2, yy + sy * w_off * 2, xx + sx * u * 2 + 1, yy + sy * w_off * 2 + 1), fill=(204, 178, 124, 255))
    i = (v % 13 + 1) % 13
    s = v // 13
    j = 9 if s % 2 else 0
    rank = up2(ranks.crop((i * 7, j, i * 7 + 7, j + 9)))
    symbol = up2(suits.crop((s * 12, 0, s * 12 + 12, 12)))
    a.alpha_composite(rank, (8, 8))
    a.alpha_composite(symbol, (24, 38))
    a.alpha_composite(rank.transpose(Image.Transpose.ROTATE_180), (50, 68))
    save(a, 'face' + str(v))

slot = Image.new('RGBA', (76, 100), (0, 0, 0, 0))
p = ImageDraw.Draw(slot)
p.rounded_rectangle((0, 0, 70, 92), radius=5, fill=(24, 34, 22, 190), outline=(20, 29, 18, 220), width=2)
for j in range(8, 64, 12):
    for y in (5, 87):
        p.line((j, y, j + 5, y), fill=(96, 114, 84, 175), width=2)
for y in range(10, 84, 12):
    for x in (5, 65):
        p.line((x, y, x, y + 5), fill=(96, 114, 84, 175), width=2)
save(slot, 'slot')
save(up2(sel_out(art('cards/card_back'))), 'back')

print('Hi-Res 1280x680 HD-2D tavern assets built successfully.')
