#!/usr/bin/env python3
"""
Bake v2.0 "Bright Toy Boutique" (晴空精品潮玩馆) Unified Full-Game 3D Assets:
  1. toyshop/game_bg.jpg (750x1334: sunlit arched window + white marble shelf + ice-mint tabletop +
     exact ±0.05px projective-warped pearl-white & champagne-gold tray + 81 pearl/ice-mint glazed tiles!)
  2. toyshop/home_bg.jpg (750x1560 tall-safe seamless coastal white-marble boutique terrace)
  3. minigame/images/home_shiba_hero_3d.png (restored red-scarf dynamic waving Pixar Shiba via BiRefNet)
  4. ui/hud_plaque_cream.png, ui/prop_pedestal_round.png, ui/btn_{back,settings}_{counter,white_3d}.png
  5. toyshop/gacha_tube_{back,glass}.png & ui/stage_pedestal_3d.png (marble & champagne-gold pedestal)
  6. ui/ui_modal_boutique_9slice.png, ui/ui_heading_sky_boutique.png,
     ui/ribbon_{celebration,cool}_boutique.png
  7. ui/boutique_chest_{closed,open}.png (Tiffany-mint, pearl-white & champagne-gold luxury blindbox chest)
"""
from pathlib import Path
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path('/Users/rosa/rosa_games/caizhu-rosa')
BRAIN = Path('/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9')
MAIN_IMG = ROOT / 'minigame/images'
TOY_OUT = ROOT / 'minigame/subpkg_assets/images/themes/toyshop'
UI_OUT = ROOT / 'minigame/subpkg_assets/images/ui'
QA_OUT = Path('/tmp/qa_boutique_v8.jpg')

# Exact TOYSHOP_BOARD_QUAD_NORM from src/utils/boardPerspective.ts on 750x1334!
BOARD_INNER_QUAD = [
    (124.0, 502.0),  # TL
    (636.0, 502.0),  # TR
    (681.0, 1022.0), # BR
    (82.0, 1022.0),  # BL
]


def find_perspective_coeffs(src_pts, dst_pts):
    """
    PIL.Image.Transform.PERSPECTIVE maps OUTPUT (x,y) -> INPUT (u,v),
    so pass dst_pts as output quad and src_pts as input quad.
    """
    matrix = []
    for (x, y), (u, v) in zip(dst_pts, src_pts):
        matrix.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        matrix.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    A = np.array(matrix, dtype=np.float64)
    B = np.array([c for pt in src_pts for c in pt], dtype=np.float64)
    return np.linalg.solve(A, B).tolist()


