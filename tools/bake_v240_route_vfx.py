#!/usr/bin/env python3
"""
Bake v2.4.0 Tactile Boutique Route & Blocked-Cross Sprite Kit (`vfx_route_kit.png`, 256x256)
using 4x supersampling (1024x1024 -> 256x256 LANCZOS).

All route dashes, arrowheads, target landing rings, and the 3D coral-red blocked cross
pack into ONE single 256x256 RGBA texture -> 1 single batched WebGL DrawCall at 60 FPS!

Atlas Layout (in 256x256 final coordinates):
  - (  0,   0,  96,  64): capsule_base   (untinted: soft shadow + crisp white outer sticker capsule)
  - (  0,  64,  96,  64): capsule_fill   (tintable: 3D shaded candy capsule interior)
  - (  0, 128,  96,  64): capsule_gloss  (untinted: upper specular jelly highlight)
  - (  0, 192,  64,  64): arrow_base     (untinted: soft shadow + crisp white outer rounded chevron)
  - ( 64, 192,  64,  64): arrow_fill     (tintable: 3D shaded candy chevron interior)
  - (128,   0, 128, 128): blocked_cross  (full-color 3D glossy coral-red candy 'X' with white sticker rim)
  - (128, 128, 128, 128): target_ring    (tintable glowing double landing beacon ring)
"""
from pathlib import Path
import math
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path("/Users/rosa/rosa_games/caizhu-rosa")
OUT_PATH = ROOT / "minigame/subpkg_assets/images/vfx/vfx_route_kit.png"
PROOF_PATH = ROOT / "docs/art_wip/qa_v240_route_kit_proof.jpg"
SS = 4  # 4x supersampling (1024x1024 working canvas)


def make_shadow(alpha_mask: Image.Image, dx: int, dy: int, blur: int, color=(14, 38, 72), opacity=0.36) -> Image.Image:
    w, h = alpha_mask.size
    layer = Image.new("RGBA", (w, h), (*color, 0))
    shifted = Image.new("L", (w, h), 0)
    shifted.paste(alpha_mask, (dx, dy))
    shifted = shifted.filter(ImageFilter.GaussianBlur(radius=blur))
    shifted = shifted.point(lambda a: int(a * opacity))
    layer.putalpha(shifted)
    return layer


def vertical_grad_mask(size: tuple[int, int], top_rgb: tuple[int, int, int], bot_rgb: tuple[int, int, int], mask: Image.Image) -> Image.Image:
    w, h = size
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    arr = np.zeros((h, w, 4), dtype=np.uint8)
    for c in range(3):
        val = top_rgb[c] * (1.0 - ys) + bot_rgb[c] * ys
        arr[:, :, c] = np.clip(val, 0, 255).astype(np.uint8)
    arr[:, :, 3] = np.array(mask, dtype=np.uint8)
    return Image.fromarray(arr, "RGBA")


