"""
Reading, writing and making pictures. Arrays are float32 with row 0 at the BOTTOM (v = 0).
Alpha always goes in a picture of its own, because the library here multiplies colour by it.
"""

import numpy as np
import OpenImageIO as oiio

from .core import VENDOR


def load(path, channels=3):
    a = oiio.ImageBuf(str(path)).get_pixels(oiio.FLOAT)
    return np.ascontiguousarray(a[::-1, :, :channels])


def source(name, kind, res="2K"):
    return load(VENDOR / name / f"{name}_{res}-JPG_{kind}.jpg")


def save(path, a):
    a = np.ascontiguousarray(a[::-1])
    exr = str(path).endswith(".exr")
    a = a.astype(np.float32) if exr else (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    spec = oiio.ImageSpec(a.shape[1], a.shape[0], a.shape[2], oiio.HALF if exr else oiio.UINT8)
    # An EXR is dated otherwise, and a new date looks like a new sky, which bakes everything again
    spec.attribute("DateTime", "2026:01:01 00:00:00")
    out = oiio.ImageOutput.create(str(path))
    out.open(str(path), spec)
    if not out.write_image(a):
        raise SystemExit(out.geterror())
    out.close()


def resize(a, w, h):
    a = np.ascontiguousarray(a)
    src = oiio.ImageBuf(a)
    dst = oiio.ImageBufAlgo.resize(src, "", 0, oiio.ROI(0, w, 0, h, 0, 1, 0, a.shape[2]))
    return dst.get_pixels(oiio.FLOAT)


def to_linear(c):
    c = np.clip(c, 0, None)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(c, 0, None)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def _lattice(seed, ix, iy, iz):
    n = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + iz.astype(np.int64) * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF).astype(np.float32) / 65535


def noise(x, y, z=0.0, seed=0, wrap=None):
    """Smooth value noise in 0..1 at any points. `wrap` (x, y periods) makes a picture that tiles."""
    x, y, z = np.broadcast_arrays(np.asarray(x, np.float64), np.asarray(y, np.float64), np.asarray(z, np.float64))
    ix, iy, iz = np.floor(x), np.floor(y), np.floor(z)
    fx, fy, fz = (t * t * (3 - 2 * t) for t in (x - ix, y - iy, z - iz))
    total = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                gx, gy = ix + dx, iy + dy
                if wrap:
                    gx, gy = gx % wrap[0], gy % wrap[1]
                weight = (fx if dx else 1 - fx) * (fy if dy else 1 - fy) * (fz if dz else 1 - fz)
                total = total + weight * _lattice(seed, gx, gy, iz + dz)
    return total.astype(np.float32)


def fractal(x, y, z=0.0, octaves=4, seed=0, wrap=None):
    total, size, amount = 0, 1, 0.5
    for i in range(octaves):
        w = (wrap[0] * size, wrap[1] * size) if wrap else None
        total = total + amount * noise(np.asarray(x) * size, np.asarray(y) * size, np.asarray(z) * size, seed + i, w)
        size, amount = size * 2, amount / 2
    return total / (1 - 0.5**octaves)


def smooth(low, high, v):
    t = np.clip((v - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)
