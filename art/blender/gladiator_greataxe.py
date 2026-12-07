"""Great axe class (player): berserker, BONE WHITE accent. Bare torso and arms, big dark fur mantle, tall white
mohawk and braided beard, huge double-bitted axe held in both hands. Same rig, size (1.15), facing and clip
names / time marks as gladiator.py.
"""
import math
import os
import sys

from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _character as ch  # noqa: E402
import _classes  # noqa: E402
import _foe as foe  # noqa: E402
from _character import F, FIST_R, PIVOT, V, add_piece, box, column, limb, loft, slab  # noqa: E402

ch.setup("gladiator_greataxe", 1.15, foe.tiles(
    main=("#9c9a94", "#e8e6df", "#ffffff"), back=("#85837e", "#c6c4bd", "#eceae4"),
    cloth=("#a5a39c", "#f0eee7", "#ffffff"), accent=("#b4b2ac", "#fbfaf5", "#ffffff"),
    leather=("#1f1410", "#46302a", "#76584a"), iron=("#4a4e5a", "#8a909f", "#d6dce8")))
M = ch.METAL

# --- torso: bare and broad, white war kilt, crossed strap
add_piece(column([(0.83, 0.24, 0.175), (0.98, 0.22, 0.17), (1.10, 0.19, 0.15)], 10), "pelvis", "hips", "main")
foe.strips("main", 7, 0.42, 0.17, 0.26, 0.205)
foe.strips("leather", 5, 0.24, 0.13, 0.285, 0.225)
add_piece(column([(1.00, 0.25, 0.20), (1.15, 0.24, 0.19)], 10), "belt", "spine", "leather", bevel=0.016)
add_piece(box(V((0, -0.205, 1.075)), (0.15, 0.045, 0.13), Matrix.Rotation(math.radians(45), 4, "Y")),
          "buckle", "spine", "gold", M, 0.016, False)
add_piece(column([(1.10, 0.19, 0.14), (1.30, 0.25, 0.18)], 10), "belly", "spine", "skin")
add_piece(column([(1.22, 0.24, 0.17), (1.38, 0.36, 0.22), (1.50, 0.36, 0.20), (1.60, 0.19, 0.13)], 12),
          "chestm", "chest", "skin")
for y in (-0.215, 0.21):
    add_piece(box(V((0, y, 1.35)), (0.09, 0.035, 0.52), Matrix.Rotation(math.radians(42), 4, "Y")),
              "strap", "chest", "leather", smooth=False)
add_piece(box(V((0, -0.245, 1.36)), (0.10, 0.03, 0.10)), "medal", "chest", "gold", M, 0.016, False)

# --- fur mantle: a ragged ring of tufts over the shoulders and down the back
add_piece(column([(1.46, 0.38, 0.24), (1.55, 0.34, 0.22), (1.63, 0.16, 0.13)], 10, 0, 0.04), "mantle", "chest", "leather",
          smooth=False)
for i in range(11):
    t = math.radians(-20 + i * 22)  # from the right shoulder round the back to the left one
    base = V((math.cos(t) * 0.34, 0.04 + math.sin(t) * 0.22, 1.53))
    tip = V((math.cos(t) * 0.52, 0.05 + math.sin(t) * 0.40, 1.38 - 0.16 * max(0.0, math.sin(t))))
    add_piece(limb(base, tip, [(0, 0.09), (1, 0.008)], 4), "tuft", "chest", "leather", smooth=False)

# --- head: bare, white war stripe, tall mohawk, braided beard
add_piece(column([(1.52, 0.11, 0.11), (1.63, 0.10, 0.10)], 8), "neck", "head", "skin")
add_piece(column([(1.57, 0.10, 0.11), (1.65, 0.15, 0.16), (1.79, 0.16, 0.17), (1.89, 0.11, 0.12), (1.93, 0.04, 0.04)],
                 10, 0, -0.01), "face", "head", "skin")
foe.face(1.725, -0.178)
add_piece(box(V((0, -0.175, 1.77)), (0.26, 0.025, 0.035)), "warpaint", "head", "main", smooth=False)
mohawk = [(-0.17, 1.84), (-0.19, 2.04), (-0.06, 2.00), (-0.02, 2.17), (0.08, 2.03), (0.16, 2.12), (0.19, 1.96),
          (0.28, 1.96), (0.19, 1.74), (0.05, 1.90)]
