"""Helpers for the studio's Blender scripts (Blender 4.2 LTS to 5.x).

Every asset script in art/blender/ imports this module, builds its model with bpy, then calls
finish(), which exports a GLB for three.js, renders a preview PNG and prints one ASSET_REPORT line
(triangles, size, materials) that tools/blender/build-assets.mjs collects.

Conventions (match the three.js side):
  - 1 Blender unit = 1 metre; the model stands on the ground at the origin (origin at the bottom).
  - Blender is Z-up, the exporter converts to glTF's Y-up (export_yup=True).
  - The model faces -Y in Blender, which becomes -Z (three.js "forward") after export.
  - Materials are Principled BSDF only: base colour, roughness, metallic, emission. They become
    glTF PBR materials; the game's style system can then restyle them (toon, flat, ...).

Run from the game folder:
  blender --background --factory-startup --python-exit-code 1 --python art/blender/crate.py -- \
      --out assets/models/crate.glb --preview docs/screenshots/models/crate.png
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Vector


# ---------------------------------------------------------------------------------- arguments
def args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True, help="GLB file to write")
    p.add_argument("--preview", default="", help="PNG preview to render (optional)")
    p.add_argument("--size", type=int, default=512, help="preview size in pixels")
    p.add_argument("--max-tris", type=int, default=0, help="fail if the asset has more triangles")
    return p.parse_args(argv)


# ---------------------------------------------------------------------------------- scene
def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"


def hex_rgba(color: str) -> tuple[float, float, float, float]:
    """'#rrggbb' (sRGB) to linear RGBA, the space Blender's colour sockets use."""
    c = color.lstrip("#")
    srgb = [int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in srgb]
    return (lin[0], lin[1], lin[2], 1.0)


def material(name: str, color: str, roughness: float = 0.8, metallic: float = 0.0,
             emission: str | None = None, emission_strength: float = 0.0) -> bpy.types.Material:
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    if hasattr(mat, "use_nodes") and not mat.use_nodes:
        mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = hex_rgba(color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission:
        bsdf.inputs["Emission Color"].default_value = hex_rgba(emission)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    mat.diffuse_color = hex_rgba(color)
    return mat


def assign(obj: bpy.types.Object, mat: bpy.types.Material) -> bpy.types.Object:
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    return obj


def box(name: str, size: tuple[float, float, float], loc=(0.0, 0.0, 0.0), mat=None) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        assign(o, mat)
    return o


def cylinder(name: str, radius: float, depth: float, loc=(0.0, 0.0, 0.0), vertices: int = 16, mat=None) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, vertices=vertices, location=loc)
    o = bpy.context.active_object
    o.name = name
    if mat:
        assign(o, mat)
    return o


def bevel(obj: bpy.types.Object, width: float = 0.02, segments: int = 2) -> None:
    m = obj.modifiers.new("Bevel", "BEVEL")
    m.width = width
    m.segments = segments
    m.limit_method = "ANGLE"


def shade(obj: bpy.types.Object, flat: bool) -> None:
    if flat:
        obj.data.shade_flat()
    else:
        obj.data.shade_smooth()


def join(objs: list[bpy.types.Object], name: str) -> bpy.types.Object:
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    return o


def origin_to_bottom(obj: bpy.types.Object) -> None:
    """Moves the mesh so its lowest point sits on Z=0 and it is centred on X/Y."""
    pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    minz = min(p.z for p in pts)
    cx = (min(p.x for p in pts) + max(p.x for p in pts)) / 2
    cy = (min(p.y for p in pts) + max(p.y for p in pts)) / 2
    obj.location -= Vector((cx, cy, minz))
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)


# ---------------------------------------------------------------------------------- report
def _meshes() -> list[bpy.types.Object]:
    return [o for o in bpy.context.scene.objects if o.type == "MESH"]


def triangles() -> int:
    dg = bpy.context.evaluated_depsgraph_get()
    total = 0
    for o in _meshes():
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        total += len(me.loop_triangles)
        ev.to_mesh_clear()
    return total


def bounds() -> tuple[Vector, Vector]:
    pts = [o.matrix_world @ Vector(c) for o in _meshes() for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


# ---------------------------------------------------------------------------------- output
def export_glb(path: str) -> None:
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in bpy.context.scene.objects:
        if o.type in {"MESH", "ARMATURE", "EMPTY"}:
            o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(path), export_format="GLB", use_selection=True,
        export_yup=True, export_apply=True, export_animations=True,
        export_cameras=False, export_lights=False,
    )


def render_preview(path: str, size: int = 512) -> None:
    """Cycles on the CPU: works headless on any machine (no GPU or display needed)."""
    scene = bpy.context.scene
    lo, hi = bounds()
    center = (lo + hi) / 2
    radius = max((hi - lo).length / 2, 0.1)

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 50
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam)
    direction = Vector((1.0, -1.25, 0.8)).normalized()
    cam.location = center + direction * radius * 3.2
    cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam

    sun_data = bpy.data.lights.new("PreviewSun", "SUN")
    sun_data.energy = 3.5
    sun = bpy.data.objects.new("PreviewSun", sun_data)
    sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(35))
    scene.collection.objects.link(sun)

    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    if hasattr(world, "use_nodes") and not world.use_nodes:
        world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.55, 0.6, 0.68, 1.0)
    bg.inputs["Strength"].default_value = 0.8

    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.cycles.device = "CPU"
    scene.render.resolution_x = size
    scene.render.resolution_y = size
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    scene.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)


def finish(a: argparse.Namespace, name: str) -> None:
    """Export, preview, report. Exits with code 1 if the triangle budget is exceeded."""
    tris = triangles()
    lo, hi = bounds()
    size = hi - lo
    mats = sorted({s.material.name for o in _meshes() for s in o.material_slots if s.material})
    export_glb(a.out)
    if a.preview:
        render_preview(a.preview, a.size)
    report = {
        "asset": name, "file": a.out, "triangles": tris,
        "size_m": [round(size.x, 3), round(size.y, 3), round(size.z, 3)],
        "materials": mats, "preview": a.preview or None,
        "within_budget": (a.max_tris == 0 or tris <= a.max_tris),
    }
    print("ASSET_REPORT " + json.dumps(report), flush=True)
    if not report["within_budget"]:
        print(f"ERROR: {name} has {tris} triangles, budget {a.max_tris}", file=sys.stderr, flush=True)
        sys.exit(1)
