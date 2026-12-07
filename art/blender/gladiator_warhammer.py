"""Warhammer class (player): heavy dark-steel plate, AMBER accent. Much broader than the sword hero: huge
shoulders, closed great helm with horns, amber tabard and mantle, big two-handed warhammer. Same rig, size
(1.15), facing and clip names / time marks as gladiator.py.
"""
import math
import os
import sys

from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _character as ch  # noqa: E402
import _classes  # noqa: E402
import _foe as foe  # noqa: E402
from _character import F, FIST_R, PIVOT, TAIL, V, add_piece, box, cape_mesh, column, limb, loft, slab  # noqa: E402

ch.setup("gladiator_warhammer", 1.15, foe.tiles(
    main=("#a84a06", "#ee8612", "#ffc03c"), back=("#8c3c05", "#cd6c0c", "#f4a028"),
    cloth=("#9a4306", "#e07a0e", "#ffb232"), accent=("#c46a08", "#ffa41c", "#ffe27a"),
    iron=("#30333d", "#5d6372", "#a9b0c0")))
M = ch.METAL

# --- thick torso in plate
add_piece(column([(0.82, 0.27, 0.20), (0.98, 0.26, 0.195), (1.10, 0.25, 0.19)], 10), "pelvis", "hips", "iron", M)
foe.strips("leather", 8, 0.30, 0.18, 0.29, 0.23)
add_piece(box(V((0, -0.265, 0.80)), (0.22, 0.035, 0.46), Matrix.Rotation(math.radians(-9), 4, "X")),
          "tabard", "hips", "main", bevel=0.01, smooth=False)
add_piece(column([(0.99, 0.30, 0.24), (1.16, 0.295, 0.235)], 12), "belt", "spine", "leather", bevel=0.018)
add_piece(box(V((0, -0.245, 1.075)), (0.18, 0.045, 0.14)), "buckle", "spine", "gold", M, 0.018, False)
add_piece(column([(1.10, 0.26, 0.20), (1.30, 0.30, 0.22)], 10), "belly", "spine", "iron", M)
add_piece(column([(1.22, 0.29, 0.21), (1.38, 0.40, 0.26), (1.52, 0.40, 0.23), (1.60, 0.22, 0.15)], 12),
          "chestm", "chest", "iron", M)
add_piece(box(V((0, -0.255, 1.36)), (0.24, 0.035, 0.32)), "plastron", "chest", "main", bevel=0.012, smooth=False)
add_piece(box(V((0, -0.28, 1.39)), (0.11, 0.03, 0.11), Matrix.Rotation(math.radians(45), 4, "Y")),
          "stud", "chest", "gold", M, 0.012, False)
add_piece(cape_mesh(top=0.36, spread=0.10, length=0.72, jag=0.09, back=0.07), "mantle", "chest", "main", uv="cape")

# --- great helm: closed, flat-topped, two thick horns and an amber transverse crest
add_piece(column([(1.52, 0.14, 0.14), (1.64, 0.13, 0.13)], 8), "neck", "head", "leather")
add_piece(column([(1.57, 0.18, 0.19), (1.72, 0.21, 0.22), (1.88, 0.20, 0.21), (1.96, 0.12, 0.13)], 10),
          "helm", "head", "iron", M, 0.012)
add_piece(box(V((0, -0.218, 1.735)), (0.27, 0.03, 0.045)), "slit", "head", "dark", smooth=False)
add_piece(box(V((0, -0.222, 1.65)), (0.055, 0.035, 0.17)), "nasal", "head", "gold", M, 0.0, False)
add_piece(column([(1.76, 0.222, 0.232), (1.80, 0.222, 0.232)], 10), "helmband", "head", "gold", M)
for s in (1, -1):
    pts = [V((s * 0.18, 0, 1.82)), V((s * 0.35, -0.01, 1.87)), V((s * 0.43, -0.05, 2.02)), V((s * 0.40, -0.09, 2.14))]
    for i, (p, q) in enumerate(zip(pts, pts[1:])):
        r = (0.075, 0.056, 0.036, 0.006)
        add_piece(limb(p, q, [(0, r[i]), (1, r[i + 1])], 5), "horn", "head", "gold", M)
crest = [(-0.27, 1.92), (-0.24, 2.07), (-0.10, 2.15), (0.10, 2.15), (0.24, 2.07), (0.27, 1.92), (0.0, 1.97)]
bm = slab([(y, z) for y, z in crest], (0.0, 0.11), "x")
add_piece(bm, "crest", "head", "accent", bevel=0.025, smooth=False)

