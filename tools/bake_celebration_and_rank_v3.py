"""
Bake all v1.2.0 Pixar 3D Celebration, Fail, Particle FX, and Toyshop Leaderboard assets
into crisp halo-free transparent PNGs & 9:16 portrait JPEG, plus dark-navy QA sheet!
"""
from __future__ import annotations

from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw
import numpy as np

PROJECT_ROOT = Path(__file__).resolve().parents[1]
BRAIN_DIR = Path("/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9")
UI_OUT = PROJECT_ROOT / "minigame" / "subpkg_assets" / "images" / "ui"
VFX_OUT = PROJECT_ROOT / "minigame" / "subpkg_assets" / "images" / "vfx"
RANK_OUT = PROJECT_ROOT / "minigame" / "subpkg_rank" / "images"
QA_OUT = PROJECT_ROOT / "docs" / "art_wip" / "qa_celebration_rank_v3.jpg"

UI_OUT.mkdir(parents=True, exist_ok=True)
VFX_OUT.mkdir(parents=True, exist_ok=True)
RANK_OUT.mkdir(parents=True, exist_ok=True)
QA_OUT.parent.mkdir(parents=True, exist_ok=True)


def cutout_white(
    im: Image.Image,
    thresh: int = 238,
    sat_max: int = 22,
    clear_pure_white_holes: bool = False,
) -> Image.Image:
    """
    Exterior flood-fill white matting + optional enclosed pure-white hole clearing
    (for trophy handles & curled ribbons, while protecting warm cream/ivory fur & card faces!)
    + soft alpha edge feathering & white-fringe color decontamination.
    """
    rgba = im.convert("RGBA")
    # Shave 8px outer JPEG border artifact ring cleanly before exterior flood-fill!
    if rgba.width > 120 and rgba.height > 120:
        rgba = rgba.crop((8, 8, rgba.width - 8, rgba.height - 8))
    arr = np.array(rgba, dtype=np.uint8)
    h, w, _ = arr.shape
    r = arr[:, :, 0].astype(np.int32)
    g = arr[:, :, 1].astype(np.int32)
    b = arr[:, :, 2].astype(np.int32)
    lum = (r * 299 + g * 587 + b * 114) // 1000
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)

    is_bg_cand = (lum >= thresh) & (sat <= sat_max)
    bg = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    for x in range(w):
        for y in (0, h - 1):
            if is_bg_cand[y, x] and not bg[y, x]:
                bg[y, x] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if is_bg_cand[y, x] and not bg[y, x]:
                bg[y, x] = True
                q.append((x, y))

    while q:
        x, y = q.popleft()
        if x > 0 and is_bg_cand[y, x - 1] and not bg[y, x - 1]:
            bg[y, x - 1] = True; q.append((x - 1, y))
        if x + 1 < w and is_bg_cand[y, x + 1] and not bg[y, x + 1]:
            bg[y, x + 1] = True; q.append((x + 1, y))
        if y > 0 and is_bg_cand[y - 1, x] and not bg[y - 1, x]:
            bg[y - 1, x] = True; q.append((x, y - 1))
        if y + 1 < h and is_bg_cand[y + 1, x] and not bg[y + 1, x]:
            bg[y + 1, x] = True; q.append((x, y + 1))

    # Clear enclosed neutral pure-white holes (trophy handle gaps, ribbon gaps) without touching warm ivory!
    if clear_pure_white_holes:
        pure_white = (~bg) & (r >= 246) & (g >= 246) & (b >= 246) & (sat <= 8)
        visited = np.zeros((h, w), dtype=bool)
        ys, xs = np.where(pure_white)
        max_hole_px = int(w * h * 0.045)
        for sy, sx in zip(ys.tolist(), xs.tolist()):
            if visited[sy, sx]:
                continue
            comp: list[tuple[int, int]] = []
            hq: deque[tuple[int, int]] = deque([(sx, sy)])
            visited[sy, sx] = True
            while hq:
                cx, cy = hq.popleft()
                comp.append((cx, cy))
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < w and 0 <= ny < h and not visited[ny, nx]:
                        # Expand slightly into immediate anti-aliased neutral halo inside the hole
                        if (not bg[ny, nx]) and lum[ny, nx] >= 232 and sat[ny, nx] <= 14:
                            visited[ny, nx] = True
                            hq.append((nx, ny))
            if 12 <= len(comp) <= max_hole_px:
                for cx, cy in comp:
                    bg[cy, cx] = True

    # Build 2px border mask touching bg for crisp anti-halo decontamination
    alpha = np.where(bg, 0.0, 1.0).astype(np.float32)
    touch1 = np.zeros((h, w), dtype=bool)
    touch1[1:, :] |= bg[:-1, :]
    touch1[:-1, :] |= bg[1:, :]
    touch1[:, 1:] |= bg[:, :-1]
    touch1[:, :-1] |= bg[:, 1:]
    touch1 &= ~bg

    touch2 = np.zeros((h, w), dtype=bool)
    touch2[1:, :] |= touch1[:-1, :]
    touch2[:-1, :] |= touch1[1:, :]
    touch2[:, 1:] |= touch1[:, :-1]
    touch2[:, :-1] |= touch1[:, 1:]
    touch2 &= (~bg) & (~touch1)

    rf = arr[:, :, 0].astype(np.float32)
    gf = arr[:, :, 1].astype(np.float32)
    bf = arr[:, :, 2].astype(np.float32)
    lumf = (rf * 0.299 + gf * 0.587 + bf * 0.114)
    satf = np.maximum(np.maximum(rf, gf), bf) - np.minimum(np.minimum(rf, gf), bf)

    # Decontaminate 1st ring and subtle light-neutral 2nd ring
    for ring, hi, lo in ((touch1, 248.0, 196.0), (touch2, 250.0, 224.0)):
        m = ring & (lumf > lo) & (satf < 48.0)
        a_new = np.clip((hi - lumf) / max(1.0, (hi - lo)), 0.0, 1.0)
        alpha = np.where(m, np.minimum(alpha, a_new), alpha)

    # Un-premultiply RGB against white on semi-transparent border pixels
    semi = (alpha > 0.04) & (alpha < 0.995)
    safe_a = np.where(semi, alpha, 1.0)
    rf = np.where(semi, np.clip((rf - (1.0 - safe_a) * 255.0) / safe_a, 0, 255), rf)
    gf = np.where(semi, np.clip((gf - (1.0 - safe_a) * 255.0) / safe_a, 0, 255), gf)
    bf = np.where(semi, np.clip((bf - (1.0 - safe_a) * 255.0) / safe_a, 0, 255), bf)

    zero_mask = alpha <= 0.04
    out = np.zeros_like(arr)
    out[:, :, 0] = np.where(zero_mask, 0, rf).astype(np.uint8)
    out[:, :, 1] = np.where(zero_mask, 0, gf).astype(np.uint8)
    out[:, :, 2] = np.where(zero_mask, 0, bf).astype(np.uint8)
    out[:, :, 3] = np.where(zero_mask, 0, np.clip(alpha * 255.0, 0, 255)).astype(np.uint8)

    res = Image.fromarray(out, "RGBA")
    bbox = res.getbbox()
    if bbox:
        pad = 4
        x0 = max(0, bbox[0] - pad)
        y0 = max(0, bbox[1] - pad)
        x1 = min(w, bbox[2] + pad)
        y1 = min(h, bbox[3] + pad)
        res = res.crop((x0, y0, x1, y1))
    return res


