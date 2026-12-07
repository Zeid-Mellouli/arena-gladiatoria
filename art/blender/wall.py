"""Arena wall kit (ADR 006), instanced by the game (src/view/wall.ts):
  wall   : one 2.4 m bay of painted stone blocks with an arch, plinth and cornice, 3 m high, front -Y
  torch  : iron bracket and bronze bowl; the flame is drawn by the game (origin on the wall face)
  banner : red cloth with a gold wreath, hung inside an arch
"""
import math
import os
import sys

import bmesh
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _decor as d  # noqa: E402
from _decor import V, add, box, loft  # noqa: E402

W, FACE = 2.4, -0.5


def decorate(key, t, w, h):
    p = d.paint

    def line(x0, y0, x1, y1, col):
        t[max(0, y0):min(h, y1), max(0, x0):min(w, x1)] = p.rgb(col)

    if key == "blocks":
        rows, course = 7, h / 7
        for j in range(rows):
            y0, y1 = int(j * course), int((j + 1) * course)
            x = -(j % 2) * 40
            while x < w:
                bw = int(d.rng.uniform(62, 96))
                a, b = max(0, x), min(w, x + bw)
                if b > a:
                    t[y0:y1, a:b] *= d.rng.uniform(0.86, 1.12)
                    line(a, y1 - 5, b, y1 - 1, "#f7e8c8")    # lit upper bevel
                    line(a, y0, b, y0 + 6, "#9c805e")        # shaded lower bevel
                    line(a, y0, a + 4, y1, "#8a6e50")        # mortar
                    line(a + 4, y0 + 6, a + 8, y1 - 5, "#f0ddb8")
                x += bw
        for _ in range(60):
            p.stamp(t, d.rng.uniform(0, w), d.rng.uniform(0, h), d.rng.uniform(4, 16), 3, d.rng.uniform(0, 3.1),
                    p.rgb("#8a6e50"), 0.7)
    elif key == "niche":
        for j in range(1, 8):
            line(0, j * h // 8, w, j * h // 8 + 3, "#6a4c38")
        t[int(h * 0.72):] *= 0.78
    elif key == "banner":
        line(0, 0, 9, h, "#ecb83a")
        line(w - 9, 0, w, h, "#ecb83a")
        line(0, h - 12, w, h, "#ecb83a")
        for i in range(18):
            a = i / 18 * math.tau
            p.stamp(t, w / 2 + math.cos(a) * 30, h * 0.58 + math.sin(a) * 30, 20, 9, a + 1.2, p.rgb("#ffd966"), 1.0,
                    soft=0.15)
        p.stamp(t, w / 2, h * 0.58, 22, 22, 0, p.rgb("#ffe58a"), 1.0, soft=0.15)


d.setup("wall", 512, {
    "blocks": ((0, 0, 384, 448), ("#9c7e5c", "#bd9e76", "#d8bc92")),
    "niche": ((384, 192, 128, 256), ("#4e3628", "#6e4e38", "#8a664a")),
    "stone": ((384, 64, 128, 128), ("#a8906e", "#cfb892", "#ecdab4")),
    "banner": ((384, 448, 128, 64), ("#8a1812", "#c62e24", "#ea5c44")),
    "cloth": ((384, 0, 128, 64), ("#8a1812", "#c62e24", "#ea5c44")),
    "iron": ((0, 448, 128, 64), ("#2c2a30", "#55525c", "#8e8a96")),
    "bronze": ((128, 448, 128, 64), ("#7a5220", "#bd8836", "#f2cc6c")),
}, decorate)

FRONT = ("blocks", -W / 2, W / 2, 0.0, 2.75)

# ------------------------------------------------------------ wall bay: face with an arched opening
HALF, SPRING, RISE = 0.7, 1.55, 0.7


def outline(n=8):
    """Arch opening from the bottom left, over the top, to the bottom right (x, z)."""
    pts = [(-HALF, 0.0)]
    pts += [(-math.cos(i / n * math.pi) * HALF, SPRING + math.sin(i / n * math.pi) * RISE) for i in range(n + 1)]
    return pts + [(HALF, 0.0)]


def face():
    bm = bmesh.new()
    inner = outline()
    outer = [(-W / 2, 0.0), (-W / 2, SPRING)]
    outer += [(-W / 2 + W * i / 8, 2.75) for i in range(1, 8)]
    outer += [(W / 2, SPRING), (W / 2, 0.0)]
    i_v = [bm.verts.new((x, FACE, z)) for x, z in inner]
    o_v = [bm.verts.new((x, FACE, z)) for x, z in outer]
    for k in range(len(inner) - 1):
        bm.faces.new((o_v[k], i_v[k], i_v[k + 1], o_v[k + 1]))
    back = [bm.verts.new((x, FACE + 0.3, z)) for x, z in inner]
    for k in range(len(inner) - 1):  # reveal
        bm.faces.new((i_v[k], back[k], back[k + 1], i_v[k + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if abs(f.normal.y) > 0.9 and f.normal.y > 0:
            f.normal_flip()
    return bm


add(face(), "wall", "stone", front=FRONT, recalc=False)
niche = bmesh.new()
niche.faces.new([niche.verts.new((x, FACE + 0.3, z)) for x, z in outline()][::-1])
add(niche, "wall", "niche", front=("niche", -HALF, HALF, 0.0, SPRING + RISE), recalc=False)
# voussoirs and keystone
for i in range(7):
    a = (i + 0.5) / 7 * math.pi
    c = V((-math.cos(a) * (HALF + 0.1), FACE - 0.03, SPRING + math.sin(a) * (RISE + 0.1)))
    turn = Matrix.Rotation(a - math.pi / 2, 4, "Y")
    big = 1.25 if i == 3 else 1.0
    add(box(c, (0.3, 0.14 * big, 0.2 * big), turn), "wall", "stone")
for s in (-1, 1):  # imposts, pilasters
    add(box(V((s * (HALF + 0.1), FACE - 0.03, SPRING - 0.07)), (0.28, 0.16, 0.14)), "wall", "stone", 0.025)
    add(box(V((s * (W / 2 - 0.13), FACE - 0.05, 1.37)), (0.26, 0.12, 2.74)), "wall", "stone", 0.03)
add(box(V((0, 0, 2.87)), (W, 1.2, 0.26)), "wall", "stone", 0.05)           # cornice
add(box(V((0, FACE - 0.02, 2.7)), (W, 0.1, 0.1)), "wall", "stone")
for s in (-1, 1):                                                         # plinth beside the arch
    add(box(V((s * 0.96, FACE - 0.07, 0.13)), (0.5, 0.16, 0.26)), "wall", "stone", 0.03)
add(box(V((0, 0.45, 1.37)), (W, 0.1, 2.74)), "wall", "blocks")             # back (seen from the stands side)

# ------------------------------------------------------------ torch (origin: on the wall face)
add(box(V((0, -0.03, 0.0)), (0.16, 0.06, 0.42)), "torch", "iron", 0.015)
add(box(V((0, -0.14, -0.06)), (0.07, 0.3, 0.07), Matrix.Rotation(math.radians(35), 4, "X")), "torch", "iron")
add(loft([((0, -0.26, -0.18), 0.035, 0.035), ((0, -0.26, 0.2), 0.06, 0.06)], 6), "torch", "iron")
add(loft([((0, -0.26, 0.18), 0.07, 0.07), ((0, -0.26, 0.3), 0.17, 0.17), ((0, -0.26, 0.34), 0.16, 0.16)], 8),
    "torch", "bronze")

# ------------------------------------------------------------ banner (origin: on the niche, top)
cloth = bmesh.new()
pts = [(-0.4, 0.0), (0.4, 0.0), (0.4, -1.25), (0.0, -1.02), (-0.4, -1.25)]
cloth.faces.new([cloth.verts.new((x, -0.02, z)) for x, z in pts][::-1])
add(cloth, "banner", "cloth", front=("banner", -0.4, 0.4, -0.64, 0.0), recalc=False)
add(box(V((0, -0.04, 0.02)), (0.94, 0.07, 0.07)), "banner", "bronze")
d.finish("wall")
