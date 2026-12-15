#!/usr/bin/env python3
"""
Bake 3 ultra-clean, zero-halo Pixar optical bloom VFX sprites for 《彩珠五连》:
  1. vfx_match_starburst.png (256x256): Warm golden sunburst + soft rays matching the
     prototype's glowing 5-in-a-row yellow ducks (ADD / NORMAL blend safe, zero hard edges!).
  2. vfx_soft_glow.png (192x192): Pure Gaussian warm white-gold optical glow orb for
     subtle diegetic selection floor warmth, new-piece arrival shimmer, and star flight trails.
  3. vfx_sparkle_4pt.png (96x96): Crisp 4-point diamond star glint with warm golden bloom.
"""
from __future__ import annotations

from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

PROJECT = Path(__file__).resolve().parent.parent
VFX_DIR = PROJECT / "minigame/subpkg_assets/images/vfx"
WIP = PROJECT / "docs/art_wip"
VFX_DIR.mkdir(parents=True, exist_ok=True)
WIP.mkdir(parents=True, exist_ok=True)


def save_rgba(arr: np.ndarray, path: Path) -> Image.Image:
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")
    im.save(path, format="PNG", optimize=True)
    print(f"[vfx]  {path.relative_to(PROJECT)} ({im.size[0]}x{im.size[1]}, {path.stat().st_size // 1024} KB)")
    return im


def bake_match_starburst() -> Image.Image:
    """Warm golden radiant sunburst + 10 tapered soft rays matching prototype glowing ducks 1:1."""
    S = 256
    c = (S - 1) * 0.5
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    dx = (xx - c) / c
    dy = (yy - c) / c
    r = np.sqrt(dx * dx + dy * dy)
    ang = np.arctan2(dy, dx)

    # 1. Lush warm white-gold radial core bloom
    core = np.exp(-(r / 0.34) ** 2) * 0.96
    mid = np.exp(-(r / 0.62) ** 2) * 0.62

    # 2. 10 soft sunbeam rays (alternating long & medium beams, smoothly tapered to 0 at edge!)
    rays_a = (0.5 + 0.5 * np.cos(ang * 8.0 + 0.25)) ** 5.5
    rays_b = (0.5 + 0.5 * np.cos(ang * 12.0 - 0.5)) ** 7.0
    radial_env = np.exp(-(r / 0.78) ** 2) * np.clip(1.0 - r, 0.0, 1.0) ** 0.85
    rays = (rays_a * 0.58 + rays_b * 0.32) * radial_env

    intensity = np.clip(core + mid * (1.0 - core * 0.45) + rays, 0.0, 1.0)
    # Feather outer edge strictly to 0
    edge = np.clip((0.98 - r) / 0.14, 0.0, 1.0)
    alpha = np.clip(intensity * edge, 0.0, 1.0)

    # Warm white core -> rich sunlit honey-gold mid -> soft amber-gold outer rays
    t_core = np.clip(core * 1.15, 0.0, 1.0)
    R = 255.0
    G = 224.0 + 31.0 * t_core
    B = 112.0 + 138.0 * (t_core ** 1.3)

    arr = np.zeros((S, S, 4), dtype=np.float32)
    arr[:, :, 0] = R
    arr[:, :, 1] = G
    arr[:, :, 2] = B
    arr[:, :, 3] = alpha * 255.0
    return save_rgba(arr, VFX_DIR / "vfx_match_starburst.png")


def bake_soft_glow() -> Image.Image:
    """Pure Gaussian warm luminous orb (zero ring, zero hard edge)."""
    S = 192
    c = (S - 1) * 0.5
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    dx = (xx - c) / c
    dy = (yy - c) / c
    r = np.sqrt(dx * dx + dy * dy)

    core = np.exp(-(r / 0.38) ** 2) * 0.92
    halo = np.exp(-(r / 0.68) ** 2) * 0.48
    alpha = np.clip(1.0 - (1.0 - core) * (1.0 - halo), 0.0, 1.0)
    edge = np.clip((0.98 - r) / 0.14, 0.0, 1.0)
    alpha *= edge

    t = np.clip(core * 1.1, 0.0, 1.0)
    arr = np.zeros((S, S, 4), dtype=np.float32)
    arr[:, :, 0] = 255.0
    arr[:, :, 1] = 236.0 + 19.0 * t
    arr[:, :, 2] = 165.0 + 90.0 * t
    arr[:, :, 3] = alpha * 255.0
    return save_rgba(arr, VFX_DIR / "vfx_soft_glow.png")


def bake_sparkle_4pt() -> Image.Image:
    """Crisp painterly 4-point diamond star glint with soft warm golden aura."""
    S = 96
    c = (S - 1) * 0.5
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    dx = np.abs(xx - c) / c
    dy = np.abs(yy - c) / c
    r = np.sqrt(dx * dx + dy * dy)

    # Sharp graceful 4-point star cross: hyperbola distance |x|^0.55 + |y|^0.55
    star_dist = (dx ** 0.58) + (dy ** 0.58)
    star_shape = np.exp(-(star_dist / 0.56) ** 2.6)
    center_glow = np.exp(-(r / 0.34) ** 2) * 0.78
    alpha = np.clip(np.maximum(star_shape, center_glow * 0.72), 0.0, 1.0)
    edge = np.clip((0.96 - r) / 0.14, 0.0, 1.0)
    alpha *= edge

    t = np.clip(star_shape * 1.25, 0.0, 1.0)
    arr = np.zeros((S, S, 4), dtype=np.float32)
    arr[:, :, 0] = 255.0
    arr[:, :, 1] = 238.0 + 17.0 * t
    arr[:, :, 2] = 152.0 + 103.0 * (t ** 1.2)
    arr[:, :, 3] = alpha * 255.0
    return save_rgba(arr, VFX_DIR / "vfx_sparkle_4pt.png")


def main():
    sb = bake_match_starburst()
    sg = bake_soft_glow()
    sp = bake_sparkle_4pt()

    # Visual QA strip over both turquoise tile & cream tile
    qa = Image.new("RGB", (768, 280), (168, 212, 210))
    dr = ImageDraw.Draw(qa)
    dr.rectangle([0, 0, 768, 140], fill=(244, 234, 214))
    for i, (name, im) in enumerate([("vfx_match_starburst", sb), ("vfx_soft_glow", sg), ("vfx_sparkle_4pt", sp)]):
        x0 = i * 256
        thumb = im.copy()
        thumb.thumbnail((210, 210), Image.LANCZOS)
        qa.paste(thumb, (x0 + (256 - thumb.width) // 2, (256 - thumb.height) // 2), thumb)
        dr.text((x0 + 14, 256), name, fill=(24, 52, 62))
    qa.save(WIP / "qa_juice_vfx.jpg", quality=92)
    print(f"[QA] Saved {WIP / 'qa_juice_vfx.jpg'}")


if __name__ == "__main__":
    main()
