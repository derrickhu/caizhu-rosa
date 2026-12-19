"""
Slice & cleanly cut out the v2.1.0 Bright Toy Boutique 3D UI icons (Gacha Coin, Streak Flame,
Closed/Open Tiffany-Mint Gachapon Capsules) + synthesize the Oak Tabletop miniature board showcase preview.
"""
from __future__ import annotations

from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

PROJECT_ROOT = Path(__file__).resolve().parents[1]
SRC_SHEET = Path("/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9/ui_icons_2x2_sprite_sheet_1797679138184.jpg")
OUT_UI = PROJECT_ROOT / "minigame" / "subpkg_assets" / "images" / "ui"
OUT_QA = PROJECT_ROOT / "docs" / "art_wip" / "qa_v210_icons_dark.jpg"
OUT_OAK_PREVIEW = PROJECT_ROOT / "minigame" / "subpkg_skins" / "images" / "themes" / "oak" / "preview_showcase.jpg"


def exterior_white_cutout(im: Image.Image, thresh: int = 246, sat_max: int = 12) -> Image.Image:
    """Flood-fill exterior pure-white background only, preserving internal pearl/glass highlights."""
    rgba = im.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    visited = [[False] * w for _ in range(h)]
    bg = [[False] * w for _ in range(h)]
    q = deque()

    def is_bg(r: int, g: int, b: int) -> bool:
        lum = (r * 299 + g * 587 + b * 114) // 1000
        sat = max(r, g, b) - min(r, g, b)
        return lum >= thresh and sat <= sat_max

    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _ = px[x, y]
            if is_bg(r, g, b):
                visited[y][x] = True
                bg[y][x] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not visited[y][x]:
                r, g, b, _ = px[x, y]
                if is_bg(r, g, b):
                    visited[y][x] = True
                    bg[y][x] = True
                    q.append((x, y))

    while q:
        x, y = q.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                r, g, b, _ = px[nx, ny]
                if is_bg(r, g, b):
                    visited[ny][nx] = True
                    bg[ny][nx] = True
                    q.append((nx, ny))

    # Zero exterior & decontaminate 2px soft fringe against pure white
    for y in range(h):
        for x in range(w):
            if bg[y][x]:
                px[x, y] = (0, 0, 0, 0)

    # Multi-pass 2px edge decontamination against #FFFFFF
    for _pass in range(2):
        updates = []
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a == 0:
                    continue
                touches_transparent = False
                for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if 0 <= nx < w and 0 <= ny < h and px[nx, ny][3] == 0:
                        touches_transparent = True
                        break
                if touches_transparent:
                    lum = (r * 299 + g * 587 + b * 114) / 1000.0
                    sat = max(r, g, b) - min(r, g, b)
                    if lum > 224 and sat < 26:
                        alpha = max(0.0, min(1.0, (250.0 - lum) / 30.0))
                        if alpha < 0.14:
                            updates.append((x, y, (0, 0, 0, 0)))
                        else:
                            nr = int(max(0, min(255, (r - (1.0 - alpha) * 255.0) / alpha)))
                            ng = int(max(0, min(255, (g - (1.0 - alpha) * 255.0) / alpha)))
                            nb = int(max(0, min(255, (b - (1.0 - alpha) * 255.0) / alpha)))
                            updates.append((x, y, (nr, ng, nb, int(alpha * 255))))
        for x, y, col in updates:
            px[x, y] = col

    bbox = rgba.getbbox()
    if bbox:
        rgba = rgba.crop(bbox)
    return rgba


