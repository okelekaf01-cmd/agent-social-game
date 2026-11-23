import tempfile
import unittest
from pathlib import Path

from PIL import Image

from pixelize import (
    OUTLINE,
    build_palette_image,
    key_magenta,
    load_palette,
    pixelize,
    validate_image,
)


PALETTE_PATH = Path(__file__).with_name("palette-v1.gpl")


class PixelizeTests(unittest.TestCase):
    def setUp(self):
        self.colors = load_palette(PALETTE_PATH)
        self.palette = build_palette_image(self.colors)

    def test_palette_has_32_unique_colors(self):
        self.assertEqual(32, len(self.colors))
        self.assertEqual(32, len(set(self.colors)))
        for color in ((141, 226, 192), (200, 82, 74), (108, 155, 210), (242, 196, 107)):
            self.assertIn(color, self.colors)

    def test_magenta_is_removed_and_preview_is_nearest_neighbor(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "source.png"
            output = root / "asset.png"
            image = Image.new("RGBA", (8, 8), (230, 82, 185, 255))
            for y in range(2, 6):
                for x in range(2, 6):
                    image.putpixel((x, y), (*self.colors[4], 255))
            image.save(source)
            asset, preview = pixelize(source, output, (4, 4), self.palette, crop=False)
            result = Image.open(asset).convert("RGBA")
            self.assertEqual((4, 4), result.size)
            with Image.open(preview) as preview_image:
                self.assertEqual((16, 16), preview_image.size)
            self.assertEqual(0, result.getpixel((0, 0))[3])
            self.assertEqual([], validate_image(result, (4, 4), self.colors))

    def test_magenta_key_preserves_pink_red_props(self):
        image = Image.new("RGBA", (3, 3), (230, 82, 185, 255))
        image.putpixel((1, 1), (200, 82, 74, 255))
        result = key_magenta(image, 40)
        self.assertEqual(0, result.getpixel((0, 0))[3])
        self.assertEqual((200, 82, 74, 255), result.getpixel((1, 1)))

    def test_aspect_fit_pads_instead_of_stretching(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "wide.png"
            image = Image.new("RGBA", (4, 2), (*self.colors[4], 255))
            image.save(source)
            asset, _ = pixelize(source, root / "square.png", (4, 4), self.palette)
            result = Image.open(asset).convert("RGBA")
            self.assertEqual(0, result.getpixel((0, 0))[3])
            self.assertEqual(255, result.getpixel((0, 1))[3])
            self.assertEqual(255, result.getpixel((0, 2))[3])
            self.assertEqual(0, result.getpixel((0, 3))[3])

    def test_isolated_cleanup_preserves_outline(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "isolated.png"
            image = Image.new("RGBA", (5, 5), (*self.colors[4], 255))
            image.putpixel((2, 2), (*self.colors[14], 255))
            image.putpixel((1, 1), (*OUTLINE, 255))
            image.save(source)
            asset, _ = pixelize(source, root / "clean.png", (5, 5), self.palette)
            result = Image.open(asset).convert("RGBA")
            self.assertEqual((*self.colors[4], 255), result.getpixel((2, 2)))
            self.assertEqual((*OUTLINE, 255), result.getpixel((1, 1)))

    def test_near_black_quantizes_to_palette_not_unused_black_slots(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "dark.png"
            Image.new("RGBA", (2, 2), (2, 2, 2, 255)).save(source)
            asset, _ = pixelize(source, root / "dark-asset.png", (2, 2), self.palette, transparent=False)
            result = Image.open(asset).convert("RGBA")
            self.assertNotIn((0, 0, 0, 255), list(result.getdata()))
            self.assertEqual([], validate_image(result, (2, 2), self.colors))

    def test_validator_rejects_unknown_color_and_semi_alpha(self):
        image = Image.new("RGBA", (2, 2), (1, 2, 3, 128))
        errors = validate_image(image, (2, 2), self.colors)
        self.assertTrue(any("outside palette" in error for error in errors))
        self.assertTrue(any("Semi-transparent" in error for error in errors))


if __name__ == "__main__":
    unittest.main()
