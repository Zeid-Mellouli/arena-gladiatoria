"""Player gladiator (ADR 006): chunky top-down hero, painted atlas, clips idle / run / attack / block / roll.
Shared rig, mesh, atlas and pose helpers: _character.py. Scale 1.15, the size of the game primitive.
"""
import math
import os
import sys

import bmesh
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _character import *  # noqa: E402,F403
import _character as ch  # noqa: E402

# ============================================================ painted atlas
# name: (x, y, w, h) in pixels from the bottom left; (shadow, mid, light)
ATLAS = {
    "shield": ((0, 256, 256, 256), ("#1b4172", "#2f6fb8", "#5a96d8")),
    "cape": ((256, 256, 256, 256), ("#123460", "#22558f", "#3f7cc0")),
    "bronze": ((0, 128, 128, 128), ("#6e4a22", "#b07a3a", "#efc06c")),
    "gold": ((128, 128, 128, 128), ("#8f6a1e", "#d8ac3c", "#fbe38c")),
    "iron": ((256, 128, 128, 128), ("#6d7280", "#aeb5c2", "#eef2f8")),
    "skin": ((384, 128, 128, 128), ("#96624a", "#d29a72", "#f4c8a2")),
    "tunic": ((0, 0, 128, 128), ("#1d4a80", "#2f6fb8", "#5a96d8")),
    "leather": ((128, 0, 128, 128), ("#3a2415", "#6a4428", "#9c6c43")),
    "crest": ((256, 0, 128, 128), ("#2560a8", "#3f93e0", "#a6e2ff")),
    "dark": ((384, 0, 128, 128), ("#150f0b", "#241a13", "#3a2c20")),
}


def decorate(name, tile, w, h, cols):
    if name == "cape":  # gold hem and dark folds
        for fx in (0.17, 0.5, 0.83):
            for i in range(14):
                paint.stamp(tile, w * fx + ch.rng.uniform(-5, 5), 30 + i * 15, 40, 17, math.pi / 2, paint.rgb(cols[0]), 0.55, ch.rng)
                paint.stamp(tile, w * (fx + 0.12) + ch.rng.uniform(-4, 4), 30 + i * 15, 34, 9, math.pi / 2, paint.rgb(cols[2]), 0.5, ch.rng)
        gold = ch.paint_tile(w, 30, ATLAS["gold"][1])
        tile[:30] = gold
        tile[30:35] = paint.rgb("#0d2444")
    if name == "shield":  # painted emblem: gold ring, laurel leaves, eight-ray sun
        yy, xx = np.mgrid[0:h, 0:w]
        r = np.hypot(xx - w / 2, yy - h / 2)
        ang = np.arctan2(yy - h / 2, xx - w / 2)
        light = np.clip(((yy - h / 2) - (xx - w / 2)) / w + 0.5, 0, 1)[..., None]
        lo, mid, hi = (paint.rgb(c) for c in cols)
        tile = (lo + (hi - lo) * light).astype(np.float32)
        paint.strokes(tile, ch.rng, [lo, mid, hi], 230, 38, 10, 0.8, 0.5, 0.5)
        gold = ch.paint_tile(w, h, ATLAS["gold"][1])
        ray = r < 52 + 34 * np.clip(np.cos(ang * 8), 0, 1) ** 6
        for mask, shade in ((ray | ((r > 96) & (r < 108)), 0.0),):
            tile = np.where(mask[..., None], gold, tile)
        tile[(r > 108) & (r < 112)] = paint.rgb("#0d2444")
        for i in range(24):
            t = i * math.tau / 24
            paint.stamp(tile, w / 2 + math.cos(t) * 86, h / 2 + math.sin(t) * 86, 18, 8, t + 2.1, paint.rgb("#f6e6a8"), 0.9)
    return tile


ch.setup("gladiator", 1.15, ATLAS, decorate)
S, MAT, METAL = ch.S, ch.MAT, ch.METAL