# --- arms: thick, gauntleted
foe.arms(1.15)
for side, s in (("L", 1), ("R", -1)):
    el, wr = PIVOT[f"foreArm_{side}"], PIVOT[f"hand_{side}"]
    add_piece(limb(el.lerp(wr, 0.18), wr, [(0, 0.13), (1, 0.11)], 8), "gauntlet", f"foreArm_{side}", "iron", M, 0.016)
    add_piece(box(TAIL[f"hand_{side}"], (0.18, 0.18, 0.18), Matrix.Rotation(s * math.radians(45), 4, "Y")),
              "fist", f"hand_{side}", "leather", bevel=0.04)
    # huge pauldrons: amber dome over a steel skirt with a gold lip
    sh = PIVOT[f"upperArm_{side}"] + V((s * 0.05, 0, 0.01))
    axis = V((s * 0.55, 0, 0.83)).normalized()
    u = V((0, 1, 0))
    w = axis.cross(u).normalized()

    def ring(off, r):
        return (sh + axis * off, u * r, w * r)

    add_piece(loft([ring(-0.10, 0.245), ring(-0.01, 0.235)], 8), "pskirt", f"upperArm_{side}", "iron", M)
    add_piece(loft([ring(-0.02, 0.26), ring(0.025, 0.26)], 8), "plip", f"upperArm_{side}", "gold", M)
    add_piece(loft([ring(0.02, 0.23), ring(0.11, 0.19), ring(0.17, 0.08)], 8), "pdome", f"upperArm_{side}", "main")
    add_piece(limb(sh + axis * 0.15, sh + axis * 0.27, [(0, 0.05), (1, 0.006)], 6), "spike", f"upperArm_{side}", "gold", M)

# --- legs: armoured
foe.legs(1.18, greaves=("L", "R"), tile="iron")
for s in (1, -1):
    add_piece(box(V((s * 0.15, -0.115, 0.51)), (0.16, 0.08, 0.14)), "knee", "shin_L" if s > 0 else "shin_R", "gold", M,
              0.0, False)

# --- warhammer (weapon bone): long haft, massive head, striking faces along the bone's up axis
g = FIST_R


def at(d, x=0.0, z=0.0):
    return g + V((x, -d, z))


add_piece(limb(at(-0.32), at(1.08), [(0, 0.045), (1, 0.045)], 8), "haft", "weapon", "leather")
add_piece(limb(at(-0.42), at(-0.30), [(0, 0.03), (0.5, 0.085), (1, 0.05)], 8), "pommel", "weapon", "gold", M)
for d in (0.62, 0.80):
    add_piece(limb(at(d), at(d + 0.07), [(0, 0.062), (1, 0.062)], 8), "collar", "weapon", "gold", M)
add_piece(box(at(1.08), (0.30, 0.34, 0.44)), "hammerhead", "weapon", "iron", M, 0.035, False)
for z in (1, -1):
    add_piece(box(at(1.08, 0, z * 0.27), (0.37, 0.41, 0.12)), "strikeface", "weapon", "iron", M, 0.035, False)
    add_piece(box(at(1.08, 0, z * 0.19), (0.35, 0.39, 0.05)), "band", "weapon", "accent", bevel=0.01, smooth=False)
for x in (1, -1):
    add_piece(box(at(1.08, x * 0.155), (0.03, 0.17, 0.17), Matrix.Rotation(math.radians(45), 4, "X")),
              "rune", "weapon", "accent", bevel=0.008, smooth=False)
add_piece(limb(at(1.23), at(1.44), [(0, 0.07), (1, 0.005)], 6), "topspike", "weapon", "gold", M)
ch.make_rig("GladiatorWarhammer")

# ============================================================ clips
UP = F(0, -.4, 1)
GUARD = dict(
    off=(0, 0, 0), root=(0, 0, 0), hips=(3, 0, -6), spine=(7, 0, -8), chest=(5, 0, -8), head=(-6, 0, 20),
    thL=(-24, 12, 0), shL=(28, 0, 0), thR=(12, -12, 0), shR=(20, 0, 0),
    aR=(F(.65, .05, -.75), F(-.05, .95, -.2)), sword=(F(-.85, .38, .36), F(0, -.7, .7)),
    aL=(F(-.4, .5, -.7), F(.4, .85, -.1)), shield=(F(0, 1, 0), F(0, 0, 1)), g2=(0.38, 1),
)


