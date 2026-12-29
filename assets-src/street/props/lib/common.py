"""Shared by every prop: paths, pictures, meshes, texture painting and writing the result.

Everything here is in Blender space (metres, Z up, front faces -Y). `Model.save` turns it into
glTF space for pack.mjs. UVs are kept the way glTF and picture files read them: v runs downwards.
"""

import heapq
import json
import math
import os
import struct
import sys
import zlib

import bpy
import numpy as np

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.abspath(os.path.join(HERE, '../../..'))
VENDOR = os.path.join(ROOT, 'assets-src/vendor/ambientcg')
OUT = os.path.join(ROOT, 'assets-src/street/out/props')
WORK = os.path.join(OUT, '.work')


def work(*parts):
    path = os.path.join(WORK, *parts)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    return path


def reset():
    """An empty scene, so one Blender run can build several props."""
    bpy.ops.wm.read_factory_settings(use_empty=True)


# ------------------------------------------------------------------ pictures


def write_png(path, a):
    """`a`: (h, w, 3 or 4), floats 0..1 as they are stored (no colour conversion)."""
    a = (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    h, w, c = a.shape
    raw = b''.join(b'\0' + a[y].tobytes() for y in range(h))

    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))

    head = struct.pack('>IIBBBBB', w, h, 8, {3: 2, 4: 6}[c], 0, 0, 0)
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', head) + chunk(b'IDAT', zlib.compress(raw, 6)) + chunk(b'IEND', b''))


def read_image(path):
    """(h, w, 4) floats 0..1, top row first, values as stored in the file."""
    img = bpy.data.images.load(path, check_existing=False)
    img.colorspace_settings.name = 'Non-Color'
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)[::-1].copy()


def source(name, kind, res='2K'):
    return read_image(os.path.join(VENDOR, name, f'{name}_{res}-JPG_{kind}.jpg'))


def shrink(a, h, w=None):
    """Box filter down to (h, w); both must divide the source."""
    w = w or h
    fy, fx = a.shape[0] // h, a.shape[1] // w
    return a[: h * fy, : w * fx].reshape(h, fy, w, fx, -1).mean((1, 3))


def resample(a, h, w):
    """Bilinear resize."""
    y = (np.arange(h) + 0.5) * a.shape[0] / h - 0.5
    x = (np.arange(w) + 0.5) * a.shape[1] / w - 0.5
    y0, x0 = np.floor(y).astype(int), np.floor(x).astype(int)
    fy, fx = (y - y0)[:, None, None], (x - x0)[None, :, None]
    y0c, y1c = np.clip(y0, 0, a.shape[0] - 1), np.clip(y0 + 1, 0, a.shape[0] - 1)
    x0c, x1c = np.clip(x0, 0, a.shape[1] - 1), np.clip(x0 + 1, 0, a.shape[1] - 1)
    top = a[y0c][:, x0c] * (1 - fx) + a[y0c][:, x1c] * fx
    bottom = a[y1c][:, x0c] * (1 - fx) + a[y1c][:, x1c] * fx
    return top * (1 - fy) + bottom * fy


def noise(shape, cell, seed=0, octaves=1):
    """Smooth value noise 0..1 over a picture of `shape`, repeating at the edges. `cell`: texels
    between knots, or (down, across) to stretch it."""
    out, total = np.zeros(shape), 0.0
    for o in range(octaves):
        rng = np.random.default_rng(seed * 101 + o)
        down, across = cell if isinstance(cell, tuple) else (cell, cell)
        ny, nx = max(1, int(shape[0] / down * 2**o)), max(1, int(shape[1] / across * 2**o))
        g = rng.random((ny, nx))
        y = np.arange(shape[0]) * ny / shape[0]
        x = np.arange(shape[1]) * nx / shape[1]
        y0, x0 = y.astype(int), x.astype(int)
        fy, fx = y - y0, x - x0
        fy, fx = (fy * fy * (3 - 2 * fy))[:, None], (fx * fx * (3 - 2 * fx))[None, :]
        a = g[y0][:, x0] * (1 - fx) + g[y0][:, (x0 + 1) % nx] * fx
        b = g[(y0 + 1) % ny][:, x0] * (1 - fx) + g[(y0 + 1) % ny][:, (x0 + 1) % nx] * fx
        out += (a * (1 - fy) + b * fy) * 0.5**o
        total += 0.5**o
    return out / total


