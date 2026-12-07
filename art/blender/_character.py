"""Shared kit of the rigged Albion characters (ADR 006): painted 512x512 atlas, materials Mat + Metal,
17 rigid-bound bones (ADR 001), pose solver, clip baking and game-camera preview sheets.

Blender axes: +X = character's left, -Y = forward, +Z = up (GLB: forward +Z, left +X).
Everything is authored at 1.90 m and scaled by S, the final in-game size. One Blender process builds one
character, so the module keeps its state (S, atlas, pieces, rig) in globals set by setup().
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools", "blender", "lib"))
import _paint as paint  # noqa: E402
import gamedev_blender as gb  # noqa: E402

FPS = 30
V = Vector
S = 1.0
ATLAS = {}
a = rng = atlas = atlas_img = MAT = METAL = rig = None
pieces = []

def paint_tile(w, h, cols):
    lo, mid, hi = (paint.rgb(c) for c in cols)
    t = paint.canvas(w, h, cols[1])
    v = np.linspace(0, 1, h)[:, None, None]
    # Painted light: darker at the bottom, brighter at the top.
    t = np.where(v < 0.45, lo + (mid - lo) * (v / 0.45), mid + (hi - mid) * np.clip((v - 0.45) / 0.55, 0, 1))
    t = np.repeat(t, w, axis=1).astype(np.float32)
    k = w * h / (128 * 128)
    paint.strokes(t, rng, [lo, mid, mid, hi], int(55 * k), 34, 9, math.pi / 2, 0.45, 0.6)
    paint.strokes(t, rng, [hi, lo], int(22 * k), 20, 4, math.pi / 2, 0.6, 0.7)
    return t


def setup(name, scale, tiles, decorate=None):
    """tiles: name -> ((x, y, w, h), (shadow, mid, light)); decorate(name, tile, w, h, cols) -> tile."""
    global S, a, rng, atlas, atlas_img, MAT, METAL
    S = scale
    ATLAS.update(tiles)
    a = gb.args()
    gb.reset_scene()
    rng = np.random.default_rng(42)
    atlas = paint.canvas(512, 512, "#000000")
    for key, ((x, y, w, h), cols) in ATLAS.items():
        tile = paint_tile(w, h, cols)
        if decorate:
            tile = decorate(key, tile, w, h, cols)
        atlas[y:y + h, x:x + w] = tile
    atlas_img = paint.save(atlas, f"{name}_atlas")
    MAT = make_mat("Mat", 0.85, 0.0)
    METAL = make_mat("Metal", 0.42, 0.35)


def make_mat(name, rough, metal):
    m = gb.material(name, "#ffffff", roughness=rough, metallic=metal)
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = atlas_img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return m


# ============================================================ rig (bible 2.5)
# ============================================================ rig (bible 2.5)
FIST_L, FIST_R = V((0.774, 0, 1.006)), V((-0.774, 0, 1.006))
BONES = [  # name, parent, pivot, tail
    ("root", None, V((0, 0, 0)), V((0, 0, 0.25))),
    ("hips", "root", V((0, 0, 0.95)), V((0, 0, 1.08))),
    ("spine", "hips", V((0, 0, 1.08)), V((0, 0, 1.28))),
    ("chest", "spine", V((0, 0, 1.28)), V((0, 0, 1.55))),
    ("head", "chest", V((0, 0, 1.55)), V((0, 0, 1.90))),
    ("upperArm_L", "chest", V((0.30, 0, 1.48)), V((0.53, 0, 1.25))),
    ("foreArm_L", "upperArm_L", V((0.53, 0, 1.25)), V((0.71, 0, 1.07))),
    ("hand_L", "foreArm_L", V((0.71, 0, 1.07)), FIST_L),
    ("upperArm_R", "chest", V((-0.30, 0, 1.48)), V((-0.53, 0, 1.25))),
    ("foreArm_R", "upperArm_R", V((-0.53, 0, 1.25)), V((-0.71, 0, 1.07))),
    ("hand_R", "foreArm_R", V((-0.71, 0, 1.07)), FIST_R),
    ("thigh_L", "hips", V((0.14, 0, 0.90)), V((0.14, 0, 0.48))),
    ("shin_L", "thigh_L", V((0.14, 0, 0.48)), V((0.14, 0, 0.06))),
    ("thigh_R", "hips", V((-0.14, 0, 0.90)), V((-0.14, 0, 0.48))),
    ("shin_R", "thigh_R", V((-0.14, 0, 0.48)), V((-0.14, 0, 0.06))),
    ("weapon", "hand_R", FIST_R, FIST_R + V((0, -0.2, 0))),
    ("offhand", "hand_L", FIST_L, FIST_L + V((0, -0.2, 0))),
]
PIVOT = {n: p for n, _, p, _ in BONES}
PARENT = {n: pa for n, pa, _, _ in BONES}
TAIL = {n: t for n, _, _, t in BONES}

# ============================================================ mesh pieces
def tile_uv(tile, u, v):
    x, y, w, h = ATLAS[tile][0]
    u = min(max(u, 0.0), 1.0)
    v = min(max(v, 0.0), 1.0)
    return ((x + 3 + u * (w - 6)) / 512, (y + 3 + v * (h - 6)) / 512)


def add_piece(bm, name, bone, tile, mat=None, bevel=0.0, smooth=True, uv="auto"):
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
            if uv == "disc":      # shield face: planar, front on
                loop[layer].uv = tile_uv(tile, r[0], r[2])
            elif uv == "cape":    # hem at the bottom
                loop[layer].uv = tile_uv(tile, r[0], r[2])
            elif uv == "blade":   # bright centre line along the blade
                loop[layer].uv = tile_uv(tile, r[1], 0.55 + 0.45 * r[0])
            elif n.z > 0.6:       # tops catch the light
                loop[layer].uv = tile_uv(tile, r[0], 0.8 + 0.2 * r[1])
            else:
                u = r[0] if abs(n.y) > abs(n.x) else r[1]
                loop[layer].uv = tile_uv(tile, u, 0.06 + 0.82 * r[2])
    for v in bm.verts:
        v.co *= S
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat or MAT)
    if smooth:
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(42))
    else:
        me.shade_flat()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.vertex_groups.new(name=bone).add(range(len(me.vertices)), 1.0, "REPLACE")
    pieces.append(o)


def loft(rings, n, caps=True, closed=False):
    """rings: list of (center, axis_u, axis_v); axis lengths are the radii."""
    bm = bmesh.new()
    loops = []
    for c, u, w in rings:
        loops.append([bm.verts.new(c + u * math.cos(t) + w * math.sin(t))
                      for t in ((i + 0.5) * math.tau / n for i in range(n))])
    for p, q in zip(loops, loops[1:]):
        for i in range(n):
            bm.faces.new((p[i], p[(i + 1) % n], q[(i + 1) % n], q[i]))
    if closed:
        p, q = loops[-1], loops[0]
        for i in range(n):
            bm.faces.new((p[i], p[(i + 1) % n], q[(i + 1) % n], q[i]))
    elif caps:
        bm.faces.new(loops[0])
        bm.faces.new(loops[-1])
    return bm


def column(spec, n, x=0.0, y=0.0):
    """Vertical loft: spec = [(z, rx, ry), ...]."""
    return loft([(V((x, y, z)), V((rx, 0, 0)), V((0, ry, 0))) for z, rx, ry in spec], n)


def limb(a_, b_, radii, n=8):
    """Tapered tube between two points; radii = [(fraction, radius), ...]."""
    d = (b_ - a_).normalized()
    u = d.orthogonal().normalized()
    w = d.cross(u)
    return loft([(a_.lerp(b_, f), u * r, w * r) for f, r in radii], n)


def slab(points, depth, axis):
    """Extrudes a 2D outline. axis 'x': points are (y, z); 'z': points are (x, y)."""
    bm = bmesh.new()

    def at(p, d):
        return V((d, p[0], p[1])) if axis == "x" else V((p[0], p[1], d))

    off = depth[1]
    front = [bm.verts.new(at(p, depth[0] - off / 2)) for p in points]
    back = [bm.verts.new(at(p, depth[0] + off / 2)) for p in points]
    bm.faces.new(front)
    bm.faces.new(back[::-1])
    n = len(points)
    for i in range(n):
        bm.faces.new((front[i], back[i], back[(i + 1) % n], front[(i + 1) % n]))
    return bm


def box(center, size, rot=None):
    bm = bmesh.new()
    m = Matrix.Translation(center) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((*size, 1))
    bmesh.ops.create_cube(bm, size=1, matrix=m)
    return bm



def cape_mesh(top=0.33, spread=0.20, length=1.0, jag=0.04, cols=7, back=0.0):
    """Folded shell hanging from the shoulders."""
    bm = bmesh.new()
    rows = 6
    layers = []
    for thick in (0.0, -0.028):
        grid = []
        for j in range(rows):
            f = j / (rows - 1)
            row = []
            for i in range(cols):
                k = i / (cols - 1) * 2 - 1
                half = top + spread * f
                fold = math.cos(k * math.pi * 2.5) * 0.045 * f
                y = back + 0.215 + 0.30 * f ** 0.85 + fold - 0.07 * k * k * (1 - f * 0.4) + thick
                if j == 0:
                    y = back + 0.17 - 0.07 * k * k + thick
                z = 1.55 - length * f + (jag * abs(math.sin(k * 5)) if j == rows - 1 else 0)
                row.append(bm.verts.new((k * half, y, z)))
            grid.append(row)
        layers.append(grid)
    o, n = layers
    for j in range(rows - 1):
        for i in range(cols - 1):
            bm.faces.new((o[j][i], o[j][i + 1], o[j + 1][i + 1], o[j + 1][i]))
            bm.faces.new((n[j][i], n[j + 1][i], n[j + 1][i + 1], n[j][i + 1]))
    rim = [(0, i) for i in range(cols)] + [(j, cols - 1) for j in range(1, rows)]
    rim += [(rows - 1, i) for i in range(cols - 2, -1, -1)] + [(j, 0) for j in range(rows - 2, 0, -1)]
    for k, (j, i) in enumerate(rim):
        j2, i2 = rim[(k + 1) % len(rim)]
        bm.faces.new((o[j][i], n[j][i], n[j2][i2], o[j2][i2]))
    return bm


def make_rig(name):
    """Joins the pieces into one mesh and binds it to the shared skeleton."""
    global rig
    body = gb.join(pieces, name)
    arm_data = bpy.data.armatures.new("Rig")
    rig = bpy.data.objects.new("Rig", arm_data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, parent, head, tail in BONES:
        b = arm_data.edit_bones.new(name)
        b.head, b.tail = head * S, tail * S
        if parent:
            b.parent = arm_data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    body.parent = rig
    body.modifiers.new("Armature", "ARMATURE").object = rig
    return body


# ============================================================ poses
def F(right, fwd, up):
    """Direction in character terms."""
    return V((-right, -fwd, up)).normalized()


def frame(main, up):
    y = main.normalized()
    z = (up - y * up.dot(y)).normalized()
    return Matrix((y.cross(z), y, z)).transposed()


REST_FRAME = frame(V((0, -1, 0)), V((0, 0, 1)))


def pose(base, **kw):
    p = dict(base)
    p.update(kw)
    return p


def mix(p, q, k):
    out = {}
    for key in p:
        if key in ("aR", "aL", "sword", "shield"):
            out[key] = tuple(u.lerp(v, k).normalized() for u, v in zip(p[key], q[key]))
        else:
            out[key] = tuple(u + (v - u) * k for u, v in zip(p[key], q[key]))
    return out


def rot(deg):
    return Euler([math.radians(d) for d in deg], "XYZ").to_quaternion()


def second_hand(world, local, put, dist, weight):
    """Two-bone IK: brings the left fist onto the weapon shaft."""
    def at(bone):
        chain = []
        while bone:
            chain.append(bone)
            bone = PARENT[bone]
        pos = V((0, 0, 0))
        for child, pa in zip(chain, chain[1:]):
            pos += world[pa] @ (PIVOT[child] - PIVOT[pa])
        return pos

    fist = at("weapon")
    target = fist + world["weapon"] @ V((0, -dist, 0))
    sh = at("upperArm_L")
    l1 = (PIVOT["foreArm_L"] - PIVOT["upperArm_L"]).length
    l2 = (FIST_L - PIVOT["foreArm_L"]).length
    to = target - sh
    d = min(max(to.length, abs(l1 - l2) + 0.01), l1 + l2 - 0.001)
    n = to.normalized()
    pole = world["chest"] @ V((0.7, 0.2, -0.7))
    side = (pole - n * pole.dot(n)).normalized()
    ca = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)
    elbow = sh + (n * ca + side * math.sqrt(max(0.0, 1 - ca * ca))) * l1
    for bone, aim in (("upperArm_L", elbow - sh), ("foreArm_L", sh + n * d - elbow)):
        current = world[PARENT[bone]]
        rest = (TAIL[bone] - PIVOT[bone]).normalized()
        wanted = (current @ rest).rotation_difference(aim.normalized()) @ current
        free = world[PARENT[bone]] @ local[bone]
        put(bone, free.slerp(wanted, min(weight, 1.0)))


def solve(p, ground=True):
    """Pose to per-bone local rotations (character axes) and the root offset."""
    R = rot(p["root"])
    world, local = {}, {}

    def put(bone, w):
        pa = PARENT[bone]
        local[bone] = (world[pa].inverted() @ w) if pa else w
        world[bone] = w

    def rel(bone, deg):
        pa = PARENT[bone]
        put(bone, (world[pa] if pa else Quaternion()) @ rot(deg))

    rel("root", p["root"])
    for bone, key in (("hips", "hips"), ("spine", "spine"), ("chest", "chest"), ("head", "head"),
                      ("thigh_L", "thL"), ("shin_L", "shL"), ("thigh_R", "thR"), ("shin_R", "shR")):
        rel(bone, p[key])
    for side, key in (("L", "aL"), ("R", "aR")):
        for bone, target in zip((f"upperArm_{side}", f"foreArm_{side}"), p[key]):
            current = world[PARENT[bone]]
            rest = (TAIL[bone] - PIVOT[bone]).normalized()
            # Smallest turn from where the parent carries the bone to the wanted direction.
            put(bone, (current @ rest).rotation_difference(R @ target) @ current)
        rel(f"hand_{side}", (0, 0, 0))
    main, up = p["sword"]
    put("weapon", R @ (frame(main, up) @ REST_FRAME.inverted()).to_quaternion())
    normal, up = p["shield"]
    put("offhand", R @ (frame(normal, up) @ REST_FRAME.inverted()).to_quaternion())

    if p.get("g2", (0, 0))[1] > 0:
        second_hand(world, local, put, *p["g2"])
        rel("hand_L", (0, 0, 0))
        put("offhand", R @ (frame(normal, up) @ REST_FRAME.inverted()).to_quaternion())

    off = V((p["off"][0], p["off"][1], p["off"][2])) * S
    if ground:  # keep the lowest sole on the sand
        low = []
        for side in "LR":
            pos = {"root": V((0, 0, 0))}
            chain = ["root", "hips", f"thigh_{side}", f"shin_{side}"]
            for pa, bone in zip(chain, chain[1:]):
                pos[bone] = pos[pa] + world[pa] @ (PIVOT[bone] - PIVOT[pa])
            shin = f"shin_{side}"
            for y in (-0.22, 0.09):
                point = V((PIVOT[shin].x, y, 0.0))
                low.append((pos[shin] + world[shin] @ (point - PIVOT[shin])).z)
        off.z += -min(low) * S
    return local, off


def apply_pose(p, ground=True):
    local, off = solve(p, ground)
    out = {}
    for name, *_ in BONES:
        pb = rig.pose.bones[name]
        rest = pb.bone.matrix_local.to_quaternion()
        q = rest.inverted() @ local[name] @ rest
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = q
        pb.location = (rest.inverted() @ off) if name == "root" else V((0, 0, 0))
        out[name] = pb
    return out


def smooth(k):
    return k * k * (3 - 2 * k)


def keyed(keys, frame_no):
    for (f0, p0), (f1, p1) in zip(keys, keys[1:]):
        if f0 <= frame_no <= f1:
            return mix(p0, p1, smooth((frame_no - f0) / (f1 - f0)))
    return keys[-1][1]


def bake(clips):
    """clips: name -> (last frame, pose at frame, auto ground). One NLA track per clip."""
    scene = bpy.context.scene
    scene.render.fps = FPS
    rig.animation_data_create()
    for name, (last, at, ground) in clips.items():
        action = bpy.data.actions.new(name)
        rig.animation_data.action = action
        previous = {}
        for f in range(last + 1):
            bones = apply_pose(at(f), ground)
            for bname, pb in bones.items():
                if bname in previous:
                    pb.rotation_quaternion.make_compatible(previous[bname])
                previous[bname] = pb.rotation_quaternion.copy()
                pb.keyframe_insert("rotation_quaternion", frame=f)
                if bname == "root":
                    pb.keyframe_insert("location", frame=f)
        track = rig.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 0, action)
        rig.animation_data.action = None
    scene.frame_start, scene.frame_end = 0, 60

    # The exported rest state is the bind pose.
    for pb in rig.pose.bones:
        pb.rotation_quaternion = Quaternion()
        pb.location = V((0, 0, 0))


# ============================================================ previews
def finish(name, panels, game_pose, view=20, dist=11.0, aim=0.9):
    """Exports the GLB, then renders a 4-column pose sheet seen by the game camera (pitch 55, from the south),
    a true in-game size shot and the atlas. panels: (pose, heading, auto ground)."""
    preview = a.preview
    a.preview = ""
    gb.finish(a, name)
    if not preview:
        return
    scene = bpy.context.scene
    rig.animation_data_clear()
    bpy.ops.mesh.primitive_plane_add(size=40)
    floor = bpy.context.active_object
    floor_mat = gb.material("PreviewSand", "#d6ae5c", roughness=1.0)
    sand = "assets/textures/sand_floor.png"
    if os.path.exists(sand):
        nt = floor_mat.node_tree
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(os.path.abspath(sand))
        for d in floor.data.uv_layers.active.data:
            d.uv *= 40 / 6  # 40 m plane, 6 m per tile
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    floor.data.materials.append(floor_mat)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.sensor_fit = "VERTICAL"
    cam = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 3.2
    sun.data.color = (1.0, 0.93, 0.82)
    sun.data.angle = math.radians(3)
    # Low sun from the west-north-west (bible 3.4), shadows toward the lower right.
    sun.rotation_euler = V((0.75, -0.43, -0.64)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    world = bpy.data.worlds.new("W")
    scene.world = world
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.55, 0.65, 0.85, 1.0)
    bg.inputs["Strength"].default_value = 0.8
    scene.view_settings.view_transform = "Standard"
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 20
    scene.cycles.device = "CPU"
    scene.render.image_settings.file_format = "PNG"

    def shot(p, heading, ground, w, h, fov, d, path):
        apply_pose(p, ground)
        rig.rotation_euler = (0, 0, math.radians(heading))
        pitch = math.radians(55)
        target = V((0, 0, aim))
        cam.location = target + V((0, -math.cos(pitch), math.sin(pitch))) * d
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam_data.angle_y = math.radians(fov)
        scene.render.resolution_x, scene.render.resolution_y = w, h
        scene.render.filepath = os.path.abspath(path)
        bpy.ops.render.render(write_still=True)

    tmp = os.path.join(bpy.app.tempdir, "panel.png")
    rows = (len(panels) + 3) // 4
    sheet = np.ones((rows * 400, 4 * 400, 4), dtype=np.float32)
    for i, (p, heading, ground) in enumerate(panels):
        shot(p, heading, ground, 400, 400, view, dist, tmp)
        row, col = i // 4, i % 4
        sheet[(rows - 1 - row) * 400:(rows - row) * 400, col * 400:(col + 1) * 400] = paint.load(tmp)
    paint.save(sheet[..., :3], "sheet", preview)
    # True in-game size: fov 40, distance 17, 1280x720.
    shot(game_pose, 30, True, 1280, 720, 40, 17.0, preview.replace(".png", "_game.png"))
    paint.save(atlas, "atlas_copy", preview.replace(".png", "_atlas.png"))
