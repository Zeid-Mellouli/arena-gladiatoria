"""Class lineup at the game camera (pitch 55, 16 m, fov 40), idle pose, from the exported GLBs.
Run from the game folder: blender --background --factory-startup --python art/blender/_lineup.py
"""
import math
import os

import bpy
from mathutils import Vector

NAMES = ("gladiator", "gladiator_spear", "gladiator_warhammer", "gladiator_greataxe", "gladiator_trident")
SPACING, HEADING = 2.9, 25

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30
for i, name in enumerate(NAMES):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(f"assets/models/{name}.glb"))
    new = [o for o in bpy.data.objects if o not in before]
    for o in new:
        ad = o.animation_data
        if ad:
            ad.action = None
            for t in ad.nla_tracks:
                t.mute = not t.name.startswith("idle")
    for o in new:
        if o.parent is None:
            o.location = ((i - (len(NAMES) - 1) / 2) * SPACING, 0, 0)
            o.rotation_mode = "XYZ"
            o.rotation_euler = (0, 0, math.radians(HEADING))
scene.frame_set(0)

bpy.ops.mesh.primitive_plane_add(size=40)
floor = bpy.context.active_object
mat = bpy.data.materials.new("Sand")
mat.use_nodes = True
tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
tex.image = bpy.data.images.load(os.path.abspath("assets/textures/sand_floor.png"))
bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Roughness"].default_value = 1.0
mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
for d in floor.data.uv_layers.active.data:
    d.uv *= 40 / 6
floor.data.materials.append(mat)

cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
scene.collection.objects.link(cam)
scene.camera = cam
cam.data.sensor_fit = "VERTICAL"
cam.data.angle_y = math.radians(40)
pitch = math.radians(55)
target = Vector((0, 0, 0.9))
cam.location = target + Vector((0, -math.cos(pitch), math.sin(pitch))) * 16
cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
sun.data.energy = 3.2
sun.data.color = (1.0, 0.93, 0.82)
sun.rotation_euler = Vector((0.75, -0.43, -0.64)).to_track_quat("-Z", "Y").to_euler()
scene.collection.objects.link(sun)
scene.world = bpy.data.worlds.new("W")
scene.world.use_nodes = True
bg = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs["Color"].default_value = (0.55, 0.65, 0.85, 1.0)
bg.inputs["Strength"].default_value = 0.8
scene.view_settings.view_transform = "Standard"
scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.cycles.device = "CPU"
scene.render.resolution_x, scene.render.resolution_y = 1280, 720
scene.render.filepath = os.path.abspath("docs/screenshots/models/classes_lineup.png")
bpy.ops.render.render(write_still=True)
