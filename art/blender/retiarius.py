"""Retiarius (ADR 006): lean and angular, RED. Bare head, one-shoulder tunic, tall pointed shoulder guard
(galerus) on the left, rolled net over the left shoulder and arm, trident held in both hands.
Clips: idle (2 s), run (0.6 s), attack (1 s, thrust). Scale 1.1, the size of the game primitive.
"""
import math
import os
import sys

import bmesh
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _character as ch  # noqa: E402
import _foe as foe  # noqa: E402
from _character import F, PIVOT, V, add_piece, box, column, keyed, limb, loft, slab  # noqa: E402

ch.setup("retiarius", 1.1, foe.tiles(
    main=("#7c1c16", "#c0332a", "#ee6650"), back=("#68160f", "#a82a20", "#d8503c"),
    cloth=("#84201a", "#c93a2c", "#f26e55"), accent=("#85704a", "#d8c497", "#fbefcc")))
M = ch.METAL

# --- torso: bare, slim waist; red kilt
add_piece(column([(0.84, 0.20, 0.145), (0.98, 0.185, 0.14), (1.10, 0.165, 0.125)], 8), "pelvis", "hips", "main")
foe.strips("main", 8, 0.34, 0.14, 0.22, 0.17)
add_piece(column([(1.02, 0.205, 0.16), (1.14, 0.195, 0.155)], 10), "belt", "spine", "leather", bevel=0.012)
add_piece(box(V((0, -0.165, 1.08)), (0.11, 0.035, 0.09)), "buckle", "spine", "gold", M, 0.01, False)
add_piece(box(V((0, -0.2, 0.83)), (0.14, 0.03, 0.40), Matrix.Rotation(math.radians(-10), 4, "X")),
          "flap", "hips", "cloth", bevel=0.01, smooth=False)
add_piece(column([(1.10, 0.155, 0.115), (1.30, 0.19, 0.14)], 8), "belly", "spine", "skin")
add_piece(column([(1.22, 0.18, 0.13), (1.40, 0.27, 0.17), (1.51, 0.28, 0.16), (1.58, 0.15, 0.10)], 10),
          "chestm", "chest", "skin")
# one-shoulder tunic: a broad red sash from the left shoulder across the chest and back
for y in (-0.165, 0.165):
    add_piece(box(V((0.01, y, 1.36)), (0.19, 0.035, 0.46), Matrix.Rotation(math.radians(40), 4, "Y")),
              "sash", "chest", "main", bevel=0.01, smooth=False)

# --- bare head: cropped hair, red headband with trailing ties
add_piece(column([(1.52, 0.082, 0.082), (1.63, 0.08, 0.08)], 8), "neck", "head", "skin")
add_piece(column([(1.57, 0.08, 0.09), (1.65, 0.14, 0.15), (1.78, 0.15, 0.16)], 10, 0, -0.01), "face", "head", "skin")
add_piece(column([(1.745, 0.162, 0.17), (1.83, 0.15, 0.16), (1.90, 0.085, 0.095)], 10, 0, 0.012), "hair", "head", "leather",
          smooth=False)
add_piece(column([(1.725, 0.166, 0.174), (1.785, 0.168, 0.178)], 10), "band", "head", "cloth")
for s in (1, -1):
    add_piece(limb(V((s * 0.04, 0.17, 1.75)), V((s * 0.13, 0.36, 1.60)), [(0, 0.035), (1, 0.012)], 4), "tie", "head",
              "cloth", smooth=False)
add_piece(limb(V((0, -0.15, 1.69)), V((0, -0.20, 1.635)), [(0, 0.02), (1, 0.034)], 4), "nose", "head", "skin", smooth=False)
foe.face(1.69, -0.158)

foe.arms(0.86)
foe.legs(0.86)
# --- galerus: a tall triangular guard rising above the left shoulder, leaning outward so it reads from above
LEAN = Matrix.Translation((0.37, 0, 1.45)) @ Matrix.Rotation(math.radians(30), 4, "Y") @ Matrix.Translation((-0.37, 0, -1.45))


def leaning(points, x, depth, name, tile, mat=None, bevel=0.0):
    bm = slab(points, (x, depth), "x")
    bmesh.ops.transform(bm, matrix=LEAN, verts=bm.verts)
    add_piece(bm, name, "chest", tile, mat, bevel, False)


