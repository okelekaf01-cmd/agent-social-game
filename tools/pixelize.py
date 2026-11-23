from __future__ import annotations

import argparse
from collections import Counter
from pathlib import Path

from PIL import Image

RGB = tuple[int, int, int]
OUTLINE: RGB = (26, 20, 16)
DEFAULT_PALETTE = Path(__file__).with_name("palette-v1.gpl")


def parse_size(value: str) -> tuple[int, int]:
    try:
        width, height = (int(part) for part in value.lower().split("x", 1))
    except ValueError as error:
        raise argparse.ArgumentTypeError("Size must be WIDTHxHEIGHT") from error
    if width <= 0 or height <= 0:
        raise argparse.ArgumentTypeError("Size must be positive")
    return width, height


def load_palette(path: Path) -> list[RGB]:
    colors: list[RGB] = []
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or line.startswith(("GIMP", "Name:", "Columns:")):
            continue
        parts = line.split()
        if len(parts) < 3:
            continue
        try:
            color = tuple(int(part) for part in parts[:3])
        except ValueError:
            continue
        if any(channel < 0 or channel > 255 for channel in color):
            raise ValueError(f"Invalid palette color: {line}")
        colors.append(color)
    if not 2 <= len(colors) <= 256:
        raise ValueError("Palette must contain 2–256 colors")
    if len(set(colors)) != len(colors):
        raise ValueError("Palette contains duplicate colors")
    return colors


def build_palette_image(colors: list[RGB]) -> Image.Image:
    palette = Image.new("P", (len(colors), 1))
    values = [channel for color in colors for channel in color]
    padding = list(colors[-1]) * (256 - len(colors))
    palette.putpalette(values + padding)
    for index in range(len(colors)):
        palette.putpixel((index, 0), index)
    return palette


def palette_colors(palette: Image.Image) -> list[RGB]:
    values = palette.getpalette()
    if values is None:
        raise ValueError("Palette image has no palette")
    return [tuple(values[index:index + 3]) for index in range(0, palette.width * 3, 3)]


