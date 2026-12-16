#!/usr/bin/env python3
"""
Bake ALL 12 v1.2.0 3D Celebration Theater, Chest Ceremony & Modern Sky-Blue Modal Kit assets.
Uses np.int32 luminance BFS flood-fill + 4x supersampled geometric masks on symmetrical UI controls
for 100% vector-smooth zero-halo edges, plus enclosed handle-hole removal on trophy_coins_3d.
"""
from pathlib import Path
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path('/Users/rosa/rosa_games/caizhu-rosa')
BRAIN = Path('/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9')
UI_OUT = ROOT / 'minigame/subpkg_assets/images/ui'
QA_OUT = Path('/tmp/qa_v120_kit.jpg')
UI_OUT.mkdir(parents=True, exist_ok=True)


def smooth_alpha(img_rgba: Image.Image, radius: float = 0.8) -> Image.Image:
    r, g, b, a = img_rgba.split()
    a_arr = np.array(a.filter(ImageFilter.GaussianBlur(radius=radius)), dtype=np.float32)
    a_sharp = np.clip((a_arr - 96.0) * (255.0 / 96.0), 0.0, 255.0).astype(np.uint8)
    return Image.merge('RGBA', (r, g, b, Image.fromarray(a_sharp, 'L')))


def apply_rounded_mask(img_rgba: Image.Image, inset: int, corner_radius: int) -> Image.Image:
    w, h = img_rgba.size
    ss = 4
    m = Image.new('L', (w * ss, h * ss), 0)
    ImageDraw.Draw(m).rounded_rectangle(
        [inset * ss, inset * ss, (w - inset) * ss - 1, (h - inset) * ss - 1],
        radius=corner_radius * ss,
        fill=255,
    )
    arr = np.array(img_rgba)
    arr[:, :, 3] = np.minimum(arr[:, :, 3], np.array(m.resize((w, h), Image.Resampling.LANCZOS)))
    out = Image.fromarray(arr, 'RGBA')
    bb = out.getbbox()
    return out.crop(bb) if bb else out


def apply_circle_mask(img_rgba: Image.Image, inset: int) -> Image.Image:
    w, h = img_rgba.size
    ss = 4
    m = Image.new('L', (w * ss, h * ss), 0)
    ImageDraw.Draw(m).ellipse([inset * ss, inset * ss, (w - inset) * ss - 1, (h - inset) * ss - 1], fill=255)
    arr = np.array(img_rgba)
    arr[:, :, 3] = np.minimum(arr[:, :, 3], np.array(m.resize((w, h), Image.Resampling.LANCZOS)))
    out = Image.fromarray(arr, 'RGBA')
    bb = out.getbbox()
    return out.crop(bb) if bb else out


