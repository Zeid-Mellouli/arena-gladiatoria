"""Parts shared by the enemy gladiators (anatomy, belt strips, net lattice, trident, clip and sheet layout)."""
import math
import os
import sys

from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _character as ch  # noqa: E402
from _character import FIST_R, PIVOT, TAIL, V, add_piece, box, column, limb, loft  # noqa: E402

# Same atlas slots for every enemy: two 256 px tiles on top, eight 128 px tiles below.
SLOTS = {"main": (0, 256, 256, 256), "back": (256, 256, 256, 256),
         "bronze": (0, 128, 128, 128), "gold": (128, 128, 128, 128), "iron": (256, 128, 128, 128),
         "skin": (384, 128, 128, 128), "cloth": (0, 0, 128, 128), "leather": (128, 0, 128, 128),
         "accent": (256, 0, 128, 128), "dark": (384, 0, 128, 128)}
BASE = {"bronze": ("#6e4a22", "#b07a3a", "#efc06c"), "gold": ("#8f6a1e", "#d8ac3c", "#fbe38c"),
        "iron": ("#3c3e48", "#6c7080", "#b4b9c8"), "skin": ("#8a5a3c", "#c58b5f", "#eebd94"),
        "leather": ("#3a2415", "#6a4428", "#9c6c43"), "dark": ("#150f0b", "#241a13", "#3a2c20")}


def tiles(**colors):
    return {k: (SLOTS[k], colors.get(k, BASE.get(k))) for k in SLOTS}


def strips(tile, n, length, width, rx=0.25, ry=0.195, z=0.84):
    for i in range(n):
        t = (i + 0.5) * math.tau / n
        out = V((math.cos(t) * rx, math.sin(t) * ry, z + 0.13 - length / 2))
        turn = Matrix.Rotation(math.atan2(out.x / rx ** 2, -out.y / ry ** 2), 4, "Z")
        add_piece(box(out, (width, 0.04, length), turn @ Matrix.Rotation(math.radians(-13), 4, "X")),
                  "strip", "hips", tile, smooth=False)


def arms(k, n=8):
    for side, s in (("L", 1), ("R", -1)):
        sh, el, wr = PIVOT[f"upperArm_{side}"], PIVOT[f"foreArm_{side}"], PIVOT[f"hand_{side}"]
        add_piece(limb(sh, el + (el - sh) * 0.08, [(0, 0.10 * k), (0.35, 0.115 * k), (1, 0.08 * k)], n),
                  "uarm", f"upperArm_{side}", "skin")
        add_piece(limb(el - (wr - el) * 0.1, wr, [(0, 0.078 * k), (0.35, 0.092 * k), (1, 0.064 * k)], n),
                  "farm", f"foreArm_{side}", "skin")
        add_piece(box(TAIL[f"hand_{side}"], (0.14 * k, 0.14 * k, 0.14 * k), Matrix.Rotation(s * math.radians(45), 4, "Y")),
                  "hand", f"hand_{side}", "skin", bevel=0.03)


def legs(k, greaves=(), tile="bronze", n=8):
    for side, s in (("L", 1), ("R", -1)):
        x = s * 0.14
        add_piece(column([(0.44, 0.088 * k, 0.09 * k), (0.70, 0.12 * k, 0.125 * k), (0.93, 0.11 * k, 0.12 * k)], n, x),
                  "thigh", f"thigh_{side}", "skin")
        add_piece(column([(0.06, 0.07 * k, 0.075 * k), (0.34, 0.095 * k, 0.10 * k), (0.52, 0.083 * k, 0.087 * k)], n, x),
                  "shin", f"shin_{side}", "skin")
        if side in greaves:
            add_piece(column([(0.12, 0.09 * k, 0.098 * k), (0.38, 0.115 * k, 0.12 * k), (0.55, 0.108 * k, 0.115 * k)], n, x),
                      "greave", f"shin_{side}", tile, ch.METAL, 0.015)
        else:
            add_piece(column([(0.10, 0.082 * k, 0.088 * k), (0.20, 0.088 * k, 0.094 * k)], n, x),
                      "wrap", f"shin_{side}", "leather")
        add_piece(box(V((x, -0.065, 0.065)), (0.17 * k, 0.32, 0.13)), "boot", f"shin_{side}", "leather", bevel=0.035)