def noise3(p, size, seed=0):
    """Value noise 0..1 at points p (..., 3): blotches about `size` metres across."""
    table = np.random.default_rng(seed).random(4096)
    q = p / size
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = ((i[..., 0] + dx) * 73856093 ^ (i[..., 1] + dy) * 19349663 ^ (i[..., 2] + dz) * 83492791) % 4096
                w = (
                    (f[..., 0] if dx else 1 - f[..., 0])
                    * (f[..., 1] if dy else 1 - f[..., 1])
                    * (f[..., 2] if dz else 1 - f[..., 2])
                )
                out = out + table[h] * w
    return out


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def rgb(hex_):
    return np.array([int(hex_[i : i + 2], 16) / 255 for i in (1, 3, 5)])


def mix(a, b, t):
    t = np.asarray(t)
    if t.ndim == 2:
        t = t[..., None]
    return a * (1 - t) + b * t


def linear(hex_):
    """sRGB hex to the linear factor glTF materials want."""
    return [round(float(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4), 5) for c in rgb(hex_)]


def dilate(img, mask, steps=8):
    """Grows painted texels into the unpainted ones, so mipmaps do not pull in the background."""
    img, mask = img.copy(), mask.copy()
    for _ in range(steps):
        total = np.zeros_like(img)
        count = np.zeros(mask.shape)
        for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
            m = np.roll(mask, step, axis)
            total += np.roll(img, step, axis) * m[..., None]
            count += m
        new = (~mask) & (count > 0)
        img[new] = total[new] / count[new][:, None]
        mask |= new
    if (~mask).any():
        img[~mask] = img[mask].mean(0)
    return img


# ------------------------------------------------------------------ meshes


class Mesh:
    """Triangles with a normal and a UV (and, if set, a linear colour) at every corner."""

    def __init__(self, v=None, t=None, n=None, uv=None, c=None):
        self.v = np.zeros((0, 3)) if v is None else np.asarray(v, float)
        self.t = np.zeros((0, 3), int) if t is None else np.asarray(t, int)
        self.n = face_normals(self.v, self.t)[:, None, :].repeat(3, 1) if n is None else np.asarray(n, float)
        self.uv = np.zeros((len(self.t), 3, 2)) if uv is None else np.asarray(uv, float)
        self.c = None if c is None else np.asarray(c, float)

    @property
    def count(self):
        return len(self.t)

    def colours(self):
        return np.ones((len(self.t), 3, 3)) if self.c is None else self.c

    def add(self, other):
        if self.c is not None or other.c is not None:
            self.c = np.concatenate([self.colours(), other.colours()])
        self.t = np.concatenate([self.t, other.t + len(self.v)])
        self.v = np.concatenate([self.v, other.v])
        self.n = np.concatenate([self.n, other.n])
        self.uv = np.concatenate([self.uv, other.uv])
        return self

    def take(self, keep):
        ids, t = np.unique(self.t[keep], return_inverse=True)
        return Mesh(self.v[ids], t.reshape(-1, 3), self.n[keep], self.uv[keep], None if self.c is None else self.c[keep])

    def moved(self, matrix=None, at=(0, 0, 0)):
        m = np.eye(3) if matrix is None else np.asarray(matrix, float)
        normal = np.linalg.inv(m).T
        n = self.n @ normal.T
        n /= np.maximum(np.linalg.norm(n, axis=-1), 1e-12)[..., None]
        out = Mesh(self.v @ m.T + np.asarray(at, float), self.t.copy(), n, self.uv.copy(), None if self.c is None else self.c.copy())
        if np.linalg.det(m) < 0:
            out.t = out.t[:, ::-1]
            out.n, out.uv = out.n[:, ::-1], out.uv[:, ::-1]
            out.c = None if out.c is None else out.c[:, ::-1]
        return out

    def smooth_normals(self, angle=50):
        """Averages face normals round each point, but not across corners sharper than `angle`."""
        keys, weld = np.unique(np.round(self.v, 5), axis=0, return_inverse=True)
        t = weld.reshape(-1)[self.t]
        raw = np.cross(self.v[self.t[:, 1]] - self.v[self.t[:, 0]], self.v[self.t[:, 2]] - self.v[self.t[:, 0]])
        unit = raw / np.maximum(np.linalg.norm(raw, axis=1), 1e-12)[:, None]
        around = [[] for _ in keys]
        for f, tri in enumerate(t):
            for c in tri:
                around[c].append(f)
        limit = math.cos(math.radians(angle))
        for f, tri in enumerate(t):
            for k, c in enumerate(tri):
                ids = around[c]
                near = [g for g in ids if unit[g] @ unit[f] >= limit]
                n = raw[near].sum(0)
                self.n[f, k] = n / max(np.linalg.norm(n), 1e-12)
        return self


