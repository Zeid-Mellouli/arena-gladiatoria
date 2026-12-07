"""Imperial box over the north gate (ADR 006): marble floor and balustrade, throne, emperor with gold
laurel and purple toga, two guards, red awnings. Placed by the game at (0, 0, -11).

Coordinates below are given as the game sees them: (x east, y up, z world, north is negative).
The box must stay inside the 1280x720 frame of the wide shot (data/config.json camera.overview: pitch 55,
fov 40, looking at (0, -5) from 26 m; also the combat view of a player near the north wall) and under the top 8 % of the screen: every vertex is checked against
ceiling(z) at the end (and again by tests/unit/decor.test.ts).
"""
import math
import os
import sys

from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _decor as d  # noqa: E402
from _decor import V, add, box, loft  # noqa: E402

ORIGIN_Z = -11.0
FLOOR = 3.06
EMPEROR_SCALE, EMPEROR_BACK, EMPEROR_SINK = 1.4, 0.16, 0.12


DY = [0.0]  # lowers a whole figure


def P(x, y, z):
    return V((x, ORIGIN_Z - z, y + DY[0]))


def block(obj, tile, x, y, z, w, h, depth, bevel=0.03, rot=None, front=None):
    if min(w, h, depth) < 0.15:
        bevel = 0.0  # too thin to show: save the triangles
    add(box(P(x, y, z), (w, depth, h), rot), obj, tile, bevel, front)


def post(obj, tile, x, z, spec, n=8, bottom=True, top=True, front=None, smooth=True):
    """Vertical loft: spec = [(y, rx, rz), ...]."""
    add(loft([(P(x, y, z), rx, rz) for y, rx, rz in spec], n, bottom, top, 0.5 if n == 4 else 0.0),
        obj, tile, 0.0, front, smooth)


def bar(obj, tile, p0, p1, r0, r1, n=6):
    """Tapered limb between two game points."""
    a, b = P(*p0), P(*p1)
    axis = (b - a).normalized()
    u = axis.orthogonal().normalized()
    w = axis.cross(u)
    import bmesh
    bm = bmesh.new()
    loops = [[bm.verts.new(c + (u * math.cos(t) + w * math.sin(t)) * r) for t in (i * math.tau / n for i in range(n))]
             for c, r in ((a, r0), (b, r1))]
    for i in range(n):
        bm.faces.new((loops[0][i], loops[0][(i + 1) % n], loops[1][(i + 1) % n], loops[1][i]))
    bm.faces.new(loops[0][::-1])
    bm.faces.new(loops[1])
    add(bm, obj, tile, smooth=True)


def decorate(key, t, w, h):
    p = d.paint

    def dab(x, y, lx, ly, col, angle=0.0, alpha=1.0):
        p.stamp(t, x * w, y * h, lx * w, ly * h, angle, p.rgb(col), alpha, soft=0.18)

    if key in ("face", "oldface"):
        for s in (-1, 1):
            x = 0.5 + s * 0.19
            dab(x, 0.52, 0.22, 0.18, "#ffffff")
            dab(x - s * 0.02, 0.51, 0.12, 0.16, "#1c120e")
            dab(x, 0.67, 0.28, 0.08, "#4a3024" if key == "face" else "#8c857c", -s * 0.08)
        dab(0.5, 0.39, 0.1, 0.16, "#a8714f", alpha=0.8)
        dab(0.5, 0.2, 0.32, 0.09, "#7c332c")
    elif key == "marble":
        for _ in range(7):
            x, y = d.rng.uniform(0, 1, 2)
            a = d.rng.uniform(0.4, 1.0)
            for k in range(9):
                dab(x + k * 0.05, y + k * 0.03 * a, 0.09, 0.015, "#a8987e", a * 0.5, 0.7)
    elif key in ("purple", "red"):
        dark, light = ("#3f1560", "#a45cd0") if key == "purple" else ("#6e100e", "#f2634a")
        for x in (0.12, 0.34, 0.57, 0.8):
            dab(x, 0.5, 0.09, 1.0, dark, alpha=0.8)
            dab(x + 0.1, 0.5, 0.05, 0.9, light, alpha=0.7)
    elif key == "awning":
        for i in range(4):
            t[:, int(w * (i * 0.25)):int(w * (i * 0.25 + 0.07))] = p.rgb("#e9b93e")
            t[:, int(w * (i * 0.25 + 0.07)):int(w * (i * 0.25 + 0.09))] = p.rgb("#6e100e")
    elif key == "backdrop":
        for x in (0.1, 0.35, 0.62, 0.86):
            dab(x, 0.5, 0.08, 1.0, "#0e050c", alpha=0.8)
    elif key == "gold":
        dab(0.3, 0.7, 0.5, 0.2, "#fff3b0", 0.5, 0.8)


