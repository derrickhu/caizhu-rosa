"""
Build subsetted free-commercial SIL OFL rounded Chinese fonts for 《彩珠五连》:
  - minigame/subpkg_assets/fonts/UiFontHeavy.ttf  (titles, CTA buttons, HUD numbers, badges)
  - minigame/subpkg_assets/fonts/UiFontMedium.ttf (descriptions, modal hints, secondary labels)

Also extracts all 8 sculpted 3D UI icons with anti-halo exterior flood-fill + color decontamination,
slices the 8 Harbor 3D reference images for Colab Batch B, and builds QA boards!
"""
from __future__ import annotations

import os
import re
from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw
from fontTools import subset
from fontTools.ttLib import TTFont

PROJECT_ROOT = Path(__file__).resolve().parents[1]
BRAIN_DIR = Path("/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9")
FONT_SRC_HEAVY = Path("/tmp/rhr/ResourceHanRoundedCN-Heavy.ttf")
FONT_SRC_MEDIUM = Path("/tmp/rhr/ResourceHanRoundedCN-Medium.ttf")
OUT_FONT_DIR = PROJECT_ROOT / "minigame" / "subpkg_assets" / "fonts"

EXTRA_CHARS = (
    "0123456789"
    "abcdefghijklmnopqrstuvwxyz"
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    " .,:;!?+-*/%()[]{}<>=_'\"#&@~|\\^$"
    "：，。！？、；「」『』（）【】《》—…·•×÷＋－±％✓✔★☆♪♡♥▶►●○◆◇▲△"
    "彩珠五连开始闯关经典模式每日巅峰赛排行榜皮肤设置福利主题场景珠子切换已装扮未解锁"
    "免费看广告激励视频解锁立即使用返回主页继续游戏重新开始退出确认取消确定提示跳过"
    "得分最高目标剩余步数下回合连击消除通关成功失败复活再试一次下一关选择关卡"
    "第关章晴空海港阳光潮玩台橡木桌游馆盲盒萌趣球双层琉璃核海港变形物"
    "红黄蓝绿紫橙青绯琥珀翡翠钴罗兰活力冰"
    "小怪兽小黄鸭小企鹅小恐龙小幽灵小柴犬小海豹万能彩虹球"
    "救生圈指南针海浪浮球贝壳海星船舵船锚木船"
    "吸色磁铁十字清障木锤彩虹星弹炸弹定时雷木箱冰壳锁链"
    "音效背景音乐震动开关好友榜总榜我的排名未上榜授权头像昵称"
    "加载中正在加载抵制不良游戏拒绝盗版游戏注意自我保护谨防受骗上当适度游戏益脑沉迷游戏伤身合理安排时间享受健康生活"
    "今日同种子挑战刷新记录新纪录奖励领取签到分享邀请好友"
    "五连消除六七八九十太棒了超神天降连消完美爆棚!"
    "糖果火箭合成横扫双倍金砖盲盒惊喜逢五宝箱连胜棋盘已满续命狂热清障吸除爆破引爆"
    "已通新机制登场挑战拆砸告礼"
    "扭蛋币图鉴馆星尘典藏稀有精致称号潮玩新星收藏家馆长传奇大满贯观影福袋款抽差满送头衔狂热空投支援连胜保住赠送万能球巅峰赛连签日循环换下回合冠军亚军季军访客暂停止"
)


def collect_project_chars() -> str:
    chars = set(EXTRA_CHARS)
    src_dir = PROJECT_ROOT / "src"
    for p in src_dir.rglob("*.ts"):
        txt = p.read_text(encoding="utf-8", errors="ignore")
        for ch in txt:
            if ord(ch) > 0x7F or ch.isascii():
                if ch.isprintable() and ch != "\t":
                    chars.add(ch)
    return "".join(sorted(chars))