def face_normals(v, t):
    if not len(t):
        return np.zeros((0, 3))
    n = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]


def turn(axis, degrees):
    a = math.radians(degrees)
    c, s = math.cos(a), math.sin(a)
    x, y, z = np.array(axis, float) / np.linalg.norm(axis)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + s * k + (1 - c) * (k @ k)


def grid(points, uv, wrap=False, flip=False):
    """Sheet through points (rows, cols, 3) with uv (rows, cols + wrap, 2); normals smoothed later."""
    r, c = points.shape[:2]
    v = points.reshape(-1, 3)
    t, u = [], []
    for i in range(r - 1):
        for j in range(c if wrap else c - 1):
            k = (j + 1) % c
            a, b, d, e = i * c + j, i * c + k, (i + 1) * c + k, (i + 1) * c + j
            ua, ub, ud, ue = uv[i, j], uv[i, j + 1], uv[i + 1, j + 1], uv[i + 1, j]
            for tri, tu in (((a, b, d), (ua, ub, ud)), ((a, d, e), (ua, ud, ue))):
                if len({*np.round(v[list(tri)], 6).view([('', float)] * 3).ravel().tolist()}) < 3:
                    continue
                t.append(tri[::-1] if flip else tri)
                u.append(tu[::-1] if flip else tu)
    return Mesh(v, t, None, u)


def lathe(profile, sides, rect=(0, 0, 1, 1), smooth_angle=50, start=0.0, arc=360.0):
    """Turns a profile [(z, radius), ...] (bottom to top) round Z. The outside faces out.

    `rect` = (u0, v0, u1, v1) of the texture: u goes round, v runs from v1 (bottom) to v0 (top)
    by the length along the profile.
    """
    profile = np.array(profile, float)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(profile, axis=0), axis=1))])
    run /= run[-1]
    full = arc >= 360
    a = np.radians(start + arc * np.arange(sides + (0 if full else 1)) / sides)
    pts = np.stack(
        [np.stack([r * np.cos(a), r * np.sin(a), np.full(len(a), z)], 1) for z, r in profile]
    )
    u0, v0, u1, v1 = rect
    uu = u0 + (u1 - u0) * np.arange(sides + 1) / sides
    uv = np.stack(
        [np.stack([uu, np.full(sides + 1, v1 + (v0 - v1) * s)], 1) for s in run]
    )
    return grid(pts, uv, wrap=full).smooth_normals(smooth_angle)


def rounded_rect(w, d, r, per_corner=4):
    """Points round a rounded rectangle, anticlockwise seen from +Z."""
    out = []
    for cx, cy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for k in range(per_corner + 1):
            a = math.radians(a0 + 90 * k / per_corner)
            out.append((cx * (w / 2 - r) + r * math.cos(a), cy * (d / 2 - r) + r * math.sin(a)))
    return np.array(out)


