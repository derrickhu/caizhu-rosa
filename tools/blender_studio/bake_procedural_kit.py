"""
Blender 5.2.1 LTS Unified Studio & Procedural Asset Baker for 《彩珠五连》 (Route A — v2 Polished).

Produces all local geometric / refractive 3D assets under ONE unified studio camera & lighting rig:
  1. Bead Set 2: Jewel-grade Dual-Layer Crystal-Core Marbles (7 colors × 192×192, rich Fresnel depth,
     crisp glass caustics, sculpted 3D faceted cores, glossy top-left studio catchlight)
  2. Theme 1 ("toyshop") 9-Slice warm-gold wood beveled board frame (512×512)
  3. Theme 1 silky-smooth recessed dual-tone ceramic board cells (128×128 × 2)
  4. Theme 1 retro glass gacha dispenser tube (back body + front specular glass overlay, 160×360 × 2)
  5. Sculpted warm-ivory ceramic HUD plaque (320×160) & circular 3D prop pedestal (220×220)
  6. Geometric special overlays: recessed-panel wooden crate, faceted translucent 3D ice shell,
     tightly interlocked steel cross chains + golden padlock

Run:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python tools/blender_studio/bake_procedural_kit.py
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "docs", "art_wip", "blender_procedural")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def configure_render(res_x: int, res_y: int, samples: int = 64, exposure: float = 0.0):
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
    scene.cycles.max_bounces = 10
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 6
    scene.cycles.transmission_bounces = 10
    scene.cycles.transparent_max_bounces = 10

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"

    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = exposure
    scene.view_settings.gamma = 1.05


def setup_world_and_lights(world_strength: float = 0.35):
    scene = bpy.context.scene
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.85, 0.92, 1.0, 1.0)
    bg.inputs["Strength"].default_value = world_strength
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    def add_area_light(name, loc, rot_deg, energy, size, color):
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.size = size
        ldata.color = color
        ldata.shape = "DISK"
        lobj = bpy.data.objects.new(name=name, object_data=ldata)
        scene.collection.objects.link(lobj)
        lobj.location = loc
        lobj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        return lobj

    add_area_light("KeyLight_TL", (-3.2, -2.8, 4.6), (40, -28, 35), 260.0, 2.2, (1.0, 0.96, 0.88))
    add_area_light("FillLight_BR", (3.6, -2.2, 2.2), (60, 35, -35), 65.0, 3.6, (0.78, 0.90, 1.0))
    add_area_light("RimLight_Top", (0.2, 3.6, 3.6), (-42, 0, 180), 130.0, 2.0, (1.0, 0.97, 0.92))


def setup_camera(loc, rot_deg, ortho_scale=2.36):
    scene = bpy.context.scene
    cdata = bpy.data.cameras.new("StudioCam")
    cdata.type = "ORTHO"
    cdata.ortho_scale = ortho_scale
    cobj = bpy.data.objects.new("StudioCam", cdata)
    scene.collection.objects.link(cobj)
    cobj.location = loc
    cobj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    scene.camera = cobj
    return cobj


def set_bsdf_input(bsdf, names, value):
    for n in names:
        if n in bsdf.inputs:
            bsdf.inputs[n].default_value = value
            return


def make_pbr_mat(name, base_color, roughness=0.25, metallic=0.0, coat=0.0, emission=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    set_bsdf_input(bsdf, ["Sheen Weight", "Sheen"], 0.0)
    set_bsdf_input(bsdf, ["Coat Weight", "Clearcoat"], coat)
    set_bsdf_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.05)
    if emission is not None and emission_strength > 0:
        set_bsdf_input(bsdf, ["Emission Color", "Emission"], (*emission, 1.0))
        set_bsdf_input(bsdf, ["Emission Strength"], emission_strength)
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
    return mat


def make_jewel_glass_outer(name, rich_rgb, deep_rgb, bright_rgb):
    """True jewel-grade double-layer glass marble shader: deep saturated silhouette rim,
    translucent clear center window so sculpted inner core pops, warm bottom caustic glow."""
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")

    # Facing gradient: rich candy center -> deep jewel edge (gives massive 3D depth!)
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.48
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (*rich_rgb, 1.0)
    e_mid = ramp.color_ramp.elements.new(0.62)
    e_mid.color = (*deep_rgb, 1.0)
    ramp.color_ramp.elements[2].position = 1.0
    ramp.color_ramp.elements[2].color = (*bright_rgb, 1.0)  # subtle bright glass rim bounce

    nt.links.new(lw.outputs["Facing"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = 0.035
    bsdf.inputs["IOR"].default_value = 1.52
    set_bsdf_input(bsdf, ["Transmission Weight", "Transmission"], 0.84)
    set_bsdf_input(bsdf, ["Coat Weight", "Clearcoat"], 1.0)
    set_bsdf_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.02)
    set_bsdf_input(bsdf, ["Sheen Weight", "Sheen"], 0.0)

    # Colored glass volume absorption gives unmistakable thick-marble jewel richness!
    vol = nt.nodes.new("ShaderNodeVolumeAbsorption")
    vol.inputs["Color"].default_value = (*rich_rgb, 1.0)
    vol.inputs["Density"].default_value = 0.72

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    nt.links.new(vol.outputs["Volume"], out.inputs["Volume"])
    return mat


def create_extruded_2d_shape(name, points_2d, depth=0.18, bevel_width=0.035, scale=0.38):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    verts = [bm.verts.new((x * scale, 0.0, y * scale)) for (x, y) in points_2d]
    face = bm.faces.new(verts)
    bmesh.ops.recalc_face_normals(bm, faces=[face])
    res = bmesh.ops.extrude_face_region(bm, geom=[face])
    ext_verts = [e for e in res["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=ext_verts, vec=(0.0, depth, 0.0))
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0.0, -depth * 0.5, 0.0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = bevel_width
    bev.segments = 3
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def build_core_mesh(kind: str):
    if kind == "star":
        pts = []
        for i in range(10):
            ang = math.radians(90 + i * 36)
            r = 1.0 if i % 2 == 0 else 0.44
            pts.append((r * math.cos(ang), r * math.sin(ang)))
        return create_extruded_2d_shape("Core_Star", pts, depth=0.20, bevel_width=0.035, scale=0.40)
    elif kind == "diamond":
        # Faceted 3D octahedron-style crystal diamond
        pts = [(0.0, 1.08), (0.76, 0.0), (0.0, -1.08), (-0.76, 0.0)]
        return create_extruded_2d_shape("Core_Diamond", pts, depth=0.24, bevel_width=0.05, scale=0.39)
    elif kind == "droplet":
        # Upright teardrop: crisp pointed tip at TOP (+Z), plump rounded bottom (-Z)!
        pts = []
        n = 32
        for i in range(n):
            t = (i / n) * 2 * math.pi
            x = 0.72 * math.sin(t) * (math.sin(t * 0.5) ** 0.78)
            y = 0.96 * math.cos(t) - 0.08  # +cos(0)=+0.96 pointed top!
            pts.append((x, y))
        return create_extruded_2d_shape("Core_Droplet", pts, depth=0.22, bevel_width=0.04, scale=0.42)
    elif kind == "clover":
        pts = []
        n = 48
        for i in range(n):
            t = (i / n) * 2 * math.pi
            r = 0.42 + 0.54 * abs(math.sin(2 * t))
            pts.append((r * math.cos(t), r * math.sin(t)))
        return create_extruded_2d_shape("Core_Clover", pts, depth=0.18, bevel_width=0.03, scale=0.41)
    elif kind == "crescent":
        # Sleek crisp crescent moon facing right-upward
        pts = []
        for i in range(20):
            a = math.radians(52 + i * (256 / 19))
            pts.append((0.96 * math.cos(a), 0.96 * math.sin(a)))
        for i in range(18):
            a = math.radians(296 - i * (232 / 17))
            pts.append((0.36 + 0.78 * math.cos(a), 0.04 + 0.78 * math.sin(a)))
        return create_extruded_2d_shape("Core_Crescent", pts, depth=0.18, bevel_width=0.03, scale=0.41)
    elif kind == "bolt":
        pts = [
            (0.22, 1.05), (-0.64, 0.06), (-0.06, 0.06),
            (-0.26, -1.05), (0.66, -0.06), (0.06, -0.06),
        ]
        return create_extruded_2d_shape("Core_Bolt", pts, depth=0.18, bevel_width=0.028, scale=0.41)
    else:  # crisp 6-point crystal snowflake star
        pts = []
        for i in range(12):
            ang = math.radians(90 + i * 30)
            r = 1.02 if i % 2 == 0 else 0.36
            pts.append((r * math.cos(ang), r * math.sin(ang)))
        return create_extruded_2d_shape("Core_Snowflake", pts, depth=0.18, bevel_width=0.028, scale=0.41)


def bake_crystal_core_orbs():
    """Bake 7-color Jewel-Grade Dual-Layer Crystal Core Marbles (192x192 each)."""
    orbs = [
        # (idx, slug, rich_rgb, deep_rgb, bright_rim_rgb, core_rgb, core_kind)
        (0, "red",    (0.92, 0.07, 0.12), (0.42, 0.01, 0.03), (1.00, 0.42, 0.35), (1.00, 0.80, 0.48), "star"),
        (1, "yellow", (0.98, 0.64, 0.01), (0.58, 0.24, 0.00), (1.00, 0.90, 0.42), (1.00, 0.94, 0.68), "diamond"),
        (2, "blue",   (0.06, 0.40, 0.98), (0.01, 0.10, 0.52), (0.38, 0.78, 1.00), (0.76, 0.96, 1.00), "droplet"),
        (3, "green",  (0.06, 0.74, 0.18), (0.01, 0.28, 0.05), (0.48, 0.98, 0.50), (0.82, 1.00, 0.68), "clover"),
        (4, "purple", (0.50, 0.12, 0.96), (0.18, 0.02, 0.48), (0.82, 0.52, 1.00), (0.95, 0.80, 1.00), "crescent"),
        (5, "orange", (0.98, 0.32, 0.02), (0.52, 0.09, 0.00), (1.00, 0.68, 0.28), (1.00, 0.90, 0.55), "bolt"),
        (6, "cyan",   (0.02, 0.78, 0.88), (0.00, 0.28, 0.40), (0.52, 0.98, 1.00), (0.88, 1.00, 1.00), "snowflake"),
    ]

    out_paths = []
    for idx, slug, rich, deep, rim_c, core_col, kind in orbs:
        clear_scene()
        configure_render(192, 192, samples=72, exposure=-0.12)
        setup_world_and_lights(world_strength=0.28)
        setup_camera((0.0, -4.5, 1.45), (72.0, 0.0, 0.0), ortho_scale=2.32)

        # Back-wall caustic cushion strictly BEHIND the emblem core (y=+0.42, zero intersection!)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=0.72, location=(0.04, 0.42, -0.06))
        inner_glow = bpy.context.active_object
        inner_glow.scale = (0.92, 0.26, 0.92)
        for p in inner_glow.data.polygons:
            p.use_smooth = True
        inner_glow.data.materials.append(make_pbr_mat(
            f"Caustic_{slug}", rich, roughness=0.40, emission=rich, emission_strength=0.95
        ))

        # Sculpted 3D inner emblem core cleanly in front of caustic cushion, zero clipping!
        core = build_core_mesh(kind)
        core.location = (0.0, -0.22, 0.02)
        core.rotation_euler = Euler((math.radians(-18), 0.0, 0.0), "XYZ")
        core_mat = make_pbr_mat(
            f"Core_{slug}",
            core_col,
            roughness=0.14,
            metallic=0.28,
            coat=0.85,
            emission=core_col,
            emission_strength=1.45,
        )
        core.data.materials.append(core_mat)

        # Outer crystal glass sphere (crystal-clear bright jewel volume!)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=0.96, location=(0, 0, 0))
        sphere = bpy.context.active_object
        for p in sphere.data.polygons:
            p.use_smooth = True
        sphere.data.materials.append(make_jewel_glass_outer(f"Jewel_{slug}", rich, deep, rim_c))

        # Crisp studio curved highlight reflector card (top-left glossy specular bean!)
        bpy.ops.mesh.primitive_circle_add(vertices=24, radius=0.52, fill_type="NGON", location=(-1.45, -1.55, 1.75))
        card = bpy.context.active_object
        card.scale = (1.35, 0.65, 1.0)
        card.rotation_euler = Euler((math.radians(40), math.radians(-30), math.radians(38)), "XYZ")
        card.data.materials.append(make_pbr_mat("Catchlight", (1, 1, 1), roughness=1.0, emission=(1, 1, 1), emission_strength=9.0))
        card.visible_camera = False

        # Secondary subtle bottom-right caustic bounce card
        bpy.ops.mesh.primitive_circle_add(vertices=20, radius=0.55, fill_type="NGON", location=(1.4, -1.2, -1.65))
        bcard = bpy.context.active_object
        bcard.rotation_euler = Euler((math.radians(-45), math.radians(28), math.radians(-30)), "XYZ")
        bcard.data.materials.append(make_pbr_mat("BounceRim", rim_c, roughness=1.0, emission=rim_c, emission_strength=3.2))
        bcard.visible_camera = False

        out_path = os.path.join(OUT_DIR, f"crystal_orb_{idx}_{slug}.png")
        bpy.context.scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        out_paths.append(out_path)
    return out_paths


def make_rounded_box(name, size_x, size_y, size_z, bevel_w=0.08, segments=5, location=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size_x, size_y, size_z)
    bpy.ops.object.transform_apply(scale=True)
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = bevel_w
    bev.segments = segments
    bev.limit_method = "NONE"
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def bake_board_frame():
    """Theme 1 ('toyshop') 9-Slice Warm Honey-Gold Wood Beveled 3D Board Frame (512x512)."""
    clear_scene()
    configure_render(512, 512, samples=48, exposure=0.04)
    setup_world_and_lights(world_strength=0.42)
    setup_camera((0.0, 0.0, 6.0), (0.0, 0.0, 0.0), ortho_scale=2.24)

    wood_mat = make_pbr_mat("HoneyWoodGold", (0.86, 0.58, 0.22), roughness=0.30, metallic=0.08, coat=0.45)
    tray_mat = make_pbr_mat("TrayBedWarm", (0.36, 0.27, 0.18), roughness=0.55)

    outer = make_rounded_box("FrameOuter", 2.04, 2.04, 0.34, bevel_w=0.11, segments=6, location=(0, 0, 0))
    outer.data.materials.append(wood_mat)

    cutter = make_rounded_box("FrameHole", 1.72, 1.72, 0.60, bevel_w=0.06, segments=5, location=(0, 0, 0.05))
    bpy.context.view_layer.update()
    b = outer.modifiers.new("CutHole", "BOOLEAN")
    b.operation = "DIFFERENCE"
    b.solver = "EXACT"
    b.object = cutter
    bpy.context.view_layer.objects.active = outer
    bpy.ops.object.modifier_apply(modifier="Bevel")
    bpy.ops.object.modifier_apply(modifier="CutHole")
    bpy.data.objects.remove(cutter, do_unlink=True)

    bev2 = outer.modifiers.new("InnerBevel", "BEVEL")
    bev2.width = 0.025
    bev2.segments = 3
    bev2.limit_method = "ANGLE"
    bev2.angle_limit = math.radians(35)

    ledge = make_rounded_box("InnerLedge", 1.80, 1.80, 0.08, bevel_w=0.02, segments=2, location=(0, 0, -0.14))
    ledge.data.materials.append(tray_mat)

    out_path = os.path.join(OUT_DIR, "board_frame_toyshop.png")
    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    return out_path


def bake_board_cells():
    """Theme 1 Silky-Smooth Recessed Ceramic Board Cells (zero Boolean artifacts, 128x128)."""
    specs = [
        ("cell_light_toyshop.png", (0.98, 0.94, 0.85), (0.91, 0.85, 0.73)),
        ("cell_tint_toyshop.png",  (0.76, 0.92, 0.90), (0.64, 0.84, 0.82)),
    ]
    paths = []
    for fname, rim_col, inner_col in specs:
        clear_scene()
        configure_render(128, 128, samples=40, exposure=0.14)
        setup_world_and_lights(world_strength=0.48)
        setup_camera((0.0, 0.0, 5.0), (0.0, 0.0, 0.0), ortho_scale=1.06)

        # Clean pillowed ceramic square tile + subtle recessed flat inner cushion (Tail Team clean look!)
        tile = make_rounded_box("TileRim", 0.98, 0.98, 0.14, bevel_w=0.06, segments=5, location=(0, 0, 0))
        tile.data.materials.append(make_pbr_mat("RimCer", rim_col, roughness=0.30, coat=0.32))

        # Smooth recessed circular dish ring (subtle visual seat for circular orbs!)
        bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.39, depth=0.02, location=(0, 0, 0.068))
        seat = bpy.context.active_object
        bev = seat.modifiers.new("B", "BEVEL")
        bev.width = 0.012
        bev.segments = 3
        for p in seat.data.polygons:
            p.use_smooth = True
        seat.data.materials.append(make_pbr_mat("SeatCer", inner_col, roughness=0.42, coat=0.14))

        out_path = os.path.join(OUT_DIR, fname)
        bpy.context.scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        paths.append(out_path)
    return paths


def bake_hud_plaque_and_pedestal():
    """Sculpted warm-ivory ceramic HUD plaque (320x160) & 3D circular prop pedestal (220x220)."""
    # 1. HUD Plaque (crisp Tail Team teal outer bezel + warm cream inner card)
    clear_scene()
    configure_render(320, 160, samples=44, exposure=0.12)
    setup_world_and_lights(world_strength=0.48)
    setup_camera((0.0, -0.55, 5.0), (6.0, 0.0, 0.0), ortho_scale=2.62)

    teal_rim = make_pbr_mat("TealCeramicRim", (0.14, 0.62, 0.64), roughness=0.22, coat=0.55)
    cream_face = make_pbr_mat("CreamCeramicFace", (0.98, 0.95, 0.87), roughness=0.28, coat=0.30)

    outer = make_rounded_box("PlaqueOuter", 2.40, 1.12, 0.28, bevel_w=0.15, segments=6, location=(0, 0, 0))
    outer.data.materials.append(teal_rim)
    inner = make_rounded_box("PlaqueInner", 2.12, 0.86, 0.16, bevel_w=0.10, segments=5, location=(0, 0, 0.12))
    inner.data.materials.append(cream_face)

    p1 = os.path.join(OUT_DIR, "hud_plaque_cream.png")
    bpy.context.scene.render.filepath = p1
    bpy.ops.render.render(write_still=True)

    # 2. Circular 3D Ceramic Prop Pedestal
    clear_scene()
    configure_render(220, 220, samples=48, exposure=0.12)
    setup_world_and_lights(world_strength=0.48)
    setup_camera((0.0, -3.6, 2.2), (58.0, 0.0, 0.0), ortho_scale=2.42)

    ivory = make_pbr_mat("PedestalIvory", (0.98, 0.93, 0.83), roughness=0.26, coat=0.40)
    gold_ring = make_pbr_mat("PedestalGold", (0.92, 0.68, 0.24), roughness=0.22, metallic=0.75, coat=0.35)
    warm_base = make_pbr_mat("PedestalBase", (0.84, 0.73, 0.58), roughness=0.36, coat=0.18)

    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.98, depth=0.34, location=(0, 0, -0.14))
    base = bpy.context.active_object
    bev = base.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.09
    bev.segments = 5
    for p in base.data.polygons:
        p.use_smooth = True
    base.data.materials.append(warm_base)

    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.90, depth=0.18, location=(0, 0, 0.08))
    top_disk = bpy.context.active_object
    bev2 = top_disk.modifiers.new("Bevel", "BEVEL")
    bev2.width = 0.06
    bev2.segments = 5
    for p in top_disk.data.polygons:
        p.use_smooth = True
    top_disk.data.materials.append(ivory)

    bpy.ops.mesh.primitive_torus_add(major_segments=64, minor_segments=20, major_radius=0.76, minor_radius=0.028, location=(0, 0, 0.175))
    ring = bpy.context.active_object
    for p in ring.data.polygons:
        p.use_smooth = True
    ring.data.materials.append(gold_ring)

    p2 = os.path.join(OUT_DIR, "prop_pedestal_round.png")
    bpy.context.scene.render.filepath = p2
    bpy.ops.render.render(write_still=True)
    return [p1, p2]


def bake_gacha_tube():
    """Retro transparent glass gacha dispenser tube (back frame + front glass reflection, 160x360)."""
    def build_tube(include_glass: bool, include_body: bool):
        clear_scene()
        configure_render(160, 360, samples=48, exposure=0.05)
        setup_world_and_lights(world_strength=0.42)
        setup_camera((0.0, -5.0, 0.65), (82.5, 0.0, 0.0), ortho_scale=3.45)

        teal = make_pbr_mat("GachaTeal", (0.12, 0.64, 0.66), roughness=0.20, coat=0.65)
        brass = make_pbr_mat("GachaBrass", (0.90, 0.66, 0.22), roughness=0.20, metallic=0.84, coat=0.35)

        if include_body:
            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.64, depth=0.14, location=(0, 0, 1.18))
            col_top = bpy.context.active_object
            col_top.modifiers.new("B", "BEVEL").width = 0.03
            col_top.data.materials.append(brass)
            for p in col_top.data.polygons: p.use_smooth = True

            bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=0.58, location=(0, 0, 1.24))
            dome = bpy.context.active_object
            dome.scale = (1.0, 1.0, 0.48)
            dome.data.materials.append(teal)
            for p in dome.data.polygons: p.use_smooth = True

            bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.14, location=(0, 0, 1.54))
            knob = bpy.context.active_object
            knob.data.materials.append(brass)
            for p in knob.data.polygons: p.use_smooth = True

            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.64, depth=0.14, location=(0, 0, -1.04))
            col_bot = bpy.context.active_object
            col_bot.modifiers.new("B", "BEVEL").width = 0.03
            col_bot.data.materials.append(brass)
            for p in col_bot.data.polygons: p.use_smooth = True

            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.60, depth=0.38, location=(0, 0, -1.28))
            base = bpy.context.active_object
            b2 = base.modifiers.new("B", "BEVEL")
            b2.width = 0.04; b2.segments = 4
            base.data.materials.append(teal)
            for p in base.data.polygons: p.use_smooth = True

            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.66, depth=0.10, location=(0, 0, -1.48))
            foot = bpy.context.active_object
            foot.modifiers.new("B", "BEVEL").width = 0.03
            foot.data.materials.append(brass)
            for p in foot.data.polygons: p.use_smooth = True

            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.54, depth=2.14, location=(0, 0.14, 0.07))
            inner_back = bpy.context.active_object
            inner_back.data.materials.append(make_pbr_mat("TubeInnerTint", (0.72, 0.86, 0.88), roughness=0.45, alpha=0.36))
            for p in inner_back.data.polygons: p.use_smooth = True

        if include_glass:
            bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.56, depth=2.10, location=(0, 0, 0.07), end_fill_type="NOTHING")
            glass = bpy.context.active_object
            for p in glass.data.polygons: p.use_smooth = True
            mat = bpy.data.materials.new("TubeGlassOverlay")
            nt = mat.node_tree
            nt.nodes.clear()
            out = nt.nodes.new("ShaderNodeOutputMaterial")
            mix_s = nt.nodes.new("ShaderNodeMixShader")
            transp = nt.nodes.new("ShaderNodeBsdfTransparent")
            gloss = nt.nodes.new("ShaderNodeBsdfGlossy")
            gloss.inputs["Color"].default_value = (0.96, 0.99, 1.0, 1.0)
            gloss.inputs["Roughness"].default_value = 0.03
            lw = nt.nodes.new("ShaderNodeLayerWeight")
            lw.inputs["Blend"].default_value = 0.30
            ramp = nt.nodes.new("ShaderNodeValToRGB")
            ramp.color_ramp.elements[0].position = 0.22
            ramp.color_ramp.elements[0].color = (0.03, 0.03, 0.03, 1.0)
            ramp.color_ramp.elements[1].position = 0.86
            ramp.color_ramp.elements[1].color = (0.62, 0.62, 0.62, 1.0)
            nt.links.new(lw.outputs["Fresnel"], ramp.inputs["Fac"])
            nt.links.new(ramp.outputs["Color"], mix_s.inputs["Fac"])
            nt.links.new(transp.outputs["BSDF"], mix_s.inputs[1])
            nt.links.new(gloss.outputs["BSDF"], mix_s.inputs[2])
            nt.links.new(mix_s.outputs["Shader"], out.inputs["Surface"])
            glass.data.materials.append(mat)

    build_tube(include_glass=False, include_body=True)
    p_back = os.path.join(OUT_DIR, "gacha_tube_back.png")
    bpy.context.scene.render.filepath = p_back
    bpy.ops.render.render(write_still=True)

    build_tube(include_glass=True, include_body=False)
    p_glass = os.path.join(OUT_DIR, "gacha_tube_glass.png")
    bpy.context.scene.render.filepath = p_glass
    bpy.ops.render.render(write_still=True)
    return [p_back, p_glass]


def bake_special_geometric():
    """Polished 3D Wooden Toy Crate, Faceted Translucent Ice Block, and Tightly Interlocked Chains + Padlock."""
    paths = []

    # 1. Clean 3D Wooden Toy Crate (recessed center panel + strictly inside diagonal X-planks + brass corners!)
    clear_scene()
    configure_render(192, 192, samples=56, exposure=0.20)
    setup_world_and_lights(world_strength=0.40)
    setup_camera((0.0, -4.5, 1.45), (72.0, 0.0, 0.0), ortho_scale=2.36)

    wood_light = make_pbr_mat("CrateLightWood", (0.82, 0.56, 0.28), roughness=0.38, coat=0.22)
    wood_frame = make_pbr_mat("CrateFrameWood", (0.60, 0.36, 0.16), roughness=0.34, coat=0.28)
    brass = make_pbr_mat("CrateBrass", (0.92, 0.72, 0.24), roughness=0.20, metallic=0.85, coat=0.35)

    # Inner recessed core cube
    inner = make_rounded_box("CrateCore", 1.42, 1.42, 1.38, bevel_w=0.08, segments=3, location=(0, 0, 0))
    inner.data.materials.append(wood_light)

    # 4 vertical corner posts + 4 top/bottom perimeter rails (authentic toy crate silhouette, zero stray pokes!)
    for sx in (-0.66, 0.66):
        for sy in (-0.66, 0.66):
            post = make_rounded_box("Post", 0.26, 0.26, 1.54, bevel_w=0.05, segments=3, location=(sx, sy, 0))
            post.data.materials.append(wood_frame)
    for sz in (-0.64, 0.64):
        for sy in (-0.66, 0.66):
            rx = make_rounded_box("RailX", 1.54, 0.24, 0.24, bevel_w=0.05, segments=3, location=(0, sy, sz))
            rx.data.materials.append(wood_frame)
        for sx in (-0.66, 0.66):
            ry = make_rounded_box("RailY", 0.24, 1.54, 0.24, bevel_w=0.05, segments=3, location=(sx, 0, sz))
            ry.data.materials.append(wood_frame)

    # Clean strictly-inside diagonal plank on front (-Y) and top (+Z) faces
    diag_f = make_rounded_box("DiagFront", 1.18, 0.10, 0.20, bevel_w=0.03, segments=2, location=(0, -0.71, 0))
    diag_f.rotation_euler = Euler((0.0, math.radians(45), 0.0), "XYZ")
    diag_f.data.materials.append(wood_frame)

    diag_t = make_rounded_box("DiagTop", 1.18, 0.20, 0.10, bevel_w=0.03, segments=2, location=(0, 0, 0.69))
    diag_t.rotation_euler = Euler((0.0, 0.0, math.radians(45)), "XYZ")
    diag_t.data.materials.append(wood_frame)

    # 4 front brass corner studs
    for sx in (-0.64, 0.64):
        for sz in (-0.62, 0.62):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.075, location=(sx, -0.77, sz))
            riv = bpy.context.active_object
            riv.data.materials.append(brass)
            for p in riv.data.polygons: p.use_smooth = True

    p_block = os.path.join(OUT_DIR, "special_block_3d.png")
    bpy.context.scene.render.filepath = p_block
    bpy.ops.render.render(write_still=True)
    paths.append(p_block)

    # 2. Crisp Faceted 3D Translucent Ice Shell Overlay (clean crystalline beveled ice cube, zero stray sticks!)
    clear_scene()
    configure_render(192, 192, samples=64, exposure=0.05)
    setup_world_and_lights(world_strength=0.40)
    setup_camera((0.0, -4.5, 1.45), (72.0, 0.0, 0.0), ortho_scale=2.36)

    ice = make_rounded_box("IceCube", 1.76, 1.76, 1.70, bevel_w=0.26, segments=2, location=(0, 0, 0))
    for p in ice.data.polygons:
        p.use_smooth = False  # Crisp crystalline ice facets!
    mat = bpy.data.materials.new("IceOverlayMat")
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix_s = nt.nodes.new("ShaderNodeMixShader")
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    transp.inputs["Color"].default_value = (0.88, 0.98, 1.0, 1.0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.48, 0.90, 1.0, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.04
    set_bsdf_input(bsdf, ["Coat Weight", "Clearcoat"], 1.0)
    set_bsdf_input(bsdf, ["Emission Color", "Emission"], (0.55, 0.94, 1.0, 1.0))
    set_bsdf_input(bsdf, ["Emission Strength"], 0.42)
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.48
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.16
    ramp.color_ramp.elements[0].color = (0.08, 0.08, 0.08, 1.0)
    ramp.color_ramp.elements[1].position = 0.74
    ramp.color_ramp.elements[1].color = (0.90, 0.90, 0.90, 1.0)
    nt.links.new(lw.outputs["Fresnel"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], mix_s.inputs["Fac"])
    nt.links.new(transp.outputs["BSDF"], mix_s.inputs[1])
    nt.links.new(bsdf.outputs["BSDF"], mix_s.inputs[2])
    nt.links.new(mix_s.outputs["Shader"], out.inputs["Surface"])
    ice.data.materials.append(mat)

    p_ice = os.path.join(OUT_DIR, "special_frozen_3d.png")
    bpy.context.scene.render.filepath = p_ice
    bpy.ops.render.render(write_still=True)
    paths.append(p_ice)

    # 3. Tightly Interlocked Matte Steel Cross Chains + Chunky Golden Padlock
    clear_scene()
    configure_render(192, 192, samples=56, exposure=0.20)
    setup_world_and_lights(world_strength=0.40)
    setup_camera((0.0, -4.5, 1.45), (72.0, 0.0, 0.0), ortho_scale=2.36)

    steel = make_pbr_mat("ChainSteel", (0.42, 0.49, 0.58), roughness=0.26, metallic=0.88, coat=0.25)
    gold = make_pbr_mat("LockGold", (0.96, 0.72, 0.18), roughness=0.20, metallic=0.82, coat=0.40)
    dark_key = make_pbr_mat("KeyholeDark", (0.14, 0.16, 0.22), roughness=0.5)

    for diag in (42, -42):
        rad = math.radians(diag)
        # 9 tightly overlapping alternating chain links hugging a 0.96-radius sphere surface!
        for idx, step in enumerate(range(-4, 5)):
            t = step * 0.20
            x = t * math.cos(rad)
            z = t * math.sin(rad)
            r_sq = max(0.05, 0.98 * 0.98 - (x * x + z * z))
            y = -math.sqrt(r_sq) - 0.03
            bpy.ops.mesh.primitive_torus_add(
                major_segments=32, minor_segments=14,
                major_radius=0.135, minor_radius=0.052,
                location=(x, y, z),
            )
            link = bpy.context.active_object
            link.scale = (1.42, 0.78, 0.95)
            # Align link along the diagonal chain direction, alternating flat/edge-on to truly interlock!
            if idx % 2 == 0:
                link.rotation_euler = Euler((math.radians(90), rad, 0.0), "XYZ")
            else:
                link.rotation_euler = Euler((math.radians(12), rad, math.radians(10)), "XYZ")
            link.data.materials.append(steel)
            for p in link.data.polygons: p.use_smooth = True

    # Chunky golden toy padlock dead-center
    shackle = bpy.ops.mesh.primitive_torus_add(
        major_segments=32, minor_segments=14,
        major_radius=0.17, minor_radius=0.048,
        location=(0, -1.03, 0.19),
    )
    sh = bpy.context.active_object
    sh.rotation_euler = Euler((math.radians(90), 0, 0), "XYZ")
    sh.data.materials.append(steel)
    for p in sh.data.polygons: p.use_smooth = True

    body = make_rounded_box("PadlockBody", 0.48, 0.22, 0.44, bevel_w=0.08, segments=4, location=(0, -1.06, -0.04))
    body.data.materials.append(gold)
    kh = bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.065, depth=0.04, location=(0, -1.17, -0.01))
    kh_obj = bpy.context.active_object
    kh_obj.rotation_euler = Euler((math.radians(90), 0, 0), "XYZ")
    kh_obj.data.materials.append(dark_key)

    p_chain = os.path.join(OUT_DIR, "special_chain_3d.png")
    bpy.context.scene.render.filepath = p_chain
    bpy.ops.render.render(write_still=True)
    paths.append(p_chain)

    return paths


def main():
    print("[bake_procedural_kit v2] Output dir:", OUT_DIR)
    orbs = bake_crystal_core_orbs()
    frame = bake_board_frame()
    cells = bake_board_cells()
    hud_ped = bake_hud_plaque_and_pedestal()
    tube = bake_gacha_tube()
    specials = bake_special_geometric()
    print("[bake_procedural_kit v2] DONE!")


if __name__ == "__main__":
    main()