def build_subset_font(src: Path, dst: Path, text: str, family: str) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    font = TTFont(str(src))
    opts = subset.Options()
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    opts.hinting = False
    subsetter = subset.Subsetter(options=opts)
    subsetter.populate(text=text)
    subsetter.subset(font)

    ps = family.replace(" ", "")
    for rec in font["name"].names:
        if rec.nameID in (1, 4, 16, 21):
            rec.string = family
        elif rec.nameID in (3, 6, 20):
            rec.string = ps
        elif rec.nameID in (2, 17, 22):
            rec.string = "Regular"

    font.save(str(dst))
    kb = dst.stat().st_size / 1024
    print(f"[font] Built {dst.name} ({len(text)} chars, {kb:.1f} KB, family={family})")


def exterior_white_cutout(im: Image.Image, thresh: int = 238, sat_max: int = 24) -> Image.Image:
    """Protect all bright cream/white interior pixels; flood-fill pure-white exterior only + anti-halo fringe cleanup."""
    rgba = im.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    visited = [[False] * w for _ in range(h)]
    bg = [[False] * w for _ in range(h)]
    q = deque()

    def is_bg_pixel(r: int, g: int, b: int) -> bool:
        lum = (r * 299 + g * 587 + b * 114) // 1000
        sat = max(r, g, b) - min(r, g, b)
        return lum >= thresh and sat <= sat_max

    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _ = px[x, y]
            if is_bg_pixel(r, g, b):
                visited[y][x] = True
                bg[y][x] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not visited[y][x]:
                r, g, b, _ = px[x, y]
                if is_bg_pixel(r, g, b):
                    visited[y][x] = True
                    bg[y][x] = True
                    q.append((x, y))

    while q:
        x, y = q.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                r, g, b, _ = px[nx, ny]
                if is_bg_pixel(r, g, b):
                    visited[ny][nx] = True
                    bg[ny][nx] = True
                    q.append((nx, ny))

    # Zero out exterior background + decontaminate 1px anti-aliased fringe against white
    for y in range(h):
        for x in range(w):
            if bg[y][x]:
                px[x, y] = (0, 0, 0, 0)
            else:
                # Check if touching exterior bg
                touches = False
                for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if 0 <= nx < w and 0 <= ny < h and bg[ny][nx]:
                        touches = True
                        break
                if touches:
                    r, g, b, _ = px[x, y]
                    lum = (r * 299 + g * 587 + b * 114) / 1000.0
                    if lum > 205:
                        alpha = max(0.0, min(1.0, (248.0 - lum) / 48.0))
                        if alpha < 0.08:
                            px[x, y] = (0, 0, 0, 0)
                        else:
                            # Color decontamination against pure white
                            nr = int(max(0, min(255, (r - (1.0 - alpha) * 255.0) / alpha)))
                            ng = int(max(0, min(255, (g - (1.0 - alpha) * 255.0) / alpha)))
                            nb = int(max(0, min(255, (b - (1.0 - alpha) * 255.0) / alpha)))
                            px[x, y] = (nr, ng, nb, int(alpha * 255))

    # Trim transparent margin + center square
    bbox = rgba.getbbox()
    if bbox:
        rgba = rgba.crop(bbox)
    return rgba


