from __future__ import annotations

import json
import math
import shutil
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from pixelize import (
    DEFAULT_PALETTE,
    build_palette_image,
    clean_isolated_pixels,
    fit_aspect,
    key_magenta,
    load_palette,
    palette_colors,
    validate_image,
)

ROOT = Path(__file__).resolve().parents[1]
RAW_SOURCE = ROOT.parent / "vibe_images"
RAW_DIR = ROOT / "design" / "raw" / "pixel-p0"
OUT = ROOT / "clients" / "cocos" / "assets" / "resources" / "pixel"
PREVIEWS = ROOT / "design" / "previews" / "pixel-p0"
MANIFEST = ROOT / "tools" / "pixel-p0-manifest.json"

COLORS = load_palette(DEFAULT_PALETTE)
PALETTE = build_palette_image(COLORS)
C = {color: color for color in COLORS}
OUTLINE = (26, 20, 16)
NIGHT = (28, 36, 51)
PANEL = (42, 47, 58)
FELT_DARK = (22, 48, 42)
FELT = (30, 61, 51)
FELT_LIGHT = (40, 80, 63)
FELT_HI = (54, 102, 79)
WOOD_DARKEST = (59, 42, 34)
WOOD_DARK = (90, 61, 43)
WOOD = (122, 83, 56)
WOOD_LIGHT = (160, 112, 63)
STONE_DARK = (74, 70, 72)
STONE = (110, 106, 104)
STONE_LIGHT = (154, 148, 140)
IVORY = (243, 236, 223)
PARCHMENT = (227, 213, 184)
PAPER_GOLD = (200, 178, 130)
PAPER_SHADOW = (156, 132, 88)
LIGHT = (255, 226, 154)
GOLD = (242, 196, 107)
GOLD_SHADOW = (217, 150, 58)
GOLD_DARK = (168, 101, 42)
FIRE_LIGHT = (232, 96, 60)
RED = (200, 82, 74)
RED_DARK = (142, 58, 54)
IVY_HI = (184, 212, 106)
IVY = (127, 169, 74)
IVY_DARK = (77, 122, 58)
MINT = (141, 226, 192)
BLUE = (108, 155, 210)
PURPLE = (138, 114, 168)
DUSK_DARK = (91, 74, 110)

RAW = {
    "characters": "pixel-characters-bust-v1-raw_1795075300523_5bffe13f.png",
    "stage": "pixel-stage-mini-v1-raw_1795075355529_a4ba3ee7.png",
    "props_right": "pixel-props-right-v2-raw_1795075448415_929ce636.png",
    "props_left": "pixel-props-left-v2-raw_1795075465740_31138304.png",
    "frame": "pixel-frame-beams-v1-raw_1795075498143_a3e48a21.png",
    "window": "pixel-window-arch-v1-raw_1795075594017_8369a574.png",
    "sky": "pixel-sky-dusk-v1-raw_1795075622038_dfb9b557.png",
    "lantern_ivy": "pixel-lantern-ivy-v1-raw_1795075640564_dd64a41b.png",
    "mobile_banner": "pixel-mobile-banner-v1-raw_1795075662805_e6c9df50.png",
    "cards": "pixel-cards-poker-v1-raw_1795075941560_cc232ce2.png",
    "chips": "pixel-chips-poker-v1-raw_1795075968229_306868bb.png",
    "table": "pixel-table-tavern-v1-raw_1795075984623_21fcc906.png",
    "poster": "pixel-poster-poker-v1-raw_1795075997772_41549eb9.png",
}

manifest: dict[str, dict[str, object]] = {}


def rgba(color: tuple[int, int, int], alpha: int = 255) -> tuple[int, int, int, int]:
    return (*color, alpha)


def canvas(size: tuple[int, int], color: tuple[int, int, int] | None = None) -> Image.Image:
    return Image.new("RGBA", size, rgba(color) if color else (0, 0, 0, 0))


def quantize(image: Image.Image, clean: bool = True, preserve_alpha: bool = False) -> Image.Image:
    alpha = image.getchannel("A").point(lambda value: 255 if value >= 128 else 0)
    rgb = image.convert("RGB").quantize(palette=PALETTE, dither=Image.Dither.NONE).convert("RGB")
    result = rgb.convert("RGBA")
    result.putalpha(image.getchannel("A") if preserve_alpha else alpha)
    return clean_isolated_pixels(result) if clean else result


