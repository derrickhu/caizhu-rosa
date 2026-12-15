#!/usr/bin/env python3
"""
Upgrade 《彩珠五连》 Level Gameplay (Toyshop) to TRUE 1:1 Pixar 3D-Perspective Tabletop Fidelity:
  1. Bakes mathematically exact 2x-supersampled 9x9 perspective beveled ceramic tiles + real Pixar GI
     sunbeam & recessed inner oak wall AO directly into toyshop/game_bg.jpg.
  2. Extracts all 7 elevated ~28-deg 3/4-angle Pixar satin-vinyl blindbox toys (bottom-aligned to a
     common tabletop ground plane!) + iridescent Rainbow Swirl Star Wild Ball.
  3. Generates a directional Pixar tabletop contact AO + sunlit cast shadow (contact_shadow.png).
  4. Installs the tall two-tier sculpted ceramic pedestal, hero Rainbow Star Bomb, hero Crimson-Gold
     Star Mallet, and bottom-right ivory-dish Teal Settings button matching the prototype 1:1.
"""
from __future__ import annotations

import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

PROJECT = Path(__file__).resolve().parent.parent
MINIGAME = PROJECT / "minigame"
BRAIN = Path("/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9")
WIP = PROJECT / "docs/art_wip"
WIP.mkdir(parents=True, exist_ok=True)

sys.path.insert(0, str(PROJECT / "tools"))
import build_1to1_pixar_assets as base

# Exact 9x9 inner-floor trapezoid corners on 750x1334 (measured directly from toyshop_game_bg_3d_tray!)
# Slightly expanded to tuck seamlessly under the recessed honey-oak inner rim!
QUAD_750 = [
    (124.0, 502.0),  # TL
    (636.0, 502.0),  # TR
    (681.0, 1022.0), # BR
    (82.0,  1022.0), # BL
]


def solve_homography(src_pts, dst_pts) -> np.ndarray:
    A = []
    for (u, v), (x, y) in zip(src_pts, dst_pts):
        A.append([u, v, 1, 0, 0, 0, -u * x, -v * x, -x])
        A.append([0, 0, 0, u, v, 1, -u * y, -v * y, -y])
    _, _, Vt = np.linalg.svd(np.array(A, dtype=np.float64))
    H = Vt[-1].reshape(3, 3)
    return H / H[2, 2]