def extract_8_ui_icons():
    src = BRAIN_DIR / "casual_ui_icon_sheet_2x4_1797264646177.jpg"
    im = Image.open(src).convert("RGB")
    w, h = im.size
    cw, ch = w // 4, h // 2
    names = [
        "icon_trophy", "icon_skin_gacha", "icon_daily_watch", "icon_gift",
        "icon_settings", "icon_back", "icon_audio", "icon_video_ad",
    ]
    out_dir = PROJECT_ROOT / "docs" / "art_wip" / "ui_icons"
    out_dir.mkdir(parents=True, exist_ok=True)

    # Dark navy QA board to catch any white halo!
    qa = Image.new("RGB", (4 * 180 + 40, 2 * 180 + 40), (24, 38, 56))
    sheet = Image.new("RGBA", (160 * 8, 160), (0, 0, 0, 0))

    for idx, name in enumerate(names):
        r, c = divmod(idx, 4)
        cell = im.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch))
        cut = exterior_white_cutout(cell, thresh=246, sat_max=14)
        # Fit into 160x160 with 10px margin
        tw, th = cut.size
        sc = min(142.0 / tw, 142.0 / th)
        nw, nh = max(1, int(round(tw * sc))), max(1, int(round(th * sc)))
        res = cut.resize((nw, nh), Image.LANCZOS)
        tile = Image.new("RGBA", (160, 160), (0, 0, 0, 0))
        tile.paste(res, ((160 - nw) // 2, (160 - nh) // 2), res)
        tile.save(out_dir / f"{name}.png", "PNG", optimize=True)
        sheet.paste(tile, (idx * 160, 0), tile)
        qa.paste(tile, (20 + c * 180 + 10, 20 + r * 180 + 10), tile)

    sheet.save(out_dir / "icons_3d_sheet.png", "PNG", optimize=True)
    qa.save(PROJECT_ROOT / "docs" / "art_wip" / "qa_ui_icons_dark.jpg", "JPEG", quality=92)
    print(f"[icons] Extracted 8 sculpted 3D icons -> {out_dir}")


def slice_harbor_colab_inputs():
    out_dir = PROJECT_ROOT / "docs" / "art_wip" / "colab_inputs_harbor"
    out_dir.mkdir(parents=True, exist_ok=True)
    s_a = Image.open(BRAIN_DIR / "harbor_collectible_orbs_2x2_v2_1797264723255.jpg").convert("RGB")
    s_b = Image.open(BRAIN_DIR / "coastal_harbor_pieces_grid_v2_1797264732514.jpg").convert("RGB")

    def q4(im):
        w, h = im.size
        mx, my = w // 2, h // 2
        return [im.crop((0, 0, mx, my)), im.crop((mx, 0, w, my)), im.crop((0, my, mx, h)), im.crop((mx, my, w, h))]

    items = [
        ("15_harbor_0_red_buoy", q4(s_a)[0]),
        ("16_harbor_1_yellow_compass", q4(s_a)[1]),
        ("17_harbor_2_blue_float", q4(s_a)[2]),
        ("18_harbor_3_green_shell", q4(s_a)[3]),
        ("19_harbor_4_purple_starfish", q4(s_b)[0]),
        ("20_harbor_5_orange_helm", q4(s_b)[1]),
        ("21_harbor_6_cyan_anchor", q4(s_b)[2]),
        ("22_harbor_preview_boat", q4(s_b)[3]),
    ]
    for slug, crop in items:
        # Fast Pillow bbox trim via inverted threshold
        gray = crop.convert("L")
        mask = gray.point(lambda p: 255 if p < 245 else 0)
        bbox = mask.getbbox()
        if bbox:
            x0, y0, x1, y1 = bbox
            crop = crop.crop((max(0, x0 - 8), max(0, y0 - 8), min(crop.width, x1 + 8), min(crop.height, y1 + 8)))
        cw, ch = crop.size
        sc = min(798.0 / cw, 798.0 / ch)
        nw, nh = max(1, int(round(cw * sc))), max(1, int(round(ch * sc)))
        canvas = Image.new("RGB", (1024, 1024), (255, 255, 255))
        canvas.paste(crop.resize((nw, nh), Image.LANCZOS), ((1024 - nw) // 2, (1024 - nh) // 2))
        canvas.save(out_dir / f"{slug}.png", "PNG", optimize=True)
    print(f"[harbor] Sliced 8 Harbor 3D Colab inputs -> {out_dir}")


if __name__ == "__main__":
    import sys
    chars = collect_project_chars()
    build_subset_font(FONT_SRC_HEAVY, OUT_FONT_DIR / "UiFontHeavy.ttf", chars, "CaizhuRoundedHeavy")
    build_subset_font(FONT_SRC_MEDIUM, OUT_FONT_DIR / "UiFontMedium.ttf", chars, "CaizhuRoundedMedium")
    if "--fonts-only" not in sys.argv:
        extract_8_ui_icons()
        slice_harbor_colab_inputs()
