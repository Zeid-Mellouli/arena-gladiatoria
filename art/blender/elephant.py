"""War elephant (M7): slate grey, huge ears, long ivory tusks, four-part trunk, red saddle cloth with gold hem and a
bronze head plate. Footprint radius 1.3 m (trunk and tusks reach further, into the strike ring).
Clips: idle (2.4 s), walk (1.2 s), attack (1.3 wind-up + 0.2 blow + 1.8 recovery), hurt (0.4 s), death (1.8 s).
"""
import math
import os
import sys

from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _beast as bt  # noqa: E402
import _paint as paint  # noqa: E402
import _character as ch  # noqa: E402
from _character import V, add_piece, box, limb, slab  # noqa: E402

TILES = {"body": ((0, 256, 256, 256), ("#46424c", "#6c6872", "#928e96")),
         "leg": ((256, 256, 256, 256), ("#403c46", "#66626c", "#8a868e")),
         "head": ((0, 128, 128, 128), ("#4c4852", "#74707a", "#9c98a0")),
         "ear": ((128, 128, 128, 128), ("#5c4a50", "#7e6a70", "#a28c90")),
         "ivory": ((256, 128, 128, 128), ("#b4a47c", "#e2d6b4", "#f2ecdc")),
         "cloth": ((384, 128, 128, 128), ("#6e1519", "#a8242a", "#d4483e")),
         "gold": ((0, 0, 128, 128), ("#8f6a1e", "#d8ac3c", "#fbe38c")),
         "bronze": ((128, 0, 128, 128), ("#6e4a22", "#b07a3a", "#efc06c")),
         "dark": ((256, 0, 128, 128), ("#1a1410", "#2a1c16", "#43302a")),
         "leather": ((384, 0, 128, 128), ("#3a2415", "#6a4428", "#9c6c43"))}


