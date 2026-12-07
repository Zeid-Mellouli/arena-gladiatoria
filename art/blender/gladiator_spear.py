"""Spear class (player): light armour, GREEN accent. Open cap with a long green horsetail, one big green
shoulder guard, flowing sash tails, very long leaf-bladed spear held in both hands. Same rig, size (1.15),
facing and clip names / time marks as gladiator.py.
"""
import math
import os
import sys

import bmesh
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _character as ch  # noqa: E402
import _classes  # noqa: E402
import _foe as foe  # noqa: E402
from _character import F, FIST_R, PIVOT, V, add_piece, box, column, limb, loft, slab  # noqa: E402

ch.setup("gladiator_spear", 1.15, foe.tiles(
    main=("#14592b", "#27913f", "#62cc62"), back=("#0f4522", "#1f7534", "#45ab4c"),
    cloth=("#17662f", "#2fa347", "#74db6c"), accent=("#3f9a30", "#74d444", "#d4ff9a"),
    iron=("#6d7280", "#aeb5c2", "#eef2f8")))
M = ch.METAL

# --- torso: green tunic, leather harness
add_piece(column([(0.84, 0.215, 0.16), (0.98, 0.20, 0.155), (1.10, 0.18, 0.14)], 10), "pelvis", "hips", "main")
foe.strips("main", 9, 0.34, 0.13, 0.235, 0.185)
add_piece(column([(1.01, 0.225, 0.18), (1.14, 0.215, 0.17)], 10), "belt", "spine", "leather", bevel=0.012)
add_piece(box(V((0, -0.18, 1.075)), (0.12, 0.035, 0.09)), "buckle", "spine", "gold", M, 0.01, False)
add_piece(column([(1.10, 0.175, 0.13), (1.30, 0.21, 0.155)], 10), "belly", "spine", "main")
add_piece(column([(1.22, 0.20, 0.145), (1.38, 0.28, 0.185), (1.50, 0.28, 0.17), (1.58, 0.16, 0.11)], 10),
          "chestm", "chest", "main")
for s in (1, -1):  # crossed straps
    for y in (-0.185, 0.18):
        add_piece(box(V((0, y, 1.37)), (0.065, 0.03, 0.44), Matrix.Rotation(s * math.radians(40), 4, "Y")),
                  "strap", "chest", "leather", smooth=False)
add_piece(box(V((0, -0.21, 1.38)), (0.10, 0.03, 0.10), Matrix.Rotation(math.radians(45), 4, "Y")),
          "medal", "chest", "gold", M, 0.012, False)
# long sash tails from the belt, behind
for s in (1, -1):
    add_piece(box(V((s * 0.09, 0.24, 0.78)), (0.14, 0.03, 0.58),
                  Matrix.Rotation(math.radians(18), 4, "X") @ Matrix.Rotation(s * math.radians(-9), 4, "Y")),
              "sashtail", "hips", "cloth", bevel=0.01, smooth=False)
add_piece(column([(1.48, 0.21, 0.17), (1.60, 0.12, 0.12)], 10), "scarf", "chest", "cloth", smooth=False)

# --- head: bare face, open bronze cap, long horsetail falling down the back
add_piece(column([(1.52, 0.088, 0.088), (1.63, 0.086, 0.086)], 8), "neck", "head", "skin")
add_piece(column([(1.57, 0.09, 0.10), (1.65, 0.145, 0.155), (1.78, 0.155, 0.165)], 10, 0, -0.01), "face", "head", "skin")
foe.face(1.69, -0.165)
add_piece(column([(1.735, 0.182, 0.192), (1.83, 0.175, 0.185), (1.92, 0.11, 0.12), (1.96, 0.035, 0.035)], 10),
          "cap", "head", "bronze", M)
