"""
Blender 5.2.1 LTS Stroke-Perfect 3D Glossy Enamel Title Logo Baker for 《彩珠五连》 (v2 Crisp).
"""
import math
import os
import bpy
from mathutils import Euler

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_PATH = os.path.join(PROJECT_ROOT, "docs", "art_wip", "blender_ui_themes", "logo_cz5_3d.png")
FONT_PATH = "/tmp/rhr/ResourceHanRoundedCN-Heavy.ttf"


def set_bsdf(bsdf, names, val):
    for n in names:
        if n in bsdf.inputs:
            bsdf.inputs[n].default_value = val
            return


def make_mat(name, col, roughness=0.18, metallic=0.0, coat=0.85):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*col, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    set_bsdf(bsdf, ["Sheen Weight", "Sheen"], 0.0)
    set_bsdf(bsdf, ["Coat Weight", "Clearcoat"], coat)
    set_bsdf(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.04)
    return mat


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            if d.type == "METAL":
                d.use = True
                scene.cycles.device = "GPU"
    except Exception:
        scene.cycles.device = "CPU"

    scene.cycles.samples = 64
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 384
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = -0.10
    scene.view_settings.gamma = 1.06

    world = bpy.data.worlds.new("W")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.86, 0.92, 1.0, 1.0)
    bg.inputs["Strength"].default_value = 0.32

    def add_light(name, loc, rot_deg, energy, size, col):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.energy = energy; ld.size = size; ld.color = col; ld.shape = "DISK"
        lo = bpy.data.objects.new(name=name, object_data=ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)

    add_light("Key", (-2.8, -2.0, 5.4), (20, -24, 15), 240.0, 2.4, (1.0, 0.96, 0.88))
    add_light("Fill", (3.2, -1.8, 3.0), (38, 28, -22), 75.0, 3.6, (0.82, 0.92, 1.0))
    add_light("Rim", (0.0, 2.8, 4.2), (-30, 0, 180), 120.0, 3.2, (1.0, 0.98, 0.94))

    cd = bpy.data.cameras.new("Cam")
    cd.type = "ORTHO"
    cd.ortho_scale = 5.35
    co = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(co)
    co.location = (0.0, -0.55, 6.2)
    co.rotation_euler = (math.radians(5.0), 0.0, 0.0)
    scene.camera = co

    vfont = bpy.data.fonts.load(FONT_PATH)

    # Tightly nestled playful bouncy arc — all 4 characters join seamlessly into ONE unified 3D plaque!
    chars = [
        ("彩", -1.24,  0.00,  3.5, (1.00, 0.64, 0.01)),
        ("珠", -0.41,  0.06, -2.0, (0.95, 0.14, 0.16)),
        ("五",  0.41,  0.06,  2.0, (0.06, 0.50, 0.98)),
        ("连",  1.24,  0.00, -3.5, (1.00, 0.66, 0.02)),
    ]

    mat_teal_inner = make_mat("DeepTealInner", (0.04, 0.24, 0.34), roughness=0.22, coat=0.55)
    mat_cream_rim  = make_mat("CreamRim",      (0.99, 0.94, 0.80), roughness=0.24, coat=0.40)
    mat_teal_outer = make_mat("DeepTealOuter", (0.03, 0.18, 0.26), roughness=0.22, coat=0.50)

    def make_glyph(ch, x, y, z_off, rot_deg, extrude, bevel_depth, offset_val, mat, tag):
        tdata = bpy.data.curves.new(name=f"{tag}_{ch}", type="FONT")
        tdata.body = ch
        tdata.font = vfont
        tdata.size = 1.38
        tdata.align_x = "CENTER"
        tdata.align_y = "CENTER"
        tdata.extrude = extrude
        tdata.bevel_depth = bevel_depth
        tdata.bevel_resolution = 4
        tdata.offset = offset_val
        tobj = bpy.data.objects.new(f"{tag}_{ch}", tdata)
        scene.collection.objects.link(tobj)
        tobj.location = (x, y, z_off)
        tobj.rotation_euler = Euler((0.0, 0.0, math.radians(rot_deg)), "XYZ")
        tobj.data.materials.append(mat)
        return tobj

    for ch, x, y, rot_d, col_front in chars:
        m_front = make_mat(f"Enamel_{ch}", col_front, roughness=0.14, coat=1.0)
        # 1. Crisp, zero-bloat glossy 3D enamel front strokes (100% accurate Simplified Chinese!)
        make_glyph(ch, x, y, 0.24, rot_d, extrude=0.075, bevel_depth=0.017, offset_val=0.0, mat=m_front, tag="Front")
        # 2. Tight dark deep-teal stroke outline directly cradling the letters (high contrast!)
        make_glyph(ch, x, y, 0.10, rot_d, extrude=0.075, bevel_depth=0.020, offset_val=0.085, mat=mat_teal_inner, tag="TealIn")
        # 3. Thin crisp warm-cream border highlight joining all 4 letters into 1 plaque!
        make_glyph(ch, x, y, -0.02, rot_d, extrude=0.075, bevel_depth=0.022, offset_val=0.145, mat=mat_cream_rim, tag="Cream")
        # 4. Chunky deep-teal extruded 3D bottom lip shifted down (-0.085 Y)
        make_glyph(ch, x, y - 0.085, -0.15, rot_d, extrude=0.12, bevel_depth=0.028, offset_val=0.185, mat=mat_teal_outer, tag="Lip")

    # 3 glossy 3D mini marble accents nestled directly ON the plaque rim
    accents = [
        (-0.84, -0.50, 0.22, 0.13, (0.12, 0.78, 0.22)),
        ( 0.84,  0.50, 0.22, 0.13, (0.96, 0.20, 0.24)),
        ( 0.84, -0.50, 0.22, 0.12, (1.00, 0.56, 0.04)),
    ]
    for idx, (ax, ay, az, ar, acol) in enumerate(accents):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=36, ring_count=20, radius=ar, location=(ax, ay, az))
        orb = bpy.context.active_object
        for p in orb.data.polygons: p.use_smooth = True
        orb.data.materials.append(make_mat(f"Accent_{idx}", acol, roughness=0.08, coat=1.0))

    scene.render.filepath = OUT_PATH
    bpy.ops.render.render(write_still=True)
    print("[bake_logo_3d v2] Saved ->", OUT_PATH)


if __name__ == "__main__":
    main()