add_piece(slab(mohawk, (0.0, 0.085), "x"), "mohawk", "head", "accent", bevel=0.018, smooth=False)
beard = [V((0, -0.14, 1.66)), V((0, -0.22, 1.57)), V((0, -0.24, 1.45)), V((0, -0.23, 1.34))]
add_piece(loft([(p, V((r, 0, 0)), V((0, r * 0.55, 0))) for p, r in zip(beard, (0.13, 0.12, 0.075, 0.012))], 8),
          "beard", "head", "accent", smooth=False)
add_piece(column([(1.435, 0.075, 0.048), (1.475, 0.08, 0.05)], 8, 0, -0.24), "beardring", "head", "gold", M)

# --- arms: thick and bare, iron-studded leather bracers, gold arm rings
foe.arms(1.15)
for side, s in (("L", 1), ("R", -1)):
    sh, el, wr = PIVOT[f"upperArm_{side}"], PIVOT[f"foreArm_{side}"], PIVOT[f"hand_{side}"]
    add_piece(limb(sh.lerp(el, 0.58), sh.lerp(el, 0.74), [(0, 0.128), (1, 0.12)], 8), "armring", f"upperArm_{side}",
              "gold", M)
    add_piece(limb(el.lerp(wr, 0.28), wr, [(0, 0.12), (1, 0.092)], 8), "bracer", f"foreArm_{side}", "leather", bevel=0.014)
    add_piece(limb(el.lerp(wr, 0.55), el.lerp(wr, 0.72), [(0, 0.118), (1, 0.108)], 8), "braceband", f"foreArm_{side}",
              "main")
# one iron shoulder plate with spikes on the left
sh = PIVOT["upperArm_L"]
axis = V((0.6, 0, 0.8)).normalized()
u = V((0, 1, 0))
w = axis.cross(u).normalized()
add_piece(loft([(sh + axis * d, u * r, w * r) for d, r in ((0.01, 0.22), (0.10, 0.18), (0.16, 0.07))], 8),
          "plate", "upperArm_L", "iron", M, smooth=False)
for k in (-1, 0, 1):
    p = sh + axis * 0.12 + u * (k * 0.12)
    add_piece(limb(p, p + (axis + u * k * 0.4).normalized() * 0.17, [(0, 0.045), (1, 0.004)], 5), "spike", "upperArm_L",
              "gold", M)

# --- legs: fur boots
foe.legs(1.05)
for s in (1, -1):
    add_piece(column([(0.14, 0.12, 0.125), (0.26, 0.13, 0.135), (0.34, 0.105, 0.11)], 8, s * 0.14), "furboot",
              "shin_L" if s > 0 else "shin_R", "leather", smooth=False)

# --- great axe (weapon bone): long haft, two crescent bits. The bits spread along the bone's side axis (X), so
# their faces show from above when the haft is held level.
g = FIST_R


def at(d, x=0.0, z=0.0):
    return g + V((x, -d, z))


add_piece(limb(at(-0.40), at(1.12), [(0, 0.042), (1, 0.042)], 8), "haft", "weapon", "leather")
add_piece(limb(at(-0.50), at(-0.38), [(0, 0.012), (0.5, 0.075), (1, 0.05)], 8), "pommel", "weapon", "gold", M)
for d in (0.30, 0.72):
    add_piece(limb(at(d), at(d + 0.09), [(0, 0.058), (1, 0.058)], 8), "wrapring", "weapon", "main")
add_piece(limb(at(0.82), at(1.20), [(0, 0.075), (1, 0.075)], 8), "eye_", "weapon", "gold", M)


def blade(points, side, depth, name, tile, mat=None):
    """Outline in (reach from the haft, distance along it), flat in the weapon's X / forward plane."""
    bm = slab([(g.x + side * r, g.y - d) for r, d in points], (g.z, depth), "z")
    add_piece(bm, name, "weapon", tile, mat, 0.0, False)


for s in (1, -1):
    blade([(0.05, 0.90), (0.20, 0.80), (0.34, 0.66), (0.35, 1.36), (0.20, 1.22), (0.05, 1.12)], s, 0.055, "bit", "iron", M)
    blade([(0.34, 0.66), (0.44, 0.80), (0.48, 1.01), (0.44, 1.22), (0.35, 1.36)], s, 0.03, "edge", "iron", M)
    blade([(0.12, 0.95), (0.25, 0.90), (0.31, 1.01), (0.25, 1.12), (0.12, 1.07)], s, 0.075, "inlay", "accent")
add_piece(limb(at(1.18), at(1.42), [(0, 0.062), (1, 0.005)], 6), "topspike", "weapon", "gold", M)
ch.make_rig("GladiatorGreataxe")

