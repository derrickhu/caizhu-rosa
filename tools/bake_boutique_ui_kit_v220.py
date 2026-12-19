#!/usr/bin/env python3
"""
4x Supersampled SDF Bright Toy Boutique 9-Slice UI Kit Baker (v2.2.0)
Follows game-skills ui-craft-9slice-kit.md & luxury-9slice-pill-standard.md:
  - 0 KB added to WeChat 4MB main package (all outputs in minigame/subpkg_assets/images/ui/)
  - 100% color/light matched to Bright Toy Boutique (Pearl Porcelain #FAFDFF, Sky-Blue #28A6FF,
    Champagne Gold #F5C249, Candy Coral/Tangerine #FF6D38, Emerald Mint #2AD162)
  - Generates:
      1. ui_card_porcelain_9slice.png  (288x180, slice 48/48/48/52) — elevated white ceramic card
      2. ui_card_gold_9slice.png       (288x180, slice 48/48/48/52) — warm sunlit gold claimable/legend card
      3. ui_card_violet_9slice.png     (288x180, slice 48/48/48/52) — soft pearl-lavender rare card
      4. ui_card_locked_9slice.png     (288x180, slice 48/48/48/52) — soft inset frosted-sky niche
      5. ui_pill_coin_porcelain.png    (260x72,  slice 36/0/36/0)   — beveled porcelain & gold HUD coin pill
      6. ui_pill_flame_amber.png       (260x72,  slice 36/0/36/0)   — glossy tangerine-gold streak/tag pill
      7. ui_bar_fever_shell_9slice.png (256x48,  slice 24/0/24/0)   — sculpted champagne-gold inset gauge trough
      8. ui_stamp_claimed_3d.png       (128x128)                    — glossy 3D emerald checkmark wax seal
      9. docs/art_wip/qa_v220_ui_kit_proof.jpg                      — dark proof board for visual audit
"""
from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