def grid(i, j, cols):
    return ((i * 128, j * 128, 128, 128), cols)


d.setup("tribune", 512, {
    "marble": grid(0, 3, ("#b3a488", "#e6dac0", "#fbf3df")),
    "purple": grid(1, 3, ("#4a1a6e", "#7b2fa6", "#a65ccc")),
    "red": grid(2, 3, ("#7a1410", "#c22a22", "#ec5a42")),
    "awning": grid(3, 3, ("#8a1812", "#c62e24", "#ea5c44")),
    "gold": grid(0, 2, ("#a8741c", "#ecb83a", "#ffe58a")),
    "skin": grid(1, 2, ("#a8714f", "#dda578", "#f4c9a0")),
    "face": grid(2, 2, ("#b98260", "#e2ab7e", "#f4c9a0")),
    "oldface": grid(3, 2, ("#b98260", "#e2ab7e", "#f4c9a0")),
    "iron": grid(0, 1, ("#4c4f5c", "#8a8f9e", "#cdd2de")),
    "hair": grid(1, 1, ("#2a180e", "#4e2f1a", "#7a5030")),
    "leather": grid(2, 1, ("#3a2415", "#6a4428", "#9c6c43")),
    "stone": grid(3, 1, ("#8c7a64", "#b8a588", "#d8c8aa")),
    "backdrop": grid(0, 0, ("#170912", "#2a1022", "#3d1a30")),  # behind the emperor
    "floor": grid(1, 0, ("#5e4c3c", "#7c6852", "#96826a")),     # calm floor under the figures
}, decorate, rough=0.8)

O = "Tribune"
# ------------------------------------------------------------ floor slab (it is also the gate's lintel)
block(O, "floor", 0, 2.98, -11.15, 9.2, 0.16, 1.7, 0.05)
block(O, "gold", 0, 2.93, -10.29, 9.24, 0.07, 0.06, 0.015)
# corbels and drapes on both sides of the gate; nothing hangs in the opening
for s in (-1, 1):
    for x in (1.85, 4.3):
        block(O, "marble", s * x, 2.74, -10.55, 0.28, 0.34, 0.45, 0.05)
    for i in range(3):
        x = s * (2.35 + i * 0.7)
        block(O, "red", x, 2.66, -10.34, 0.62, 0.5, 0.06, 0.02)
        post(O, "red", x, -10.34, [(2.24, 0.02, 0.02), (2.41, 0.3, 0.03)], 4, smooth=False)
        block(O, "gold", x, 2.87, -10.3, 0.66, 0.06, 0.05, 0.01)
# balustrade: low in the middle so the emperor shows, gold rail
for s in (-1, 1):
    for i in range(7):
        x = s * (1.05 + i * 0.52)
        post(O, "marble", x, -10.4, [(FLOOR, 0.1, 0.1), (3.15, 0.06, 0.06), (3.24, 0.11, 0.11), (3.36, 0.06, 0.06)], 6,
             False, False)
    block(O, "marble", s * 2.75, 3.42, -10.4, 3.7, 0.12, 0.22)
    block(O, "gold", s * 2.75, 3.49, -10.4, 3.72, 0.04, 0.12, 0.01)
    post(O, "marble", s * 0.86, -10.4, [(FLOOR, 0.14, 0.14), (3.56, 0.14, 0.14)], 4, False, True, smooth=False)
    post(O, "gold", s * 0.86, -10.4, [(3.56, 0.1, 0.1), (3.7, 0.12, 0.12), (3.78, 0.03, 0.03)], 8)
    post(O, "marble", s * 4.5, -10.4, [(FLOOR, 0.16, 0.16), (3.58, 0.16, 0.16)], 4, False, True, smooth=False)
    post(O, "gold", s * 4.5, -10.4, [(3.58, 0.11, 0.11), (3.74, 0.13, 0.13), (3.84, 0.03, 0.03)], 8)
# imperial medallion under the emperor, above the gate
block(O, "purple", 0, 3.2, -10.38, 1.5, 0.3, 0.08, 0.02)
for i in range(14):
    t = i / 14 * math.tau
    block(O, "gold", math.cos(t) * 0.17, 3.17 + math.sin(t) * 0.15, -10.31, 0.09, 0.05, 0.05, 0.01,
          Matrix.Rotation(t, 4, "Y"))

