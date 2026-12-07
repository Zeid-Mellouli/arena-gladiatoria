"""The big cat shared by lion.py and tiger.py: body, rig and the five clips.
Footprint: rump to chest within the 0.7 m gameplay radius; the head sticks out in front, the tail behind.
"""
import math
import os
import sys

from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _beast as bt  # noqa: E402
import _character as ch  # noqa: E402
from _character import V, add_piece, box, limb  # noqa: E402

TILES = {"body": (0, 256, 256, 256), "leg": (256, 256, 256, 256), "head": (0, 128, 128, 128),
         "light": (128, 128, 128, 128), "mane": (256, 128, 128, 128), "mane2": (384, 128, 128, 128),
         "dark": (0, 0, 128, 128), "eye": (128, 0, 128, 128), "pink": (256, 0, 128, 128), "tooth": (384, 0, 128, 128)}
COMMON = {"dark": ("#1a1410", "#2a1c16", "#43302a"), "eye": ("#b9a41c", "#f0dc3c", "#fbf29a"),
          "pink": ("#5a1c20", "#93343a", "#c05a5c"), "tooth": ("#b8ac90", "#e6dcc4", "#f2ecdc")}


def rig():
    bt.bone("root", None, (0, 0, 0), (0, 0, 0.25))
    bt.bone("hips", "root", (0, 0.42, 0.80), (0, 0.72, 0.80))
    bt.bone("spine", "hips", (0, 0.30, 0.80), (0, -0.05, 0.80))
    bt.bone("chest", "spine", (0, -0.05, 0.80), (0, -0.45, 0.84))
    bt.bone("neck", "chest", (0, -0.45, 0.90), (0, -0.65, 1.05))
    bt.bone("head", "neck", (0, -0.65, 1.05), (0, -1.02, 1.05))
    bt.bone("jaw", "head", (0, -0.75, 0.96), (0, -1.06, 0.93))
    bt.bone("tail1", "hips", (0, 0.70, 0.88), (0, 1.00, 0.70))
    bt.bone("tail2", "tail1", (0, 1.00, 0.70), (0, 1.27, 0.56))
    bt.bone("tail3", "tail2", (0, 1.27, 0.56), (0, 1.48, 0.68))
    for side, s in (("L", 1), ("R", -1)):
        bt.leg(f"F{side}", "chest", (s * 0.24, -0.38, 0.76), (s * 0.27, -0.27, 0.43), (s * 0.27, -0.42, 0.13),
               (s * 0.27, -0.58, 0.05), 1)
        bt.leg(f"H{side}", "hips", (s * 0.22, 0.48, 0.78), (s * 0.27, 0.30, 0.48), (s * 0.27, 0.60, 0.22),
               (s * 0.27, 0.50, 0.05), -1)