# ============================================================ clips
GUARD = dict(
    off=(0, 0, 0), root=(0, 0, 0), hips=(3, 0, -8), spine=(7, 0, -10), chest=(5, 0, -10), head=(-6, 0, 24),
    thL=(-26, 12, 0), shL=(30, 0, 0), thR=(14, -12, 0), shR=(22, 0, 0),
    aR=(F(.65, .05, -.75), F(-.05, .95, -.2)), sword=(F(-.70, .45, .55), F(0, -.7, .7)),
    aL=(F(-.4, .5, -.7), F(.4, .85, -.1)), shield=(F(0, 1, 0), F(0, 0, 1)), g2=(0.36, 1),
)


def pose(base=None, **kw):
    return ch.pose(GUARD if base is None else base, **kw)


def idle(f):
    b = math.sin(f / 60 * math.tau)
    return pose(spine=(7 + 3 * b, 0, -10), chest=(5 + 3 * b, 0, -10), head=(-6 - 3 * b, 0, 24),
                thL=(-26 - 2 * b, 12, 0), shL=(30 + 5 * b, 0, 0), thR=(14 - 2 * b, -12, 0), shR=(22 + 5 * b, 0, 0),
                sword=(F(-.70, .45, .55 + .06 * b), F(0, -.7, .7)))


def run(f):
    t = f / 18 * math.tau
    s, c = math.sin(t), math.cos(t)
    return pose(off=(0, 0, 0.06 * abs(c)), hips=(7, 0, -6 + 8 * s), spine=(15, 0, -8 - 6 * s), chest=(10, 0, -8 - 6 * s),
                head=(-19, 0, 18), thL=(-45 * s - 8, 6, 0), shL=(18 + 70 * max(0.0, c), 0, 0),
                thR=(45 * s - 8, -6, 0), shR=(18 + 70 * max(0.0, -c), 0, 0),
                aR=(F(.65, -.1 - .18 * s, -.75), F(-.05, .9, -.1)), sword=(F(-.50, .35, .80 - .05 * s), F(0, -.7, .7)))


# Wide reaping swing: wound back on the right, swept flat across the whole front to the left.
windup = pose(off=(0, 0.08, 0), hips=(0, 0, -26), spine=(0, 0, -34), chest=(0, 0, -30), head=(-4, 0, 80),
              thL=(-36, 12, 0), shL=(36, 0, 0), thR=(16, -14, 0), shR=(44, 0, 0),
              aR=(F(.85, -.45, -.25), F(.45, -.35, .05)), sword=(F(.75, -.65, .12), F(0, 0, 1)), g2=(0.28, 1))
mid = pose(off=(0, -0.18, 0), hips=(8, 0, 4), spine=(14, 0, 6), chest=(10, 0, 6), head=(-18, 0, -12),
           thL=(-46, 12, 0), shL=(48, 0, 0), thR=(24, -12, 0), shR=(18, 0, 0),
           aR=(F(.30, .70, -.60), F(-.15, 1, -.10)), sword=(F(.05, 1, .02), F(0, 0, 1)), g2=(0.30, 1))
follow = pose(mid, off=(0, -0.24, 0), hips=(8, 0, 24), spine=(14, 0, 32), chest=(10, 0, 28), head=(-16, 0, -66),
              aR=(F(-.20, .65, -.65), F(-.80, .55, -.05)), sword=(F(-.92, .30, .05), F(0, 0, 1)), g2=(0.30, 1))
recover = pose(follow, off=(0, -0.14, 0), spine=(12, 0, 18), chest=(8, 0, 16), head=(-10, 0, -34),
               aR=(F(.15, .50, -.80), F(-.55, .75, -.15)), sword=(F(-.90, .40, .15), F(0, 0, 1)))

# Block: the haft braced across the body, head high on the left.
BLOCK = pose(hips=(0, 0, 0), spine=(8, 0, 0), chest=(6, 0, 0), head=(4, 0, 0),
             thL=(-42, 14, 0), shL=(54, 0, 0), thR=(0, -14, 0), shR=(48, 0, 0),
             aR=(F(.45, .6, -.55), F(-.1, .85, .45)), sword=(F(-.80, .10, .60), F(0, 1, 0)), g2=(0.45, 1))
BALL = pose(hips=(0, 0, 0), spine=(30, 0, 0), chest=(28, 0, 0), head=(24, 0, 0),
            thL=(-112, 10, 0), shL=(128, 0, 0), thR=(-104, -10, 0), shR=(124, 0, 0),
            aR=(F(.5, .35, -.8), F(0, .9, .2)), sword=(F(-1, 0, 0), F(0, 0, 1)), g2=(0.45, 1))

_classes.bake("gladiator_greataxe", GUARD, idle, run, (windup, mid, follow, recover), BLOCK, BALL, 13.0)