def loft(rings, rect=(0, 0, 1, 1), smooth_angle=50):
    """Joins closed rings (each (n, 3), anticlockwise seen from above), bottom to top."""
    pts = np.array(rings, float)
    n = pts.shape[1]
    step = np.linalg.norm(np.diff(np.concatenate([pts, pts[:, :1]], 1), axis=1), axis=2)
    u = np.concatenate([np.zeros((len(pts), 1)), np.cumsum(step, axis=1)], 1)
    u /= u[:, -1:]
    height = np.linalg.norm(np.diff(pts, axis=0), axis=2).mean(1)
    run = np.concatenate([[0], np.cumsum(height)])
    run /= max(run[-1], 1e-9)
    u0, v0, u1, v1 = rect
    uv = np.stack(
        [np.stack([u0 + (u1 - u0) * u[i], np.full(n + 1, v1 + (v0 - v1) * run[i])], 1) for i in range(len(pts))]
    )
    return grid(pts, uv, wrap=True).smooth_normals(smooth_angle)


def cap(ring, rect=(0, 0, 1, 1), up=True):
    """Flat lid on a ring, UVs spread over `rect` as seen from above."""
    ring = np.array(ring, float)
    centre = ring.mean(0)
    v = np.concatenate([ring, centre[None]])
    n = len(ring)
    t = [(i, (i + 1) % n, n) if up else ((i + 1) % n, i, n) for i in range(n)]
    low, high = ring.min(0), ring.max(0)
    size = np.maximum(high - low, 1e-6)
    u0, v0, u1, v1 = rect
    at = np.stack(
        [u0 + (u1 - u0) * (v[:, 0] - low[0]) / size[0], v1 + (v0 - v1) * (v[:, 1] - low[1]) / size[1]], 1
    )
    t = np.array(t)
    return Mesh(v, t, None, at[t])