# --- hips and torso
add_piece(column([(0.84, 0.23, 0.17), (0.98, 0.22, 0.17), (1.10, 0.20, 0.15)], 10), "pelvis", "hips", "tunic")
for i in range(10):  # leather strips (pteruges)
    t = (i + 0.5) * math.tau / 10
    out = V((math.cos(t) * 0.25, math.sin(t) * 0.195, 0.84))
    turn = Matrix.Rotation(math.atan2(out.x / 0.25 ** 2, -out.y / 0.195 ** 2), 4, "Z")
    add_piece(box(out, (0.12, 0.04, 0.26), turn @ Matrix.Rotation(math.radians(-13), 4, "X")),
              "strip", "hips", "leather", smooth=False)
add_piece(column([(1.00, 0.25, 0.20), (1.15, 0.245, 0.195)], 12), "belt", "spine", "leather", bevel=0.015)
add_piece(box(V((0, -0.205, 1.07)), (0.14, 0.04, 0.11)), "buckle", "spine", "gold", METAL, 0.012, False)
add_piece(column([(1.10, 0.20, 0.15), (1.30, 0.23, 0.17)], 10), "belly", "spine", "tunic")
add_piece(column([(1.22, 0.22, 0.16), (1.38, 0.31, 0.21), (1.50, 0.31, 0.19), (1.58, 0.18, 0.12)], 12),
          "chestm", "chest", "tunic")
add_piece(box(V((0, -0.205, 1.38)), (0.09, 0.045, 0.40), Matrix.Rotation(math.radians(38), 4, "Y")),
          "baldric", "chest", "leather", bevel=0.012, smooth=False)
for s in (1, -1):  # cape clasps
    add_piece(column([(1.50, 0.065, 0.065), (1.60, 0.04, 0.04)], 8, s * 0.2, -0.13), "clasp", "chest", "gold", METAL)



# --- cape: a folded shell from the shoulders to the knees
add_piece(cape_mesh(), "cape", "chest", "cape", uv="cape")

# --- head and big helmet
add_piece(column([(1.52, 0.10, 0.10), (1.62, 0.10, 0.10)], 8), "neck", "head", "skin")
add_piece(column([(1.56, 0.10, 0.11), (1.65, 0.165, 0.17), (1.78, 0.17, 0.17)], 10, 0, -0.01), "face", "head", "skin")
add_piece(column([(1.70, 0.215, 0.225), (1.80, 0.22, 0.23), (1.89, 0.18, 0.19), (1.945, 0.09, 0.10)], 12),
          "dome", "head", "bronze", METAL)
add_piece(loft([(V((0, 0, z)), V((rx, 0, 0)), V((0, ry, 0))) for z, rx, ry in
                ((1.725, 0.21, 0.22), (1.70, 0.285, 0.30), (1.74, 0.27, 0.285), (1.765, 0.21, 0.22))], 12, closed=True),
          "brim", "head", "gold", METAL)
add_piece(box(V((0, -0.215, 1.66)), (0.07, 0.05, 0.14)), "nasal", "head", "bronze", METAL, 0.0, False)
for s in (1, -1):
    add_piece(box(V((s * 0.15, -0.12, 1.64)), (0.07, 0.14, 0.17), Matrix.Rotation(s * math.radians(35), 4, "Z")),
              "cheek", "head", "bronze", METAL, 0.0, False)
    add_piece(box(V((s * 0.065, -0.172, 1.685)), (0.055, 0.02, 0.028)), "eye", "head", "dark", smooth=False)
add_piece(box(V((0, 0.14, 1.66)), (0.30, 0.10, 0.14)), "neckguard", "head", "bronze", METAL, 0.0, False)
add_piece(box(V((0, 0.0, 1.955)), (0.085, 0.34, 0.06)), "crestbase", "head", "gold", METAL, 0.0, False)
crest = [(-0.20, 1.93), (-0.28, 2.00), (-0.23, 2.08), (-0.10, 2.13), (0.08, 2.14), (0.24, 2.08),
         (0.33, 1.97), (0.34, 1.84), (0.26, 1.78), (0.20, 1.90), (0.10, 1.965), (-0.08, 1.975)]
add_piece(slab(crest, (0.0, 0.13), "x"), "crest", "head", "crest", bevel=0.03, smooth=False)