def build():
    rig()
    # trunk of the body in three overlapping parts, deep chest, narrow waist
    for name, bone, pts in (
        ("rump", "hips", [(0.78, 0.13, 0.15, 0.84), (0.64, 0.25, 0.27, 0.81), (0.40, 0.28, 0.28, 0.79), (0.14, 0.23, 0.24, 0.79)]),
        ("waist", "spine", [(0.34, 0.24, 0.25, 0.79), (0.10, 0.23, 0.24, 0.78), (-0.16, 0.27, 0.28, 0.79)]),
        ("ribs", "chest", [(0.02, 0.26, 0.28, 0.79), (-0.22, 0.34, 0.37, 0.79), (-0.44, 0.31, 0.34, 0.83), (-0.58, 0.18, 0.22, 0.88)]),
    ):
        o = bt.tube([((0, y, z), rx, rz) for y, rx, rz, z in pts], 12, name, bone, "body")
        bt.wrap(o, "body", -0.6, 0.8, 0.80)
    for side, s in (("L", 1), ("R", -1)):
        top, mid, ankle = (bt.PIVOT[f"{b}F{side}"] for b in ("upper", "lower", "paw"))
        bt.tube([(top + V((-s * 0.02, 0, 0.08)), 0.12, 0.15), (top.lerp(mid, 0.5), 0.12, 0.14), (mid, 0.09, 0.105)], 8,
                "arm", f"upperF{side}", "leg")
        bt.tube([(mid + V((0, 0, 0.05)), 0.095, 0.10), (mid.lerp(ankle, 0.5), 0.082, 0.085), (ankle, 0.072, 0.075)], 8,
                "fore", f"lowerF{side}", "leg")
        bt.blob((ankle.x, ankle.y - 0.06, 0.075), (0.115, 0.15, 0.08), "paw", f"pawF{side}", "leg")
        top, mid, ankle = (bt.PIVOT[f"{b}H{side}"] for b in ("upper", "lower", "paw"))
        bt.tube([(top + V((-s * 0.03, 0.02, 0.07)), 0.12, 0.17), (top.lerp(mid, 0.5), 0.13, 0.18), (mid, 0.09, 0.10)], 8,
                "thigh", f"upperH{side}", "leg")
        bt.tube([(mid + V((0, -0.02, 0.03)), 0.09, 0.095), (ankle, 0.062, 0.068)], 8, "shank", f"lowerH{side}", "leg")
        bt.tube([(ankle + V((0, 0, 0.03)), 0.066, 0.07), (V((ankle.x, ankle.y - 0.02, 0.07)), 0.064, 0.064)], 6, "hock",
                f"pawH{side}", "leg")
        bt.blob((ankle.x, ankle.y - 0.07, 0.07), (0.10, 0.14, 0.072), "foot", f"pawH{side}", "leg")
        for key, y in (("F", -0.56), ("H", 0.42)):
            for dx in (-0.055, 0.0, 0.055):
                add_piece(box(V((s * 0.27 + dx, y, 0.045)), (0.025, 0.07, 0.04)), "claw", f"paw{key}{side}", "dark",
                          smooth=False)
    bt.tube([((0, -0.42, 0.86), 0.22, 0.23), ((0, -0.66, 1.02), 0.17, 0.18)], 10, "neck", "neck", "head")
    # head: broad skull, short muzzle, open-able jaw
    bt.blob((0, -0.76, 1.10), (0.23, 0.21, 0.20), "skull", "head", "head")
    bt.tube([((0, -0.86, 1.07), 0.15, 0.11), ((0, -1.05, 1.03), 0.10, 0.08)], 10, "muzzle", "head", "head")
    for s in (1, -1):
        bt.blob((s * 0.055, -1.045, 0.995), (0.075, 0.07, 0.062), "whisker", "head", "light", 2)
        add_piece(box(V((s * 0.095, -0.945, 1.15)), (0.075, 0.04, 0.045), Matrix.Rotation(s * math.radians(-18), 4, "Y")),
                  "eye", "head", "eye", smooth=False)
        add_piece(box(V((s * 0.095, -0.965, 1.15)), (0.022, 0.018, 0.045)), "pupil", "head", "dark", smooth=False)
        add_piece(box(V((s * 0.10, -0.94, 1.195)), (0.12, 0.07, 0.035), Matrix.Rotation(s * math.radians(-20), 4, "Y")),
                  "brow", "head", "dark", smooth=False)
        add_piece(limb(V((s * 0.06, -1.04, 0.975)), V((s * 0.065, -1.05, 0.885)), [(0, 0.022), (1, 0.003)], 4), "fang",
                  "head", "tooth", smooth=False)
        add_piece(limb(V((s * 0.065, -1.015, 0.92)), V((s * 0.07, -1.025, 0.975)), [(0, 0.018), (1, 0.003)], 4), "fang2",
                  "jaw", "tooth", smooth=False)
    add_piece(box(V((0, -1.10, 1.065)), (0.085, 0.05, 0.05)), "nose", "head", "dark", bevel=0.015, smooth=False)
    bt.tube([((0, -0.76, 0.95), 0.11, 0.055), ((0, -1.03, 0.915), 0.07, 0.038)], 8, "jawbone", "jaw", "light")
    add_piece(box(V((0, -0.91, 0.968)), (0.11, 0.20, 0.018)), "tongue", "jaw", "pink", smooth=False)
    add_piece(box(V((0, -0.88, 0.995)), (0.15, 0.17, 0.018)), "mouth", "head", "pink", smooth=False)