leaning([(-0.21, 1.40), (0.21, 1.40), (0.25, 1.65), (0.02, 2.02), (-0.24, 1.65)], 0.40, 0.055, "galerus", "bronze", M, 0.018)
leaning([(-0.16, 1.48), (0.16, 1.48), (0.18, 1.65), (0.02, 1.91), (-0.17, 1.65)], 0.40, 0.09, "galface", "main")
leaning([(-0.045, 1.56), (0.045, 1.56), (0.045, 1.68), (-0.045, 1.68)], 0.40, 0.12, "galboss", "gold", M, 0.01)
# red scarf knotted on the right shoulder
add_piece(column([(1.50, 0.20, 0.15), (1.60, 0.12, 0.11)], 8), "scarf", "chest", "main", smooth=False)
add_piece(box(V((-0.19, 0.20, 1.33)), (0.17, 0.035, 0.46), Matrix.Rotation(math.radians(12), 4, "Y")), "tail", "chest",
          "main", bevel=0.01, smooth=False)
sh_r, el_r_ = PIVOT["upperArm_R"], PIVOT["foreArm_R"]
add_piece(limb(sh_r + V((0.07, 0, 0.09)), sh_r.lerp(el_r_, 0.5), [(0, 0.10), (0.35, 0.155), (1, 0.115)], 8), "redsleeve",
          "upperArm_R", "main", smooth=False)
for s_ in (1, -1):
    add_piece(column([(0.40, 0.10, 0.105), (0.50, 0.092, 0.097)], 8, s_ * 0.14), "garter", "shin_L" if s_ > 0 else "shin_R",
              "cloth")
sh, el, wr = PIVOT["upperArm_L"], PIVOT["foreArm_L"], PIVOT["hand_L"]
add_piece(limb(sh.lerp(el, -0.05), sh.lerp(el, 0.55), [(0, 0.15), (1, 0.11)], 8), "cap", "upperArm_L", "bronze", M, 0.012)
add_piece(limb(el.lerp(wr, 0.1), wr, [(0, 0.098), (1, 0.078)], 8), "bracer", "foreArm_L", "leather", bevel=0.012)
wr_r, el_r = PIVOT["hand_R"], PIVOT["foreArm_R"]
add_piece(limb(el_r.lerp(wr_r, 0.55), wr_r, [(0, 0.082), (1, 0.074)], 8), "wristband", "foreArm_R", "cloth")


# --- net: draped over the left shoulder (back and front), a coil hanging from the left forearm
def drape(u, v):
    ang = math.radians(-35 + 215 * v)  # from low on the back, over the shoulder, to the chest
    x = 0.09 + 0.27 * u
    wave = 0.018 * math.sin(u * 9 + v * 7)
    if v < 0.25:
        k = v / 0.25
        return V((x - 0.10 * (1 - k), 0.205 + wave, 1.02 + 0.52 * k))
    if v > 0.75:
        k = (v - 0.75) / 0.25
        return V((x - 0.16 * k, -0.205 - wave, 1.54 - 0.40 * k))
    k = (v - 0.25) / 0.5
    return V((x, 0.205 * math.cos(math.pi * k) + wave, 1.54 + 0.10 * math.sin(math.pi * k)))


foe.net(drape, 3, 8, 0.0135, "chest", "accent")
c = el.lerp(wr, 0.55)
axis = (wr - el).normalized()
u_ = V((0, 1, 0))
w_ = axis.cross(u_).normalized()
for i, (off, r) in enumerate(((-0.07, 0.12), (0.0, 0.135), (0.065, 0.115))):
    foe.cord([c + axis * off + (u_ * math.cos(t) + w_ * math.sin(t)) * r for t in
              (k * math.tau / 8 for k in range(9))], 0.022, "foreArm_L", "accent")
for k, dx in enumerate((-0.06, 0.02, 0.09)):
    foe.cord([c + V((dx, -0.03, -0.09)), c + V((dx * 1.7, -0.05, -0.30)), c + V((dx * 2.0, -0.02, -0.46))], 0.012,
             "foreArm_L", "accent")
    add_piece(box(c + V((dx * 2.0, -0.02, -0.48)), (0.045, 0.045, 0.055)), "lead", "foreArm_L", "iron", M, smooth=False)

