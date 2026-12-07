"""Seamless hand-painted sand floor, 1024x1024 (one tile = 12 m in game), plus a 3x3 tiling preview.
Run from the game folder (not part of blender:build, it makes no GLB):
  blender --background --factory-startup --python-exit-code 1 --python art/blender/_sand_floor.py
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _paint as p  # noqa: E402

N = 1024
rng = np.random.default_rng(1207)
# Warm sand, hue 40-46 degrees: stays clear of the danger orange (18-38) and red.
BASE, LIGHT, PALE, SHADE, DEEP = "#d6ae5c", "#e6c474", "#f1d68e", "#c29a4e", "#8f6d36"

img = p.canvas(N, N, BASE)
# Large soft masses, then medium and small brush strokes.
p.strokes(img, rng, [p.rgb(LIGHT), p.rgb(SHADE), p.rgb(BASE)], 560, 150, 80, 0.4, 0.7, 0.35)
p.strokes(img, rng, [p.rgb(LIGHT), p.rgb(SHADE), p.rgb(BASE), p.rgb(PALE)], 2600, 55, 15, 0.35, 0.5, 0.35)

# Irregular paving under the sand: periodic jittered Voronoi, 5x5 slabs per tile.
G = 5
cell = N / G
seeds = np.array([[(i + 0.5 + rng.uniform(-0.33, 0.33)) * cell, (j + 0.5 + rng.uniform(-0.33, 0.33)) * cell]
                  for j in range(G) for i in range(G)])
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)


def wave(freq):
    out = np.zeros((N, N), dtype=np.float32)
    for _ in range(4):
        kx, ky = rng.integers(-freq, freq + 1, 2)
        out += np.sin(2 * np.pi * (kx * xx + ky * yy) / N + rng.uniform(0, 6.28))
    return out / 4


wx = xx + wave(9) * 24 + wave(41) * 6
wy = yy + wave(9) * 24 + wave(41) * 6
dist = []
for sx, sy in seeds:
    dx = (wx - sx + N / 2) % N - N / 2
    dy = (wy - sy + N / 2) % N - N / 2
    dist.append(np.hypot(dx, dy))
dist = np.array(dist)
order = np.argsort(dist, axis=0)
near = order[0]
edge = np.take_along_axis(dist, order[1:2], 0)[0] - np.take_along_axis(dist, order[0:1], 0)[0]

# Tile variations: a tint per slab.
tints = rng.uniform(-1, 1, G * G)
t = tints[near][..., None]
img += np.where(t > 0, (p.rgb(PALE) - img) * t * 0.16, (p.rgb(SHADE) - img) * -t * 0.2)

# Few, thick cracks: only about one slab border in four is open, each fading at its ends.
second = order[1]
opened = rng.random((G * G, G * G)) < 0.27
opened = np.triu(opened, 1)
opened = opened | opened.T
third = np.take_along_axis(dist, order[2:3], 0)[0] - np.take_along_axis(dist, order[0:1], 0)[0]
ends = np.clip((third - edge) / 45.0, 0.25, 1.0)
width = 13.0 * ends * np.clip(0.85 + wave(11) * 0.5, 0.5, 1.2)
crack = (np.clip((width - edge) / 4.0, 0, 1) * opened[near, second])[..., None]
lip = np.roll(crack, -6, axis=0)
img = img * (1 - lip * 0.55) + p.rgb(PALE) * lip * 0.55
img = img * (1 - crack * 0.74) + p.rgb(DEEP) * crack * 0.74

# Fine hairline cracks.
for _ in range(8):
    x, y = rng.uniform(0, N, 2)
    a = rng.uniform(0, 6.28)
    for k in range(int(rng.integers(6, 14))):
        a += rng.uniform(-0.6, 0.6)
        p.stamp(img, x, y, 11, 2.6, a, p.rgb(DEEP), 0.5 * (1 - k / 16))
        x, y = x + np.cos(a) * 7, y + np.sin(a) * 7

# Loose sand brushed over the slabs, grain, then pebbles with a shadow and a highlight.
p.strokes(img, rng, [p.rgb(LIGHT), p.rgb(BASE), p.rgb(PALE)], 1520, 42, 9, 0.35, 0.4, 0.28)
p.strokes(img, rng, [p.rgb(PALE), p.rgb(DEEP), p.rgb(SHADE)], 6000, 4, 3.4, 0.0, 3.1, 0.6)
STONES = ["#b99a62", "#a98c5c", "#cdb47e", "#9d8055"]
for i in range(380):
    x, y = rng.uniform(0, N, 2)
    s = rng.uniform(11, 17) if i < 56 else rng.uniform(5, 9)
    a = rng.uniform(0, 3.14)
    p.stamp(img, x + s * 0.28, y - s * 0.3, s * 1.2, s * 0.9, a, p.rgb(DEEP), 0.6, soft=0.5)
    p.stamp(img, x, y, s, s * 0.74, a, p.rgb(STONES[int(rng.integers(4))]), 1.0, soft=0.2)
    p.stamp(img, x - s * 0.13, y + s * 0.15, s * 0.55, s * 0.36, a, p.rgb("#f6e3ad"), 0.85, soft=0.5)

p.save(img, "sand_floor", "assets/textures/sand_floor.png")
tiled = np.tile(img, (3, 3, 1))
p.save(tiled, "sand_floor_3x3", "docs/screenshots/models/sand_floor_3x3.png")
seam = max(float(np.abs(img[0] - img[-1]).mean()), float(np.abs(img[:, 0] - img[:, -1]).mean()))
inner = float(np.abs(np.diff(img, axis=0)).mean())
print(f"SAND seam_diff={seam:.4f} inner_neighbour_diff={inner:.4f} mean={img.mean(axis=(0, 1))}")
