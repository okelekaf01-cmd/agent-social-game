from __future__ import annotations

import json
from pathlib import Path

from PIL import Image

from pixelize import DEFAULT_PALETTE, load_palette, validate_image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "clients" / "cocos" / "assets" / "resources" / "pixel"
MANIFEST = ROOT / "tools" / "pixel-p0-manifest.json"


def expected_assets() -> dict[str, tuple[int, int]]:
    expected = {
        "bg/bg_wall_felt.png": (128, 128),
        "bg/bg_frame_beams.png": (768, 432),
        "bg/bg_window_arch.png": (112, 176),
        "bg/bg_sky_dusk.png": (112, 176),
        "bg/bg_banner_mobile_top.png": (270, 120),
        "props/prop_bookshelf.png": (64, 96),
        "props/prop_mug.png": (24, 20),
        "props/prop_rug.png": (64, 56),
        "props/prop_vase_flowers.png": (56, 72),
        "props/prop_books.png": (48, 24),
        "props/prop_stage_mini.png": (240, 200),
        "props/prop_ivy_top_a.png": (96, 40),
        "props/prop_ivy_top_b.png": (96, 40),
        "props/prop_ivy_top_c.png": (96, 40),
        "props/prop_ivy_side_l.png": (40, 160),
        "props/prop_ivy_side_r.png": (40, 160),
        "props/prop_ivy_corner_bl.png": (64, 64),
        "props/prop_ivy_corner_br.png": (64, 64),
        "cards/card_face_blank.png": (40, 56),
        "cards/card_back.png": (40, 56),
        "cards/card_slot_empty.png": (40, 56),
        "cards/card_suits.png": (48, 18),
        "cards/card_ranks.png": (91, 18),
        "cards/chip_stack.png": (20, 18),
        "ui/seat_frame.png": (72, 72),
        "ui/seat_ring_active.png": (76, 76),
        "ui/seat_ring_me.png": (76, 76),
        "ui/badge_dealer.png": (14, 14),
        "ui/badge_sb.png": (14, 14),
        "ui/badge_bb.png": (14, 14),
        "ui/ui_topbar.png": (64, 28),
        "ui/ui_ledge.png": (64, 16),
        "ui/ui_panel_wood.png": (48, 48),
        "ui/ui_panel_parchment.png": (48, 48),
        "ui/ui_panel_inset.png": (32, 32),
        "ui/ui_focus_ring.png": (24, 24),
        "ui/ui_bubble.png": (24, 20),
        "ui/ui_action_tag.png": (32, 12),
        "ui/ui_divider_dot.png": (8, 8),
        "fx/light_glow_warm.png": (64, 64),
        "posters/poster_frame.png": (136, 176),
        "posters/poster_poker.png": (112, 80),
        "icons/brand_wordmark.png": (200, 40),
        "icons/brand_icon.png": (16, 16),
    }
    for frame in range(4):
        expected[f"props/prop_fireplace_{frame:02d}.png"] = (128, 144)
    for frame in range(3):
        expected[f"props/prop_candle_{frame:02d}.png"] = (16, 32)
    for frame in range(2):
        expected[f"props/prop_lantern_{frame:02d}.png"] = (32, 48)
    for name in ("cat", "robot", "mushroom", "bird", "spirit", "ghost", "fox", "frog", "owl"):
        expected[f"chars/char_{name}_bust.png"] = (64, 64)
    for name in ("red", "ivory", "blue", "green", "gold"):
        expected[f"cards/chip_single_{name}.png"] = (12, 8)
    for kind in ("primary", "secondary"):
        for state in ("normal", "hover", "pressed", "disabled"):
            expected[f"ui/ui_btn_{kind}_{state}.png"] = (48, 20)
    for state in ("active", "idle"):
        expected[f"ui/ui_tab_{state}.png"] = (40, 16)
    for direction in ("up", "down", "left", "right"):
        expected[f"ui/ui_bubble_tail_{direction}.png"] = (8, 6)
    for state in ("live", "replay", "script", "me"):
        expected[f"ui/ui_badge_{state}.png"] = (16, 10)
    for side in ("l", "r"):
        expected[f"ui/ui_title_leaf_{side}.png"] = (16, 10)
    icons = (
        "agent", "settings", "rules", "log", "replay", "play", "pause", "back", "menu", "close",
        "sound_on", "sound_off", "lock", "eye", "check", "hourglass", "crown", "chip", "fold",
        "speech", "copy", "invite", "friend", "message", "bell", "tavern",
    )
    for name in icons:
        expected[f"icons/icon_{name}.png"] = (16, 16)
    return expected