# ------------------------------------------------------------ throne and emperor
Z = -10.86
first = len(d.pieces[O])  # from here to the guards: the emperor and his throne, enlarged below
block(O, "gold", 0, 3.28, Z - 0.1, 0.92, 0.42, 0.55, 0.05)
block(O, "gold", 0, 3.6, -11.25, 0.98, 0.8, 0.12, 0.05)
block(O, "red", 0, 3.6, -11.18, 0.76, 0.66, 0.05, 0.02)
for s in (-1, 1):
    post(O, "gold", s * 0.52, -11.28, [(3.2, 0.07, 0.07), (3.96, 0.07, 0.07)], 6)
    post(O, "gold", s * 0.52, -11.28, [(3.94, 0.05, 0.05), (4.01, 0.11, 0.11), (4.08, 0.03, 0.03)], 8)
    block(O, "gold", s * 0.5, 3.6, Z - 0.05, 0.14, 0.1, 0.6)
# seated legs and toga
block(O, "purple", 0, 3.48, Z + 0.12, 0.66, 0.24, 0.55, 0.08)
block(O, "purple", 0, 3.26, Z + 0.36, 0.62, 0.42, 0.18, 0.06)
block(O, "gold", 0, 3.08, Z + 0.46, 0.64, 0.07, 0.04, 0.01)
for s in (-1, 1):
    block(O, "leather", s * 0.15, 3.09, Z + 0.46, 0.18, 0.09, 0.22)
DY[0] = -0.18
post(O, "purple", 0, Z, [(3.6, 0.3, 0.22), (3.76, 0.34, 0.24), (3.98, 0.42, 0.23), (4.05, 0.2, 0.15)], 10)
bar(O, "gold", (-0.32, 4.01, Z + 0.17), (0.24, 3.55, Z + 0.25), 0.065, 0.065, 4)  # gold band across the toga
DY[0] = -0.18
# arms: one on the armrest, one raised to judge
bar(O, "purple", (0.36, 3.94, Z), (0.52, 3.68, Z + 0.05), 0.13, 0.1)
bar(O, "skin", (0.52, 3.68, Z + 0.05), (0.5, 3.66, Z + 0.36), 0.085, 0.075)
bar(O, "purple", (-0.36, 3.94, Z), (-0.64, 3.78, Z + 0.12), 0.13, 0.1)
bar(O, "skin", (-0.64, 3.78, Z + 0.12), (-0.72, 4.12, Z + 0.28), 0.085, 0.075)
block(O, "skin", -0.73, 4.19, Z + 0.3, 0.16, 0.17, 0.15, 0.05)
# head
HZ = Z + 0.05
post(O, "skin", 0, HZ, [(4.02, 0.12, 0.12), (4.1, 0.12, 0.12)], 8)
post(O, "skin", 0, HZ, [(4.04, 0.15, 0.15), (4.12, 0.25, 0.23), (4.36, 0.27, 0.25), (4.47, 0.2, 0.19), (4.5, 0.08, 0.08)],
     10, front=("face", -0.24, 0.24, 4.0 - 0.18, 4.31 - 0.18))
post(O, "hair", 0, HZ - 0.06, [(4.2, 0.285, 0.24), (4.4, 0.28, 0.24), (4.52, 0.14, 0.12)], 10)
for s in (1, -1):  # laurel: two rows of gold leaves from the brow back to the nape, high so the face shows
    for i in range(6):
        t = math.radians(90 - s * (16 + i * 27))
        x, z = math.cos(t) * 0.27, HZ - 0.03 + math.sin(t) * 0.255
        turn = Matrix.Rotation(s * math.radians(40), 4, "Y")
        block(O, "gold", x, 4.47 - i * 0.026, z, 0.15, 0.055, 0.08, 0.0, turn)

DY[0] = 0.0
# Bigger than his guards: scaled about the foot of the throne, sunk and set back a little so the legs
# stay behind the balustrade and the head stays in the frame.
pivot = P(0, FLOOR, Z)
for o in d.pieces[O][first:]:
    for v in o.data.vertices:
        v.co = pivot + (v.co - pivot) * EMPEROR_SCALE + V((0, EMPEROR_BACK, -EMPEROR_SINK))
