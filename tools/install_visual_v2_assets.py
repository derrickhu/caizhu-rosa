#!/usr/bin/env python3
from __future__ import annotations
"""
Visual QA Contact Sheet Builder + Production Asset Installer for 《彩珠五连》 Route A Visual Overhaul.

Modes:
  --qa-batch-a     Build docs/art_wip/qa_batchA_14glbs.jpg (all 14 core GLB bakes on warm & dark split)
  --qa-batch-b     Build docs/art_wip/qa_batchB_8glbs.jpg  (all 8 Harbor GLB bakes on warm & dark split)
  --install        Pack all sprite sheets (blindbox_sheet, harbor_morph_sheet, props_3d_sheet) and
                   install & compress ALL production assets into minigame/ matching assetPreloader.ts
                   & ThemeConfig.ts, then assert 100% path existence!
"""

import argparse
import os
import re
import shutil
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

PROJECT_ROOT = Path(__file__).resolve().parents[1]
ARTIFACT_DIR = Path("/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9")
WIP_DIR = PROJECT_ROOT / "docs" / "art_wip"
BAKES_DIR = WIP_DIR / "blender_glb_bakes"
PROC_DIR = WIP_DIR / "blender_procedural"
UI_DIR = WIP_DIR / "blender_ui_themes"
ICONS_DIR = WIP_DIR / "ui_icons"
MINIGAME = PROJECT_ROOT / "minigame"

BATCH_A_SLUGS = [
    "01_mascot_shiba",
    "02_blindbox_0_red_monster",
    "03_blindbox_1_yellow_duck",
    "04_blindbox_2_blue_penguin",
    "05_blindbox_3_green_dino",
    "06_blindbox_4_purple_ghost",
    "07_blindbox_5_orange_shiba",
    "08_blindbox_6_cyan_seal",
    "09_special_wild_rainbow",
    "10_prop_magnet",
    "11_prop_mallet",
    "12_prop_rainbow_bomb",
    "13_special_bomb",
    "14_special_timer_bomb",
]

BATCH_B_SLUGS = [
    "15_harbor_0_red_buoy",
    "16_harbor_1_yellow_compass",
    "17_harbor_2_blue_float",
    "18_harbor_3_green_shell",
    "19_harbor_4_purple_starfish",
    "20_harbor_5_orange_helm",
    "21_harbor_6_cyan_anchor",
    "22_harbor_preview_boat",
]

SCENIC_BGS = [
    # (src_path, dst_rel_under_minigame, target_w, target_h, quality)
    (ARTIFACT_DIR / "loading_splash_bg_sunlit_toy_counter_v2_1797264715214.jpg", "images/loading_screen.jpg", 750, 1334, 86),
    (ARTIFACT_DIR / "toy_shop_home_bg_v2_1797264653375.jpg", "subpkg_assets/images/themes/toyshop/home_bg.jpg", 750, 1334, 86),
    (ARTIFACT_DIR / "toy_counter_3band_backdrop_1797264639345.jpg", "subpkg_assets/images/themes/toyshop/game_bg.jpg", 750, 1334, 86),
    (ARTIFACT_DIR / "sunlit_oak_tabletop_bg_v2_1797264694609.jpg", "subpkg_skins/images/themes/oak/home_bg.jpg", 750, 1334, 86),
    (ARTIFACT_DIR / "sunlit_tabletop_background_1797264669266.jpg", "subpkg_skins/images/themes/oak/game_bg.jpg", 750, 1334, 86),
    (ARTIFACT_DIR / "coastal_harbor_diorama_home_bg_1797264676042.jpg", "subpkg_skins/images/themes/harbor/home_bg.jpg", 750, 1334, 86),
    (ARTIFACT_DIR / "coastal_harbor_tabletop_bg_1797264674734.jpg", "subpkg_skins/images/themes/harbor/game_bg.jpg", 750, 1334, 86),
    (ARTIFACT_DIR / "level_select_sunlit_village_bg_1797267239675.jpg", "subpkg_level/images/level_select_bg.jpg", 750, 1334, 87),
]