PROJECT_ROOT = Path(__file__).resolve().parents[1]
OUT_UI = PROJECT_ROOT / "minigame" / "subpkg_assets" / "images" / "ui"
QA_PROOF = PROJECT_ROOT / "docs" / "art_wip" / "qa_v220_ui_kit_proof.jpg"


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def lerp_rgb(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return (
        int(round(lerp(c1[0], c2[0], t))),
        int(round(lerp(c1[1], c2[1], t))),
        int(round(lerp(c1[2], c2[2], t))),
    )


def make_vertical_gradient(w: int, h: int, top_rgb: tuple[int, int, int], mid_rgb: tuple[int, int, int], bot_rgb: tuple[int, int, int], mid_y: float = 0.52) -> Image.Image:
    im = Image.new("RGBA", (w, h))
    px = im.load()
    for y in range(h):
        ty = y / max(1, h - 1)
        if ty <= mid_y:
            col = lerp_rgb(top_rgb, mid_rgb, ty / max(0.001, mid_y))
        else:
            col = lerp_rgb(mid_rgb, bot_rgb, (ty - mid_y) / max(0.001, 1.0 - mid_y))
        row_col = (*col, 255)
        for x in range(w):
            px[x, y] = row_col
    return im


def rounded_mask(w: int, h: int, r: int, box: tuple[int, int, int, int] | None = None) -> Image.Image:
    m = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(m)
    b = box if box is not None else (0, 0, w - 1, h - 1)
    d.rounded_rectangle(b, radius=r, fill=255)
    return m


def bake_9slice_card(
    out_path: Path,
    *,
    w: int = 288,
    h: int = 180,
    outer_top: tuple[int, int, int],
    outer_bot: tuple[int, int, int],
    lip_col: tuple[int, int, int],
    body_top: tuple[int, int, int],
    body_mid: tuple[int, int, int],
    body_bot: tuple[int, int, int],
    inner_rim: tuple[int, int, int],
    gloss_alpha: int = 125,
    inset_style: bool = False,
) -> Image.Image:
    S = 4
    W, H = w * S, h * S
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    pad_x = 6 * S
    pad_top = 4 * S
    pad_bot = 10 * S if not inset_style else 6 * S
    r_outer = 28 * S

    if not inset_style:
        # 1. Soft grounded shadow lip
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh)
        sd.rounded_rectangle(
            (pad_x + 2 * S, pad_top + 7 * S, W - pad_x - 2 * S, H - 2 * S),
            radius=r_outer,
            fill=(26, 78, 138, 42),
        )
        sh = sh.filter(ImageFilter.GaussianBlur(radius=3.5 * S))
        canvas = Image.alpha_composite(canvas, sh)

        # 2. Thick 3D ceramic bottom lip
        lip_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ld = ImageDraw.Draw(lip_layer)
        ld.rounded_rectangle(
            (pad_x, pad_top + 4 * S, W - pad_x, H - pad_bot + 5 * S),
            radius=r_outer,
            fill=(*lip_col, 255),
        )
        canvas = Image.alpha_composite(canvas, lip_layer)

    # 3. Sculpted beveled outer rim (vertical gradient)
    outer_grad = make_vertical_gradient(W, H, outer_top, lerp_rgb(outer_top, outer_bot, 0.5), outer_bot)
    outer_m = rounded_mask(W, H, r_outer, (pad_x, pad_top, W - pad_x, H - pad_bot))
    outer_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    outer_layer.paste(outer_grad, (0, 0), outer_m)
    canvas = Image.alpha_composite(canvas, outer_layer)

    # 4. Inner porcelain / sunlit / frosted body surface
    b_in = 4 * S
    r_inner = max(8, r_outer - b_in)
    body_box = (pad_x + b_in, pad_top + b_in, W - pad_x - b_in, H - pad_bot - b_in)
    body_grad = make_vertical_gradient(W, H, body_top, body_mid, body_bot, 0.45)
    body_m = rounded_mask(W, H, r_inner, body_box)
    body_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    body_layer.paste(body_grad, (0, 0), body_m)
    canvas = Image.alpha_composite(canvas, body_layer)

    if inset_style:
        # Gentle top inner shadow for recessed frosted niche
        insh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        idraw = ImageDraw.Draw(insh)
        idraw.rounded_rectangle(
            (body_box[0], body_box[1], body_box[2], body_box[1] + 22 * S),
            radius=r_inner,
            fill=(110, 152, 198, 44),
        )
        insh = insh.filter(ImageFilter.GaussianBlur(radius=6 * S))
        insh_clipped = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        insh_clipped.paste(insh, (0, 0), body_m)
        canvas = Image.alpha_composite(canvas, insh_clipped)
    else:
        # 5. Silky pure-white top specular glaze (alpha-only vertical fade -> ZERO gray blur fringe!)
        gloss = Image.new("RGBA", (W, H), (255, 255, 255, 0))
        gpx = gloss.load()
        y0 = body_box[1]
        y1 = min(body_box[3], y0 + int((body_box[3] - body_box[1]) * 0.36))
        for yy in range(y0, y1):
            t = (yy - y0) / max(1, y1 - y0)
            a = int(round(gloss_alpha * ((1.0 - t) ** 1.7)))
            if a <= 0:
                continue
            col = (255, 255, 255, a)
            for xx in range(body_box[0], body_box[2]):
                gpx[xx, yy] = col
        gloss_c = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        gloss_c.paste(gloss, (0, 0), body_m)
        canvas = Image.alpha_composite(canvas, gloss_c)

    # 6. Delicate inner metallic/ceramic hairline bevel inside rim
    rim_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rim_layer)
    rd.rounded_rectangle(
        (body_box[0] + 1 * S, body_box[1] + 1 * S, body_box[2] - 1 * S, body_box[3] - 1 * S),
        radius=max(6, r_inner - 1 * S),
        outline=(*inner_rim, 165),
        width=int(1.6 * S),
    )
    canvas = Image.alpha_composite(canvas, rim_layer)

    out = canvas.resize((w, h), Image.Resampling.LANCZOS)
    out.save(out_path, optimize=True)
    return out