def fit_square(im: Image.Image, size: int, pad_ratio: float = 0.08) -> Image.Image:
    inner = int(round(size * (1.0 - pad_ratio * 2)))
    tw, th = im.size
    sc = min(inner / max(1, tw), inner / max(1, th))
    nw, nh = max(1, int(round(tw * sc))), max(1, int(round(th * sc)))
    resized = im.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(resized, ((size - nw) // 2, (size - nh) // 2), resized)
    return canvas


def bake_icons() -> None:
    OUT_UI.mkdir(parents=True, exist_ok=True)
    OUT_QA.parent.mkdir(parents=True, exist_ok=True)

    sheet = Image.open(SRC_SHEET).convert("RGB")
    w, h = sheet.size
    mx, my = w // 2, h // 2

    specs = [
        ("icon_gacha_coin_3d.png", sheet.crop((0, 0, mx, my)), 160, 0.06),
        ("icon_streak_flame_3d.png", sheet.crop((mx, 0, w, my)), 160, 0.06),
        ("gacha_capsule_closed_3d.png", sheet.crop((0, my, mx, h)), 256, 0.06),
        ("gacha_capsule_open_3d.png", sheet.crop((mx, my, w, h)), 256, 0.05),
    ]

    qa = Image.new("RGB", (600, 320), (16, 48, 108))
    positions = [(24, 24), (174, 24), (320, 20), (456, 20)]

    for idx, (fname, crop, sz, pad) in enumerate(specs):
        # Slightly tighter threshold on glass domes to protect delicate blue crystal sheen
        thresh = 248 if "capsule" in fname else 245
        cut = exterior_white_cutout(crop, thresh=thresh, sat_max=11)
        out = fit_square(cut, sz, pad)
        dst = OUT_UI / fname
        out.save(dst, "PNG", optimize=True)
        print(f"[icon] Saved {dst.relative_to(PROJECT_ROOT)} ({out.size}, {dst.stat().st_size/1024:.1f} KB)")

        pv = out.resize((128, 128), Image.LANCZOS)
        qa.paste(pv, positions[idx], pv)

    qa.save(OUT_QA, "JPEG", quality=92)
    print(f"[qa] Saved {OUT_QA.relative_to(PROJECT_ROOT)}")


def bake_oak_showcase_preview() -> None:
    oak_dir = PROJECT_ROOT / "minigame" / "subpkg_skins" / "images" / "themes" / "oak"
    bg_src = Image.open(oak_dir / "home_bg.jpg").convert("RGBA")
    frame = Image.open(oak_dir / "board_frame.png").convert("RGBA")
    c_light = Image.open(oak_dir / "cell_light.png").convert("RGBA")
    c_tint = Image.open(oak_dir / "cell_tint.png").convert("RGBA")
    orbs = Image.open(PROJECT_ROOT / "minigame" / "subpkg_assets" / "images" / "pieces" / "crystal_core_sheet.png").convert("RGBA")

    W, H = 360, 440
    # Crop-cover oak sunlit tabletop
    bw, bh = bg_src.size
    sc = max(W / bw, H / bh)
    nw, nh = int(round(bw * sc)), int(round(bh * sc))
    bg_resized = bg_src.resize((nw, nh), Image.LANCZOS)
    canvas = bg_resized.crop(((nw - W) // 2, (nh - H) // 2, (nw - W) // 2 + W, (nh - H) // 2 + H))

    # Add warm sunlit radial vignette for diorama focus
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((W * 0.1, H * 0.05, W * 0.9, H * 0.72), fill=(255, 248, 224, 90))
    glow = glow.filter(ImageFilter.GaussianBlur(42))
    canvas = Image.alpha_composite(canvas, glow)

    # Miniature 5x5 oak board centered in showcase frame
    tray_size = 286
    tx = (W - tray_size) // 2
    ty = (H - tray_size) // 2 + 8
    pad = int(round(tray_size * 0.085))
    inner = tray_size - pad * 2
    grid_n = 5
    cell = inner / grid_n

    # Grounded cast shadow under wooden tray
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.rounded_rectangle((tx + 4, ty + 14, tx + tray_size + 4, ty + tray_size + 14), radius=26, fill=(44, 30, 18, 95))
    sh = sh.filter(ImageFilter.GaussianBlur(10))
    canvas = Image.alpha_composite(canvas, sh)

    # Backing cream inlay
    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle((tx + pad - 2, ty + pad - 2, tx + tray_size - pad + 2, ty + tray_size - pad + 2), radius=10, fill=(239, 236, 228, 255))

    # 5x5 ceramic checkerboard tiles
    c_sz = int(round(cell)) + 1
    tile_l = c_light.resize((c_sz, c_sz), Image.LANCZOS)
    tile_t = c_tint.resize((c_sz, c_sz), Image.LANCZOS)
    for r in range(grid_n):
        for c in range(grid_n):
            tile = tile_l if (r + c) % 2 == 0 else tile_t
            px = tx + pad + int(round(c * cell))
            py = ty + pad + int(round(r * cell))
            canvas.alpha_composite(tile, (px, py))

    # Hollow oak frame overlaid cleanly
    frame_resized = frame.resize((tray_size, tray_size), Image.LANCZOS)
    canvas.alpha_composite(frame_resized, (tx, ty))

    # Diagonal golden 5-in-a-row match ribbon glow
    line_glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ld = ImageDraw.Draw(line_glow)
    p1 = (tx + pad + int(cell * 0.5), ty + pad + int(cell * 4.5))
    p2 = (tx + pad + int(cell * 4.5), ty + pad + int(cell * 0.5))
    ld.line((p1, p2), fill=(255, 224, 96, 175), width=16)
    line_glow = line_glow.filter(ImageFilter.GaussianBlur(5))
    canvas = Image.alpha_composite(canvas, line_glow)
    ld2 = ImageDraw.Draw(canvas)
    ld2.line((p1, p2), fill=(255, 252, 232, 220), width=5)

    # Slice 7 crystal core orbs (192x192 each)
    fw = orbs.width // 7
    sample_pieces = [
        (4, 0, 0), (3, 1, 0), (2, 2, 0), (1, 3, 0), (0, 4, 0),
        (0, 0, 1), (0, 2, 3), (1, 0, 2), (3, 3, 4), (4, 2, 6), (4, 4, 5),
    ]
    orb_disp = int(round(cell * 0.84))
    for r, c, ci in sample_pieces:
        crop = orbs.crop((ci * fw, 0, (ci + 1) * fw, fw)).resize((orb_disp, orb_disp), Image.LANCZOS)
        cx = tx + pad + int(round((c + 0.5) * cell))
        cy = ty + pad + int(round((r + 0.5) * cell))
        # Soft contact shadow under each crystal orb
        osh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(osh).ellipse((cx - orb_disp * 0.36, cy + orb_disp * 0.22, cx + orb_disp * 0.36, cy + orb_disp * 0.44), fill=(36, 26, 18, 70))
        osh = osh.filter(ImageFilter.GaussianBlur(2))
        canvas = Image.alpha_composite(canvas, osh)
        canvas.alpha_composite(crop, (cx - orb_disp // 2, cy - orb_disp // 2))

    # Crisp corner sparkle star accent
    sp = ImageDraw.Draw(canvas)
    for sx, sy, sr in [(tx + 12, ty - 8, 9), (tx + tray_size - 8, ty + 8, 11), (tx + tray_size - 16, ty + tray_size + 12, 8)]:
        sp.polygon([
            (sx, sy - sr), (sx + sr * 0.28, sy - sr * 0.28),
            (sx + sr, sy), (sx + sr * 0.28, sy + sr * 0.28),
            (sx, sy + sr), (sx - sr * 0.28, sy + sr * 0.28),
            (sx - sr, sy), (sx - sr * 0.28, sy - sr * 0.28),
        ], fill=(255, 250, 214, 240))

    canvas.convert("RGB").save(OUT_OAK_PREVIEW, "JPEG", quality=91, optimize=True)
    print(f"[oak] Saved {OUT_OAK_PREVIEW.relative_to(PROJECT_ROOT)} ({OUT_OAK_PREVIEW.stat().st_size/1024:.1f} KB)")


if __name__ == "__main__":
    bake_icons()
    bake_oak_showcase_preview()
