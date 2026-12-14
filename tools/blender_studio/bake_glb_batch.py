"""
Unified Local Blender 5.2.1 LTS Batch Baker for ALL 22 Colab Hunyuan3D-2 GLBs:
  - Batch A (01..14):
      01_mascot_shiba          -> 512x512 (front, cheer, tilt_l, tilt_r)
      02..08_blindbox_*        -> 192x192 (front, tilt_l, tilt_r) -> packed blindbox_sheet.png (1344x576)
      09_special_wild_rainbow  -> 256x256 (front, tilt_l, tilt_r)
      10..12_prop_*            -> 256x256 (front, tilt_l, tilt_r) -> packed props_3d_sheet.png (768x256)
      13_special_bomb          -> 256x256 (front, tilt_l, tilt_r)
      14_special_timer_bomb    -> 256x256 (front, tilt_l, tilt_r)
  - Batch B (15..22):
      15..21_harbor_*          -> 192x192 (front, tilt_l, tilt_r) -> packed harbor_morph_sheet.png (1344x576)
      22_harbor_preview_boat   -> 512x256 wide or 512x512 -> preview_boat.png

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python tools/blender_studio/bake_glb_batch.py -- --only 01,02
  /Applications/Blender.app/Contents/MacOS/Blender --background --python tools/blender_studio/bake_glb_batch.py
"""

import math
import os
import sys
import bpy
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
GLB_DIR = os.path.join(PROJECT_ROOT, "docs", "art_wip", "colab_glbs")
OUT_DIR = os.path.join(PROJECT_ROOT, "docs", "art_wip", "blender_glb_bakes")
os.makedirs(OUT_DIR, exist_ok=True)

# Per-model yaw offset overrides (degrees around Z) after visual QA
YAW_OVERRIDES_DEG = {
    # Verified yaw=0 faces -Y toward camera for Hunyuan3D-2; add overrides here if any item needs rotation.
}

DEFAULT_YAW_DEG = 0.0


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1:]
    else:
        argv = []
    only = []
    force = False
    i = 0
    while i < len(argv):
        if argv[i] == "--only" and i + 1 < len(argv):
            only = [p.strip() for p in argv[i + 1].split(",") if p.strip()]
            i += 2
        elif argv[i] == "--force":
            force = True
            i += 1
        else:
            i += 1
    return only, force


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def configure_render(res_x: int, res_y: int, samples: int = 48):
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
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = 0.24
    scene.view_settings.gamma = 1.02


def setup_studio_lights():
    scene = bpy.context.scene
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.94, 0.96, 1.0, 1.0)
        bg.inputs["Strength"].default_value = 0.72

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

    # Warm sunlit top-left key + cool sky bounce + gentle rim separation
    add_light("Key_TL", (-3.1, -2.8, 4.7), (38, -28, 35), 255.0, 2.6, (1.0, 0.96, 0.89))
    add_light("Fill_BR", (3.6, -2.4, 2.4), (58, 35, -35), 95.0, 3.6, (0.87, 0.94, 1.0))
    add_light("Rim_Top", (0.2, 3.4, 3.8), (-42, 0, 180), 125.0, 2.4, (1.0, 0.98, 0.92))


def setup_camera(elev_deg=18.0, ortho_scale=2.32):
    scene = bpy.context.scene
    cd = bpy.data.cameras.new("StudioCam")
    cd.type = "ORTHO"
    cd.ortho_scale = ortho_scale
    co = bpy.data.objects.new("StudioCam", cd)
    scene.collection.objects.link(co)
    rad = math.radians(elev_deg)
    dist = 4.8
    co.location = (0.0, -dist * math.cos(rad), dist * math.sin(rad))
    co.rotation_euler = (math.radians(90.0 - elev_deg), 0.0, 0.0)
    scene.camera = co
    return co


def sanitize_materials():
    """Enforce Sheen=0, subtle candy-satin vibrancy (+14% sat, +4% val), and soft clearcoat."""
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        nt = mat.node_tree
        for node in list(nt.nodes):
            if node.type == "BSDF_PRINCIPLED":
                for k in ("Sheen Weight", "Sheen"):
                    if k in node.inputs:
                        node.inputs[k].default_value = 0.0
                if "Roughness" in node.inputs and not node.inputs["Roughness"].is_linked:
                    node.inputs["Roughness"].default_value = min(0.44, max(0.22, node.inputs["Roughness"].default_value))
                for k in ("Coat Weight", "Clearcoat"):
                    if k in node.inputs:
                        node.inputs[k].default_value = 0.30
                if "Coat Roughness" in node.inputs:
                    node.inputs["Coat Roughness"].default_value = 0.13

                bc = node.inputs.get("Base Color")
                if bc and bc.is_linked:
                    src_socket = bc.links[0].from_socket
                    if src_socket.node.type != "HUE_SAT":
                        hsv = nt.nodes.new("ShaderNodeHueSaturation")
                        hsv.inputs["Hue"].default_value = 0.5
                        hsv.inputs["Saturation"].default_value = 1.14
                        hsv.inputs["Value"].default_value = 1.05
                        nt.links.new(src_socket, hsv.inputs["Color"])
                        nt.links.new(hsv.outputs["Color"], bc)