add_piece(column([(1.725, 0.19, 0.20), (1.77, 0.19, 0.20)], 12), "capband", "head", "cloth")
add_piece(limb(V((0, 0, 1.93)), V((0, 0.02, 2.07)), [(0, 0.045), (1, 0.06)], 8), "knob", "head", "gold", M)
tail = [V((0, 0.0, 2.07)), V((0, 0.17, 2.17)), V((0, 0.36, 2.07)), V((0, 0.46, 1.82)), V((0, 0.50, 1.52))]
add_piece(loft([(p, V((r, 0, 0)), V((0, r * 0.45, r * 0.7))) for p, r in zip(tail, (0.055, 0.12, 0.13, 0.11, 0.015))], 8),
          "horsetail", "head", "accent", smooth=False)

foe.arms(0.92)
foe.legs(0.92, greaves=("L",))
# --- one big layered shoulder guard on the left (lead side), green with gold rim
sh = PIVOT["upperArm_L"]
axis = V((0.62, 0, 0.78))
u = V((0, 1, 0))
w = axis.cross(u).normalized()
for off, r, tile, mat in ((0.075, 0.17, "main", None), (0.0, 0.20, "gold", M), (-0.07, 0.20, "accent", None)):
    c = sh + axis * off
    add_piece(loft([(c - axis * 0.04, u * r, w * r), (c + axis * 0.02, u * r * 0.93, w * r * 0.93),
                    (c + axis * 0.07, u * r * 0.45, w * r * 0.45)], 10), "pauldron", "upperArm_L", tile, mat)
for side in "LR":
    el, wr = PIVOT[f"foreArm_{side}"], PIVOT[f"hand_{side}"]
    add_piece(limb(el.lerp(wr, 0.3), wr, [(0, 0.10), (1, 0.082)], 8), "bracer", f"foreArm_{side}", "leather", bevel=0.012)
    add_piece(limb(el.lerp(wr, 0.55), el.lerp(wr, 0.75), [(0, 0.103), (1, 0.097)], 8), "braceband", f"foreArm_{side}",
              "cloth")

# --- spear (weapon bone): 2.5 m authored, leaf blade, green pennant under the head
g = FIST_R


def at(d, x=0.0, z=0.0):
    return g + V((x, -d, z))


add_piece(limb(at(-0.72), at(1.40), [(0, 0.034), (1, 0.034)], 6), "shaft", "weapon", "leather")
add_piece(limb(at(-0.88), at(-0.68), [(0, 0.008), (0.55, 0.062), (1, 0.042)], 6), "butt", "weapon", "gold", M)
add_piece(limb(at(1.30), at(1.48), [(0, 0.04), (1, 0.07)], 8), "socket", "weapon", "gold", M)
add_piece(loft([(at(d), V((hw, 0, 0)), V((0, 0, t))) for d, hw, t in
                ((1.46, 0.045, 0.035), (1.62, 0.135, 0.04), (1.80, 0.085, 0.028), (2.00, 0.004, 0.004))], 4),
          "head", "weapon", "iron", M, smooth=False)
for length, drop, tile in ((0.42, 0.30, "accent"), (0.28, 0.38, "cloth")):
    # Pennant hanging under the head, trailing back along the shaft (outline in the Y/Z plane).
    bm = slab([(-1.36, 0.0), (-1.22, 0.0), (-1.29 + length, -drop)], (0.0, 0.025 if tile == "accent" else 0.04), "x")
    bmesh.ops.translate(bm, verts=bm.verts, vec=g)
    add_piece(bm, "pennant", "weapon", tile, smooth=False)
ch.make_rig("GladiatorSpear")

# ============================================================ clips
GUARD = dict(
    off=(0, 0, 0), root=(0, 0, 0), hips=(3, 0, -8), spine=(6, 0, -14), chest=(5, 0, -14), head=(-7, 0, 32),
    thL=(-30, 8, 0), shL=(30, 0, 0), thR=(16, -9, 0), shR=(20, 0, 0),
    aR=(F(.6, -.45, -.65), F(.1, .65, -.55)), sword=(F(-.28, .88, .34), F(0, 0, 1)),
    aL=(F(-.4, .5, -.7), F(.4, .85, -.1)), shield=(F(0, 1, 0), F(0, 0, 1)), g2=(0.42, 1),
)


def pose(base=None, **kw):
    return ch.pose(GUARD if base is None else base, **kw)


