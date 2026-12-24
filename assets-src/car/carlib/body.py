"""Cuts the skin into panels, folds their edges and hangs them where they belong."""

import numpy as np

from . import atlas as A
from . import shape as S
from .kit import Tri, clip, fold, gap_shade, join, nets, normals, obj, project, ramp, smax, thin

CELL = 0.016
GAP = 0.0040  # what you see between two panels
R = 0.0026  # radius of a folded edge


def raw_skin():
    m = nets(S.skin, (-0.98, -2.12, 0.10), (0.98, 2.12, 1.52), CELL)
    m.v = project(S.skin, m.v, 6)
    return m


def side_of(sign, f):
    """A side-view outline that only holds on one side of the car."""
    return lambda x, y, z: np.maximum(f(y, z), 0.3 - sign * x)


class Panels:
    """Takes pieces off the skin one after another; what is left over stays body."""

    def __init__(self, mesh):
        self.rest = mesh

    def take(self, field, gap=GAP):
        """Cuts out field < 0 with a gap round it, less the width of the folded edges."""
        half = gap / 2 + R if gap else 0
        piece = clip(self.rest, field, -half, S.skin)
        self.rest = clip(self.rest, lambda x, y, z: -field(x, y, z), -half, S.skin)
        return piece


def split(mesh, field):
    """(inside, outside) with no gap."""
    return clip(mesh, field, 0, S.skin), clip(mesh, lambda x, y, z: -field(x, y, z), 0, S.skin)


def panel(name, mesh, triangles, depth=0.014, mat='paint', sink=0.0, r=R, steps=2, **more):
    """Finished sheet: thinned, exact normals, folded edge. `sink` lets it in below its neighbours."""
    m = thin(mesh, triangles)
    m.v = project(S.skin, m.v, 2, 0.004)
    n = normals(S.skin, m.v)
    if sink:
        m.v = m.v - n * sink
    count = len(m.v)
    m, n = fold(m, n, depth, r, steps)
    if mat != 'paint':
        return obj(name, m, n, mat, **more)
    # the flange down the gap is matt black: polished paint in there would glint
    edge = (len(m.v) - count) // (steps + 2) * steps + count
    deep = (m.t >= edge).all(1)
    skin = obj(name, *used(m, n, ~deep, gap_shade(count, len(m.v), steps + 2)))
    v, n = used(m, n, deep)[:2]
    return join(name, skin, obj('flange', v, n, 'atlas', A.flat('black')))


def used(m, n, keep, colour=None):
    """The kept triangles with only the points they use, as arguments for obj()."""
    ids, t = np.unique(m.t[keep], return_inverse=True)
    out = [Tri(m.v[ids], t.reshape(-1, 3)), n[ids]]
    return out if colour is None else [*out, 'paint', None, None, colour[ids]]


def in_front(f, y_max):
    return lambda x, y, z: np.maximum(f(x, y, z), y - y_max)


def behind(f, y_min):
    return lambda x, y, z: np.maximum(f(x, y, z), y_min - y)


def flipped(f):
    return lambda x, y, z: -f(x, y, z)


def both(*fields):
    """Inside all of the fields."""

    def f(x, y, z):
        out = fields[0](x, y, z)
        for g in fields[1:]:
            out = np.maximum(out, g(x, y, z))
        return out

    return f


def merge(name, *meshes_normals_colours):
    v, n, c, t, base = [], [], [], [], 0
    for mesh, normal, colour in meshes_normals_colours:
        v.append(mesh.v)
        n.append(normal)
        c.append(np.tile(colour, (len(mesh.v), 1)))
        t.append(mesh.t + base)
        base += len(mesh.v)
    return Tri(np.concatenate(v), np.concatenate(t)), np.concatenate(n), np.concatenate(c)


CLEAR = (0.10, 0.13, 0.13, 0.16)
DARK = (0.03, 0.035, 0.04, 0.72)  # privacy glass behind the front seats
FRIT = (0.004, 0.004, 0.005, 1.0)


def glazing(name, mesh, field, margin, tint, triangles=500, sink=0.0035):
    """A window with its printed black edge. The edge is told apart by vertex colour, so the pane
    is one mesh with one material."""
    parts = []
    clear, edge = split(mesh, lambda x, y, z: field(x, y, z) + margin)
    for piece, colour, count in ((clear, tint, triangles), (edge, FRIT, triangles)):
        m = thin(piece, count)
        m.v = project(S.skin, m.v, 2, 0.004)
        n = normals(S.skin, m.v)
        m.v = m.v - n * sink
        parts.append((m, n, colour))
    m, n, c = merge(name, *parts)
    return obj(name, m, n, 'glass', col=c)


def on_skin(at, towards, reach=0.5):
    """Where a ray from `at` along `towards` first meets the skin, and the normal there."""
    at, d = np.array(at, float), np.array(towards, float)
    d /= np.linalg.norm(d)
    t = np.linspace(0, reach, 400)
    p = at + t[:, None] * d
    f = S.skin(p[:, 0], p[:, 1], p[:, 2])
    hit = np.argmax(f < 0)
    if not (f < 0).any():
        raise ValueError(f'no skin from {at}')
    q = project(S.skin, p[hit : hit + 1], 4)
    return q[0], normals(S.skin, q)[0]