def bake_3slice_pill(
    out_path: Path,
    *,
    w: int = 260,
    h: int = 72,
    rim_top: tuple[int, int, int],
    rim_bot: tuple[int, int, int],
    lip_col: tuple[int, int, int],
    fill_top: tuple[int, int, int],
    fill_mid: tuple[int, int, int],
    fill_bot: tuple[int, int, int],
    gloss_alpha: int = 115,
    inset_trough: bool = False,
) -> Image.Image:
    """Horizontal 3-slice stadium pill (100% uniform middle strip for seamless stretching)."""
    S = 4
    W, H = w * S, h * S
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    px = 4 * S
    pt = 3 * S
    pb = 7 * S if not inset_trough else 4 * S
    pill_h = H - pt - pb
    r = pill_h // 2

    if not inset_trough:
        # Soft cast shadow
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh)
        sd.rounded_rectangle((px + 1 * S, pt + 4 * S, W - px - 1 * S, H - 1 * S), radius=r, fill=(14, 48, 96, 54))
        sh = sh.filter(ImageFilter.GaussianBlur(radius=2.2 * S))
        canvas = Image.alpha_composite(canvas, sh)

        # 3D bottom lip
        lip = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ld = ImageDraw.Draw(lip)
        ld.rounded_rectangle((px, pt + 3 * S, W - px, H - pb + 3 * S), radius=r, fill=(*lip_col, 255))
        canvas = Image.alpha_composite(canvas, lip)

    # Outer rim
    rim_g = make_vertical_gradient(W, H, rim_top, lerp_rgb(rim_top, rim_bot, 0.5), rim_bot)
    rim_m = rounded_mask(W, H, r, (px, pt, W - px, H - pb))
    rim_l = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rim_l.paste(rim_g, (0, 0), rim_m)
    canvas = Image.alpha_composite(canvas, rim_l)

    # Inner enamel body
    b = int(3.2 * S)
    in_box = (px + b, pt + b, W - px - b, H - pb - b)
    r_in = max(4, (in_box[3] - in_box[1]) // 2)
    fill_g = make_vertical_gradient(W, H, fill_top, fill_mid, fill_bot, 0.50)
    fill_m = rounded_mask(W, H, r_in, in_box)
    fill_l = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    fill_l.paste(fill_g, (0, 0), fill_m)
    canvas = Image.alpha_composite(canvas, fill_l)

    if inset_trough:
        # Subtle recessed inner depth top shadow
        insh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        idraw = ImageDraw.Draw(insh)
        idraw.rounded_rectangle((in_box[0], in_box[1], in_box[2], in_box[1] + 10 * S), radius=r_in, fill=(4, 14, 34, 95))
        insh = insh.filter(ImageFilter.GaussianBlur(radius=3 * S))
        insh_c = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        insh_c.paste(insh, (0, 0), fill_m)
        canvas = Image.alpha_composite(canvas, insh_c)
    else:
        # Uniform horizontal top clearcoat specular sheen (white RGB + alpha-only blur -> ZERO gray edge!)
        gl_a = Image.new("L", (W, H), 0)
        gd = ImageDraw.Draw(gl_a)
        gh = max(4, int((in_box[3] - in_box[1]) * 0.40))
        gd.rounded_rectangle(
            (in_box[0] + 5 * S, in_box[1] + 2 * S, in_box[2] - 5 * S, in_box[1] + 2 * S + gh),
            radius=gh // 2,
            fill=gloss_alpha,
        )
        gl_a = gl_a.filter(ImageFilter.GaussianBlur(radius=1.8 * S))
        gl = Image.new("RGBA", (W, H), (255, 255, 255, 255))
        gl.putalpha(gl_a)
        gl_c = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        gl_c.paste(gl, (0, 0), fill_m)
        canvas = Image.alpha_composite(canvas, gl_c)

    out = canvas.resize((w, h), Image.Resampling.LANCZOS)
    out.save(out_path, optimize=True)
    return out


def bake_claimed_stamp(out_path: Path, size: int = 128) -> Image.Image:
    """Glossy 3D Emerald Checkmark Boutique Seal Stamp (replaces gray '已领取' text!)."""
    S = 4
    N = size * S
    cx = cy = N // 2
    canvas = Image.new("RGBA", (N, N), (0, 0, 0, 0))

    # Soft shadow
    sh = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    r_out = int(N * 0.41)
    sd.ellipse((cx - r_out, cy - r_out + 10, cx + r_out, cy + r_out + 10), fill=(10, 74, 38, 70))
    sh = sh.filter(ImageFilter.GaussianBlur(radius=10))
    canvas = Image.alpha_composite(canvas, sh)

    # Outer white-gold porcelain scalloped ring
    ring = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring)
    rd.ellipse((cx - r_out, cy - r_out, cx + r_out, cy + r_out), fill=(255, 252, 242, 255))
    r_gold = int(N * 0.375)
    rd.ellipse((cx - r_gold, cy - r_gold, cx + r_gold, cy + r_gold), fill=(246, 198, 76, 255))
    canvas = Image.alpha_composite(canvas, ring)

    # Inner glossy emerald medallion
    r_in = int(N * 0.335)
    em_g = make_vertical_gradient(N, N, (86, 238, 128), (34, 206, 92), (16, 152, 68), 0.5)
    em_m = Image.new("L", (N, N), 0)
    ImageDraw.Draw(em_m).ellipse((cx - r_in, cy - r_in, cx + r_in, cy + r_in), fill=255)
    em_l = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    em_l.paste(em_g, (0, 0), em_m)
    canvas = Image.alpha_composite(canvas, em_l)

    # Top gloss crescent
    gl = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    ImageDraw.Draw(gl).ellipse((cx - int(r_in * 0.72), cy - int(r_in * 0.88), cx + int(r_in * 0.72), cy - int(r_in * 0.08)), fill=(255, 255, 255, 118))
    gl = gl.filter(ImageFilter.GaussianBlur(radius=6))
    gl_c = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    gl_c.paste(gl, (0, 0), em_m)
    canvas = Image.alpha_composite(canvas, gl_c)

    # Chunky sculpted white checkmark with dark-emerald shadow
    pts = [
        (cx - int(N * 0.16), cy + int(N * 0.01)),
        (cx - int(N * 0.04), cy + int(N * 0.13)),
        (cx + int(N * 0.18), cy - int(N * 0.13)),
    ]
    chk_sh = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    cd1 = ImageDraw.Draw(chk_sh)
    pts_sh = [(x, y + 8) for x, y in pts]
    cd1.line(pts_sh, fill=(10, 96, 44, 150), width=42, joint="curve")
    for x, y in pts_sh:
        cd1.ellipse((x - 21, y - 21, x + 21, y + 21), fill=(10, 96, 44, 150))
    canvas = Image.alpha_composite(canvas, chk_sh)

    chk = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    cd2 = ImageDraw.Draw(chk)
    cd2.line(pts, fill=(255, 255, 255, 255), width=40, joint="curve")
    for x, y in pts:
        cd2.ellipse((x - 20, y - 20, x + 20, y + 20), fill=(255, 255, 255, 255))
    canvas = Image.alpha_composite(canvas, chk)

    out = canvas.resize((size, size), Image.Resampling.LANCZOS)
    out.save(out_path, optimize=True)
    return out


