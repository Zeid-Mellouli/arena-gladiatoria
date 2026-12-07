"""Murmillo (ADR 006): heavy and rectangular, VIOLET. Wide-brimmed helmet with face grate and fin crest,
square shoulders, armoured sword arm, big curved tower shield, short gladius.
Clips: idle (2 s), run (0.8 s), attack (1 s), open (0.2 s then hold: shield down and aside, vulnerable).
Scale 1.3, the size of the game primitive.
"""
import math
import os
import sys

import bmesh
import numpy as np
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _character as ch  # noqa: E402
import _foe as foe  # noqa: E402
import _paint as paint  # noqa: E402
from _character import F, FIST_L, FIST_R, PIVOT, V, add_piece, box, column, keyed, limb, loft, slab  # noqa: E402


def decorate(name, tile, w, h, cols):
    if name != "main":
        return tile
    # shield face: gold double frame, thunderbolt rays and a central wreath on violet
    yy, xx = np.mgrid[0:h, 0:w]
    gold = ch.paint_tile(w, h, ch.ATLAS["gold"][1])
    ex = np.minimum(xx, w - 1 - xx)
    ey = np.minimum(yy, h - 1 - yy)
    edge = np.minimum(ex, ey)
    dx, dy = xx - w / 2, yy - h / 2
    r = np.hypot(dx, dy * 1.35)
    mask = ((edge > 20) & (edge < 30)) | ((r > 50) & (r < 66))
    mask |= (np.abs(dx) < 9) & (np.abs(dy) > 56) & (edge > 30)
    mask |= (np.abs(np.abs(dx) - np.abs(dy) * 0.8) < 8) & (r > 66) & (edge > 30)
    tile = np.where(mask[..., None], gold, tile).astype(np.float32)
    tile[(edge > 30) & (edge < 34)] = paint.rgb("#2a1245")
    return tile


ch.setup("murmillo", 1.3, foe.tiles(
    main=("#3a1668", "#6c31b0", "#9a5ee0"), back=("#2c1250", "#52278a", "#7b46ba"),
    cloth=("#3f1a6c", "#6f35ae", "#9c62d8"), accent=("#5a24a0", "#9448e0", "#d3a6ff"),
    iron=("#2c2c34", "#565864", "#989cac")), decorate)
M = ch.METAL

# --- thick torso: bare back, violet loincloth, broad belt, iron chest plate
add_piece(column([(0.82, 0.27, 0.20), (0.98, 0.265, 0.20), (1.10, 0.25, 0.19)], 10), "pelvis", "hips", "main")
foe.strips("leather", 9, 0.27, 0.15, 0.29, 0.23)
add_piece(box(V((0, -0.245, 0.80)), (0.20, 0.035, 0.46), Matrix.Rotation(math.radians(-9), 4, "X")), "flap", "hips",
          "cloth", bevel=0.01, smooth=False)
add_piece(column([(0.99, 0.30, 0.235), (1.18, 0.295, 0.23)], 12), "belt", "spine", "bronze", M, 0.018)
add_piece(box(V((0, -0.235, 1.085)), (0.17, 0.04, 0.13)), "buckle", "spine", "gold", M, 0.012, False)
add_piece(column([(1.13, 0.25, 0.19), (1.32, 0.29, 0.21)], 10), "belly", "spine", "skin")
add_piece(column([(1.24, 0.28, 0.20), (1.40, 0.39, 0.24), (1.54, 0.39, 0.22), (1.62, 0.22, 0.14)], 10), "chestm",
          "chest", "skin")
add_piece(box(V((0.0, -0.225, 1.43)), (0.36, 0.05, 0.27)), "plate", "chest", "iron", M, 0.025, False)
for y in (-0.222, 0.222):
    add_piece(box(V((0, y, 1.39)), (0.10, 0.04, 0.50), Matrix.Rotation(math.radians(-38), 4, "Y")), "baldric", "chest",
              "leather", bevel=0.012, smooth=False)

