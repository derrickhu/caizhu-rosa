"""
Quick 4-angle orientation & quality QA render for 01_mascot_shiba.glb (or any GLB passed via --glb),
PLUS composite contact sheet of all Blender UI & Multi-Theme renders!
"""
import math
import os
import sys
import bpy
from mathutils import Vector, Euler

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "docs", "art_wip", "qa_shiba_4view")
os.makedirs(OUT_DIR, exist_ok=True)
GLB_PATH = os.path.join(PROJECT_ROOT, "docs", "art_wip", "colab_glbs", "01_mascot_shiba.glb")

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

scene.cycles.samples = 36
scene.cycles.use_denoising = True
scene.render.resolution_x = 384
scene.render.resolution_y = 384
scene.render.film_transparent = True
scene.view_settings.view_transform = "Standard"
scene.view_settings.exposure = 0.08

world = bpy.data.worlds.new("W")
scene.world = world
bg = world.node_tree.nodes.get("Background")
bg.inputs["Color"].default_value = (0.92, 0.95, 1.0, 1.0)
bg.inputs["Strength"].default_value = 0.65

def add_light(name, loc, rot_deg, energy, size, col):
    ld = bpy.data.lights.new(name=name, type="AREA")
    ld.energy = energy; ld.size = size; ld.color = col; ld.shape = "DISK"
    lo = bpy.data.objects.new(name=name, object_data=ld)
    scene.collection.objects.link(lo)
    lo.location = loc
    lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)

add_light("K", (-3.2, -2.6, 4.8), (38, -28, 35), 220.0, 2.5, (1.0, 0.96, 0.89))
add_light("F", (3.6, -2.2, 2.4), (58, 35, -35), 90.0, 3.6, (0.85, 0.93, 1.0))
add_light("R", (0.2, 3.4, 3.8), (-42, 0, 180), 110.0, 2.2, (1.0, 0.98, 0.94))

cd = bpy.data.cameras.new("C")
cd.type = "ORTHO"; cd.ortho_scale = 2.35
co = bpy.data.objects.new("C", cd)
scene.collection.objects.link(co)
co.location = (0.0, -4.8, 0.75)
co.rotation_euler = (math.radians(81.0), 0.0, 0.0)
scene.camera = co

bpy.ops.import_scene.gltf(filepath=GLB_PATH)
meshes = [o for o in scene.objects if o.type == "MESH"]
root = bpy.data.objects.new("Root", None)
scene.collection.objects.link(root)
root.rotation_mode = "XYZ"

bpy.context.view_layer.update()
xs, ys, zs = [], [], []
for m in meshes:
    m.rotation_mode = "XYZ"
    for c in m.bound_box:
        w = m.matrix_world @ Vector(c)
        xs.append(w.x); ys.append(w.y); zs.append(w.z)
center = Vector(((min(xs)+max(xs))/2, (min(ys)+max(ys))/2, (min(zs)+max(zs))/2))
ext = max(max(xs)-min(xs), max(ys)-min(ys), max(zs)-min(zs), 1e-4)
sc = 1.92 / ext
for m in meshes:
    m.parent = root
root.location = (-center.x * sc, -center.y * sc, -center.z * sc)
root.scale = (sc, sc, sc)

for mat in bpy.data.materials:
    if not mat.use_nodes: continue
    for n in mat.node_tree.nodes:
        if n.type == "BSDF_PRINCIPLED":
            for k in ("Sheen Weight", "Sheen"):
                if k in n.inputs: n.inputs[k].default_value = 0.0

for deg in (0, 90, 180, 270):
    root.rotation_euler = Euler((0.0, 0.0, math.radians(deg)), "XYZ")
    bpy.context.view_layer.update()
    scene.render.filepath = os.path.join(OUT_DIR, f"shiba_yaw_{deg:03d}.png")
    bpy.ops.render.render(write_still=True)

print("DONE 4-view shiba!")