def main() -> None:
    expected = expected_assets()
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    actual = {path.relative_to(ASSETS).as_posix() for path in ASSETS.rglob("*.png")}
    errors = []
    for relative in sorted(set(expected) - actual):
        errors.append(f"Missing: {relative}")
    for relative in sorted(actual - set(expected)):
        errors.append(f"Unexpected: {relative}")
    if set(manifest) != actual:
        errors.append("Manifest and asset files differ")
    colors = load_palette(DEFAULT_PALETTE)
    for relative, size in sorted(expected.items()):
        path = ASSETS / relative
        if not path.exists():
            continue
        with Image.open(path) as source:
            image = source.convert("RGBA")
        allow_semi = relative == "fx/light_glow_warm.png"
        errors.extend(f"{relative}: {error}" for error in validate_image(image, size, colors, allow_semi))
        entry = manifest.get(relative, {})
        if entry.get("size") != list(size):
            errors.append(f"{relative}: manifest size mismatch")
        meta_path = ASSETS / f"{relative}.meta"
        if not meta_path.exists():
            errors.append(f"{relative}: Creator metadata missing")
            continue
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        submetas = list(meta.get("subMetas", {}).values())
        texture = next((item for item in submetas if item.get("importer") == "texture"), None)
        sprite = next((item for item in submetas if item.get("importer") == "sprite-frame"), None)
        if not texture or not sprite:
            errors.append(f"{relative}: texture or SpriteFrame subasset missing")
            continue
        texture_data = texture["userData"]
        expected_wrap = entry.get("wrapMode", "clamp-to-edge")
        for key, value in (("wrapModeS", expected_wrap), ("wrapModeT", expected_wrap), ("minfilter", "nearest"), ("magfilter", "nearest"), ("mipfilter", "none")):
            if texture_data.get(key) != value:
                errors.append(f"{relative}: {key}={texture_data.get(key)!r}, expected {value!r}")
        sprite_data = sprite["userData"]
        if sprite_data.get("trimType") != "none" or sprite_data.get("packable") is not False:
            errors.append(f"{relative}: trim must be disabled and atlas packing opt-in")
        if (sprite_data.get("width"), sprite_data.get("height")) != size:
            errors.append(f"{relative}: SpriteFrame dimensions mismatch")
        borders = entry.get("nineSlice", [0, 0, 0, 0])
        actual_borders = [sprite_data.get(key) for key in ("borderTop", "borderBottom", "borderLeft", "borderRight")]
        if actual_borders != borders:
            errors.append(f"{relative}: 9-slice borders {actual_borders} != {borders}")
    if manifest.get("bg/bg_wall_felt.png", {}).get("wrapMode") != "repeat":
        errors.append("bg/bg_wall_felt.png: repeat wrapping missing")
    nine_slice_count = sum("nineSlice" in entry for entry in manifest.values())
    if nine_slice_count != 23:
        errors.append(f"Expected 23 nine-slice assets, got {nine_slice_count}")
    if errors:
        print("\n".join(errors))
        raise SystemExit(1)
    print(f"Valid: {len(actual)} P0 assets, 32-color palette, dimensions and alpha")
    print(f"Valid: {nine_slice_count} nine-slice declarations and seamless felt metadata")


if __name__ == "__main__":
    main()