# --- helmet: wide brim, face grate, violet fin crest
add_piece(column([(1.52, 0.13, 0.12), (1.64, 0.13, 0.12)], 8), "neck", "head", "skin")
add_piece(column([(1.58, 0.155, 0.17), (1.76, 0.19, 0.20)], 10), "faceplate", "head", "iron", M)
for z in (1.635, 1.70):
    add_piece(box(V((0, -0.195, z)), (0.19, 0.02, 0.026)), "slit", "head", "dark", smooth=False)
add_piece(box(V((0, -0.20, 1.67)), (0.035, 0.035, 0.15)), "bar", "head", "gold", M, 0.0, False)
add_piece(column([(1.74, 0.215, 0.23), (1.86, 0.215, 0.23), (1.95, 0.15, 0.16), (1.98, 0.07, 0.08)], 12), "dome",
          "head", "iron", M)
add_piece(loft([(V((0, 0.01, z)), V((rx, 0, 0)), V((0, ry, 0))) for z, rx, ry in
                ((1.775, 0.21, 0.22), (1.73, 0.34, 0.35), (1.775, 0.33, 0.34), (1.81, 0.21, 0.22))], 12, closed=True),
          "brim", "head", "bronze", M)
fin = [(-0.20, 1.93), (-0.22, 2.09), (-0.07, 2.22), (0.12, 2.22), (0.25, 2.10), (0.27, 1.92), (0.12, 1.96), (-0.06, 1.975)]
add_piece(slab(fin, (0.0, 0.095), "x"), "crest", "head", "accent", bevel=0.022, smooth=False)
add_piece(box(V((0, 0.0, 1.975)), (0.125, 0.34, 0.05)), "crestbase", "head", "gold", M, 0.0, False)

foe.arms(1.28)
foe.legs(1.2, greaves=("L",), tile="iron")

# --- square shoulders; segmented manica on the sword arm
for side, s in (("R", -1), ("L", 1)):
    sh = PIVOT[f"upperArm_{side}"]
    turn = Matrix.Rotation(s * math.radians(32), 4, "Y")
    add_piece(box(sh + V((s * 0.035, 0, 0.085)), (0.30, 0.34, 0.14), turn), "pauldron", f"upperArm_{side}", "cloth",
              bevel=0.035, smooth=False)
    add_piece(box(sh + V((s * 0.10, 0, 0.012)), (0.23, 0.365, 0.06), turn), "padrim", f"upperArm_{side}", "gold", M,
              0.012, False)
for bone, a_, b_ in (("upperArm_R", PIVOT["upperArm_R"], PIVOT["foreArm_R"]),
                     ("foreArm_R", PIVOT["foreArm_R"], PIVOT["hand_R"])):
    for f0, r in ((0.12, 0.148), (0.42, 0.140), (0.72, 0.128)):
        add_piece(limb(a_.lerp(b_, f0), a_.lerp(b_, f0 + 0.27), [(0, r), (1, r * 0.88)], 8), "manica", bone, "iron", M)

# --- gladius (weapon bone)
g = FIST_R
add_piece(limb(g + V((0, 0.09, 0)), g + V((0, -0.10, 0)), [(0, 0.045), (1, 0.045)], 6), "grip", "weapon", "leather")
add_piece(limb(g + V((0, 0.17, 0)), g + V((0, 0.07, 0)), [(0, 0.04), (0.5, 0.08), (1, 0.045)], 8), "pommel", "weapon",
          "gold", M)
add_piece(box(g + V((0, -0.115, 0)), (0.27, 0.07, 0.085)), "guard", "weapon", "gold", M, 0.018, False)
rings = [(0.13, 0.085), (0.50, 0.075), (0.62, 0.09)]
bm = bmesh.new()
loops = [[bm.verts.new(g + V((x, -d, z))) for x, z in ((hw, 0), (0, 0.027), (-hw, 0), (0, -0.027))] for d, hw in rings]
tip = bm.verts.new(g + V((0, -0.76, 0)))
for p, q in zip(loops, loops[1:]):
    for i in range(4):
        bm.faces.new((p[i], p[(i + 1) % 4], q[(i + 1) % 4], q[i]))