def save_asset(
    image: Image.Image,
    relative: str,
    size: tuple[int, int],
    *,
    allow_semi_alpha: bool = False,
    nine_slice: list[int] | None = None,
    repeat: bool = False,
) -> None:
    result = quantize(image, preserve_alpha=allow_semi_alpha)
    errors = validate_image(result, size, palette_colors(PALETTE), allow_semi_alpha)
    if errors:
        raise ValueError(f"{relative}: {'; '.join(errors)}")
    destination = OUT / relative
    destination.parent.mkdir(parents=True, exist_ok=True)
    result.save(destination)
    preview = PREVIEWS / relative
    preview.parent.mkdir(parents=True, exist_ok=True)
    result.resize((size[0] * 4, size[1] * 4), Image.Resampling.NEAREST).save(
        preview.with_name(f"{preview.stem}_preview4x.png")
    )
    entry: dict[str, object] = {"size": list(size)}
    if nine_slice:
        entry["nineSlice"] = nine_slice
    if repeat:
        entry["wrapMode"] = "repeat"
    if allow_semi_alpha:
        entry["allowSemiAlpha"] = True
    manifest[relative.replace("\\", "/")] = entry


def convert_image(
    source: Image.Image,
    relative: str,
    size: tuple[int, int],
    *,
    transparent: bool = True,
    crop: bool = True,
) -> None:
    image = source.convert("RGBA")
    if transparent:
        image = key_magenta(image, 40)
    if crop:
        bbox = image.getchannel("A").getbbox()
        if bbox:
            image = image.crop(bbox)
    image = fit_aspect(image, size).resize(size, Image.Resampling.BOX)
    save_asset(image, relative, size)


def convert_raw(
    key: str,
    relative: str,
    size: tuple[int, int],
    *,
    box: tuple[int, int, int, int] | None = None,
    transparent: bool = True,
    crop: bool = True,
) -> None:
    source = Image.open(RAW_DIR / RAW[key])
    if box:
        source = source.crop(box)
    convert_image(source, relative, size, transparent=transparent, crop=crop)


def stepped_panel(
    size: tuple[int, int],
    fill: tuple[int, int, int],
    border: tuple[int, int, int] = OUTLINE,
    highlight: tuple[int, int, int] = WOOD_LIGHT,
    corner: int = 2,
) -> Image.Image:
    image = canvas(size)
    draw = ImageDraw.Draw(image)
    w, h = size
    draw.rectangle((corner, 0, w - corner - 1, h - 1), fill=rgba(border))
    draw.rectangle((0, corner, w - 1, h - corner - 1), fill=rgba(border))
    draw.rectangle((corner, 2, w - corner - 1, h - 3), fill=rgba(fill))
    draw.rectangle((2, corner, w - 3, h - corner - 1), fill=rgba(fill))
    draw.line((corner + 1, 2, w - corner - 2, 2), fill=rgba(highlight))
    draw.line((2, corner + 1, 2, h - corner - 2), fill=rgba(highlight))
    draw.line((corner + 1, h - 3, w - corner - 2, h - 3), fill=rgba(WOOD_DARKEST))
    return image


def make_backgrounds() -> None:
    bayer = ((0, 2), (3, 1))
    felt = canvas((128, 128))
    pixels = felt.load()
    for y in range(128):
        for x in range(128):
            value = bayer[y % 2][x % 2]
            color = FELT if value in (0, 3) else FELT_LIGHT if value == 1 else FELT_DARK
            if (x + 2 * y) % 17 == 0:
                color = FELT_HI
            pixels[x, y] = rgba(color)
    save_asset(felt, "bg/bg_wall_felt.png", (128, 128), repeat=True)
    convert_raw("frame", "bg/bg_frame_beams.png", (768, 432), crop=False)
    convert_raw("window", "bg/bg_window_arch.png", (112, 176))
    convert_raw("sky", "bg/bg_sky_dusk.png", (112, 176), transparent=False, crop=False)

    banner = canvas((270, 120))
    draw = ImageDraw.Draw(banner)
    draw.rectangle((0, 0, 269, 11), fill=rgba(OUTLINE))
    draw.rectangle((0, 2, 269, 8), fill=rgba(WOOD))
    draw.line((0, 2, 269, 2), fill=rgba(WOOD_LIGHT))
    sky = Image.open(OUT / "bg/bg_sky_dusk.png").resize((42, 66), Image.Resampling.NEAREST)
    window = Image.open(OUT / "bg/bg_window_arch.png").resize((42, 66), Image.Resampling.NEAREST)
    lantern = Image.open(OUT / "props/prop_lantern_00.png")
    ivy_left = Image.open(OUT / "props/prop_ivy_side_l.png").resize((24, 96), Image.Resampling.NEAREST)
    ivy_right = Image.open(OUT / "props/prop_ivy_side_r.png").resize((24, 96), Image.Resampling.NEAREST)
    banner.alpha_composite(sky, (8, 12))
    banner.alpha_composite(window, (8, 12))
    banner.alpha_composite(lantern, (119, 8))
    banner.alpha_composite(ivy_left, (52, 8))
    banner.alpha_composite(ivy_right, (194, 8))
    save_asset(banner, "bg/bg_banner_mobile_top.png", (270, 120))