def draw_capsule_slots(atlas: Image.Image) -> None:
    W, H = 96 * SS, 64 * SS
    cx, cy = W // 2, H // 2 - 3 * SS

    # 1. Outer white sticker capsule + soft drop shadow -> (0, 0)
    outer_mask = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(outer_mask)
    rx, ry = 35 * SS, 15 * SS
    d.rounded_rectangle([cx - rx, cy - ry, cx + rx, cy + ry], radius=ry, fill=255)

    slot_base = make_shadow(outer_mask, dx=0, dy=4 * SS, blur=5 * SS, color=(15, 38, 68), opacity=0.40)
    white_body = Image.new("RGBA", (W, H), (255, 255, 255, 0))
    white_body.putalpha(outer_mask)
    slot_base = Image.alpha_composite(slot_base, white_body)
    atlas.alpha_composite(slot_base, (0, 0))

    # 2. Tintable 3D shaded candy interior -> (0, 64*SS)
    inset = int(3.4 * SS)
    inner_mask = Image.new("L", (W, H), 0)
    di = ImageDraw.Draw(inner_mask)
    irx, iry = rx - inset, ry - inset
    di.rounded_rectangle([cx - irx, cy - iry, cx + irx, cy + iry], radius=iry, fill=255)

    # Grayscale shading (top=255 bright -> bottom=190 rich bevel) so PixiJS tint produces true 3D volume
    fill_img = vertical_grad_mask((W, H), (255, 255, 255), (186, 186, 186), inner_mask)
    atlas.alpha_composite(fill_img, (0, 64 * SS))

    # 3. Glossy upper jelly highlight -> (0, 128*SS)
    gloss_mask = Image.new("L", (W, H), 0)
    dg = ImageDraw.Draw(gloss_mask)
    grx, gry = irx - 5 * SS, max(2 * SS, int(iry * 0.42))
    gy = cy - int(iry * 0.38)
    dg.rounded_rectangle([cx - grx, gy - gry, cx + grx, gy + gry], radius=gry, fill=205)
    gloss_mask = gloss_mask.filter(ImageFilter.GaussianBlur(radius=1.2 * SS))
    gloss_img = Image.new("RGBA", (W, H), (255, 255, 255, 0))
    gloss_img.putalpha(gloss_mask)
    atlas.alpha_composite(gloss_img, (0, 128 * SS))


def draw_arrow_slots(atlas: Image.Image) -> None:
    """Plump rounded right-pointing candy arrowhead at (0, 192) base and (64, 192) tintable fill."""
    W, H = 64 * SS, 64 * SS
    cx, cy = W // 2 - 2 * SS, H // 2 - 2 * SS

    # Build plump rounded triangle by dilating a triangle via rounded stroke + fill
    pts = [
        (cx - 13 * SS, cy - 15 * SS),
        (cx + 17 * SS, cy),
        (cx - 13 * SS, cy + 15 * SS),
    ]

    def rounded_tri_mask(join_r: int) -> Image.Image:
        m = Image.new("L", (W, H), 0)
        dm = ImageDraw.Draw(m)
        dm.polygon(pts, fill=255)
        for i in range(3):
            p0 = pts[i]
            p1 = pts[(i + 1) % 3]
            dm.line([p0, p1], fill=255, width=join_r * 2)
            dm.ellipse([p0[0] - join_r, p0[1] - join_r, p0[0] + join_r, p0[1] + join_r], fill=255)
        return m

    outer_m = rounded_tri_mask(int(6.5 * SS))
    inner_m = rounded_tri_mask(int(3.0 * SS))

    base_slot = make_shadow(outer_m, dx=0, dy=4 * SS, blur=5 * SS, color=(15, 38, 68), opacity=0.40)
    white_tri = Image.new("RGBA", (W, H), (255, 255, 255, 0))
    white_tri.putalpha(outer_m)
    base_slot = Image.alpha_composite(base_slot, white_tri)
    atlas.alpha_composite(base_slot, (0, 192 * SS))

    fill_slot = vertical_grad_mask((W, H), (255, 255, 255), (188, 188, 188), inner_m)
    # Bake a delicate top specular sheen directly onto arrow_fill (stays bright tinted!)
    atlas.alpha_composite(fill_slot, (64 * SS, 192 * SS))


