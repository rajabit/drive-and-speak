"""The two street trees: real branching, and crowns of leaf sprays gathered into clumps.

blender -b --factory-startup -P trees.py -- tree-a|tree-b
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

TREES = {
    # rounder, about 7 m: a short trunk that breaks into spreading limbs
    'tree-a': dict(
        seed=4, height=7.0, fork=2.5, centre=4.75, radii=(2.4, 2.25, 2.15), clumps=36, clump=(0.32, 0.58),
        cards=1150, card=0.8, cell=P.LIME, trunk=0.15, leader=False,
    ),  # fmt: skip
    # taller and narrower, about 9 m: one stem to the top with limbs climbing off it
    'tree-b': dict(
        seed=12, height=9.0, fork=2.55, centre=5.75, radii=(1.75, 1.7, 3.05), clumps=40, clump=(0.3, 0.52),
        cards=1080, card=0.74, cell=P.BIRCH, trunk=0.16, leader=True,
    ),  # fmt: skip
}


def bezier(a, b, c, n):
    t = np.linspace(0, 1, n)[:, None]
    return (1 - t) ** 2 * a + 2 * (1 - t) * t * b + t**2 * c


def clump_centres(rng, spec):
    """Spread through the crown, mostly in its outer half, none too close to the next."""
    centre = np.array((0.0, 0.0, spec['centre']))
    radii = np.array(spec['radii'])
    reach = np.mean(spec['clump']) * 0.55
    points, sizes, spacing = [], [], 1.25
    top = centre + UP * (radii[2] - reach)
    points.append(top)
    sizes.append(spec['clump'][0])
    tries = 0
    while len(points) < spec['clumps']:
        tries += 1
        if tries % 300 == 0:
            spacing *= 0.93
        d = P.random_unit(rng) * rng.uniform(0.2, 1.08) ** 0.4
        p = centre + d * (radii - reach)
        if p[2] < spec['fork'] + 0.5:
            continue
        if min(np.linalg.norm(p - q) for q in points) < spacing:
            continue
        points.append(p)
        sizes.append(rng.uniform(*spec['clump']))
    return np.array(points), np.array(sizes)


def branch(path, r0, r1, sides, around):
    radii = r0 + (r1 - r0) * np.linspace(0, 1, len(path)) ** 0.8
    return C.tube(path, radii, sides, v_metres=0.7, around=around)


def wood(rng, spec, points):
    """Trunk, limbs and one branch into every clump."""
    fork, r = spec['fork'], spec['trunk']
    lean = rng.uniform(-0.04, 0.04, 2)
    base = np.array((0.0, 0.0, 0.0))
    split = np.array((*lean, fork))
    trunk = np.array([base, base + UP * 0.1, base + UP * 0.32, split * (1.2 / fork), split * 0.78, split])
    trunk[1:3, :2] = lean * trunk[1:3, 2:] / fork
    meshes = [C.tube(trunk, [r * 1.55, r * 1.24, r * 1.04, r * 0.95, r * 0.88, r * 0.84], 10, v_metres=0.7, around=2)]
    limbs = []
    if spec['leader']:
        top = np.array((lean[0] * 2, lean[1] * 2, spec['height'] - 1.0))
        stem = bezier(split, (split + top) / 2 + np.array((0.08, -0.06, 0)), top, 9)
        meshes.append(branch(stem, r * 0.84, 0.022, 8, 2))
        limbs.append((stem, r * 0.8, 0.022))
        out = points[:, :2] - stem[0, :2]
        far = np.linalg.norm(out, axis=1)
        heading = np.arctan2(out[:, 1], out[:, 0])
        # climbing limbs: one for each sector of the lower and middle crown
        for k in range(7):
            angle = k * 2.4 + 0.3
            z0 = fork - 0.05 + k * 0.42
            start = stem[np.argmin(np.abs(stem[:, 2] - z0))]
            pick = (np.abs(np.angle(np.exp(1j * (heading - angle)))) < 1.2) & (points[:, 2] > z0 + 0.3) & (points[:, 2] < z0 + 2.6)
            if not pick.any():
                continue
            goal = points[pick][np.argmax(far[pick])]
            end = start + (goal - start) * 0.82
            path = bezier(start, start + np.array((math.cos(angle), math.sin(angle), 0.55)) * np.linalg.norm(end - start) * 0.5, end, 7)
            radius = r * (0.46 - 0.03 * k)
            meshes.append(branch(path, radius, 0.02, 6, 1))
            limbs.append((path, radius, 0.02))
    else:
        flat = points - split
        heading = np.arctan2(flat[:, 1], flat[:, 0])
        for k in range(6):
            angle = k * math.tau / 5 + 0.5
            if k == 5:
                # the middle of the crown
                goal = np.array((0.15, -0.1, spec['height'] - 1.1))
            else:
                pick = np.abs(np.angle(np.exp(1j * (heading - angle)))) < math.tau / 10
                goal = points[pick].mean(0) if pick.any() else split + np.array((math.cos(angle), math.sin(angle), 1.5))
            start = split - UP * rng.uniform(0.0, 0.25)
            end = start + (goal - start) * (0.92 if k == 5 else 0.86)
            lift = np.array((math.cos(angle) * 0.25, math.sin(angle) * 0.25, 1.0)) if k < 5 else UP
            path = bezier(start, start + lift * np.linalg.norm(end - start) * 0.55, end, 6)
            radius = r * (0.62 if k == 5 else 0.5) * rng.uniform(0.9, 1.1)
            meshes.append(branch(path, radius, 0.025, 6, 1))
            limbs.append((path, radius, 0.025))
    every = np.concatenate([p for p, _, _ in limbs])
    thick = np.concatenate([np.linspace(a, b, len(p)) for p, a, b in limbs])
    for p in points:
        # leave the limb below the clump, so branches rise into their leaves
        d = np.linalg.norm(every - p, axis=1) + 2.0 * np.maximum(every[:, 2] - p[2] + 0.35, 0)
        i = int(np.argmin(d))
        start = every[i]
        length = np.linalg.norm(p - start)
        if length < 0.15:
            continue
        control = (start + p) / 2 + UP * length * 0.2 + rng.uniform(-0.12, 0.12, 3)
        path = bezier(start, control, p, 4)
        radius = min(thick[i] * 0.8, 0.018 + 0.016 * length)
        meshes.append(branch(path, radius, 0.008, 4, 1))
    return P.join(meshes)


def leaves(rng, spec, points, sizes):
    centre = np.array((0.0, 0.0, spec['centre']))
    share = sizes**2 / np.sum(sizes**2)
    cards = []
    for p, size, part in zip(points, sizes, share):
        want = max(8, int(round(part * spec['cards'])))
        tone = rng.uniform(0.95, 1.04)
        made = 0
        while made < want:
            d = P.random_unit(rng)
            d[2] *= 0.68
            # a few stragglers reach out towards the neighbouring clumps
            at = p + d * size * (rng.uniform(0.1, 0.95) ** 0.5 if rng.random() > 0.12 else rng.uniform(1.0, 1.45))
            if at[2] < spec['fork'] + 0.22:
                continue
            made += 1
            out = at - p
            out /= max(np.linalg.norm(out), 1e-6)
            crown = (at - centre) / np.array(spec['radii'])
            # faces turn outwards and up, loosely: enough lie flat to close the view from below
            normal = out * 0.35 + crown * 0.85 + UP * rng.uniform(-0.05, 0.45) + P.random_unit(rng) * 0.5
            # high leaves hang: lying flat they would be seen edge-on from the street
            normal[2] *= 1.0 - 0.6 * C.smooth(-0.1, 0.7, crown[2])
            if normal @ (crown + out * 0.3) < 0:
                normal = -normal
            grow = out * 0.8 + P.random_unit(rng) * 0.7 - UP * 0.15
            w = spec['card'] * rng.uniform(0.8, 1.12)
            normal /= np.linalg.norm(normal)
            grow -= normal * (grow @ normal)
            grow /= max(np.linalg.norm(grow), 1e-6)
            m = P.card(at - grow * w * 0.5, grow, normal, w, w, spec['cell'], w * rng.uniform(0.14, 0.3))
            # shade: deep in the crown is darker, and so is the bottom
            deep = np.linalg.norm(crown)
            local = (at - p) / size
            light = (0.62 + 0.38 * C.smooth(0.25, 1.0, deep)) * (0.86 + 0.14 * C.smooth(-1.0, 0.6, crown[2]))
            light *= 0.93 + 0.07 * C.smooth(-0.8, 0.8, local[2])
            colour = np.clip(np.array((0.96, 0.98, 0.96)) * light * tone, 0, 1)
            # one soft light over the whole crown instead of one per card
            corners = m.v[m.t]
            bent = (corners - centre) / np.array(spec['radii']) ** 2
            bent /= np.linalg.norm(bent, axis=-1)[..., None]
            near = corners - p
            near /= np.maximum(np.linalg.norm(near, axis=-1), 1e-6)[..., None]
            n = bent * 0.9 + near * 0.2 + UP * 0.4
            m.n = n / np.linalg.norm(n, axis=-1)[..., None]
            m.c = np.broadcast_to(colour, (2, 3, 3)).copy()
            cards.append(m)
    out = P.join(cards)
    out.c = np.concatenate([m.c for m in cards])
    return out


def build(name):
    spec = TREES[name]
    C.reset()
    rng = np.random.default_rng(spec['seed'])
    model = C.Model(name)
    P.bark_material(model)
    P.leaf_material(model)
    points, sizes = clump_centres(rng, spec)
    bark = wood(rng, spec, points)
    crown = leaves(rng, spec, points, sizes)
    # exactly the height asked for, the trunk left as it is below the fork
    top = crown.v[:, 2].max()
    scale = (spec['height'] - spec['fork']) / (top - spec['fork'])
    for m in (bark, crown):
        m.v[:, 2] = np.where(m.v[:, 2] > spec['fork'], spec['fork'] + (m.v[:, 2] - spec['fork']) * scale, m.v[:, 2])
    # branches in the thick of the crown get little light
    deep = np.linalg.norm((bark.v[bark.t] - (0, 0, spec['centre'])) / np.array(spec['radii']), axis=-1)
    shade = 0.5 + 0.5 * C.smooth(0.4, 1.0, deep)
    shade *= 0.75 + 0.25 * C.smooth(0.0, 0.7, bark.v[bark.t][..., 2])
    bark.c = np.repeat(shade[..., None], 3, -1)
    model.add('bark', bark)
    model.add('leaves', crown)
    print(f'NOTE wood {bark.count} triangles, leaves {crown.count}', file=sys.stderr)
    model.save()


if __name__ == '__main__':
    build(sys.argv[sys.argv.index('--') + 1])