def ears(z, spread, size, tile, inner):
    for s in (1, -1):
        c = V((s * spread, -0.70, z))
        bt.blob(c, (size, 0.05, size), "ear", "head", tile, 2)
        bt.blob(c + V((0, -0.035, -0.008)), (size * 0.6, 0.03, size * 0.6), "inear", "head", inner, 1, smooth=False)


def tail(radius, tile, tuft=None):
    pts = [bt.PIVOT["tail1"], bt.PIVOT["tail2"], bt.PIVOT["tail3"], bt.TAIL["tail3"]]
    for i in range(3):
        d = (pts[i + 1] - pts[i]).normalized()
        r0, r1 = radius * (1 - 0.12 * i), radius * (1 - 0.12 * (i + 1))
        a, b = pts[i] - d * 0.03, pts[i + 1] + d * 0.02
        o = bt.tube([(a, r0, r0), (a.lerp(b, 0.5), (r0 + r1) / 2, (r0 + r1) / 2), (b, r1, r1)], 7, "tail", f"tail{i + 1}", tile)
        bt.remap(o, tile, lambda c, i=i: (0.5 + c.x * 3, (i + min(max((c.y - pts[i].y) / (pts[i + 1].y - pts[i].y), 0), 1)) / 3))
    if tuft:
        bt.blob(pts[3] + V((0, 0.04, 0.03)), (0.10, 0.13, 0.10), "tuft", "tail3", tuft, 2, 0.35, False)


