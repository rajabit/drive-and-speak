"""The clipped privet hedge and the round bush: a closed leafy body, sprays breaking its outline.

blender -b --factory-startup -P shrubs.py -- hedge|bush
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))
import common as C  # noqa: E402
import plants as P  # noqa: E402

UP = np.array((0.0, 0.0, 1.0))


def colours(mesh, value):
    # privet is a cooler, darker green than the scanned leaf
    mesh.c = value[..., None] * np.array((0.88, 0.93, 0.89))
    return mesh


def hedge(model, rng):
    """2 m along X, 1.2 high, 0.6 deep. Everything repeats every 2 m, so pieces join unseen.

    The clipped face is a few large quads, each carrying one whole tile of leaves: faces that
    stay far bigger than a spray, so whoever thins the sprays out can tell the two apart.
    """
    # the clipped face in (y, z), front foot to back foot
    profile = np.array([(-0.245, 0.0), (-0.265, 0.55), (-0.235, 1.1), (0.235, 1.1), (0.265, 0.55), (0.245, 0.0)])
    steps = 4
    xs = np.linspace(-1, 1, steps + 1)
    pts = np.zeros((len(profile), steps + 1, 3))
    wobble = rng.normal(0, 0.014, (len(profile), steps))
    wobble[[0, -1]] = 0
    for i, (y, z) in enumerate(profile):
        for j, x in enumerate(xs):
            k = wobble[i, j % steps]
            pts[i, j] = (x, y + np.sign(y) * k, z + (k if z > 1 else 0))
    u0, v0, u1, v1 = P.CLOSED
    body = C.grid(pts, np.zeros((len(profile), steps + 2, 2)), flip=True)
    body.smooth_normals(70)
    for f, tri in enumerate(body.t):
        rows, cols = tri // (steps + 1), tri % (steps + 1)
        row, col = rows.min(), cols.min()
        for k in range(3):
            a, b = cols[k] - col, rows[k] - row
            body.uv[f, k] = (u0 + (u1 - u0) * a, v1 + (v0 - v1) * b)
    shade = 0.5 + 0.5 * C.smooth(0.0, 0.8, body.v[body.t][..., 2])
    meshes = [colours(body, shade * 0.92)]
    # closed ends, also in large quads
    for x, s in ((-1.0, -1), (1.0, 1)):
        for low, high in ((0, 1), (1, 2)):
            corners = [(x, profile[low][0], profile[low][1]), (x, profile[5 - low][0], profile[low][1]),
                       (x, profile[5 - high][0], profile[high][1]), (x, profile[high][0], profile[high][1])]  # fmt: skip
            face = C.quad(np.array(corners if s > 0 else [corners[1], corners[0], corners[3], corners[2]]), P.CLOSED)
            meshes.append(colours(face, (0.5 + 0.5 * C.smooth(0.0, 0.8, face.v[face.t][..., 2])) * 0.85))

    # Small sprays: they only roughen the face and fray the two top edges. Keep them small, so
    # that they stay leaf-sized even where the street keeps a few and grows those.
    seg = np.diff(profile, axis=0)
    length = np.linalg.norm(seg, axis=1)
    run = np.concatenate([[0], np.cumsum(length)])
    for i in range(606):
        kind = i % 5
        if kind < 2:  # along the two top edges
            d = run[2 + kind] + rng.normal(0, 0.07)
            x = -1 + 2 * ((i // 5 + rng.random()) / 122)
        else:
            x = rng.uniform(-1, 1)
            d = run[-1] * (kind - 2 + rng.random()) / 3
        d = min(max(d, 0.02), run[-1] - 0.02)
        k = min(np.searchsorted(run, d, 'right') - 1, len(seg) - 1)
        y, z = profile[k] + seg[k] * (d - run[k]) / length[k]
        out = np.array((0.0, -seg[k][1], seg[k][0])) / length[k]
        if out @ np.array((0, y, z - 0.6)) < 0:
            out = -out
        along = P.random_unit(rng) * 0.9 + UP * 0.55
        along -= out * (along @ out)
        along /= np.linalg.norm(along)
        lift = rng.uniform(0.1, 0.55) if kind < 2 else rng.uniform(0.05, 0.35)
        grow = along * math.cos(lift) + out * math.sin(lift)
        normal = out * math.cos(lift) - along * math.sin(lift) + P.random_unit(rng) * 0.25
        size = rng.uniform(0.11, 0.15)
        base = np.array((x, y, z)) + out * rng.uniform(-0.005, 0.015) - grow * size * 0.45
        base[2] = max(base[2], 0.02)
        m = P.card(base, grow, normal, size, size, P.PRIVET, size * rng.uniform(0.02, 0.08))
        m.v[:, 2] = np.clip(m.v[:, 2], 0.0, 1.2)
        light = (0.66 + 0.34 * C.smooth(0.0, 0.85, z)) * rng.uniform(0.95, 1.05)
        n = out + UP * 0.25
        m.n = np.broadcast_to(n / np.linalg.norm(n), (2, 3, 3)).copy()
        meshes.append(colours(m, np.full((2, 3), min(light, 1.0))))
    # and the two ends, seen where a run of hedge stops at a gate
    for x in (-1.0, 1.0):
        for _ in range(27):
            y, z = rng.uniform(-0.2, 0.2), rng.uniform(0.08, 1.05)
            out = np.array((x, 0.0, 0.0))
            grow = np.array((x * 0.3, rng.uniform(-1, 1), rng.uniform(-0.4, 1)))
            normal = out + P.random_unit(rng) * 0.12
            size = rng.uniform(0.11, 0.16)
            m = P.card(np.array((x * 0.995, y, z)) - UP * size * 0.4, grow, normal, size, size, P.PRIVET, size * 0.08)
            m.v[:, 2] = np.clip(m.v[:, 2], 0.0, 1.2)
            m.n = np.broadcast_to(out * 0.95 + UP * 0.3, (2, 3, 3)).copy()
            light = (0.55 + 0.4 * C.smooth(0.0, 0.85, z)) * rng.uniform(0.95, 1.05)
            meshes.append(colours(m, np.full((2, 3), min(light, 1.0))))
    return meshes


def bush(model, rng):
    """A rounded shrub about a metre high and 1.2 across."""
    centre = np.array((0.0, 0.0, 0.46))
    radii = np.array((0.56, 0.52, 0.5))
    meshes = []
    # The body of the shrub: a lumpy dome of large leafy faces, for the same reason as the hedge's
    sides = 6
    rings = []
    for z, r in ((0.02, 0.32), (0.42, 0.47), (0.8, 0.38)):
        a = np.arange(sides) * math.tau / sides + 0.4
        out = r * rng.uniform(0.9, 1.1, sides)
        rings.append(np.stack([out * np.cos(a), out * np.sin(a) * 0.93, z + rng.uniform(-0.03, 0.03, sides) * (z > 0.1)], 1))
    u0, v0, u1, v1 = P.CLOSED
    core = C.loft(rings, P.CLOSED, smooth_angle=60)
    for f, tri in enumerate(core.t):
        side, band = f // 2 % sides, f // 2 // sides
        # one whole tile a face, mirrored from face to face so the repeat does not show
        for k, corner in enumerate(core.v[tri]):
            right = np.linalg.norm(corner - rings[band][side]) > 1e-6 and np.linalg.norm(corner - rings[band + 1][side]) > 1e-6
            high = np.linalg.norm(rings[band + 1] - corner, axis=1).min() < 1e-6
            core.uv[f, k] = (u1 if right != side % 2 else u0, v0 if high else v1)
    # the lid as two large quads rather than a fan, whose small slices would count as sprays
    r = rings[2]
    top = C.quad(r[[0, 1, 2, 3]], P.CLOSED).add(C.quad(r[[0, 3, 4, 5]], P.CLOSED))
    for part in (core, top):
        meshes.append(colours(part, 0.58 + 0.34 * C.smooth(0.0, 0.8, part.v[part.t][..., 2])))
    count = 470
    golden = math.pi * (3 - math.sqrt(5))
    lumps = [P.random_unit(rng) for _ in range(9)]
    for i in range(count):
        z = 1 - 1.75 * (i + 0.5) / count
        r = math.sqrt(1 - z * z)
        d = np.array((r * math.cos(golden * i), r * math.sin(golden * i), z))
        # lumps make the outline uneven, as a shrub left to itself is
        swell = 0.94 + 0.2 * max(max(d @ q for q in lumps) - 0.7, 0) / 0.3
        at = centre + d * radii * swell * rng.uniform(0.94, 1.08)
        at[2] = max(at[2], 0.05)
        grow = d * 0.8 + P.random_unit(rng) * 0.8 + UP * 0.45
        normal = d + P.random_unit(rng) * 0.5 + UP * 0.3
        size = rng.uniform(0.14, 0.2)
        normal /= np.linalg.norm(normal)
        grow -= normal * (grow @ normal)
        grow /= max(np.linalg.norm(grow), 1e-6)
        m = P.card(at - grow * size * 0.5, grow, normal, size, size, P.PRIVET, size * rng.uniform(0.08, 0.2))
        m.v[:, 2] = np.maximum(m.v[:, 2], 0.0)
        light = (0.62 + 0.38 * C.smooth(0.05, 0.75, at[2])) * rng.uniform(0.95, 1.05)
        n = d * radii.mean() / radii + UP * 0.3
        m.n = np.broadcast_to(n / np.linalg.norm(n), (2, 3, 3)).copy()
        meshes.append(colours(m, np.full((2, 3), min(light, 1.0))))
    return meshes


def build(name):
    C.reset()
    rng = np.random.default_rng({'hedge': 21, 'bush': 8}[name])
    model = C.Model(name)
    P.leaf_material(model)
    meshes = {'hedge': hedge, 'bush': bush}[name](model, rng)
    for m in meshes:
        model.add('leaves', m)
    model.save()


if __name__ == '__main__':
    build(sys.argv[sys.argv.index('--') + 1])
