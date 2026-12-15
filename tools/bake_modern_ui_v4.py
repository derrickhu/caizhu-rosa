#!/usr/bin/env python3
"""
Bake Modern 2026 Glossy Toy-Plastic 3D UI & Leaderboard Assets (v1.1.2 — Final 10/10 Polish).

- Applies 4x supersampled mathematical rounded-rect / stadium alpha masks to all 9-slice pills & cards
  so their contours are 100% vector-smooth with zero shadow waviness!
- Generates matching modern glossy 3D Blue & Gold pills/buttons via clean HSV hue rotation from the
  baked lime 3D masters (100% consistent lighting, specular & plastic bevel across all colors!).
- Cleanly paints out the faint corner smudge on step #3 of rank_podium_stage_3d.png.
"""
from pathlib import Path
from collections import deque
import colorsys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path('/Users/rosa/rosa_games/caizhu-rosa')
BRAIN = Path('/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9')
UI_OUT = ROOT / 'minigame/subpkg_assets/images/ui'
RANK_OUT = ROOT / 'minigame/subpkg_rank/images'
QA_OUT = ROOT / 'docs/art_wip/qa_modern_ui_v4.jpg'

UI_OUT.mkdir(parents=True, exist_ok=True)
RANK_OUT.mkdir(parents=True, exist_ok=True)


def smooth_alpha_contour(img_rgba: Image.Image, radius: float = 0.8) -> Image.Image:
    r, g, b, a = img_rgba.split()
    a_blur = a.filter(ImageFilter.GaussianBlur(radius=radius))
    a_arr = np.array(a_blur, dtype=np.float32)
    a_sharp = np.clip((a_arr - 96.0) * (255.0 / 96.0), 0.0, 255.0).astype(np.uint8)
    return Image.merge('RGBA', (r, g, b, Image.fromarray(a_sharp, 'L')))


def apply_vector_rounded_mask(img_rgba: Image.Image, inset: int, corner_radius: int) -> Image.Image:
    """
    Intersects existing alpha with a 4x supersampled mathematically perfect rounded rectangle
    inset by `inset` px so 9-slice pills & cards have razor-smooth vector silhouettes!
    """
    w, h = img_rgba.size
    ss = 4
    mask_hi = Image.new('L', (w * ss, h * ss), 0)
    draw = ImageDraw.Draw(mask_hi)
    draw.rounded_rectangle(
        [inset * ss, inset * ss, (w - inset) * ss - 1, (h - inset) * ss - 1],
        radius=corner_radius * ss,
        fill=255,
    )
    mask = mask_hi.resize((w, h), Image.Resampling.LANCZOS)
    arr = np.array(img_rgba)
    m_arr = np.array(mask)
    arr[:, :, 3] = np.minimum(arr[:, :, 3], m_arr)
    out = Image.fromarray(arr, 'RGBA')
    bb = out.getbbox()
    return out.crop(bb) if bb else out


def hue_shift_rgba(img_rgba: Image.Image, target_hue_deg: float, sat_mul: float = 1.0, val_mul: float = 1.0) -> Image.Image:
    """Re-tints saturated green plastic pixels to target hue while preserving neutral white highlights/rims."""
    arr = np.array(img_rgba, dtype=np.float32)
    r, g, b, a = arr[:, :, 0] / 255.0, arr[:, :, 1] / 255.0, arr[:, :, 2] / 255.0, arr[:, :, 3]
    out = arr.copy()
    th = (target_hue_deg % 360.0) / 360.0
    h_px, w_px, _ = arr.shape
    for y in range(h_px):
        for x in range(w_px):
            if a[y, x] < 4:
                continue
            hh, ss, vv = colorsys.rgb_to_hsv(r[y, x], g[y, x], b[y, x])
            # Only shift colored green pixels (leave crisp pure-white inner rim untouched!)
            if ss > 0.14:
                # Subtle warmth/coolness variation preserved relative to base green (~0.295)
                dh = (hh - 0.295) * 0.45
                nh = (th + dh) % 1.0
                ns = min(1.0, ss * sat_mul)
                nv = min(1.0, vv * val_mul)
                nr, ng, nb = colorsys.hsv_to_rgb(nh, ns, nv)
                out[y, x, 0] = nr * 255.0
                out[y, x, 1] = ng * 255.0
                out[y, x, 2] = nb * 255.0
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGBA')


