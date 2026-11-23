from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "clients" / "cocos" / "assets" / "resources" / "pixel"
MANIFEST = ROOT / "tools" / "pixel-p0-manifest.json"


def main() -> None:
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    configured = 0
    sprite_frames = 0
    for relative, entry in manifest.items():
        path = ASSETS / f"{relative}.meta"
        if not path.exists():
            raise FileNotFoundError(f"Creator metadata missing: {path}")
        meta = json.loads(path.read_text(encoding="utf-8"))
        width, height = entry["size"]
        wrap = "repeat" if entry.get("wrapMode") == "repeat" else "clamp-to-edge"
        for submeta in meta.get("subMetas", {}).values():
            if submeta.get("importer") == "texture":
                data = submeta["userData"]
                data.update({
                    "wrapModeS": wrap,
                    "wrapModeT": wrap,
                    "minfilter": "nearest",
                    "magfilter": "nearest",
                    "mipfilter": "none",
                    "anisotropy": 0,
                })
            elif submeta.get("importer") == "sprite-frame":
                data = submeta["userData"]
                borders = entry.get("nineSlice", [0, 0, 0, 0])
                data.update({
                    "trimType": "none",
                    "trimThreshold": 1,
                    "rotated": False,
                    "offsetX": 0,
                    "offsetY": 0,
                    "trimX": 0,
                    "trimY": 0,
                    "width": width,
                    "height": height,
                    "rawWidth": width,
                    "rawHeight": height,
                    "borderTop": borders[0],
                    "borderBottom": borders[1],
                    "borderLeft": borders[2],
                    "borderRight": borders[3],
                    "packable": False,
                })
                sprite_frames += 1
        meta["userData"]["type"] = "sprite-frame"
        meta["userData"]["fixAlphaTransparencyArtifacts"] = False
        path.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        configured += 1
    print(f"Configured {configured} textures: nearest filtering, no mipmaps, explicit wrapping")
    print(f"Configured {sprite_frames} generated SpriteFrames with trim disabled and 9-slice borders")


if __name__ == "__main__":
    main()