def build():
    """Returns {name: object} for every sheet and pane."""
    gloss, black = A.flat('gloss'), A.flat('black')
    out = {}
    skin = raw_skin()
    arch = lambda x, y, z: np.where(np.abs(x) > 0.5, S.ARCH_R - S.axle_r(y, z), -1.0)
    under = lambda x, y, z: 0.200 - z + 0.03 * ramp(np.abs(y), 1.6, 1.95)
    skin = clip(clip(skin, arch, 0, S.skin), under, 0, S.skin)
    p = Panels(skin)

    # ---- windscreen, scuttle, bonnet
    base = lambda x: -0.985 + 0.155 * (np.abs(x) / 0.7) ** 2.2
    screen = both(
        lambda x, y, z: S.windscreen(x, np.maximum(z, 1.02)),
        lambda x, y, z: y - 0.1,
        lambda x, y, z: (base(x) - y) * 0.8,
    )
    out['part__windscreen'] = glazing('part__windscreen', p.take(screen, 0.008), screen, 0.022, CLEAR, 500)
    lid = lambda x, y, z: np.maximum(S.bonnet(x, y), 0.6 - z)
    out['part__bonnet'] = panel('part__bonnet', p.take(lid), 1700, 0.022)
    scuttle = both(
        lambda x, y, z: (y - base(x)) * 0.8,
        lambda x, y, z: S.polygon([(-0.735, -1.2), (0.735, -1.2), (0.722, -0.95), (0.690, -0.82), (0.665, -0.5), (-0.665, -0.5), (-0.690, -0.82), (-0.722, -0.95)])(x, y),
        lambda x, y, z: 0.6 - z,
        lambda x, y, z: -1.12 - y,
    )
    out['scuttle'] = panel('scuttle', p.take(scuttle, 0.004), 420, 0.02, 'plastic', steps=1, sink=0.004, colour=(0.02, 0.02, 0.021, 1))

    # ---- doors with their windows, driver's side is -X
    for sign, side in ((1, 'left'), (-1, 'right')):
        for end, outline in (('', S.front_door), ('rear-', S.rear_door)):
            piece = p.take(side_of(sign, outline))
            light = side_of(sign, S.daylight)
            top, sheet = split(piece, light)
            if end:
                window = side_of(sign, lambda y, z: smax(smax(S.daylight(y, z) + 0.012, 0.352 - 0.02 * (z - 1) - y, 0.02), y - 1.075, 0.02))
            else:
                window = side_of(sign, lambda y, z: smax(smax(S.daylight(y, z) + 0.012, y - 0.262 + 0.03 * (z - 1), 0.02), -0.545 - y, 0.02))
            pane, frame = split(top, window)
            key = f'{end}{side}'
            out[f'door__{key}'] = panel('d', sheet, 950, lambda v: np.where(v[:, 2] > 0.99, 0.012, 0.030))
            out[f'frame__{key}'] = panel('f', frame, 300, 0.012, 'atlas', steps=1, sink=0.0015, r=0.001, uv=gloss)
            out[f'part__side-window__{key}'] = glazing(
                f'part__side-window__{key}', pane, window, 0.004, DARK if end else CLEAR, 160, 0.005
            )
        # the small fixed pane behind the rear door
        piece = p.take(side_of(sign, S.daylight), 0)
        out[f'quarter__{side}'] = panel('q', piece, 160, 0.004, 'atlas', steps=1, sink=0.002, r=0.0015, uv=gloss)

    flap = lambda x, y, z: np.maximum(S.fuel_flap(y, z), x + 0.3)
    out['part__fuel-cap'] = panel('part__fuel-cap', p.take(flap), 260, 0.012)

    # ---- tail
    gate = behind(lambda x, y, z: S.tailgate(x, z), 1.45)
    lid = p.take(gate)
    seen = behind(lambda x, y, z: S.rear_glass(x, z), 1.45)
    pane, lid = split(lid, seen)
    bar = behind(lambda x, y, z: np.maximum(np.abs(z - 0.850) - 0.024, np.abs(x) - 0.60), 1.45)
    strip, lid = split(lid, bar)
    out['gate'] = panel('gate', lid, 1500, 0.030)
    out['gate-bar'] = panel('gate-bar', strip, 160, 0.01, 'atlas', steps=1, sink=0.002, r=0.001, uv=gloss)
    out['part__rear-window'] = glazing('part__rear-window', pane, seen, 0.030, DARK, 300)
    for sign, side in ((1, 'left'), (-1, 'right')):
        lamp = lambda x, y, z: np.maximum(np.maximum(S.tail_light(S.tail_arc(x, y), z), 0.2 - sign * x), 1.4 - y)
        out[f'tail__{side}'] = p.take(lamp, 0.003)
        lamp = lambda x, y, z: np.maximum(np.maximum(S.headlight(S.nose_arc(x, y), z), 0.2 - sign * x), y + 1.2)
        out[f'head__{side}'] = p.take(lamp, 0.003)

    # ---- bumpers and what is let into them
    front = lambda x, y, z: np.maximum(np.maximum(y + 1.512 + 0.10 * (0.75 - z), z - (0.70 + 0.10 * ramp(np.abs(x), 0.62, 0.40) + 0.04 * ramp(np.abs(x), 0.66, 0.78))), y + 1.4)
    nose = p.take(front)
    grille = lambda x, y, z: S.polygon([(-0.52, 0.664), (0.52, 0.664), (0.50, 0.712), (0.0, 0.722), (-0.50, 0.712)], 0.008)(x, z)
    low = lambda x, y, z: S.intake(x, z)
    vent = lambda x, y, z: S.side_vent(S.nose_arc(x, y), z)
    lip = lambda x, y, z: z - 0.232
    for key, field in (('grille', grille), ('intake', low), ('vent', vent)):
        hole, nose = split(nose, field)
        out[key] = hole
    chin, nose = split(nose, lip)
    out['part__bumper__front'] = panel('part__bumper__front', nose, 2000, 0.034)
    out['chin'] = panel('chin', chin, 320, 0.02, 'plastic', steps=1, sink=-0.004, colour=(0.02, 0.02, 0.021, 1))
    back = lambda x, y, z: np.maximum(z - 0.605, 1.44 - y)
    tail = p.take(back)
    skirt, tail = split(tail, lambda x, y, z: S.polygon([(-1, 0.1), (1, 0.1), (1, 0.27), (0.62, 0.30), (0.50, 0.395), (-0.50, 0.395), (-0.62, 0.30), (-1, 0.27)], 0.015)(x, z))
    out['part__bumper__rear'] = panel('part__bumper__rear', tail, 1200, 0.034)
    out['skirt'] = panel('skirt', skirt, 450, 0.02, 'plastic', steps=1, sink=0.004, colour=(0.02, 0.02, 0.021, 1))

    # ---- roof, wings, and the frame that is left
    roof = lambda x, y, z: np.maximum(np.maximum(np.abs(x) - 0.548 + 0.05 * ramp(y, 0.9, 1.7), 1.22 - z), -0.6 - y)
    out['part__roof'] = panel('part__roof', p.take(roof, 0.007), 1000, 0.012)
    wing = lambda x, y, z: np.maximum(y + 0.752, 0.1 - z)
    wings = p.take(wing)
    out['wings'] = panel('wings', wings, 2000, lambda v: np.where(S.axle_r(v[:, 1], v[:, 2]) < S.ARCH_R + 0.01, 0.045, 0.026))
    sill, rest = split(p.rest, lambda x, y, z: z - 0.236)
    out['sills'] = panel('sills', sill, 320, 0.03, 'plastic', steps=1, sink=-0.003, colour=(0.02, 0.02, 0.021, 1))
    out['frame'] = panel(
        'frame', rest, 3000, lambda v: np.where(S.axle_r(v[:, 1], v[:, 2]) < S.ARCH_R + 0.01, 0.045, np.where((v[:, 1] < 0.0) & (v[:, 2] > 0.98), 0.012, np.where((v[:, 1] > -0.76) & (v[:, 1] < 1.2), 0.042, 0.026)))
    )
    return out


