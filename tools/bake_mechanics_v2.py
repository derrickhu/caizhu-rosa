#!/usr/bin/env python3
"""
Extract, decontaminate (zero white halo), and ground-align all 8 Royal Match / Pixar-grade
v1.1.0 mechanic assets for 《彩珠五连》:
  - minigame/subpkg_assets/images/pieces/special_rocket_h.png    (192x192)
  - minigame/subpkg_assets/images/pieces/special_rocket_v.png    (192x192)
  - minigame/subpkg_assets/images/pieces/special_block_2.png     (192x192, reinforced tier-2 crate)
  - minigame/subpkg_assets/images/pieces/special_block.png       (192x192, cracked tier-1 crate)
  - minigame/subpkg_assets/images/pieces/special_mystery_box.png (192x192, blindbox '?' gift cube)
  - minigame/subpkg_assets/images/pieces/special_pillar.png      (192x192, honey-oak terrain divider)
  - minigame/subpkg_assets/images/pieces/special_gold_tile.png   (160x160, champagne-gold x2 tile)
  - minigame/subpkg_assets/images/ui/icon_milestone_chest.png    (240x240, every-5-levels gift chest)
"""
from __future__ import annotations

import sys
from pathlib import Path
from PIL import Image, ImageDraw

PROJECT = Path(__file__).resolve().parent.parent
MINIGAME = PROJECT / "minigame"
BRAIN = Path("/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9")
WIP = PROJECT / "docs/art_wip"
WIP.mkdir(parents=True, exist_ok=True)

sys.path.insert(0, str(PROJECT / "tools"))
import build_1to1_pixar_assets as base

SHEET_A = BRAIN / "board_pieces_rockets_crates_grid_1797354914360.jpg"
SHEET_B = BRAIN / "puzzle_props_2x2_grid_3d_1797354937047.jpg"


def split_2x2(p: Path) -> list[Image.Image]:
    im = Image.open(p).convert("RGB")
    w, h = im.size
    mx, my = w // 2, h // 2
    return [
        im.crop((0, 0, mx, my)),
        im.crop((mx, 0, w, my)),
        im.crop((0, my, mx, h)),
        im.crop((mx, my, w, h)),
    ]


def fit_grounded(cut: Image.Image, size: int = 192, fill: float = 0.90, bottom_pad: int = 6, center_y: bool = False) -> Image.Image:
    bbox = cut.getbbox()
    crop = cut.crop(bbox) if bbox else cut
    tw, th = crop.size
    max_dim = size * fill
    sc = min(max_dim / max(1.0, float(tw)), max_dim / max(1.0, float(th)))
    nw, nh = max(1, int(round(tw * sc))), max(1, int(round(th * sc)))
    res = crop.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ox = (size - nw) // 2
    oy = (size - nh) // 2 if center_y else max(4, size - bottom_pad - nh)
    canvas.paste(res, (ox, oy), res)
    return canvas


def main() -> None:
    a = split_2x2(SHEET_A)
    b = split_2x2(SHEET_B)

    pieces_dir = MINIGAME / "subpkg_assets/images/pieces"
    ui_dir = MINIGAME / "subpkg_assets/images/ui"

    specs = [
        ("special_rocket_h.png",    pieces_dir, a[0], 192, 0.94, 14, True),
        ("special_rocket_v.png",    pieces_dir, a[1], 192, 0.94,  6, True),
        ("special_block_2.png",     pieces_dir, a[2], 192, 0.92,  6, False),
        ("special_block.png",       pieces_dir, a[3], 192, 0.92,  6, False),
        ("special_mystery_box.png", pieces_dir, b[0], 192, 0.93,  6, False),
        ("special_pillar.png",      pieces_dir, b[1], 192, 0.92,  6, False),
        ("special_gold_tile.png",   pieces_dir, b[2], 160, 0.96,  0, True),
        ("icon_milestone_chest.png", ui_dir,    b[3], 240, 0.94,  8, False),
    ]

    qa = Image.new("RGB", (4 * 220 + 40, 2 * 230 + 40), (26, 40, 56))
    qa_draw = ImageDraw.Draw(qa)

    for idx, (fname, out_dir, raw, sz, fill, bpad, cy) in enumerate(specs):
        cut = base.exterior_white_cutout(raw, thresh=240, sat_max=18)
        tile = fit_grounded(cut, size=sz, fill=fill, bottom_pad=bpad, center_y=cy)
        dst = out_dir / fname
        tile.save(dst, "PNG", optimize=True)
        print(f"[bake] {dst.relative_to(MINIGAME)} ({sz}x{sz}, {dst.stat().st_size / 1024:.1f} KB)")

        r, c = divmod(idx, 4)
        preview = tile.resize((192, 192), Image.LANCZOS) if sz != 192 else tile
        qx = 20 + c * 220 + 14
        qy = 20 + r * 230 + 16
        qa.paste(preview, (qx, qy), preview)
        qa_draw.line([(qx, qy + 186), (qx + 192, qy + 186)], fill=(255, 110, 90), width=1)

    qa_path = WIP / "qa_new_mechanics.jpg"
    qa.save(qa_path, "JPEG", quality=93)
    print(f"[bake] Dark QA board -> {qa_path}")


if __name__ == "__main__":
    main()