# dark hanging behind him, framed in gold
block(O, "backdrop", 0, 3.72, -11.74, 2.18, 1.24, 0.05, 0.02)
block(O, "gold", 0, 4.34, -11.72, 2.26, 0.05, 0.07, 0.01)
# ------------------------------------------------------------ two guards
for s in (-1, 1):
    x, z = s * 1.55, -10.76
    DY[0] = -0.17
    for k in (-1, 1):
        post(O, "leather", x + k * 0.13, z, [(FLOOR, 0.1, 0.11), (3.4, 0.11, 0.11)], 6, False, False)
    post(O, "red", x, z, [(3.34, 0.28, 0.21), (3.55, 0.22, 0.17)], 8)
    post(O, "iron", x, z, [(3.55, 0.22, 0.18), (3.84, 0.3, 0.21), (3.94, 0.16, 0.12)], 8)
    post(O, "skin", x, z + 0.02, [(3.9, 0.12, 0.12), (3.98, 0.19, 0.18), (4.18, 0.2, 0.19), (4.26, 0.12, 0.12)],
         8, front=("face", x - 0.18, x + 0.18, 3.85 - 0.17, 4.1 - 0.17))
    post(O, "iron", x, z, [(4.17, 0.235, 0.225), (4.28, 0.19, 0.19), (4.35, 0.06, 0.06)], 8, False, True)
    block(O, "red", x, 4.39, z - 0.02, 0.1, 0.14, 0.4, 0.04)
    bar(O, "skin", (x + s * 0.3, 3.82, z), (x + s * 0.4, 3.52, z + 0.14), 0.085, 0.065)
    bar(O, "skin", (x - s * 0.3, 3.82, z), (x - s * 0.3, 3.56, z + 0.2), 0.085, 0.065)
    # spear on the outer side, shield on the inner side
    bar(O, "leather", (x + s * 0.43, FLOOR, z + 0.16), (x + s * 0.43, 4.38, z + 0.16), 0.03, 0.03)
    bar(O, "iron", (x + s * 0.43, 4.36, z + 0.16), (x + s * 0.43, 4.56, z + 0.16), 0.07, 0.005, 4)
    block(O, "red", x - s * 0.3, 3.52, z + 0.3, 0.42, 0.66, 0.08, 0.06)
    block(O, "gold", x - s * 0.3, 3.52, z + 0.35, 0.13, 0.13, 0.05, 0.03)

DY[0] = 0.0
# ------------------------------------------------------------ red awnings: sloped away so they hide nobody
SLOPE = Matrix.Rotation(math.radians(-27), 4, "X")


def awning(x, width, z=-11.5, y=3.72):
    block(O, "awning", x, y, z, width, 0.06, 0.82, 0.02, SLOPE)
    front_z, front_y = z + 0.37, y + 0.19
    n = max(2, round(width / 0.34))
    for i in range(n):
        px = x - width / 2 + (i + 0.5) * width / n
        post(O, "red" if i % 2 else "gold", px, front_z + 0.01,
             [(front_y - 0.2, 0.01, 0.02), (front_y - 0.02, width / n / 2 * 1.35, 0.025)], 4, smooth=False)


for s in (-1, 1):
    awning(s * 2.5, 2.6)
    awning(s * 4.15, 0.7, -11.5, 3.66)
    for x in (1.18, 3.82, 4.52):
        post(O, "marble", s * x, -11.35, [(FLOOR, 0.13, 0.13), (3.14, 0.085, 0.085), (3.72, 0.075, 0.075),
                                            (3.8, 0.13, 0.13), (3.86, 0.13, 0.13)], 8, False, True)
# back parapet and purple hangings between the columns
block(O, "stone", 0, 3.28, -11.86, 9.2, 0.48, 0.2, 0.04)
block(O, "gold", 0, 3.53, -11.82, 9.22, 0.05, 0.14, 0.01)
for s in (-1, 1):
    for x in (2.2, 3.1):
        block(O, "purple", s * x, 3.3, -11.74, 0.55, 0.4, 0.05, 0.02)
        block(O, "gold", s * x, 3.36, -11.7, 0.18, 0.18, 0.04, 0.02, Matrix.Rotation(math.radians(45), 4, "Y"))


def ceiling(z):
    """Highest y that stays under the top 8 % of the screen at z (see the module text)."""
    pitch = math.radians(55)
    height, cam_z = 26 * math.sin(pitch), -5 + 26 * math.cos(pitch)
    steepest = pitch - math.atan(0.84 * math.tan(math.radians(20)))
    return height - math.tan(steepest) * (cam_z - z)


worst, y, z = min((ceiling(ORIGIN_Z - v.co.y) - v.co.z, v.co.z, ORIGIN_Z - v.co.y)
                  for o in d.pieces[O] for v in o.data.vertices)
print(f"FRAME margin={worst:.3f} m at height {y:.2f}, z {z:.2f}", flush=True)
assert worst >= 0, f"a vertex leaves the frame: margin {worst:.3f}, height {y:.2f}, z {z:.2f}"
d.finish("tribune")
