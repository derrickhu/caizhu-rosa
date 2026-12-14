"""
Slice the 5 approved 3D studio reference sheets into 14 crisp individual 1024x1024 PNGs
ready for Colab Hunyuan3D-2 batch modeling, plus generate:
  1. docs/art_wip/preview_colab_14_refs.jpg   (visual contact sheet of all 14 Colab inputs)
  2. docs/art_wip/preview_blender_local.jpg   (visual QA contact sheet of all Blender 5.2 local bakes)
  3. docs/art_wip/blender_procedural/crystal_core_sheet.png (1344x192 packed 7-color crystal orb sheet)
  4. docs/art_wip/blender_procedural/contact_shadow.png     (192x192 soft elliptical Contact AO shadow)
"""

import os
from PIL import Image, ImageDraw, ImageFont

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BRAIN_DIR = "/Users/rosa/.gemini/antigravity/brain/d431468d-ed2b-4313-be95-3af57d207de9"
COLAB_IN_DIR = os.path.join(PROJECT_ROOT, "docs", "art_wip", "colab_inputs")
BLENDER_DIR = os.path.join(PROJECT_ROOT, "docs", "art_wip", "blender_procedural")
os.makedirs(COLAB_IN_DIR, exist_ok=True)
os.makedirs(BLENDER_DIR, exist_ok=True)