# ============================================================ clips
def clips(name, windup_s, active_s, recovery_s, walk_s, stride):
    """Attack marks: wind-up 0..A, blow A..B, recovery B..END (the server's windup, active, recovery)."""
    stance = dict(off=(0, 0, 0), neck=(4, 0, 0), head=(-2, 0, 0), jaw=(4, 0, 0), tail1=(0, 0, 6), tail2=(0, 0, 8),
                  tail3=(0, 0, 8), FL=(0.02, 0, 0), FR=(-0.02, 0, 0))

    def idle(t):
        k = t / 2.0 * math.tau
        s = math.sin(k)
        return dict(stance, off=(0, 0, -0.012 * (1 - math.cos(k))), chest=(1.5 * s, 0, 0), neck=(4 + 3 * s, 0, 0),
                    head=(-2 - 2 * s, 0, 7 * math.sin(k)), jaw=(6 + 5 * max(0, s), 0, 0), tail1=(3 * s, 0, 14 * s),
                    tail2=(0, 0, 18 * math.sin(k - 0.8)), tail3=(0, 0, 22 * math.sin(k - 1.6)))

    def walk(t):
        u = t / walk_s
        k = u * math.tau
        p = dict(stance, off=(0, 0, -0.04 + 0.025 * math.cos(2 * k)), hips=(2 * math.sin(2 * k), 3 * math.sin(k), 4 * math.sin(k)),
                 chest=(-2 * math.sin(2 * k), 0, -7 * math.sin(k)), neck=(12, 0, 0), head=(-10 + 2 * math.cos(2 * k), 0, 3 * math.sin(k)),
                 tail1=(-8, 0, 12 * math.sin(k)), tail2=(-6, 0, 14 * math.sin(k - 0.8)), tail3=(0, 0, 16 * math.sin(k - 1.6)))
        # trot: diagonal pairs
        for key, phase in (("FL", 0.0), ("HR", 0.04), ("FR", 0.5), ("HL", 0.54)):
            dy, dz, paw = bt.gait(u + phase, stride, 0.20, 0.55)
            p[key] = (0, dy, dz)
            p["p" + key] = (paw,)
        return p

    # wind-up: sink back on the haunches, head low, jaws open, tail up; then one paw rises
    crouch = dict(stance, off=(0, 0.20, -0.22), hips=(-8, 0, 0), chest=(8, 0, 0), neck=(14, 0, 0), head=(-20, 0, 0),
                  jaw=(26, 0, 0), tail1=(38, 0, -14), tail2=(14, 0, -18), tail3=(10, 0, -20),
                  FL=(0.08, -0.12, 0), FR=(-0.08, -0.12, 0))
    cocked = dict(crouch, off=(0, 0.26, -0.18), hips=(-4, 0, 0), chest=(-12, 0, -8), neck=(6, 0, 6), head=(-8, 0, 8),
                  jaw=(42, 0, 0), tail1=(48, 0, 18), tail2=(14, 0, 22), FR=(-0.34, -0.16, 0.90), pFR=(-60,),
                  FL=(0.08, -0.08, 0))
    leap = dict(stance, off=(0, -0.55, 0.10), hips=(6, 0, 0), chest=(-10, 0, 0), neck=(6, 0, 0), head=(-4, 0, 0),
                jaw=(48, 0, 0), tail1=(30, 0, 0), tail2=(12, 0, 0), FL=(0.12, -0.98, 0.40), FR=(-0.14, -1.10, 0.50),
                pFL=(-30,), pFR=(-30,), HL=(0, -0.10, 0.04), HR=(0, -0.20, 0.08), pHL=(35,), pHR=(35,))
    slam = dict(leap, off=(0, -0.68, -0.20), chest=(10, 0, 0), neck=(10, 0, 0), head=(4, 0, 0), jaw=(30, 0, 0),
                FL=(0.14, -1.02, 0.0), FR=(-0.14, -1.14, 0.0), pFL=(0,), pFR=(0,), HL=(0, -0.38, 0), HR=(0, -0.42, 0),
                pHL=(0,), pHR=(0,))
    rest = dict(slam, off=(0, -0.55, -0.20), jaw=(12, 0, 0), neck=(18, 0, 0), head=(-6, 0, 0), tail1=(-10, 0, 10))
    a, b = windup_s, windup_s + active_s
    end = b + recovery_s
    attack_keys = [(0, stance), (a * 0.5, crouch), (a * 0.72, crouch), (a, cocked), (a + active_s * 0.5, leap), (b, slam),
                   (b + recovery_s * 0.45, rest), (end, stance)]

    flinch = dict(stance, off=(0.05, 0.16, -0.12), root=(0, 0, 7), chest=(-10, 8, 6), neck=(-14, 0, 14), head=(-12, 14, 20),
                  jaw=(36, 0, 0), tail1=(34, 0, -24), tail2=(10, 0, -20))
    hurt_keys = [(0, stance), (0.09, flinch), (0.17, flinch), (0.35, stance)]

    stagger = dict(flinch, off=(0.08, 0.1, -0.24), root=(0, -8, 0), jaw=(40, 0, 0))
    fall = dict(off=(-0.62, 0, 0), root=(0, 86, 0), neck=(8, 0, 0), head=(6, 0, 0), jaw=(22, 0, 0), tail1=(-30, 0, 0),
                tail2=(-12, 0, 0), limp=(1.0,), supperFL=(-38, 0, 0), slowerFL=(20, 0, 0), supperFR=(-12, 0, 0),
                supperHL=(24, 0, 0), supperHR=(-6, 0, 0), slowerHR=(14, 0, 0))
    bounce = dict(fall, root=(0, 78, 0), neck=(-8, 0, 0))
    death_keys = [(0, stance), (0.22, stagger), (0.62, fall), (0.76, bounce), (0.92, fall), (1.2, fall)]

    all_clips = {
        "idle": (2.0, idle, False),
        "walk": (walk_s, walk, False),
        "attack": (end, lambda t: bt.keyed(attack_keys, t), False),
        "hurt": (0.35, lambda t: bt.keyed(hurt_keys, t), False),
        "death": (1.2, lambda t: bt.keyed(death_keys, t), True),
    }
    at = {n: c[1] for n, c in all_clips.items()}
    panels = [(idle(0), h, False) for h in (0, 45, 90, 180)]
    panels += [(at["walk"](walk_s * 0.28), 90, False), (at["walk"](walk_s * 0.78), -45, False),
               (at["attack"](a * 0.6), 60, False), (at["attack"](a), 50, False),
               (at["attack"](a + active_s * 0.5), 70, False), (at["attack"](b), 40, False),
               (at["hurt"](0.1), 50, False), (at["death"](1.2), 40, True)]
    bt.finish(name, all_clips, panels, idle(0), dist=12.0, aim=0.65)