def idle(f):
    b = math.sin(f / 60 * math.tau)
    return pose(spine=(6 + 2 * b, 0, -14), chest=(5 + 2 * b, 0, -14), head=(-7 - 2 * b, 0, 32),
                thL=(-30 - 3 * b, 8, 0), shL=(30 + 6 * b, 0, 0), thR=(16 - 3 * b, -9, 0), shR=(20 + 6 * b, 0, 0),
                sword=(F(-.28, .88, .34 + .06 * b), F(0, 0, 1)))


def run(f):
    t = f / 18 * math.tau
    s, c = math.sin(t), math.cos(t)
    return pose(off=(0, 0, 0.07 * abs(c)), hips=(7, 0, -6 + 9 * s), spine=(13, 0, -10 - 6 * s), chest=(9, 0, -10 - 6 * s),
                head=(-17, 0, 24), thL=(-50 * s - 8, 3, 0), shL=(18 + 75 * max(0.0, c), 0, 0),
                thR=(50 * s - 8, -3, 0), shR=(18 + 75 * max(0.0, -c), 0, 0),
                aR=(F(.55, -.45 - .15 * s, -.65), F(.1, .7, -.35)), sword=(F(-.32, .75, .56), F(0, 0, 1)))


# Thrust: spear drawn far back, then driven straight ahead with a long lunge.
windup = pose(off=(0, 0.20, 0), hips=(0, 0, -20), spine=(-6, 0, -30), chest=(-6, 0, -30), head=(0, 0, 75),
              thL=(-42, 8, 0), shL=(36, 0, 0), thR=(14, -10, 0), shR=(58, 0, 0),
              aR=(F(.60, -.75, .15), F(.05, -.15, .20)), sword=(F(-.06, 1, .06), F(0, 0, 1)), g2=(0.55, 1))
# Left shoulder stays forward so the front hand keeps hold of the shaft through the whole thrust.
mid = pose(off=(0, -0.35, 0), hips=(10, 0, -6), spine=(18, 0, -14), chest=(12, 0, -16), head=(-22, 0, 36),
           thL=(-58, 6, 0), shL=(55, 0, 0), thR=(40, -6, 0), shR=(10, 0, 0),
           aR=(F(.45, .15, -.88), F(-.3, .95, .05)), sword=(F(-.05, 1, -.04), F(0, 0, 1)), g2=(0.22, 1))
follow = pose(mid, off=(0, -0.55, 0), spine=(26, 0, -14), chest=(16, 0, -16),
              aR=(F(.4, .35, -.85), F(-.3, .95, -.02)), sword=(F(-.04, 1, -.10), F(0, 0, 1)))
recover = pose(follow, off=(0, -0.30, 0), spine=(18, 0, -14), chest=(12, 0, -15),
               aR=(F(.52, -.05, -.85), F(0, .9, -.4)), sword=(F(-.22, .9, -.2), F(0, 0, 1)), g2=(0.38, 1))

# Block: haft raised across the body, both fists wide apart.
BLOCK = pose(hips=(0, 0, 0), spine=(8, 0, 0), chest=(6, 0, 0), head=(4, 0, 0),
             thL=(-44, 10, 0), shL=(54, 0, 0), thR=(0, -10, 0), shR=(48, 0, 0),
             aR=(F(.4, .6, -.55), F(-.1, .8, .45)), sword=(F(-.93, .05, .36), F(0, 1, 0)), g2=(0.55, 1))
# Roll: spear held sideways (the roll axis), so it never digs into the sand.
BALL = pose(hips=(0, 0, 0), spine=(30, 0, 0), chest=(28, 0, 0), head=(24, 0, 0),
            thL=(-112, 6, 0), shL=(128, 0, 0), thR=(-104, -6, 0), shR=(124, 0, 0),
            aR=(F(.4, .35, -.8), F(0, .9, .2)), sword=(F(-1, 0, 0), F(0, 0, 1)), g2=(0.45, 1))

_classes.bake("gladiator_spear", GUARD, idle, run, (windup, mid, follow, recover), BLOCK, BALL, 13.5)
