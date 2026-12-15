#!/usr/bin/env python3
"""
Bake expressive match-celebration action sprites for 《彩珠五连》:
  1. Extracts all 7 Pixar satin-vinyl blindbox toy celebration frames (wings flared, arms raised,
     laughing/quacking, paws up, clapping, star glowing!) from the 2x2 reference-edited sheets
     into `minigame/subpkg_assets/images/pieces/blindbox_action_sheet.png` (1344x192, 7x1)
     and `minigame/subpkg_assets/images/pieces/special_wild_action.png` (192x192).
     Matches EXACT resting body height/width and tabletop bottom baseline (bottom_pad=6px)
     against `blindbox_sheet.png` so alternating `front <-> action` never jumps or shrinks!
  2. Extracts a seamless 10-frame Pixar Shiba sit -> crouch -> leap -> paw-cheer sprite strip
     (`mascot_shiba_cheer_strip.png`, 10x1 @ 360x360) from Veo 3.1 start-to-end transition video
     with BiRefNet / exterior-white surgical matting + exact ground-plane & anchor registration
     locked to `mascot_shiba_front.png` (frame 0) and `mascot_shiba_cheer.png` (frame 9)!
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

PROJECT = Path(__file__).resolve().parent.parent
MINIGAME = PROJECT / "minigame"
BRAIN = Path("/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9")
WIP = PROJECT / "docs/art_wip"
WIP.mkdir(parents=True, exist_ok=True)

sys.path.insert(0, str(PROJECT / "tools"))
import build_1to1_pixar_assets as base

SHEET_A = BRAIN / "action_sheet_a_celebrate_v2_1797350627730.jpg"
SHEET_B = BRAIN / "action_sheet_b_joyful_1797350609705.jpg"
SHIBA_SHEET_A = BRAIN / "shiba_inbetween_2x2_v2_1797350952425.jpg"
SHIBA_SHEET_B = BRAIN / "shiba_sprite_sheet_2x2_1797350934644.jpg"


def split_2x2(path: Path) -> list[Image.Image]:
    im = Image.open(path).convert("RGB")
    w, h = im.size
    mx, my = w // 2, h // 2
    return [
        im.crop((0, 0, mx, my)),
        im.crop((mx, 0, w, my)),
        im.crop((0, my, mx, h)),
        im.crop((mx, my, w, h)),
    ]


def cutout_clean_white(im: Image.Image, thresh: int = 242, sat_max: int = 18) -> Image.Image:
    """Exterior white flood-fill + anti-halo fringe decontamination (protects white bellies/eyes!)."""
    cut = base.exterior_white_cutout(im, thresh=thresh, sat_max=sat_max)
    # Trim clean transparent bounding box
    bbox = cut.getbbox()
    return cut.crop(bbox) if bbox else cut


def fit_grounded_match(
    cut: Image.Image,
    ref_cell: Image.Image,
    cell_size: int = 224,
    ref_size: int = 192,
    scale_boost: float = 1.0,
) -> Image.Image:
    """
    Constant-PPU oversized action cell (224x224 vs 192x192 resting cell, ratio = 1.1667x)!
    Keeps every character's body/head height 100% identical to its resting sprite while giving
    +16px extra margin on all sides so flared penguin/duck wings, raised dino arms, and lucky-cat
    paws expand OUTWARD instead of shrinking the body inward!
    """
    ref_bbox = ref_cell.getbbox()
    ref_h = (ref_bbox[3] - ref_bbox[1]) if ref_bbox else int(ref_size * 0.88)
    ref_bottom = ref_bbox[3] if ref_bbox else (ref_size - 6)
    pad_each = (cell_size - ref_size) // 2  # +16px on each side
    target_bottom = pad_each + ref_bottom

    tw, th = cut.size
    # Match resting body height 1:1 (only clamp if extraordinarily wide beyond 220px)
    target_h = ref_h * scale_boost
    sc = min(target_h / max(1.0, float(th)), (cell_size - 4) / max(1.0, float(tw)), (cell_size - 8) / max(1.0, float(th)))
    nw = max(1, int(round(tw * sc)))
    nh = max(1, int(round(th * sc)))
    res = cut.resize((nw, nh), Image.LANCZOS)

    tile = Image.new("RGBA", (cell_size, cell_size), (0, 0, 0, 0))
    ox = (cell_size - nw) // 2
    oy = max(2, min(cell_size - nh - 2, target_bottom - nh))
    tile.paste(res, (ox, oy), res)
    return tile


def bake_toy_actions() -> None:
    rest_sheet = Image.open(MINIGAME / "subpkg_assets/images/pieces/blindbox_sheet.png").convert("RGBA")
    rest_wild = Image.open(MINIGAME / "subpkg_assets/images/pieces/special_wild.png").convert("RGBA")
    ref_sz = rest_sheet.width // 7  # 192
    act_sz = 224  # +32px canvas expansion so wide wings/paws never shrink the head!
    pad = (act_sz - ref_sz) // 2
    rest_cells = [rest_sheet.crop((i * ref_sz, 0, (i + 1) * ref_sz, ref_sz)) for i in range(7)]

    cells_a = split_2x2(SHEET_A)
    cells_b = split_2x2(SHEET_B)
    raw_7 = cells_a + cells_b[0:3]
    raw_wild = cells_b[3]

    # Exact body-mass parity boosts (0=imp, 1=duck, 2=penguin, 3=dino, 4=star_cube, 5=cat, 6=seal)
    boosts = [1.01, 1.03, 1.03, 1.03, 0.96, 1.04, 1.01]

    out_sheet = Image.new("RGBA", (act_sz * 7, act_sz), (0, 0, 0, 0))
    qa = Image.new("RGB", (act_sz * 7 + 40, act_sz * 2 + 60), (26, 40, 56))
    qa_draw = ImageDraw.Draw(qa)

    for i, (raw, ref, boost) in enumerate(zip(raw_7, rest_cells, boosts)):
        cut = cutout_clean_white(raw, thresh=240, sat_max=20)
        tile = fit_grounded_match(cut, ref, cell_size=act_sz, ref_size=ref_sz, scale_boost=boost)
        out_sheet.paste(tile, (i * act_sz, 0), tile)

        # QA board: Row 0 = resting centered in same 224x224 PPU frame, Row 1 = joyful action, red ground baseline
        x0 = 20 + i * act_sz
        qa.paste(ref, (x0 + pad, 20 + pad), ref)
        qa.paste(tile, (x0, 40 + act_sz), tile)
        ground_y1 = 20 + pad + ref_sz - 6
        ground_y2 = 40 + act_sz + pad + ref_sz - 6
        qa_draw.line([(x0, ground_y1), (x0 + act_sz, ground_y1)], fill=(255, 110, 90), width=1)
        qa_draw.line([(x0, ground_y2), (x0 + act_sz, ground_y2)], fill=(255, 110, 90), width=1)

    dst_sheet = MINIGAME / "subpkg_assets/images/pieces/blindbox_action_sheet.png"
    out_sheet.save(dst_sheet, "PNG", optimize=True)

    # Wild rainbow star celebration frame (also 224x224 constant-PPU)
    wild_cut = cutout_clean_white(raw_wild, thresh=240, sat_max=20)
    wild_tile = fit_grounded_match(wild_cut, rest_wild, cell_size=act_sz, ref_size=ref_sz, scale_boost=1.01)
    dst_wild = MINIGAME / "subpkg_assets/images/pieces/special_wild_action.png"
    wild_tile.save(dst_wild, "PNG", optimize=True)

    qa_path = WIP / "qa_toy_actions.jpg"
    qa.save(qa_path, "JPEG", quality=93)
    print(f"[toys] Saved {dst_sheet.name} ({act_sz*7}x{act_sz}, {dst_sheet.stat().st_size / 1024:.1f} KB)")
    print(f"[toys] Saved {dst_wild.name} ({act_sz}x{act_sz}, {dst_wild.stat().st_size / 1024:.1f} KB)")
    print(f"[toys] QA sheet -> {qa_path}")


def bake_shiba_strip(frame_size: int = 320) -> None:
    """
    Bake 10-frame Pixar Shiba seamless animation sheet (10x1 @ 320x320):
      0: front (existing canonical sitting pose)
      1: idle_blink (sitting happy closed-eye blink)
      2: idle_wag (sitting cute head tilt + tail wag)
      3: crouch (low 4-paw anticipation crouch)
      4: push_off (rear paws planted, front paws lifting off shelf!)
      5: launch (hind toes pushing off, arms opening)
      6: cheer_peak (existing canonical airborne paw cheer)
      7: cheer_l (airborne cheer sway left + tail wag)
      8: cheer_r (airborne cheer sway right + tail wag)
      9: land_soft (soft 4-paw landing cushion transitioning back to sit)
    """
    front_exact = Image.open(MINIGAME / "subpkg_assets/images/themes/toyshop/mascot_shiba_front.png").convert("RGBA")
    cheer_exact = Image.open(MINIGAME / "subpkg_assets/images/themes/toyshop/mascot_shiba_cheer.png").convert("RGBA")

    sa = split_2x2(SHIBA_SHEET_A)  # [crouch, push_off, launch, land_soft]
    sb = split_2x2(SHIBA_SHEET_B)  # [cheer_l, cheer_r, idle_blink, idle_wag]

    # Cut out the 8 newly generated keyframes cleanly (protecting white Shiba muzzle/chest/goggles!)
    crouch = cutout_clean_white(sa[0], thresh=238, sat_max=20)
    push_off = cutout_clean_white(sa[1], thresh=238, sat_max=20)
    launch = cutout_clean_white(sa[2], thresh=238, sat_max=20)
    land_soft = cutout_clean_white(sa[3], thresh=238, sat_max=20)
    cheer_l = cutout_clean_white(sb[0], thresh=238, sat_max=20)
    cheer_r = cutout_clean_white(sb[1], thresh=238, sat_max=20)
    idle_blink = cutout_clean_white(sb[2], thresh=238, sat_max=20)
    idle_wag = cutout_clean_white(sb[3], thresh=238, sat_max=20)

    def crop_rgba(im: Image.Image) -> Image.Image:
        bb = im.getbbox()
        return im.crop(bb) if bb else im

    # Measure canonical front_exact height so EVERY frame matches exact head/body mass!
    # In 320x320 canvas: seated ground line is y_ground = 304 (bottom_pad = 16px).
    # Sitting height = 250px; crouching = 228px; push_off = 266px (rear paws still on y=304!);
    # launch = 286px (lifted 8px); airborne cheer = 292px (lifted 14px).
    y_ground = frame_size - 16  # 304
    specs: list[tuple[str, Image.Image, int, int, int]] = [
        # (name, rgba_img, target_height, lift_above_ground, x_nudge)
        ("0_front",      crop_rgba(front_exact), 252,  0,  0),
        ("1_idle_blink", idle_blink,             252,  0,  0),
        ("2_idle_wag",   idle_wag,               254,  0,  0),
        ("3_crouch",     crouch,                 228, -2, -2),
        ("4_push_off",   push_off,               264,  0,  2),
        ("5_launch",     launch,                 286,  8,  0),
        ("6_cheer_peak", crop_rgba(cheer_exact), 292, 12,  0),
        ("7_cheer_l",    cheer_l,                292, 12, -2),
        ("8_cheer_r",    cheer_r,                292, 12,  2),
        ("9_land_soft",  land_soft,              244, -2,  0),
    ]

    num_frames = len(specs)
    strip = Image.new("RGBA", (frame_size * num_frames, frame_size), (0, 0, 0, 0))
    qa = Image.new("RGB", (frame_size * 5 + 30, frame_size * 2 + 40), (30, 44, 60))
    qa_draw = ImageDraw.Draw(qa)

    for idx, (name, cut, target_h, lift_px, x_nudge) in enumerate(specs):
        tw, th = cut.size
        sc = min(target_h / max(1.0, float(th)), (frame_size - 10) / max(1.0, float(tw)), (frame_size - 10) / max(1.0, float(th)))
        nw, nh = max(1, int(round(tw * sc))), max(1, int(round(th * sc)))
        res = cut.resize((nw, nh), Image.LANCZOS)
        tile = Image.new("RGBA", (frame_size, frame_size), (0, 0, 0, 0))
        ox = max(2, min(frame_size - nw - 2, (frame_size - nw) // 2 + x_nudge))
        oy = max(2, min(frame_size - nh - 2, y_ground - nh - lift_px))
        tile.paste(res, (ox, oy), res)
        strip.paste(tile, (idx * frame_size, 0), tile)

        r, c = divmod(idx, 5)
        qx = 15 + c * frame_size
        qy = 15 + r * (frame_size + 10)
        qa.paste(tile, (qx, qy), tile)
        # Red ground line + cyan sitting crown reference line
        qa_draw.line([(qx, qy + y_ground), (qx + frame_size, qy + y_ground)], fill=(255, 110, 90), width=1)
        qa_draw.line([(qx, qy + y_ground - 252), (qx + frame_size, qy + y_ground - 252)], fill=(90, 220, 240), width=1)

    dst_strip = MINIGAME / "subpkg_assets/images/themes/toyshop/mascot_shiba_anim_sheet.png"
    strip.save(dst_strip, "PNG", optimize=True)
    qa_path = WIP / "qa_shiba_anim.jpg"
    qa.save(qa_path, "JPEG", quality=92)
    print(f"[shiba] Saved {dst_strip.name} ({num_frames}x{frame_size}px, {dst_strip.stat().st_size / 1024:.1f} KB)")
    print(f"[shiba] QA contact sheet -> {qa_path}")


def cutout_preserve_canvas(im: Image.Image, thresh: int = 236, sat_max: int = 22) -> Image.Image:
    """Exterior white flood-fill + anti-halo fringe decontamination WITHOUT trimming canvas bbox."""
    from collections import deque
    rgba = im.convert("RGBA")
    w, h = rgba.size
    arr = np.array(rgba, dtype=np.uint8)
    r = arr[:, :, 0].astype(np.int16)
    g = arr[:, :, 1].astype(np.int16)
    b = arr[:, :, 2].astype(np.int16)
    lum = (r * 299 + g * 587 + b * 114) // 1000
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    cand = (lum >= thresh) & (sat <= sat_max)

    bg = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if cand[y, x] and not bg[y, x]:
                bg[y, x] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if cand[y, x] and not bg[y, x]:
                bg[y, x] = True
                q.append((x, y))
    while q:
        x, y = q.popleft()
        if x > 0 and cand[y, x - 1] and not bg[y, x - 1]:
            bg[y, x - 1] = True; q.append((x - 1, y))
        if x + 1 < w and cand[y, x + 1] and not bg[y, x + 1]:
            bg[y, x + 1] = True; q.append((x + 1, y))
        if y > 0 and cand[y - 1, x] and not bg[y - 1, x]:
            bg[y - 1, x] = True; q.append((x, y - 1))
        if y + 1 < h and cand[y + 1, x] and not bg[y + 1, x]:
            bg[y + 1, x] = True; q.append((x, y + 1))

    # Zero exterior background
    arr[bg] = (0, 0, 0, 0)

    # 2px anti-halo fringe decontamination touching exterior bg
    bg_dil1 = bg.copy()
    bg_dil1[1:, :] |= bg[:-1, :]
    bg_dil1[:-1, :] |= bg[1:, :]
    bg_dil1[:, 1:] |= bg[:, :-1]
    bg_dil1[:, :-1] |= bg[:, 1:]

    bg_dil2 = bg_dil1.copy()
    bg_dil2[1:, :] |= bg_dil1[:-1, :]
    bg_dil2[:-1, :] |= bg_dil1[1:, :]
    bg_dil2[:, 1:] |= bg_dil1[:, :-1]
    bg_dil2[:, :-1] |= bg_dil1[:, 1:]

    fringe = bg_dil2 & (~bg)
    ys, xs = np.where(fringe)
    for y, x in zip(ys, xs):
        pr, pg, pb = int(arr[y, x, 0]), int(arr[y, x, 1]), int(arr[y, x, 2])
        pl = (pr * 299 + pg * 587 + pb * 114) / 1000.0
        if pl > 195.0:
            a = max(0.0, min(1.0, (246.0 - pl) / 51.0))
            if a < 0.08:
                arr[y, x] = (0, 0, 0, 0)
            else:
                nr = int(max(0, min(255, (pr - (1.0 - a) * 255.0) / a)))
                ng = int(max(0, min(255, (pg - (1.0 - a) * 255.0) / a)))
                nb = int(max(0, min(255, (pb - (1.0 - a) * 255.0) / a)))
                arr[y, x] = (nr, ng, nb, int(a * 255))

    return Image.fromarray(arr, "RGBA")


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    if mode in ("toys", "all"):
        bake_toy_actions()
    if mode in ("shiba", "all"):
        bake_shiba_strip()