def make_props() -> None:
    right = Image.open(RAW_DIR / RAW["props_right"])
    w, h = right.size
    cells = {
        "prop_fireplace": (0, 0, w // 2, h // 2),
        "prop_bookshelf": (w // 2, 0, w, h // 2),
        "prop_mug": (0, h // 2, w // 2, h),
        "prop_rug": (w // 2, h // 2, w, h),
    }
    sizes = {"prop_fireplace": (128, 144), "prop_bookshelf": (64, 96), "prop_mug": (24, 20), "prop_rug": (64, 56)}
    for name, box in cells.items():
        convert_image(right.crop(box), f"props/{name}_00.png" if name == "prop_fireplace" else f"props/{name}.png", sizes[name])

    fireplace = Image.open(OUT / "props/prop_fireplace_00.png")
    for frame in range(1, 4):
        image = fireplace.copy()
        draw = ImageDraw.Draw(image)
        x = 62 + (frame % 2)
        y = 67 - (frame == 2)
        draw.polygon(((x, y + 15), (x - 4, y + 10), (x - 2, y + 4), (x, y), (x + 2, y + 6), (x + 5, y + 11)), fill=rgba(FIRE_LIGHT))
        draw.rectangle((x - 1, y + 8, x + 1, y + 14), fill=rgba(LIGHT))
        save_asset(image, f"props/prop_fireplace_{frame:02d}.png", (128, 144))

    left = Image.open(RAW_DIR / RAW["props_left"])
    w, h = left.size
    convert_image(left.crop((0, 0, w // 2, h // 2)), "props/prop_vase_flowers.png", (56, 72))
    convert_image(left.crop((w // 2, 0, w, h // 2)), "props/prop_candle_00.png", (16, 32))
    convert_image(left.crop((0, h // 2, w // 2, h)), "props/prop_books.png", (48, 24))
    candle = Image.open(OUT / "props/prop_candle_00.png")
    for frame in range(1, 3):
        image = candle.copy()
        flame_box = (4, 0, 12, 9)
        flame = candle.crop(flame_box)
        ImageDraw.Draw(image).rectangle(flame_box, fill=(0, 0, 0, 0))
        image.alpha_composite(flame, (4 + (-1 if frame == 1 else 1), 0))
        save_asset(image, f"props/prop_candle_{frame:02d}.png", (16, 32))

    convert_raw("stage", "props/prop_stage_mini.png", (240, 200))
    sheet = Image.open(RAW_DIR / RAW["lantern_ivy"])
    convert_image(sheet.crop((0, 0, 768, 512)), "props/prop_lantern_00.png", (32, 48))
    lantern = Image.open(OUT / "props/prop_lantern_00.png")
    shifted = canvas((32, 48))
    shifted.alpha_composite(lantern.crop((0, 0, 32, 12)), (0, 0))
    shifted.alpha_composite(lantern.crop((0, 12, 32, 48)), (1, 12))
    save_asset(shifted, "props/prop_lantern_01.png", (32, 48))

    ivy_boxes = {
        "prop_ivy_top_a": ((780, 45, 1450, 195), (96, 40)),
        "prop_ivy_top_b": ((780, 190, 1450, 335), (96, 40)),
        "prop_ivy_top_c": ((780, 325, 1450, 475), (96, 40)),
        "prop_ivy_side_l": ((45, 475, 310, 1005), (40, 160)),
        "prop_ivy_side_r": ((350, 475, 630, 1005), (40, 160)),
        "prop_ivy_corner_bl": ((750, 650, 1140, 1005), (64, 64)),
        "prop_ivy_corner_br": ((1130, 650, 1510, 1005), (64, 64)),
    }
    for name, (box, size) in ivy_boxes.items():
        convert_image(sheet.crop(box), f"props/{name}.png", size)


def make_characters() -> None:
    source = Image.open(RAW_DIR / RAW["characters"])
    w, h = source.size
    names = ("cat", "robot", "mushroom", "bird", "spirit", "ghost", "fox", "frog", "owl")
    for index, name in enumerate(names):
        col, row = index % 3, index // 3
        box = (col * w // 3, row * h // 3, (col + 1) * w // 3, (row + 1) * h // 3)
        convert_image(source.crop(box), f"chars/char_{name}_bust.png", (64, 64))
    spirit = Image.open(OUT / "chars/char_spirit_bust.png").convert("RGBA")
    spirit_pixels = spirit.load()
    for y in range(spirit.height):
        for x in range(spirit.width):
            red, green, blue, alpha = spirit_pixels[x, y]
            if alpha and (red, green, blue) in (IVORY, PARCHMENT, LIGHT):
                spirit_pixels[x, y] = rgba(PURPLE)
            elif alpha and (red, green, blue) in (STONE, STONE_LIGHT, STONE_DARK):
                spirit_pixels[x, y] = rgba(DUSK_DARK)
    save_asset(spirit, "chars/char_spirit_bust.png", (64, 64))


def make_cards() -> None:
    source = Image.open(RAW_DIR / RAW["cards"])
    w, h = source.size
    cards = {
        "card_face_blank": (0, 0, w // 2, h // 2),
        "card_back": (w // 2, 0, w, h // 2),
        "card_slot_empty": (0, h // 2, w // 2, h),
    }
    for name, box in cards.items():
        convert_image(source.crop(box), f"cards/{name}.png", (40, 56))
    card_back = Image.open(OUT / "cards/card_back.png").convert("RGBA")
    back_colors = {RED: FELT, FIRE_LIGHT: FELT_LIGHT, RED_DARK: FELT_DARK}
    back_pixels = card_back.load()
    for y in range(card_back.height):
        for x in range(card_back.width):
            red, green, blue, alpha = back_pixels[x, y]
            if alpha and (red, green, blue) in back_colors:
                back_pixels[x, y] = rgba(back_colors[(red, green, blue)])
    save_asset(card_back, "cards/card_back.png", (40, 56))

    suits = canvas((48, 18))
    draw = ImageDraw.Draw(suits)
    shapes = [
        ((6, 1), (2, 6), (1, 8), (3, 10), (5, 9), (5, 11), (7, 11), (7, 9), (9, 10), (11, 8), (10, 6)),
        ((6, 2), (3, 0), (1, 2), (1, 5), (6, 11), (11, 5), (11, 2), (9, 0)),
        ((6, 1), (4, 1), (4, 4), (1, 4), (1, 7), (4, 7), (4, 10), (5, 10), (5, 11), (7, 11), (7, 10), (8, 10), (8, 7), (11, 7), (11, 4), (8, 4), (8, 1)),
        ((6, 0), (10, 6), (6, 12), (2, 6)),
    ]
    for index, points in enumerate(shapes):
        color = RED if index in (1, 3) else OUTLINE
        draw.polygon(points, fill=rgba(color))
        small = [(x // 2 + index * 12, 12 + y // 4) for x, y in points]
        draw.polygon(small, fill=rgba(color))
        if index < 3:
            draw.polygon([(x + 12, y) for x, y in points], fill=rgba(RED if (index + 1) in (1, 3) else OUTLINE))
    # Rebuild each suit in its own 12px cell.
    suits = canvas((48, 18))
    for index, points in enumerate(shapes):
        cell = canvas((12, 12))
        ImageDraw.Draw(cell).polygon(points, fill=rgba(RED if index in (1, 3) else OUTLINE))
        suits.alpha_composite(cell, (index * 12, 0))
        suits.alpha_composite(cell.resize((6, 6), Image.Resampling.BOX), (index * 12 + 3, 12))
    save_asset(suits, "cards/card_suits.png", (48, 18))

    glyphs = {
        "A": ("01110", "10001", "10001", "11111", "10001", "10001", "10001"),
        "2": ("01110", "10001", "00001", "00010", "00100", "01000", "11111"),
        "3": ("11110", "00001", "00001", "01110", "00001", "00001", "11110"),
        "4": ("00010", "00110", "01010", "10010", "11111", "00010", "00010"),
        "5": ("11111", "10000", "10000", "11110", "00001", "00001", "11110"),
        "6": ("01110", "10000", "10000", "11110", "10001", "10001", "01110"),
        "7": ("11111", "00001", "00010", "00100", "01000", "01000", "01000"),
        "8": ("01110", "10001", "10001", "01110", "10001", "10001", "01110"),
        "9": ("01110", "10001", "10001", "01111", "00001", "00001", "01110"),
        "J": ("00111", "00010", "00010", "00010", "10010", "10010", "01100"),
        "Q": ("01110", "10001", "10001", "10001", "10101", "10010", "01101"),
        "K": ("10001", "10010", "10100", "11000", "10100", "10010", "10001"),
    }
    ranks = canvas((91, 18))
    order = ["A", *map(str, range(2, 11)), "J", "Q", "K"]
    for index, rank in enumerate(order):
        for row, color in enumerate((OUTLINE, RED)):
            if rank == "10":
                patterns = (("010", "110", "010", "010", "010", "010", "111"), glyphs["8"])
                for digit, pattern in zip((0, 4), (patterns[0], ("011", "101", "101", "101", "101", "101", "011"))):
                    for y, line in enumerate(pattern):
                        for x, bit in enumerate(line):
                            if bit == "1":
                                ranks.putpixel((index * 7 + digit + x, row * 9 + 1 + y), rgba(color))
            else:
                for y, line in enumerate(glyphs[rank]):
                    for x, bit in enumerate(line):
                        if bit == "1":
                            ranks.putpixel((index * 7 + 1 + x, row * 9 + 1 + y), rgba(color))
    save_asset(ranks, "cards/card_ranks.png", (91, 18))

    source = Image.open(RAW_DIR / RAW["chips"])
    w, h = source.size
    for index, name in enumerate(("ivory", "green", "blue", "red", "gold")):
        convert_image(source.crop((index * w // 5, 0, (index + 1) * w // 5, h)), f"cards/chip_single_{name}.png", (12, 8))
    stack = canvas((20, 18))
    for name, position in (("blue", (1, 8)), ("red", (7, 5)), ("gold", (4, 0))):
        chip = Image.open(OUT / f"cards/chip_single_{name}.png")
        stack.alpha_composite(chip, position)
    save_asset(stack, "cards/chip_stack.png", (20, 18))


def make_seats() -> None:
    frame = canvas((72, 72))
    draw = ImageDraw.Draw(frame)
    draw.ellipse((1, 1, 70, 70), fill=rgba(OUTLINE))
    draw.ellipse((3, 3, 68, 68), fill=rgba(PAPER_SHADOW))
    draw.ellipse((5, 5, 66, 66), fill=rgba(PANEL))
    draw.ellipse((7, 7, 64, 64), fill=rgba(FELT_DARK))
    draw.arc((6, 6, 65, 65), 190, 320, fill=rgba(PARCHMENT))
    save_asset(frame, "ui/seat_frame.png", (72, 72))
    for name, color in (("active", MINT), ("me", GOLD)):
        ring = canvas((76, 76))
        draw = ImageDraw.Draw(ring)
        draw.ellipse((2, 2, 73, 73), outline=rgba(OUTLINE), width=3)
        draw.ellipse((4, 4, 71, 71), outline=rgba(color), width=2)
        for angle in range(0, 360, 45):
            x = round(37.5 + 35 * math.cos(math.radians(angle)))
            y = round(37.5 + 35 * math.sin(math.radians(angle)))
            draw.rectangle((x - 1, y - 1, x + 1, y + 1), fill=rgba(LIGHT if name == "me" else color))
        save_asset(ring, f"ui/seat_ring_{name}.png", (76, 76))
    font = ImageFont.load_default()
    for name, text, color in (("dealer", "D", IVORY), ("sb", "SB", BLUE), ("bb", "BB", GOLD)):
        badge = canvas((14, 14))
        draw = ImageDraw.Draw(badge)
        draw.ellipse((0, 0, 13, 13), fill=rgba(OUTLINE))
        draw.ellipse((2, 2, 11, 11), fill=rgba(color))
        draw.text((7, 7), text, font=font, fill=rgba(OUTLINE), anchor="mm")
        save_asset(badge, f"ui/badge_{name}.png", (14, 14))


def make_ui() -> None:
    save_asset(stepped_panel((64, 28), WOOD_DARK), "ui/ui_topbar.png", (64, 28), nine_slice=[8, 8, 8, 8])
    ledge = stepped_panel((64, 16), WOOD, corner=1)
    save_asset(ledge, "ui/ui_ledge.png", (64, 16), nine_slice=[8, 8, 0, 0])
    save_asset(stepped_panel((48, 48), WOOD), "ui/ui_panel_wood.png", (48, 48), nine_slice=[12, 12, 12, 12])
    save_asset(stepped_panel((48, 48), PARCHMENT, OUTLINE, IVORY), "ui/ui_panel_parchment.png", (48, 48), nine_slice=[10, 10, 10, 10])
    save_asset(stepped_panel((32, 32), FELT_DARK, OUTLINE, FELT_LIGHT), "ui/ui_panel_inset.png", (32, 32), nine_slice=[6, 6, 6, 6])

    for kind, base, edge in (("primary", FELT_LIGHT, MINT), ("secondary", WOOD, GOLD)):
        for state in ("normal", "hover", "pressed", "disabled"):
            fill = base
            highlight = edge
            if state == "hover":
                fill = FELT_HI if kind == "primary" else WOOD_LIGHT
            elif state == "pressed":
                fill = FELT_DARK if kind == "primary" else WOOD_DARK
                highlight = GOLD_SHADOW
            elif state == "disabled":
                fill = STONE_DARK
                highlight = STONE
            save_asset(stepped_panel((48, 20), fill, OUTLINE, highlight), f"ui/ui_btn_{kind}_{state}.png", (48, 20), nine_slice=[8, 8, 6, 8])

    focus = canvas((24, 24))
    draw = ImageDraw.Draw(focus)
    for x in range(2, 22, 4):
        draw.line((x, 1, min(x + 1, 22), 1), fill=rgba(GOLD))
        draw.line((x, 22, min(x + 1, 22), 22), fill=rgba(GOLD))
    for y in range(2, 22, 4):
        draw.line((1, y, 1, min(y + 1, 22)), fill=rgba(GOLD))
        draw.line((22, y, 22, min(y + 1, 22)), fill=rgba(GOLD))
    save_asset(focus, "ui/ui_focus_ring.png", (24, 24), nine_slice=[6, 6, 6, 6])
    for state, fill in (("active", PARCHMENT), ("idle", WOOD_DARK)):
        save_asset(stepped_panel((40, 16), fill, OUTLINE, GOLD if state == "active" else WOOD), f"ui/ui_tab_{state}.png", (40, 16), nine_slice=[6, 6, 4, 4])
    save_asset(stepped_panel((24, 20), IVORY, OUTLINE, PARCHMENT), "ui/ui_bubble.png", (24, 20), nine_slice=[6, 6, 6, 6])
    for direction in ("up", "down", "left", "right"):
        tail = canvas((8, 6))
        draw = ImageDraw.Draw(tail)
        points = {
            "up": ((0, 5), (4, 0), (7, 5)),
            "down": ((0, 0), (4, 5), (7, 0)),
            "left": ((7, 0), (1, 3), (7, 5)),
            "right": ((0, 0), (6, 3), (0, 5)),
        }[direction]
        draw.polygon(points, fill=rgba(OUTLINE))
        inner = tuple((round(4 + (x - 4) * .6), round(3 + (y - 3) * .6)) for x, y in points)
        draw.polygon(inner, fill=rgba(IVORY))
        save_asset(tail, f"ui/ui_bubble_tail_{direction}.png", (8, 6))
    save_asset(stepped_panel((32, 12), PANEL, OUTLINE, BLUE, 1), "ui/ui_action_tag.png", (32, 12), nine_slice=[6, 6, 4, 4])
    for state, color in (("live", RED), ("replay", PARCHMENT), ("script", BLUE), ("me", GOLD)):
        save_asset(stepped_panel((16, 10), color, OUTLINE, IVORY, 1), f"ui/ui_badge_{state}.png", (16, 10), nine_slice=[4, 4, 4, 4])
    for side in ("l", "r"):
        leaf = canvas((16, 10))
        draw = ImageDraw.Draw(leaf)
        draw.line((1, 8, 14, 2), fill=rgba(IVY_DARK), width=2)
        for x, y in ((3, 6), (7, 4), (11, 2)):
            draw.polygon(((x, y), (x + 2, y - 2), (x + 4, y), (x + 2, y + 2)), fill=rgba(IVY))
        if side == "r":
            leaf = leaf.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        save_asset(leaf, f"ui/ui_title_leaf_{side}.png", (16, 10))
    divider = canvas((8, 8))
    draw = ImageDraw.Draw(divider)
    draw.line((3, 0, 3, 7), fill=rgba(PAPER_SHADOW))
    draw.polygon(((3, 2), (6, 4), (3, 6), (1, 4)), fill=rgba(GOLD))
    save_asset(divider, "ui/ui_divider_dot.png", (8, 8))


def icon_base() -> tuple[Image.Image, ImageDraw.ImageDraw]:
    image = canvas((16, 16))
    return image, ImageDraw.Draw(image)


def make_icons() -> None:
    def save(name: str, draw_symbol) -> None:
        image, draw = icon_base()
        draw_symbol(draw)
        save_asset(image, f"icons/icon_{name}.png", (16, 16))

    def line(draw, points, color=IVORY, width=2):
        draw.line(points, fill=rgba(OUTLINE), width=width + 2)
        draw.line(points, fill=rgba(color), width=width)

    save("agent", lambda d: (d.rectangle((3, 3, 12, 12), fill=rgba(OUTLINE)), d.rectangle((5, 5, 10, 10), fill=rgba(BLUE)), d.point((1, 1), fill=rgba(GOLD)), line(d, (2, 2, 4, 4), GOLD, 1)))
    save("settings", lambda d: (d.ellipse((2, 2, 13, 13), fill=rgba(OUTLINE)), d.ellipse((4, 4, 11, 11), fill=rgba(STONE)), d.ellipse((6, 6, 9, 9), fill=rgba(OUTLINE))))
    save("rules", lambda d: (d.rectangle((2, 2, 13, 13), fill=rgba(OUTLINE)), d.rectangle((3, 3, 7, 12), fill=rgba(PARCHMENT)), d.rectangle((8, 3, 12, 12), fill=rgba(IVORY)), line(d, (8, 3, 8, 12), GOLD, 1)))
    save("log", lambda d: (d.rectangle((3, 2, 12, 13), fill=rgba(OUTLINE)), d.rectangle((4, 3, 11, 12), fill=rgba(PARCHMENT)), line(d, (5, 6, 10, 6), WOOD, 1), line(d, (5, 9, 9, 9), WOOD, 1)))
    save("replay", lambda d: (line(d, ((12, 4), (5, 4), (3, 7), (5, 10), (11, 10)), MINT), d.polygon(((2, 2), (7, 3), (4, 7)), fill=rgba(MINT))))
    save("play", lambda d: (d.polygon(((4, 2), (13, 8), (4, 14)), fill=rgba(OUTLINE)), d.polygon(((5, 4), (11, 8), (5, 12)), fill=rgba(MINT))))
    save("pause", lambda d: (d.rectangle((3, 2, 6, 13), fill=rgba(OUTLINE)), d.rectangle((9, 2, 12, 13), fill=rgba(OUTLINE)), d.rectangle((4, 3, 5, 12), fill=rgba(IVORY)), d.rectangle((10, 3, 11, 12), fill=rgba(IVORY))))
    save("back", lambda d: (line(d, ((13, 8), (3, 8)), IVORY), line(d, ((3, 8), (7, 3)), IVORY), line(d, ((3, 8), (7, 13)), IVORY)))
    save("menu", lambda d: [line(d, (3, y, 13, y), IVORY) for y in (4, 8, 12)])
    save("close", lambda d: (line(d, (3, 3, 12, 12), RED), line(d, (12, 3, 3, 12), RED)))
    save("sound_on", lambda d: (d.polygon(((2, 6), (5, 6), (9, 2), (9, 13), (5, 10), (2, 10)), fill=rgba(IVORY)), line(d, (11, 5, 13, 8), MINT, 1), line(d, (13, 8, 11, 11), MINT, 1)))
    save("sound_off", lambda d: (d.polygon(((2, 6), (5, 6), (9, 2), (9, 13), (5, 10), (2, 10)), fill=rgba(STONE)), line(d, (10, 5, 14, 11), RED, 1), line(d, (14, 5, 10, 11), RED, 1)))
    save("lock", lambda d: (d.arc((4, 1, 11, 9), 180, 360, fill=rgba(GOLD), width=2), d.rectangle((2, 6, 13, 14), fill=rgba(OUTLINE)), d.rectangle((4, 7, 11, 12), fill=rgba(GOLD)), d.point((8, 10), fill=rgba(OUTLINE))))
    save("eye", lambda d: (d.polygon(((1, 8), (5, 4), (10, 4), (14, 8), (10, 12), (5, 12)), fill=rgba(OUTLINE)), d.ellipse((4, 5, 11, 11), fill=rgba(IVORY)), d.ellipse((6, 6, 9, 10), fill=rgba(BLUE))))
    save("check", lambda d: line(d, ((2, 8), (6, 12), (13, 3)), MINT, 2))
    save("hourglass", lambda d: (line(d, (3, 2, 12, 2), GOLD, 1), line(d, (3, 13, 12, 13), GOLD, 1), d.polygon(((4, 3), (11, 3), (8, 8), (11, 12), (4, 12), (7, 8)), fill=rgba(PARCHMENT))))
    save("crown", lambda d: (d.polygon(((2, 4), (5, 7), (8, 2), (11, 7), (14, 4), (12, 13), (4, 13)), fill=rgba(OUTLINE)), d.polygon(((4, 6), (6, 9), (8, 5), (10, 9), (12, 6), (11, 11), (5, 11)), fill=rgba(GOLD))))
    save("chip", lambda d: (d.ellipse((2, 2, 13, 13), fill=rgba(OUTLINE)), d.ellipse((4, 4, 11, 11), fill=rgba(GOLD)), d.rectangle((6, 6, 9, 9), fill=rgba(GOLD_SHADOW))))
    save("fold", lambda d: (line(d, (3, 3, 12, 12), RED), line(d, (12, 3, 3, 12), RED), d.rectangle((1, 1, 14, 14), outline=rgba(PARCHMENT))))
    save("speech", lambda d: (d.rectangle((1, 2, 14, 11), fill=rgba(OUTLINE)), d.rectangle((3, 4, 12, 9), fill=rgba(IVORY)), d.polygon(((4, 11), (4, 14), (8, 11)), fill=rgba(OUTLINE))))
    save("copy", lambda d: (d.rectangle((2, 2, 10, 11), fill=rgba(OUTLINE)), d.rectangle((5, 5, 13, 14), fill=rgba(OUTLINE)), d.rectangle((6, 6, 12, 13), fill=rgba(PARCHMENT)), d.rectangle((3, 3, 9, 9), fill=rgba(IVORY))))
    save("invite", lambda d: (d.rectangle((1, 3, 14, 13), fill=rgba(OUTLINE)), d.polygon(((2, 4), (8, 9), (13, 4), (13, 12), (2, 12)), fill=rgba(PARCHMENT)), line(d, (2, 4, 8, 9), GOLD, 1), line(d, (13, 4, 8, 9), GOLD, 1)))
    save("friend", lambda d: (d.ellipse((5, 1, 10, 6), fill=rgba(GOLD)), d.polygon(((2, 14), (3, 8), (7, 6), (12, 8), (13, 14)), fill=rgba(MINT)), d.ellipse((4, 0, 11, 7), outline=rgba(OUTLINE))))
    save("message", lambda d: (d.rectangle((1, 2, 14, 12), fill=rgba(OUTLINE)), d.rectangle((3, 4, 12, 10), fill=rgba(BLUE)), d.polygon(((3, 12), (3, 15), (7, 12)), fill=rgba(OUTLINE)), d.point((6, 7), fill=rgba(IVORY)), d.point((9, 7), fill=rgba(IVORY))))
    save("bell", lambda d: (d.polygon(((3, 11), (4, 5), (6, 2), (9, 2), (11, 5), (12, 11)), fill=rgba(GOLD)), line(d, (2, 12, 13, 12), OUTLINE, 1), d.ellipse((6, 12, 9, 15), fill=rgba(GOLD_SHADOW))))
    save("tavern", lambda d: (d.rectangle((2, 4, 10, 13), fill=rgba(OUTLINE)), d.rectangle((3, 5, 9, 12), fill=rgba(PARCHMENT)), d.rectangle((10, 6, 14, 11), outline=rgba(GOLD), width=2), line(d, (4, 3, 9, 3), IVORY, 1), d.polygon(((5, 8), (7, 6), (9, 8), (7, 10)), fill=rgba(IVY))))


def make_effects() -> None:
    glow = canvas((64, 64))
    draw = ImageDraw.Draw(glow)
    for box, alpha in (((2, 2, 61, 61), 16), ((10, 10, 53, 53), 28), ((18, 18, 45, 45), 48), ((26, 26, 37, 37), 72)):
        draw.ellipse(box, fill=rgba(GOLD, alpha))
    save_asset(glow, "fx/light_glow_warm.png", (64, 64), allow_semi_alpha=True)


def make_posters_and_brand() -> None:
    frame = stepped_panel((136, 176), WOOD_DARK, OUTLINE, WOOD_LIGHT, 3)
    draw = ImageDraw.Draw(frame)
    draw.rectangle((12, 12, 123, 163), fill=rgba(PARCHMENT), outline=rgba(GOLD_SHADOW), width=2)
    for x, y in ((7, 7), (128, 7), (7, 168), (128, 168)):
        draw.rectangle((x - 1, y - 1, x + 1, y + 1), fill=rgba(STONE_LIGHT))
    save_asset(frame, "posters/poster_frame.png", (136, 176), nine_slice=[14, 14, 14, 14])

    poster = stepped_panel((112, 80), FELT_DARK, OUTLINE, GOLD, 2)
    back = Image.open(OUT / "cards/card_back.png").resize((30, 42), Image.Resampling.NEAREST)
    face = Image.open(OUT / "cards/card_face_blank.png").resize((30, 42), Image.Resampling.NEAREST)
    poster.alpha_composite(back, (18, 17))
    poster.alpha_composite(face, (42, 13))
    stack = Image.open(OUT / "cards/chip_stack.png").resize((30, 27), Image.Resampling.NEAREST)
    poster.alpha_composite(stack, (68, 36))
    draw = ImageDraw.Draw(poster)
    draw.polygon(((7, 60), (12, 53), (17, 55), (20, 62), (16, 67), (10, 67)), fill=rgba(OUTLINE))
    for x, y in ((8, 52), (13, 49), (18, 52)):
        draw.ellipse((x - 2, y - 2, x + 2, y + 2), fill=rgba(OUTLINE))
    save_asset(poster, "posters/poster_poker.png", (112, 80))

    icon = Image.open(OUT / "icons/icon_tavern.png")
    save_asset(icon, "icons/brand_icon.png", (16, 16))
    wordmark = canvas((200, 40))
    draw = ImageDraw.Draw(wordmark)
    font_path = Path("C:/Windows/Fonts/simsun.ttc")
    if font_path.exists():
        font = ImageFont.truetype(str(font_path), 27)
        draw.text((103, 20), "A 镇酒馆", font=font, anchor="mm", fill=rgba(GOLD), stroke_width=2, stroke_fill=rgba(OUTLINE))
        draw.line((8, 35, 192, 35), fill=rgba(GOLD_SHADOW))
        draw.polygon(((4, 33), (8, 30), (12, 33), (8, 36)), fill=rgba(IVY))
        draw.polygon(((188, 33), (192, 30), (196, 33), (192, 36)), fill=rgba(IVY))
    else:
        mug = Image.open(OUT / "icons/icon_tavern.png").resize((32, 32), Image.Resampling.NEAREST)
        wordmark.alpha_composite(mug, (84, 4))
    save_asset(wordmark, "icons/brand_wordmark.png", (200, 40))


def copy_raw_masters() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    for filename in RAW.values():
        source = RAW_SOURCE / filename
        if not source.exists():
            raise FileNotFoundError(source)
        shutil.copy2(source, RAW_DIR / filename)


def main() -> None:
    copy_raw_masters()
    OUT.mkdir(parents=True, exist_ok=True)
    PREVIEWS.mkdir(parents=True, exist_ok=True)
    make_props()
    make_backgrounds()
    make_characters()
    make_cards()
    make_seats()
    make_ui()
    make_icons()
    make_effects()
    make_posters_and_brand()
    MANIFEST.write_text(json.dumps(dict(sorted(manifest.items())), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Built {len(manifest)} P0 assets in {OUT}")
    print(f"Manifest: {MANIFEST}")
    print(f"Previews: {PREVIEWS}")


if __name__ == "__main__":
    main()