def load_label_font(size: int = 18):
    for p in ("/tmp/rhr/ResourceHanRoundedCN-Heavy.ttf", "/System/Library/Fonts/Helvetica.ttc"):
        if os.path.isfile(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def build_qa_sheet(slugs: list[str], out_path: Path, title: str):
    cols = 4
    rows = (len(slugs) + cols - 1) // cols
    cell_w, cell_h = 340, 260
    pad = 16
    header_h = 46

    canvas = Image.new("RGB", (cols * cell_w + (cols + 1) * pad, header_h + rows * cell_h + (rows + 1) * pad), (32, 48, 58))
    draw = ImageDraw.Draw(canvas)
    font_h = load_label_font(24)
    font_s = load_label_font(15)
    draw.text((pad, 10), title, fill=(255, 244, 214), font=font_h)

    for idx, slug in enumerate(slugs):
        r, c = divmod(idx, cols)
        x0 = pad + c * (cell_w + pad)
        y0 = header_h + pad + r * (cell_h + pad)

        # Left half warm sunlit cream, right half turquoise ceramic so halo/alpha/contrast is 100% exposed!
        draw.rectangle([x0, y0, x0 + cell_w // 2, y0 + cell_h - 32], fill=(246, 236, 214))
        draw.rectangle([x0 + cell_w // 2, y0, x0 + cell_w, y0 + cell_h - 32], fill=(95, 168, 174))
        draw.rectangle([x0, y0 + cell_h - 32, x0 + cell_w, y0 + cell_h], fill=(22, 36, 44))

        front_p = BAKES_DIR / f"{slug}_front.png"
        tilt_p = BAKES_DIR / f"{slug}_tilt_r.png"
        if not tilt_p.is_file():
            tilt_p = BAKES_DIR / f"{slug}_cheer.png"

        if front_p.is_file():
            im = Image.open(front_p).convert("RGBA")
            im.thumbnail((156, 200), Image.LANCZOS)
            canvas.paste(im, (x0 + (cell_w // 2 - im.width) // 2, y0 + (cell_h - 32 - im.height) // 2), im)
        else:
            draw.text((x0 + 20, y0 + 90), "MISSING FRONT", fill=(220, 40, 40), font=font_s)

        if tilt_p.is_file():
            im2 = Image.open(tilt_p).convert("RGBA")
            im2.thumbnail((156, 200), Image.LANCZOS)
            canvas.paste(im2, (x0 + cell_w // 2 + (cell_w // 2 - im2.width) // 2, y0 + (cell_h - 32 - im2.height) // 2), im2)

        draw.text((x0 + 10, y0 + cell_h - 25), slug, fill=(245, 240, 224), font=font_s)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, "JPEG", quality=92)
    print(f"[QA] Wrote {out_path} ({out_path.stat().st_size // 1024} KB)")


def save_cover_jpg(src: Path, dst: Path, tw: int, th: int, quality: int = 86):
    im = Image.open(src).convert("RGB")
    sw, sh = im.size
    scale = max(tw / sw, th / sh)
    nw, nh = int(round(sw * scale)), int(round(sh * scale))
    im = im.resize((nw, nh), Image.LANCZOS)
    left = (nw - tw) // 2
    top = (nh - th) // 2
    im = im.crop((left, top, left + tw, top + th))
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, "JPEG", quality=quality, optimize=True, progressive=True)


def save_opt_png(src: Path, dst: Path, resize_to: tuple[int, int] | None = None):
    im = Image.open(src).convert("RGBA")
    if resize_to and im.size != resize_to:
        im = im.resize(resize_to, Image.LANCZOS)
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, "PNG", optimize=True)


def pack_piece_sheet(slugs: list[str], dst: Path, frame_size: int = 192):
    assert len(slugs) == 7, f"Expected 7 piece slugs, got {len(slugs)}"
    poses = ["front", "tilt_l", "tilt_r"]
    sheet = Image.new("RGBA", (frame_size * 7, frame_size * 3), (0, 0, 0, 0))
    for row, pose in enumerate(poses):
        for col, slug in enumerate(slugs):
            p = BAKES_DIR / f"{slug}_{pose}.png"
            if not p.is_file():
                raise FileNotFoundError(f"Missing baked pose: {p}")
            im = Image.open(p).convert("RGBA")
            if im.size != (frame_size, frame_size):
                im = im.resize((frame_size, frame_size), Image.LANCZOS)
            sheet.paste(im, (col * frame_size, row * frame_size), im)
    dst.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(dst, "PNG", optimize=True)
    print(f"[pack] {dst.relative_to(PROJECT_ROOT)} ({dst.stat().st_size // 1024} KB)")


def pack_props_sheet(dst: Path, frame_size: int = 256):
    slugs = ["10_prop_magnet", "11_prop_mallet", "12_prop_rainbow_bomb"]
    sheet = Image.new("RGBA", (frame_size * 3, frame_size), (0, 0, 0, 0))
    for idx, slug in enumerate(slugs):
        p = BAKES_DIR / f"{slug}_front.png"
        if not p.is_file():
            raise FileNotFoundError(f"Missing baked prop: {p}")
        im = Image.open(p).convert("RGBA")
        if im.size != (frame_size, frame_size):
            im = im.resize((frame_size, frame_size), Image.LANCZOS)
        sheet.paste(im, (idx * frame_size, 0), im)
    dst.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(dst, "PNG", optimize=True)
    print(f"[pack] {dst.relative_to(PROJECT_ROOT)} ({dst.stat().st_size // 1024} KB)")


def install_all(allow_pending_batch_b: bool = False):
    # 1. Scenic JPG backdrops
    for src, rel, tw, th, q in SCENIC_BGS:
        if not src.is_file():
            raise FileNotFoundError(f"Missing scenic backdrop: {src}")
        save_cover_jpg(src, MINIGAME / rel, tw, th, q)
        print(f"[bg]   minigame/{rel} ({(MINIGAME / rel).stat().st_size // 1024} KB)")

    # 2. UI 9-Slice kit, Logo, Icons
    png_copies = [
        (UI_DIR / "logo_cz5_3d.png", "subpkg_assets/images/ui/logo_cz5.png", None),
        (UI_DIR / "btn_green_9slice.png", "subpkg_assets/images/ui/btn_green_9slice.png", None),
        (UI_DIR / "btn_blue_9slice.png", "subpkg_assets/images/ui/btn_blue_9slice.png", None),
        (UI_DIR / "btn_gold_9slice.png", "subpkg_assets/images/ui/btn_gold_9slice.png", None),
        (UI_DIR / "btn_coral_9slice.png", "subpkg_assets/images/ui/btn_coral_9slice.png", None),
        (UI_DIR / "panel_cream_9slice.png", "subpkg_assets/images/ui/panel_cream_9slice.png", None),
        (UI_DIR / "ribbon_teal_9slice.png", "subpkg_assets/images/ui/ribbon_teal_9slice.png", None),
        (UI_DIR / "ribbon_gold_9slice.png", "subpkg_assets/images/ui/ribbon_gold_9slice.png", None),
        (PROC_DIR / "hud_plaque_cream.png", "subpkg_assets/images/ui/hud_plaque_cream.png", None),
        (PROC_DIR / "prop_pedestal_round.png", "subpkg_assets/images/ui/prop_pedestal_round.png", None),
        (UI_DIR / "star_3d_gold.png", "subpkg_assets/images/ui/star_3d_gold.png", (192, 192)),
        (UI_DIR / "star_3d_empty.png", "subpkg_assets/images/ui/star_3d_empty.png", (192, 192)),
        (UI_DIR / "level_node_done.png", "subpkg_assets/images/ui/level_node_done.png", (192, 192)),
        (UI_DIR / "level_node_current.png", "subpkg_assets/images/ui/level_node_current.png", (192, 192)),
        (UI_DIR / "level_node_locked.png", "subpkg_assets/images/ui/level_node_locked.png", (192, 192)),
        (ICONS_DIR / "icons_3d_sheet.png", "subpkg_assets/images/ui/icons_3d_sheet.png", None),
        # Theme 1: Toyshop
        (UI_DIR / "home_gacha_back.png", "subpkg_assets/images/themes/toyshop/home_gacha_back.png", None),
        (UI_DIR / "home_gacha_glass.png", "subpkg_assets/images/themes/toyshop/home_gacha_glass.png", None),
        (PROC_DIR / "gacha_tube_back.png", "subpkg_assets/images/themes/toyshop/gacha_tube_back.png", None),
        (PROC_DIR / "gacha_tube_glass.png", "subpkg_assets/images/themes/toyshop/gacha_tube_glass.png", None),
        (PROC_DIR / "board_frame_toyshop.png", "subpkg_assets/images/themes/toyshop/board_frame.png", None),
        (PROC_DIR / "cell_light_toyshop.png", "subpkg_assets/images/themes/toyshop/cell_light.png", (192, 192)),
        (PROC_DIR / "cell_tint_toyshop.png", "subpkg_assets/images/themes/toyshop/cell_tint.png", (192, 192)),
        (BAKES_DIR / "01_mascot_shiba_front.png", "subpkg_assets/images/themes/toyshop/mascot_shiba_front.png", (420, 420)),
        (BAKES_DIR / "01_mascot_shiba_cheer.png", "subpkg_assets/images/themes/toyshop/mascot_shiba_cheer.png", (420, 420)),
        (BAKES_DIR / "01_mascot_shiba_tilt_l.png", "subpkg_assets/images/themes/toyshop/mascot_shiba_tilt_l.png", (420, 420)),
        (BAKES_DIR / "01_mascot_shiba_tilt_r.png", "subpkg_assets/images/themes/toyshop/mascot_shiba_tilt_r.png", (420, 420)),
        # Pieces & Specials
        (PROC_DIR / "crystal_core_sheet.png", "subpkg_assets/images/pieces/crystal_core_sheet.png", None),
        (PROC_DIR / "contact_shadow.png", "subpkg_assets/images/pieces/contact_shadow.png", (192, 192)),
        (BAKES_DIR / "09_special_wild_rainbow_front.png", "subpkg_assets/images/pieces/special_wild.png", (192, 192)),
        (BAKES_DIR / "13_special_bomb_front.png", "subpkg_assets/images/pieces/special_bomb.png", (192, 192)),
        (BAKES_DIR / "14_special_timer_bomb_front.png", "subpkg_assets/images/pieces/special_timer_bomb.png", (192, 192)),
        (PROC_DIR / "special_block_3d.png", "subpkg_assets/images/pieces/special_block.png", (192, 192)),
        (PROC_DIR / "special_frozen_3d.png", "subpkg_assets/images/pieces/special_frozen_overlay.png", (192, 192)),
        (PROC_DIR / "special_chain_3d.png", "subpkg_assets/images/pieces/special_chain_overlay.png", (192, 192)),
        # Theme 2: Oak Tabletop
        (UI_DIR / "board_frame_oak.png", "subpkg_skins/images/themes/oak/board_frame.png", None),
        (UI_DIR / "cell_light_oak.png", "subpkg_skins/images/themes/oak/cell_light.png", (192, 192)),
        (UI_DIR / "cell_tint_oak.png", "subpkg_skins/images/themes/oak/cell_tint.png", (192, 192)),
        # Theme 3: Sunny Harbor
        (UI_DIR / "board_frame_harbor.png", "subpkg_skins/images/themes/harbor/board_frame.png", None),
        (UI_DIR / "cell_light_harbor.png", "subpkg_skins/images/themes/harbor/cell_light.png", (192, 192)),
        (UI_DIR / "cell_tint_harbor.png", "subpkg_skins/images/themes/harbor/cell_tint.png", (192, 192)),
    ]
    boat_src = BAKES_DIR / "22_harbor_preview_boat_front.png"
    if boat_src.is_file():
        png_copies.append((boat_src, "subpkg_skins/images/themes/harbor/preview_boat.png", None))
    elif not allow_pending_batch_b:
        raise FileNotFoundError(f"Missing Harbor boat bake: {boat_src}")
    else:
        png_copies.append((WIP_DIR / "colab_inputs_harbor" / "22_harbor_preview_boat.png", "subpkg_skins/images/themes/harbor/preview_boat.png", (384, 384)))

    for src, rel, sz in png_copies:
        if not src.is_file():
            raise FileNotFoundError(f"Missing PNG asset: {src}")
        save_opt_png(src, MINIGAME / rel, sz)

    # 3. Pack sheets
    pack_piece_sheet(BATCH_A_SLUGS[1:8], MINIGAME / "subpkg_assets/images/pieces/blindbox_sheet.png", 192)
    harbor_ready = all((BAKES_DIR / f"{s}_front.png").is_file() for s in BATCH_B_SLUGS[0:7])
    if harbor_ready:
        pack_piece_sheet(BATCH_B_SLUGS[0:7], MINIGAME / "subpkg_skins/images/pieces/harbor_morph_sheet.png", 192)
    elif allow_pending_batch_b:
        # Temporary placeholder using crisp crystal sheet until Colab Batch B finishes
        dst_h = MINIGAME / "subpkg_skins/images/pieces/harbor_morph_sheet.png"
        dst_h.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(PROC_DIR / "crystal_core_sheet.png", dst_h)
        print("[pack] TEMP placeholder for harbor_morph_sheet.png while Batch B runs on Colab")
    else:
        raise FileNotFoundError("Batch B Harbor bakes incomplete!")
    pack_props_sheet(MINIGAME / "subpkg_assets/images/ui/props_3d_sheet.png", 256)

    # 4. Assert 100% of paths in assetPreloader.ts exist on disk!
    preloader_src = (PROJECT_ROOT / "src" / "utils" / "assetPreloader.ts").read_text(encoding="utf-8")
    paths = re.findall(r"'((?:images|subpkg_[^']+))'", preloader_src)
    missing = [p for p in paths if not (MINIGAME / p).is_file()]
    if missing:
        print("❌ MISSING preloader assets:", missing, file=sys.stderr)
        sys.exit(2)
    print(f"\n✅ 100% VERIFIED: All {len(paths)} assetPreloader.ts paths exist cleanly inside minigame/!")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--qa-batch-a", action="store_true")
    ap.add_argument("--qa-batch-b", action="store_true")
    ap.add_argument("--install", action="store_true")
    ap.add_argument("--allow-pending-batch-b", action="store_true")
    args = ap.parse_args()

    if args.qa_batch_a:
        build_qa_sheet(BATCH_A_SLUGS, WIP_DIR / "qa_batchA_14glbs.jpg", "Batch A: 14 Core 3D GLBs (Left=Warm Cream | Right=Turquoise Ceramic)")
    if args.qa_batch_b:
        build_qa_sheet(BATCH_B_SLUGS, WIP_DIR / "qa_batchB_8glbs.jpg", "Batch B: 8 Harbor 3D GLBs (Left=Warm Cream | Right=Turquoise Ceramic)")
    if args.install:
        install_all(allow_pending_batch_b=args.allow_pending_batch_b)


if __name__ == "__main__":
    main()
