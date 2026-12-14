"""
Blender 5.2.1 LTS UI Kit, Home Gachapon Machine, & Multi-Theme (Oak + Harbor) Board Baker.

Outputs mathematically symmetric 9-Slice 3D tactile UI assets + Theme 1 Home Gachapon Machine +
Theme 2 (Oak Tabletop) & Theme 3 (Sunny Harbor) board frames, cells, and preview chutes.

Run:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python tools/blender_studio/bake_ui_and_themes.py
"""

import math
import os
import bpy
import bmesh
from mathutils import Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "docs", "art_wip", "blender_ui_themes")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def configure_render(res_x: int, res_y: int, samples: int = 44, exposure: float = 0.08):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        has_gpu = False
        for d in prefs.devices:
            if d.type == "METAL":
                d.use = True
                has_gpu = True
        scene.cycles.device = "GPU" if has_gpu else "CPU"
    except Exception:
        scene.cycles.device = "CPU"

    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = exposure
    scene.view_settings.gamma = 1.04


def setup_lights(world_strength: float = 0.45):
    scene = bpy.context.scene
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.88, 0.94, 1.0, 1.0)
    bg.inputs["Strength"].default_value = world_strength
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    def add_light(name, loc, rot_deg, energy, size, color):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = color
        ld.shape = "DISK"
        lo = bpy.data.objects.new(name=name, object_data=ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)

    add_light("Key_TL", (-3.2, -2.8, 4.8), (38, -28, 35), 240.0, 2.4, (1.0, 0.96, 0.89))
    add_light("Fill_BR", (3.6, -2.2, 2.4), (58, 35, -35), 75.0, 3.6, (0.82, 0.92, 1.0))
    add_light("Rim_Top", (0.2, 3.4, 3.8), (-42, 0, 180), 110.0, 2.2, (1.0, 0.98, 0.94))


def setup_camera(loc, rot_deg, ortho_scale=2.4):
    scene = bpy.context.scene
    cd = bpy.data.cameras.new("StudioCam")
    cd.type = "ORTHO"
    cd.ortho_scale = ortho_scale
    co = bpy.data.objects.new("StudioCam", cd)
    scene.collection.objects.link(co)
    co.location = loc
    co.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    scene.camera = co
    return co


def set_bsdf(bsdf, names, val):
    for n in names:
        if n in bsdf.inputs:
            bsdf.inputs[n].default_value = val
            return


