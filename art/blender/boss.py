"""Champion of Rome as Neptune (ADR 006): big and pointed, BRONZE. Three-spiked crown, pale beard, spiked
shoulders, jagged cape, giant trident in the right hand, weighted net in the left (offhand bone).
Clips: idle (2 s), run (1 s), attack (thrust), slam, net (1 s each, same marks), roar (1 s).
Scale 1.45, the size of the game primitive.
"""
import math
import os
import sys

import numpy as np
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _character as ch  # noqa: E402
import _foe as foe  # noqa: E402
import _paint as paint  # noqa: E402
from _character import F, FIST_L, PIVOT, V, add_piece, box, cape_mesh, column, keyed, limb, loft, slab  # noqa: E402


def decorate(name, tile, w, h, cols):
    if name == "back":  # cape: dark folds, broad gold hem, a gold trident
        for fx in (0.17, 0.5, 0.83):
            for i in range(14):
                paint.stamp(tile, w * fx + ch.rng.uniform(-5, 5), 30 + i * 15, 40, 17, math.pi / 2,
                            paint.rgb(cols[0]), 0.55, ch.rng)
        gold = ch.paint_tile(w, h, ch.ATLAS["gold"][1])
        yy, xx = np.mgrid[0:h, 0:w]
        dx = np.abs(xx - w / 2)
        mask = yy < 62
        mask |= (dx < 8) & (yy > 80) & (yy < 215)
        mask |= (np.abs(yy - 163) < 8) & (dx < 56)
        mask |= (np.abs(dx - 49) < 8) & (yy > 163) & (yy < 215)
        tile = np.where(mask[..., None], gold, tile).astype(np.float32)
    return tile


ch.setup("boss", 1.45, foe.tiles(
    main=("#33241a", "#5e432b", "#8e6a44"), back=("#1f130c", "#3f2817", "#664527"),
    bronze=("#4c321a", "#997136", "#f0c880"), cloth=("#291a10", "#4c331e", "#76542f"),
    skin=("#6e452e", "#a8744e", "#d8a47a"),
    accent=("#a99f8a", "#ded6c2", "#fffaec")), decorate)
M = ch.METAL


def spike(base, tip, r, name, bone, tile="gold", n=4):
    add_piece(limb(base, tip, [(0, r), (1, 0.004)], n), name, bone, tile, M, 0.0, False)


# --- torso: bronze muscle cuirass, gold belt, skirt of pointed blades
add_piece(column([(0.82, 0.25, 0.19), (0.98, 0.24, 0.18), (1.10, 0.22, 0.17)], 10), "pelvis", "hips", "cloth")
for i in range(10):
    t = (i + 0.5) * math.tau / 10
    out = V((math.cos(t) * 0.275, math.sin(t) * 0.22, 0.97))
    turn = Matrix.Rotation(math.atan2(out.x / 0.275 ** 2, -out.y / 0.22 ** 2), 4, "Z")
    bm = slab([(-0.08, 0.02), (0.08, 0.02), (0.075, -0.24), (0.0, -0.38), (-0.075, -0.24)], (0.0, 0.04), "x")
    for v in bm.verts:  # outline was drawn in (y, z): swap to face outward, then flare
        v.co = out + turn @ (Matrix.Rotation(math.radians(-14), 4, "X") @ V((v.co.y, v.co.x, v.co.z)))
    add_piece(bm, "lame", "hips", "bronze" if i % 2 else "cloth", M if i % 2 else None, 0.0, False)
add_piece(column([(1.00, 0.28, 0.22), (1.17, 0.265, 0.21)], 12), "belt", "spine", "gold", M, 0.018)
add_piece(box(V((0, -0.22, 1.085)), (0.16, 0.05, 0.16), Matrix.Rotation(math.radians(45), 4, "Y")), "buckle", "spine",
          "bronze", M, 0.015, False)
add_piece(column([(1.12, 0.23, 0.175), (1.30, 0.27, 0.20)], 10), "belly", "spine", "bronze", M)
add_piece(column([(1.22, 0.26, 0.19), (1.40, 0.37, 0.235), (1.53, 0.37, 0.215), (1.61, 0.20, 0.13)], 12), "cuirass",
          "chest", "bronze", M)
add_piece(box(V((0, -0.23, 1.38)), (0.13, 0.05, 0.13), Matrix.Rotation(math.radians(45), 4, "Y")), "medal", "chest",
          "gold", M, 0.018, False)

