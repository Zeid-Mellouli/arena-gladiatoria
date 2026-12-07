"""Quadruped kit of the arena beasts (M7): same painted atlas, materials and rigid binding as _character.py.

Same axes and units as the characters: +X = left, -Y = forward (GLB +Z), +Z up, metres, origin on the sand under
the body. Authored at final size. ch.bake() and ch.finish() are reused: this module plugs its own skeleton and pose
solver into them. Clips: idle, walk, attack, hurt, death, at 60 fps so that the server's timings are whole frames.

Pose: dict of tuples. A bone name -> (rx, ry, rz) degrees relative to its parent (+rx tips the front down);
"off"/"root": body offset in metres / rotation; "FL", "FR", "HL", "HR": offset of that ankle from rest (the feet stay
planted when the body moves); "pFL".. : paw pitch; "limp": (0..1,) legs go slack (death).
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Quaternion

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _character as ch  # noqa: E402
from _character import V, add_piece, loft, rot, tile_uv  # noqa: E402

FPS = 60
BONES = []  # name, parent, pivot, tail
PIVOT, PARENT, TAIL = {}, {}, {}
LEGS = {}  # key -> (upper, lower, paw, knee direction on Y)
body = None


def setup(name, tiles, decorate=None):
    ch.FPS = FPS
    ch.setup(name, 1.0, tiles, decorate)


def bone(name, parent, pivot, tail):
    BONES.append((name, parent, V(pivot), V(tail)))
    PIVOT[name], PARENT[name], TAIL[name] = V(pivot), parent, V(tail)


def leg(key, parent, top, mid, ankle, toe, bend):
    """One leg on the left side (x > 0) or right side, as three bones."""
    names = (f"upper{key}", f"lower{key}", f"paw{key}")
    bone(names[0], parent, top, mid)
    bone(names[1], names[0], mid, ankle)
    bone(names[2], names[1], ankle, toe)
    LEGS[key] = (*names, bend)


# ============================================================ shapes
def tube(points, n, name, bone_name, tile, mat=None, smooth=True, bevel=0.0):
    """Loft through [(point, radius_side, radius_up), ...]; the rings follow the path."""
    rings = []
    for i, (p, rx, rz) in enumerate(points):
        d = (V(points[min(i + 1, len(points) - 1)][0]) - V(points[max(i - 1, 0)][0])).normalized()
        side = V((1, 0, 0)) if abs(d.x) < 0.9 else V((0, 1, 0))
        side = (side - d * side.dot(d)).normalized()
        rings.append((V(p), side * rx, d.cross(side).normalized() * rz))
    add_piece(loft(rings, n), name, bone_name, tile, mat, bevel, smooth)
    return ch.pieces[-1]


def blob(center, radii, name, bone_name, tile, sub=2, jag=0.0, smooth=True, turn=None):
    """Icosphere squashed to radii; jag pushes every other vertex out (fur tufts)."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    for i, v in enumerate(bm.verts):
        k = 1.0 + (jag * (1.0 if i % 2 else -0.35) * (0.6 + 0.4 * math.sin(i * 12.9898)) if jag else 0.0)
        co = V((v.co.x * radii[0], v.co.y * radii[1], v.co.z * radii[2])) * k
        v.co = (turn @ co if turn else co) + V(center)
    add_piece(bm, name, bone_name, tile, None, 0.0, smooth)
    return ch.pieces[-1]


def remap(obj, tile, fn):
    """Replaces the UVs of a piece: fn(co) -> (u, v) in the tile."""
    me = obj.data
    layer = me.uv_layers[0].data
    for loop in me.loops:
        layer[loop.index].uv = tile_uv(tile, *fn(me.vertices[loop.vertex_index].co))


def wrap(obj, tile, y0, y1, zc):
    """Hide mapping: u along the body, v from the belly (0) up to the spine (1)."""
    remap(obj, tile, lambda c: ((c.y - y0) / (y1 - y0), math.atan2(c.z - zc, abs(c.x) + 1e-6) / math.pi + 0.5))


