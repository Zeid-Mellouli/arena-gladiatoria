"""Tiger (M7): russet red with broad near-black stripes, cream belly and cheek ruffs, long ringed tail, no mane.
Footprint radius 0.7 m. The red stays under hue 18 degrees: orange is reserved for danger (bible 1.5).
Clips: idle (2 s), walk (0.52 s), attack (0.65 wind-up + 0.15 blow + 0.9 recovery), hurt (0.35 s), death (1.2 s).
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _beast as bt  # noqa: E402
import _cat as cat  # noqa: E402
import _paint as paint  # noqa: E402
import _character as ch  # noqa: E402

COLORS = dict(cat.COMMON, body=("#76281a", "#b4482a", "#d86c46"), leg=("#762a1a", "#b24a2c", "#d46c48"),
              head=("#80301c", "#bc5030", "#e0764e"), light=("#b8ac94", "#e8dec8", "#f2ecdc"),
              mane=("#120c0a", "#221612", "#3a2620"), mane2=("#a89c84", "#ddd2bc", "#f2ecdc"))
INK = paint.rgb("#1c100c")
CREAM = paint.rgb("#e8dcc4")


def stripe(tile, x, y, length, width, angle):
    """A tapered stripe: a core and two thinner ends."""
    paint.stamp(tile, x, y, length, width, angle, INK, 1.0, soft=0.2)
    paint.stamp(tile, x, y, length * 0.65, width * 1.35, angle, INK, 0.9, soft=0.25)


def decorate(key, tile, w, h, cols):
    r = ch.rng
    if key == "body":  # v = belly (row 0) to spine (top); stripes hang from the spine
        paint.strokes(tile[:int(h * 0.27)], r, [CREAM], 150, 40, 14, 0.0, 0.3, 0.9)
        for i in range(7):
            x = (i + 0.5) * w / 7
            stripe(tile, x + r.uniform(-5, 5), h * 0.80, h * 0.52, 17, math.pi / 2 + r.uniform(-0.22, 0.22))
            stripe(tile, x + w / 14, h * 0.40, h * 0.28, 11, math.pi / 2 + r.uniform(-0.3, 0.3))
    if key == "leg":
        for i, y in enumerate((0.30, 0.50, 0.68, 0.86)):
            for j in range(3):
                stripe(tile, (j + (i % 2) * 0.5) * w / 3 + 20, h * y, w * 0.27, 13, r.uniform(-0.25, 0.25))
    if key == "head":
        for x, y, n, a in ((0.5, 0.88, 34, 1.57), (0.28, 0.84, 30, 1.2), (0.72, 0.84, 30, 1.94), (0.12, 0.55, 34, 0.1),
                           (0.88, 0.55, 34, -0.1), (0.14, 0.36, 30, 0.35), (0.86, 0.36, 30, -0.35)):
            stripe(tile, w * x, h * y, n, 8, a)
    return tile


bt.setup("tiger", {k: (slot, COLORS[k]) for k, slot in cat.TILES.items()}, decorate)
cat.build()
cat.ears(1.31, 0.165, 0.08, "mane", "light")
cat.tail(0.07, "leg", "mane")
for s in (1, -1):  # cream cheek ruffs and eyebrow patches
    bt.blob((s * 0.20, -0.74, 1.03), (0.10, 0.10, 0.14), "ruff", "head", "mane2", 2, 0.30, False)
    bt.blob((s * 0.10, -0.92, 1.225), (0.065, 0.045, 0.035), "patch", "head", "light", 1, smooth=False)
for i, (y, z) in enumerate(((-0.62, 1.275), (-0.72, 1.305), (-0.82, 1.29))):  # forehead bars
    ch.add_piece(ch.box(ch.V((0, y, z)), (0.19 - 0.03 * i, 0.04, 0.025)), "bar", "head", "dark", smooth=False)
bt.make_rig("Tiger")
cat.clips("tiger", 0.65, 0.15, 0.9, 0.52, 0.62)