# --- cape with a jagged hem
L, TOP, SPREAD = 1.08, 0.38, 0.27
bm = cape_mesh(TOP, SPREAD, L, 0.0, cols=9, back=0.03)
low = sorted((v for v in bm.verts if abs(v.co.z - (1.55 - L)) < 1e-5), key=lambda v: v.co.x)
for i, v in enumerate(low):  # two layers, so the verts come in pairs of equal x
    if (i // 2) % 2:
        v.co.z += 0.22
add_piece(bm, "cape", "chest", "back", uv="cape")
for s in (1, -1):
    add_piece(column([(1.52, 0.085, 0.085), (1.63, 0.05, 0.05)], 8, s * 0.22, -0.13), "clasp", "chest", "gold", M)

# --- head: pale beard, bronze helm, three-spiked crown
add_piece(column([(1.52, 0.12, 0.11), (1.64, 0.12, 0.11)], 8), "neck", "head", "skin")
add_piece(column([(1.57, 0.10, 0.11), (1.66, 0.155, 0.165), (1.80, 0.165, 0.175)], 10, 0, -0.01), "face", "head", "skin")
foe.face(1.725, -0.18)
beard = slab([(-0.17, 1.69), (-0.06, 1.66), (0.06, 1.66), (0.17, 1.69), (0.15, 1.52), (0.07, 1.47), (0.0, 1.36),
              (-0.07, 1.47), (-0.15, 1.52)], (-0.19, 0.09), "z")
for v in beard.verts:  # outline (x, z) extruded along y
    v.co = V((v.co.x, v.co.z - 0.02 - 0.5 * max(0.0, v.co.y - 1.55) * 0.0, v.co.y))
add_piece(beard, "beard", "head", "accent", bevel=0.022, smooth=False)
add_piece(box(V((0, -0.205, 1.665)), (0.19, 0.06, 0.045)), "moustache", "head", "accent", bevel=0.012, smooth=False)
add_piece(column([(1.78, 0.20, 0.21), (1.89, 0.20, 0.21), (1.96, 0.12, 0.13)], 12), "dome", "head", "bronze", M)
add_piece(column([(1.775, 0.23, 0.24), (1.85, 0.235, 0.245)], 12), "crownring", "head", "gold", M, 0.012)
spike(V((0, -0.20, 1.83)), V((0, -0.30, 2.26)), 0.085, "spikef", "head")
for s in (1, -1):
    spike(V((s * 0.19, -0.04, 1.83)), V((s * 0.38, -0.06, 2.17)), 0.078, "spikes", "head")
    spike(V((s * 0.12, 0.14, 1.83)), V((s * 0.19, 0.24, 2.02)), 0.05, "spikeb", "head")
    add_piece(box(V((s * 0.185, 0.02, 1.70)), (0.065, 0.23, 0.20)), "cheek", "head", "bronze", M, 0.015, False)

foe.arms(1.22)
foe.legs(1.15, greaves=("L", "R"), tile="bronze")

# --- spiked pauldrons and bracers
for side, s in (("R", -1), ("L", 1)):
    sh = PIVOT[f"upperArm_{side}"]
    axis = V((s * 0.55, 0, 0.83)).normalized()
    u = V((0, 1, 0))
    w = axis.cross(u).normalized()
    for off, r, tile in ((0.09, 0.185, "bronze"), (0.01, 0.215, "gold")):
        c = sh + axis * off
        add_piece(loft([(c - axis * 0.05, u * r, w * r), (c + axis * 0.025, u * r * 0.9, w * r * 0.9),
                        (c + axis * 0.085, u * r * 0.45, w * r * 0.45)], 10), "pauldron", f"upperArm_{side}", tile, M)
    top = sh + axis * 0.14
    for lean, length in ((V((0, 0, 0)), 0.27), (V((0, -0.8, -0.1)), 0.20), (V((0, 0.8, -0.1)), 0.20)):
        d = (axis + lean).normalized()
        spike(top - axis * 0.04 + lean * 0.07, top + d * length, 0.055, "shspike", f"upperArm_{side}")
    el, wr = PIVOT[f"foreArm_{side}"], PIVOT[f"hand_{side}"]
    add_piece(limb(el.lerp(wr, 0.2), wr, [(0, 0.128), (1, 0.102)], 8), "bracer", f"foreArm_{side}", "bronze", M, 0.015)
    add_piece(column([(0.50, 0.14, 0.145), (0.58, 0.11, 0.115)], 8, s * 0.14), "knee", f"shin_{side}", "gold", M)

foe.trident(2.6, 0.87, 0.52, 0.22, 0.045)


# --- weighted net, hanging from the left fist (the game hides this bone while a thrown net flies)
def bag(u, v):
    ang = u * math.tau
    r = 0.04 + 0.23 * math.sin(math.pi * min(v, 0.85) * 0.75)
    return FIST_L + V((math.cos(ang) * r, math.sin(ang) * r, 0.02 - 0.62 * v))


foe.net(bag, 8, 4, 0.013, "offhand", "accent")
for i in range(8):
    add_piece(box(bag(i / 8, 1.0) + V((0, 0, -0.03)), (0.055, 0.055, 0.07)), "lead", "offhand", "iron", M, smooth=False)
add_piece(column([(FIST_L.z - 0.09, 0.07, 0.07), (FIST_L.z + 0.05, 0.05, 0.05)], 8, FIST_L.x, FIST_L.y), "knot",
          "offhand", "accent", smooth=False)
ch.make_rig("Champion")

# ============================================================ clips
UP = F(0, 1, 0)
HANG = (F(0, 1, 0), F(0, 0, 1))  # offhand: (face, up); the net hangs opposite to "up"
GUARD = dict(
    off=(0, 0, 0), root=(0, 0, 0), hips=(0, 0, -4), spine=(2, 0, -5), chest=(0, 0, -6), head=(0, 0, 12),
    thL=(-16, 12, 0), shL=(18, 0, 0), thR=(8, -12, 0), shR=(12, 0, 0),
    aR=(F(.8, .05, -.6), F(.3, .85, -.25)), sword=(F(.42, -.04, 1), UP),
    aL=(F(-.75, .1, -.65), F(-.45, .75, -.35)), shield=HANG, g2=(-0.42, 0),
)


def pose(base=None, **kw):
    return ch.pose(GUARD if base is None else base, **kw)


def idle(f):
    b = math.sin(f / 60 * math.tau)
    return pose(spine=(2 + 1.5 * b, 0, -5), chest=(2 * b, 0, -6), head=(-2 * b, 0, 12),
                thL=(-16 - 2 * b, 12, 0), shL=(18 + 4 * b, 0, 0), thR=(8 - 2 * b, -12, 0), shR=(12 + 4 * b, 0, 0),
                aL=(F(-.75, .1, -.65), F(-.45, .75, -.35 + .08 * b)))


def run(f):  # long, heavy strides, trident carried slanting forward
    t = f / 30 * math.tau
    s, c = math.sin(t), math.cos(t)
    return pose(off=(0, 0, 0.045 * abs(c)), hips=(4, 3 * c, 7 * s), spine=(9, 0, -7 * s), chest=(6, 0, -8 * s),
                head=(-10, 0, 7 * s), thL=(-36 * s - 6, 7, 0), shL=(14 + 55 * max(0.0, c), 0, 0),
                thR=(36 * s - 6, -7, 0), shR=(14 + 55 * max(0.0, -c), 0, 0),
                aR=(F(.8, -.05 - .2 * s, -.6), F(.3, .8, -.15)), sword=(F(.15, .7, .72), UP),
                aL=(F(-.75, .1 + .3 * s, -.65), F(-.45, .75, -.4)))


# attack = trident thrust
t_wind = pose(off=(0, 0.20, 0), hips=(0, 0, -16), spine=(-6, 0, -26), chest=(-6, 0, -28), head=(0, 0, 66),
              thL=(-38, 10, 0), shL=(34, 0, 0), thR=(16, -12, 0), shR=(52, 0, 0),
              aR=(F(.75, -.65, .1), F(.2, .05, .25)), sword=(F(-.05, 1, .05), F(0, 0, 1)),
              aL=(F(-.6, .75, -.2), F(-.2, .98, .05)))
t_mid = pose(off=(0, -0.30, 0), hips=(8, 0, 8), spine=(16, 0, 14), chest=(10, 0, 18), head=(-20, 0, -34),
             thL=(-54, 9, 0), shL=(52, 0, 0), thR=(36, -9, 0), shR=(10, 0, 0),
             aR=(F(.35, .9, -.2), F(.0, 1, -.02)), sword=(F(-.06, 1, -.08), F(0, 0, 1)),
             aL=(F(-.8, -.4, -.4), F(-.7, -.5, -.4)))
t_follow = pose(t_mid, off=(0, -0.45, 0), spine=(22, 0, 18), chest=(12, 0, 20))
t_rec = pose(t_follow, off=(0, -0.28, 0), spine=(20, 0, 8), chest=(12, 0, 8), head=(-12, 0, -12),
             aR=(F(.5, .4, -.75), F(.05, .9, -.4)), sword=(F(-.1, .85, -.4), F(0, 0, 1)))
THRUST = foe.strike(GUARD, t_wind, t_mid, t_follow, t_rec)

# slam: both hands (net swinging with the left), trident high overhead, then smashed into the sand
s_wind = pose(off=(0, 0.06, 0), hips=(-4, 0, 0), spine=(-12, 0, -4), chest=(-14, 0, -6), head=(-12, 0, 8),
              thL=(-22, 14, 0), shL=(26, 0, 0), thR=(10, -14, 0), shR=(22, 0, 0),
              aR=(F(.6, .25, .78), F(-.2, .15, .96)), sword=(F(-.12, -.35, .93), F(0, .93, .35)),
              g2=(-0.42, 1), shield=(F(0, 1, .2), F(0, -.2, 1)))
s_mid = pose(s_wind, off=(0, -0.2, 0), hips=(14, 0, 0), spine=(30, 0, 0), chest=(20, 0, 0), head=(-34, 0, 0),
             thL=(-72, 16, 0), shL=(80, 0, 0), thR=(-14, -16, 0), shR=(76, 0, 0),
             aR=(F(.35, .9, -.3), F(-.15, .85, -.5)), sword=(F(-.08, .78, -.62), F(0, .62, .78)))
s_follow = pose(s_mid, spine=(34, 0, 0), aR=(F(.35, .85, -.42), F(-.15, .8, -.58)),
                sword=(F(-.08, .74, -.67), F(0, .67, .74)))
s_rec = pose(s_follow, spine=(28, 0, 0), chest=(16, 0, 0), g2=(-0.42, 1))
SLAM = foe.strike(GUARD, s_wind, s_mid, s_follow, s_rec)

# net: wound up behind on the left, then thrown forward in a wide swing
n_wind = pose(off=(0, 0.12, 0), spine=(-4, 0, 26), chest=(-6, 0, 30), head=(0, 0, -52),
              thL=(14, 12, 0), shL=(40, 0, 0), thR=(-34, -11, 0), shR=(34, 0, 0),
              aL=(F(-.78, -.55, .28), F(-.55, -.5, .67)), shield=(F(0, .9, .45), F(0, -.45, .9)),
              aR=(F(.7, .45, -.55), F(.35, .9, .1)), sword=(F(.3, .3, .9), UP))
n_mid = pose(n_wind, off=(0, -0.22, 0), spine=(14, 0, -16), chest=(10, 0, -22), head=(-16, 0, 36),
             thL=(-46, 11, 0), shL=(46, 0, 0), thR=(28, -11, 0), shR=(12, 0, 0),
             aL=(F(-.4, .85, .25), F(-.05, 1, .1)), shield=(F(0, .2, 1), F(0, -1, .2)),
             aR=(F(.8, -.35, -.5), F(.6, .25, -.3)))
n_follow = pose(n_mid, spine=(18, 0, -24), chest=(12, 0, -28), head=(-16, 0, 48),
                aL=(F(.15, .92, -.3), F(.4, .85, -.3)), shield=(F(0, .3, .95), F(0, -.95, .3)))
n_rec = pose(n_follow, spine=(12, 0, -12), chest=(8, 0, -14), head=(-8, 0, 24),
             aL=(F(-.4, .65, -.65), F(-.2, .85, -.5)), shield=(F(0, 1, .4), F(0, -.4, 1)))
NET = foe.strike(GUARD, n_wind, n_mid, n_follow, n_rec)

# roar: chest out, head thrown back, both arms spread, trident brandished
ROAR = pose(off=(0, 0.04, 0), spine=(-10, 0, 0), chest=(-16, 0, 0), head=(-30, 0, 0),
            thL=(-18, 17, 0), shL=(26, 0, 0), thR=(6, -17, 0), shR=(22, 0, 0),
            aR=(F(.9, .15, .4), F(.2, .2, .96)), sword=(F(.22, .1, .97), UP),
            aL=(F(-.92, .2, .33), F(-.6, .35, .72)), shield=HANG)


def roar(f):
    p = keyed([(0, GUARD), (7, ROAR), (23, ROAR), (30, GUARD)], f)
    if 7 < f < 23:
        shake = math.sin(f * 2.4)
        p = pose(p, chest=(-16 + 3 * shake, 0, 2 * shake), head=(-30 - 4 * shake, 0, 0))
    return p


ch.bake({
    "idle": (60, idle, True),
    "run": (30, run, True),
    "attack": (30, lambda f: keyed(THRUST, f), True),
    "slam": (30, lambda f: keyed(SLAM, f), True),
    "net": (30, lambda f: keyed(NET, f), True),
    "roar": (30, roar, True),
})
foe.sheet("boss", idle(0), (run(7), run(22)),
          [(keyed(THRUST, 8), 45), (keyed(THRUST, 14), 45), (keyed(SLAM, 8), 20), (keyed(SLAM, 8), 80),
           (keyed(SLAM, 14), 45), (keyed(NET, 8), 20), (keyed(NET, 12), 45), (keyed(NET, 14), 0),
           (roar(12), 0), (roar(12), 40)], view=24, dist=15.5, aim=1.1)
