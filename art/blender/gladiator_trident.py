"""Trident and net class (player): sea fighter, TURQUOISE accent. Finned bronze helm with an open face, scaled
shoulder guard on the right, short cape of two points, trident in the right hand, weighted net held in the left.
Same rig, size (1.15), facing and clip names / time marks as gladiator.py.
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
from _character import F, FIST_L, PIVOT, V, add_piece, box, column, limb, loft, slab  # noqa: E402

ch.setup("gladiator_trident", 1.15, foe.tiles(
    main=("#046c72", "#10c4c4", "#8cf6ee"), back=("#03565c", "#0a9ca0", "#52d4d0"),
    cloth=("#067c80", "#22d8d4", "#b4fff6"), accent=("#7ca4a4", "#d2f4f0", "#ffffff"),
    iron=("#7a6226", "#c9a547", "#ffeaa0")))
M = ch.METAL

# --- torso: bare, lean; turquoise kilt, wide gold belt, one broad strap
add_piece(column([(0.84, 0.205, 0.15), (0.98, 0.19, 0.145), (1.10, 0.17, 0.13)], 8), "pelvis", "hips", "main")
foe.strips("main", 9, 0.36, 0.13, 0.23, 0.18)
add_piece(column([(1.01, 0.215, 0.17), (1.15, 0.20, 0.16)], 10), "belt", "spine", "gold", M, 0.014)
add_piece(box(V((0, -0.175, 1.08)), (0.09, 0.035, 0.09), Matrix.Rotation(math.radians(45), 4, "Y")),
          "buckle", "spine", "main", bevel=0.01, smooth=False)
add_piece(column([(1.10, 0.165, 0.12), (1.30, 0.20, 0.148)], 8), "belly", "spine", "skin")
add_piece(column([(1.22, 0.19, 0.138), (1.40, 0.285, 0.178), (1.51, 0.29, 0.167), (1.58, 0.155, 0.105)], 10),
          "chestm", "chest", "skin")
for y in (-0.175, 0.172):
    add_piece(box(V((-0.02, y, 1.36)), (0.12, 0.035, 0.47), Matrix.Rotation(math.radians(-40), 4, "Y")),
              "sash", "chest", "main", bevel=0.01, smooth=False)
# cape: two pointed tails, like a fish tail
for s in (1, -1):
    bm = slab([(s * 0.02, 1.52), (s * 0.24, 1.50), (s * 0.38, 0.80), (s * 0.20, 0.98)], (0.0, 0.025), "z")
    for v in bm.verts:  # outline built flat (x, y), stood up behind the back
        x, h, t = v.co.x, v.co.y, v.co.z
        v.co = V((x, 0.20 + (1.52 - h) * 0.45 + t, h))
    add_piece(bm, "tail", "chest", "main", uv="cape", smooth=False)
add_piece(column([(1.49, 0.22, 0.17), (1.59, 0.12, 0.11)], 10), "collar", "chest", "gold", M)

# --- head: open face, bronze cap with a tall fin front to back and two side fins
add_piece(column([(1.52, 0.082, 0.082), (1.63, 0.08, 0.08)], 8), "neck", "head", "skin")
add_piece(column([(1.57, 0.085, 0.095), (1.65, 0.14, 0.15), (1.78, 0.15, 0.16)], 10, 0, -0.01), "face", "head", "skin")
foe.face(1.69, -0.158)
add_piece(column([(1.74, 0.175, 0.185), (1.84, 0.165, 0.175), (1.91, 0.10, 0.11), (1.94, 0.03, 0.03)], 10),
          "cap", "head", "bronze", M)
add_piece(column([(1.73, 0.182, 0.192), (1.775, 0.182, 0.192)], 12), "capband", "head", "gold", M)
fin = [(-0.17, 1.86), (-0.23, 2.07), (-0.08, 2.03), (-0.02, 2.19), (0.09, 2.05), (0.19, 2.14), (0.23, 1.95),
       (0.34, 1.92), (0.17, 1.80), (0.0, 1.91)]
add_piece(slab(fin, (0.0, 0.055), "x"), "fin", "head", "cloth", bevel=0.012, smooth=False)
for s in (1, -1):
    bm = slab([(s * 0.15, 1.74), (s * 0.36, 1.86), (s * 0.30, 1.76), (s * 0.34, 1.68), (s * 0.15, 1.69)], (0.02, 0.03), "z")
    for v in bm.verts:  # (x, height) outline stood up beside the cheeks
        x, h, t = v.co.x, v.co.y, v.co.z
        v.co = V((x, t, h))
    add_piece(bm, "sidefin", "head", "cloth", smooth=False)

foe.arms(0.9)
foe.legs(0.9, greaves=("L",))
for s in (1, -1):
    add_piece(column([(0.40, 0.105, 0.11), (0.50, 0.097, 0.102)], 8, s * 0.14), "garter", "shin_L" if s > 0 else "shin_R",
              "main")
# --- scaled shoulder guard on the right (trident arm): three overlapping scallops
sh = PIVOT["upperArm_R"]
axis = V((-0.62, 0, 0.78))
u = V((0, 1, 0))
w = axis.cross(u).normalized()
for off, r, tile, mat in ((0.08, 0.15, "bronze", M), (0.01, 0.19, "main", None), (-0.07, 0.20, "gold", M)):
    c = sh + axis * off
    add_piece(loft([(c - axis * 0.04, u * r, w * r), (c + axis * 0.02, u * r * 0.93, w * r * 0.93),
                    (c + axis * 0.08, u * r * 0.4, w * r * 0.4)], 8), "scale", "upperArm_R", tile, mat, smooth=False)
for side in "LR":
    el, wr = PIVOT[f"foreArm_{side}"], PIVOT[f"hand_{side}"]
    add_piece(limb(el.lerp(wr, 0.3), wr, [(0, 0.098), (1, 0.08)], 8), "bracer", f"foreArm_{side}", "bronze", M, 0.012)
    add_piece(limb(el.lerp(wr, 0.55), el.lerp(wr, 0.73), [(0, 0.10), (1, 0.094)], 8), "braceband", f"foreArm_{side}",
              "cloth")

# --- net (off hand): a weighted fan hanging from the left fist, plus a coil round the forearm
h = FIST_L


def fan(a_, b_):
    """a_ across (0..1), b_ down: narrow at the fist, wide and low at the hem."""
    spread = 0.04 + 0.30 * b_
    t = (a_ - 0.5) * 2
    return h + V((t * spread, -0.03 - 0.16 * math.cos(t * math.pi / 2) * b_, -0.54 * b_))


foe.net(fan, 5, 4, 0.0125, "offhand", "accent")
for i in range(6):
    add_piece(box(fan(i / 5, 1.0) + V((0, 0, -0.025)), (0.055, 0.055, 0.065)), "lead", "offhand", "main", smooth=False)
el, wr = PIVOT["foreArm_L"], PIVOT["hand_L"]
axis = (wr - el).normalized()
u_ = V((0, 1, 0))
w_ = axis.cross(u_).normalized()
for f_, r in ((0.35, 0.125), (0.55, 0.135)):
    c = el.lerp(wr, f_)
    foe.cord([c + (u_ * math.cos(t) + w_ * math.sin(t)) * r for t in (k * math.tau / 8 for k in range(9))], 0.022,
             "foreArm_L", "accent")

foe.trident(2.15, 0.72, 0.44, 0.17, 0.034)
ch.make_rig("GladiatorTrident")

# ============================================================ clips
GUARD = dict(
    off=(0, 0, 0), root=(0, 0, 0), hips=(3, 0, -6), spine=(6, 0, -10), chest=(5, 0, -10), head=(-7, 0, 24),
    thL=(-30, 9, 0), shL=(30, 0, 0), thR=(16, -10, 0), shR=(22, 0, 0),
    aR=(F(.65, -.25, -.70), F(.15, .80, -.30)), sword=(F(-.12, .92, .36), F(0, 0, 1)),
    aL=(F(-.65, .20, -.65), F(-.20, .85, -.10)), shield=(F(0, 1, 0), F(0, 0, 1)),
)


def pose(base=None, **kw):
    return ch.pose(GUARD if base is None else base, **kw)


def idle(f):
    b = math.sin(f / 60 * math.tau)
    return pose(spine=(6 + 2 * b, 0, -10), chest=(5 + 2 * b, 0, -10), head=(-7 - 2 * b, 0, 24),
                thL=(-30 - 3 * b, 9, 0), shL=(30 + 6 * b, 0, 0), thR=(16 - 3 * b, -10, 0), shR=(22 + 6 * b, 0, 0),
                sword=(F(-.12, .92, .36 + .06 * b), F(0, 0, 1)),
                aL=(F(-.65, .20, -.65), F(-.20, .85, -.10 + .08 * b)))


def run(f):
    t = f / 18 * math.tau
    s, c = math.sin(t), math.cos(t)
    return pose(off=(0, 0, 0.08 * abs(c)), hips=(8, 0, -5 + 9 * s), spine=(14, 0, -8 - 6 * s), chest=(10, 0, -8 - 6 * s),
                head=(-18, 0, 18), thL=(-52 * s - 8, 3, 0), shL=(18 + 78 * max(0.0, c), 0, 0),
                thR=(52 * s - 8, -3, 0), shR=(18 + 78 * max(0.0, -c), 0, 0),
                aR=(F(.60, -.30 - .25 * s, -.65), F(.15, .75, -.20)), sword=(F(-.14, .80, .58), F(0, 0, 1)),
                aL=(F(-.65, .05 + .3 * s, -.70), F(-.25, .80, -.20)))


# One-handed thrust: trident drawn back at shoulder height, then punched out; the net swings back for balance.
windup = pose(off=(0, 0.18, 0), hips=(0, 0, -22), spine=(-4, 0, -26), chest=(-4, 0, -24), head=(0, 0, 66),
              thL=(-40, 9, 0), shL=(36, 0, 0), thR=(16, -11, 0), shR=(54, 0, 0),
              aR=(F(.70, -.70, .12), F(.10, .25, .30)), sword=(F(-.05, 1, .08), F(0, 0, 1)),
              aL=(F(-.50, .75, -.35), F(-.10, 1, .05)))
mid = pose(off=(0, -0.34, 0), hips=(10, 0, 14), spine=(16, 0, 20), chest=(10, 0, 18), head=(-20, 0, -48),
           thL=(-58, 7, 0), shL=(56, 0, 0), thR=(40, -7, 0), shR=(10, 0, 0),
           aR=(F(.25, .95, -.25), F(.02, 1, -.02)), sword=(F(0, 1, -.05), F(0, 0, 1)),
           aL=(F(-.80, -.35, -.50), F(-.55, -.20, -.40)))
follow = pose(mid, off=(0, -0.50, 0), spine=(22, 0, 24), chest=(14, 0, 20),
              aR=(F(.18, 1, -.20), F(0, 1, -.06)), sword=(F(0, 1, -.10), F(0, 0, 1)))
recover = pose(follow, off=(0, -0.28, 0), spine=(16, 0, 6), chest=(10, 0, 6), head=(-14, 0, -4),
               aR=(F(.45, .35, -.80), F(.05, .95, -.20)), sword=(F(-.06, .95, -.28), F(0, 0, 1)),
               aL=(F(-.65, 0, -.70), F(-.30, .75, -.20)))

# Block: the shaft brought across the body, the net hand raised beside it.
BLOCK = pose(hips=(0, 0, 0), spine=(8, 0, 0), chest=(6, 0, 0), head=(4, 0, 0),
             thL=(-44, 11, 0), shL=(54, 0, 0), thR=(0, -11, 0), shR=(48, 0, 0),
             aR=(F(.35, .70, -.45), F(-.35, .75, .40)), sword=(F(-.86, .15, .48), F(0, 1, 0)),
             aL=(F(-.30, .80, -.45), F(.30, .75, .45)))
# Roll: trident held sideways (the roll axis), net tucked to the chest.
BALL = pose(hips=(0, 0, 0), spine=(30, 0, 0), chest=(28, 0, 0), head=(24, 0, 0),
            thL=(-112, 7, 0), shL=(128, 0, 0), thR=(-104, -7, 0), shR=(124, 0, 0),
            aR=(F(.4, .35, -.8), F(0, .9, .2)), sword=(F(-1, 0, 0), F(0, 0, 1)),
            aL=(F(-.4, .45, -.8), F(.2, .9, .3)))

_classes.bake("gladiator_trident", GUARD, idle, run, (windup, mid, follow, recover), BLOCK, BALL, 13.5)