def make_mat(name, col, roughness=0.25, metallic=0.0, coat=0.35, emission=None, em_str=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*col, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    set_bsdf(bsdf, ["Sheen Weight", "Sheen"], 0.0)
    set_bsdf(bsdf, ["Coat Weight", "Clearcoat"], coat)
    set_bsdf(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.05)
    if emission and em_str > 0:
        set_bsdf(bsdf, ["Emission Color", "Emission"], (*emission, 1.0))
        set_bsdf(bsdf, ["Emission Strength"], em_str)
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
    return mat


def make_rounded_box(name, sx, sy, sz, bevel_w=0.08, segments=5, location=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(scale=True)
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = bevel_w
    bev.segments = segments
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def make_pill_prism(name, width, height, depth, bevel_w=0.07, segments=5, location=(0, 0, 0)):
    """Create a true plump stadium-pill shape (semicircular left/right caps, never boxy!) extruded along Z."""
    r = height * 0.5
    half_straight = max(0.01, width * 0.5 - r)
    pts = []
    n_arc = 16
    # Right semicircle (-90° -> +90°)
    for i in range(n_arc + 1):
        a = math.radians(-90.0 + 180.0 * i / n_arc)
        pts.append((half_straight + r * math.cos(a), r * math.sin(a)))
    # Left semicircle (+90° -> +270°)
    for i in range(n_arc + 1):
        a = math.radians(90.0 + 180.0 * i / n_arc)
        pts.append((-half_straight + r * math.cos(a), r * math.sin(a)))

    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    verts = [bm.verts.new((x, y, -depth * 0.5)) for (x, y) in pts]
    face = bm.faces.new(verts)
    bmesh.ops.recalc_face_normals(bm, faces=[face])
    res = bmesh.ops.extrude_face_region(bm, geom=[face])
    top_v = [e for e in res["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=top_v, vec=(0.0, 0.0, depth))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = min(bevel_w, depth * 0.42)
    bev.segments = segments
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def bake_cta_buttons():
    """4 Chunky Tactile 3D Glossy Stadium-Pill Buttons with Warm Ivory-Cream Outer Bezel (384x144 9-Slice)."""
    specs = [
        ("btn_green_9slice.png", (0.12, 0.76, 0.20), (0.04, 0.42, 0.08), (0.99, 0.94, 0.80)),
        ("btn_blue_9slice.png",  (0.08, 0.54, 0.96), (0.02, 0.28, 0.66), (0.99, 0.94, 0.80)),
        ("btn_gold_9slice.png",  (1.00, 0.66, 0.04), (0.76, 0.38, 0.01), (0.99, 0.95, 0.84)),
        ("btn_coral_9slice.png", (0.96, 0.24, 0.22), (0.62, 0.08, 0.10), (0.99, 0.94, 0.80)),
    ]
    for fname, top_col, lip_col, bezel_col in specs:
        clear_scene()
        configure_render(384, 144, samples=48, exposure=0.02)
        setup_lights(0.40)
        setup_camera((0.0, -0.50, 5.2), (5.5, 0.0, 0.0), ortho_scale=3.68)

        # Warm ivory-cream chunky outer stadium bezel rim
        bezel = make_pill_prism("Bezel", 3.46, 1.20, 0.26, bevel_w=0.09, segments=6, location=(0, 0, -0.08))
        bezel.data.materials.append(make_mat("BezelCream", bezel_col, roughness=0.28, coat=0.35))

        # Deep darker 3D button bottom lip cushion
        lip = make_pill_prism("Lip", 3.22, 0.98, 0.26, bevel_w=0.09, segments=6, location=(0, -0.04, 0.04))
        lip.data.materials.append(make_mat("BtnLip", lip_col, roughness=0.22, coat=0.55))

        # Plump glossy jelly top push-surface
        face = make_pill_prism("Face", 3.16, 0.90, 0.20, bevel_w=0.085, segments=6, location=(0, 0.02, 0.15))
        face.data.materials.append(make_mat("BtnFace", top_col, roughness=0.11, coat=1.0))

        # Top-edge juicy glossy highlight reflector card (casts bright jelly gloss along TOP rim!)
        bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0.0, 1.15, 2.35))
        card = bpy.context.active_object
        card.scale = (2.6, 0.24, 1.0)
        card.rotation_euler = Euler((math.radians(-22), 0, 0), "XYZ")
        card.data.materials.append(make_mat("SpecCard", (1, 1, 1), roughness=1.0, coat=0.0, emission=(1, 1, 1), em_str=5.5))
        card.visible_camera = False

        bpy.context.scene.render.filepath = os.path.join(OUT_DIR, fname)
        bpy.ops.render.render(write_still=True)


def bake_modal_kit():
    """Unified Warm-Wood & Cream Ceramic 9-Slice Modal Panel + Header Ribbons + 3D Stars + Level Nodes."""
    # 1. Modal Panel (512x512 9-Slice)
    clear_scene()
    configure_render(512, 512, samples=44, exposure=0.12)
    setup_lights(0.48)
    setup_camera((0.0, 0.0, 6.0), (0.0, 0.0, 0.0), ortho_scale=2.36)

    outer = make_rounded_box("ModalOuter", 2.16, 2.16, 0.26, bevel_w=0.18, segments=7, location=(0, 0, -0.04))
    outer.data.materials.append(make_mat("ModalWood", (0.86, 0.58, 0.24), roughness=0.30, coat=0.40))

    mid = make_rounded_box("ModalTealTrim", 2.00, 2.00, 0.22, bevel_w=0.14, segments=6, location=(0, 0, 0.03))
    mid.data.materials.append(make_mat("ModalTrim", (0.18, 0.68, 0.68), roughness=0.24, coat=0.50))

    inner = make_rounded_box("ModalCream", 1.88, 1.88, 0.16, bevel_w=0.11, segments=5, location=(0, 0, 0.10))
    inner.data.materials.append(make_mat("ModalCream", (0.99, 0.96, 0.89), roughness=0.30, coat=0.22))

    bpy.context.scene.render.filepath = os.path.join(OUT_DIR, "panel_cream_9slice.png")
    bpy.ops.render.render(write_still=True)

    # 2. Header Ribbons (True stadium pills in Teal & Gold, 384x112 9-Slice)
    for fname, col, rim in [
        ("ribbon_teal_9slice.png", (0.10, 0.62, 0.66), (0.99, 0.94, 0.82)),
        ("ribbon_gold_9slice.png", (0.98, 0.64, 0.06), (0.99, 0.95, 0.84)),
    ]:
        clear_scene()
        configure_render(384, 112, samples=44, exposure=0.04)
        setup_lights(0.44)
        setup_camera((0.0, -0.35, 5.2), (4.0, 0.0, 0.0), ortho_scale=3.68)

        b = make_pill_prism("RibRim", 3.46, 0.94, 0.22, bevel_w=0.08, segments=6, location=(0, 0, -0.04))
        b.data.materials.append(make_mat("RRim", rim, roughness=0.28, coat=0.32))
        f = make_pill_prism("RibFace", 3.24, 0.74, 0.18, bevel_w=0.07, segments=6, location=(0, 0, 0.09))
        f.data.materials.append(make_mat("RFace", col, roughness=0.14, coat=0.80))

        bpy.context.scene.render.filepath = os.path.join(OUT_DIR, fname)
        bpy.ops.render.render(write_still=True)

    # 3. 3D Gold & Empty Stars (160x160)
    for fname, col, rough, met in [
        ("star_3d_gold.png",  (1.00, 0.76, 0.08), 0.18, 0.45),
        ("star_3d_empty.png", (0.76, 0.72, 0.66), 0.48, 0.05),
    ]:
        clear_scene()
        configure_render(160, 160, samples=44, exposure=0.08)
        setup_lights(0.48)
        setup_camera((0.0, -0.8, 5.0), (9.0, 0.0, 0.0), ortho_scale=2.25)

        mesh = bpy.data.meshes.new("Star3D")
        bm = bmesh.new()
        pts = []
        for i in range(10):
            a = math.radians(90 + i * 36)
            r = 0.96 if i % 2 == 0 else 0.46
            pts.append(bm.verts.new((r * math.cos(a), r * math.sin(a), 0.0)))
        v_top = bm.verts.new((0.0, 0.0, 0.34))
        v_bot = bm.verts.new((0.0, 0.0, -0.22))
        for i in range(10):
            p1, p2 = pts[i], pts[(i + 1) % 10]
            bm.faces.new((p1, p2, v_top))
            bm.faces.new((p2, p1, v_bot))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()

        sobj = bpy.data.objects.new("StarObj", mesh)
        bpy.context.scene.collection.objects.link(sobj)
        bev = sobj.modifiers.new("B", "BEVEL")
        bev.width = 0.06
        bev.segments = 3
        sub = sobj.modifiers.new("S", "SUBSURF")
        sub.levels = 1
        sub.render_levels = 1
        for p in sobj.data.polygons: p.use_smooth = True
        sobj.data.materials.append(make_mat("StarM", col, roughness=rough, metallic=met, coat=0.65))

        bpy.context.scene.render.filepath = os.path.join(OUT_DIR, fname)
        bpy.ops.render.render(write_still=True)

    # 4. 3D Circular Level Nodes (Done / Current / Locked, 160x160)
    for fname, face_col, rim_col in [
        ("level_node_done.png",    (0.18, 0.72, 0.68), (0.98, 0.93, 0.80)),
        ("level_node_current.png", (0.98, 0.64, 0.10), (1.00, 0.95, 0.82)),
        ("level_node_locked.png",  (0.72, 0.75, 0.78), (0.90, 0.88, 0.84)),
    ]:
        clear_scene()
        configure_render(160, 160, samples=40, exposure=0.10)
        setup_lights(0.48)
        setup_camera((0.0, -1.2, 5.0), (13.0, 0.0, 0.0), ortho_scale=2.25)

        bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.94, depth=0.30, location=(0, 0, -0.06))
        outer = bpy.context.active_object
        b = outer.modifiers.new("B", "BEVEL"); b.width = 0.09; b.segments = 5
        for p in outer.data.polygons: p.use_smooth = True
        outer.data.materials.append(make_mat("NodeRim", rim_col, roughness=0.28, coat=0.35))

        bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.78, depth=0.20, location=(0, 0, 0.08))
        inner = bpy.context.active_object
        b2 = inner.modifiers.new("B", "BEVEL"); b2.width = 0.07; b2.segments = 5
        for p in inner.data.polygons: p.use_smooth = True
        inner.data.materials.append(make_mat("NodeFace", face_col, roughness=0.16, coat=0.78))

        bpy.context.scene.render.filepath = os.path.join(OUT_DIR, fname)
        bpy.ops.render.render(write_still=True)