for i in range(4):
    bm.faces.new((loops[-1][i], loops[-1][(i + 1) % 4], tip))
bm.faces.new(loops[0])
add_piece(bm, "blade", "weapon", "iron", M, 0.0, False, uv="blade")

# --- tower shield (offhand bone): curved scutum, outer face forward
W, H, CURVE = 0.40, 0.62, 0.17
c = FIST_L + V((0, -0.09, -0.05))


def sheet_point(i, j, depth, cols=6, rows=3):
    u, v = i / cols * 2 - 1, j / rows * 2 - 1
    return c + V((u * W, CURVE * u * u - 0.04 - depth, v * H))


def scutum(front, back, name, tile, uv="auto", cols=6, rows=3):
    bm = bmesh.new()
    f = [[bm.verts.new(sheet_point(i, j, front)) for i in range(cols + 1)] for j in range(rows + 1)]
    b = [[bm.verts.new(sheet_point(i, j, back)) for i in range(cols + 1)] for j in range(rows + 1)]
    for j in range(rows):
        for i in range(cols):
            bm.faces.new((f[j][i], f[j][i + 1], f[j + 1][i + 1], f[j + 1][i]))
            bm.faces.new((b[j][i], b[j + 1][i], b[j + 1][i + 1], b[j][i + 1]))
    rim = [(0, i) for i in range(cols + 1)] + [(j, cols) for j in range(1, rows + 1)]
    rim += [(rows, i) for i in range(cols - 1, -1, -1)] + [(j, 0) for j in range(rows - 1, 0, -1)]
    for k, (j, i) in enumerate(rim):
        j2, i2 = rim[(k + 1) % len(rim)]
        bm.faces.new((f[j][i], b[j][i], b[j2][i2], f[j2][i2]))
    add_piece(bm, name, "offhand", tile, uv=uv)


scutum(0.045, 0.0, "scutum", "main", "disc")
border = [sheet_point(i, 0, 0.03) for i in range(7)] + [sheet_point(6, j, 0.03) for j in range(1, 4)]
border += [sheet_point(i, 3, 0.03) for i in range(5, -1, -1)] + [sheet_point(0, j, 0.03) for j in (2, 1, 0)]
for p, q in zip(border, border[1:]):
    d = (q - p).normalized()
    add_piece(limb(p - d * 0.02, q + d * 0.02, [(0, 0.042), (1, 0.042)], 4), "rim", "offhand", "bronze", M)
add_piece(loft([(c + V((0, -d, 0)), V((r, 0, 0)), V((0, 0, r))) for d, r in ((0.07, 0.13), (0.13, 0.11), (0.18, 0.045))], 10),
          "umbo", "offhand", "gold", M)
ch.make_rig("Murmillo")

# ============================================================ clips
FRONT = (F(-.08, .98, .18), F(0, 0, 1))
GUARD = dict(
    off=(0, 0, 0), root=(0, 0, 0), hips=(0, 0, -6), spine=(7, 0, -8), chest=(6, 0, -8), head=(-6, 0, 18),
    thL=(-28, 11, 0), shL=(32, 0, 0), thR=(12, -11, 0), shR=(22, 0, 0),
    aR=(F(.75, -.1, -.65), F(.35, .75, -.35)), sword=(F(.18, .95, .22), F(0, 0, 1)),
    aL=(F(-.45, .35, -.82), F(.45, .87, -.15)), shield=FRONT,
)
OPEN_SHIELD = dict(aL=(F(-.78, .0, -.62), F(-.7, .2, -.7)), shield=(F(-.93, .30, .20), F(-.18, -.1, 1)))


def pose(base=None, **kw):
    return ch.pose(GUARD if base is None else base, **kw)