# --- arms
for side, s in (("L", 1), ("R", -1)):
    sh, el, wr = PIVOT[f"upperArm_{side}"], PIVOT[f"foreArm_{side}"], PIVOT[f"hand_{side}"]
    fist = TAIL[f"hand_{side}"]
    add_piece(limb(sh, el + (el - sh) * 0.08, [(0, 0.10), (0.35, 0.115), (1, 0.082)]), "uarm", f"upperArm_{side}", "skin")
    add_piece(limb(el - (wr - el) * 0.1, wr, [(0, 0.08), (0.35, 0.092), (1, 0.066)]), "farm", f"foreArm_{side}", "skin")
    add_piece(limb(el.lerp(wr, 0.3), wr, [(0, 0.108), (1, 0.088)], 8), "bracer", f"foreArm_{side}",
              "bronze" if side == "L" else "leather", METAL if side == "L" else MAT, 0.014)
    add_piece(box(fist, (0.15, 0.15, 0.15), Matrix.Rotation(s * math.radians(45), 4, "Y")),
              "hand", f"hand_{side}", "skin", bevel=0.035)

# Big layered pauldrons: rounded rings, larger on the sword arm.
for side, s, k in (("R", -1, 1.12), ("L", 1, 0.9)):
    sh = PIVOT[f"upperArm_{side}"]
    axis = V((s * 0.62, 0, 0.78))
    u = V((0, 1, 0))
    w = axis.cross(u).normalized()
    for i, (off, r, tile) in enumerate(((0.085, 0.14, "bronze"), (0.015, 0.175, "gold"), (-0.065, 0.185, "bronze"))):
        if side == "L" and i == 2:
            continue
        c = sh + axis * off * k + V((s * 0.04 * i, 0, 0))
        rr = r * k
        add_piece(loft([(c - axis * 0.045, u * rr, w * rr), (c + axis * 0.02, u * rr * 0.94, w * rr * 0.94),
                        (c + axis * 0.07, u * rr * 0.5, w * rr * 0.5)], 10), "pauldron",
                  f"upperArm_{side}", tile, METAL)

# --- legs
for side, s in (("L", 1), ("R", -1)):
    x = s * 0.14
    add_piece(column([(0.44, 0.088, 0.09), (0.70, 0.12, 0.125), (0.93, 0.11, 0.12)], 8, x), "thigh", f"thigh_{side}", "skin")
    add_piece(column([(0.06, 0.07, 0.075), (0.34, 0.095, 0.10), (0.52, 0.083, 0.087)], 8, x), "shin", f"shin_{side}", "skin")
    add_piece(column([(0.12, 0.09, 0.098), (0.38, 0.115, 0.12), (0.53, 0.108, 0.115)], 8, x), "greave", f"shin_{side}",
              "bronze", METAL, 0.015)
    add_piece(box(V((x, -0.065, 0.065)), (0.18, 0.33, 0.13)), "boot", f"shin_{side}", "leather", bevel=0.035)

# --- sword (weapon bone): blade forward, flat side up
g = FIST_R
add_piece(limb(g + V((0, 0.09, 0)), g + V((0, -0.11, 0)), [(0, 0.042), (1, 0.042)], 8), "grip", "weapon", "leather")
add_piece(limb(g + V((0, 0.17, 0)), g + V((0, 0.07, 0)), [(0, 0.035), (0.5, 0.075), (1, 0.04)], 8), "pommel", "weapon",
          "gold", METAL)
add_piece(box(g + V((0, -0.125, 0)), (0.31, 0.065, 0.08)), "guard", "weapon", "gold", METAL, 0.018, False)


def blade():
    bm = bmesh.new()
    outline = [(0.14, 0.09), (0.36, 0.078), (0.60, 0.115), (0.72, 0.092)]
    rings = []
    for d, hw in outline:
        rings.append([bm.verts.new(g + V((x, -d, z))) for x, z in ((hw, 0), (0, 0.027), (-hw, 0), (0, -0.027))])
    tip = bm.verts.new(g + V((0, -0.87, 0)))
    for p, q in zip(rings, rings[1:]):
        for i in range(4):
            bm.faces.new((p[i], p[(i + 1) % 4], q[(i + 1) % 4], q[i]))
    for i in range(4):
        bm.faces.new((rings[-1][i], rings[-1][(i + 1) % 4], tip))
    bm.faces.new(rings[0])
    return bm


add_piece(blade(), "blade", "weapon", "iron", METAL, 0.0, False, uv="blade")

