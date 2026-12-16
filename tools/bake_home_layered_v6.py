#!/usr/bin/env python3
"""
Bake v1.3.0 Layered Living Home & Loading Scene Assets:
  1. minigame/images/loading_screen.jpg & toyshop/home_bg.jpg (clean sunlit turquoise-and-oak empty boutique room)
  2. minigame/images/home_shiba_hero_3d.png (high-detail standalone Pixar Shiba w/ soft fur un-premultiply matting)
  3. minigame/images/logo_cz5.png (crisp lightweight main-pkg copy so Loading 0% frame 1 shows full logo!)
  4. toyshop/home_gacha_base_3d.png (empty gacha machine w/ translucent back glass) + exact globe center measurement
  5. toyshop/home_gacha_glass_3d.png (real crystal specular reflection overlay rendered OVER live blindbox toys!)
  6. ui/btn_widget_tile_3d.png & ui/btn_settings_white_3d.png (4x supersampled vector-smooth snow-white 3D tiles)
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
QA_OUT = Path('/tmp/qa_home_layered_v6.jpg')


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


def flood_cutout_defringe(
    img_rgb: Image.Image,
    lum_thresh: int = 246,
    sat_thresh: int = 10,
    soft_band_lum: int = 228,
    erode_px: int = 1,
) -> Image.Image:
    """
    Exterior BFS flood-fill with soft optical white-defringing for fluffy fur & glass edges.
    Uses np.int32 throughout to avoid int16 luminance overflow.
    """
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

    # Erode 1px harsh white halo rim
    for _ in range(erode_px):
        bg = alpha == 0
        adj = np.zeros((h, w), dtype=bool)
        adj[1:, :] |= bg[:-1, :]
        adj[:-1, :] |= bg[1:, :]
        adj[:, 1:] |= bg[:, :-1]
        adj[:, :-1] |= bg[:, 1:]
        alpha = np.where(adj & (~bg) & (lum >= soft_band_lum) & (sat <= sat_thresh + 10), 0, alpha)

    # Soft 2px optical feather & white-background un-premultiplication along silhouette
    rgb_f = arr.astype(np.float32)
    for step in range(2):
        bg = alpha < 40
        adj = np.zeros((h, w), dtype=bool)
        adj[1:, :] |= bg[:-1, :]
        adj[:-1, :] |= bg[1:, :]
        adj[:, 1:] |= bg[:, :-1]
        adj[:, :-1] |= bg[:, 1:]
        ring = adj & (alpha >= 40) & (lum >= soft_band_lum - 18) & (sat <= 24)
        if ring.any():
            # Optical estimate of foreground opacity over white background
            t = np.clip((255.0 - lum) / max(1.0, (255.0 - (soft_band_lum - 24))), 0.15, 1.0)
            new_a = (t * 255.0).astype(np.uint8)
            alpha = np.where(ring, np.minimum(alpha, new_a), alpha)
            # Decontaminate white bleed: C_fg = (C_obs - (1-a)*255) / a
            af = np.clip(alpha.astype(np.float32) / 255.0, 0.25, 1.0)[:, :, None]
            decontam = np.clip((rgb_f - (1.0 - af) * 255.0) / af, 0.0, 255.0)
            rgb_f = np.where(ring[:, :, None], decontam, rgb_f)

    out = Image.fromarray(np.dstack([rgb_f.astype(np.uint8), alpha]), 'RGBA')
    out = smooth_alpha(out, radius=0.6)
    bb = out.getbbox()
    return out.crop(bb) if bb else out


def bake_gacha_machine(gacha_rgb: Image.Image) -> tuple[Image.Image, tuple[float, float, float]]:
    """
    Extracts the empty turquoise-and-ivory 3D gacha machine and makes the interior glass globe
    delicately semi-transparent so the sunlit room shines through behind our live 3D blindbox toys!
    """
    cut = flood_cutout_defringe(gacha_rgb, lum_thresh=244, sat_thresh=10, soft_band_lum=230, erode_px=1)
    # Resize cleanly to height=520
    w, h = cut.size
    th = 520
    tw = max(1, round(w * th / h))
    cut = cut.resize((tw, th), Image.Resampling.LANCZOS)

    arr = np.array(cut, dtype=np.float32)
    gh, gw, _ = arr.shape

    # Locate the circular glass globe center & radius:
    # In this gacha machine silhouette, top turquoise cap is y~0..0.11*h, globe spans y~0.09..0.58*h,
    # base spans y~0.56..1.0*h! Let's measure the widest horizontal span in y in [0.22..0.44].
    a_u8 = arr[:, :, 3]
    mid_band = a_u8[int(gh * 0.24):int(gh * 0.44), :] > 128
    xs = np.where(mid_band.any(axis=0))[0]
    globe_x0, globe_x1 = int(xs[0]), int(xs[-1])
    globe_cx = (globe_x0 + globe_x1) / 2.0
    globe_r = (globe_x1 - globe_x0) / 2.0
    # Top of globe right below the cap (~0.115*h) -> center at ~0.115*h + globe_r * 0.90
    globe_cy = gh * 0.342

    # Make ONLY the clear interior glass pixels (inside globe circle, y < 0.545*h, y > 0.115*h, bright & cool-tinted)
    # softly semi-transparent (preserving turquoise cap, turquoise neck rim, and opaque ceramic base!)
    yy, xx = np.mgrid[0:gh, 0:gw]
    dist = np.sqrt((xx - globe_cx) ** 2 + (yy - globe_cy) ** 2)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    lum = (r * 299 + g * 587 + b * 114) / 1000.0
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)

    in_glass_cavity = (dist < globe_r * 0.94) & (yy > gh * 0.115) & (yy < gh * 0.545) & (lum > 188) & (sat < 42)
    # Near edges of sphere keep higher glass rim alpha (~145), in hollow center drop to ~42 so live toys shine!
    rim_factor = np.clip((dist / max(1.0, globe_r * 0.94)) ** 2.4, 0.0, 1.0)
    glass_alpha = 36.0 + rim_factor * 135.0
    arr[:, :, 3] = np.where(in_glass_cavity, np.minimum(arr[:, :, 3], glass_alpha), arr[:, :, 3])

    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGBA')
    return out, (globe_cx / gw, globe_cy / gh, globe_r / gw)


def bake_glass_glare_overlay(dome_rgb: Image.Image) -> Image.Image:
    """
    Produces a pristine, silky-smooth Pixar blown-glass front reflection overlay (360x360 RGBA):
    - Keeps the real rendered glass dome's subtle cool Fresnel rim around the outer edge (r >= 0.78)
    - Leaves the central window crystal-clear (<= 4% alpha) so live 3D toys inside pop vividly
    - Layers 4x-supersampled curved studio window specular highlights & bottom-right bounce sheen!
    """
    cut = flood_cutout_defringe(dome_rgb, lum_thresh=247, sat_thresh=8, soft_band_lum=238, erode_px=1)
    cut = cut.resize((360, 360), Image.Resampling.LANCZOS)
    arr = np.array(cut, dtype=np.float32)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w]
    cx, cy = w / 2.0, h / 2.0
    rad = min(w, h) / 2.0
    dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / max(1.0, rad)

    # Smooth Fresnel rim derived smoothly from radial distance (zero hard threshold noise!)
    rim_t = np.clip((dist - 0.74) / 0.25, 0.0, 1.0)
    rim_alpha = (rim_t ** 2.2) * 145.0
    # Subtle soft crystal glaze across interior
    glaze_alpha = np.where(dist < 0.98, 10.0, 0.0)
    base_a = np.where(arr[:, :, 3] < 24, 0.0, np.minimum(arr[:, :, 3], np.maximum(rim_alpha, glaze_alpha)))

    # Crisp cool-white glass tint on the outer Fresnel rim
    out_arr = np.zeros_like(arr)
    out_arr[:, :, 0] = np.clip(arr[:, :, 0] * 0.45 + 235.0 * 0.55, 0, 255)
    out_arr[:, :, 1] = np.clip(arr[:, :, 1] * 0.45 + 248.0 * 0.55, 0, 255)
    out_arr[:, :, 2] = np.clip(arr[:, :, 2] * 0.45 + 255.0 * 0.55, 0, 255)
    out_arr[:, :, 3] = base_a
    base_img = Image.fromarray(np.clip(out_arr, 0, 255).astype(np.uint8), 'RGBA')

    # 4x supersampled optical curved specular window reflections on front glass surface
    ss = 4
    S = 360 * ss
    spec = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(spec)

    # Primary curved studio-window crescent reflection (top-left, ~198° to 248°)
    d.arc(
        [int(S * 0.10), int(S * 0.10), int(S * 0.90), int(S * 0.90)],
        start=196, end=246,
        fill=(255, 255, 255, 190),
        width=int(S * 0.056),
    )
    # Secondary small teardrop glint right below primary crescent (~174° to 184°)
    d.arc(
        [int(S * 0.105), int(S * 0.105), int(S * 0.895), int(S * 0.895)],
        start=172, end=183,
        fill=(255, 255, 255, 165),
        width=int(S * 0.042),
    )
    # Delicate upper-right secondary window reflection (~295° to 332°)
    d.arc(
        [int(S * 0.085), int(S * 0.085), int(S * 0.915), int(S * 0.915)],
        start=298, end=334,
        fill=(240, 252, 255, 115),
        width=int(S * 0.028),
    )
    # Warm sunlit oak-counter bounce arc along lower-right rim (~22° to 76°)
    d.arc(
        [int(S * 0.065), int(S * 0.065), int(S * 0.935), int(S * 0.935)],
        start=22, end=78,
        fill=(255, 246, 224, 110),
        width=int(S * 0.024),
    )
    # Razor-thin bright glass perimeter highlight
    d.ellipse(
        [int(S * 0.016), int(S * 0.016), int(S * 0.984), int(S * 0.984)],
        outline=(255, 255, 255, 130),
        width=int(S * 0.012),
    )

    spec_small = spec.resize((360, 360), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(radius=1.1))
    # Clip strictly inside the sphere mask
    s_arr = np.array(spec_small, dtype=np.float32)
    s_arr[:, :, 3] = np.where(dist <= 0.975, s_arr[:, :, 3], 0.0)
    spec_clean = Image.fromarray(np.clip(s_arr, 0, 255).astype(np.uint8), 'RGBA')

    return Image.alpha_composite(base_img, spec_clean)


def bake_all():
    # 1. Sunlit Empty Toyshop Room Backdrop -> BOTH main-pkg loading_screen.jpg AND toyshop/home_bg.jpg!
    bg_raw = Image.open(BRAIN / 'home_boutique_room_empty_raw_1797392396090.jpg').convert('RGB')
    bg_750 = bg_raw.resize((750, 1334), Image.Resampling.LANCZOS)
    bg_750.save(MAIN_IMG / 'loading_screen.jpg', quality=88, optimize=True)
    bg_750.save(TOY_OUT / 'home_bg.jpg', quality=90, optimize=True)
    print(f'[OK] loading_screen.jpg & toyshop/home_bg.jpg -> {bg_750.size}')

    # 2. Standalone Ultra-Detail Pixar 3D Waving Shiba -> main-pkg images/home_shiba_hero_3d.png!
    shiba_raw = Image.open(BRAIN / 'home_shiba_hero_3d_raw_1797392362874.jpg').convert('RGB')
    # Try rembg BiRefNet if installed for fur-strand-level quality, else optical defringe fallback
    shiba_cut = None
    try:
        from rembg import remove, new_session
        sess = new_session('birefnet-general')
        shiba_cut = remove(shiba_raw, session=sess).convert('RGBA')
        bb = shiba_cut.getbbox()
        if bb: shiba_cut = shiba_cut.crop(bb)
        print('[OK] Shiba matted with BiRefNet!')
    except Exception as e:
        print(f'[INFO] rembg unavailable ({e}), using optical fur-defringe matting')
        shiba_cut = flood_cutout_defringe(shiba_raw, lum_thresh=246, sat_thresh=8, soft_band_lum=230, erode_px=1)

    sw, sh = shiba_cut.size
    shiba_final = shiba_cut.resize((max(1, round(sw * 460 / sh)), 460), Image.Resampling.LANCZOS)
    shiba_final.save(MAIN_IMG / 'home_shiba_hero_3d.png', optimize=True)
    print(f'[OK] minigame/images/home_shiba_hero_3d.png -> {shiba_final.size} ({(MAIN_IMG / "home_shiba_hero_3d.png").stat().st_size // 1024} KB)')

    # 3. Lightweight crisp main-pkg copy of logo_cz5.png so Loading 0% renders logo on Frame 1!
    logo_src = UI_OUT / 'logo_cz5.png'
    logo_im = Image.open(logo_src).convert('RGBA')
    lw, lh = logo_im.size
    logo_main = logo_im.resize((580, max(1, round(lh * 580 / lw))), Image.Resampling.LANCZOS)
    # Quantize gently? Keep full 32-bit RGBA alpha sharpness (~160KB)!
    logo_main.save(MAIN_IMG / 'logo_cz5.png', optimize=True)
    print(f'[OK] minigame/images/logo_cz5.png -> {logo_main.size} ({(MAIN_IMG / "logo_cz5.png").stat().st_size // 1024} KB)')

    # 4. Gacha Machine Base + Crystal Glass Glare Overlay + White 3D Dock Tile & Settings Button
    kit = Image.open(BRAIN / 'home_gacha_and_widgets_kit_raw_1797392366394.jpg').convert('RGB')
    kw, kh = kit.size; kmx, kmy = kw // 2, kh // 2

    gacha_base, globe_norm = bake_gacha_machine(kit.crop((0, 0, kmx, kmy)))
    gacha_glass = bake_glass_glare_overlay(kit.crop((kmx, 0, kw, kmy)))
    print(f'[OK] home_gacha_base_3d.png -> {gacha_base.size}, globe_norm=(cx={globe_norm[0]:.3f}, cy={globe_norm[1]:.3f}, r_w={globe_norm[2]:.3f})')

    tile_raw = flood_cutout_defringe(kit.crop((0, kmy, kmx, kh)), lum_thresh=216, sat_thresh=10, soft_band_lum=206, erode_px=1)
    tile_clean = apply_rounded_mask(tile_raw, inset=4, corner_radius=int(tile_raw.width * 0.23))
    tile_clean = tile_clean.resize((124, 124), Image.Resampling.LANCZOS)

    gear_raw = flood_cutout_defringe(kit.crop((kmx, kmy, kw, kh)), lum_thresh=216, sat_thresh=10, soft_band_lum=206, erode_px=1)
    gear_clean = apply_rounded_mask(gear_raw, inset=4, corner_radius=int(gear_raw.width * 0.23))
    gear_clean = gear_clean.resize((124, 124), Image.Resampling.LANCZOS)

    gacha_base.save(TOY_OUT / 'home_gacha_back.png', optimize=True)
    gacha_glass.save(TOY_OUT / 'home_gacha_glass.png', optimize=True)
    tile_clean.save(UI_OUT / 'btn_widget_tile_3d.png', optimize=True)
    gear_clean.save(UI_OUT / 'btn_settings_white_3d.png', optimize=True)

    # QA verification montage over dark-teal & boutique background!
    qa = Image.new('RGB', (1200, 620), (24, 48, 86))
    d = ImageDraw.Draw(qa)
    for y in range(0, 620, 24):
        for x in range(0, 1200, 24):
            if ((x // 24) + (y // 24)) % 2 == 0:
                d.rectangle([x, y, x + 23, y + 23], fill=(32, 60, 108))
    items = [
        ('home_shiba_hero_3d', shiba_final, 40, 60),
        ('home_gacha_back', gacha_base, 480, 50),
        ('home_gacha_glass', gacha_glass.resize((260, 260)), 860, 60),
        ('btn_widget_tile_3d', tile_clean, 860, 380),
        ('btn_settings_white_3d', gear_clean, 1020, 380),
    ]
    for name, im, ox, oy in items:
        qa.paste(im, (ox, oy), im)
        d.text((ox, oy - 20), f'{name} {im.size}', fill=(255, 245, 190))
    qa.save(QA_OUT, quality=92)
    print(f'[OK] QA sheet saved -> {QA_OUT}')


if __name__ == '__main__':
    bake_all()