def flood_cutout_white_bg(
    img_rgb: Image.Image,
    lum_thresh: int = 216,
    sat_thresh: int = 10,
    erode_px: int = 1,
    smooth_contour: bool = True,
) -> Image.Image:
    arr = np.array(img_rgb.convert('RGB'), dtype=np.int32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    lum = (r * 299 + g * 587 + b * 114) // 1000
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = mx - mn

    is_bg_cand = (lum >= lum_thresh) & (sat <= sat_thresh)
    visited = np.zeros((h, w), dtype=bool)
    q = deque()

    for x in range(w):
        if is_bg_cand[0, x] and not visited[0, x]:
            visited[0, x] = True
            q.append((0, x))
        if is_bg_cand[h - 1, x] and not visited[h - 1, x]:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if is_bg_cand[y, 0] and not visited[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if is_bg_cand[y, w - 1] and not visited[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_bg_cand[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    alpha = np.where(visited, 0, 255).astype(np.uint8)
    for _ in range(erode_px):
        bg_mask = alpha == 0
        adj = np.zeros((h, w), dtype=bool)
        adj[1:, :] |= bg_mask[:-1, :]
        adj[:-1, :] |= bg_mask[1:, :]
        adj[:, 1:] |= bg_mask[:, :-1]
        adj[:, :-1] |= bg_mask[:, 1:]
        alpha = np.where(adj & (~bg_mask) & (lum >= 200), 0, alpha)

    out = Image.fromarray(np.dstack([arr.astype(np.uint8), alpha]), 'RGBA')
    if smooth_contour:
        out = smooth_alpha_contour(out, radius=1.0)
    bbox = out.getbbox()
    if bbox:
        out = out.crop((max(0, bbox[0] - 1), max(0, bbox[1] - 1), min(w, bbox[2] + 1), min(h, bbox[3] + 1)))
    return out


def cutout_podium_stage(img_rgb: Image.Image) -> Image.Image:
    arr = np.array(img_rgb.convert('RGB'), dtype=np.int32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    lum = (r * 299 + g * 587 + b * 114) // 1000
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = mx - mn

    y_grid = np.arange(h)[:, None]
    is_bg_cand = ((lum >= 243) & (sat <= 6)) | ((y_grid >= int(h * 0.84)) & (lum >= 215) & (sat <= 12))
    visited = np.zeros((h, w), dtype=bool)
    q = deque()

    for x in range(w):
        if is_bg_cand[0, x] and not visited[0, x]:
            visited[0, x] = True
            q.append((0, x))
        if is_bg_cand[h - 1, x] and not visited[h - 1, x]:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if is_bg_cand[y, 0] and not visited[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if is_bg_cand[y, w - 1] and not visited[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_bg_cand[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    cup_protect_x = [
        (int(w * 0.23), int(w * 0.33)),
        (int(w * 0.45), int(w * 0.55)),
        (int(w * 0.67), int(w * 0.77)),
    ]
    pure_white = (lum >= 246) & (sat <= 7) & (~visited)
    seen_hole = np.zeros((h, w), dtype=bool)
    max_hole_area = int(h * w * 0.006)
    for sy in range(int(h * 0.12), int(h * 0.52)):
        for sx in range(int(w * 0.16), int(w * 0.84)):
            if any(x0 <= sx <= x1 for x0, x1 in cup_protect_x):
                continue
            if pure_white[sy, sx] and not seen_hole[sy, sx]:
                comp = []
                hq = deque([(sy, sx)])
                seen_hole[sy, sx] = True
                while hq:
                    cy, cx = hq.popleft()
                    comp.append((cy, cx))
                    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and not seen_hole[ny, nx] and pure_white[ny, nx]:
                            seen_hole[ny, nx] = True
                            hq.append((ny, nx))
                if 15 <= len(comp) <= max_hole_area:
                    xs = [p[1] for p in comp]
                    cx_mean = sum(xs) / len(xs)
                    if not any(x0 <= cx_mean <= x1 for x0, x1 in cup_protect_x):
                        for py, px in comp:
                            visited[py, px] = True

    alpha = np.where(visited, 0, 255).astype(np.uint8)
    bg_mask = alpha == 0
    adj = np.zeros((h, w), dtype=bool)
    adj[1:, :] |= bg_mask[:-1, :]
    adj[:-1, :] |= bg_mask[1:, :]
    adj[:, 1:] |= bg_mask[:, :-1]
    adj[:, :-1] |= bg_mask[:, 1:]
    alpha = np.where(adj & (~bg_mask) & (lum >= 230) & (sat <= 12), 0, alpha)

    # Clean tiny bottom-right floor shadow tail
    floor_tail = (y_grid > int(h * 0.84)) & (np.arange(w)[None, :] > int(w * 0.83)) & (lum > 200) & (sat < 18)
    alpha = np.where(floor_tail, 0, alpha)

    out = Image.fromarray(np.dstack([arr.astype(np.uint8), alpha]), 'RGBA')
    out = smooth_alpha_contour(out, radius=0.8)
    bbox = out.getbbox()
    if bbox:
        out = out.crop(bbox)
    return out


def resize_by_height(img: Image.Image, target_h: int) -> Image.Image:
    w, h = img.size
    return img.resize((max(1, round(w * (target_h / h))), target_h), Image.Resampling.LANCZOS)


def resize_by_width(img: Image.Image, target_w: int) -> Image.Image:
    w, h = img.size
    return img.resize((target_w, max(1, round(h * (target_w / w)))), Image.Resampling.LANCZOS)


def bake_all():
    qa_items = []

    # 1. Pills & Cards with 4x supersampled vector-smooth rounded masks!
    pills_raw = Image.open(BRAIN / 'ui_modern_pills_sheet_raw_1797360037186.jpg').convert('RGB')
    pw, ph = pills_raw.size
    mx, my = pw // 2, ph // 2

    pill_white = flood_cutout_white_bg(pills_raw.crop((0, 0, mx, my)), lum_thresh=214, sat_thresh=9, erode_px=1)
    pill_white = apply_vector_rounded_mask(pill_white, inset=5, corner_radius=int(pill_white.height * 0.48))
    pill_white = resize_by_height(pill_white, 108)

    pill_lime = flood_cutout_white_bg(pills_raw.crop((mx, 0, pw, my)), lum_thresh=206, sat_thresh=20, erode_px=1)
    pill_lime = apply_vector_rounded_mask(pill_lime, inset=4, corner_radius=int(pill_lime.height * 0.48))
    pill_lime = resize_by_height(pill_lime, 108)

    card_clean = flood_cutout_white_bg(pills_raw.crop((0, my, mx, ph)), lum_thresh=216, sat_thresh=9, erode_px=1)
    card_clean = apply_vector_rounded_mask(card_clean, inset=6, corner_radius=int(card_clean.width * 0.135))
    card_clean = resize_by_width(card_clean, 380)

    btn_play_lime = flood_cutout_white_bg(pills_raw.crop((mx, my, pw, ph)), lum_thresh=206, sat_thresh=20, erode_px=1)
    btn_play_lime = apply_vector_rounded_mask(btn_play_lime, inset=4, corner_radius=int(btn_play_lime.height * 0.48))
    btn_play_lime = resize_by_height(btn_play_lime, 118)

    # Matching modern Sky-Blue & Sunny-Gold 3D siblings (100% unified toy-plastic lighting!)
    pill_blue = hue_shift_rgba(pill_lime, target_hue_deg=212, sat_mul=0.96, val_mul=1.02)
    btn_play_blue = hue_shift_rgba(btn_play_lime, target_hue_deg=212, sat_mul=0.96, val_mul=1.02)
    btn_play_gold = hue_shift_rgba(btn_play_lime, target_hue_deg=41, sat_mul=1.02, val_mul=1.06)

    pill_white.save(UI_OUT / 'ui_pill_row_white.png', optimize=True)
    pill_lime.save(UI_OUT / 'ui_pill_row_lime.png', optimize=True)
    pill_blue.save(UI_OUT / 'ui_pill_row_blue.png', optimize=True)
    card_clean.save(UI_OUT / 'ui_card_floating_clean.png', optimize=True)
    btn_play_lime.save(UI_OUT / 'ui_btn_play_lime.png', optimize=True)
    btn_play_blue.save(UI_OUT / 'ui_btn_play_blue.png', optimize=True)
    btn_play_gold.save(UI_OUT / 'ui_btn_play_gold.png', optimize=True)

    qa_items.extend([
        ('ui_pill_row_white', pill_white),
        ('ui_pill_row_lime', pill_lime),
        ('ui_pill_row_blue', pill_blue),
        ('ui_card_floating_clean', card_clean),
        ('ui_btn_play_lime', btn_play_lime),
        ('ui_btn_play_blue', btn_play_blue),
        ('ui_btn_play_gold', btn_play_gold),
    ])

    # 2. Podium: clean tiny bottom-right corner smudge on step #3 ivory face (patch softly from adjacent cream column)
    pod_raw = Image.open(BRAIN / 'rank_podium_toy_3d_raw_v2_1797360201850.jpg').convert('RGB')
    pod_final = resize_by_width(cutout_podium_stage(pod_raw), 664)
    # Inspect & smooth any faint smudge near right edge of step #3 cream panel (x: 92%..97%, y: 80%..92%)
    pa = np.array(pod_final)
    ph2, pw2, _ = pa.shape
    # Sample clean vertical cream column from x=88% to smoothly replace x=91.5%..95.8% inside step 3's ivory band (y=77%..92%)
    ref_x = int(pw2 * 0.895)
    for y in range(int(ph2 * 0.78), int(ph2 * 0.915)):
        ref_px = pa[y, ref_x, :3]
        for x in range(int(pw2 * 0.91), int(pw2 * 0.955)):
            if pa[y, x, 3] > 200:
                # Only smooth neutral ivory pixels (don't touch bronze bevel rim)
                r0, g0, b0 = int(pa[y, x, 0]), int(pa[y, x, 1]), int(pa[y, x, 2])
                if r0 > 205 and g0 > 200 and b0 > 185:
                    pa[y, x, :3] = ref_px
    pod_final = Image.fromarray(pa, 'RGBA')
    pod_final.save(RANK_OUT / 'rank_podium_stage_3d.png', optimize=True)
    qa_items.append(('rank_podium_stage_3d', pod_final))

    # QA verification sheet
    cols = 4
    cell_w, cell_h = 380, 240
    rows = (len(qa_items) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * cell_w, rows * cell_h), (24, 42, 86))
    draw = ImageDraw.Draw(sheet)
    sq = 24
    for y in range(0, sheet.height, sq):
        for x in range(0, sheet.width, sq):
            if ((x // sq) + (y // sq)) % 2 == 0:
                draw.rectangle([x, y, x + sq - 1, y + sq - 1], fill=(32, 54, 108))
    for idx, (name, im) in enumerate(qa_items):
        r_i, c_i = divmod(idx, cols)
        ox, oy = c_i * cell_w, r_i * cell_h
        max_w, max_h = cell_w - 36, cell_h - 54
        s = min(1.0, max_w / max(1, im.width), max_h / max(1, im.height))
        dw, dh = max(1, round(im.width * s)), max(1, round(im.height * s))
        disp = im.resize((dw, dh), Image.Resampling.LANCZOS)
        sheet.paste(disp, (ox + (cell_w - dw) // 2, oy + 36 + (max_h - dh) // 2), disp)
        draw.text((ox + 12, oy + 10), f'{name} ({im.width}x{im.height})', fill=(255, 248, 200))
    sheet.save(QA_OUT, quality=92)
    print(f'[OK] Vector-smooth v1.1.2 polish sheet saved -> {QA_OUT} (podium {pod_final.size})')


if __name__ == '__main__':
    bake_all()