def main() -> None:
    OUT_UI.mkdir(parents=True, exist_ok=True)
    QA_PROOF.parent.mkdir(parents=True, exist_ok=True)

    c_porcelain = bake_9slice_card(
        OUT_UI / "ui_card_porcelain_9slice.png",
        outer_top=(238, 248, 255),
        outer_bot=(186, 218, 246),
        lip_col=(148, 192, 232),
        body_top=(255, 255, 255),
        body_mid=(247, 252, 255),
        body_bot=(232, 245, 255),
        inner_rim=(255, 255, 255),
        gloss_alpha=120,
    )
    c_gold = bake_9slice_card(
        OUT_UI / "ui_card_gold_9slice.png",
        outer_top=(255, 232, 138),
        outer_bot=(238, 174, 42),
        lip_col=(198, 132, 20),
        body_top=(255, 253, 240),
        body_mid=(255, 246, 208),
        body_bot=(255, 232, 166),
        inner_rim=(255, 251, 224),
        gloss_alpha=135,
    )
    c_violet = bake_9slice_card(
        OUT_UI / "ui_card_violet_9slice.png",
        outer_top=(226, 206, 255),
        outer_bot=(172, 136, 242),
        lip_col=(136, 98, 216),
        body_top=(252, 249, 255),
        body_mid=(244, 237, 255),
        body_bot=(230, 218, 252),
        inner_rim=(255, 255, 255),
        gloss_alpha=125,
    )
    c_locked = bake_9slice_card(
        OUT_UI / "ui_card_locked_9slice.png",
        outer_top=(202, 224, 246),
        outer_bot=(226, 240, 252),
        lip_col=(186, 212, 238),
        body_top=(224, 238, 252),
        body_mid=(235, 245, 254),
        body_bot=(242, 249, 255),
        inner_rim=(255, 255, 255),
        inset_style=True,
    )

    p_coin = bake_3slice_pill(
        OUT_UI / "ui_pill_coin_porcelain.png",
        w=260, h=72,
        rim_top=(255, 232, 148),
        rim_bot=(226, 176, 62),
        lip_col=(154, 186, 220),
        fill_top=(255, 255, 255),
        fill_mid=(248, 252, 255),
        fill_bot=(228, 242, 254),
        gloss_alpha=135,
    )
    p_flame = bake_3slice_pill(
        OUT_UI / "ui_pill_flame_amber.png",
        w=260, h=72,
        rim_top=(255, 245, 198),
        rim_bot=(245, 182, 54),
        lip_col=(188, 66, 18),
        fill_top=(255, 152, 66),
        fill_mid=(255, 108, 42),
        fill_bot=(232, 66, 30),
        gloss_alpha=112,
    )
    b_fever = bake_3slice_pill(
        OUT_UI / "ui_bar_fever_shell_9slice.png",
        w=256, h=48,
        rim_top=(255, 234, 146),
        rim_bot=(216, 154, 34),
        lip_col=(136, 86, 12),
        fill_top=(14, 38, 78),
        fill_mid=(20, 52, 102),
        fill_bot=(28, 68, 126),
        inset_trough=True,
    )
    stamp = bake_claimed_stamp(OUT_UI / "ui_stamp_claimed_3d.png", 128)

    # Dark proof board to inspect alpha edges & sheen quality
    proof = Image.new("RGB", (980, 620), (22, 34, 56))
    items = [
        (c_porcelain, (30, 30)),
        (c_gold, (340, 30)),
        (c_violet, (650, 30)),
        (c_locked, (30, 240)),
        (p_coin, (350, 250)),
        (p_flame, (350, 345)),
        (b_fever, (650, 265)),
        (stamp, (710, 345)),
    ]
    for im, pos in items:
        proof.paste(im, pos, im)
    # Also draw stretched test pills on bottom row
    for idx, (pill, tw, th) in enumerate([(p_coin, 180, 44), (p_flame, 300, 40), (b_fever, 260, 32)]):
        scaled = pill.resize((tw, th), Image.Resampling.LANCZOS)
        proof.paste(scaled, (30 + idx * 310, 500), scaled)
    proof.save(QA_PROOF, quality=92)

    total_kb = 0.0
    for name in [
        "ui_card_porcelain_9slice.png",
        "ui_card_gold_9slice.png",
        "ui_card_violet_9slice.png",
        "ui_card_locked_9slice.png",
        "ui_pill_coin_porcelain.png",
        "ui_pill_flame_amber.png",
        "ui_bar_fever_shell_9slice.png",
        "ui_stamp_claimed_3d.png",
    ]:
        kb = (OUT_UI / name).stat().st_size / 1024.0
        total_kb += kb
        print(f"  [OK] {name:34s} {kb:5.1f} KB")
    print(f"[DONE] 8 Boutique 9-Slice Kit assets baked ({total_kb:.1f} KB total in subpkg_assets!) -> {QA_PROOF}")


if __name__ == "__main__":
    main()