def tube(path, radii, sides, rect=(0, 0, 1, 1), v_metres=None, around=1.0, cap_end=False):
    """A tube through `path` (n, 3). With `v_metres` the texture repeats every so many metres
    along it (u goes `around` times round), otherwise it fills `rect` once."""
    path = np.array(path, float)
    radii = np.broadcast_to(np.array(radii, float), len(path))
    d = np.gradient(path, axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    ref = np.array([1.0, 0, 0]) if abs(d[0, 0]) < 0.9 else np.array([0, 1.0, 0])
    side = ref - d[0] * (ref @ d[0])
    rings = []
    a = 2 * math.pi * np.arange(sides) / sides
    for i in range(len(path)):
        side = side - d[i] * (side @ d[i])
        side /= np.linalg.norm(side)
        other = np.cross(d[i], side)
        rings.append(path[i] + radii[i] * (np.cos(a)[:, None] * side + np.sin(a)[:, None] * other))
    pts = np.array(rings)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    u0, v0, u1, v1 = rect
    if v_metres:
        uu = around * np.arange(sides + 1) / sides
        vv = -run / v_metres
    else:
        uu = u0 + (u1 - u0) * np.arange(sides + 1) / sides
        vv = v1 + (v0 - v1) * run / max(run[-1], 1e-9)
    uv = np.stack([np.stack([uu, np.full(sides + 1, vv[i])], 1) for i in range(len(path))])
    out = grid(pts, uv, wrap=True).smooth_normals(60)
    if cap_end:
        out.add(cap(pts[-1], rect))
    return out


def box(size, at=(0, 0, 0), rect=(0, 0, 1, 1), bevel=0.0):
    """Box of full `size` round `at`; with `bevel`, its upright edges are rounded."""
    w, d, h = size
    ring = rounded_rect(w, d, bevel, 2) if bevel else np.array([(w / 2, d / 2), (-w / 2, d / 2), (-w / 2, -d / 2), (w / 2, -d / 2)])
    at = np.array(at, float)
    make = lambda z: np.column_stack([ring, np.full(len(ring), z)]) + at
    side = loft([make(-h / 2), make(h / 2)], rect, 50)
    return side.add(cap(make(h / 2), rect)).add(cap(make(-h / 2), rect, up=False))


def quad(corners, rect=(0, 0, 1, 1)):
    """Corners: bottom left, bottom right, top right, top left, as seen from the front."""
    u0, v0, u1, v1 = rect
    uv = np.array([(u0, v1), (u1, v1), (u1, v0), (u0, v0)])
    t = np.array([(0, 1, 2), (0, 2, 3)])
    return Mesh(corners, t, None, uv[t])


# ------------------------------------------------------------------ fewer triangles


def decimate(v, t, target, labels=None, edge_weight=40.0):
    """Quadric edge collapse. Where two `labels` meet, and along open edges, points only slide along
    the line, so neighbouring materials never come apart. Returns (v, t, labels)."""
    v = np.array(v, float)
    keys, first, back = np.unique(np.round(v, 4), axis=0, return_index=True, return_inverse=True)
    v, t = v[first], back.reshape(-1)[np.asarray(t)]
    labels = np.zeros(len(t), int) if labels is None else np.asarray(labels)
    ok = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 2] != t[:, 0])
    t, labels = t[ok], labels[ok]

    def plane_q(n, p, w):
        e = np.append(n, -(n @ p))
        return w * np.outer(e, e)

    Q = np.zeros((len(v), 4, 4))
    edges = {}
    faces = [list(map(int, f)) for f in t]
    for i, f in enumerate(faces):
        a, b, c = v[f]
        n = np.cross(b - a, c - a)
        area = np.linalg.norm(n)
        if area > 1e-12:
            q = plane_q(n / area, a, area * 0.5 + 1e-5)
            for k in f:
                Q[k] += q
        for j in range(3):
            edges.setdefault(tuple(sorted((f[j], f[(j + 1) % 3]))), []).append(i)
    line = [set() for _ in range(len(v))]  # neighbours along a border
    for (a, b), fs in edges.items():
        if len(fs) == 2 and labels[fs[0]] == labels[fs[1]]:
            continue
        line[a].add(b)
        line[b].add(a)
        for i in fs:
            f = faces[i]
            n = np.cross(v[f[1]] - v[f[0]], v[f[2]] - v[f[0]])
            d = v[b] - v[a]
            m = np.cross(d, n)
            s = np.linalg.norm(m)
            if s > 1e-12:
                q = plane_q(m / s, v[a], edge_weight * (d @ d))
                Q[a] += q
                Q[b] += q
    around = [set() for _ in range(len(v))]
    for i, f in enumerate(faces):
        for k in f:
            around[k].add(i)
    version = np.zeros(len(v), int)
    alive = len(faces)
    heap = []

    def may(a, b):
        """Whether a may move onto the edge to b."""
        if not line[a]:
            return True
        return b in line[a] and len(line[a]) == 2

    def push(a, b):
        ma, mb = may(a, b), may(b, a)
        if not (ma or mb):
            return
        q = Q[a] + Q[b]
        spots = []
        if not line[a] and not line[b]:
            try:
                if abs(np.linalg.det(q[:3, :3])) > 1e-10:
                    p = np.linalg.solve(q[:3, :3], -q[:3, 3])
                    if np.linalg.norm(p - (v[a] + v[b]) / 2) < np.linalg.norm(v[a] - v[b]):
                        spots.append(p)
            except np.linalg.LinAlgError:
                pass
        if ma and mb:
            spots += [(v[a] + v[b]) / 2, v[a], v[b]]
        elif ma:
            spots.append(v[b])
        else:
            spots.append(v[a])
        h = [np.append(p, 1) for p in spots]
        cost = [x @ q @ x for x in h]
        k = int(np.argmin(cost))
        # short edges first among equals, so flat areas stay evenly divided
        heapq.heappush(heap, (cost[k] + 1e-9 * np.sum((v[a] - v[b]) ** 2), a, b, version[a], version[b], tuple(spots[k])))

    for a, b in edges:
        push(a, b)
    while alive > target and heap:
        _, a, b, va, vb, p = heapq.heappop(heap)
        if version[a] != va or version[b] != vb:
            continue
        p = np.array(p)
        shared = around[a] & around[b]
        if not shared:
            continue
        na = {k for i in around[a] for k in faces[i]} - {a}
        nb = {k for i in around[b] for k in faces[i]} - {b}
        if len((na & nb) - {a, b}) != len(shared):
            continue
        flips = False
        for i in (around[a] | around[b]) - shared:
            f = faces[i]
            old = [v[k] for k in f]
            new = [p if k in (a, b) else v[k] for k in f]
            n0 = np.cross(old[1] - old[0], old[2] - old[0])
            n1 = np.cross(new[1] - new[0], new[2] - new[0])
            if n0 @ n1 <= 0.2 * np.linalg.norm(n0) * np.linalg.norm(n1):
                flips = True
                break
        if flips:
            continue
        v[a] = p
        Q[a] += Q[b]
        for i in list(shared):
            for k in faces[i]:
                around[k].discard(i)
            faces[i] = None
            alive -= 1
        for i in list(around[b]):
            faces[i] = [a if k == b else k for k in faces[i]]
            around[a].add(i)
        around[b] = set()
        for c in list(line[b]):
            line[c].discard(b)
            if c != a:
                line[c].add(a)
                line[a].add(c)
        line[a].discard(b)
        line[a].discard(a)
        line[b] = set()
        version[a] += 1
        version[b] += 1
        for c in {k for i in around[a] for k in faces[i]} - {a}:
            push(a, c)
    keep = [i for i, f in enumerate(faces) if f is not None]
    t = np.array([faces[i] for i in keep])
    ids, back = np.unique(t, return_inverse=True)
    return v[ids], back.reshape(-1, 3), labels[keep]


