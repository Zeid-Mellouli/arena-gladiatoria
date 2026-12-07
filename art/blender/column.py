"""Marble column (ADR 006), assembled by the game for each height of arena.json (src/view/columns.ts):
  base    : square plinth and torus, 0.26 m high
  shaft   : fluted and tapered, exactly 1 m high (the game stretches it)
  capital : flaring neck and a square abacus wider than the shaft, 0.3 m high
Made for a collision radius of 0.4 m.
"""
import math
import os
import sys

import bmesh

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _decor as d  # noqa: E402
from _decor import V, add, box, loft  # noqa: E402

FLUTES = 12


def decorate(key, t, w, h):
    p = d.paint

    def veins(n):
        for _ in range(n):
            x, y = d.rng.uniform(0, w), d.rng.uniform(0, h)
            a = d.rng.uniform(1.0, 1.9)
            for _ in range(14):
                a += d.rng.uniform(-0.4, 0.4)
                p.stamp(t, x, y, 14, 3, a, p.rgb("#8f8a96"), 0.55)
                x, y = x + math.cos(a) * 9, y + math.sin(a) * 9

    if key in ("marble", "flute"):
        veins(7)
    if key == "flute":
        t[: h // 6] *= 0.8   # grime and shade at the foot
    if key == "top":
        # seen from above: a flat square slab with a carved border and a rosette
        m = w // 9
        t[m:m + 5, m:w - m] = t[h - m - 5:h - m, m:w - m] = p.rgb("#a89878")
        t[m:h - m, m:m + 5] = t[m:h - m, w - m - 5:w - m] = p.rgb("#a89878")
        for i in range(8):
            a = i / 8 * math.tau
            p.stamp(t, w / 2 + math.cos(a) * 17, h / 2 + math.sin(a) * 17, 28, 14, a, p.rgb("#c4a15c"), 0.95, soft=0.2)
        p.stamp(t, w / 2, h / 2, 18, 18, 0, p.rgb("#8f6a2a"), 1.0, soft=0.2)


d.setup("column", 256, {
    "marble": ((0, 128, 128, 128), ("#b4ab9c", "#e4ddcd", "#fbf6ea")),
    "flute": ((128, 128, 128, 128), ("#bcb4a6", "#e9e3d5", "#fdf9ef")),
    "groove": ((0, 0, 128, 128), ("#857c76", "#aba29a", "#c8c0b4")),
    "top": ((128, 0, 128, 128), ("#d8d0be", "#eee7d6", "#fbf6ea")),
}, decorate, rough=0.6)

# base
add(box(V((0, 0, 0.065)), (0.86, 0.86, 0.13)), "base", "marble", 0.03)
add(loft([((0, 0, 0.13), 0.38, 0.38), ((0, 0, 0.17), 0.42, 0.42), ((0, 0, 0.21), 0.38, 0.38),
          ((0, 0, 0.22), 0.345, 0.345), ((0, 0, 0.26), 0.36, 0.36)], 16, False, False), "base", "marble", smooth=True)


def shaft():
    """Alternating ridge and groove vertices: every other pair of faces is a flute."""
    bm = bmesh.new()
    n = FLUTES * 3
    loops = []
    for z, r in ((0.0, 0.34), (0.38, 0.335), (1.0, 0.285)):
        loops.append([bm.verts.new((math.cos(i / n * math.tau) * r * (0.86 if i % 3 == 2 else 1.0),
                                    math.sin(i / n * math.tau) * r * (0.86 if i % 3 == 2 else 1.0), z))
                      for i in range(n)])
    layer = bm.loops.layers.uv.new("UVMap")
    for p, q in zip(loops, loops[1:]):
        for i in range(n):
            f = bm.faces.new((p[i], p[(i + 1) % n], q[(i + 1) % n], q[i]))
            tile = "flute" if i % 3 == 0 else "groove"
            for loop, u in zip(f.loops, (0.1, 0.9, 0.9, 0.1)):
                loop[layer].uv = d.tile_uv(tile, u, loop.vert.co.z)
    return bm


me = d.bpy.data.meshes.new("shaft")
bm = shaft()
bm.to_mesh(me)
bm.free()
me.materials.append(d.MAT)
me.shade_flat()
o = d.bpy.data.objects.new("shaft", me)
d.bpy.context.scene.collection.objects.link(o)
d.pieces["shaft"] = [o]

# capital: necking ring, flaring echinus, square abacus
add(loft([((0, 0, 0.0), 0.30, 0.30), ((0, 0, 0.035), 0.34, 0.34), ((0, 0, 0.07), 0.29, 0.29),
          ((0, 0, 0.19), 0.41, 0.41)], 16, False, False), "capital", "marble", smooth=True)
add(box(V((0, 0, 0.24)), (0.88, 0.88, 0.12)), "capital", "marble", 0.03)
lid = bmesh.new()
corners = ((-0.41, -0.41), (0.41, -0.41), (0.41, 0.41), (-0.41, 0.41))
lid.faces.new([lid.verts.new((x, y, 0.302)) for x, y in corners])
add(lid, "capital", "top", recalc=False)
uv = d.pieces["capital"][-1].data.uv_layers.active.data
for loop, (x, y) in zip(uv, corners):  # the whole tile, flat on the abacus
    loop.uv = d.tile_uv("top", 0.5 + x / 0.82, 0.5 + y / 0.82)
d.finish("column")