foe.trident(2.0, 0.67, 0.36, 0.14, 0.032)
ch.make_rig("Retiarius")

# ============================================================ clips
GUARD = dict(
    off=(0, 0, 0), root=(0, 0, 0), hips=(4, 0, -10), spine=(8, 0, -18), chest=(6, 0, -18), head=(-8, 0, 40),
    thL=(-34, 8, 0), shL=(34, 0, 0), thR=(18, -9, 0), shR=(24, 0, 0),
    aR=(F(.6, -.45, -.65), F(.1, .65, -.55)), sword=(F(-.30, .90, .22), F(0, 0, 1)),
    aL=(F(-.4, .5, -.7), F(.4, .85, -.1)), shield=(F(0, 1, 0), F(0, 0, 1)), g2=(0.42, 1),
)


def pose(base=None, **kw):
    return ch.pose(GUARD if base is None else base, **kw)


def idle(f):
    b = math.sin(f / 60 * math.tau)
    return pose(spine=(8 + 2 * b, 0, -18), chest=(6 + 2 * b, 0, -18), head=(-8 - 2 * b, 0, 40),
                thL=(-34 - 3 * b, 8, 0), shL=(34 + 6 * b, 0, 0), thR=(18 - 3 * b, -9, 0), shR=(24 + 6 * b, 0, 0),
                sword=(F(-.30, .90, .22 + .06 * b), F(0, 0, 1)))


def run(f):
    t = f / 18 * math.tau
    s, c = math.sin(t), math.cos(t)
    return pose(off=(0, 0, 0.07 * abs(c)), hips=(8, 0, -8 + 9 * s), spine=(14, 0, -12 - 6 * s), chest=(10, 0, -12 - 6 * s),
                head=(-18, 0, 30), thL=(-50 * s - 8, 3, 0), shL=(18 + 75 * max(0.0, c), 0, 0),
                thR=(50 * s - 8, -3, 0), shR=(18 + 75 * max(0.0, -c), 0, 0),
                aR=(F(.55, -.5 - .15 * s, -.65), F(.1, .7, -.35)), sword=(F(-.35, .80, .45), F(0, 0, 1)))


# Wind-up: crouched, torso turned away, trident drawn far back at shoulder height.
windup = pose(off=(0, 0.20, 0), hips=(0, 0, -20), spine=(-6, 0, -30), chest=(-6, 0, -30), head=(0, 0, 75),
              thL=(-42, 8, 0), shL=(36, 0, 0), thR=(14, -10, 0), shR=(58, 0, 0),
              aR=(F(.60, -.75, .15), F(.05, -.15, .20)), sword=(F(-.06, 1, .06), F(0, 0, 1)), g2=(0.55, 1))
mid = pose(off=(0, -0.35, 0), hips=(10, 0, 0), spine=(18, 0, -4), chest=(12, 0, -4), head=(-22, 0, 8),
           thL=(-58, 6, 0), shL=(55, 0, 0), thR=(40, -6, 0), shR=(10, 0, 0),
           aR=(F(.35, .55, -.75), F(-.05, 1, .02)), sword=(F(-.06, 1, -.08), F(0, 0, 1)), g2=(0.30, 1))
follow = pose(mid, off=(0, -0.50, 0), spine=(24, 0, 2), chest=(14, 0, 2),
              aR=(F(.25, .75, -.55), F(-.1, 1, .02)), sword=(F(-.05, 1, -.12), F(0, 0, 1)))
recover = pose(follow, off=(0, -0.30, 0), spine=(20, 0, -6), chest=(12, 0, -6), head=(-12, 0, 10),
               aR=(F(.5, .15, -.85), F(0, .9, -.4)), sword=(F(-.25, .85, -.38), F(0, 0, 1)), g2=(0.40, 1))
ATTACK = foe.strike(GUARD, windup, mid, follow, recover)

ch.bake({
    "idle": (60, idle, True),
    "run": (18, run, True),
    "attack": (30, lambda f: keyed(ATTACK, f), True),
})
foe.sheet("retiarius", idle(0), (run(4), run(13)),
          [(keyed(ATTACK, 8), 0), (keyed(ATTACK, 8), 60), (keyed(ATTACK, 14), 60), (keyed(ATTACK, 14), 0),
           (keyed(ATTACK, 19), 30), (idle(0), -60)], dist=14.5)