def bake_3d_perspective_toyshop_bg() -> Image.Image:
    """
    2x supersampled (1500x2668 -> 750x1334) warp of 9x9 Pixar beveled ceramic tiles into the
    exact empty 3D perspective honey-oak tray, multiplied by the tray's REAL Pixar GI sunbeam
    and recessed inner-wall ambient occlusion lightmap!
    """
    S = 2  # 2x supersampling for silky-smooth perspective grout lines
    W, H = 750 * S, 1334 * S
    tray_src = Image.open(BRAIN / "toyshop_game_bg_3d_tray_1797295477465.jpg").convert("RGB")
    bg_2x = tray_src.resize((W, H), Image.LANCZOS)
    bg_arr = np.asarray(bg_2x, dtype=np.float32)

    # 1. Detect the exact recessed cream interior mask strictly INSIDE the inner tray trapezoid
    #    so ZERO exterior pixels outside the slanted oak rim can ever be touched!
    poly_img = Image.new("L", (W, H), 0)
    poly_dr = ImageDraw.Draw(poly_img)
    poly_pts = [(x * S, y * S) for (x, y) in QUAD_750]
    poly_dr.polygon(poly_pts, fill=255)
    in_quad = np.asarray(poly_img, dtype=np.uint8) > 128

    r, g, b = bg_arr[:, :, 0], bg_arr[:, :, 1], bg_arr[:, :, 2]
    # Cream interior is bright and low-saturation compared to golden honey-oak rim (r - b > 68)
    cream_raw = in_quad & (r > 186) & (g > 170) & (b > 142) & ((r - b) < 64)

    # Morphological cleanup + soft 3px feathered edge right where tiles tuck under the wooden wall
    mask_img = Image.fromarray((cream_raw.astype(np.uint8) * 255), mode="L")
    mask_img = mask_img.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(5))
    mask_soft = mask_img.filter(ImageFilter.GaussianBlur(radius=2.2))
    alpha_interior = np.asarray(mask_soft, dtype=np.float32) / 255.0

    # 2. Extract the REAL Pixar GI lightmap (diagonal window sunbeam + top/side oak wall AO)
    #    from the empty cream floor itself!
    #    Reference sunlit bright cream floor color ≈ 92nd percentile inside the tray floor
    floor_pixels = bg_arr[cream_raw]
    ref_cream = np.percentile(floor_pixels, 92, axis=0)  # e.g. [247, 236, 217]
    print(f"[bg3d] Reference sunlit cream floor RGB = {ref_cream.round(1)}")
    # Compute smooth per-channel lighting ratio (clamped gently so sunbeam brightens & AO deepens naturally)
    lightmap = np.clip(bg_arr / np.maximum(ref_cream[None, None, :], 1.0), 0.72, 1.04)
    # Slightly enhance the warm inner-wall AO contrast for tactile 3D recessed depth
    lightmap = 1.0 - (1.0 - lightmap) * 1.18
    lightmap = np.clip(lightmap, 0.68, 1.04)

    # 3. Build crisp 9x9 beveled ceramic tile atlas (1800x1800 = 200px per tile)
    #    Composite RGBA tiles onto soft warm ceramic grout + trim 5px rounded-corner alpha gap so ZERO black corner pinholes!
    def prep_clean_tile(path: Path, grout_rgb: tuple[int, int, int]) -> Image.Image:
        raw = Image.open(path).convert("RGBA")
        # Crop slightly inward so transparent rounded corners never leave dark diamond pinholes
        w0, h0 = raw.size
        m = int(w0 * 0.055)
        inner = raw.crop((m, m, w0 - m, h0 - m))
        bg_g = Image.new("RGBA", inner.size, (*grout_rgb, 255))
        bg_g.alpha_composite(inner)
        return bg_g.convert("RGB").resize((200, 200), Image.LANCZOS)

    tile_l = prep_clean_tile(MINIGAME / "subpkg_assets/images/themes/toyshop/cell_light.png", (236, 226, 206))
    tile_t = prep_clean_tile(MINIGAME / "subpkg_assets/images/themes/toyshop/cell_tint.png", (184, 219, 217))

    # Match the prototype's serene cream & soft seafoam-mint ceramic tiles cleanly
    tile_l = ImageEnhance.Brightness(tile_l).enhance(1.02)
    tile_t = ImageEnhance.Color(tile_t).enhance(1.06)

    grid_n = 9
    tile_sz = 200
    slab_sz = grid_n * tile_sz  # 1800
    slab = Image.new("RGB", (slab_sz, slab_sz), (222, 224, 214))
    for row in range(grid_n):
        for col in range(grid_n):
            t_im = tile_l if (row + col) % 2 == 0 else tile_t
            slab.paste(t_im, (col * tile_sz, row * tile_sz))

    # Subtle soft recessed tile bevel grout lines matching prototype (warm soft stone, never harsh dark)
    dr = ImageDraw.Draw(slab)
    for i in range(1, grid_n):
        pos = i * tile_sz
        dr.line([(0, pos), (slab_sz, pos)], fill=(198, 206, 198), width=3)
        dr.line([(pos, 0), (pos, slab_sz)], fill=(198, 206, 198), width=3)
        # Delicate top-left sunlight micro-highlight right next to grout!
        dr.line([(0, pos + 3), (slab_sz, pos + 3)], fill=(246, 244, 236), width=2)
        dr.line([(pos + 3, 0), (pos + 3, slab_sz)], fill=(246, 244, 236), width=2)

    # 4. Exact inverse-homography warp of 1800x1800 slab -> 2x perspective trapezoid
    dst_pts = [(x * S, y * S) for (x, y) in QUAD_750]
    src_pts = [(0.0, 0.0), (float(slab_sz), 0.0), (float(slab_sz), float(slab_sz)), (0.0, float(slab_sz))]
    # PIL PERSPECTIVE transform maps output (x,y) -> input (u,v), so solve dst -> src!
    H_inv = solve_homography(dst_pts, src_pts)
    coeffs = (
        H_inv[0, 0], H_inv[0, 1], H_inv[0, 2],
        H_inv[1, 0], H_inv[1, 1], H_inv[1, 2],
        H_inv[2, 0], H_inv[2, 1],
    )
    warped_tiles = slab.transform((W, H), Image.PERSPECTIVE, coeffs, resample=Image.BICUBIC)
    warped_arr = np.asarray(warped_tiles, dtype=np.float32)

    # 5. Multiply real Pixar GI sunbeam + inner oak wall shadows onto the 9x9 perspective tiles!
    lit_tiles = np.clip(warped_arr * lightmap, 0, 255)

    # 6. Composite seamlessly inside the oak tray's feathered interior mask
    a3 = alpha_interior[:, :, None]
    comp = bg_arr * (1.0 - a3) + lit_tiles * a3
    out_2x = Image.fromarray(np.clip(comp, 0, 255).astype(np.uint8), mode="RGB")
    out_1x = out_2x.resize((750, 1334), Image.LANCZOS)

    out_path = MINIGAME / "subpkg_assets/images/themes/toyshop/game_bg.jpg"
    out_1x.save(out_path, format="JPEG", quality=93, optimize=True)
    print(f"[jpg]  {out_path.relative_to(PROJECT)} ({out_1x.size[0]}x{out_1x.size[1]}, {out_path.stat().st_size // 1024} KB)")
    return out_1x