def draw_blocked_cross(atlas: Image.Image) -> None:
    """3D Glossy Coral-Red Candy 'X' with pure white sticker outline at (128, 0, 128, 128)."""
    W, H = 128 * SS, 128 * SS
    cx, cy = W // 2, H // 2 - 3 * SS
    arm = 30 * SS

    def cross_mask(radius: int, dy: int = 0) -> Image.Image:
        m = Image.new("L", (W, H), 0)
        dm = ImageDraw.Draw(m)
        lines = [
            ((cx - arm, cy - arm + dy), (cx + arm, cy + arm + dy)),
            ((cx + arm, cy - arm + dy), (cx - arm, cy + arm + dy)),
        ]
        for p0, p1 in lines:
            dm.line([p0, p1], fill=255, width=radius * 2)
            for px, py in (p0, p1):
                dm.ellipse([px - radius, py - radius, px + radius, py + radius], fill=255)
        return m

    outer_r = int(15.5 * SS)
    inner_r = int(11.0 * SS)

    outer_m = cross_mask(outer_r)
    slot = make_shadow(outer_m, dx=0, dy=6 * SS, blur=7 * SS, color=(48, 12, 24), opacity=0.44)

    # White sticker outline
    white_rim = Image.new("RGBA", (W, H), (255, 255, 255, 0))
    white_rim.putalpha(outer_m)
    slot = Image.alpha_composite(slot, white_rim)

    # Deep ruby lower 3D extrusion bevel
    bevel_m = cross_mask(inner_r, dy=int(2.6 * SS))
    bevel_layer = Image.new("RGBA", (W, H), (178, 18, 44, 0))
    bevel_layer.putalpha(bevel_m)
    slot = Image.alpha_composite(slot, bevel_layer)

    # Main glossy coral-red candy face gradient
    face_m = cross_mask(inner_r, dy=0)
    face_layer = vertical_grad_mask((W, H), (255, 108, 122), (228, 36, 64), face_m)
    slot = Image.alpha_composite(slot, face_layer)

    # Specular jelly highlight along upper portion of arms
    hi_m = cross_mask(int(4.2 * SS), dy=int(-3.2 * SS))
    # Clip highlight to upper 58% so bottom stays rich coral
    arr_hi = np.array(hi_m, dtype=np.float32)
    fade = np.clip(1.0 - np.linspace(0, 1.45, H)[:, None], 0.0, 1.0)
    arr_hi = (arr_hi * fade * 0.72).astype(np.uint8)
    hi_m = Image.fromarray(arr_hi, "L").filter(ImageFilter.GaussianBlur(radius=1.3 * SS))
    hi_m = ImageChops.darker(hi_m, face_m)
    hi_layer = Image.new("RGBA", (W, H), (255, 245, 247, 0))
    hi_layer.putalpha(hi_m)
    slot = Image.alpha_composite(slot, hi_layer)

    atlas.alpha_composite(slot, (128 * SS, 0))


def draw_target_ring(atlas: Image.Image) -> None:
    """Tintable double-ring landing beacon with soft inner cushion at (128, 128, 128, 128)."""
    W, H = 128 * SS, 128 * SS
    cx, cy = W // 2, H // 2
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dist = np.hypot(xx - cx, yy - cy) / float(SS)

    # Soft central cushion + crisp main ring (r=44..51) + delicate inner ring (r=28..31)
    cushion = np.clip(1.0 - (dist / 48.0) ** 2, 0.0, 1.0) * 0.28
    outer_ring = np.exp(-((dist - 46.5) / 3.4) ** 2) * 0.96
    inner_ring = np.exp(-((dist - 30.0) / 2.0) ** 2) * 0.58
    glow_halo = np.exp(-((dist - 46.5) / 10.5) ** 2) * 0.34

    alpha = np.clip((cushion + outer_ring + inner_ring + glow_halo) * 255.0, 0, 255).astype(np.uint8)
    rgba = np.zeros((H, W, 4), dtype=np.uint8)
    rgba[:, :, :3] = 255
    rgba[:, :, 3] = alpha
    ring_img = Image.fromarray(rgba, "RGBA")
    atlas.alpha_composite(ring_img, (128 * SS, 128 * SS))


def tint_rgba(im: Image.Image, rgb: tuple[int, int, int]) -> Image.Image:
    arr = np.array(im, dtype=np.float32)
    arr[:, :, 0] *= rgb[0] / 255.0
    arr[:, :, 1] *= rgb[1] / 255.0
    arr[:, :, 2] *= rgb[2] / 255.0
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")