def flood_cutout(
    img_rgb: Image.Image,
    lum_thresh: int = 232,
    sat_thresh: int = 16,
    erode_px: int = 1,
    punch_small_white_holes: bool = False,
    hole_y_max_frac: float = 0.65,
) -> Image.Image:
    arr = np.array(img_rgb.convert('RGB'), dtype=np.int32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    lum = (r * 299 + g * 587 + b * 114) // 1000
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)

    is_bg = (lum >= lum_thresh) & (sat <= sat_thresh)
    visited = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if is_bg[0, x] and not visited[0, x]:
            visited[0, x] = True; q.append((0, x))
        if is_bg[h - 1, x] and not visited[h - 1, x]:
            visited[h - 1, x] = True; q.append((h - 1, x))
    for y in range(h):
        if is_bg[y, 0] and not visited[y, 0]:
            visited[y, 0] = True; q.append((y, 0))
        if is_bg[y, w - 1] and not visited[y, w - 1]:
            visited[y, w - 1] = True; q.append((y, w - 1))
    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_bg[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    if punch_small_white_holes:
        pure_w = (lum >= 244) & (sat <= 8) & (~visited)
        seen = np.zeros((h, w), dtype=bool)
        max_area = int(h * w * 0.04)
        for sy in range(int(h * 0.05), int(h * hole_y_max_frac)):
            for sx in range(int(w * 0.05), int(w * 0.95)):
                if pure_w[sy, sx] and not seen[sy, sx]:
                    comp = []
                    hq = deque([(sy, sx)])
                    seen[sy, sx] = True
                    while hq:
                        cy, cx = hq.popleft()
                        comp.append((cy, cx))
                        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                            ny, nx = cy + dy, cx + dx
                            if 0 <= ny < h and 0 <= nx < w and not seen[ny, nx] and pure_w[ny, nx]:
                                seen[ny, nx] = True
                                hq.append((ny, nx))
                    if 16 <= len(comp) <= max_area:
                        for py, px in comp:
                            visited[py, px] = True

    alpha = np.where(visited, 0, 255).astype(np.uint8)
    for _ in range(erode_px):
        bg = alpha == 0
        adj = np.zeros((h, w), dtype=bool)
        adj[1:, :] |= bg[:-1, :]
        adj[:-1, :] |= bg[1:, :]
        adj[:, 1:] |= bg[:, :-1]
        adj[:, :-1] |= bg[:, 1:]
        alpha = np.where(adj & (~bg) & (lum >= 205), 0, alpha)

    out = smooth_alpha(Image.fromarray(np.dstack([arr.astype(np.uint8), alpha]), 'RGBA'), 0.8)
    bb = out.getbbox()
    return out.crop(bb) if bb else out


def resize_w(im: Image.Image, tw: int) -> Image.Image:
    w, h = im.size
    return im.resize((tw, max(1, round(h * tw / w))), Image.Resampling.LANCZOS)


def resize_h(im: Image.Image, th: int) -> Image.Image:
    w, h = im.size
    return im.resize((max(1, round(w * th / h)), th), Image.Resampling.LANCZOS)


def bake_all():
    qa = []

    # ── 1. Celebration Theater Kit (2x2) ─────────────────────────────────
    s1 = Image.open(BRAIN / 'ui_celebration_theater_kit_raw_1797388031379.jpg').convert('RGB')
    w, h = s1.size; mx, my = w // 2, h // 2

    chest_closed = resize_w(flood_cutout(s1.crop((0, 0, mx, my)), lum_thresh=198, sat_thresh=24, erode_px=1), 300)
    rib_trumpets = resize_w(flood_cutout(s1.crop((mx, 0, w, my)), lum_thresh=234, sat_thresh=16, erode_px=1, punch_small_white_holes=True, hole_y_max_frac=0.72), 580)
    stage_pedestal = resize_w(flood_cutout(s1.crop((0, my, mx, h)), lum_thresh=192, sat_thresh=26, erode_px=2), 420)
    gift_box = resize_h(flood_cutout(s1.crop((mx, my, w, h)), lum_thresh=208, sat_thresh=22, erode_px=1, punch_small_white_holes=True, hole_y_max_frac=0.55), 112)

    chest_closed.save(UI_OUT / 'chest_closed_3d.png', optimize=True)
    rib_trumpets.save(UI_OUT / 'ribbon_celebration_trumpets.png', optimize=True)
    stage_pedestal.save(UI_OUT / 'stage_pedestal_3d.png', optimize=True)
    gift_box.save(UI_OUT / 'icon_gift_box_3d.png', optimize=True)
    qa.extend([
        ('chest_closed_3d', chest_closed),
        ('ribbon_celebration_trumpets', rib_trumpets),
        ('stage_pedestal_3d', stage_pedestal),
        ('icon_gift_box_3d', gift_box),
    ])

    # ── 2. Modern Modal Kit (2x2) — 4x supersampled geometric vector masks! ──
    s2 = Image.open(BRAIN / 'ui_modern_modal_kit_raw_1797388032739.jpg').convert('RGB')
    w, h = s2.size; mx, my = w // 2, h // 2

    modal_sky = flood_cutout(s2.crop((0, 0, mx, my)), lum_thresh=220, sat_thresh=18, erode_px=1)
    modal_sky = apply_rounded_mask(modal_sky, inset=3, corner_radius=int(modal_sky.width * 0.145))
    modal_sky = resize_w(modal_sky, 380)

    btn_close = flood_cutout(s2.crop((mx, 0, w, my)), lum_thresh=222, sat_thresh=18, erode_px=1)
    btn_close = apply_circle_mask(btn_close, inset=2)
    btn_close = resize_h(btn_close, 96)

    btn_cyan = flood_cutout(s2.crop((0, my, mx, h)), lum_thresh=216, sat_thresh=20, erode_px=1)
    btn_cyan = apply_rounded_mask(btn_cyan, inset=3, corner_radius=int(btn_cyan.height * 0.48))
    btn_cyan = resize_h(btn_cyan, 118)

    btn_coral = flood_cutout(s2.crop((mx, my, w, h)), lum_thresh=216, sat_thresh=20, erode_px=1)
    btn_coral = apply_rounded_mask(btn_coral, inset=3, corner_radius=int(btn_coral.height * 0.48))
    btn_coral = resize_h(btn_coral, 118)

    modal_sky.save(UI_OUT / 'ui_modal_sky_9slice.png', optimize=True)
    btn_close.save(UI_OUT / 'btn_close_coral_3d.png', optimize=True)
    btn_cyan.save(UI_OUT / 'ui_btn_play_cyan.png', optimize=True)
    btn_coral.save(UI_OUT / 'ui_btn_play_coral.png', optimize=True)
    qa.extend([
        ('ui_modal_sky_9slice', modal_sky),
        ('btn_close_coral_3d', btn_close),
        ('ui_btn_play_cyan', btn_cyan),
        ('ui_btn_play_coral', btn_coral),
    ])

    # ── 3. Stage FX & Hero Icons Kit (2x2) ───────────────────────────────
    s3 = Image.open(BRAIN / 'ui_stage_fx_kit_raw_1797388034341.jpg').convert('RGB')
    w, h = s3.size; mx, my = w // 2, h // 2

    crown = resize_w(flood_cutout(s3.crop((0, 0, mx, my)), lum_thresh=226, sat_thresh=18, erode_px=1), 160)
    ad_ticket = resize_w(flood_cutout(s3.crop((mx, 0, w, my)), lum_thresh=222, sat_thresh=14, erode_px=1), 116)
    medallion = flood_cutout(s3.crop((0, my, mx, h)), lum_thresh=220, sat_thresh=10, erode_px=1)
    medallion = apply_circle_mask(medallion, inset=4)
    medallion = resize_w(medallion, 220)
    trophy_coins = resize_w(flood_cutout(s3.crop((mx, my, w, h)), lum_thresh=198, sat_thresh=24, erode_px=1, punch_small_white_holes=True, hole_y_max_frac=0.68), 320)

    crown.save(UI_OUT / 'icon_crown_3d.png', optimize=True)
    ad_ticket.save(UI_OUT / 'icon_ad_ticket_3d.png', optimize=True)
    medallion.save(UI_OUT / 'ui_medallion_dish_3d.png', optimize=True)
    trophy_coins.save(UI_OUT / 'trophy_coins_3d.png', optimize=True)
    qa.extend([
        ('icon_crown_3d', crown),
        ('icon_ad_ticket_3d', ad_ticket),
        ('ui_medallion_dish_3d', medallion),
        ('trophy_coins_3d', trophy_coins),
    ])

    # Dark-navy checkerboard QA montage
    cols, cw, ch = 4, 360, 260
    rows = (len(qa) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * cw, rows * ch), (20, 34, 72))
    d = ImageDraw.Draw(sheet)
    for y in range(0, sheet.height, 24):
        for x in range(0, sheet.width, 24):
            if ((x // 24) + (y // 24)) % 2 == 0:
                d.rectangle([x, y, x + 23, y + 23], fill=(28, 48, 98))
    for i, (name, im) in enumerate(qa):
        r_i, c_i = divmod(i, cols)
        ox, oy = c_i * cw, r_i * ch
        s = min(1.0, (cw - 36) / max(1, im.width), (ch - 52) / max(1, im.height))
        dw, dh = max(1, round(im.width * s)), max(1, round(im.height * s))
        disp = im.resize((dw, dh), Image.Resampling.LANCZOS)
        sheet.paste(disp, (ox + (cw - dw) // 2, oy + 36 + (ch - 52 - dh) // 2), disp)
        d.text((ox + 12, oy + 10), f'{name} ({im.width}x{im.height})', fill=(255, 245, 190))
    sheet.save(QA_OUT, quality=92)
    print(f'[OK] Baked all 12 v1.2.0 3D assets -> {QA_OUT}')


if __name__ == '__main__':
    bake_all()
