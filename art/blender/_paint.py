"""Hand-painted look with numpy: soft brush dabs with bristle streaks. Row 0 is the bottom (Blender).
Every stamp wraps around the canvas edges, so a full-canvas painting tiles seamlessly."""
import os

import bpy
import numpy as np


def rgb(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], dtype=np.float32)


def canvas(w, h, color):
    return np.tile(rgb(color), (h, w, 1))


def stamp(img, cx, cy, length, width, angle, color, alpha, rng=None, soft=0.35):
    """One elongated dab. With an rng, bristle streaks run along the stroke."""
    h, w = img.shape[:2]
    r = int(max(length, width) / 2) + 2
    xs = np.arange(int(cx) - r, int(cx) + r + 1)
    ys = np.arange(int(cy) - r, int(cy) + r + 1)
    dx, dy = np.meshgrid(xs - cx, ys - cy)
    c, s = np.cos(angle), np.sin(angle)
    u = (dx * c + dy * s) / (length / 2)
    v = (-dx * s + dy * c) / (width / 2)
    d = np.sqrt(u * u + v * v)
    m = np.clip((1 - d) / soft, 0, 1) * alpha
    if rng is not None:
        streak = rng.uniform(0.35, 1.0, 9)
        m = m * streak[np.clip(((v + 1) * 4.5).astype(int), 0, 8)]
    m = m[..., None]
    ix = np.ix_(ys % h, xs % w)
    img[ix] = img[ix] * (1 - m) + np.asarray(color, dtype=np.float32) * m


def strokes(img, rng, colors, count, length, width, angle, spread, alpha):
    h, w = img.shape[:2]
    for _ in range(count):
        col = np.clip(colors[rng.integers(len(colors))] + rng.uniform(-0.025, 0.025), 0, 1)
        k = rng.uniform(0.6, 1.4)
        stamp(img, rng.uniform(0, w), rng.uniform(0, h), length * k, width * k,
              angle + rng.uniform(-spread, spread), col, alpha * rng.uniform(0.6, 1.0), rng)


def save(img, name, path=None):
    """Numpy RGB to a packed Blender image, optionally saved as PNG."""
    h, w = img.shape[:2]
    bi = bpy.data.images.new(name, w, h, alpha=True)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(img, 0, 1)
    bi.pixels.foreach_set(rgba.ravel())
    bi.file_format = "PNG"
    if path:
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        bi.filepath_raw = os.path.abspath(path)
        bi.save()
    bi.pack()
    return bi


def load(path):
    bi = bpy.data.images.load(os.path.abspath(path))
    w, h = bi.size
    buf = np.empty(w * h * 4, dtype=np.float32)
    bi.pixels.foreach_get(buf)
    bpy.data.images.remove(bi)
    return buf.reshape(h, w, 4)