def build_proof(final_atlas: Image.Image) -> None:
    """Render a realistic checkerboard of Toyshop cream & mint-teal tiles to verify contrast!"""
    pw, ph = 980, 460
    proof = Image.new("RGBA", (pw, ph), (242, 234, 220, 255))
    dp = ImageDraw.Draw(proof)
    tile = 92
    for r in range(6):
        for c in range(7):
            col = (244, 237, 224, 255) if (r + c) % 2 == 0 else (154, 204, 210, 255)
            dp.rectangle([c * tile, r * tile, (c + 1) * tile - 2, (r + 1) * tile - 2], fill=col)

    cap_base = final_atlas.crop((0, 0, 96, 64))
    cap_fill = final_atlas.crop((0, 64, 96, 128))
    cap_gloss = final_atlas.crop((0, 128, 96, 192))
    arr_base = final_atlas.crop((0, 192, 64, 256))
    arr_fill = final_atlas.crop((64, 192, 128, 256))
    cross = final_atlas.crop((128, 0, 256, 128))
    ring = final_atlas.crop((128, 128, 256, 256))

    test_colors = [
        (239, 68, 68),    # Red Devil
        (250, 192, 20),   # Yellow Duck (hardest contrast test on cream!)
        (37, 148, 252),   # Blue Penguin (hardest contrast test on teal!)
        (34, 197, 94),    # Green Dino
    ]
    for idx, rgb in enumerate(test_colors):
        y = 26 + idx * tile
        for step in range(4):
            x = 24 + step * 76
            d_base = cap_base.resize((44, 29), Image.Resampling.LANCZOS)
            d_fill = tint_rgba(cap_fill, rgb).resize((44, 29), Image.Resampling.LANCZOS)
            d_gloss = cap_gloss.resize((44, 29), Image.Resampling.LANCZOS)
            proof.alpha_composite(d_base, (x, y + 18))
            proof.alpha_composite(d_fill, (x, y + 18))
            proof.alpha_composite(d_gloss, (x, y + 18))

        # Arrowhead + Target ring
        ab = arr_base.resize((34, 34), Image.Resampling.LANCZOS)
        af = tint_rgba(arr_fill, rgb).resize((34, 34), Image.Resampling.LANCZOS)
        proof.alpha_composite(ab, (332, y + 15))
        proof.alpha_composite(af, (332, y + 15))

        tr = tint_rgba(ring, rgb).resize((76, 76), Image.Resampling.LANCZOS)
        proof.alpha_composite(tr, (388, y - 6))

    # Blocked cross on tile
    cr = cross.resize((72, 72), Image.Resampling.LANCZOS)
    proof.alpha_composite(cr, (510, 118))

    # Show raw 256x256 atlas on dark navy panel at right
    dp.rectangle([670, 0, pw, ph], fill=(15, 34, 68, 255))
    proof.alpha_composite(final_atlas, (696, 102))

    PROOF_PATH.parent.mkdir(parents=True, exist_ok=True)
    proof.convert("RGB").save(PROOF_PATH, "JPEG", quality=93)
    print(f"[proof] saved {PROOF_PATH}")


def main() -> None:
    atlas_hi = Image.new("RGBA", (256 * SS, 256 * SS), (0, 0, 0, 0))
    draw_capsule_slots(atlas_hi)
    draw_arrow_slots(atlas_hi)
    draw_blocked_cross(atlas_hi)
    draw_target_ring(atlas_hi)

    final_atlas = atlas_hi.resize((256, 256), Image.Resampling.LANCZOS)
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    final_atlas.save(OUT_PATH, "PNG", optimize=True)
    print(f"[atlas] saved {OUT_PATH.name}: {final_atlas.size}, {OUT_PATH.stat().st_size / 1024:.1f} KB")
    build_proof(final_atlas)


if __name__ == "__main__":
    main()
