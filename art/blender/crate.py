"""Example prop: a wooden crate with bevelled planks and metal corners.
Build: npm run blender:build   (or see tools/blender/lib/gamedev_blender.py for the raw command)
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "blender", "lib"))
import gamedev_blender as gb  # noqa: E402

a = gb.args()
gb.reset_scene()

wood = gb.material("Wood", "#9a6a3f", roughness=0.85)
wood_dark = gb.material("WoodDark", "#6e4527", roughness=0.9)
metal = gb.material("Metal", "#8d939b", roughness=0.45, metallic=0.9)

parts = [gb.box("Core", (0.96, 0.96, 0.96), (0, 0, 0.5), wood)]
for z in (0.12, 0.88):  # horizontal bands
    for y in (-0.49, 0.49):
        parts.append(gb.box("BandY", (1.0, 0.04, 0.16), (0, y, z), wood_dark))
    for x in (-0.49, 0.49):
        parts.append(gb.box("BandX", (0.04, 1.0, 0.16), (x, 0, z), wood_dark))
for x in (-0.49, 0.49):  # metal corners
    for y in (-0.49, 0.49):
        parts.append(gb.box("Corner", (0.08, 0.08, 1.0), (x, y, 0.5), metal))

for p in parts:
    gb.bevel(p, width=0.015, segments=1)
    gb.shade(p, flat=True)

crate = gb.join(parts, "Crate")
gb.origin_to_bottom(crate)
gb.finish(a, "crate")