def fit_grounded_toy(rgba: Image.Image, size: int = 192, max_fill: float = 0.94, bottom_pad: int = 6) -> Image.Image:
    """
    Fits a 3/4-angle toy sprite into a square frame with ALL toys bottom-aligned to the exact
    same tabletop ground plane (y = size - bottom_pad), so every toy sits solidly on the tile!
    """
    trimmed = base.trim_alpha(rgba, pad=2)
    tw, th = trimmed.size
    target = int(size * max_fill)
    scale = min(target / max(1, tw), target / max(1, th))
    nw = max(1, int(round(tw * scale)))
    nh = max(1, int(round(th * scale)))
    resized = trimmed.resize((nw, nh), Image.LANCZOS)

    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ox = (size - nw) // 2
    oy = max(2, size - bottom_pad - nh)
    canvas.paste(resized, (ox, oy), resized)
    return canvas


def build_grounded_blindbox_sheet() -> list[tuple[str, Image.Image]]:
    """
    Extracts all 7 elevated ~28-deg Pixar blindbox toys + Wild Rainbow Swirl Ball
    with bottom-aligned tabletop grounding and builds 3 pose rows (front, tilt_l, tilt_r).
    """
    qa: list[tuple[str, Image.Image]] = []
    cells_a = base.q4_cells(BRAIN / "blindbox_3d_persp_a_1797295474225.jpg")
    cells_b = base.q4_cells(BRAIN / "blindbox_3d_persp_b_1797295479872.jpg")

    # 7 colors in exact PieceConfig order: 0=red, 1=yellow, 2=blue, 3=green, 4=purple, 5=orange, 6=cyan
    raw_7 = cells_a + cells_b[:3]
    names = ["red_imp", "yellow_duck", "blue_penguin", "green_dino", "purple_cube", "orange_cat", "cyan_seal"]
    cut_7 = []
    for nm, cell in zip(names, raw_7):
        cut = base.exterior_white_cutout(cell, thresh=243, sat_max=15)
        # Slightly boost warm Pixar saturation & crisp micro-contrast so toys pop vibrantly on tiles!
        rgb_part = ImageEnhance.Contrast(cut.convert("RGB")).enhance(1.05)
        rgb_part = ImageEnhance.Color(rgb_part).enhance(1.06)
        cut = Image.merge("RGBA", (*rgb_part.split(), cut.split()[3]))
        cut_7.append(cut)
        qa.append((nm, fit_grounded_toy(cut, 192, 0.94, 6)))

    frame = 192
    sheet = Image.new("RGBA", (frame * 7, frame * 3), (0, 0, 0, 0))
    for ci, toy in enumerate(cut_7):
        front = fit_grounded_toy(toy, frame, 0.94, 6)
        # Gentle lively hop-tilt frames pivoted near the toy's base
        tl = fit_grounded_toy(toy.rotate(8, resample=Image.BICUBIC, expand=True), frame, 0.93, 6)
        tr = fit_grounded_toy(toy.rotate(-8, resample=Image.BICUBIC, expand=True), frame, 0.93, 6)
        sheet.paste(front, (ci * frame, 0), front)
        sheet.paste(tl, (ci * frame, frame), tl)
        sheet.paste(tr, (ci * frame, frame * 2), tr)

    base.save_png(sheet, MINIGAME / "subpkg_assets/images/pieces/blindbox_sheet.png")

    # Rainbow Swirl Star Wild Ball (bottom-right of sheet B)
    wild_cut = base.exterior_white_cutout(cells_b[3], thresh=243, sat_max=15)
    wild_fit = fit_grounded_toy(wild_cut, 192, 0.94, 6)
    base.save_png(wild_fit, MINIGAME / "subpkg_assets/images/pieces/special_wild.png")
    qa.append(("wild_rainbow", wild_fit))
    return qa


