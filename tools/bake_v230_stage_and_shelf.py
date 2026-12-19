#!/usr/bin/env python3
"""
Bake v2.3.0 Bespoke Boutique Stage Banner & POP MART Marble-Gold Display Shelf
into crisp, halo-free transparent PNGs under minigame/subpkg_assets/images/ui/.
"""
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path("/Users/rosa/rosa_games/caizhu-rosa")
OUT_DIR = ROOT / "minigame/subpkg_assets/images/ui"
QA_PATH = ROOT / "docs/art_wip/qa_v230_stage_shelf_proof.jpg"
BRAIN = Path("/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9")

BANNER_SRC = BRAIN / "showcase_banner_panel_1797682906985.jpg"
SHELF_SRC = BRAIN / "marble_gold_display_shelf_1797682901713.jpg"


def exterior_white_bfs(rgb: np.ndarray, lum_thresh: int, sat_max: int) -> np.ndarray:
    h, w, _ = rgb.shape
    r = rgb[:, :, 0].astype(np.int16)
    g = rgb[:, :, 1].astype(np.int16)
    b = rgb[:, :, 2].astype(np.int16)
    mn = np.minimum(np.minimum(r, g), b)
    mx = np.maximum(np.maximum(r, g), b)
    sat = mx - mn
    is_bg_cand = (mn >= lum_thresh) & (sat <= sat_max)

    bg = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if is_bg_cand[0, x] and not bg[0, x]:
            bg[0, x] = True
            q.append((0, x))
        if is_bg_cand[h - 1, x] and not bg[h - 1, x]:
            bg[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if is_bg_cand[y, 0] and not bg[y, 0]:
            bg[y, 0] = True
            q.append((y, 0))
        if is_bg_cand[y, w - 1] and not bg[y, w - 1]:
            bg[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not bg[ny, nx] and is_bg_cand[ny, nx]:
                bg[ny, nx] = True
                q.append((ny, nx))
    return bg


def keep_largest_component(fg: np.ndarray) -> np.ndarray:
    h, w = fg.shape
    visited = np.zeros((h, w), dtype=bool)
    best_pixels = []
    for y in range(h):
        for x in range(w):
            if fg[y, x] and not visited[y, x]:
                comp = []
                q = deque([(y, x)])
                visited[y, x] = True
                while q:
                    cy, cx = q.popleft()
                    comp.append((cy, cx))
                    for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                        if 0 <= ny < h and 0 <= nx < w and fg[ny, nx] and not visited[ny, nx]:
                            visited[ny, nx] = True
                            q.append((ny, nx))
                if len(comp) > len(best_pixels):
                    best_pixels = comp
    out = np.zeros((h, w), dtype=bool)
    for py, px in best_pixels:
        out[py, px] = True
    return out


def decontaminate_edges(rgba: np.ndarray, bg_mask: np.ndarray, passes: int = 2) -> np.ndarray:
    out = rgba.copy()
    h, w, _ = out.shape
    alpha = out[:, :, 3].astype(np.float32)

    fg = ~bg_mask
    adj_bg = np.zeros((h, w), dtype=bool)
    adj_bg[1:, :] |= bg_mask[:-1, :]
    adj_bg[:-1, :] |= bg_mask[1:, :]
    adj_bg[:, 1:] |= bg_mask[:, :-1]
    adj_bg[:, :-1] |= bg_mask[:, 1:]
    edge1 = fg & adj_bg
    deep = fg & (~edge1)

    for _ in range(passes):
        ys, xs = np.where(edge1)
        for y, x in zip(ys, xs):
            r, g, b = out[y, x, 0], out[y, x, 1], out[y, x, 2]
            lum = (int(r) + int(g) + int(b)) / 3.0
            sat = int(max(r, g, b)) - int(min(r, g, b))
            if lum > 225 and sat < 35:
                y0, y1 = max(0, y - 2), min(h, y + 3)
                x0, x1 = max(0, x - 2), min(w, x + 3)
                sub_deep = deep[y0:y1, x0:x1]
                if np.any(sub_deep):
                    sub_rgb = out[y0:y1, x0:x1, :3][sub_deep]
                    med = np.median(sub_rgb, axis=0)
                    out[y, x, :3] = med.astype(np.uint8)
                    denom = max(15.0, 255.0 - float(np.mean(med)))
                    cov = np.clip((255.0 - lum) / denom, 0.15, 0.92)
                    alpha[y, x] = cov * 255.0
    out[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    return out


def crop_tight(img: Image.Image, pad: int = 2) -> Image.Image:
    arr = np.array(img)
    ys, xs = np.where(arr[:, :, 3] > 8)
    y0 = max(0, int(ys.min()) - pad)
    y1 = min(arr.shape[0], int(ys.max()) + 1 + pad)
    x0 = max(0, int(xs.min()) - pad)
    x1 = min(arr.shape[1], int(xs.max()) + 1 + pad)
    return img.crop((x0, y0, x1, y1))


def add_soft_shadow(img: Image.Image, offset_y: int = 10, blur: int = 10, opacity: float = 0.24,
                    rgb=(16, 48, 98), pad_x: int = 14, pad_top: int = 6, pad_bot: int = 24) -> Image.Image:
    canvas = Image.new("RGBA", (img.width + pad_x * 2, img.height + pad_top + pad_bot), (0, 0, 0, 0))
    sh_alpha = img.split()[3].point(lambda a: int(a * opacity))
    sh_layer = Image.new("RGBA", canvas.size, (*rgb, 0))
    sh_mask = Image.new("L", canvas.size, 0)
    sh_mask.paste(sh_alpha, (pad_x, pad_top + offset_y))
    sh_mask = sh_mask.filter(ImageFilter.GaussianBlur(radius=blur))
    sh_layer.putalpha(sh_mask)
    canvas = Image.alpha_composite(canvas, sh_layer)
    canvas.alpha_composite(img, (pad_x, pad_top))
    return canvas


def bake_banner() -> Image.Image:
    im = Image.open(BANNER_SRC).convert("RGB")
    rgb = np.array(im)
    bg = exterior_white_bfs(rgb, lum_thresh=238, sat_max=22)
    fg = keep_largest_component(~bg)
    bg = ~fg

    rgba = np.zeros((rgb.shape[0], rgb.shape[1], 4), dtype=np.uint8)
    rgba[:, :, :3] = rgb
    rgba[:, :, 3] = np.where(bg, 0, 255).astype(np.uint8)
    rgba = decontaminate_edges(rgba, bg, passes=2)

    out = Image.fromarray(rgba, "RGBA")
    out = crop_tight(out, pad=2)
    out = add_soft_shadow(out, offset_y=12, blur=12, opacity=0.22, rgb=(12, 46, 108), pad_x=14, pad_top=4, pad_bot=24)

    target_w = 600
    target_h = round(out.height * target_w / out.width)
    out = out.resize((target_w, target_h), Image.Resampling.LANCZOS)
    arr = np.array(out)
    arr[arr[:, :, 3] < 6, 3] = 0
    out = Image.fromarray(arr, "RGBA")

    dest = OUT_DIR / "ui_banner_collection_stage.png"
    out.save(dest, "PNG", optimize=True)
    print(f"[banner] saved {dest.name}: {out.size}, {dest.stat().st_size / 1024:.1f} KB")
    return out


def bake_shelf() -> Image.Image:
    im = Image.open(SHELF_SRC).convert("RGB")
    rgb = np.array(im)
    h, w, _ = rgb.shape

    bg = exterior_white_bfs(rgb, lum_thresh=250, sat_max=6)
    bg_loose = exterior_white_bfs(rgb, lum_thresh=242, sat_max=14)
    r, g, b = rgb[:, :, 0].astype(np.int16), rgb[:, :, 1].astype(np.int16), rgb[:, :, 2].astype(np.int16)
    gold_mask = (r - b > 30) & (r > 170) & (g > 130)
    gold_ys = np.where(gold_mask)[0]
    gold_mid_y = int(np.median(gold_ys)) if len(gold_ys) else h // 2

    combined_bg = bg.copy()
    combined_bg[gold_mid_y:, :] |= bg_loose[gold_mid_y:, :]

    fg = keep_largest_component(~combined_bg)
    combined_bg = ~fg
    ys, xs = np.where(fg)
    print(f"[shelf] clean largest component bbox: x=[{xs.min()}..{xs.max()}], y=[{ys.min()}..{ys.max()}], w={xs.max()-xs.min()+1}, h={ys.max()-ys.min()+1}")

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = rgb
    rgba[:, :, 3] = np.where(combined_bg, 0, 255).astype(np.uint8)
    rgba = decontaminate_edges(rgba, combined_bg, passes=2)

    out = Image.fromarray(rgba, "RGBA")
    out = crop_tight(out, pad=2)
    out = add_soft_shadow(out, offset_y=12, blur=10, opacity=0.25, rgb=(18, 52, 102), pad_x=14, pad_top=4, pad_bot=26)

    target_w = 620
    target_h = round(out.height * target_w / out.width)
    out = out.resize((target_w, target_h), Image.Resampling.LANCZOS)

    dest = OUT_DIR / "ui_shelf_marble_ledge.png"
    out.save(dest, "PNG", optimize=True)
    print(f"[shelf] saved {dest.name}: {out.size}, {dest.stat().st_size / 1024:.1f} KB")
    return out


def build_proof(banner: Image.Image, shelf: Image.Image) -> None:
    W, H = 1360, 740
    proof = Image.new("RGB", (W, H), (14, 34, 72))
    draw = ImageDraw.Draw(proof)
    draw.rectangle([W // 2, 0, W, H], fill=(247, 251, 255))
    draw.line([(W // 2, 0), (W // 2, H)], fill=(180, 200, 224), width=2)

    for col_x in (40, W // 2 + 40):
        proof.paste(banner, (col_x, 48), banner)
        proof.paste(shelf, (col_x - 10, 390), shelf)
        proof.paste(shelf, (col_x - 10, 540), shelf)

    QA_PATH.parent.mkdir(parents=True, exist_ok=True)
    proof.save(QA_PATH, "JPEG", quality=92)
    print(f"[proof] saved {QA_PATH}")


if __name__ == "__main__":
    b = bake_banner()
    s = bake_shelf()
    build_proof(b, s)