# ------------------------------------------------------------------ Blender helpers


def to_object(name, mesh, smooth_custom=True):
    """A Blender object with the mesh's UVs and normals, for baking."""
    me = bpy.data.meshes.new(name)
    me.from_pydata(mesh.v.tolist(), [], mesh.t.tolist())
    uv = me.uv_layers.new(name='UVMap')
    flat = mesh.uv.reshape(-1, 2).copy()
    flat[:, 1] = 1 - flat[:, 1]
    uv.data.foreach_set('uv', flat.astype(np.float32).ravel())
    for p in me.polygons:
        p.use_smooth = True
    if smooth_custom:
        me.normals_split_custom_set(mesh.n.reshape(-1, 3).tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def unwrap(mesh, res=1024, pad=3, boost=None, groups=None):
    """Fills mesh.uv: flat charts seen along the nearest axis, packed into the square.

    `boost`: per triangle, how many times more texels than the rest it deserves (lengthwise).
    `groups`: per triangle; triangles of different groups never share a chart, so their colours
    cannot bleed into each other.
    """
    groups = np.zeros(mesh.count, int) if groups is None else np.asarray(groups)
    boost = np.ones(mesh.count) if boost is None else np.asarray(boost, float)
    normal = face_normals(mesh.v, mesh.t)
    axis = np.argmax(np.abs(normal), axis=1)
    facing = axis * 2 + (normal[np.arange(mesh.count), axis] < 0)
    _, weld = np.unique(np.round(mesh.v, 4), axis=0, return_inverse=True)
    t = weld.reshape(-1)[mesh.t]
    parent = np.arange(mesh.count)

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    seen = {}
    for i, f in enumerate(t):
        for j in range(3):
            key = (min(f[j], f[(j + 1) % 3]), max(f[j], f[(j + 1) % 3]), facing[i], boost[i], groups[i])
            if key in seen:
                parent[root(i)] = root(seen[key])
            seen[key] = i
    charts = {}
    for i in range(mesh.count):
        charts.setdefault(root(i), []).append(i)
    flat, sizes = [], []
    for ids in charts.values():
        a = axis[ids[0]]
        u, v = [(1, 2), (0, 2), (0, 1)][a]
        q = mesh.v[mesh.t[ids]][..., [u, v]] * boost[ids[0]]
        q = q - q.reshape(-1, 2).min(0)
        size = q.reshape(-1, 2).max(0)
        if size[1] > size[0]:  # lie every chart down, so the shelves stay low
            q, size = q[..., ::-1], size[::-1]
        flat.append((ids, q))
        sizes.append(size)
    order = np.argsort([-s[1] for s in sizes], kind='stable')

    def pack(scale):
        places, x, y, shelf = {}, 0, 0, 0
        for k in order:
            w, h = (np.ceil(sizes[k] * scale) + 2 * pad).astype(int)
            if x + w > res:
                x, y, shelf = 0, y + shelf, 0
            if w > res or y + h > res:
                return None
            places[k] = (x + pad, y + pad)
            x += w
            shelf = max(shelf, h)
        return places

    low, high = 1.0, res * 100.0
    for _ in range(40):
        mid = (low + high) / 2
        low, high = (mid, high) if pack(mid) else (low, mid)
    places = pack(low)
    for k, (ids, q) in enumerate(flat):
        mesh.uv[ids] = (q * low + places[k]) / res
    return mesh


def rasterize(mesh, h, w=None):
    """What every texel sees of the mesh: {'p': position, 'n': normal, 'mask', 'tri'}."""
    w = w or h
    out = {'p': np.zeros((h, w, 3)), 'n': np.zeros((h, w, 3)), 'mask': np.zeros((h, w), bool), 'tri': np.full((h, w), -1)}
    for i in range(mesh.count):
        q = mesh.uv[i] * (w, h)
        x0, y0 = np.floor(q.min(0) - 1).astype(int)
        x1, y1 = np.ceil(q.max(0) + 1).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w), min(y1, h)
        if x1 <= x0 or y1 <= y0:
            continue
        x, y = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
        (ax, ay), (bx, by), (cx, cy) = q
        det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(det) < 1e-9:
            continue
        l0 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / det
        l1 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / det
        l2 = 1 - l0 - l1
        inside = (l0 >= -0.02) & (l1 >= -0.02) & (l2 >= -0.02)
        if not inside.any():
            continue
        lam = np.stack([l0[inside], l1[inside], l2[inside]], 1)
        yi, xi = (y[inside] - 0.5).astype(int), (x[inside] - 0.5).astype(int)
        out['p'][yi, xi] = lam @ mesh.v[mesh.t[i]]
        out['n'][yi, xi] = lam @ mesh.n[i]
        out['mask'][yi, xi] = True
        out['tri'][yi, xi] = i
    out['n'] /= np.maximum(np.linalg.norm(out['n'], axis=-1), 1e-9)[..., None]
    return out