def center_pad_white(img: Image.Image, out_size: int = 1024, fill_ratio: float = 0.78) -> Image.Image:
    """Trim pure-white outer margin, then cleanly center on pure #FFFFFF square for Hunyuan3D-2."""
    rgb = img.convert("RGB")
    px = rgb.load()
    w, h = rgb.size
    min_x, min_y, max_x, max_y = w, h, 0, 0
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            if r < 246 or g < 246 or b < 246:
                if x < min_x: min_x = x
                if y < min_y: min_y = y
                if x > max_x: max_x = x
                if y > max_y: max_y = y
    if max_x <= min_x or max_y <= min_y:
        return rgb.resize((out_size, out_size), Image.LANCZOS)

    pad = 8
    crop = rgb.crop((
        max(0, min_x - pad),
        max(0, min_y - pad),
        min(w, max_x + pad + 1),
        min(h, max_y + pad + 1),
    ))
    cw, ch = crop.size
    target = int(out_size * fill_ratio)
    scale = min(target / cw, target / ch)
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.LANCZOS)

    canvas = Image.new("RGB", (out_size, out_size), (255, 255, 255))
    canvas.paste(resized, ((out_size - nw) // 2, (out_size - nh) // 2))
    return canvas


def slice_2x2(path: str):
    im = Image.open(path).convert("RGB")
    w, h = im.size
    mx, my = w // 2, h // 2
    return [
        im.crop((0, 0, mx, my)),
        im.crop((mx, 0, w, my)),
        im.crop((0, my, mx, h)),
        im.crop((mx, my, w, h)),
    ]


def build_colab_inputs():
    shiba_src = os.path.join(BRAIN_DIR, "shiba_mascot_front_3d_ref_1797261902505.jpg")
    set_a_src = os.path.join(BRAIN_DIR, "toy_orbs_2x2_grid_v2_1797261940330.jpg")
    set_b_src = os.path.join(BRAIN_DIR, "toy_orb_pieces_grid_2_1797261893752.jpg")
    props_src = os.path.join(BRAIN_DIR, "powerup_bomb_props_2x2_sheet_v2_1797261917485.jpg")
    timer_src = os.path.join(BRAIN_DIR, "timer_bomb_orb_front_1797261892497.jpg")

    set_a = slice_2x2(set_a_src)
    set_b = slice_2x2(set_b_src)
    props = slice_2x2(props_src)

    items = [
        ("01_mascot_shiba", Image.open(shiba_src), "柴犬掌柜"),
        ("02_blindbox_0_red_monster", set_a[0], "0红·小怪兽"),
        ("03_blindbox_1_yellow_duck", set_a[1], "1黄·小黄鸭"),
        ("04_blindbox_2_blue_penguin", set_a[2], "2蓝·小企鹅"),
        ("05_blindbox_3_green_dino", set_a[3], "3绿·小恐龙"),
        ("06_blindbox_4_purple_ghost", set_b[0], "4紫·小幽灵"),
        ("07_blindbox_5_orange_shiba", set_b[1], "5橙·小柴犬"),
        ("08_blindbox_6_cyan_seal", set_b[2], "6青·小海豹"),
        ("09_special_wild_rainbow", set_b[3], "万能彩虹球"),
        ("10_prop_magnet", props[0], "道具·吸色磁铁"),
        ("11_prop_mallet", props[1], "道具·十字木锤"),
        ("12_prop_rainbow_bomb", props[2], "道具·彩虹星弹"),
        ("13_special_bomb", props[3], "特殊·星纹炸弹"),
        ("14_special_timer_bomb", Image.open(timer_src), "特殊·机械定时雷"),
    ]

    saved = []
    for slug, raw_im, label in items:
        clean = center_pad_white(raw_im, 1024, 0.78)
        out_p = os.path.join(COLAB_IN_DIR, f"{slug}.png")
        clean.save(out_p, "PNG", optimize=True)
        saved.append((out_p, slug, label))

    # Build clean 2x7 contact sheet for visual review
    cols, rows = 7, 2
    tile = 260
    pad = 16
    lbl_h = 34
    W = cols * (tile + pad) + pad
    H = rows * (tile + lbl_h + pad) + pad + 56
    sheet = Image.new("RGB", (W, H), (242, 245, 248))
    draw = ImageDraw.Draw(sheet)

    font_path = "/System/Library/Fonts/STHeiti Medium.ttc"
    try:
        font_title = ImageFont.truetype(font_path, 26)
        font_lbl = ImageFont.truetype(font_path, 18)
    except Exception:
        font_title = ImageFont.load_default()
        font_lbl = ImageFont.load_default()

    draw.text((pad, 14), "Colab Hunyuan3D-2 批跑定妆清单（共 14 件 3D 模型）", fill=(32, 48, 66), font=font_title)

    for idx, (p, slug, label) in enumerate(saved):
        r, c = divmod(idx, cols)
        x = pad + c * (tile + pad)
        y = 56 + pad + r * (tile + lbl_h + pad)
        card = Image.open(p).resize((tile, tile), Image.LANCZOS)
        sheet.paste(card, (x, y))
        draw.rectangle([x, y, x + tile - 1, y + tile - 1], outline=(210, 220, 230), width=2)
        draw.text((x + 6, y + tile + 6), f"{idx+1:02d}. {label}", fill=(40, 56, 74), font=font_lbl)

    preview_path = os.path.join(PROJECT_ROOT, "docs", "art_wip", "preview_colab_14_refs.jpg")
    sheet.save(preview_path, "JPEG", quality=92)
    # Also copy into artifact dir for easy embedding
    sheet.save(os.path.join(BRAIN_DIR, "preview_colab_14_refs.jpg"), "JPEG", quality=92)
    print(f"[prepare_colab_inputs] Saved {len(saved)} Colab inputs + preview: {preview_path}")


def pack_blender_outputs():
    """Pack 7 crystal orbs into 1344x192 sheet, generate soft Contact AO shadow, and build QA sheet."""
    orbs = [
        "crystal_orb_0_red.png",
        "crystal_orb_1_yellow.png",
        "crystal_orb_2_blue.png",
        "crystal_orb_3_green.png",
        "crystal_orb_4_purple.png",
        "crystal_orb_5_orange.png",
        "crystal_orb_6_cyan.png",
    ]
    sheet = Image.new("RGBA", (192 * 7, 192), (0, 0, 0, 0))
    for i, name in enumerate(orbs):
        im = Image.open(os.path.join(BLENDER_DIR, name)).convert("RGBA")
        sheet.paste(im, (i * 192, 0))
    sheet_path = os.path.join(BLENDER_DIR, "crystal_core_sheet.png")
    sheet.save(sheet_path, "PNG", optimize=True)

    # Generate clean procedural elliptical Contact AO shadow (192x192 RGBA)
    import math
    sh = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
    spx = sh.load()
    cx, cy = 96.0, 128.0
    rx, ry = 70.0, 34.0
    for y in range(192):
        for x in range(192):
            dx = (x - cx) / rx
            dy = (y - cy) / ry
            d = math.sqrt(dx * dx + dy * dy)
            if d < 1.0:
                # Warm dark ambient occlusion falloff (self-hue dark teal-slate, never dead grey)
                a = int(round(135 * ((1.0 - d) ** 1.75)))
                spx[x, y] = (24, 38, 48, a)
    sh.save(os.path.join(BLENDER_DIR, "contact_shadow.png"), "PNG", optimize=True)

    # Build a rich composite QA board on the Direction 2 teal-tile backdrop so we inspect real contrast!
    W, H = 1480, 920
    qa = Image.new("RGB", (W, H), (118, 182, 184))  # Calm Tail Team teal tabletop
    draw = ImageDraw.Draw(qa)
    font_path = "/System/Library/Fonts/STHeiti Medium.ttc"
    try:
        ft = ImageFont.truetype(font_path, 26)
        fl = ImageFont.truetype(font_path, 19)
    except Exception:
        ft = ImageFont.load_default()
        fl = ImageFont.load_default()

    draw.text((28, 20), "本地 Blender 5.2.1 首批直出 3D 资产 QA（琉璃核7色珠 + 棋盘套件 + 吐珠管 + 底座 + 特殊块）", fill=(255, 252, 240), font=ft)

    # Row 1: 7 Crystal Core Orbs seated on alternating recessed ceramic cells with Contact AO shadow!
    cell_l = Image.open(os.path.join(BLENDER_DIR, "cell_light_toyshop.png")).convert("RGBA").resize((180, 180), Image.LANCZOS)
    cell_t = Image.open(os.path.join(BLENDER_DIR, "cell_tint_toyshop.png")).convert("RGBA").resize((180, 180), Image.LANCZOS)
    ao = sh.resize((164, 164), Image.LANCZOS)

    draw.text((28, 72), "1. 珠子套 2：双层晶透琉璃核（7色，实贴于微凹双色格 + Contact AO 影）", fill=(255, 248, 224), font=fl)
    for i, name in enumerate(orbs):
        x = 28 + i * 202
        y = 108
        qa.paste(cell_l if i % 2 == 0 else cell_t, (x, y), cell_l if i % 2 == 0 else cell_t)
        qa.paste(ao, (x + 8, y + 18), ao)
        orb = Image.open(os.path.join(BLENDER_DIR, name)).convert("RGBA").resize((156, 156), Image.LANCZOS)
        qa.paste(orb, (x + 12, y + 8), orb)

    # Row 2: Board Frame + Gacha Tube (composited with 3 real crystal orbs inside!) + HUD Plaque + Pedestal + 3 Specials
    draw.text((28, 326), "2. 方向 2 棋盘实木框 / 复古玻璃吐珠管（内嵌实珠）/ HUD奶油铭牌 / 道具陶瓷底座 / 3D木箱·冰壳·锁链", fill=(255, 248, 224), font=fl)

    # Mini 3x3 board composite inside board_frame_toyshop
    bf = Image.open(os.path.join(BLENDER_DIR, "board_frame_toyshop.png")).convert("RGBA").resize((360, 360), Image.LANCZOS)
    qa.paste(bf, (28, 370), bf)
    c_sm_l = cell_l.resize((92, 92), Image.LANCZOS)
    c_sm_t = cell_t.resize((92, 92), Image.LANCZOS)
    ao_sm = sh.resize((84, 84), Image.LANCZOS)
    sample_idx = [0, 1, 2, 3, 4, 5, 6, 0, 1]
    for r in range(3):
        for c in range(3):
            cx_p = 28 + 42 + c * 92
            cy_p = 370 + 42 + r * 92
            tile = c_sm_l if (r + c) % 2 == 0 else c_sm_t
            qa.paste(tile, (cx_p, cy_p), tile)
            if (r + c) % 2 == 0:
                qa.paste(ao_sm, (cx_p + 4, cy_p + 9), ao_sm)
                o = Image.open(os.path.join(BLENDER_DIR, orbs[sample_idx[r * 3 + c]])).convert("RGBA").resize((80, 80), Image.LANCZOS)
                qa.paste(o, (cx_p + 6, cy_p + 4), o)

    # Gacha tube composited with 3 orbs inside!
    tb = Image.open(os.path.join(BLENDER_DIR, "gacha_tube_back.png")).convert("RGBA").resize((160, 360), Image.LANCZOS)
    tg = Image.open(os.path.join(BLENDER_DIR, "gacha_tube_glass.png")).convert("RGBA").resize((160, 360), Image.LANCZOS)
    tx, ty = 430, 370
    qa.paste(tb, (tx, ty), tb)
    for k, oi in enumerate([1, 2, 3]):
        o = Image.open(os.path.join(BLENDER_DIR, orbs[oi])).convert("RGBA").resize((66, 66), Image.LANCZOS)
        qa.paste(o, (tx + 47, ty + 84 + k * 64), o)
    qa.paste(tg, (tx, ty), tg)

    # HUD plaque + Pedestal
    plaque = Image.open(os.path.join(BLENDER_DIR, "hud_plaque_cream.png")).convert("RGBA")
    qa.paste(plaque, (630, 380), plaque)
    ped = Image.open(os.path.join(BLENDER_DIR, "prop_pedestal_round.png")).convert("RGBA")
    qa.paste(ped, (680, 555), ped)

    # 3 Geometric Specials (with ice & chain composited over a real marble to test transparency!)
    sp_block = Image.open(os.path.join(BLENDER_DIR, "special_block_3d.png")).convert("RGBA").resize((160, 160), Image.LANCZOS)
    sp_ice = Image.open(os.path.join(BLENDER_DIR, "special_frozen_3d.png")).convert("RGBA").resize((164, 164), Image.LANCZOS)
    sp_chain = Image.open(os.path.join(BLENDER_DIR, "special_chain_3d.png")).convert("RGBA").resize((164, 164), Image.LANCZOS)
    o_blue = Image.open(os.path.join(BLENDER_DIR, orbs[2])).convert("RGBA").resize((136, 136), Image.LANCZOS)
    o_red = Image.open(os.path.join(BLENDER_DIR, orbs[0])).convert("RGBA").resize((136, 136), Image.LANCZOS)

    qa.paste(cell_l, (990, 410), cell_l)
    qa.paste(sp_block, (1000, 418), sp_block)
    draw.text((1030, 600), "3D木箱障碍", fill=(255, 250, 235), font=fl)

    qa.paste(cell_t, (1185, 410), cell_t)
    qa.paste(o_blue, (1207, 430), o_blue)
    qa.paste(sp_ice, (1193, 418), sp_ice)
    draw.text((1225, 600), "3D高透冰壳", fill=(255, 250, 235), font=fl)

    qa.paste(cell_l, (1088, 650), cell_l)
    qa.paste(o_red, (1110, 670), o_red)
    qa.paste(sp_chain, (1096, 658), sp_chain)
    draw.text((1126, 840), "3D金属锁链", fill=(255, 250, 235), font=fl)

    qa_path = os.path.join(PROJECT_ROOT, "docs", "art_wip", "preview_blender_local.jpg")
    qa.save(qa_path, "JPEG", quality=92)
    qa.save(os.path.join(BRAIN_DIR, "preview_blender_local.jpg"), "JPEG", quality=92)
    print(f"[pack_blender_outputs] Packed crystal_core_sheet.png + QA board: {qa_path}")


if __name__ == "__main__":
    build_colab_inputs()
    pack_blender_outputs()