def idle(f):
    b = math.sin(f / 60 * math.tau)
    return pose(spine=(7 + 1.5 * b, 0, -8), chest=(6 + 2 * b, 0, -8), head=(-6 - 2 * b, 0, 18),
                thL=(-28 - 2 * b, 11, 0), shL=(32 + 4 * b, 0, 0), thR=(12 - 2 * b, -11, 0), shR=(22 + 4 * b, 0, 0),
                sword=(F(.18, .95, .22 + .06 * b), F(0, 0, 1)))


def run(f):  # a heavy march behind the shield
    t = f / 24 * math.tau
    s, c_ = math.sin(t), math.cos(t)
    return pose(off=(0, 0, 0.035 * abs(c_)), hips=(3, 4 * c_, 7 * s), spine=(11, 0, -7 * s - 4), chest=(8, 0, -7 * s - 4),
                head=(-12, 0, 8), thL=(-34 * s - 8, 8, 0), shL=(16 + 52 * max(0.0, c_), 0, 0),
                thR=(34 * s - 8, -8, 0), shR=(16 + 52 * max(0.0, -c_), 0, 0),
                aR=(F(.75, -.15 - .25 * s, -.65), F(.35, .65, -.4)))


windup = pose(off=(0, 0.08, 0), spine=(-2, 0, -26), chest=(-4, 0, -30), head=(0, 0, 52),
              thL=(-30, 11, 0), shL=(40, 0, 0), thR=(22, -11, 0), shR=(44, 0, 0),
              aR=(F(.80, -.40, .45), F(.15, -.20, .97)), sword=(F(.25, -.55, .80), F(0, .85, .5)),
              aL=(F(-.35, .6, -.72), F(.1, .99, -.1)), shield=(F(.12, .98, .15), F(0, 0, 1)))
mid = pose(off=(0, -0.22, 0), spine=(18, 0, 5), chest=(12, 0, 8), head=(-18, 0, -8),
           thL=(-48, 10, 0), shL=(50, 0, 0), thR=(30, -10, 0), shR=(10, 0, 0),
           aR=(F(.35, .92, .15), F(.1, 1, -.15)), sword=(F(.02, 1, -.25), F(0, .25, 1)),
           aL=(F(-.65, .3, -.7), F(.1, .97, -.15)), shield=(F(-.22, .96, .15), F(0, 0, 1)))
follow = pose(mid, off=(0, -0.30, 0), spine=(24, 0, 20), chest=(14, 0, 18), head=(-20, 0, -26),
              aR=(F(-.05, .9, -.42), F(-.55, .7, -.45)), sword=(F(-.65, .6, -.45), F(0, .3, 1)))
recover = pose(follow, off=(0, -0.22, 0), spine=(22, 0, 8), chest=(12, 0, 6), head=(-16, 0, -10),
               aR=(F(.3, .5, -.8), F(0, .75, -.65)), sword=(F(-.1, .75, -.65), F(0, .65, .75)), **OPEN_SHIELD)
ATTACK = foe.strike(GUARD, windup, mid, follow, recover)

OPEN = pose(off=(0, 0.06, 0), spine=(16, 0, 10), chest=(12, 0, 10), head=(8, 0, -14),
            thL=(-20, 14, 0), shL=(36, 0, 0), thR=(8, -14, 0), shR=(34, 0, 0),
            aR=(F(.75, .15, -.65), F(.45, .6, -.65)), sword=(F(.2, .75, -.62), F(0, .65, .75)), **OPEN_SHIELD)

ch.bake({
    "idle": (60, idle, True),
    "run": (24, run, True),
    "attack": (30, lambda f: keyed(ATTACK, f), True),
    "open": (6, lambda f: ch.mix(GUARD, OPEN, ch.smooth(f / 6)), True),
})
foe.sheet("murmillo", idle(0), (run(6), run(18)),
          [(keyed(ATTACK, 8), 0), (keyed(ATTACK, 8), 60), (keyed(ATTACK, 11.5), 30), (keyed(ATTACK, 19), 30),
           (OPEN, 0), (OPEN, 45)], dist=12.5)