def bake_home_gachapon_machine():
    """Theme 1 Home Screen 3D Retro Transparent-Dome Gachapon Dispenser (back + glass front, 440x520)."""
    def build(show_body: bool, show_glass: bool):
        clear_scene()
        configure_render(440, 520, samples=52, exposure=0.08)
        setup_lights(0.46)
        setup_camera((0.0, -6.0, 1.15), (79.0, 0.0, 0.0), ortho_scale=4.35)

        teal = make_mat("GTeal", (0.14, 0.64, 0.66), roughness=0.20, coat=0.65)
        cream = make_mat("GCream", (0.98, 0.94, 0.84), roughness=0.26, coat=0.35)
        chrome = make_mat("GChrome", (0.82, 0.86, 0.90), roughness=0.16, metallic=0.88, coat=0.30)
        dark_chute = make_mat("GDark", (0.14, 0.22, 0.26), roughness=0.55)

        if show_body:
            # Lower cream trapezoid-like rounded cabinet base
            base = make_rounded_box("BaseCabinet", 1.72, 1.56, 1.50, bevel_w=0.18, segments=6, location=(0, 0, -1.05))
            base.data.materials.append(cream)

            # Teal base foot skirt & upper shoulder collar
            foot = make_rounded_box("FootSkirt", 1.92, 1.76, 0.26, bevel_w=0.10, segments=5, location=(0, 0, -1.78))
            foot.data.materials.append(teal)

            collar = make_rounded_box("TopCollar", 1.76, 1.60, 0.24, bevel_w=0.10, segments=5, location=(0, 0, -0.24))
            collar.data.materials.append(teal)

            # Recessed dark dispensing mouth + teal catch tray
            mouth = make_rounded_box("Mouth", 0.56, 0.30, 0.44, bevel_w=0.08, segments=4, location=(0, -0.74, -1.36))
            mouth.data.materials.append(dark_chute)
            tray = make_rounded_box("CatchTray", 0.78, 0.46, 0.14, bevel_w=0.06, segments=4, location=(0, -0.88, -1.66))
            tray.data.materials.append(teal)

            # Front metallic rotary coin dial + handle bar
            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.34, depth=0.12, location=(0, -0.80, -0.76))
            dial = bpy.context.active_object
            dial.rotation_euler = Euler((math.radians(90), 0, 0), "XYZ")
            dial.modifiers.new("B", "BEVEL").width = 0.03
            for p in dial.data.polygons: p.use_smooth = True
            dial.data.materials.append(chrome)

            handle = make_rounded_box("DialHandle", 0.50, 0.14, 0.12, bevel_w=0.04, segments=3, location=(0, -0.88, -0.76))
            handle.rotation_euler = Euler((0, math.radians(-22), 0), "XYZ")
            handle.data.materials.append(teal)

            # Top dome teal lid + finial knob
            bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=0.68, location=(0, 0, 1.78))
            lid = bpy.context.active_object
            lid.scale = (1.0, 1.0, 0.36)
            for p in lid.data.polygons: p.use_smooth = True
            lid.data.materials.append(teal)

            bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.16, location=(0, 0, 2.02))
            knob = bpy.context.active_object
            for p in knob.data.polygons: p.use_smooth = True
            knob.data.materials.append(teal)

            # Soft frosted inner back dome tint behind where live orbs will bob
            bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1.14, location=(0, 0.10, 0.78))
            back_dome = bpy.context.active_object
            for p in back_dome.data.polygons: p.use_smooth = True
            back_dome.data.materials.append(make_mat("BackDome", (0.88, 0.94, 0.96), roughness=0.45, alpha=0.22))

        if show_glass:
            bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=1.18, location=(0, 0, 0.78))
            globe = bpy.context.active_object
            for p in globe.data.polygons: p.use_smooth = True
            mat = bpy.data.materials.new("GlobeGlass")
            nt = mat.node_tree
            nt.nodes.clear()
            out = nt.nodes.new("ShaderNodeOutputMaterial")
            mix_s = nt.nodes.new("ShaderNodeMixShader")
            transp = nt.nodes.new("ShaderNodeBsdfTransparent")
            gloss = nt.nodes.new("ShaderNodeBsdfGlossy")
            gloss.inputs["Color"].default_value = (0.98, 0.99, 1.0, 1.0)
            gloss.inputs["Roughness"].default_value = 0.03
            lw = nt.nodes.new("ShaderNodeLayerWeight")
            lw.inputs["Blend"].default_value = 0.28
            ramp = nt.nodes.new("ShaderNodeValToRGB")
            ramp.color_ramp.elements[0].position = 0.22
            ramp.color_ramp.elements[0].color = (0.02, 0.02, 0.02, 1.0)
            ramp.color_ramp.elements[1].position = 0.88
            ramp.color_ramp.elements[1].color = (0.68, 0.68, 0.68, 1.0)
            nt.links.new(lw.outputs["Fresnel"], ramp.inputs["Fac"])
            nt.links.new(ramp.outputs["Color"], mix_s.inputs["Fac"])
            nt.links.new(transp.outputs["BSDF"], mix_s.inputs[1])
            nt.links.new(gloss.outputs["BSDF"], mix_s.inputs[2])
            nt.links.new(mix_s.outputs["Shader"], out.inputs["Surface"])
            globe.data.materials.append(mat)

    build(True, False)
    bpy.context.scene.render.filepath = os.path.join(OUT_DIR, "home_gacha_back.png")
    bpy.ops.render.render(write_still=True)

    build(False, True)
    bpy.context.scene.render.filepath = os.path.join(OUT_DIR, "home_gacha_glass.png")
    bpy.ops.render.render(write_still=True)


