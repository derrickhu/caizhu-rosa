#!/usr/bin/env python3
from __future__ import annotations
"""
1:1 Prototype-Faithful Pixar Asset Extractor & Installer for 《彩珠五连》.

Replaces ALL low-craft Blender CAD primitives and muddy Hunyuan3D metallic UV bakes with
direct 1:1 Pixar-rendered master plates, sprites, board frames, ceramic tiles, UI buttons,
HUD plaques, 2-layer glass gacha tube, cream-rimmed icons, and exact BiRefNet-extracted
`彩珠五连` sculpted enamel logo!
"""

import os
import re
import sys
from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

PROJECT_ROOT = Path(__file__).resolve().parents[1]
BRAIN = Path("/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9")
MINIGAME = PROJECT_ROOT / "minigame"
WIP = PROJECT_ROOT / "docs" / "art_wip" / "pixar_1to1"
WIP.mkdir(parents=True, exist_ok=True)


# ─── Core Surgical Cutout Primitives ─────────────────────────────────────────

def exterior_white_cutout(
    im: Image.Image,
    thresh: int = 244,
    sat_max: int = 16,
    also_seed_center: bool = False,
    soft_glow: bool = False,
) -> Image.Image:
    """
    Protect EVERY bright warm-cream / snowy-white interior pixel (buttons, plaques, penguin belly,
    cream sticker rims!) by flood-filling ONLY pure-white exterior regions connected to borders
    (and optionally center for hollow square board frames), followed by 2px color decontamination
    against white so dark/colored backgrounds show ZERO white halo!
    """
    rgba = im.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    vis = [[False] * w for _ in range(h)]
    bg = [[False] * w for _ in range(h)]
    q = deque()

    def is_bg(r: int, g: int, b: int) -> bool:
        lum = (r * 299 + g * 587 + b * 114) // 1000
        sat = max(r, g, b) - min(r, g, b)
        return lum >= thresh and sat <= sat_max

    def seed(x: int, y: int):
        if 0 <= x < w and 0 <= y < h and not vis[y][x]:
            r, g, b, _ = px[x, y]
            if is_bg(r, g, b):
                vis[y][x] = True
                bg[y][x] = True
                q.append((x, y))

    for x in range(w):
        seed(x, 0)
        seed(x, h - 1)
    for y in range(h):
        seed(0, y)
        seed(w - 1, y)
    if also_seed_center:
        seed(w // 2, h // 2)
        seed(w // 2 + 12, h // 2)
        seed(w // 2 - 12, h // 2)

    while q:
        x, y = q.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not vis[ny][nx]:
                r, g, b, _ = px[nx, ny]
                if is_bg(r, g, b):
                    vis[ny][nx] = True
                    bg[ny][nx] = True
                    q.append((nx, ny))

    # Build 2-ring boundary distance for silky anti-aliased edge decontamination
    ring1 = set()
    for y in range(h):
        for x in range(w):
            if bg[y][x]:
                px[x, y] = (0, 0, 0, 0)
            else:
                for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if 0 <= nx < w and 0 <= ny < h and bg[ny][nx]:
                        ring1.add((x, y))
                        break

    ring2 = set()
    for x, y in ring1:
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not bg[ny][nx] and (nx, ny) not in ring1:
                ring2.add((nx, ny))

    def decontam(x: int, y: int, lum_cut: float, max_w: float):
        r, g, b, a = px[x, y]
        if a == 0:
            return
        lum = (r * 299 + g * 587 + b * 114) / 1000.0
        sat = max(r, g, b) - min(r, g, b)
        if soft_glow and sat > 18 and lum > 215:
            # Preserve golden fuse sparks smoothly without harsh white ring
            alpha = max(0.0, min(1.0, (254.0 - min(r, g, b)) / 45.0))
            if alpha < 0.05:
                px[x, y] = (0, 0, 0, 0)
            else:
                nr = int(max(0, min(255, (r - (1.0 - alpha) * 255.0) / alpha)))
                ng = int(max(0, min(255, (g - (1.0 - alpha) * 255.0) / alpha)))
                nb = int(max(0, min(255, (b - (1.0 - alpha) * 255.0) / alpha)))
                px[x, y] = (nr, ng, nb, int(alpha * 255))
            return
        if lum > lum_cut and sat <= 28:
            alpha = max(0.0, min(1.0, (max_w - lum) / (max_w - lum_cut)))
            if alpha < 0.08:
                px[x, y] = (0, 0, 0, 0)
            else:
                nr = int(max(0, min(255, (r - (1.0 - alpha) * 255.0) / alpha)))
                ng = int(max(0, min(255, (g - (1.0 - alpha) * 255.0) / alpha)))
                nb = int(max(0, min(255, (b - (1.0 - alpha) * 255.0) / alpha)))
                px[x, y] = (nr, ng, nb, int(alpha * 255))

    for x, y in ring1:
        decontam(x, y, 200.0, 249.0)
    for x, y in ring2:
        decontam(x, y, 224.0, 252.0)

    if soft_glow:
        # Gently feather pale white-yellow spark halo pixels connected near ring1
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a > 0 and min(r, g, b) > 228 and (max(r, g, b) - min(r, g, b)) < 34:
                    # Only fade if near outer glow (upper-right fuse zone of bomb)
                    if y < h * 0.42 and x > w * 0.55:
                        alpha = max(0.0, min(1.0, (252.0 - min(r, g, b)) / 26.0))
                        px[x, y] = (255, 232, 140, int(alpha * 255))

    return rgba


def trim_alpha(im: Image.Image, pad: int = 2) -> Image.Image:
    bbox = im.getbbox()
    if not bbox:
        return im
    x0, y0, x1, y1 = bbox
    x0 = max(0, x0 - pad)
    y0 = max(0, y0 - pad)
    x1 = min(im.width, x1 + pad)
    y1 = min(im.height, y1 + pad)
    return im.crop((x0, y0, x1, y1))


def fit_square(im: Image.Image, size: int = 192, fill_ratio: float = 0.88) -> Image.Image:
    trimmed = trim_alpha(im, pad=1)
    tw, th = trimmed.size
    target = int(round(size * fill_ratio))
    sc = min(target / max(1, tw), target / max(1, th))
    nw, nh = max(1, int(round(tw * sc))), max(1, int(round(th * sc)))
    res = trimmed.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(res, ((size - nw) // 2, (size - nh) // 2), res)
    return canvas


def q4_cells(path: Path) -> list[Image.Image]:
    im = Image.open(path).convert("RGB")
    w, h = im.size
    mx, my = w // 2, h // 2
    return [
        im.crop((0, 0, mx, my)),
        im.crop((mx, 0, w, my)),
        im.crop((0, my, mx, h)),
        im.crop((mx, my, w, h)),
    ]


def save_cover_jpg(src: Path, dst: Path, tw: int = 750, th: int = 1334, quality: int = 88):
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
    print(f"[bg]   minigame/{dst.relative_to(MINIGAME)} ({dst.stat().st_size // 1024} KB)")


def save_png(im: Image.Image, dst: Path):
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, "PNG", optimize=True)
    print(f"[png]  minigame/{dst.relative_to(MINIGAME)} ({im.size[0]}x{im.size[1]}, {dst.stat().st_size // 1024} KB)")


def make_pose_sheet(front_imgs: list[Image.Image], dst: Path, frame_size: int = 192, pose_rows: int = 3):
    assert len(front_imgs) == 7
    sheet = Image.new("RGBA", (frame_size * 7, frame_size * pose_rows), (0, 0, 0, 0))
    for col, base_im in enumerate(front_imgs):
        f0 = fit_square(base_im, frame_size, fill_ratio=0.88)
        sheet.paste(f0, (col * frame_size, 0), f0)
        if pose_rows >= 3:
            # Gentle joyful tilt-left & tilt-right hop frames preserving 100% Pixar quality!
            fl = f0.rotate(8.5, resample=Image.BICUBIC, expand=False)
            fr = f0.rotate(-8.5, resample=Image.BICUBIC, expand=False)
            sheet.paste(fl, (col * frame_size, frame_size), fl)
            sheet.paste(fr, (col * frame_size, frame_size * 2), fr)
    save_png(sheet, dst)


# ─── 1. Exact BiRefNet Logo Extraction from Approved Dir 2 Prototype ─────────

def extract_1to1_logo() -> Image.Image:
    from rembg import remove, new_session

    proto = Image.open(BRAIN / "caizhu_home_sunlit_toy_counter_1797260149453.jpg").convert("RGB")
    pw, ph = proto.size
    # Exact logo bounding region in prototype (x: 4%..96%, y: 6.5%..27%)
    crop = proto.crop((int(pw * 0.04), int(ph * 0.065), int(pw * 0.96), int(ph * 0.27)))
    # 2x Lanczos pre-upscale so BiRefNet gets crisp high-res curves
    crop_2x = crop.resize((crop.width * 2, crop.height * 2), Image.LANCZOS)

    session = new_session("birefnet-general-lite", providers=["CPUExecutionProvider"])
    cut = remove(crop_2x, session=session).convert("RGBA")

    # Clean tiny faint stray sparkles/dust outside the main logo contour (keep alpha >= 32)
    px = cut.load()
    cw, ch = cut.size
    for y in range(ch):
        for x in range(cw):
            r, g, b, a = px[x, y]
            if a < 24:
                px[x, y] = (0, 0, 0, 0)
            elif a < 210:
                # Slight crisp ramp on outer fringe
                na = int(max(0, min(255, (a - 24) * 255 / 186)))
                px[x, y] = (r, g, b, na)

    # Remove disconnected tiny corner sparkles (< 400 px area) if far from main body
    vis = [[False] * cw for _ in range(ch)]
    comps = []
    for y in range(ch):
        for x in range(cw):
            if px[x, y][3] > 0 and not vis[y][x]:
                comp = []
                dq = deque([(x, y)])
                vis[y][x] = True
                while dq:
                    cx, cy = dq.popleft()
                    comp.append((cx, cy))
                    for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                        if 0 <= nx < cw and 0 <= ny < ch and not vis[ny][nx] and px[nx, ny][3] > 0:
                            vis[ny][nx] = True
                            dq.append((nx, ny))
                comps.append(comp)
    comps.sort(key=len, reverse=True)
    # Keep the main logo blob (and any component >= 3% of main blob size)
    if comps:
        min_keep = max(800, int(len(comps[0]) * 0.015))
        for comp in comps[1:]:
            if len(comp) < min_keep:
                for cx, cy in comp:
                    px[cx, cy] = (0, 0, 0, 0)

    logo = trim_alpha(cut, pad=10)
    # Resize cleanly to ~880px wide preserving exact aspect
    tw = 880
    th = max(1, int(round(logo.height * (tw / logo.width))))
    logo = logo.resize((tw, th), Image.LANCZOS)
    save_png(logo, MINIGAME / "subpkg_assets/images/ui/logo_cz5.png")
    return logo


# ─── 2. 2-Layer Glass Gacha Tube Split ───────────────────────────────────────

def build_2layer_gacha_tube(tube_raw: Image.Image) -> tuple[Image.Image, Image.Image]:
    cut = trim_alpha(exterior_white_cutout(tube_raw, thresh=244, sat_max=15), pad=6)
    # Normalize cleanly to height 420
    th = 420
    tw = max(1, int(round(cut.width * (th / cut.height))))
    cut = cut.resize((tw, th), Image.LANCZOS)

    back = cut.copy()
    glass = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    bpx = back.load()
    gpx = glass.load()

    # Clear glass cylinder interior spans y in [18%..72%], inner cavity x in [18%..82%]
    y_top = int(th * 0.175)
    y_bot = int(th * 0.725)
    x_l = int(tw * 0.16)
    x_r = int(tw * 0.84)

    for y in range(y_top, y_bot):
        for x in range(tw):
            r, g, b, a = bpx[x, y]
            if a == 0:
                continue
            lum = (r * 299 + g * 587 + b * 114) / 1000.0
            sat = max(r, g, b) - min(r, g, b)
            # Only glass pixels (low saturation light grey/white) become translucent!
            if sat <= 24 and x_l <= x <= x_r:
                # Edge thickness factor: stronger rim near x_l & x_r, airy clear in center
                nx = abs((x - tw * 0.5) / max(1.0, (x_r - x_l) * 0.5))
                back_alpha = int(max(28, min(140, 34 + (nx ** 2.6) * 115)))
                bpx[x, y] = (r, g, b, min(a, back_alpha))

                # Front glass specular highlight overlay (bright crisp vertical window reflection!)
                if lum > 224 or nx > 0.82:
                    spec_a = int(max(0, min(155, (lum - 216) * 3.8 + (max(0.0, nx - 0.80) * 380))))
                    gpx[x, y] = (255, 255, 255, min(a, spec_a))

    save_png(back, MINIGAME / "subpkg_assets/images/themes/toyshop/gacha_tube_back.png")
    save_png(glass, MINIGAME / "subpkg_assets/images/themes/toyshop/gacha_tube_glass.png")
    return back, glass


# ─── 3. Extract Clean Board Tile Pairs from 2x2 Ceramic Patches ──────────────

def split_by_white_gaps(im: Image.Image, axis: int, expected: int, white_thresh: int = 248) -> list[Image.Image]:
    """Find exact clean segments separated by pure-white gaps along axis (0=rows/vertical, 1=cols/horizontal)."""
    rgb = im.convert("RGB")
    w, h = rgb.size
    px = rgb.load()
    length = h if axis == 0 else w
    non_empty = []
    for i in range(length):
        has_fg = False
        if axis == 0:
            for x in range(0, w, 2):
                r, g, b = px[x, i]
                if min(r, g, b) < white_thresh:
                    has_fg = True
                    break
        else:
            for y in range(0, h, 2):
                r, g, b = px[i, y]
                if min(r, g, b) < white_thresh:
                    has_fg = True
                    break
        non_empty.append(has_fg)

    spans = []
    start = None
    for i, fg in enumerate(non_empty):
        if fg and start is None:
            start = i
        elif not fg and start is not None:
            if i - start >= 18:
                spans.append((start, i))
            start = None
    if start is not None and length - start >= 18:
        spans.append((start, length))

    assert len(spans) == expected, f"Expected {expected} spans on axis={axis}, found {len(spans)}: {spans}"
    out = []
    for a, b in spans:
        pad = 6
        if axis == 0:
            out.append(rgb.crop((0, max(0, a - pad), w, min(h, b + pad))))
        else:
            out.append(rgb.crop((max(0, a - pad), 0, min(w, b + pad), h)))
    return out


def extract_tile_pair(patch_raw: Image.Image, light_dst: Path, tint_dst: Path, uniform_slab: bool = False):
    cut = trim_alpha(exterior_white_cutout(patch_raw, thresh=245, sat_max=14), pad=0)
    w, h = cut.size
    mx, my = w // 2, h // 2
    if uniform_slab:
        # Center the circular concave marble dimple dead-center inside 192x192!
        pad_out = int(w * 0.085)
        tl = cut.crop((pad_out, pad_out, mx - int(w * 0.01), my - int(h * 0.01))).resize((192, 192), Image.LANCZOS)
        tr = ImageEnhance.Brightness(tl).enhance(0.985)
        save_png(tl, light_dst)
        save_png(tr, tint_dst)
        return tl, tr
    else:
        tl = trim_alpha(cut.crop((0, 0, mx, my)), pad=0).resize((192, 192), Image.LANCZOS)
        tr = trim_alpha(cut.crop((mx, 0, w, my)), pad=0).resize((192, 192), Image.LANCZOS)
        save_png(tl, light_dst)
        save_png(tr, tint_dst)
        return tl, tr


# ─── 4. Main Build Pipeline ──────────────────────────────────────────────────

def main():
    qa_items: list[tuple[str, Image.Image]] = []

    # A. 1:1 Scenic Master Plates (JPEG q=88, 750x1334)
    scenic_map = [
        (BRAIN / "loading_splash_pixar_1to1_v2_1797293427337.jpg", MINIGAME / "images/loading_screen.jpg"),
        (BRAIN / "toyshop_home_master_1to1_1797293303860.jpg", MINIGAME / "subpkg_assets/images/themes/toyshop/home_bg.jpg"),
        (BRAIN / "toyshop_game_bg_1to1_1797293299719.jpg", MINIGAME / "subpkg_assets/images/themes/toyshop/game_bg.jpg"),
        (BRAIN / "sunlit_oak_tabletop_bg_v2_1797264694609.jpg", MINIGAME / "subpkg_skins/images/themes/oak/home_bg.jpg"),
        (BRAIN / "oak_game_bg_1to1_1797293338871.jpg", MINIGAME / "subpkg_skins/images/themes/oak/game_bg.jpg"),
        (BRAIN / "harbor_home_master_1to1_1797293456075.jpg", MINIGAME / "subpkg_skins/images/themes/harbor/home_bg.jpg"),
        (BRAIN / "harbor_game_bg_1to1_1797293342470.jpg", MINIGAME / "subpkg_skins/images/themes/harbor/game_bg.jpg"),
        (BRAIN / "level_select_sunlit_village_bg_1797267239675.jpg", MINIGAME / "subpkg_level/images/level_select_bg.jpg"),
    ]
    for src, dst in scenic_map:
        save_cover_jpg(src, dst, 750, 1334, 88)

    # B. Exact 1:1 Logo (reuse verified BiRefNet cutout if already built unless --force-logo)
    logo_dst = MINIGAME / "subpkg_assets/images/ui/logo_cz5.png"
    if logo_dst.is_file() and "--force-logo" not in sys.argv:
        logo = Image.open(logo_dst).convert("RGBA")
    else:
        logo = extract_1to1_logo()
    qa_items.append(("logo_cz5", logo))

    # C. 4 Pixar Honey-Cream Beveled Candy Buttons (split cleanly by pure-white row gaps!)
    btn_sheet = Image.open(BRAIN / "ui_buttons_pixar_1to1_1797293302694.jpg").convert("RGB")
    btn_names = ["btn_green_9slice.png", "btn_blue_9slice.png", "btn_gold_9slice.png", "btn_coral_9slice.png"]
    btn_bands = split_by_white_gaps(btn_sheet, axis=0, expected=4)
    for band, bname in zip(btn_bands, btn_names):
        cut = trim_alpha(exterior_white_cutout(band, thresh=244, sat_max=15), pad=2)
        th = 140
        tw = max(1, int(round(cut.width * (th / cut.height))))
        res = cut.resize((tw, th), Image.LANCZOS)
        save_png(res, MINIGAME / "subpkg_assets/images/ui" / bname)
        qa_items.append((bname.replace("_9slice.png", ""), res))

    # D. Toyshop UI Kit: HUD Plaque, 2-Layer Glass Tube, Ceramic Pedestal, Wooden Modal Panel
    u_hud, u_tube, u_ped, u_panel = q4_cells(BRAIN / "ui_toyshop_kit_pixar_1to1_1797293303567.jpg")
    hud_cut = trim_alpha(exterior_white_cutout(u_hud, thresh=244, sat_max=15), pad=3)
    hud_cut = hud_cut.resize((360, int(round(hud_cut.height * (360 / hud_cut.width)))), Image.LANCZOS)
    save_png(hud_cut, MINIGAME / "subpkg_assets/images/ui/hud_plaque_cream.png")
    qa_items.append(("hud_plaque_cream", hud_cut))

    tube_back, tube_glass = build_2layer_gacha_tube(u_tube)
    qa_items.append(("gacha_tube_back", tube_back))

    ped_cut = fit_square(exterior_white_cutout(u_ped, thresh=244, sat_max=15), 240, 0.90)
    save_png(ped_cut, MINIGAME / "subpkg_assets/images/ui/prop_pedestal_round.png")
    qa_items.append(("prop_pedestal_round", ped_cut))

    panel_cut = trim_alpha(exterior_white_cutout(u_panel, thresh=244, sat_max=15), pad=2).resize((512, 512), Image.LANCZOS)
    save_png(panel_cut, MINIGAME / "subpkg_assets/images/ui/panel_cream_9slice.png")
    qa_items.append(("panel_cream", panel_cut))

    # E. 3 Hollow Pixar Board Frames + Fluffy Sitting Shiba (boards_and_shiba_pixar_1to1)
    bf_toy, bf_harbor, bf_oak, shiba_sit = q4_cells(BRAIN / "boards_and_shiba_pixar_1to1_1797293342116.jpg")
    for raw, rel, label in [
        (bf_toy, "subpkg_assets/images/themes/toyshop/board_frame.png", "frame_toyshop"),
        (bf_harbor, "subpkg_skins/images/themes/harbor/board_frame.png", "frame_harbor"),
        (bf_oak, "subpkg_skins/images/themes/oak/board_frame.png", "frame_oak"),
    ]:
        fcut = trim_alpha(exterior_white_cutout(raw, thresh=244, sat_max=15, also_seed_center=True), pad=2)
        fcut = fcut.resize((512, 512), Image.LANCZOS)
        save_png(fcut, MINIGAME / rel)
        qa_items.append((label, fcut))

    # Fluffy Pixar Shiba poses (Sitting + Jumping Cheer + Tilt L/R + Loading Overalls Shiba!)
    shiba_front = fit_square(exterior_white_cutout(shiba_sit, thresh=244, sat_max=15), 420, 0.92)
    ex_cheer, ex_sq_ped, ex_pill, ex_nodes = q4_cells(BRAIN / "extra_pixar_kit_1to1_1797293522873.jpg")
    shiba_cheer = fit_square(exterior_white_cutout(ex_cheer, thresh=244, sat_max=15), 420, 0.92)
    shiba_tl = shiba_front.rotate(7.0, resample=Image.BICUBIC, expand=False)
    shiba_tr = shiba_front.rotate(-7.0, resample=Image.BICUBIC, expand=False)
    save_png(shiba_front, MINIGAME / "subpkg_assets/images/themes/toyshop/mascot_shiba_front.png")
    save_png(shiba_cheer, MINIGAME / "subpkg_assets/images/themes/toyshop/mascot_shiba_cheer.png")
    save_png(shiba_tl, MINIGAME / "subpkg_assets/images/themes/toyshop/mascot_shiba_tilt_l.png")
    save_png(shiba_tr, MINIGAME / "subpkg_assets/images/themes/toyshop/mascot_shiba_tilt_r.png")
    qa_items.append(("shiba_sit_1to1", shiba_front))
    qa_items.append(("shiba_cheer_1to1", shiba_cheer))

    # Overalls Shiba for Loading Screen
    shiba_load_raw = Image.open(BRAIN / "shiba_mascot_front_3d_ref_1797261902505.jpg").convert("RGB")
    shiba_load = fit_square(exterior_white_cutout(shiba_load_raw, thresh=244, sat_max=15), 420, 0.92)
    save_png(shiba_load, MINIGAME / "subpkg_assets/images/themes/toyshop/mascot_shiba_loading.png")
    qa_items.append(("shiba_loading", shiba_load))

    # Extra Pixar Kit: Square Pedestal, Chapter Pill, 3 Level Nodes
    sq_ped = fit_square(exterior_white_cutout(ex_sq_ped, thresh=244, sat_max=15), 240, 0.90)
    save_png(sq_ped, MINIGAME / "subpkg_assets/images/ui/prop_pedestal_square.png")
    qa_items.append(("prop_pedestal_sq", sq_ped))

    ch_pill = trim_alpha(exterior_white_cutout(ex_pill, thresh=244, sat_max=15), pad=2)
    ch_pill = ch_pill.resize((420, int(round(ch_pill.height * (420 / ch_pill.width)))), Image.LANCZOS)
    save_png(ch_pill, MINIGAME / "subpkg_assets/images/ui/chapter_pill_cream.png")
    qa_items.append(("chapter_pill", ch_pill))

    node_names = ["level_node_done.png", "level_node_current.png", "level_node_locked.png"]
    node_crops = split_by_white_gaps(ex_nodes, axis=1, expected=3)
    for cell, nname in zip(node_crops, node_names):
        ncut = fit_square(exterior_white_cutout(cell, thresh=244, sat_max=15), 192, 0.90)
        save_png(ncut, MINIGAME / "subpkg_assets/images/ui" / nname)
        qa_items.append((nname.replace(".png", ""), ncut))

    # F. 3 Board Tile Pairs + Ribbons + 3D Stars (board_tiles_and_ribbons_1to1)
    bt_toy, bt_harbor, bt_oak, bt_rib = q4_cells(BRAIN / "board_tiles_and_ribbons_1to1_1797293407722.jpg")
    tl_toy, tt_toy = extract_tile_pair(
        bt_toy,
        MINIGAME / "subpkg_assets/images/themes/toyshop/cell_light.png",
        MINIGAME / "subpkg_assets/images/themes/toyshop/cell_tint.png",
    )
    tl_har, tt_har = extract_tile_pair(
        bt_harbor,
        MINIGAME / "subpkg_skins/images/themes/harbor/cell_light.png",
        MINIGAME / "subpkg_skins/images/themes/harbor/cell_tint.png",
    )
    tl_oak, _ = extract_tile_pair(
        bt_oak,
        MINIGAME / "subpkg_skins/images/themes/oak/cell_light.png",
        MINIGAME / "subpkg_skins/images/themes/oak/cell_tint.png",
        uniform_slab=True,
    )
    qa_items.extend([("tile_toy_light", tl_toy), ("tile_toy_tint", tt_toy), ("tile_harbor", tl_har), ("tile_oak", tl_oak)])

    # Ribbons + Stars inside bt_rib — split via exact white-gap detection so gold ribbon NEVER clips star tips!
    rib_rows = split_by_white_gaps(bt_rib, axis=0, expected=3, white_thresh=240)
    rib_teal = trim_alpha(exterior_white_cutout(rib_rows[0], thresh=244, sat_max=15), pad=2)
    rib_teal = rib_teal.resize((420, int(round(rib_teal.height * (420 / rib_teal.width)))), Image.LANCZOS)
    save_png(rib_teal, MINIGAME / "subpkg_assets/images/ui/ribbon_teal_9slice.png")

    rib_gold = trim_alpha(exterior_white_cutout(rib_rows[1], thresh=244, sat_max=15), pad=2)
    rib_gold = rib_gold.resize((420, int(round(rib_gold.height * (420 / rib_gold.width)))), Image.LANCZOS)
    save_png(rib_gold, MINIGAME / "subpkg_assets/images/ui/ribbon_gold_9slice.png")

    srw, srh = rib_rows[2].size
    star_gold = fit_square(exterior_white_cutout(rib_rows[2].crop((0, 0, srw // 2, srh)), thresh=244, sat_max=15), 192, 0.88)
    star_empty = fit_square(exterior_white_cutout(rib_rows[2].crop((srw // 2, 0, srw, srh)), thresh=244, sat_max=15), 192, 0.88)
    save_png(star_gold, MINIGAME / "subpkg_assets/images/ui/star_3d_gold.png")
    save_png(star_empty, MINIGAME / "subpkg_assets/images/ui/star_3d_empty.png")
    qa_items.extend([("rib_teal", rib_teal), ("rib_gold", rib_gold), ("star_gold", star_gold), ("star_empty", star_empty)])

    # G. 6 Cream-Rimmed Pixar Side Icons (ui_icons_pixar_1to1 -> pack 8 slots matching iconLoader.ts!)
    # iconLoader order: 0=trophy, 1=skin, 2=daily, 3=gift, 4=settings, 5=back, 6=audio(reuse gear/back), 7=videoAd
    ic_img = Image.open(BRAIN / "ui_icons_pixar_1to1_1797293417725.jpg").convert("RGB")
    iw, ih = ic_img.size
    ic_cells = [
        ic_img.crop((int(iw * c / 3), int(ih * r / 2), int(iw * (c + 1) / 3), int(ih * (r + 1) / 2)))
        for r in range(2) for c in range(3)
    ]
    # Order in ui_icons_pixar_1to1: [0:trophy, 1:gacha(skin), 2:gear(settings), 3:gift, 4:back, 5:stopwatch(daily)]
    ic_cut = [fit_square(exterior_white_cutout(c, thresh=244, sat_max=14), 192, 0.90) for c in ic_cells]
    # Reorder into iconLoader 8-slot strip: [trophy, skin, daily, gift, settings, back, settings, gift]
    ordered_icons = [ic_cut[0], ic_cut[1], ic_cut[5], ic_cut[3], ic_cut[2], ic_cut[4], ic_cut[2], ic_cut[3]]
    ic_sheet = Image.new("RGBA", (192 * 8, 192), (0, 0, 0, 0))
    for i, im_ic in enumerate(ordered_icons):
        ic_sheet.paste(im_ic, (i * 192, 0), im_ic)
    save_png(ic_sheet, MINIGAME / "subpkg_assets/images/ui/icons_3d_sheet.png")
    qa_items.extend([("ic_trophy", ic_cut[0]), ("ic_skin", ic_cut[1]), ("ic_gear", ic_cut[2]), ("ic_gift", ic_cut[3]), ("ic_back", ic_cut[4]), ("ic_daily", ic_cut[5])])

    # H. 3 High-DPI 100% Pixar Piece Packs!
    # H1: Blindbox Toys (1:1 match to toy_counter_gachapon_puzzle_ui!)
    bb_a = q4_cells(BRAIN / "blindbox_pixar_grid_a_1to1_1797293301337.jpg")
    bb_b = q4_cells(BRAIN / "blindbox_pixar_grid_b_1to1_1797293306161.jpg")
    bb_7 = [exterior_white_cutout(c, thresh=244, sat_max=15) for c in (bb_a + bb_b[:3])]
    make_pose_sheet(bb_7, MINIGAME / "subpkg_assets/images/pieces/blindbox_sheet.png", 192, 3)
    for i, b in enumerate(bb_7):
        qa_items.append((f"blindbox_{i}", fit_square(b, 192, 0.88)))

    # Wild Rainbow Ball from bb_b[3]
    wild_im = fit_square(exterior_white_cutout(bb_b[3], thresh=244, sat_max=15), 192, 0.88)
    save_png(wild_im, MINIGAME / "subpkg_assets/images/pieces/special_wild.png")
    qa_items.append(("special_wild", wild_im))

    # H2: Translucent Crystal Glass Marbles (1:1 match to marble_studio_gameplay_v3!)
    gm_a = q4_cells(BRAIN / "glass_marbles_a_1to1_1797293344481.jpg")
    gm_b = q4_cells(BRAIN / "glass_marbles_b_1to1_1797293338712.jpg")
    gm_7 = [exterior_white_cutout(c, thresh=244, sat_max=15) for c in (gm_a + gm_b[:3])]
    make_pose_sheet(gm_7, MINIGAME / "subpkg_assets/images/pieces/crystal_core_sheet.png", 192, 1)
    for i, m in enumerate(gm_7):
        qa_items.append((f"marble_{i}", fit_square(m, 192, 0.88)))

    # Wooden Crate Block from gm_b[3]
    block_im = fit_square(exterior_white_cutout(gm_b[3], thresh=244, sat_max=15), 192, 0.90)
    save_png(block_im, MINIGAME / "subpkg_assets/images/pieces/special_block.png")
    qa_items.append(("special_block", block_im))

    # H3: Direct 1024px Pixar Harbor Morph Pieces (ZERO Hunyuan3D blur!)
    hb_a = q4_cells(BRAIN / "harbor_collectible_orbs_2x2_v2_1797264723255.jpg")
    hb_b = q4_cells(BRAIN / "coastal_harbor_pieces_grid_v2_1797264732514.jpg")
    hb_7 = [exterior_white_cutout(c, thresh=244, sat_max=15) for c in (hb_a + hb_b[:3])]
    make_pose_sheet(hb_7, MINIGAME / "subpkg_skins/images/pieces/harbor_morph_sheet.png", 192, 3)
    boat_im = trim_alpha(exterior_white_cutout(hb_b[3], thresh=244, sat_max=15), pad=4)
    boat_im = boat_im.resize((420, int(round(boat_im.height * (420 / boat_im.width)))), Image.LANCZOS)
    save_png(boat_im, MINIGAME / "subpkg_skins/images/themes/harbor/preview_boat.png")
    qa_items.append(("harbor_buoy", fit_square(hb_7[0], 192, 0.88)))
    qa_items.append(("harbor_float", fit_square(hb_7[2], 192, 0.88)))

    # I. 1:1 Toyshop Props + Special Bomb (props_pixar_1to1)
    p_mag, p_mal, p_rbomb, p_sbomb = q4_cells(BRAIN / "props_pixar_1to1_1797293362478.jpg")
    props_3 = [
        fit_square(exterior_white_cutout(p_mag, thresh=244, sat_max=15), 256, 0.88),
        fit_square(exterior_white_cutout(p_mal, thresh=244, sat_max=15), 256, 0.88),
        fit_square(exterior_white_cutout(p_rbomb, thresh=244, sat_max=15, soft_glow=True), 256, 0.88),
    ]
    psheet = Image.new("RGBA", (256 * 3, 256), (0, 0, 0, 0))
    for i, pm in enumerate(props_3):
        psheet.paste(pm, (i * 256, 0), pm)
    save_png(psheet, MINIGAME / "subpkg_assets/images/ui/props_3d_sheet.png")
    qa_items.extend([("prop_magnet", props_3[0]), ("prop_mallet", props_3[1]), ("prop_rbomb", props_3[2])])

    sbomb_im = fit_square(exterior_white_cutout(p_sbomb, thresh=244, sat_max=15, soft_glow=True), 192, 0.88)
    save_png(sbomb_im, MINIGAME / "subpkg_assets/images/pieces/special_bomb.png")
    qa_items.append(("special_bomb", sbomb_im))

    # Build Visual QA Contact Sheet on Split Dark Navy / Turquoise so ANY halo is 100% exposed!
    cols = 6
    rows = (len(qa_items) + cols - 1) // cols
    cw, ch = 220, 220
    pad = 12
    board = Image.new("RGB", (cols * cw + (cols + 1) * pad, 46 + rows * ch + (rows + 1) * pad), (24, 38, 48))
    draw = ImageDraw.Draw(board)
    font = ImageFont.load_default()
    draw.text((pad, 14), f"1:1 PIXAR CUTOUT QA ({len(qa_items)} assets on Dark Navy + Turquoise)", fill=(255, 245, 220), font=font)
    for idx, (lbl, im) in enumerate(qa_items):
        r, c = divmod(idx, cols)
        x0 = pad + c * (cw + pad)
        y0 = 46 + pad + r * (ch + pad)
        draw.rectangle([x0, y0, x0 + cw // 2, y0 + ch - 24], fill=(28, 46, 62))
        draw.rectangle([x0 + cw // 2, y0, x0 + cw, y0 + ch - 24], fill=(116, 186, 188))
        draw.rectangle([x0, y0 + ch - 24, x0 + cw, y0 + ch], fill=(16, 26, 34))
        thumb = im.copy()
        thumb.thumbnail((cw - 16, ch - 36), Image.LANCZOS)
        board.paste(thumb, (x0 + (cw - thumb.width) // 2, y0 + (ch - 24 - thumb.height) // 2), thumb)
        draw.text((x0 + 8, y0 + ch - 18), lbl, fill=(240, 238, 225), font=font)

    qa_out = PROJECT_ROOT / "docs" / "art_wip" / "qa_1to1_pixar_cutouts.jpg"
    board.save(qa_out, "JPEG", quality=92)
    print(f"\n[QA] Wrote {qa_out} ({qa_out.stat().st_size // 1024} KB)")

    # Assert 100% of assetPreloader.ts paths exist!
    preloader_src = (PROJECT_ROOT / "src" / "utils" / "assetPreloader.ts").read_text(encoding="utf-8")
    paths = re.findall(r"'((?:images|subpkg_[^']+))'", preloader_src)
    missing = [p for p in paths if not (MINIGAME / p).is_file()]
    if missing:
        print("❌ MISSING preloader assets:", missing, file=sys.stderr)
        sys.exit(2)
    print(f"✅ ALL {len(paths)} preloader assets verified present in minigame/!")


if __name__ == "__main__":
    main()