def fit_square(im: Image.Image, size: int, margin: float = 0.05) -> Image.Image:
    inner = int(round(size * (1.0 - margin * 2)))
    sc = min(inner / max(1, im.width), inner / max(1, im.height))
    nw = max(1, int(round(im.width * sc)))
    nh = max(1, int(round(im.height * sc)))
    rs = im.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(rs, ((size - nw) // 2, (size - nh) // 2), rs)
    return canvas


def fit_width(im: Image.Image, max_w: int) -> Image.Image:
    if im.width <= max_w:
        return im
    nh = max(1, int(round(im.height * (max_w / im.width))))
    return im.resize((max_w, nh), Image.LANCZOS)


def save_png(im: Image.Image, dst: Path) -> None:
    im.save(dst, "PNG", optimize=True)
    kb = dst.stat().st_size / 1024.0
    print(f"[baked] {dst.relative_to(PROJECT_ROOT)} ({im.width}x{im.height}, {kb:.1f} KB)")


def split_3_horizontal_cards(im: Image.Image) -> list[Image.Image]:
    """Find the 3 cleanly separated podium frames horizontally by vertical ink projection."""
    im = im.crop((10, 10, im.width - 10, im.height - 10))
    arr = np.array(im.convert("RGB"))
    lum = (arr[:, :, 0].astype(np.int32) * 299 + arr[:, :, 1].astype(np.int32) * 587 + arr[:, :, 2].astype(np.int32) * 114) // 1000
    col_has_ink = np.sum(lum < 230, axis=0) >= 18
    spans: list[tuple[int, int]] = []
    in_span = False
    start = 0
    for x, flag in enumerate(col_has_ink):
        if flag and not in_span:
            in_span = True
            start = x
        elif not flag and in_span:
            in_span = False
            if x - start > 80:
                spans.append((start, x))
    if in_span and len(col_has_ink) - start > 80:
        spans.append((start, len(col_has_ink)))
    assert len(spans) == 3, f"Expected 3 podium cards, found {len(spans)}: {spans}"
    out = []
    for x0, x1 in spans:
        px0 = max(0, x0 - 12)
        px1 = min(im.width, x1 + 12)
        out.append(im.crop((px0, 0, px1, im.height)))
    return out


def main() -> None:
    baked_for_qa: list[tuple[str, Image.Image]] = []

    # 1. Toyshop Championship Hall 9:16 Background
    bg_raw = Image.open(BRAIN_DIR / "rank_toyshop_bg_raw_1797357080692.jpg").convert("RGB")
    # Center-crop to exact 750x1334 (9:16)
    target_w, target_h = 750, 1334
    target_ar = target_w / target_h
    src_ar = bg_raw.width / bg_raw.height
    if src_ar > target_ar:
        nw = int(round(bg_raw.height * target_ar))
        x0 = (bg_raw.width - nw) // 2
        bg_crop = bg_raw.crop((x0, 0, x0 + nw, bg_raw.height))
    else:
        nh = int(round(bg_raw.width / target_ar))
        y0 = (bg_raw.height - nh) // 2
        bg_crop = bg_raw.crop((0, y0, bg_raw.width, y0 + nh))
    bg_final = bg_crop.resize((target_w, target_h), Image.LANCZOS)
    bg_path = RANK_OUT / "rank_toyshop_bg.jpg"
    bg_final.save(bg_path, "JPEG", quality=88, optimize=True)
    print(f"[baked] {bg_path.relative_to(PROJECT_ROOT)} ({bg_final.width}x{bg_final.height}, {bg_path.stat().st_size/1024:.1f} KB)")

    # 2. Victory Hero Shiba (trophy handles need enclosed hole clearing!)
    vic_shiba = fit_square(
        cutout_white(Image.open(BRAIN_DIR / "victory_hero_shiba_raw_1797357080278.jpg"), thresh=240, sat_max=18, clear_pure_white_holes=True),
        384,
        margin=0.03,
    )
    save_png(vic_shiba, UI_OUT / "victory_hero_shiba.png")
    baked_for_qa.append(("victory_hero_shiba", vic_shiba))

    # 3. Victory Crown Header Banner
    vic_banner = fit_width(
        cutout_white(Image.open(BRAIN_DIR / "victory_header_banner_raw_1797357092571.jpg"), thresh=238, sat_max=20, clear_pure_white_holes=False),
        640,
    )
    save_png(vic_banner, UI_OUT / "victory_header_banner.png")
    baked_for_qa.append(("victory_header_banner", vic_banner))

    # 4. Fail Dizzy Shiba
    fail_shiba = fit_square(
        cutout_white(Image.open(BRAIN_DIR / "fail_hero_shiba_raw_1797357084010.jpg"), thresh=240, sat_max=18, clear_pure_white_holes=False),
        360,
        margin=0.03,
    )
    save_png(fail_shiba, UI_OUT / "fail_hero_shiba.png")
    baked_for_qa.append(("fail_hero_shiba", fail_shiba))

    # 5. Fail Coral Ribbon Banner
    fail_banner = fit_width(
        cutout_white(Image.open(BRAIN_DIR / "fail_header_banner_raw_1797357096448.jpg"), thresh=238, sat_max=20, clear_pure_white_holes=False),
        620,
    )
    save_png(fail_banner, UI_OUT / "fail_header_banner.png")
    baked_for_qa.append(("fail_header_banner", fail_banner))

    # 6. Revive Ruby-Emerald Heart Emblem (keep bright crystal specular highlights 100% solid!)
    revive_heart = fit_square(
        cutout_white(Image.open(BRAIN_DIR / "icon_revive_heart_spark_raw_1797357108363.jpg"), thresh=238, sat_max=20, clear_pure_white_holes=False),
        224,
        margin=0.04,
    )
    save_png(revive_heart, UI_OUT / "icon_revive_heart.png")
    baked_for_qa.append(("icon_revive_heart", revive_heart))

    # 7. Rank Championship Trophy Crest
    rank_crest = fit_width(
        cutout_white(Image.open(BRAIN_DIR / "rank_championship_crest_raw_1797357079527.jpg"), thresh=238, sat_max=20, clear_pure_white_holes=True),
        640,
    )
    save_png(rank_crest, RANK_OUT / "rank_championship_crest.png")
    baked_for_qa.append(("rank_championship_crest", rank_crest))

    # 8. Rank Top 1/2/3 Sculpted Pedestal Frames (left=2nd, mid=1st, right=3rd!)
    p3_raw = Image.open(BRAIN_DIR / "rank_podium_3pack_raw_1797357092156.jpg")
    c_left, c_mid, c_right = split_3_horizontal_cards(p3_raw)
    p2 = fit_width(cutout_white(c_left, thresh=238, sat_max=18, clear_pure_white_holes=False), 232)
    p1 = fit_width(cutout_white(c_mid, thresh=238, sat_max=18, clear_pure_white_holes=False), 268)
    p3 = fit_width(cutout_white(c_right, thresh=238, sat_max=18, clear_pure_white_holes=False), 232)
    save_png(p1, RANK_OUT / "rank_podium_1.png")
    save_png(p2, RANK_OUT / "rank_podium_2.png")
    save_png(p3, RANK_OUT / "rank_podium_3.png")
    baked_for_qa.extend([("rank_podium_2", p2), ("rank_podium_1", p1), ("rank_podium_3", p3)])

    # 9. Rank Bottom Me-Bar Frame
    me_bar = fit_width(
        cutout_white(Image.open(BRAIN_DIR / "rank_me_bar_frame_raw_1797357100658.jpg"), thresh=238, sat_max=18, clear_pure_white_holes=False),
        700,
    )
    save_png(me_bar, RANK_OUT / "rank_me_bar_frame.png")
    baked_for_qa.append(("rank_me_bar_frame", me_bar))

    # 10. 2x2 Celebration Particle FX Sheet
    fx_raw = Image.open(BRAIN_DIR / "celebration_fx_sheet_raw_1797357080074.jpg")
    fw, fh = fx_raw.size
    mx, my = fw // 2, fh // 2
    quads = [
        ("fx_star_gold", fx_raw.crop((0, 0, mx, my)), 128, False),
        ("fx_ribbon_coral", fx_raw.crop((mx, 0, fw, my)), 128, True),
        ("fx_balloon_teal", fx_raw.crop((0, my, mx, fh)), 144, False),
        ("fx_party_popper", fx_raw.crop((mx, my, fw, fh)), 160, False),
    ]
    for slug, qim, sz, holes in quads:
        baked = fit_square(cutout_white(qim, thresh=238, sat_max=20, clear_pure_white_holes=holes), sz, margin=0.06)
        save_png(baked, VFX_OUT / f"{slug}.png")
        baked_for_qa.append((slug, baked))

    # Build Dark-Navy Checkerboard QA Contact Sheet to inspect every single cutout edge!
    cols = 4
    rows = (len(baked_for_qa) + cols - 1) // cols
    cell_w, cell_h = 320, 280
    sheet = Image.new("RGB", (cols * cell_w, rows * cell_h), (16, 30, 48))
    draw = ImageDraw.Draw(sheet)
    for y in range(0, sheet.height, 20):
        for x in range(0, sheet.width, 20):
            if ((x // 20) + (y // 20)) % 2 == 0:
                draw.rectangle([x, y, x + 19, y + 19], fill=(22, 42, 66))

    for idx, (label, im) in enumerate(baked_for_qa):
        r = idx // cols
        c = idx % cols
        ox, oy = c * cell_w, r * cell_h
        max_w, max_h = cell_w - 24, cell_h - 46
        sc = min(max_w / max(1, im.width), max_h / max(1, im.height))
        nw, nh = max(1, int(round(im.width * sc))), max(1, int(round(im.height * sc)))
        thumb = im.resize((nw, nh), Image.LANCZOS)
        sheet.paste(thumb, (ox + (cell_w - nw) // 2, oy + 10 + (max_h - nh) // 2), thumb)
        draw.text((ox + 12, oy + cell_h - 26), label, fill=(255, 240, 180))

    sheet.save(QA_OUT, "JPEG", quality=92)
    print(f"[QA] Saved dark-bg cutout audit -> {QA_OUT.relative_to(PROJECT_ROOT)}")


if __name__ == "__main__":
    main()
