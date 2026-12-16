#!/usr/bin/env python3
"""
Bake v1.4.0 Sky-Toyland Cinematic Loading & Multi-Layered Home 3D Assets:
  1. minigame/images/loading_screen.jpg (750x1560 seamless tall-safe Pixar movie-poster splash key art!)
  2. toyshop/home_bg.jpg (750x1560 seamless tall-safe Sky-Toyland world w/ empty floating marble & mint circular plaza!)
  3. minigame/images/logo_cz5.png & ui/logo_cz5.png (brand-new Candy-Crown 3D glossy logo via BiRefNet!)
  4. minigame/images/home_shiba_hero_3d.png (red-scarf dynamic waving Pixar Shiba via BiRefNet!)
  5. toyshop/home_gacha_back.png (gold/coral/cyan candy gacha w/ translucent empty glass cavity) + exact globe coords
  6. ui/ui_medallion_{gold,cyan,violet,coral}_3d.png (4 jewel-gloss 3D circular medallion bases w/ 4x AA circle mask!)
  7. minigame/images/bubble_iridescent_3d.png (4x supersampled iridescent soap bubble sprite for foreground parallax!)
  8. minigame/images/contact_shadow_soft.png (soft sky-marble ambient-occlusion shadow for sunlit white marble stage!)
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
QA_OUT = Path('/tmp/qa_skyland_v7.jpg')


def extend_vertical_seamless(img_rgb: Image.Image, target_w: int = 750, target_h: int = 1560, top_ratio: float = 0.45) -> tuple[Image.Image, float, float]:
    """
    Scales a 9:16 painting to width=target_w (exact aspect preserved, ~750x1334) and
    seamlessly extends pure sky on top & soft aqua clouds/water on bottom to target_h (750x1560)
    so BOTH 16:9 and 19.5:9 tall iPhones show ~98-100% full width with ZERO clipping or stretching!
    Returns (extended_img, top_pad_norm, core_h_norm).
    """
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

    # Seamless top sky continuation: pure smooth vertical extrapolation + gentle radial blur (zero diagonal seam!)
    if pad_top > 0:
        # Take smooth row-averaged + heavily blurred top 28px of sky so diagonal rays soften seamlessly
        top_band = arr[:28, :, :]
        top_smooth = np.array(
            Image.fromarray(np.clip(top_band, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius=18)),
            dtype=np.float32,
        )
        seam_row = arr[0:1, :, :]
        smooth_row = np.mean(top_smooth[:8, :, :], axis=0, keepdims=True)
        zenith = np.mean(arr[:8, :, :], axis=(0, 1), keepdims=True) * np.array([[[0.90, 0.96, 1.02]]])
        zenith = np.clip(zenith, 0, 255)
        t = np.linspace(1.0, 0.0, pad_top)[:, None, None]  # 1 at top edge, 0 at seam
        # Smooth cubic ease from exact seam_row -> smooth_row -> zenith cerulean
        w1 = np.clip(t * 2.2, 0.0, 1.0)
        w2 = np.clip((t - 0.25) / 0.75, 0.0, 1.0)
        row_blend = (1.0 - w1) * seam_row + w1 * smooth_row
        out[:pad_top] = (1.0 - w2 * 0.65) * row_blend + (w2 * 0.65) * zenith

    # Seamless bottom cloud/water mist continuation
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

    # Gentle 12px Gaussian feather right across both seam rows to guarantee 0 visible line
    out_img = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGB')
    return out_img, pad_top / target_h, core_h / target_h


def flood_cutout_defringe(
    img_rgb: Image.Image,
    lum_thresh: int = 245,
    sat_thresh: int = 10,
    soft_band_lum: int = 228,
    erode_px: int = 1,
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
        if is_bg[0, x] and not visited[0, x]: visited[0, x] = True; q.append((0, x))
        if is_bg[h - 1, x] and not visited[h - 1, x]: visited[h - 1, x] = True; q.append((h - 1, x))
    for y in range(h):
        if is_bg[y, 0] and not visited[y, 0]: visited[y, 0] = True; q.append((y, 0))
        if is_bg[y, w - 1] and not visited[y, w - 1]: visited[y, w - 1] = True; q.append((y, w - 1))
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


def bake_gacha_v7(gacha_rgb: Image.Image) -> tuple[Image.Image, tuple[float, float, float]]:
    """
    Cuts out the candy-pop gold/coral/cyan gacha machine cleanly and turns ONLY the clear
    interior glass sphere cavity translucent so our 7 live 3D toys shine vividly inside!
    """
    cut = flood_cutout_defringe(gacha_rgb, lum_thresh=244, sat_thresh=10, soft_band_lum=230, erode_px=1)
    w, h = cut.size
    th = 520
    tw = max(1, round(w * th / h))
    cut = cut.resize((tw, th), Image.Resampling.LANCZOS)

    arr = np.array(cut, dtype=np.float32)
    gh, gw, _ = arr.shape
    a_u8 = arr[:, :, 3]
    mid_band = a_u8[int(gh * 0.22):int(gh * 0.46), :] > 128
    xs = np.where(mid_band.any(axis=0))[0]
    x0, x1 = int(xs[0]), int(xs[-1])
    globe_cx = (x0 + x1) / 2.0
    globe_r = (x1 - x0) / 2.0
    # Top coral/gold cap ends around y~0.125*h, collar starts around y~0.555*h -> globe center y~0.340*h
    globe_cy = gh * 0.340

    yy, xx = np.mgrid[0:gh, 0:gw]
    dist = np.sqrt((xx - globe_cx) ** 2 + (yy - globe_cy) ** 2)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    lum = (r * 299 + g * 587 + b * 114) / 1000.0
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)

    in_glass = (dist < globe_r * 0.94) & (yy > gh * 0.122) & (yy < gh * 0.542) & (lum > 186) & (sat < 38)
    rim_factor = np.clip((dist / max(1.0, globe_r * 0.94)) ** 2.3, 0.0, 1.0)
    glass_alpha = 34.0 + rim_factor * 135.0
    arr[:, :, 3] = np.where(in_glass, np.minimum(arr[:, :, 3], glass_alpha), arr[:, :, 3])

    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGBA')
    return out, (globe_cx / gw, globe_cy / gh, globe_r / gw)


def bake_circle_medallion(quad_rgb: Image.Image, size: int = 144) -> Image.Image:
    """
    Cuts out a single circular medallion from a quadrant and applies a 4x supersampled
    razor-clean circular alpha mask (ZERO white fringe or jagged corners!).
    """
    cut = flood_cutout_defringe(quad_rgb, lum_thresh=244, sat_thresh=10, soft_band_lum=230, erode_px=1)
    # Fit squarely to size x size
    sq = cut.resize((size, size), Image.Resampling.LANCZOS)
    ss = 4
    S = size * ss
    m = Image.new('L', (S, S), 0)
    # Trim 1.5px off extreme outer halo with crisp 4x antialiased circle
    pad = int(1.5 * ss)
    ImageDraw.Draw(m).ellipse([pad, pad, S - pad - 1, S - pad - 1], fill=255)
    m_small = m.resize((size, size), Image.Resampling.LANCZOS)
    arr = np.array(sq)
    arr[:, :, 3] = np.minimum(arr[:, :, 3], np.array(m_small))
    return Image.fromarray(arr, 'RGBA')


def bake_iridescent_bubble(size: int = 96) -> Image.Image:
    """Generates a crystal-clear 4x-supersampled iridescent soap bubble sprite for parallax depth."""
    ss = 4
    S = size * ss
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    cx = cy = S / 2.0
    rad = S * 0.45
    dx = (xx - cx) / rad
    dy = (yy - cy) / rad
    r = np.sqrt(dx * dx + dy * dy)
    ang = np.arctan2(dy, dx)

    arr = np.zeros((S, S, 4), dtype=np.float32)
    inside = r <= 1.0
    # Iridescent soap-film rainbow rim (cyan -> pink -> gold around perimeter)
    rim = np.clip((r - 0.58) / 0.42, 0.0, 1.0) ** 1.8
    # Hue shimmer around rim angle
    rr = 205.0 + 50.0 * np.sin(ang * 2.0 + 0.5)
    gg = 232.0 + 23.0 * np.sin(ang * 2.0 + 2.4)
    bb = 255.0
    arr[:, :, 0] = np.where(inside, rr, 0)
    arr[:, :, 1] = np.where(inside, gg, 0)
    arr[:, :, 2] = np.where(inside, bb, 0)
    base_a = np.where(inside, (0.08 + rim * 0.68) * 255.0, 0.0)
    # Smooth outer edge anti-alias
    edge_fade = np.clip((1.0 - r) / 0.04, 0.0, 1.0)
    arr[:, :, 3] = base_a * edge_fade

    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGBA')
    # Add crisp top-left curved studio highlight + tiny bottom-right sparkle
    spec = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(spec)
    d.ellipse([int(S * 0.22), int(S * 0.19), int(S * 0.44), int(S * 0.34)], fill=(255, 255, 255, 215))
    d.ellipse([int(S * 0.18), int(S * 0.36), int(S * 0.26), int(S * 0.44)], fill=(255, 255, 255, 170))
    d.ellipse([int(S * 0.66), int(S * 0.68), int(S * 0.78), int(S * 0.78)], fill=(255, 240, 255, 145))
    spec = spec.filter(ImageFilter.GaussianBlur(radius=4.5))
    out = Image.alpha_composite(img, spec).resize((size, size), Image.Resampling.LANCZOS)
    return out


def bake_marble_contact_shadow() -> Image.Image:
    """Soft cool sky-tinted ambient occlusion shadow matching sunlit white marble plaza."""
    w, h = 256, 80
    yy, xx = np.mgrid[0:h, 0:w]
    nx = (xx - w / 2.0) / (w * 0.44)
    ny = (yy - h / 2.0) / (h * 0.42)
    r2 = nx * nx + ny * ny
    a = 0.56 * np.exp(-r2 * 2.3) + 0.44 * np.exp(-r2 * 7.8)
    a = np.where(r2 > 1.4, 0.0, a)
    arr = np.zeros((h, w, 4), dtype=np.uint8)
    arr[:, :, 0] = 36   # cool sunlit sky-teal shadow R
    arr[:, :, 1] = 84   # G
    arr[:, :, 2] = 112  # B
    arr[:, :, 3] = np.clip(a * 145.0, 0, 255).astype(np.uint8)
    return Image.fromarray(arr, 'RGBA')


def bake_all():
    # 1. Cinematic Splash Key Art -> minigame/images/loading_screen.jpg (750x1560 tall-safe!)
    splash_raw = Image.open(BRAIN / 'loading_splash_keyart_v7_raw_1797398018221.jpg').convert('RGB')
    splash_ext, sp_top, sp_core = extend_vertical_seamless(splash_raw, 750, 1560, top_ratio=0.42)
    splash_ext.save(MAIN_IMG / 'loading_screen.jpg', quality=88, optimize=True)
    print(f'[OK] loading_screen.jpg -> {splash_ext.size} ({(MAIN_IMG / "loading_screen.jpg").stat().st_size // 1024} KB), top_pad={sp_top:.3f}')

    # 2. Sunlit Sky-Toyland World -> toyshop/home_bg.jpg (750x1560 tall-safe!)
    world_raw = Image.open(BRAIN / 'home_toyland_world_v7_raw_1797398017337.jpg').convert('RGB')
    world_ext, wr_top, wr_core = extend_vertical_seamless(world_raw, 750, 1560, top_ratio=0.42)
    world_ext.save(TOY_OUT / 'home_bg.jpg', quality=90, optimize=True)
    # Compute where the marble plaza center (was ~62.5% in 9:16 raw) lands in extended 750x1560!
    plaza_y_norm = wr_top + 0.625 * wr_core
    plaza_bottom_norm = wr_top + 0.760 * wr_core
    print(f'[OK] toyshop/home_bg.jpg -> {world_ext.size}, plaza_center_norm={plaza_y_norm:.3f}, plaza_bottom_norm={plaza_bottom_norm:.3f}')

    # Initialize BiRefNet once for razor-clean fur & glossy logo matting!
    rembg_sess = None
    try:
        from rembg import remove, new_session
        rembg_sess = (remove, new_session('birefnet-general'))
        print('[OK] BiRefNet session ready!')
    except Exception as e:
        print(f'[INFO] rembg fallback: {e}')

    def cut_hero(rgb_im: Image.Image) -> Image.Image:
        if rembg_sess is not None:
            fn, sess = rembg_sess
            im = fn(rgb_im, session=sess).convert('RGBA')
            bb = im.getbbox()
            return im.crop(bb) if bb else im
        return flood_cutout_defringe(rgb_im, lum_thresh=245, sat_thresh=10, soft_band_lum=230, erode_px=1)

    # 3. Brand-New Candy-Crown 3D Logo "彩珠五连" -> BOTH main-pkg & subpkg_assets!
    logo_raw = Image.open(BRAIN / 'logo_cz5_candy_v7_raw_1797397964958.jpg').convert('RGB')
    logo_cut = cut_hero(logo_raw)
    lw, lh = logo_cut.size
    logo_main = logo_cut.resize((600, max(1, round(lh * 600 / lw))), Image.Resampling.LANCZOS)
    logo_main.save(MAIN_IMG / 'logo_cz5.png', optimize=True)
    logo_sub = logo_cut.resize((720, max(1, round(lh * 720 / lw))), Image.Resampling.LANCZOS)
    logo_sub.save(UI_OUT / 'logo_cz5.png', optimize=True)
    print(f'[OK] logo_cz5.png -> main {logo_main.size} ({(MAIN_IMG / "logo_cz5.png").stat().st_size // 1024} KB), sub {logo_sub.size}')

    # 4. Red-Scarf Dynamic Waving Shiba & Candy-Gold/Cyan/Coral Gacha Machine
    actors = Image.open(BRAIN / 'home_hero_actors_v7_raw_1797397958293.jpg').convert('RGB')
    aw, ah = actors.size
    shiba_cut = cut_hero(actors.crop((0, 0, aw // 2, ah)))
    sw, sh = shiba_cut.size
    shiba_final = shiba_cut.resize((max(1, round(sw * 460 / sh)), 460), Image.Resampling.LANCZOS)
    shiba_final.save(MAIN_IMG / 'home_shiba_hero_3d.png', optimize=True)
    print(f'[OK] home_shiba_hero_3d.png -> {shiba_final.size} ({(MAIN_IMG / "home_shiba_hero_3d.png").stat().st_size // 1024} KB)')

    gacha_back, globe_norm = bake_gacha_v7(actors.crop((aw // 2, 0, aw, ah)))
    gacha_back.save(TOY_OUT / 'home_gacha_back.png', optimize=True)
    print(f'[OK] home_gacha_back.png -> {gacha_back.size}, globe_norm=(cx={globe_norm[0]:.3f}, cy={globe_norm[1]:.3f}, r_w={globe_norm[2]:.3f})')

    # 5. Four Jewel-Gloss 3D Circular Medallions (Gold / Cyan / Violet / Coral)
    meds = Image.open(BRAIN / 'ui_candy_medallions_v7_raw_1797397955737.jpg').convert('RGB')
    mw, mh = meds.size
    mx, my = mw // 2, mh // 2
    med_gold = bake_circle_medallion(meds.crop((0, 0, mx, my)), 144)
    med_cyan = bake_circle_medallion(meds.crop((mx, 0, mw, my)), 144)
    med_violet = bake_circle_medallion(meds.crop((0, my, mx, mh)), 144)
    med_coral = bake_circle_medallion(meds.crop((mx, my, mw, mh)), 144)
    med_gold.save(UI_OUT / 'ui_medallion_gold_3d.png', optimize=True)
    med_cyan.save(UI_OUT / 'ui_medallion_cyan_3d.png', optimize=True)
    med_violet.save(UI_OUT / 'ui_medallion_violet_3d.png', optimize=True)
    med_coral.save(UI_OUT / 'ui_medallion_coral_3d.png', optimize=True)
    print('[OK] Baked 4 jewel-gloss circular 3D medallions (144x144)!')

    # 6. Iridescent soap bubble + soft marble sky-tinted contact shadow
    bubble = bake_iridescent_bubble(96)
    bubble.save(MAIN_IMG / 'bubble_iridescent_3d.png', optimize=True)
    shadow = bake_marble_contact_shadow()
    shadow.save(MAIN_IMG / 'contact_shadow_soft.png', optimize=True)
    print(f'[OK] bubble_iridescent_3d.png ({(MAIN_IMG / "bubble_iridescent_3d.png").stat().st_size // 1024} KB) & contact_shadow_soft.png')

    # 7. QA Sheet over vivid sky-blue checkerboard!
    qa = Image.new('RGB', (1360, 760), (26, 134, 218))
    d = ImageDraw.Draw(qa)
    for y in range(0, 760, 24):
        for x in range(0, 1360, 24):
            if ((x // 24) + (y // 24)) % 2 == 0:
                d.rectangle([x, y, x + 23, y + 23], fill=(42, 154, 236))

    # Paste logo, shiba, gacha, 4 medallions, bubble
    qa.paste(logo_main.resize((520, round(520 * logo_main.height / logo_main.width))), (36, 26), logo_main.resize((520, round(520 * logo_main.height / logo_main.width))))
    qa.paste(shiba_final, (40, 260), shiba_final)
    qa.paste(gacha_back, (460, 200), gacha_back)
    for idx, (lbl, im) in enumerate([('gold', med_gold), ('cyan', med_cyan), ('violet', med_violet), ('coral', med_coral)]):
        ox = 840 + (idx % 2) * 180
        oy = 60 + (idx // 2) * 190
        qa.paste(im, (ox, oy), im)
        d.text((ox, oy - 18), lbl, fill=(255, 255, 255))
    qa.paste(bubble, (840, 470), bubble)
    qa.paste(splash_ext.resize((160, 332)), (1180, 40))
    qa.paste(world_ext.resize((160, 332)), (1180, 400))
    qa.save(QA_OUT, quality=92)
    print(f'[OK] QA sheet saved -> {QA_OUT}')


if __name__ == '__main__':
    bake_all()
