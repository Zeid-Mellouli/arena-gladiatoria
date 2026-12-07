"""Kit of the static Albion decor (ADR 006): a painted atlas, one material per asset, bevelled or lofted
pieces, then one object per name so the game can find the parts.

Blender axes: -Y = front, +Z = up (GLB / three.js: front +Z, up +Y). Authored in metres.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools", "blender", "lib"))
import _paint as paint  # noqa: E402
import gamedev_blender as gb  # noqa: E402

V = Vector
a = rng = MAT = None
ATLAS, pieces = {}, {}
SIZE = 512


def paint_tile(w, h, cols, grain=1.0):
    lo, mid, hi = (paint.rgb(c) for c in cols)
    v = np.linspace(0, 1, h)[:, None, None]
    t = np.where(v < 0.45, lo + (mid - lo) * (v / 0.45), mid + (hi - mid) * np.clip((v - 0.45) / 0.55, 0, 1))
    t = np.repeat(t, w, axis=1).astype(np.float32)
    k = w * h / (128 * 128) * grain
    paint.strokes(t, rng, [lo, mid, mid, hi], int(55 * k), 34, 9, math.pi / 2, 0.45, 0.55)
    paint.strokes(t, rng, [hi, lo], int(22 * k), 20, 4, math.pi / 2, 0.6, 0.6)
    return t


def setup(name, size, tiles, decorate=None, rough=0.88, seed=7):
    """tiles: name -> ((x, y, w, h), (shadow, mid, light)); decorate(name, tile, w, h) paints in place."""
    global a, rng, MAT, SIZE
    SIZE = size
    ATLAS.update(tiles)
    a = gb.args()
    gb.reset_scene()
    rng = np.random.default_rng(seed)
    atlas = paint.canvas(size, size, "#808080")
    for key, ((x, y, w, h), cols) in tiles.items():
        tile = paint_tile(w, h, cols)
        if decorate:
            decorate(key, tile, w, h)
        atlas[y:y + h, x:x + w] = tile
    image = paint.save(atlas, f"{name}_atlas")
    MAT = gb.material("Mat", "#ffffff", roughness=rough)
    nt = MAT.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = image
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return atlas


def tile_uv(tile, u, v):
    x, y, w, h = ATLAS[tile][0]
    u = min(max(u, 0.0), 1.0)
    v = min(max(v, 0.0), 1.0)
    return ((x + 2 + u * (w - 4)) / SIZE, (y + 2 + v * (h - 4)) / SIZE)


def add(bm, obj, tile, bevel=0.0, front=None, smooth=False, recalc=True):
    """Adds a bmesh to the object `obj`. UVs: box projection fitted to the piece, per face.
    front=(tile, x0, x1, z0, z1): faces turned to -Y take a planar front projection of that tile."""
    if recalc:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel:
        edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.6]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", profile=0.5, clamp_overlap=True)
    bm.normal_update()
    lo = V([min(v.co[i] for v in bm.verts) for i in range(3)])
    hi = V([max(v.co[i] for v in bm.verts) for i in range(3)])
    size = V([max(hi[i] - lo[i], 1e-4) for i in range(3)])
    layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        n = f.normal
        for loop in f.loops:
            c = loop.vert.co
            r = [(c[i] - lo[i]) / size[i] for i in range(3)]
            if front and n.y < -0.3:
                t, x0, x1, z0, z1 = front
                loop[layer].uv = tile_uv(t, (c.x - x0) / (x1 - x0), (c.z - z0) / (z1 - z0))
            elif abs(n.z) > 0.7:
                loop[layer].uv = tile_uv(tile, r[0], 0.7 + 0.3 * r[1])
            else:
                u = r[0] if abs(n.y) > abs(n.x) else r[1]
                loop[layer].uv = tile_uv(tile, u, r[2])
    me = bpy.data.meshes.new(obj)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(MAT)
    if smooth:
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(42))
    else:
        me.shade_flat()
    o = bpy.data.objects.new(obj, me)
    bpy.context.scene.collection.objects.link(o)
    pieces.setdefault(obj, []).append(o)


def box(center, size, rot=None):
    bm = bmesh.new()
    m = Matrix.Translation(center) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((*size, 1))
    bmesh.ops.create_cube(bm, size=1, matrix=m)
    return bm


def loft(rings, n, bottom=True, top=True, turn=0.0):
    """Vertical-ish loft. rings: (center, rx, ry)."""
    bm = bmesh.new()
    loops = [[bm.verts.new(V(c) + V((rx * math.cos(t), ry * math.sin(t), 0)))
              for t in ((i + turn) * math.tau / n for i in range(n))] for c, rx, ry in rings]
    for p, q in zip(loops, loops[1:]):
        for i in range(n):
            bm.faces.new((p[i], p[(i + 1) % n], q[(i + 1) % n], q[i]))
    if bottom:
        bm.faces.new(loops[0][::-1])
    if top:
        bm.faces.new(loops[-1])
    return bm


def finish(name):
    """One object per key of `pieces`, then GLB, preview and report."""
    for key, objs in pieces.items():
        o = gb.join(objs, key) if len(objs) > 1 else objs[0]
        o.name = key
    gb.finish(a, name)