def bake_theme2_oak_and_theme3_harbor_boards():
    """Theme 2 (Oak Tabletop / Champagne Gold) & Theme 3 (Sunny Harbor / Driftwood & Brass) 9-Slice Boards + Cells."""
    theme_frames = [
        # (slug, frame_col, frame_rough, frame_met, bed_col, corner_brass)
        ("oak",    (0.92, 0.84, 0.70), 0.26, 0.25, (0.72, 0.76, 0.80), False),
        ("harbor", (0.66, 0.45, 0.26), 0.42, 0.04, (0.34, 0.48, 0.50), True),
    ]
    for slug, fcol, frough, fmet, bcol, has_brass in theme_frames:
        clear_scene()
        configure_render(512, 512, samples=44, exposure=0.06)
        setup_lights(0.45)
        setup_camera((0.0, 0.0, 6.0), (0.0, 0.0, 0.0), ortho_scale=2.24)

        fmat = make_mat(f"Frame_{slug}", fcol, roughness=frough, metallic=fmet, coat=0.35)
        bmat = make_mat(f"Bed_{slug}", bcol, roughness=0.55)

        outer = make_rounded_box("Outer", 2.04, 2.04, 0.34, bevel_w=0.10, segments=6, location=(0, 0, 0))
        outer.data.materials.append(fmat)
        cutter = make_rounded_box("Hole", 1.72, 1.72, 0.60, bevel_w=0.05, segments=5, location=(0, 0, 0.05))
        bpy.context.view_layer.update()
        bl = outer.modifiers.new("Cut", "BOOLEAN"); bl.operation = "DIFFERENCE"; bl.solver = "EXACT"; bl.object = cutter
        bpy.context.view_layer.objects.active = outer
        bpy.ops.object.modifier_apply(modifier="Bevel")
        bpy.ops.object.modifier_apply(modifier="Cut")
        bpy.data.objects.remove(cutter, do_unlink=True)

        ledge = make_rounded_box("Bed", 1.80, 1.80, 0.08, bevel_w=0.02, segments=2, location=(0, 0, -0.14))
        ledge.data.materials.append(bmat)

        if has_brass:
            brass = make_mat("HarborBrass", (0.86, 0.66, 0.28), roughness=0.24, metallic=0.84, coat=0.35)
            for sx in (-0.90, 0.90):
                for sy in (-0.90, 0.90):
                    cap = make_rounded_box("BrassCap", 0.30, 0.30, 0.38, bevel_w=0.06, segments=4, location=(sx, sy, 0.01))
                    cap.data.materials.append(brass)

        bpy.context.scene.render.filepath = os.path.join(OUT_DIR, f"board_frame_{slug}.png")
        bpy.ops.render.render(write_still=True)

    # Theme 2 & 3 cells
    cell_specs = [
        ("cell_light_oak.png",    (0.95, 0.96, 0.98), (0.84, 0.87, 0.91)),
        ("cell_tint_oak.png",     (0.90, 0.92, 0.96), (0.80, 0.84, 0.89)),
        ("cell_light_harbor.png", (0.96, 0.91, 0.80), (0.87, 0.80, 0.67)),
        ("cell_tint_harbor.png",  (0.76, 0.90, 0.88), (0.65, 0.82, 0.80)),
    ]
    for fname, rcol, icol in cell_specs:
        clear_scene()
        configure_render(128, 128, samples=36, exposure=0.12)
        setup_lights(0.48)
        setup_camera((0.0, 0.0, 5.0), (0.0, 0.0, 0.0), ortho_scale=1.06)

        tile = make_rounded_box("Tile", 0.98, 0.98, 0.14, bevel_w=0.06, segments=5, location=(0, 0, 0))
        tile.data.materials.append(make_mat("RC", rcol, roughness=0.30, coat=0.30))
        bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.39, depth=0.02, location=(0, 0, 0.068))
        seat = bpy.context.active_object
        b = seat.modifiers.new("B", "BEVEL"); b.width = 0.012; b.segments = 3
        for p in seat.data.polygons: p.use_smooth = True
        seat.data.materials.append(make_mat("IC", icol, roughness=0.42, coat=0.14))

        bpy.context.scene.render.filepath = os.path.join(OUT_DIR, fname)
        bpy.ops.render.render(write_still=True)


def main():
    print("[bake_ui_and_themes] Output dir:", OUT_DIR)
    bake_cta_buttons()
    bake_modal_kit()
    bake_home_gachapon_machine()
    bake_theme2_oak_and_theme3_harbor_boards()
    print("[bake_ui_and_themes] DONE!")


if __name__ == "__main__":
    main()