# --- round shield (offhand bone): vertical, outer face forward
SR = 0.43
c = FIST_L + V((0, -0.07, 0))


def disc(profile, n=18, closed=False):
    return loft([(c + V((0, -d, 0)), V((r, 0, 0)), V((0, 0, r))) for d, r in profile], n, closed=closed)


add_piece(disc([(0.0, SR * 0.9), (0.05, SR * 0.9), (0.085, SR * 0.6), (0.10, SR * 0.2)]), "face", "offhand",
          "shield", uv="disc")
add_piece(disc([(-0.012, SR * 0.87), (-0.012, SR), (0.05, SR * 1.015), (0.075, SR * 0.94), (0.045, SR * 0.87)],
               closed=True), "rim", "offhand", "bronze", METAL)
add_piece(disc([(0.09, 0.115), (0.14, 0.095), (0.175, 0.04)], 10), "umbo", "offhand", "gold", METAL)

make_rig("Gladiator")

# ============================================================ clips
# Angles in degrees (x: + bends forward / swings a leg back, y: + leans left, z: + turns left).
# aR / aL: (upper arm, forearm) directions; sword: (blade, flat normal); shield: (face normal, up).
GUARD = dict(
    off=(0, 0, 0), root=(0, 0, 0), hips=(0, 0, 0), spine=(5, 0, -6), chest=(5, 0, -8), head=(-6, 0, 12),
    thL=(-24, 7, 0), shL=(26, 0, 0), thR=(10, -7, 0), shR=(16, 0, 0),
    aR=(F(.62, .05, -.75), F(.35, .85, -.15)), sword=(F(.38, .85, .38), F(-.2, -.3, 1)),
    aL=(F(-.65, .15, -.72), F(-.15, .95, .05)), shield=(F(-.45, .85, .30), F(0, 0, 1)),
)



def pose(base=None, **kw):
    return ch.pose(GUARD if base is None else base, **kw)


# --- idle (2 s loop)
def idle(f):
    b = math.sin(f / 60 * math.tau)
    return pose(spine=(5 + 2 * b, 0, -6), chest=(5 + 2.5 * b, 0, -8), head=(-6 - 3 * b, 0, 12),
                thL=(-24 - 2 * b, 7, 0), shL=(26 + 5 * b, 0, 0), thR=(10 - 2 * b, -7, 0), shR=(16 + 5 * b, 0, 0),
                aR=(F(.62, .05, -.75), F(.35, .85, -.15 + .06 * b)), sword=(F(.38, .85, .38 + .07 * b), F(-.2, -.3, 1)),
                aL=(F(-.65, .15, -.72), F(-.15, .95, .05 + .05 * b)))


# --- run (0.6 s loop, two steps)
def run(f):
    t = f / 18 * math.tau
    s, c = math.sin(t), math.cos(t)
    return pose(off=(0, 0, 0.06 * abs(c)), hips=(4, 0, 9 * s), spine=(10, 0, -9 * s), chest=(8, 0, -9 * s),
                head=(-14, 0, 9 * s),
                thL=(-46 * s - 8, 3, 0), shL=(18 + 70 * max(0.0, c), 0, 0),
                thR=(46 * s - 8, -3, 0), shR=(18 + 70 * max(0.0, -c), 0, 0),
                aR=(F(.6, -.25 - .45 * s, -.75), F(.35, .55 - .3 * s, -.35)), sword=(F(.45, .75, .15 - .2 * s), F(-.2, -.2, 1)),
                aL=(F(-.65, .1 + .2 * s, -.7), F(-.2, .95, .15)))


# --- attack (1 s). Time marks: wind-up 0-0.3 s, active 0.3-0.4667 s, recovery to 1.0 s.
windup = pose(off=(0, 0.04, 0), spine=(-3, 0, -25), chest=(-3, 0, -28), head=(0, 0, 40),
              thL=(-20, 7, 0), shL=(20, 0, 0), thR=(18, -7, 0), shR=(32, 0, 0),
              aR=(F(.8, -.55, .1), F(.4, -.35, .85)), sword=(F(.45, -.8, .45), F(0, .45, .9)),
              aL=(F(-.45, .6, -.55), F(-.1, 1, .15)), shield=(F(-.5, .8, .25), F(0, 0, 1)))