def import_and_normalize(glb_path: str, target_diam: float = 1.94):
    bpy.ops.import_scene.gltf(filepath=glb_path)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh found in {glb_path}")

    root = bpy.data.objects.new("ModelRoot", None)
    bpy.context.scene.collection.objects.link(root)
    root.rotation_mode = "XYZ"

    bpy.context.view_layer.update()
    xs, ys, zs = [], [], []
    for m in meshes:
        m.rotation_mode = "XYZ"
        for corner in m.bound_box:
            w = m.matrix_world @ Vector(corner)
            xs.append(w.x); ys.append(w.y); zs.append(w.z)

    min_v = Vector((min(xs), min(ys), min(zs)))
    max_v = Vector((max(xs), max(ys), max(zs)))
    center = (min_v + max_v) * 0.5
    extent = max(max_v.x - min_v.x, max_v.y - min_v.y, max_v.z - min_v.z, 1e-4)
    scale = target_diam / extent

    for m in meshes:
        m.parent = root
    root.location = (-center.x * scale, -center.y * scale, -center.z * scale)
    root.scale = (scale, scale, scale)
    bpy.context.view_layer.update()
    sanitize_materials()
    return root


def bake_single_glb(slug: str, glb_path: str, force: bool = False):
    is_mascot = slug.startswith("01_mascot")
    is_boat = slug.startswith("22_harbor_preview_boat")
    is_prop_or_special = (
        slug.startswith("09_special")
        or slug.startswith("10_prop")
        or slug.startswith("11_prop")
        or slug.startswith("12_prop")
        or slug.startswith("13_special")
        or slug.startswith("14_special")
    )

    if is_mascot:
        res_x, res_y = 512, 512
        elev = 8.0
        ortho = 2.18
        target_diam = 1.94
    elif is_boat:
        res_x, res_y = 512, 320
        elev = 22.0
        ortho = 2.28
        target_diam = 2.05
    elif is_prop_or_special:
        res_x, res_y = 256, 256
        elev = 16.0
        ortho = 2.24
        target_diam = 1.94
    else:
        # Blindbox & Harbor pieces -> 192x192 crisp sprites
        res_x, res_y = 192, 192
        elev = 18.0
        ortho = 2.28
        target_diam = 1.94

    base_yaw = YAW_OVERRIDES_DEG.get(slug, DEFAULT_YAW_DEG)

    if is_boat:
        poses = [("front", base_yaw, 0.0, 0.0)]
    elif is_mascot:
        poses = [
            ("front", base_yaw, 0.0, 0.0),
            ("cheer", base_yaw, -9.0, 5.0),
            ("tilt_l", base_yaw - 14.0, 0.0, 7.0),
            ("tilt_r", base_yaw + 14.0, 0.0, -7.0),
        ]
    elif is_prop_or_special:
        poses = [
            ("front", base_yaw, 0.0, 0.0),
            ("tilt_l", base_yaw - 11.0, 0.0, 8.0),
            ("tilt_r", base_yaw + 11.0, 0.0, -8.0),
        ]
    else:
        poses = [
            ("front", base_yaw, 0.0, 0.0),
            ("tilt_l", base_yaw - 12.0, 0.0, 9.0),
            ("tilt_r", base_yaw + 12.0, 0.0, -9.0),
        ]

    # Skip if all poses already exist and not forcing
    if not force and all(os.path.isfile(os.path.join(OUT_DIR, f"{slug}_{s}.png")) for s, *_ in poses):
        print(f"[bake_glb_batch] SKIP (already baked): {slug}")
        return

    clear_scene()
    configure_render(res_x, res_y, samples=48)
    setup_studio_lights()
    setup_camera(elev_deg=elev, ortho_scale=ortho)
    root = import_and_normalize(glb_path, target_diam=target_diam)

    for suffix, yaw_d, pitch_d, roll_d in poses:
        root.rotation_euler = Euler((math.radians(pitch_d), math.radians(roll_d), math.radians(yaw_d)), "XYZ")
        bpy.context.view_layer.update()
        out_p = os.path.join(OUT_DIR, f"{slug}_{suffix}.png")
        bpy.context.scene.render.filepath = out_p
        bpy.ops.render.render(write_still=True)


def main():
    only, force = parse_args()
    if not os.path.isdir(GLB_DIR):
        print(f"[bake_glb_batch] Waiting for GLB directory: {GLB_DIR}")
        return
    glbs = sorted(f for f in os.listdir(GLB_DIR) if f.lower().endswith(".glb"))
    if only:
        glbs = [f for f in glbs if any(f.startswith(pref) for pref in only)]
    if not glbs:
        print(f"[bake_glb_batch] No matching .glb files in {GLB_DIR}")
        return
    for fname in glbs:
        slug = os.path.splitext(fname)[0]
        print(f"[bake_glb_batch] Baking {slug}...")
        bake_single_glb(slug, os.path.join(GLB_DIR, fname), force=force)
    print("[bake_glb_batch] DONE!")


if __name__ == "__main__":
    main()