def build_realistic_contact_shadow():
    """
    Creates a 100% organic, edge-free 3-lobe PURE GAUSSIAN (exp(-d^2)) Pixar tabletop contact shadow
    centered cleanly at (96, 96) inside 192x192 so BallSprite places it right under the toy's base:
      - Lobe 1: Tight contact crevice AO hugging the underside of the toy base
      - Lobe 2: Soft directional sunlit penumbra spreading gently down-right (+x, +y)
      - Lobe 3: Ultra-soft ambient ground bounce falloff (zero hard line, zero drawn ellipse!)
    """
    S = 192
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)

    # Pure Gaussian falloff exp(-d^2) -> infinitely smooth, zero visible contour line!
    d0_sq = ((xx - 94.0) / 44.0) ** 2 + ((yy - 94.0) / 17.0) ** 2
    lobe_ao = np.exp(-d0_sq) * 0.68

    d1_sq = ((xx - 110.0) / 58.0) ** 2 + ((yy - 102.0) / 26.0) ** 2
    lobe_cast = np.exp(-d1_sq) * 0.46

    d2_sq = ((xx - 104.0) / 70.0) ** 2 + ((yy - 100.0) / 36.0) ** 2
    lobe_soft = np.exp(-d2_sq) * 0.16

    # Combine smoothly via probabilistic screen union (never clips into a flat plateau!)
    alpha = 1.0 - (1.0 - lobe_ao) * (1.0 - lobe_cast) * (1.0 - lobe_soft)
    # Feather outer 10px margin to strict 0 so texture quad edge is invisible
    edge_x = np.clip(np.minimum(xx, S - 1 - xx) / 12.0, 0.0, 1.0)
    edge_y = np.clip(np.minimum(yy, S - 1 - yy) / 12.0, 0.0, 1.0)
    alpha = np.clip(alpha * edge_x * edge_y, 0.0, 0.84)

    # Warm shaded tabletop ceramic shadow tint (natural over cream & aqua tiles!)
    arr = np.zeros((S, S, 4), dtype=np.uint8)
    arr[:, :, 0] = 26
    arr[:, :, 1] = 44
    arr[:, :, 2] = 48
    arr[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)

    sh_im = Image.fromarray(arr, mode="RGBA")
    base.save_png(sh_im, MINIGAME / "subpkg_assets/images/pieces/contact_shadow.png")
    return sh_im