def cord(points, r, bone, tile, n=3):
    """A thin tube through the points: one rope of a net."""
    rings = []
    for i, p in enumerate(points):
        d = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        u = d.orthogonal().normalized()
        rings.append((p, u * r, d.cross(u) * r))
    add_piece(loft(rings, n), "cord", bone, tile, smooth=False)


def net(point, nu, nv, r, bone, tile):
    """Diamond lattice over a surface point(u, v), u and v in 0..1: nu x nv cords in each diagonal."""
    for sign in (1, -1):
        for i in range(-nv, nu):
            pts = []
            for j in range(nv + 1):
                u = (i + (j if sign > 0 else nv - j)) / nu
                if -1e-6 <= u <= 1 + 1e-6:
                    pts.append(point(u, j / nv))
            if len(pts) > 1:
                cord(pts, r, bone, tile)
    for v in (0.0, 1.0):  # selvedge
        cord([point(i / nu, v) for i in range(nu + 1)], r * 1.4, bone, tile)


def trident(length, behind, tine, spread, thick):
    """On the weapon bone, pointing forward. behind: butt to fist; tine: length of the three points."""
    g = FIST_R

    def at(d, x=0.0):
        return g + V((x, -d, 0))

    neck = length - behind - tine
    add_piece(limb(at(-behind), at(neck), [(0, thick), (1, thick)], 6), "shaft", "weapon", "leather")
    add_piece(limb(at(-behind - 0.07), at(-behind + 0.05), [(0, 0.02), (0.5, thick * 1.8), (1, thick * 1.1)], 6),
              "butt", "weapon", "gold", ch.METAL)
    add_piece(limb(at(neck - 0.12), at(neck + 0.02), [(0, thick * 1.2), (1, thick * 2.0)], 6), "socket", "weapon",
              "gold", ch.METAL)
    add_piece(box(at(neck + 0.04), (spread * 2 + 0.07, thick * 2.0, 0.085)), "crossbar", "weapon", "gold", ch.METAL,
              0.016, False)
    for x, reach in ((-spread, 0.86), (0.0, 1.0), (spread, 0.86)):
        tip = neck + tine * reach
        add_piece(limb(at(neck + 0.04, x), at(tip - 0.13, x), [(0, thick * 0.95), (1, thick * 0.8)], 4), "tine", "weapon",
                  "iron", ch.METAL)
        add_piece(limb(at(tip - 0.15, x), at(tip, x), [(0, 0.012), (0.2, thick * 2.0), (1, 0.003)], 4), "barb", "weapon",
                  "iron", ch.METAL)


def face(z=1.68, y=-0.17):
    for s in (1, -1):
        add_piece(box(V((s * 0.062, y, z)), (0.05, 0.025, 0.028)), "eye", "head", "dark", smooth=False)
        add_piece(box(V((s * 0.065, y - 0.006, z + 0.037)), (0.085, 0.035, 0.024),
                      Matrix.Rotation(s * math.radians(-14), 4, "Y")), "brow", "head", "dark", smooth=False)


# Attack time marks, shared with the hero: wind-up 0-0.3 s (frames 0-9), active 9-14, recovery to frame 30.
def strike(guard, windup, mid, follow, recover):
    return [(0, guard), (6, windup), (9, windup), (11.5, mid), (14, follow), (19, recover), (30, guard)]


def sheet(name, idle, run, clips, **kw):
    """Preview: idle from 4 sides, 2 run frames, then (pose, heading) extras."""
    panels = [(idle, 0, True), (idle, 45, True), (idle, 90, True), (idle, 180, True),
              (run[0], 60, True), (run[1], -60, True)] + [(p, h, True) for p, h in clips]
    ch.finish(name, panels, idle, **kw)