def flood_cutout_defringe(
    img_rgb: Image.Image,
    lum_thresh: int = 244,
    sat_thresh: int = 10,
    soft_band_lum: int = 228,
    erode_px: int = 1,
    flood_interior: bool = False,
) -> Image.Image:
    """Clean exterior BFS flood-fill with optical white-defringe (np.int32 safe)."""
    arr = np.array(img_rgb.convert('RGB'), dtype=np.int32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    lum = (r * 299 + g * 587 + b * 114) // 1000
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)

    is_bg = (lum >= lum_thresh) & (sat <= sat_thresh)
    visited = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if is_bg[0, x] and not visited[0, x]: visited[0, x] = True; q.append((0, x))
        if is_bg[h - 1, x] and not visited[h - 1, x]: visited[h - 1, x] = True; q.append((h - 1, x))
    for y in range(h):
        if is_bg[y, 0] and not visited[y, 0]: visited[y, 0] = True; q.append((y, 0))
        if is_bg[y, w - 1] and not visited[y, w - 1]: visited[y, w - 1] = True; q.append((y, w - 1))
    if flood_interior:
        cy, cx = h // 2, w // 2
        if is_bg[cy, cx] and not visited[cy, cx]:
            visited[cy, cx] = True
            q.append((cy, cx))

    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_bg[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    alpha = np.where(visited, 0, 255).astype(np.uint8)
    for _ in range(erode_px):
        bg = alpha == 0
        adj = np.zeros((h, w), dtype=bool)
        adj[1:, :] |= bg[:-1, :]
        adj[:-1, :] |= bg[1:, :]
        adj[:, 1:] |= bg[:, :-1]
        adj[:, :-1] |= bg[:, 1:]
        alpha = np.where(adj & (~bg) & (lum >= soft_band_lum) & (sat <= sat_thresh + 10), 0, alpha)

    rgb_f = arr.astype(np.float32)
    for _ in range(2):
        bg = alpha < 40
        adj = np.zeros((h, w), dtype=bool)
        adj[1:, :] |= bg[:-1, :]
        adj[:-1, :] |= bg[1:, :]
        adj[:, 1:] |= bg[:, :-1]
        adj[:, :-1] |= bg[:, 1:]
        ring = adj & (alpha >= 40) & (lum >= soft_band_lum - 18) & (sat <= 24)
        if ring.any():
            t = np.clip((255.0 - lum) / max(1.0, (255.0 - (soft_band_lum - 24))), 0.15, 1.0)
            alpha = np.where(ring, np.minimum(alpha, (t * 255.0).astype(np.uint8)), alpha)
            af = np.clip(alpha.astype(np.float32) / 255.0, 0.25, 1.0)[:, :, None]
            rgb_f = np.where(ring[:, :, None], np.clip((rgb_f - (1.0 - af) * 255.0) / af, 0.0, 255.0), rgb_f)

    out = Image.fromarray(np.dstack([rgb_f.astype(np.uint8), alpha]), 'RGBA')
    r_c, g_c, b_c, a_c = out.split()
    a_arr = np.array(a_c.filter(ImageFilter.GaussianBlur(radius=0.6)), dtype=np.float32)
    a_sharp = np.clip((a_arr - 96.0) * (255.0 / 96.0), 0.0, 255.0).astype(np.uint8)
    out = Image.merge('RGBA', (r_c, g_c, b_c, Image.fromarray(a_sharp, 'L')))
    bb = out.getbbox()
    return out.crop(bb) if bb else out


def bake_circle_icon(crop_rgb: Image.Image, size: int = 144) -> Image.Image:
    cut = flood_cutout_defringe(crop_rgb, lum_thresh=244, sat_thresh=10, soft_band_lum=228, erode_px=1)
    sq = cut.resize((size, size), Image.Resampling.LANCZOS)
    ss = 4
    S = size * ss
    m = Image.new('L', (S, S), 0)
    pad = int(1.5 * ss)
    ImageDraw.Draw(m).ellipse([pad, pad, S - pad - 1, S - pad - 1], fill=255)
    arr = np.array(sq)
    arr[:, :, 3] = np.minimum(arr[:, :, 3], np.array(m.resize((size, size), Image.Resampling.LANCZOS)))
    return Image.fromarray(arr, 'RGBA')


def extend_vertical_seamless(img_rgb: Image.Image, target_w: int = 750, target_h: int = 1560, top_ratio: float = 0.42):
    src_w, src_h = img_rgb.size
    core_h = round(src_h * (target_w / src_w))
    core = img_rgb.resize((target_w, core_h), Image.Resampling.LANCZOS)
    if core_h >= target_h:
        return core.resize((target_w, target_h), Image.Resampling.LANCZOS), 0.0, 1.0

    extra = target_h - core_h
    pad_top = round(extra * top_ratio)
    pad_bot = extra - pad_top

    arr = np.array(core, dtype=np.float32)
    out = np.zeros((target_h, target_w, 3), dtype=np.float32)
    out[pad_top:pad_top + core_h] = arr

    if pad_top > 0:
        top_band = arr[:28, :, :]
        top_smooth = np.array(
            Image.fromarray(np.clip(top_band, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius=18)),
            dtype=np.float32,
        )
        seam_row = arr[0:1, :, :]
        smooth_row = np.mean(top_smooth[:8, :, :], axis=0, keepdims=True)
        zenith = np.clip(np.mean(arr[:8, :, :], axis=(0, 1), keepdims=True) * np.array([[[0.90, 0.96, 1.02]]]), 0, 255)
        t = np.linspace(1.0, 0.0, pad_top)[:, None, None]
        w1 = np.clip(t * 2.2, 0.0, 1.0)
        w2 = np.clip((t - 0.25) / 0.75, 0.0, 1.0)
        out[:pad_top] = (1.0 - w2 * 0.65) * ((1.0 - w1) * seam_row + w1 * smooth_row) + (w2 * 0.65) * zenith

    if pad_bot > 0:
        strip_h = min(pad_bot, 150)
        bot_strip = arr[core_h - strip_h:core_h][::-1].copy()
        if strip_h < pad_bot:
            bot_strip = np.array(
                Image.fromarray(bot_strip.astype(np.uint8)).resize((target_w, pad_bot), Image.Resampling.BILINEAR),
                dtype=np.float32,
            )
        bot_blur = np.array(
            Image.fromarray(np.clip(bot_strip, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius=16)),
            dtype=np.float32,
        )
        t = np.linspace(0.0, 1.0, pad_bot)[:, None, None]
        seam_row = arr[core_h - 1:core_h, :, :]
        out[pad_top + core_h:] = (1.0 - t * 0.85) * seam_row + (t * 0.85) * bot_blur

    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGB'), pad_top / target_h, core_h / target_h


def split_connected_horizontal(img_rgb: Image.Image, expected_count: int = 3):
    """Splits horizontally separated items on pure #FFFFFF into clean bounding-box crops."""
    arr = np.array(img_rgb.convert('RGB'), dtype=np.int32)
    lum = (arr[:, :, 0] * 299 + arr[:, :, 1] * 587 + arr[:, :, 2] * 114) // 1000
    sat = np.maximum(np.maximum(arr[:, :, 0], arr[:, :, 1]), arr[:, :, 2]) - np.minimum(np.minimum(arr[:, :, 0], arr[:, :, 1]), arr[:, :, 2])
    fg_cols = ((lum < 242) | (sat > 12)).any(axis=0)
    spans = []
    in_run = False
    start = 0
    for x, v in enumerate(fg_cols):
        if v and not in_run:
            start = x
            in_run = True
        elif not v and in_run:
            if x - start > 18:
                spans.append((start, x))
            in_run = False
    if in_run and len(fg_cols) - start > 18:
        spans.append((start, len(fg_cols)))
    # Merge tiny gaps if more than expected
    while len(spans) > expected_count:
        gaps = [spans[i + 1][0] - spans[i][1] for i in range(len(spans) - 1)]
        idx = int(np.argmin(gaps))
        spans[idx:idx + 2] = [(spans[idx][0], spans[idx + 1][1])]
    crops = []
    h = img_rgb.height
    for x0, x1 in spans:
        pad = 12
        crops.append(img_rgb.crop((max(0, x0 - pad), 0, min(img_rgb.width, x1 + pad), h)))
    return crops


def bake_gacha_tube(tube_rgb: Image.Image) -> tuple[Image.Image, Image.Image]:
    """Extracts the empty champagne-gold & crystal preview tube into back + front specular glass."""
    cut = flood_cutout_defringe(tube_rgb, lum_thresh=245, sat_thresh=10, soft_band_lum=230, erode_px=1)
    th = 536
    tw = max(1, round(cut.width * th / cut.height))
    cut = cut.resize((tw, th), Image.Resampling.LANCZOS)

    arr = np.array(cut, dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    lum = (r * 299 + g * 587 + b * 114) / 1000.0
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)

    # Glass chamber runs from y ~ 0.160*h to 0.822*h; make center crystal clear while preserving gold cap/base!
    yy, xx = np.mgrid[0:h, 0:w]
    in_chamber = (yy > h * 0.160) & (yy < h * 0.822) & (lum > 185) & (sat < 30)
    # Distance from left/right glass wall
    nx = np.abs((xx - w / 2.0) / max(1.0, w * 0.40))
    rim_a = 28.0 + np.clip((nx - 0.55) / 0.45, 0.0, 1.0) ** 1.8 * 145.0
    back_arr = arr.copy()
    back_arr[:, :, 3] = np.where(in_chamber, np.minimum(a, rim_a), a)
    tube_back = Image.fromarray(np.clip(back_arr, 0, 255).astype(np.uint8), 'RGBA')

    # Clean vertical curved glass specular highlights overlay
    glass = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(glass)
    y0, y1 = int(h * 0.18), int(h * 0.76)
    d.rounded_rectangle([int(w * 0.21), y0, int(w * 0.30), y1], radius=8, fill=(255, 255, 255, 132))
    d.rounded_rectangle([int(w * 0.76), y0 + 16, int(w * 0.81), y1 - 14], radius=5, fill=(235, 250, 255, 86))
    glass = glass.filter(ImageFilter.GaussianBlur(radius=1.4))
    g_arr = np.array(glass, dtype=np.float32)
    g_arr[:, :, 3] = np.where(a < 25, 0.0, g_arr[:, :, 3])
    tube_glass = Image.fromarray(np.clip(g_arr, 0, 255).astype(np.uint8), 'RGBA')
    return tube_back, tube_glass


def bake_all():
    rembg_sess = None
    try:
        from rembg import remove, new_session
        rembg_sess = (remove, new_session('birefnet-general'))
        print('[OK] BiRefNet session ready!')
    except Exception as e:
        print(f'[INFO] rembg unavailable ({e})')

    def cut_birefnet(rgb_im: Image.Image) -> Image.Image:
        if rembg_sess is not None:
            fn, sess = rembg_sess
            im = fn(rgb_im, session=sess).convert('RGBA')
            bb = im.getbbox()
            return im.crop(bb) if bb else im
        return flood_cutout_defringe(rgb_im, lum_thresh=244, sat_thresh=10, soft_band_lum=228, erode_px=1)

    # ── 1. Board Kit & HUD Kit (boutique_level_board_and_hud_v8) ─────────────
    kit = Image.open(BRAIN / 'boutique_level_board_and_hud_v8_raw_1797603235299.jpg').convert('RGB')
    kw, kh = kit.size
    kmx, kmy = kw // 2, kh // 2

    # TL: Hollow Pearl-White & Champagne-Gold Perspective Board Frame
    frame_cut = flood_cutout_defringe(
        kit.crop((0, 0, kmx, kmy)),
        lum_thresh=244, sat_thresh=10, soft_band_lum=230, erode_px=1, flood_interior=True,
    )
    frame_512 = frame_cut.resize((512, 512), Image.Resampling.LANCZOS)
    frame_512.save(TOY_OUT / 'board_frame.png', optimize=True)

    # TR: Two clean Ceramic Tiles (Pearl-White & Ice-Mint-Sky)
    tile_crops = split_connected_horizontal(kit.crop((kmx, 0, kw, kmy)), expected_count=2)
    cell_light = flood_cutout_defringe(tile_crops[0], lum_thresh=248, sat_thresh=6, soft_band_lum=240, erode_px=0).resize((160, 160), Image.Resampling.LANCZOS)
    cell_tint = flood_cutout_defringe(tile_crops[1], lum_thresh=246, sat_thresh=8, soft_band_lum=236, erode_px=0).resize((160, 160), Image.Resampling.LANCZOS)
    cell_light.save(TOY_OUT / 'cell_light.png', optimize=True)
    cell_tint.save(TOY_OUT / 'cell_tint.png', optimize=True)
    print(f'[OK] Baked board_frame {frame_512.size}, cell_light & cell_tint (160x160)')

    # BL: Blank Pearl-White & Sky-Blue Tab HUD Score Plaque
    plaque_cut = flood_cutout_defringe(kit.crop((0, kmy, kmx, kh)), lum_thresh=244, sat_thresh=10, soft_band_lum=228, erode_px=1)
    plaque_final = plaque_cut.resize((360, 265), Image.Resampling.LANCZOS)
    plaque_final.save(UI_OUT / 'hud_plaque_cream.png', optimize=True)
    print(f'[OK] Baked ui/hud_plaque_cream.png -> {plaque_final.size}')

    # BR: Round Pedestal + Back Arrow + Settings Gear
    br_items = split_connected_horizontal(kit.crop((kmx, kmy, kw, kh)), expected_count=3)
    ped_cut = flood_cutout_defringe(br_items[0], lum_thresh=244, sat_thresh=10, soft_band_lum=228, erode_px=1)
    ped_final = ped_cut.resize((220, max(1, round(ped_cut.height * 220 / ped_cut.width))), Image.Resampling.LANCZOS)
    ped_final.save(UI_OUT / 'prop_pedestal_round.png', optimize=True)

    back_btn = bake_circle_icon(br_items[1], 144)
    gear_btn = bake_circle_icon(br_items[2], 144)
    back_btn.save(UI_OUT / 'btn_back_counter.png', optimize=True)
    back_btn.save(UI_OUT / 'btn_back_white_3d.png', optimize=True)
    gear_btn.save(UI_OUT / 'btn_settings_counter.png', optimize=True)
    gear_btn.save(UI_OUT / 'btn_settings_white_3d.png', optimize=True)
    print(f'[OK] Baked prop_pedestal_round {ped_final.size}, btn_back & btn_settings (144x144)')

    # ── 2. Composite EXACT ±0.05px Perspective Boutique Board into toyshop/game_bg.jpg! ──
    # Build the ENTIRE 9x9 tile bed + sleek Pearl-White Porcelain & Champagne-Gold Bevel Tray
    # in ONE unified 4x-supersampled board coordinate space so there is ZERO double-perspective
    # distortion and ±0.05px alignment with BoardPerspective!
    lvl_bg_raw = Image.open(BRAIN / 'boutique_level_stage_bg_v8_raw_1797603261858.jpg').convert('RGB')
    lvl_bg = lvl_bg_raw.resize((750, 1334), Image.Resampling.LANCZOS).convert('RGBA')

    S = 1440            # 9x9 inner tile bed (160px per tile)
    RIM = 92            # Sleek porcelain outer frame width around inner tile bed (~34px on screen!)
    LIP_BOT = 44        # Subtle 3D front thickness extrusion below bottom bevel
    BW = S + RIM * 2
    BH = S + RIM * 2 + LIP_BOT
    board_flat = Image.new('RGBA', (BW, BH), (0, 0, 0, 0))
    d = ImageDraw.Draw(board_flat)

    # 2a. 3D Front vertical porcelain extrusion skirt (soft cool-pearl shade for genuine 3D tray depth)
    d.rounded_rectangle([0, LIP_BOT, BW - 1, BH - 1], radius=96, fill=(214, 224, 232, 255))
    d.rounded_rectangle([4, LIP_BOT - 6, BW - 5, BH - 10], radius=92, fill=(228, 236, 242, 255))

    # 2b. Outer thin Champagne-Gold metallic trim ring + Glossy Pearl-White Porcelain top rim!
    d.rounded_rectangle([0, 0, BW - 1, S + RIM * 2 - 1], radius=92, fill=(208, 178, 126, 255))
    d.rounded_rectangle([8, 8, BW - 9, S + RIM * 2 - 9], radius=86, fill=(246, 226, 182, 255))
    d.rounded_rectangle([16, 16, BW - 17, S + RIM * 2 - 17], radius=80, fill=(250, 253, 255, 255))
    # Subtle top-left sunlit highlight across upper pearl porcelain rim
    d.rounded_rectangle([24, 22, BW - 25, S + RIM * 2 - 28], radius=74, fill=(254, 255, 255, 255))

    # 2c. Inner Champagne-Gold recessed bevel bezel framing the 9x9 tile bed!
    d.rounded_rectangle([RIM - 24, RIM - 24, RIM + S + 24, RIM + S + 24], radius=34, fill=(196, 162, 108, 255))
    d.rounded_rectangle([RIM - 16, RIM - 16, RIM + S + 16, RIM + S + 16], radius=26, fill=(242, 218, 168, 255))
    d.rounded_rectangle([RIM - 8, RIM - 8, RIM + S + 8, RIM + S + 8], radius=18, fill=(176, 216, 222, 255))

    # 2d. Paste all 81 glossy Pearl-White & Ice-Mint Ceramic Tiles cleanly inside [RIM .. RIM+S]!
    cell_px = S // 9  # 160px each
    t_light = cell_light.resize((cell_px - 4, cell_px - 4), Image.Resampling.LANCZOS)
    t_tint = cell_tint.resize((cell_px - 4, cell_px - 4), Image.Resampling.LANCZOS)
    for r in range(9):
        for c in range(9):
            tile = t_light if (r + c) % 2 == 0 else t_tint
            board_flat.paste(tile, (RIM + c * cell_px + 2, RIM + r * cell_px + 2), tile)

    # Subtle inner recessed ambient shadow along the top & left inner gold wall for crisp depth
    recess = Image.new('RGBA', (BW, BH), (0, 0, 0, 0))
    rd = ImageDraw.Draw(recess)
    rd.rectangle([RIM, RIM, RIM + S, RIM + 16], fill=(42, 102, 118, 42))
    rd.rectangle([RIM, RIM, RIM + 12, RIM + S], fill=(42, 102, 118, 26))
    recess = recess.filter(ImageFilter.GaussianBlur(radius=6))
    board_flat = Image.alpha_composite(board_flat, recess)

    # Save flat clean hollow frame for any 2D theme preview too
    frame_flat_preview = board_flat.crop((0, 0, BW, S + RIM * 2)).resize((512, 512), Image.Resampling.LANCZOS)
    # Single exact projective homography mapping inner tile quad [RIM, RIM+S]^2 -> exact BOARD_INNER_QUAD!
    src_inner_quad = [(RIM, RIM), (RIM + S, RIM), (RIM + S, RIM + S), (RIM, RIM + S)]
    coeffs_board = find_perspective_coeffs(src_inner_quad, BOARD_INNER_QUAD)
    warped_board = board_flat.transform((750, 1334), Image.Transform.PERSPECTIVE, coeffs_board, Image.Resampling.BICUBIC)

    # Soft cool-turquoise contact shadow directly under the warped porcelain tray on the mint tabletop!
    tray_alpha = warped_board.split()[3]
    sh_blur = tray_alpha.filter(ImageFilter.GaussianBlur(radius=14))
    sh_arr = np.zeros((1334, 750, 4), dtype=np.uint8)
    sh_arr[:, :, 0] = 32
    sh_arr[:, :, 1] = 104
    sh_arr[:, :, 2] = 122
    sh_arr[:, :, 3] = np.clip(np.array(sh_blur, dtype=np.float32) * 0.36, 0, 255).astype(np.uint8)
    sh_img = Image.fromarray(sh_arr, 'RGBA')
    shadow_layer = Image.new('RGBA', (750, 1334), (0, 0, 0, 0))
    shadow_layer.paste(sh_img, (0, 12), sh_img)

    lvl_comp = Image.alpha_composite(lvl_bg, shadow_layer)
    lvl_comp = Image.alpha_composite(lvl_comp, warped_board)
    lvl_comp.convert('RGB').save(TOY_OUT / 'game_bg.jpg', quality=92, optimize=True)
    print(f'[OK] Baked exact single-homography Bright Toy Boutique toyshop/game_bg.jpg -> (750, 1334)!')

    # ── 3. Home Coastal Boutique Terrace (750x1560 tall-safe!) ───────────────
    home_raw = Image.open(BRAIN / 'boutique_home_terrace_v8_raw_1797603257370.jpg').convert('RGB')
    home_ext, h_top, h_core = extend_vertical_seamless(home_raw, 750, 1560, top_ratio=0.42)
    home_ext.save(TOY_OUT / 'home_bg.jpg', quality=90, optimize=True)
    # In boutique_home_terrace_v8_raw, marble deck center is ~65.5%, front gold rim bottom is ~78.5%
    terrace_center_norm = h_top + 0.655 * h_core
    terrace_bottom_norm = h_top + 0.785 * h_core
    print(f'[OK] Baked toyshop/home_bg.jpg -> {home_ext.size}, terrace_center_norm={terrace_center_norm:.3f}, terrace_bottom_norm={terrace_bottom_norm:.3f}')

    # ── 4. Restore Red-Scarf Dynamic Waving Pixar Shiba (main-pkg) ───────────
    actors = Image.open(BRAIN / 'home_hero_actors_v7_raw_1797397958293.jpg').convert('RGB')
    shiba_cut = cut_birefnet(actors.crop((0, 0, actors.width // 2, actors.height)))
    shiba_final = shiba_cut.resize((max(1, round(shiba_cut.width * 460 / shiba_cut.height)), 460), Image.Resampling.LANCZOS)
    shiba_final.save(MAIN_IMG / 'home_shiba_hero_3d.png', optimize=True)
    print(f'[OK] Restored minigame/images/home_shiba_hero_3d.png -> {shiba_final.size} ({(MAIN_IMG / "home_shiba_hero_3d.png").stat().st_size // 1024} KB)')

    # ── 5. Crystal Preview Tube & Marble Celebration Pedestal ────────────────
    tp = Image.open(BRAIN / 'boutique_tube_and_pedestal_v8_raw_1797603211308.jpg').convert('RGB')
    tube_back, tube_glass = bake_gacha_tube(tp.crop((0, 0, tp.width // 2, tp.height)))
    tube_back.save(TOY_OUT / 'gacha_tube_back.png', optimize=True)
    tube_glass.save(TOY_OUT / 'gacha_tube_glass.png', optimize=True)

    ped_stage = cut_birefnet(tp.crop((tp.width // 2, 0, tp.width, tp.height)))
    ped_stage_final = ped_stage.resize((420, max(1, round(ped_stage.height * 420 / ped_stage.width))), Image.Resampling.LANCZOS)
    ped_stage_final.save(UI_OUT / 'stage_pedestal_3d.png', optimize=True)
    print(f'[OK] Baked gacha_tube_back {tube_back.size}, stage_pedestal_3d {ped_stage_final.size}')

    # ── 6. Unified Modal 9-Slice + Sky Header Pill + Coral/Sky Ribbons ───────
    mr = Image.open(BRAIN / 'boutique_modal_and_ribbons_v8_raw_1797603222025.jpg').convert('RGB')
    mw, mh = mr.size; mmx, mmy = mw // 2, mh // 2

    modal_9s = flood_cutout_defringe(mr.crop((0, 0, mmx, mmy)), lum_thresh=244, sat_thresh=10, soft_band_lum=228, erode_px=1)
    modal_9s = modal_9s.resize((320, max(1, round(modal_9s.height * 320 / modal_9s.width))), Image.Resampling.LANCZOS)
    modal_9s.save(UI_OUT / 'ui_modal_boutique_9slice.png', optimize=True)

    heading_sky = flood_cutout_defringe(mr.crop((mmx, 0, mw, mmy)), lum_thresh=244, sat_thresh=10, soft_band_lum=228, erode_px=1)
    heading_sky = heading_sky.resize((440, max(1, round(heading_sky.height * 440 / heading_sky.width))), Image.Resampling.LANCZOS)
    heading_sky.save(UI_OUT / 'ui_heading_sky_boutique.png', optimize=True)

    rib_win = cut_birefnet(mr.crop((0, mmy, mmx, mh)))
    rib_win = rib_win.resize((620, max(1, round(rib_win.height * 620 / rib_win.width))), Image.Resampling.LANCZOS)
    rib_win.save(UI_OUT / 'ribbon_celebration_boutique.png', optimize=True)

    rib_cool = cut_birefnet(mr.crop((mmx, mmy, mw, mh)))
    rib_cool = rib_cool.resize((620, max(1, round(rib_cool.height * 620 / rib_cool.width))), Image.Resampling.LANCZOS)
    rib_cool.save(UI_OUT / 'ribbon_cool_boutique.png', optimize=True)
    print(f'[OK] Baked modal {modal_9s.size}, heading {heading_sky.size}, ribbons {rib_win.size} / {rib_cool.size}')

    # ── 7. Luxury Blindbox Gift Chest (Closed & Open) ────────────────────────
    ch = Image.open(BRAIN / 'boutique_blindbox_chest_v8_raw_1797603219041.jpg').convert('RGB')
    ch_closed = cut_birefnet(ch.crop((0, 0, ch.width // 2, ch.height)))
    ch_open = cut_birefnet(ch.crop((ch.width // 2, 0, ch.width, ch.height)))
    # Normalize both to identical chest base width (~440px wide) so closed->open transition stays rock solid!
    ch_closed = ch_closed.resize((420, max(1, round(ch_closed.height * 420 / ch_closed.width))), Image.Resampling.LANCZOS)
    ch_open = ch_open.resize((430, max(1, round(ch_open.height * 430 / ch_open.width))), Image.Resampling.LANCZOS)
    ch_closed.save(UI_OUT / 'boutique_chest_closed.png', optimize=True)
    ch_open.save(UI_OUT / 'boutique_chest_open.png', optimize=True)
    print(f'[OK] Baked boutique_chest_closed {ch_closed.size}, boutique_chest_open {ch_open.size}')

    # ── 8. Visual QA Montage ─────────────────────────────────────────────────
    qa = Image.new('RGB', (1680, 960), (20, 68, 152))
    d = ImageDraw.Draw(qa)
    for y in range(0, 960, 24):
        for x in range(0, 1680, 24):
            if ((x // 24) + (y // 24)) % 2 == 0:
                d.rectangle([x, y, x + 23, y + 23], fill=(28, 86, 178))

    # Left: full composed game_bg.jpg + home_bg.jpg previews
    qa.paste(lvl_comp.convert('RGB').resize((260, 462)), (20, 30))
    d.text((20, 10), 'game_bg.jpg (with exact 9x9 perspective board!)', fill=(255, 250, 200))
    qa.paste(home_ext.resize((222, 462)), (300, 30))
    d.text((300, 10), 'home_bg.jpg (750x1560 tall-safe)', fill=(255, 250, 200))

    # Mid-top: plaque, pedestal, back, gear, tube, stage_pedestal
    qa.paste(plaque_final.resize((220, 162)), (550, 40), plaque_final.resize((220, 162)))
    qa.paste(ped_final.resize((160, 86)), (550, 220), ped_final.resize((160, 86)))
    qa.paste(back_btn.resize((96, 96)), (790, 50), back_btn.resize((96, 96)))
    qa.paste(gear_btn.resize((96, 96)), (900, 50), gear_btn.resize((96, 96)))
    tb_s = tube_back.resize((112, 286))
    qa.paste(tb_s, (1030, 30), tb_s)
    ps_s = ped_stage_final.resize((240, round(240 * ped_stage_final.height / ped_stage_final.width)))
    qa.paste(ps_s, (1180, 120), ps_s)

    # Bottom row: modal, heading, 2 ribbons, 2 chests
    m_s = modal_9s.resize((180, round(180 * modal_9s.height / modal_9s.width)))
    qa.paste(m_s, (20, 530), m_s)
    h_s = heading_sky.resize((220, round(220 * heading_sky.height / heading_sky.width)))
    qa.paste(h_s, (220, 530), h_s)
    rw_s = rib_win.resize((300, round(300 * rib_win.height / rib_win.width)))
    qa.paste(rw_s, (220, 620), rw_s)
    rc_s = rib_cool.resize((300, round(300 * rib_cool.height / rib_cool.width)))
    qa.paste(rc_s, (220, 770), rc_s)
    cc_s = ch_closed.resize((240, round(240 * ch_closed.height / ch_closed.width)))
    qa.paste(cc_s, (560, 560), cc_s)
    co_s = ch_open.resize((250, round(250 * ch_open.height / ch_open.width)))
    qa.paste(co_s, (830, 520), co_s)
    sh_s = shiba_final.resize((210, round(210 * shiba_final.height / shiba_final.width)))
    qa.paste(sh_s, (1120, 520), sh_s)

    qa.save(QA_OUT, quality=92)
    print(f'[OK] QA montage saved -> {QA_OUT}')


if __name__ == '__main__':
    bake_all()
