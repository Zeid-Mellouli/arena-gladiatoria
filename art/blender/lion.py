"""Lion (M7): tawny brown, huge dark jagged mane, pale muzzle, tufted tail. Footprint radius 0.7 m.
Clips: idle (2 s), walk (0.6 s), attack (0.8 wind-up + 0.15 blow + 1.1 recovery), hurt (0.35 s), death (1.2 s).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _beast as bt  # noqa: E402
import _cat as cat  # noqa: E402
import _paint as paint  # noqa: E402
import _character as ch  # noqa: E402

COLORS = dict(cat.COMMON, body=("#70481f", "#ac7a3e", "#d2a566"), leg=("#6a431e", "#a8763c", "#cc9e60"),
              head=("#7a5024", "#b48244", "#dcb070"), light=("#a89066", "#dcc89c", "#f2e8cc"),
              mane=("#1f100a", "#45210f", "#6e3a1a"), mane2=("#3a1c0c", "#6c3716", "#98582a"))


def decorate(key, tile, w, h, cols):
    if key == "body":  # pale belly, darker line along the spine
        paint.strokes(tile[:int(h * 0.26)], ch.rng, [paint.rgb("#d8c092")], 110, 40, 12, 0.0, 0.3, 0.8)
        paint.strokes(tile[int(h * 0.88):], ch.rng, [paint.rgb("#80542a")], 60, 40, 10, 0.0, 0.2, 0.8)
    if key in ("mane", "mane2"):
        paint.strokes(tile, ch.rng, [paint.rgb(cols[0]), paint.rgb(cols[2])], 90, 30, 4, 1.57, 0.5, 0.8)
    return tile


bt.setup("lion", {k: (slot, COLORS[k]) for k, slot in cat.TILES.items()}, decorate)
cat.build()
cat.ears(1.34, 0.18, 0.075, "head", "dark")
cat.tail(0.062, "leg", "mane")
# mane: dark ruff around the shoulders and neck, a lighter crown around the face, a bib down the chest
bt.blob((0, -0.47, 0.99), (0.43, 0.30, 0.42), "mane", "neck", "mane", 3, 0.17, False)
bt.blob((0, -0.68, 1.08), (0.36, 0.14, 0.36), "crown", "head", "mane2", 3, 0.20, False)
bt.blob((0, -0.26, 1.03), (0.27, 0.28, 0.23), "withers", "chest", "mane", 2, 0.22, False)
bt.blob((0, -0.54, 0.70), (0.21, 0.17, 0.25), "bib", "chest", "mane", 2, 0.22, False)
bt.make_rig("Lion")
cat.clips("lion", 0.8, 0.15, 1.1, 0.6, 0.56)
