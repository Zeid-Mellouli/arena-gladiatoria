"""One painted spectator, instanced by the game (src/view/crowd.ts). Objects are named <group>_<tint>:
the game shows one headgear (4 variants), raises the arms and stretches the legs in its vertex shader,
and tints tunic, skin and hair per instance, so the atlas is painted near white. Seat at z = 0.
"""
import math
import os
import sys

from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _decor as d  # noqa: E402
from _decor import V, add, box, loft  # noqa: E402

W = ("#bdb6b4", "#e9e6e2", "#ffffff")
EYE, WHITE, BROW, LIP = "#1c120e", "#ffffff", "#4a3024", "#8e3f38"


def decorate(key, t, w, h):
    p = d.paint

    def dab(x, y, lx, ly, col, angle=0.0, alpha=1.0):
        p.stamp(t, x * w, y * h, lx * w, ly * h, angle, p.rgb(col), alpha, soft=0.15)

    if key == "face":
        for s in (-1, 1):
            x = 0.5 + s * 0.19
            dab(x, 0.52, 0.23, 0.2, WHITE)
            dab(x - s * 0.02, 0.51, 0.13, 0.17, EYE)
            dab(x, 0.69, 0.27, 0.08, BROW, -s * 0.1)
            dab(0.5 + s * 0.27, 0.33, 0.18, 0.12, "#e89c90", alpha=0.6)
        dab(0.5, 0.39, 0.09, 0.15, "#b98a78", alpha=0.7)
        dab(0.5, 0.21, 0.3, 0.1, LIP)
    elif key == "tunic":
        for x in (0.18, 0.4, 0.66, 0.85):
            dab(x, 0.4, 0.06, 0.8, "#8d8480", alpha=0.45)
            dab(x + 0.07, 0.4, 0.04, 0.7, "#ffffff", alpha=0.8)
        t[int(h * 0.86):, :] = p.rgb("#f6e2a0")   # gold-pale neck band
        t[:int(h * 0.09), :] = p.rgb("#6d615c")   # dark hem
    elif key == "straw":
        for i in range(7):
            dab(0.5, i / 7, 1.1, 0.04, "#8a6a2c", alpha=0.7)


d.setup("spectator", 256, {
    "face": ((0, 128, 128, 128), ("#d8cfca", "#f2ece8", "#ffffff")),
    "plain": ((128, 128, 128, 128), W),
    "tunic": ((0, 0, 128, 128), W),
    "hair": ((128, 64, 128, 64), ("#8c8480", "#d8d2ce", "#ffffff")),
    "straw": ((128, 0, 128, 64), ("#a98438", "#dcb861", "#f6dc92")),
}, decorate)

# torso (tunic) and seated legs
add(loft([((0, 0, 0.28), 0.27, 0.18), ((0, 0, 0.84), 0.36, 0.2)], 4, False, True, 0.5), "body_tunic", "tunic")
add(box(V((0, -0.1, 0.17)), (0.42, 0.46, 0.34)), "lap_tunic", "tunic")
# head with the painted face on its three front facets
add(loft([((0, -0.01, 0.84), 0.13, 0.12), ((0, -0.02, 1.0), 0.23, 0.21), ((0, 0, 1.26), 0.17, 0.16)], 6),
    "head_skin", "plain", front=("face", -0.2, 0.2, 0.86, 1.24))
# arms hang from the shoulders (pivot x = +-0.27, z = 0.78): sleeve, then bare arm and fist
for side, s in (("L", 1), ("R", -1)):
    add(loft([((s * 0.36, -0.05, 0.58), 0.085, 0.085), ((s * 0.27, 0, 0.82), 0.11, 0.11)], 4, False, False),
        f"arm{side}_tunic", "tunic")
    add(loft([((s * 0.40, -0.18, 0.26), 0.095, 0.095), ((s * 0.36, -0.05, 0.60), 0.065, 0.065)], 4, True, False),
        f"arm{side}_skin", "plain")
# headgear: 1 short hair, 2 long hair (cap + back), 3 straw hat; 0 is bald
add(loft([((0, 0.035, 1.12), 0.222, 0.2), ((0, 0.025, 1.255), 0.19, 0.18), ((0, 0.02, 1.34), 0.07, 0.07)], 6, False, False),
    "cap_hair", "hair")
add(box(V((0, 0.15, 0.97)), (0.44, 0.14, 0.42)), "long_hair", "hair")
add(loft([((0, 0, 1.17), 0.36, 0.36), ((0, 0, 1.24), 0.17, 0.17), ((0, 0, 1.40), 0.11, 0.11)], 5, False, True),
    "hat_none", "straw")
d.finish("spectator")