# ============================================================ rig and poses
def make_rig(name):
    global body
    body = ch.gb.join(ch.pieces, name)
    data = bpy.data.armatures.new("Rig")
    rig = bpy.data.objects.new("Rig", data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for bname, parent, head, tail in BONES:
        b = data.edit_bones.new(bname)
        b.head, b.tail = head, tail
        if parent:
            b.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    body.parent = rig
    body.modifiers.new("Armature", "ARMATURE").object = rig
    ch.rig, ch.BONES, ch.apply_pose = rig, BONES, apply_pose


ZERO = (0.0, 0.0, 0.0)


def solve(p):
    world, local, pos = {}, {}, {}
    off = V(p.get("off", ZERO))
    leg_bones = {n for spec in LEGS.values() for n in spec[:3]}

    def put(name, w):
        pa = PARENT[name]
        local[name] = (world[pa].inverted() @ w) if pa else w
        world[name] = w
        pos[name] = pos[pa] + world[pa] @ (PIVOT[name] - PIVOT[pa]) if pa else PIVOT[name] + off

    for name, parent, *_ in BONES:
        if name not in leg_bones:
            q = rot(p.get(name, ZERO))
            put(name, world[parent] @ q if parent else rot(p.get("root", ZERO)))
    limp = p.get("limp", (0.0,))[0]
    for key, (up, low, paw, bend) in LEGS.items():
        base = world[PARENT[up]]
        top = pos[PARENT[up]] + base @ (PIVOT[up] - PIVOT[PARENT[up]])
        l1, l2 = (PIVOT[low] - PIVOT[up]).length, (PIVOT[paw] - PIVOT[low]).length
        to = PIVOT[paw] + V(p.get(key, ZERO)) - top
        d = min(max(to.length, abs(l1 - l2) + 0.005), l1 + l2 - 0.001)
        n = to.normalized()
        pole = V((0, bend, 0))
        side = (pole - n * pole.dot(n)).normalized()
        c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)
        mid = top + (n * c + side * math.sqrt(max(0.0, 1 - c * c))) * l1
        for name, aim in ((up, mid - top), (low, top + n * d - mid)):
            current = world[PARENT[name]]
            rest = (TAIL[name] - PIVOT[name]).normalized()
            wanted = (current @ rest).rotation_difference(aim.normalized()) @ current
            slack = current @ rot(p.get("s" + name, ZERO))
            put(name, wanted.slerp(slack, limp))
        flat = rot((p.get("p" + key, (0.0,))[0], 0, 0))
        put(paw, flat.slerp(world[low], limp))
    return local, off


def apply_pose(p, ground=False):
    local, off = solve(p)
    rig = ch.rig
    out = {}
    for name, *_ in BONES:
        pb = rig.pose.bones[name]
        rest = pb.bone.matrix_local.to_quaternion()
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = rest.inverted() @ local[name] @ rest
        # root pivot is (0,0,0): the offset is the bone's own location.
        pb.location = (rest.inverted() @ off) if name == "root" else V((0, 0, 0))
        out[name] = pb
    if ground:  # lay the lowest point of the skin on the sand
        bpy.context.view_layer.update()
        ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
        me = ev.to_mesh()
        low = min(v.co.z for v in me.vertices)
        ev.to_mesh_clear()
        rest = rig.pose.bones["root"].bone.matrix_local.to_quaternion()
        rig.pose.bones["root"].location += rest.inverted() @ V((0, 0, -low))
    return out


def mix(p, q, k):
    out = {}
    for key in {**p, **q}:
        a, b = p.get(key), q.get(key)
        a = a if a is not None else (0.0,) * len(b)
        b = b if b is not None else (0.0,) * len(a)
        out[key] = tuple(u + (v - u) * k for u, v in zip(a, b))
    return out


def keyed(keys, t):
    """keys: [(seconds, pose)], smoothstep between them."""
    for (t0, p0), (t1, p1) in zip(keys, keys[1:]):
        if t0 <= t <= t1:
            return mix(p0, p1, ch.smooth((t - t0) / (t1 - t0)))
    return keys[-1][1]


def gait(u, stride, lift, duty):
    """One foot over a cycle: (dy, dz, paw pitch). u in 0..1; stance slides back, swing lifts and reaches forward."""
    u %= 1.0
    if u < duty:
        return -stride / 2 + stride * u / duty, 0.0, 0.0
    k = (u - duty) / (1 - duty)
    return stride / 2 - stride * ch.smooth(k), lift * math.sin(k * math.pi), 45 * math.sin(k * math.pi)


def finish(name, clips, panels, game_pose, **kw):
    """clips: name -> (seconds, pose at seconds, snap to ground). Bakes, checks, exports, renders the sheet."""
    ch.bake({n: (round(s * FPS), lambda f, at=at: at(f / FPS), g) for n, (s, at, g) in clips.items()})
    ch.finish(name, panels, game_pose, **kw)


__all__ = ["V", "Matrix", "Quaternion", "bone", "leg", "tube", "blob", "remap", "wrap"]