def cycles(samples=32):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            for d in prefs.devices:
                d.use = d.type == kind
            s.cycles.device = 'GPU'
            break
        except TypeError:
            continue
    s.render.threads_mode = 'FIXED'
    s.render.threads = 6
    s.cycles.samples = samples
    s.cycles.use_denoising = False


def bake_into(ob, res, kind, **options):
    """Bakes `kind` on `ob` into a float picture and returns it (h, w, 4), top row first."""
    img = bpy.data.images.new('bake', res[1], res[0], alpha=True, float_buffer=True)
    img.pixels.foreach_set(np.zeros(res[0] * res[1] * 4, np.float32))
    mats = ob.data.materials
    if not mats:
        mats.append(bpy.data.materials.new('target'))
    for m in mats:
        m.use_nodes = True
        node = m.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = img
        m.node_tree.nodes.active = node
        node.select = True
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.bake(type=kind, **options)
    for m in mats:
        m.node_tree.nodes.remove(m.node_tree.nodes.active)
    a = np.empty(res[0] * res[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(res[0], res[1], 4)[::-1].copy()


def bake_ao(mesh, res, distance=0.5, samples=64, ground=True, blockers=()):
    """Ambient occlusion of the mesh on its own UVs, (h, w) with 1 = open."""
    cycles(samples)
    ob = to_object('ao', mesh)
    extra = [to_object('blocker', m) for m in blockers]
    if ground:
        extra.append(to_object('floor', quad([(-30, -30, -0.002), (30, -30, -0.002), (30, 30, -0.002), (-30, 30, -0.002)])))
    world = bpy.data.worlds.new('w')
    bpy.context.scene.world = world
    world.light_settings.distance = distance
    bpy.ops.object.select_all(action='DESELECT')
    a = bake_into(ob, res, 'AO', margin=0, use_clear=False)
    for o in [ob, *extra]:
        bpy.data.objects.remove(o)
    return a[..., 0]


def srgb(x):
    x = np.clip(x, 0, None)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


# ------------------------------------------------------------------ writing


class Model:
    """Meshes by material, and the materials. `save` hands them to pack.mjs."""

    def __init__(self, name):
        self.name = name
        self.meshes = {}
        self.materials = {}

    def material(self, name, **settings):
        """Settings: color (linear rgb or rgba), map, mr_map, normal_map, metallic, roughness,
        mask (alpha cutoff), blend, double_sided, clearcoat, emissive, emissive_map."""
        self.materials[name] = settings

    def add(self, material, mesh):
        if material not in self.materials:
            raise KeyError(material)
        self.meshes.setdefault(material, Mesh()).add(mesh)

    def texture(self, name, pixels):
        path = work(self.name, f'{name}.png')
        write_png(path, pixels)
        return path

    @property
    def triangles(self):
        return sum(m.count for m in self.meshes.values())

    def save(self):
        blob = bytearray()
        prims = []

        def put(a):
            at = len(blob)
            blob.extend(a.tobytes())
            return at

        for name, m in self.meshes.items():
            swap = lambda a: np.stack([a[..., 0], a[..., 2], -a[..., 1]], -1)
            parts = [swap(m.v[m.t]).reshape(-1, 3), swap(m.n).reshape(-1, 3), m.uv.reshape(-1, 2)]
            if m.c is not None:
                parts.append(m.c.reshape(-1, 3))
            corners = np.concatenate(parts, 1).astype(np.float32)
            keys, index = np.unique(np.round(corners, 5), axis=0, return_inverse=True)
            keys = keys.astype(np.float32)
            index = index.reshape(-1).astype(np.uint32)
            prims.append(
                {
                    'material': name,
                    'vertices': len(keys),
                    'indices': len(index),
                    'position': put(np.ascontiguousarray(keys[:, :3])),
                    'normal': put(np.ascontiguousarray(keys[:, 3:6])),
                    'uv': put(np.ascontiguousarray(keys[:, 6:8])),
                    'index': put(index),
                }
            )
            if m.c is not None:
                prims[-1]['color'] = put(np.ascontiguousarray(keys[:, 8:11]))
        with open(work(self.name, 'mesh.bin'), 'wb') as f:
            f.write(blob)
        with open(work(self.name, 'model.json'), 'w') as f:
            json.dump({'name': self.name, 'primitives': prims, 'materials': self.materials}, f, indent=1)
        v = np.concatenate([m.v[m.t].reshape(-1, 3) for m in self.meshes.values()])
        size = v.max(0) - v.min(0)
        print(
            f'PROP {self.name}: {self.triangles} triangles, '
            f'{size[0]:.2f} wide x {size[2]:.2f} high x {size[1]:.2f} deep, lowest z {v.min(0)[2]:.3f}',
            file=sys.stderr,
            flush=True,
        )