def pose(base=None, **kw):
    return ch.pose(GUARD if base is None else base, **kw)


def idle(f):
    b = math.sin(f / 60 * math.tau)
    return pose(spine=(7 + 2.5 * b, 0, -8), chest=(5 + 2.5 * b, 0, -8), head=(-6 - 3 * b, 0, 20),
                thL=(-24 - 2 * b, 12, 0), shL=(28 + 5 * b, 0, 0), thR=(12 - 2 * b, -12, 0), shR=(20 + 5 * b, 0, 0),
                sword=(F(-.85, .38, .36 + .05 * b), F(0, -.7, .7)))


def run(f):
    t = f / 18 * math.tau
    s, c = math.sin(t), math.cos(t)
    return pose(off=(0, 0, 0.05 * abs(c)), hips=(6, 0, -4 + 7 * s), spine=(14, 0, -6 - 6 * s), chest=(9, 0, -6 - 6 * s),
                head=(-18, 0, 14), thL=(-40 * s - 8, 7, 0), shL=(18 + 65 * max(0.0, c), 0, 0),
                thR=(40 * s - 8, -7, 0), shR=(18 + 65 * max(0.0, -c), 0, 0),
                aR=(F(.65, -.05 - .2 * s, -.75), F(-.05, .9, -.1)), sword=(F(-.55, .45, .70 - .05 * s), F(0, -.7, .7)))


# Overhead smash: hammer hauled up and back over the helm, then brought down to the sand in front.
windup = pose(off=(0, 0.12, 0), hips=(-4, 0, 0), spine=(-14, 0, -6), chest=(-12, 0, -6), head=(14, 0, 6),
              thL=(-30, 12, 0), shL=(30, 0, 0), thR=(18, -12, 0), shR=(36, 0, 0),
              aR=(F(.55, .45, .70), F(-.45, .15, .88)), sword=(F(0, -.70, .72), F(0, .72, .70)), g2=(0.24, 1))
mid = pose(off=(0, -0.20, 0), hips=(6, 0, 0), spine=(10, 0, 0), chest=(8, 0, 0), head=(-10, 0, 0),
           thL=(-44, 10, 0), shL=(44, 0, 0), thR=(28, -10, 0), shR=(14, 0, 0),
           aR=(F(.5, .75, .35), F(-.4, .85, .35)), sword=(F(0, .75, .66), F(0, -.66, .75)), g2=(0.30, 1))
follow = pose(mid, off=(0, -0.34, 0), hips=(14, 0, 0), spine=(30, 0, 0), chest=(20, 0, 0), head=(-34, 0, 0),
              thL=(-56, 10, 0), shL=(66, 0, 0), thR=(26, -10, 0), shR=(30, 0, 0),
              aR=(F(.4, .6, -.70), F(-.35, .85, -.40)), sword=(F(0, .85, -.52), F(0, .52, .85)), g2=(0.38, 1))
recover = pose(follow, off=(0, -0.26, 0), spine=(26, 0, -4), chest=(16, 0, -4), head=(-24, 0, 8),
               sword=(F(-.1, .88, -.46), F(0, .46, .88)))

# Block: the haft braced level across the chest.
BLOCK = pose(hips=(0, 0, 0), spine=(8, 0, 0), chest=(6, 0, 0), head=(4, 0, 0),
             thL=(-42, 14, 0), shL=(54, 0, 0), thR=(0, -14, 0), shR=(48, 0, 0),
             aR=(F(.45, .6, -.55), F(-.1, .85, .45)), sword=(F(-.96, .05, .28), F(0, .3, 1)), g2=(0.55, 1))
BALL = pose(hips=(0, 0, 0), spine=(30, 0, 0), chest=(28, 0, 0), head=(24, 0, 0),
            thL=(-112, 10, 0), shL=(128, 0, 0), thR=(-104, -10, 0), shR=(124, 0, 0),
            aR=(F(.5, .35, -.8), F(0, .9, .2)), sword=(F(-1, 0, 0), F(0, 0, 1)), g2=(0.45, 1))

_classes.bake("gladiator_warhammer", GUARD, idle, run, (windup, mid, follow, recover), BLOCK, BALL, 12.5)