def key_magenta(image: Image.Image, tolerance: int) -> Image.Image:
    result = image.convert("RGBA")
    border = []
    for x in range(result.width):
        border.append(result.getpixel((x, 0))[:3])
        border.append(result.getpixel((x, result.height - 1))[:3])
    for y in range(1, result.height - 1):
        border.append(result.getpixel((0, y))[:3])
        border.append(result.getpixel((result.width - 1, y))[:3])
    dominant = Counter((red // 8 * 8, green // 8 * 8, blue // 8 * 8) for red, green, blue in border).most_common(1)[0][0]
    keyed = []
    for red, green, blue, alpha in result.getdata():
        exact_key = abs(red - 255) < tolerance and green < tolerance and abs(blue - 255) < tolerance
        distance = sum((channel - reference) ** 2 for channel, reference in zip((red, green, blue), dominant))
        magenta_hue = red > 150 and blue > 120 and red > green + 60 and blue > green + 40
        if exact_key or (magenta_hue and distance <= (tolerance * 2) ** 2):
            keyed.append((0, 0, 0, 0))
        else:
            keyed.append((red, green, blue, alpha))
    result.putdata(keyed)
    return result


def fit_aspect(image: Image.Image, size: tuple[int, int]) -> Image.Image:
    target_width, target_height = size
    target_ratio = target_width / target_height
    source_ratio = image.width / image.height
    if abs(source_ratio - target_ratio) < 1e-9:
        return image
    if source_ratio < target_ratio:
        width = max(image.width, round(image.height * target_ratio))
        height = image.height
    else:
        width = image.width
        height = max(image.height, round(image.width / target_ratio))
    result = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    result.paste(image, ((width - image.width) // 2, (height - image.height) // 2), image)
    return result


def clean_isolated_pixels(image: Image.Image) -> Image.Image:
    result = image.copy()
    source = image.load()
    target = result.load()
    for y in range(image.height):
        for x in range(image.width):
            color = source[x, y]
            if color[3] == 0 or color[:3] == OUTLINE:
                continue
            orthogonal = []
            for dx, dy in ((0, -1), (-1, 0), (1, 0), (0, 1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < image.width and 0 <= ny < image.height:
                    neighbor = source[nx, ny]
                    if neighbor[3] > 0:
                        orthogonal.append(neighbor)
            if len(orthogonal) != 4 or any(neighbor == color for neighbor in orthogonal):
                continue
            neighbors = []
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if dx == 0 and dy == 0:
                        continue
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < image.width and 0 <= ny < image.height:
                        neighbor = source[nx, ny]
                        if neighbor[3] > 0:
                            neighbors.append(neighbor)
            if neighbors:
                target[x, y] = Counter(neighbors).most_common(1)[0][0]
    return result


def validate_image(
    image: Image.Image,
    size: tuple[int, int],
    colors: list[RGB],
    allow_semi_alpha: bool = False,
) -> list[str]:
    errors = []
    if image.size != size:
        errors.append(f"Expected {size[0]}x{size[1]}, got {image.width}x{image.height}")
    allowed = set(colors)
    invalid_colors = set()
    alpha_values = set()
    for red, green, blue, alpha in image.convert("RGBA").getdata():
        alpha_values.add(alpha)
        if alpha > 0 and (red, green, blue) not in allowed:
            invalid_colors.add((red, green, blue))
    if invalid_colors:
        errors.append(f"Colors outside palette: {sorted(invalid_colors)}")
    if not allow_semi_alpha and any(alpha not in (0, 255) for alpha in alpha_values):
        errors.append("Semi-transparent pixels are not allowed")
    return errors


def pixelize(
    src: Path,
    dst: Path,
    size: tuple[int, int],
    palette_img: Image.Image,
    transparent: bool = True,
    preview_scale: int = 4,
    tolerance: int = 40,
    crop: bool = True,
) -> tuple[Path, Path]:
    image = Image.open(src).convert("RGBA")
    if transparent:
        image = key_magenta(image, tolerance)
    if crop:
        bbox = image.getchannel("A").getbbox()
        if bbox:
            image = image.crop(bbox)
    image = fit_aspect(image, size)
    image = image.resize(size, Image.Resampling.BOX)
    alpha = image.getchannel("A").point(lambda value: 255 if value >= 128 else 0)
    rgb = image.convert("RGB").quantize(palette=palette_img, dither=Image.Dither.NONE).convert("RGB")
    result = rgb.convert("RGBA")
    result.putalpha(alpha)
    result = clean_isolated_pixels(result)
    errors = validate_image(result, size, palette_colors(palette_img))
    if errors:
        raise ValueError("; ".join(errors))
    dst.parent.mkdir(parents=True, exist_ok=True)
    result.save(dst)
    preview = dst.with_name(f"{dst.stem}_preview{preview_scale}x.png")
    result.resize((size[0] * preview_scale, size[1] * preview_scale), Image.Resampling.NEAREST).save(preview)
    return dst, preview


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert generated artwork to the tavern pixel palette")
    commands = parser.add_subparsers(dest="command", required=True)

    convert = commands.add_parser("convert")
    convert.add_argument("src", type=Path)
    convert.add_argument("dst", type=Path)
    convert.add_argument("--size", type=parse_size, required=True)
    convert.add_argument("--palette", type=Path, default=DEFAULT_PALETTE)
    convert.add_argument("--background", choices=("magenta", "keep"), default="magenta")
    convert.add_argument("--preview-scale", type=int, default=4)
    convert.add_argument("--tolerance", type=int, default=40)
    convert.add_argument("--no-crop", action="store_true")

    validate = commands.add_parser("validate")
    validate.add_argument("src", type=Path)
    validate.add_argument("--size", type=parse_size, required=True)
    validate.add_argument("--palette", type=Path, default=DEFAULT_PALETTE)
    validate.add_argument("--allow-semi-alpha", action="store_true")

    args = parser.parse_args()
    colors = load_palette(args.palette)
    if args.command == "convert":
        if args.preview_scale <= 0:
            parser.error("--preview-scale must be positive")
        output, preview = pixelize(
            args.src,
            args.dst,
            args.size,
            build_palette_image(colors),
            transparent=args.background == "magenta",
            preview_scale=args.preview_scale,
            tolerance=args.tolerance,
            crop=not args.no_crop,
        )
        print(f"Asset: {output}")
        print(f"Preview: {preview}")
        return

    image = Image.open(args.src).convert("RGBA")
    errors = validate_image(image, args.size, colors, args.allow_semi_alpha)
    if errors:
        for error in errors:
            print(error)
        raise SystemExit(1)
    print(f"Valid: {args.src}")


if __name__ == "__main__":
    main()