def build_tall_gacha_tube() -> tuple[Image.Image, Image.Image]:
    """
    Re-extracts the exact 1:1 Pixar gacha tube from ui_toyshop_kit_pixar_1to1 and extends ONLY
    the uniform vertical clear-glass middle cylinder (+116px -> 179x536) so 3 blindbox toys sit
    comfortably inside the clear glass chamber with generous margin from BOTH brass caps!
    """
    kit = base.q4_cells(BRAIN / "ui_toyshop_kit_pixar_1to1_1797293303567.jpg")
    tube_raw = base.trim_alpha(base.exterior_white_cutout(kit[1], thresh=244, sat_max=14), pad=2)
    # Resize base extract to canonical 179x420 first (exact deterministic baseline!)
    base_h = 420
    base_w = int(round(tube_raw.width * (base_h / tube_raw.height)))
    tube_420 = tube_raw.resize((base_w, base_h), Image.LANCZOS)

    # Vertical 3-slice extension of ONLY the clean clear-glass cylinder [y=110..270]
    y1, y2 = 110, 270
    extra_h = 116
    new_h = base_h + extra_h  # 536
    top_cap = tube_420.crop((0, 0, base_w, y1))
    mid_glass = tube_420.crop((0, y1, base_w, y2)).resize((base_w, (y2 - y1) + extra_h), Image.LANCZOS)
    bot_base = tube_420.crop((0, y2, base_w, base_h))

    tall = Image.new("RGBA", (base_w, new_h), (0, 0, 0, 0))
    tall.paste(top_cap, (0, 0))
    tall.paste(mid_glass, (0, y1))
    tall.paste(bot_base, (0, y2 + extra_h))

    # Split cleanly into Back Layer (brass cap/base + faint back glass wall) & Front Glass Specular Overlay
    # Clear glass chamber spans y in [87..410] inside 536px (~16.2% .. 76.5%!)
    arr = np.asarray(tall, dtype=np.float32)
    h, w = arr.shape[:2]
    back = arr.copy()
    glass = np.zeros_like(arr)
    for y in range(int(h * 0.165), int(h * 0.760)):
        for x in range(int(w * 0.10), int(w * 0.90)):
            r, g, b, a = arr[y, x]
            if a < 10:
                continue
            sat = max(r, g, b) - min(r, g, b)
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            if sat < 24 and lum > 175:
                back[y, x, 3] = min(a, 34.0)
                if lum > 224:
                    glass[y, x] = [255.0, 255.0, 255.0, min(145.0, (lum - 216.0) * 3.8)]
                elif x < w * 0.21 or x > w * 0.79:
                    glass[y, x] = [232.0, 248.0, 250.0, 68.0]

    tube_back = Image.fromarray(np.clip(back, 0, 255).astype(np.uint8), mode="RGBA")
    tube_glass = Image.fromarray(np.clip(glass, 0, 255).astype(np.uint8), mode="RGBA")
    base.save_png(tube_back, MINIGAME / "subpkg_assets/images/themes/toyshop/gacha_tube_back.png")
    base.save_png(tube_glass, MINIGAME / "subpkg_assets/images/themes/toyshop/gacha_tube_glass.png")
    print(f"[tube] Extended clear-glass gacha tube: {tube_back.size} (chamber y=16.5%..76.0%)")
    return tube_back, tube_glass


