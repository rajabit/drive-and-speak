"""Where each finish and drawing sits in the atlas that textures.mjs draws."""

import json
import os

import numpy as np

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with open(os.path.join(HERE, 'out/textures/atlas.json')) as handle:
    _places = json.load(handle)


def rect(name):
    return tuple(_places[name])


def flat(name):
    """UVs for a mesh of one finish, such as 'chrome'."""
    u, v = _places[name][:2]
    return lambda verts, normals: np.tile((u, v), (len(verts), 1))


def facing(name, at, w, h, u=(1, 0, 0), v=(0, 0, 1), rest='satin', limit=0.7):
    """Prints a drawing on the faces that look along u x v; the other faces get a plain finish."""
    x0, y0, x1, y1 = _places[name]
    u, v, at = (np.array(k, float) for k in (u, v, at))
    front = np.cross(u, v)
    fu, fv = _places[rest][:2]

    def f(verts, normals):
        n = normals / np.maximum(np.linalg.norm(normals, axis=1), 1e-12)[:, None]
        a = np.clip((verts - at) @ u / w + 0.5, 0, 1)
        b = np.clip((verts - at) @ v / h + 0.5, 0, 1)
        shown = (n @ front) > limit
        return np.stack(
            [np.where(shown, x0 + a * (x1 - x0), fu), np.where(shown, y0 + b * (y1 - y0), fv)], 1
        )

    return f
