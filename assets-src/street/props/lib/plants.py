"""What trees, hedge and bush share: the leaf atlas, the bark pictures and leaf cards."""

import os

import numpy as np

import common as C

# cells of the leaf atlas (leaves.py), pulled in a little so mipmaps do not borrow from neighbours
_IN = 0.003
CUTOFF = 0.3  # low enough that the small leaves do not vanish from the smaller mipmaps
LIME, BIRCH, PRIVET, CLOSED = (
    (x + _IN, y + _IN, x + 0.5 - _IN, y + 0.5 - _IN) for y in (0.0, 0.5) for x in (0.0, 0.5)
)


def leaf_material(model):
    atlas = C.work('shared', 'leaves.png')
    if not os.path.exists(atlas):
        raise SystemExit('run leaves.py first (build.sh does)')
    # A faint glow of its own stands in for the light that comes through a leaf, so the shaded
    # underside of a crown is green rather than black.
    model.material(
        'leaves', map=atlas, mask=CUTOFF, double_sided=True, roughness=0.92,
        emissive_map=atlas, emissive=[0.1, 0.125, 0.045],
    )  # fmt: skip


def bark_material(model):
    colour, normal = C.work('shared', 'bark.png'), C.work('shared', 'bark-normal.png')
    a = C.resample(C.source('Bark014', 'Color', '1K'), 512, 512)[..., :3]
    grey = a.mean(-1, keepdims=True)
    C.write_png(colour, np.clip((a * 0.35 + grey * 0.65) * np.array((0.86, 0.86, 0.84)), 0, 1))
    C.write_png(normal, C.resample(C.source('Bark014', 'NormalGL', '1K'), 512, 512)[..., :3])
    model.material('bark', map=colour, normal_map=normal, roughness=0.95)


def card(base, up, normal, width, height, cell, fold=0.0):
    """One spray: stem end at `base`, growing along `up`, its front towards `normal`."""
    normal = normal / np.linalg.norm(normal)
    up = up - normal * (up @ normal)
    if np.linalg.norm(up) < 1e-4:
        up = np.cross(normal, (1.0, 0, 0))
    up /= np.linalg.norm(up)
    side = np.cross(up, normal)
    bend = -normal * fold
    a = base - side * width / 2
    b = base + side * width / 2 + bend
    c = base + side * width / 2 + up * height
    d = base - side * width / 2 + up * height + bend
    return C.quad(np.array([a, b, c, d]), cell)


def join(meshes):
    """Many small meshes at once (adding one by one would copy the arrays every time)."""
    v, t, n, uv, base = [], [], [], [], 0
    for m in meshes:
        v.append(m.v)
        t.append(m.t + base)
        n.append(m.n)
        uv.append(m.uv)
        base += len(m.v)
    return C.Mesh(np.concatenate(v), np.concatenate(t), np.concatenate(n), np.concatenate(uv))


def random_unit(rng):
    v = rng.normal(size=3)
    return v / np.linalg.norm(v)