def build_hero_bottom_bar_kit() -> list[tuple[str, Image.Image]]:
    """
    Installs the tall 28-deg two-tier ceramic pedestal, bottom-right ivory-dish teal gear button,
    harmonized top-left ivory-dish teal back button, and upgraded props_3d_sheet.png.
    """
    qa: list[tuple[str, Image.Image]] = []
    kit = base.q4_cells(BRAIN / "toyshop_bottom_bar_kit_1to1_1797295502896.jpg")

    # 1. Tall two-tier ceramic pedestal (preserve exact sculpted aspect ratio!)
    ped = base.trim_alpha(base.exterior_white_cutout(kit[0], thresh=244, sat_max=14), pad=4)
    pw = 256
    ph = int(round(ped.height * (pw / ped.width)))
    ped = ped.resize((pw, ph), Image.LANCZOS)
    base.save_png(ped, MINIGAME / "subpkg_assets/images/ui/prop_pedestal_round.png")
    qa.append(("pedestal_tall", ped))

    # 2. Bottom-right round ivory-dish teal settings button + harmonized top-left ivory-dish back button!
    gear_btn = base.fit_square(base.exterior_white_cutout(kit[1], thresh=244, sat_max=14), 192, 0.94)
    base.save_png(gear_btn, MINIGAME / "subpkg_assets/images/ui/btn_settings_counter.png")
    qa.append(("btn_settings_counter", gear_btn))

    back_raw = Image.open(BRAIN / "btn_back_saucer_1to1_1797338466416.jpg").convert("RGB")
    back_btn = base.fit_square(base.exterior_white_cutout(back_raw, thresh=244, sat_max=14), 192, 0.94)
    base.save_png(back_btn, MINIGAME / "subpkg_assets/images/ui/btn_back_counter.png")
    qa.append(("btn_back_counter", back_btn))

    # 3. Upgraded props_3d_sheet.png (keep crisp Magnet from existing slot 0, upgrade Mallet & Rainbow Bomb!)
    old_props = Image.open(MINIGAME / "subpkg_assets/images/ui/props_3d_sheet.png").convert("RGBA")
    slot_w = old_props.width // 3
    magnet = base.fit_square(old_props.crop((0, 0, slot_w, old_props.height)), 256, 0.92)
    mallet = base.fit_square(base.exterior_white_cutout(kit[3], thresh=244, sat_max=14), 256, 0.94)
    rainbow = base.fit_square(base.exterior_white_cutout(kit[2], thresh=244, sat_max=14), 256, 0.95)

    ps = Image.new("RGBA", (256 * 3, 256), (0, 0, 0, 0))
    ps.paste(magnet, (0, 0), magnet)
    ps.paste(mallet, (256, 0), mallet)
    ps.paste(rainbow, (512, 0), rainbow)
    base.save_png(ps, MINIGAME / "subpkg_assets/images/ui/props_3d_sheet.png")
    qa.extend([("prop_magnet", magnet), ("prop_mallet", mallet), ("prop_rainbow", rainbow)])
    return qa


def main():
    bg_3d = bake_3d_perspective_toyshop_bg()
    qa_toys = build_grounded_blindbox_sheet()
    sh = build_realistic_contact_shadow()
    tube_back, _ = build_tall_gacha_tube()
    qa_bar = build_hero_bottom_bar_kit()

    # Save visual QA sheet showing all new toys + contact shadow + tall tube + pedestal + props!
    items = qa_toys + [("contact_shadow", sh), ("tall_tube", tube_back)] + qa_bar
    cols = 4
    rows = (len(items) + cols - 1) // cols
    cell = 220
    board = Image.new("RGB", (cols * cell, rows * cell), (176, 214, 212))
    dr = ImageDraw.Draw(board)
    for idx, (label, im) in enumerate(items):
        r, c = divmod(idx, cols)
        x0, y0 = c * cell, r * cell
        # Draw warm cream tile in top half, turquoise tile in bottom half to check shadow & cutout
        dr.rectangle([x0 + 4, y0 + 4, x0 + cell - 4, y0 + cell // 2], fill=(247, 238, 220))
        dr.rectangle([x0 + 4, y0 + cell // 2, x0 + cell - 4, y0 + cell - 4], fill=(184, 220, 218))
        thumb = im.copy()
        thumb.thumbnail((cell - 28, cell - 40), Image.LANCZOS)
        tx = x0 + (cell - thumb.width) // 2
        ty = y0 + (cell - 22 - thumb.height) // 2
        board.paste(thumb, (tx, ty), thumb)
        dr.text((x0 + 10, y0 + cell - 20), label, fill=(24, 52, 62))
    board.save(WIP / "qa_3d_level_kit.jpg", quality=92)
    print(f"[QA] Saved {WIP / 'qa_3d_level_kit.jpg'}")

    # Also save a preview of baked toyshop/game_bg.jpg right next to WIP for immediate review
    bg_3d.save(WIP / "qa_toyshop_3d_bg_baked.jpg", quality=92)
    print("ALL 3D LEVEL ASSETS BUILT!")


if __name__ == "__main__":
    main()