mid = pose(off=(0, -0.15, 0), spine=(14, 0, 0), chest=(8, 0, 0), head=(-12, 0, 0),
           thL=(-40, 6, 0), shL=(42, 0, 0), thR=(26, -6, 0), shR=(8, 0, 0),
           aR=(F(.35, .9, -.1), F(.12, 1, -.05)), sword=(F(.05, 1, 0), F(0, 0, 1)),
           aL=(F(-.8, -.05, -.6), F(-.45, .5, -.35)), shield=(F(-.8, .55, .25), F(0, 0, 1)))
follow = pose(mid, off=(0, -0.28, 0), spine=(16, 0, 22), chest=(10, 0, 22), head=(-12, 0, -34),
              aR=(F(-.2, .95, -.2), F(-.7, .65, -.15)), sword=(F(-.9, .45, -.05), F(0, 0, 1)))
recover = pose(follow, off=(0, -0.2, 0), spine=(16, 0, 10), chest=(10, 0, 8), head=(-12, 0, -12),
               aR=(F(.1, .6, -.8), F(-.2, .85, -.45)), sword=(F(-.35, .75, -.5), F(0, .4, 1)))
ATTACK = [(0, GUARD), (6, windup), (9, windup), (11.5, mid), (14, follow), (19, recover), (30, GUARD)]

# --- block (0.2 s, then hold the last frame)
BLOCK = pose(off=(0, 0, 0), spine=(10, 0, 5), chest=(8, 0, 5), head=(6, 0, -8),
             thL=(-48, 9, 0), shL=(58, 0, 0), thR=(-2, -9, 0), shR=(52, 0, 0),
             aR=(F(.65, -.3, -.7), F(.5, .25, -.5)), sword=(F(.7, -.45, -.1), F(0, 0, 1)),
             aL=(F(-.25, .75, -.35), F(.35, .75, .4)), shield=(F(0, .93, .36), F(0, 0, 1)))

# --- roll (0.5 s): one forward tumble in 0.4 s, 0.1 s to stand up
BALL = pose(spine=(30, 0, 0), chest=(28, 0, 0), head=(24, 0, 0),
            thL=(-112, 6, 0), shL=(128, 0, 0), thR=(-104, -6, 0), shR=(124, 0, 0),
            aR=(F(.45, .35, -.8), F(0, .9, .2)), sword=(F(.35, -.3, -.88), F(1, 0, 0)),
            aL=(F(-.45, .35, -.8), F(0, .9, .2)), shield=(F(-1, .25, 0), F(0, 0, 1)))


def roll(f):
    tuck = keyed([(0, GUARD), (3, BALL), (9, BALL), (12, mix(BALL, GUARD, 0.6)), (15, GUARD)], f)
    k = min(f / 12, 1.0)
    ang = 360 * (0.3 * k + 0.7 * smooth(k))
    local, off = solve(pose(tuck, root=(ang, 0, 0)), False)
    weight = min(1.0, f / 3, max(0.0, (14 - f) / 3))
    # Turn the root around a point inside the ball and bring that point down near the ground.
    pivot = V((0, 0, 0.92)) * S
    centre = V((0, 0, 0.92 + (0.56 - 0.92) * weight)) * S
    grounded = solve(tuck, True)[1]
    off = centre - rot((ang, 0, 0)) @ pivot + grounded * (1 - weight)
    return pose(tuck, root=(ang, 0, 0), off=tuple(off / S))


CLIPS = {  # name: (last frame, pose at frame, auto ground)
    "idle": (60, idle, True),
    "run": (18, run, True),
    "attack": (30, lambda f: keyed(ATTACK, f), True),
    "block": (6, lambda f: mix(GUARD, BLOCK, smooth(f / 6)), True),
    "roll": (15, roll, False),
}

bake(CLIPS)

finish("gladiator", [
    (idle(0), 0, True), (idle(0), 45, True), (idle(0), 90, True), (idle(0), 180, True),
    (run(4), 60, True), (run(13), -60, True), (keyed(ATTACK, 8), 30, True), (keyed(ATTACK, 11.5), 30, True),
    (keyed(ATTACK, 14), 30, True), (BLOCK, 30, True), (roll(4), 70, False), (roll(8), 70, False),
], idle(0))