def backing():
    """Dark inner shell a little way in, so no daylight shows through the panel gaps."""
    m = nets(S.skin, (-0.98, -2.12, 0.10), (0.98, 2.12, 1.52), 0.045)
    m.v = project(S.skin, m.v, 6, 0.03)
    doors = lambda x, y, z: np.minimum(S.front_door(y, z), S.rear_door(y, z))
    openings = [
        lambda x, y, z: 0.005 - np.where(z > 0.93, S.daylight(y, z), 1.0),
        lambda x, y, z: 0.03 - np.where(np.abs(x) > 0.5, doors(x, y, z) - 0.0, 1.0),
        lambda x, y, z: np.where(np.abs(x) > 0.5, S.ARCH_R + 0.03 - S.axle_r(y, z), -1.0),
        lambda x, y, z: 0.24 - z,
        lambda x, y, z: 0.01 - np.where((y < 0.1) & (z > 0.9), S.windscreen(x, np.maximum(z, 1.0)), 1.0),
        lambda x, y, z: -y - 1.55,  # nothing ahead of the axle: the bay has its own walls
        lambda x, y, z: 0.0 - np.where(z > 0.6, S.bonnet(x, y), 1.0),
        # the windscreen pillars have to stay slim
        lambda x, y, z: -np.maximum(np.maximum(0.50 - np.abs(x), 0.99 - z), y),
        lambda x, y, z: 0.012 - np.where(y > 1.40, S.tailgate(x, z), 1.0),
    ]
    for hole in openings:
        m = clip(m, hole, 0, S.skin)
    n = normals(S.skin, m.v)
    m.v = m.v - n * 0.034
    m = thin(m, 1500)

    return obj('backing', m, normals(S.skin, m.v), 'atlas', A.flat('liner'))