def decorate(key, tile, w, h, cols):
    if key in ("body", "leg", "head"):  # wrinkles
        paint.strokes(tile, ch.rng, [paint.rgb(cols[0])], int(w * h / 700), w // 6, 3, 0.0, 0.25, 0.7)
    return tile


bt.setup("elephant", TILES, decorate)
M = ch.METAL

bt.bone("root", None, (0, 0, 0), (0, 0, 0.4))
bt.bone("hips", "root", (0, 0.75, 1.75), (0, 1.20, 1.75))
bt.bone("chest", "hips", (0, 0.30, 1.80), (0, -0.70, 1.90))
bt.bone("head", "chest", (0, -0.85, 2.10), (0, -1.45, 2.20))
TRUNK = [V((0, -1.48, 1.98)), V((0, -1.76, 1.52)), V((0, -1.86, 1.06)), V((0, -1.87, 0.64)), V((0, -2.02, 0.34))]
for i in range(4):
    bt.bone(f"trunk{i + 1}", f"trunk{i}" if i else "head", TRUNK[i], TRUNK[i + 1])
for side, s in (("L", 1), ("R", -1)):
    bt.bone(f"ear_{side}", "head", (s * 0.46, -1.02, 2.32), (s * 1.15, -0.90, 2.20))
bt.bone("tail1", "hips", (0, 1.42, 2.00), (0, 1.60, 1.45))
bt.bone("tail2", "tail1", (0, 1.60, 1.45), (0, 1.64, 0.90))
for side, s in (("L", 1), ("R", -1)):
    bt.leg(f"F{side}", "chest", (s * 0.52, -0.55, 1.62), (s * 0.55, -0.49, 0.90), (s * 0.55, -0.60, 0.22),
           (s * 0.55, -0.80, 0.08), 1)
    bt.leg(f"H{side}", "hips", (s * 0.50, 0.90, 1.62), (s * 0.54, 0.76, 0.90), (s * 0.54, 0.94, 0.22),
           (s * 0.54, 0.76, 0.08), -1)

# --- body: high shoulders, round rump
for name, bone, pts in (
    ("rump", "hips", [(1.47, 0.30, 0.34, 1.84), (1.24, 0.66, 0.66, 1.78), (0.80, 0.80, 0.78, 1.78), (0.25, 0.74, 0.72, 1.77)]),
    ("barrel", "chest", [(0.62, 0.76, 0.74, 1.76), (0.05, 0.82, 0.80, 1.78), (-0.55, 0.78, 0.82, 1.89), (-0.95, 0.46, 0.58, 1.97)]),
):
    o = bt.tube([((0, y, z), rx, rz) for y, rx, rz, z in pts], 14, name, bone, "body")
    bt.wrap(o, "body", -1.0, 1.5, 1.78)
for side, s in (("L", 1), ("R", -1)):
    for key, r in (("F", 1.0), ("H", 1.05)):
        top, mid, ankle = (bt.PIVOT[f"{b}{key}{side}"] for b in ("upper", "lower", "paw"))
        bt.tube([(top + V((-s * 0.04, 0, 0.18)), 0.27 * r, 0.33 * r), (top.lerp(mid, 0.5), 0.27 * r, 0.30 * r),
                 (mid, 0.22, 0.23)], 10, "upper", f"upper{key}{side}", "leg")
        bt.tube([(mid + V((0, 0, 0.10)), 0.235, 0.245), (mid.lerp(ankle, 0.6), 0.195, 0.20), (ankle, 0.21, 0.215)], 10,
                "lower", f"lower{key}{side}", "leg")
        x, y = ankle.x, ankle.y
        add_piece(ch.column([(0.0, 0.255, 0.265), (0.14, 0.235, 0.245), (0.30, 0.20, 0.21)], 10, x, y), "foot",
                  f"paw{key}{side}", "leg")
        for dx in (-0.12, 0.0, 0.12):
            add_piece(box(V((x + dx, y - 0.245 + abs(dx) * 0.4, 0.065)), (0.09, 0.07, 0.11)), "nail", f"paw{key}{side}",
                      "ivory", bevel=0.025)

# --- head, trunk, tusks, ears
bt.blob((0, -1.18, 2.22), (0.52, 0.46, 0.55), "skull", "head", "head", 3)
for s in (1, -1):
    bt.blob((s * 0.19, -1.20, 2.64), (0.25, 0.28, 0.20), "dome", "head", "head")
    bt.blob((s * 0.30, -1.43, 1.90), (0.18, 0.22, 0.20), "cheek", "head", "head")
    add_piece(box(V((s * 0.43, -1.52, 2.20)), (0.08, 0.09, 0.07)), "eye", "head", "dark", smooth=False)
    add_piece(box(V((s * 0.43, -1.50, 2.265)), (0.14, 0.13, 0.05), Matrix.Rotation(s * math.radians(-12), 4, "Y")), "brow",
              "head", "leg", smooth=False)
    # tusks: out and forward, curving up
    pts = [V((s * 0.24, -1.46, 1.80)), V((s * 0.38, -1.80, 1.35)), V((s * 0.44, -2.18, 1.18)), V((s * 0.40, -2.52, 1.30)),
           V((s * 0.32, -2.72, 1.58))]
    bt.tube([(p, r, r) for p, r in zip(pts, (0.105, 0.095, 0.08, 0.055, 0.008))], 8, "tusk", "head", "ivory")
    add_piece(limb(pts[0].lerp(pts[1], 0.45), pts[0].lerp(pts[1], 0.75), [(0, 0.118), (1, 0.112)], 8), "ring", "head",
              "gold", M)
    # big fan ears, slightly swept back, tilted so they read from above
    outline = [(0.40, 2.62), (0.86, 2.82), (1.22, 2.55), (1.24, 2.02), (0.98, 1.52), (0.66, 1.40), (0.44, 1.85)]
    for pts2, y, depth, tile, name in ((outline, -1.00, 0.08, "head", "earflap"),
                                       ([(0.56 + (x - 0.56) * 0.7, 2.12 + (z - 2.12) * 0.7) for x, z in outline], -1.055,
                                        0.04, "ear", "earin")):
        bm = slab([(s * x, z) for x, z in pts2], (0.0, depth), "x")
        for v in bm.verts:  # slab gives (y, z) at x = depth: turn it to face forward
            dx, sx, z = v.co.x, v.co.y, v.co.z
            v.co = V((sx, y + dx + 0.30 * max(0.0, abs(sx) - 0.45) + 0.18 * (z - 2.12), z))
        add_piece(bm, name, f"ear_{'L' if s > 0 else 'R'}", tile, None, 0.02 if depth > 0.05 else 0.0, False)
for i in range(4):
    a_, b_ = TRUNK[i], TRUNK[i + 1]
    d = (b_ - a_).normalized()
    r0, r1 = 0.28 - 0.045 * i, 0.28 - 0.045 * (i + 1)
    bt.tube([(a_ - d * 0.08, r0, r0), (a_.lerp(b_, 0.5), (r0 + r1) / 2, (r0 + r1) / 2), (b_ + d * 0.03, r1, r1)], 10,
            "trunk", f"trunk{i + 1}", "head")
for bone, (y, z, h) in (("tail1", (1.52, 1.72, 0)), ("tail2", (1.62, 1.18, 0))):
    pts = (bt.PIVOT[bone], bt.TAIL[bone])
    add_piece(limb(pts[0], pts[1], [(0, 0.085), (1, 0.05)], 6), "tail", bone, "leg")
bt.blob((0, 1.64, 0.80), (0.11, 0.10, 0.19), "tuft", "tail2", "dark", 2, 0.35, False)


# --- caparison: red cloth over the back with a gold hem, leather girth, bronze head plate
def drape(name, y0, y1, grow, a0, a1, tile, mat=None, n=14, rows=4):
    """A shell over the barrel: angles measured from the spine, in degrees."""
    import bmesh
    bm = bmesh.new()
    grid = []
    for j in range(rows):
        y = y0 + (y1 - y0) * j / (rows - 1)
        row = []
        for i in range(n):
            t = math.radians(a0 + (a1 - a0) * i / (n - 1))
            rz = (0.81 if y < -0.3 else 0.80) + grow
            zc = 1.78 + max(0.0, -y) * 0.20
            row.append(bm.verts.new((math.sin(t) * (0.82 + grow), y, zc + math.cos(t) * rz)))
        grid.append(row)
    for j in range(rows - 1):
        for i in range(n - 1):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    add_piece(bm, name, "chest", tile, mat, 0.0, False)


drape("cloth", -0.52, 0.62, 0.045, -105, 105, "cloth")
for y0, y1 in ((-0.62, -0.50), (0.60, 0.72)):
    drape("hem", y0, y1, 0.065, -108, 108, "gold", M, rows=2)
for s in (1, -1):
    drape("edge", -0.52, 0.62, 0.07, s * 98, s * 112, "gold", M, n=3)
drape("stripe", -0.50, 0.60, 0.06, -9, 9, "gold", M, n=3)
add_piece(box(V((0, 0.05, 2.66)), (0.80, 0.80, 0.16)), "pad", "chest", "leather", bevel=0.05)
add_piece(box(V((0, 0.05, 2.78)), (0.62, 0.62, 0.12)), "cushion", "chest", "cloth", bevel=0.04)
for x in (-0.34, 0.34):
    for y in (-0.29, 0.39):
        add_piece(box(V((x, y, 2.80)), (0.10, 0.10, 0.24)), "post", "chest", "gold", M, 0.025, False)
add_piece(box(V((0, -1.64, 2.42)), (0.34, 0.07, 0.46), Matrix.Rotation(math.radians(-24), 4, "X")), "plate", "head",
          "bronze", M, 0.03, False)
add_piece(box(V((0, -1.68, 2.43)), (0.14, 0.07, 0.17), Matrix.Rotation(math.radians(-24), 4, "X")), "jewel", "head",
          "cloth", None, 0.03, False)
for s in (1, -1):
    add_piece(limb(V((0, -1.50, 2.66)), V((s * 0.14, -1.46, 2.98)), [(0, 0.06), (1, 0.008)], 5), "crest", "head", "gold", M)
bt.make_rig("Elephant")

# ============================================================ clips (+rx tips forward parts down; -rx swings the trunk up)
WIND, BLOW, RECOVER, WALK, STRIDE = 1.3, 0.2, 1.8, 1.2, 0.84
STANCE = dict(off=(0, 0, 0), head=(0, 0, 0), FL=(0, 0, 0), FR=(0, 0, 0))


def trunk(a, b, c, d, sway=0.0):
    return {"trunk1": (a, 0, sway), "trunk2": (b, 0, sway), "trunk3": (c, 0, sway), "trunk4": (d, 0, sway)}


def ears(open_):
    return {"ear_L": (0, 0, -open_), "ear_R": (0, 0, open_)}


def idle(t):
    k = t / 2.4 * math.tau
    s = math.sin(k)
    return dict(STANCE, off=(0, 0, -0.015 * (1 - math.cos(k))), head=(2 * s, 0, 3 * s), tail1=(0, 12 * s, 0),
                tail2=(0, 14 * math.sin(k - 0.8), 0), **trunk(2 * s, 4 * s, 6 * math.sin(k - 0.7), 10 * math.sin(k - 1.2),
                                                           5 * s), **ears(10 * max(0.0, math.sin(2 * k))))


def walk(t):
    u = t / WALK
    k = u * math.tau
    s = math.sin(k)
    p = dict(STANCE, off=(0, 0, -0.05 + 0.035 * math.cos(2 * k)), hips=(0, 3 * s, 2.5 * s), chest=(1.5 * math.sin(2 * k), -2 * s, -4 * s),
             head=(3 * math.sin(2 * k), 0, 4 * s), tail1=(8, 14 * s, 0), tail2=(4, 14 * math.sin(k - 0.8), 0),
             **trunk(-3, 3 * s, 8 * math.sin(k - 0.8), 12 * math.sin(k - 1.5), 6 * math.sin(k - 0.5)), **ears(8 + 8 * s))
    for key, phase in (("HL", 0.0), ("FL", 0.25), ("HR", 0.5), ("FR", 0.75)):
        dy, dz, paw = bt.gait(u + phase, STRIDE, 0.24, 0.68)
        p[key] = (0, dy, dz)
        p["p" + key] = (paw * 0.5,)
    return p


# wind-up: rears up on the hind legs, trunk curled high, ears spread
gather = dict(STANCE, off=(0, 0.16, -0.14), head=(14, 0, 0), tail1=(30, 0, 0), **trunk(10, 20, 30, 30), **ears(20))
rear = dict(STANCE, off=(0, 0.20, -0.16), hips=(-20, 0, 0), chest=(-8, 0, 0), head=(-6, 0, 0),
            FL=(0.04, -0.12, 0.95), FR=(-0.04, 0.08, 0.72), pFL=(40,), pFR=(40,), HL=(0, -0.14, 0), HR=(0, -0.14, 0),
            tail1=(50, 0, 0), **trunk(-80, -35, -30, -35), **ears(42))
peak = dict(rear, off=(0, 0.24, -0.18), hips=(-24, 0, 0), head=(-12, 0, 0), FL=(0.04, -0.05, 0.80),
            FR=(-0.04, -0.18, 1.05), **trunk(-92, -40, -34, -40), **ears(48))
slam = dict(STANCE, off=(0, -0.38, -0.20), hips=(4, 0, 0), chest=(6, 0, 0), head=(14, 0, 0), FL=(0.12, -0.62, 0),
            FR=(-0.12, -0.62, 0), tail1=(14, 0, 0), HL=(0, -0.22, 0), HR=(0, -0.22, 0), **trunk(-34, -16, -8, 10), **ears(30))
settle = dict(slam, off=(0, -0.36, -0.14), head=(18, 0, 0), **trunk(-16, -4, 6, 20), **ears(6))
A, B, END = WIND, WIND + BLOW, WIND + BLOW + RECOVER
ATTACK = [(0, STANCE), (0.35, gather), (0.9, rear), (A, peak), (B, slam), (B + 0.6, settle), (END, STANCE)]
flinch = dict(STANCE, off=(0.06, 0.18, -0.10), root=(0, 0, 5), chest=(-5, 5, 4), head=(-16, 8, 14), tail1=(36, 20, 0),
              **trunk(-30, -10, 14, 24, 10), **ears(36))
HURT = [(0, STANCE), (0.11, flinch), (0.2, flinch), (0.4, STANCE)]
kneel = dict(STANCE, off=(0, -0.1, -0.55), hips=(-4, 0, 0), chest=(10, -6, 0), head=(16, 0, 0), **trunk(-14, 0, 16, 26),
             **ears(14))
fall = dict(off=(-1.55, 0, 0), root=(0, 82, 0), head=(6, 0, 0), limp=(1.0,), supperFL=(-24, 0, 0), slowerFL=(26, 0, 0),
            supperFR=(-6, 0, 0), supperHL=(18, 0, 0), slowerHL=(-14, 0, 0), supperHR=(-8, 0, 0), tail1=(-20, 0, 0),
            **trunk(-24, -4, 4, 8), **ears(-6))
bounce = dict(fall, root=(0, 76, 0), head=(-4, 0, 0))
DEATH = [(0, STANCE), (0.25, flinch), (0.7, kneel), (1.25, fall), (1.4, bounce), (1.55, fall), (1.8, fall)]

CLIPS = {
    "idle": (2.4, idle, False),
    "walk": (WALK, walk, False),
    "attack": (END, lambda t: bt.keyed(ATTACK, t), False),
    "hurt": (0.4, lambda t: bt.keyed(HURT, t), False),
    "death": (1.8, lambda t: bt.keyed(DEATH, t), True),
}
PANELS = [(idle(0), h, False) for h in (0, 45, 90, 180)]
PANELS += [(walk(0.3), 90, False), (walk(0.9), -45, False), (bt.keyed(ATTACK, 0.35), 60, False),
           (bt.keyed(ATTACK, A), 70, False), (bt.keyed(ATTACK, A), 20, False), (bt.keyed(ATTACK, B), 60, False),
           (bt.keyed(HURT, 0.11), 50, False), (bt.keyed(DEATH, 1.8), 40, True)]
bt.finish("elephant", CLIPS, PANELS, idle(0), view=20, dist=21.0, aim=1.3)
