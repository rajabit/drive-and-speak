"""Everything hung on the outside of the body: wheels, lamps, mirrors, plates, wipers, trim."""

import math

import numpy as np

from . import atlas as A
from . import shape as S
from .body import CLEAR, on_skin
from .kit import (
    Tri, box, clip, disc, fold, join, lathe, length, normals, obj, place, plate, polygon, project, ramp, rbox, rim,
    rect, smax, smin, solid, tube,
)  # fmt: skip

BLACK = (0.02, 0.02, 0.021, 1)


def nose_ray(a, z):
    """Point and normal on the skin at `a` degrees round the front corner (negative: driver's side)."""
    t = math.radians(a)
    d = np.array([math.sin(t), -math.cos(t), 0])
    return on_skin(np.array([0, -1.25, z]) + d * 1.35, -d, 1.2)


def tail_ray(a, z):
    t = math.radians(a)
    d = np.array([math.sin(t), math.cos(t), 0])
    return on_skin(np.array([0, 1.25, z]) + d * 1.35, -d, 1.2)


def line_on(ray, points, lift):
    """Path following the skin through (degrees, z) points, `lift` off it (negative: inside)."""
    out = []
    for a, z in points:
        p, n = ray(a, z)
        out.append(p + n * lift)
    return out


def patch(name, end, x, z, art, lift, nx=8, nz=2, depth=0.004, mat='atlas', r=0.0015):
    """A sheet lying on the nose (-1) or tail (+1), showing `art` from the atlas."""
    a, b = np.meshgrid(np.linspace(0, 1, nx + 1), np.linspace(0, 1, nz + 1), indexing='ij')
    pts = np.array([(x[0] + u * (x[1] - x[0]), end * 2.3, z[0] + v * (z[1] - z[0])) for u, v in zip(a.ravel(), b.ravel())])
    hit = [on_skin(p, (0, -end, 0), 0.9) for p in pts]
    n = np.array([h[1] for h in hit])
    v = np.array([h[0] for h in hit]) + n * lift
    k = nz + 1
    tris = []
    for i in range(nx):
        for j in range(nz):
            q = (i * k + j, (i + 1) * k + j, (i + 1) * k + j + 1, i * k + j + 1)
            tris += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
    tris = np.array(tris)
    if (end > 0) == (x[1] > x[0]):
        tris = tris[:, ::-1]
    m, n = fold(Tri(v, tris), n, depth, r)
    x0, y0, x1, y1 = A.rect(art)
    s = np.clip((m.v[:, 0] - x[0]) / (x[1] - x[0]), 0, 1)
    t = np.clip((m.v[:, 2] - z[0]) / (z[1] - z[0]), 0, 1)
    return obj(name, m, n, mat, np.stack([x0 + s * (x1 - x0), y0 + t * (y1 - y0)], 1))


# ------------------------------------------------------------------ wheels

RIM = 0.2175


def _spoke_plan(x, y, z):
    """The wheel's face seen square on: five arms that fork on their way out."""
    r = np.maximum(length(y, z), 1e-6)
    th = np.arctan2(z, y)
    fifth = 2 * math.pi / 5
    rep = (th + fifth / 2) % fifth - fifth / 2
    across, along = np.abs(r * np.sin(rep)), r * np.cos(rep)
    apart = 0.043 * ramp(along, 0.070, 0.205)
    half = 0.0200 - 0.0052 * ramp(along, 0.06, 0.19)
    arm = smax(np.abs(across - apart) - half, -along, 0.004)
    plan = smax(smin(arm, r - 0.066, 0.03), r - 0.2135, 0.004)
    bolt = np.minimum.reduce(
        [length(y - 0.047 * math.cos(a), z - 0.047 * math.sin(a)) for a in np.arange(5) * fifth + fifth / 2]
    )
    return np.maximum(np.maximum(plan, 0.0100 - bolt), 0.0305 - r)


def _spokes():
    """Machined silver face, dark painted sides, cut and folded as the body's panels are."""
    from .kit import thin

    k = np.arange(-0.224, 0.2241, 0.0045)
    a, b = np.meshgrid(k, k, indexing='ij')
    m = len(k)
    i = (np.arange(m - 1)[:, None] * m + np.arange(m - 1)).ravel()
    grid = np.concatenate([np.stack([i, i + m, i + m + 1], 1), np.stack([i, i + m + 1, i + 1], 1)])
    flat = clip(Tri(np.stack([a.ravel() * 0, a.ravel(), b.ravel()], 1), grid), _spoke_plan, 0)
    flat = thin(flat, 1100)
    face = lambda r: 0.050 + 0.034 * (r / 0.2) ** 2.2
    r = length(flat.v[:, 1], flat.v[:, 2])
    flat.v[:, 0] = face(r)
    slope = 0.034 * 2.2 / 0.2 * (r / 0.2) ** 1.2 / np.maximum(r, 1e-6)
    n = np.stack([np.ones_like(r), -slope * flat.v[:, 1], -slope * flat.v[:, 2]], 1)
    n /= np.linalg.norm(n, axis=1)[:, None]
    count = len(flat.v)
    m, n = fold(flat, n, lambda v: 0.042 - 0.010 * ramp(length(v[:, 1], v[:, 2]), 0.06, 0.2), 0.0022, 1, (-1, 0, 0))
    uv = np.where((np.arange(len(m.v)) < count)[:, None], A.rect('silver')[:2], A.rect('gunmetal')[:2])
    return obj('spokes', m, n, 'atlas', uv)


def wheel_meshes():
    """Parts of one wheel round the origin, outside facing +X: the rim, tyre walls, tread, valve."""

    spokes = _spokes()
    barrel = lathe(
        'barrel',
        [(-0.09, 0.196), (-0.095, 0.226), (-0.086, 0.226), (-0.07, 0.205), (0.0, 0.192), (0.055, 0.203), (0.075, 0.213),
         (0.0885, 0.2175), (0.0945, 0.2215), (0.0945, 0.229), (0.088, 0.231)],
        48, uv=A.flat('gunmetal'), angle=50,
    )  # fmt: skip
    lip = lathe('lip', [(0.0895, 0.2172), (0.0952, 0.2212), (0.0955, 0.2285)], 48, uv=A.flat('silver'))
    cap = lathe('cap', [(0.040, 0.0312), (0.049, 0.0312), (0.0515, 0.029), (0.0525, 0.0)], 24, uv=A.facing('emblem', (0.05, 0, 0), 0.062, 0.062, (0, 1, 0), (0, 0, 1)))  # fmt: skip
    bolts = [
        lathe('bolt', [(0.03, 0.0085), (0.041, 0.0085), (0.0425, 0.006), (0.0425, 0)], 6, uv=A.flat('steel'),
              at=(0, 0.047 * math.cos(a), 0.047 * math.sin(a)))
        for a in np.arange(5) * 2 * math.pi / 5 + math.pi / 5
    ]  # fmt: skip
    rim_ob = join('rim', spokes, barrel, lip, cap, *bolts)

    # tyre: the wall is mapped flat on from the side, the tread repeats a tile
    r = S.WHEEL_R
    wall = [(0.084, 0.222), (0.0925, 0.2315), (0.1005, 0.250), (0.1035, 0.268), (0.1015, 0.288), (0.0955, 0.303), (0.088, 0.3125)]

    def side_uv(v, n):
        return np.stack([0.5 + v[:, 1] / (2 * r), 0.5 + v[:, 2] / (2 * r)], 1)

    outer = lathe('tyre', wall, 56, 'rubber', side_uv, angle=60)
    inner = lathe('tyre-in', [(-x, q) for x, q in wall], 40, 'rubber', side_uv, angle=60)
    tyre = join('tyre', outer, inner)
    steps, tile = 56, 320 / 1024
    prof = [(-0.088, 0.3125), (-0.078, 0.3180), (-0.052, 0.3212), (0, r), (0.052, 0.3212), (0.078, 0.3180), (0.088, 0.3125)]
    v, n, uv, t = [], [], [], []
    for k in range(steps):
        for e in (0, 1):
            a = 2 * math.pi * (k + e) / steps
            for i, (x, q) in enumerate(prof):
                j0, j1 = max(i - 1, 0), min(i + 1, len(prof) - 1)
                dx, dq = prof[j1][0] - prof[j0][0], prof[j1][1] - prof[j0][1]
                nx, nr = -dq, dx
                s = math.hypot(nx, nr)
                v.append((x, q * math.cos(a), q * math.sin(a)))
                n.append((nx / s, nr / s * math.cos(a), nr / s * math.sin(a)))
                quarter = (k % 4 + e) / 4
                uv.append((0.5 + (quarter - 0.5) * tile * 0.99, 0.5 + x / 0.176 * tile * 0.99))
        b = k * 2 * len(prof)
        m = len(prof)
        for i in range(m - 1):
            t += [(b + i, b + i + 1, b + m + i + 1), (b + i, b + m + i + 1, b + m + i)]
    tread = obj('tread', Tri(np.array(v), np.array(t)), np.array(n), 'rubber', np.array(uv))
    va = math.radians(18)
    vy, vz = 0.186 * math.cos(va), 0.186 * math.sin(va)
    valve = lathe('valve', [(0.045, 0.0035), (0.07, 0.0035), (0.0705, 0.0052), (0.0835, 0.0052), (0.085, 0.004), (0.085, 0)], 10,
                  uv=A.flat('satin'), at=(0, vy, vz))  # fmt: skip
    touch = box('touch', (0.075, vy, vz), (0.03, 0.034, 0.034), 0, 'glass', colour=(1, 1, 1, 0))
    valve = join('valve', valve, touch)
    return rim_ob, tyre, tread, valve


def brakes(x, y):
    """Disc and caliper of one wheel, static."""
    s = 1 if x > 0 else -1
    parts = [
        lathe('disc', [(-0.005, 0.07), (-0.005, 0.146), (0.008, 0.146), (0.008, 0.082), (0.02, 0.078), (0.02, 0)], 40, uv=A.flat('steel')),
        solid('caliper', lambda a, b, c: smax(np.abs(length(b, c) - 0.122) - 0.034, np.maximum(np.abs(np.arctan2(c, -b)) * 0.12 - 0.075, np.abs(a) - 0.036), 0.012),
              (-0.06, -0.17, -0.12), (0.06, -0.06, 0.12), 0.006, 220, uv=A.flat('gunmetal')),
    ]  # fmt: skip
    ob = join('brake', *parts)
    return place(ob, (x + s * -0.012, y, S.WHEEL_R), None if s > 0 else (0, 0, 180))


def keep_above(ob, z):
    """Drops the faces below z."""
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < z], context='FACES')
    bm.to_mesh(ob.data)
    bm.free()


def arch_liner(x, y):
    s = 1 if x > 0 else -1
    ob = lathe('liner', [(0.60, 0.02), (0.60, 0.366), (0.62, 0.376), (0.835, 0.376)], 36, uv=A.flat('liner'), at=(0, 0, 0))
    ob.data.flip_normals()
    keep_above(ob, -0.13)
    return place(ob, (0, y, S.WHEEL_R), None if s > 0 else (0, 0, 180))


# ------------------------------------------------------------------ lamps


def shell(name, mesh, depth, uv, back=True, flange=0.0):
    """Tub behind a lens: walls going in, and a floor."""
    n = normals(S.skin, mesh.v)
    m = Tri(mesh.v - n * 0.003, mesh.t)
    walls, wn = fold(m, n, depth, 0.001, 1)
    keep = walls.t[len(m.t):]
    wall = Tri(walls.v, keep)
    parts = [obj(name + 'w', wall, wn, 'atlas', uv)]
    if back:
        parts.append(obj(name + 'b', Tri(m.v - n * depth, m.t), n, 'atlas', uv))
    return join(name, *parts)


def lens(name, mesh, tint, sink=0.001):
    n = normals(S.skin, mesh.v)
    m, n2 = fold(Tri(mesh.v - n * sink, mesh.t), n, 0.004, 0.002, 1)
    return obj(name, m, n2, 'glass', colour=tint)


def aimed(ob, at, normal, swing=0.0):
    """Turns a +X part to look along `normal` (levelled) at `at`."""
    a = math.degrees(math.atan2(normal[1], normal[0]))
    return place(ob, at, (0, 0, a + swing))


def headlamp(mesh, side):
    """Returns (housing with lens, {lamp name: object}) for one side; `side` is +1 left, -1 right."""
    from .kit import thin

    mesh = thin(mesh, 420)
    mesh.v = project(S.skin, mesh.v, 2, 0.004)
    tub = shell('tub', mesh, 0.050, A.flat('gloss'))
    glass = lens('lens', mesh, (0.75, 0.8, 0.85, 0.07))
    extra, lamps = [], {}
    for key, a, z in (('main', 38.5, 0.684), ('dipped', 50.5, 0.702)):
        p, n = nose_ray(side * a, z)
        n = np.array([n[0], n[1], 0]) / np.hypot(n[0], n[1])
        at = p - n * 0.052
        ring = lathe('ring', [(0.0, 0.0245), (0.024, 0.0245), (0.030, 0.0225), (0.030, 0.0198), (0.020, 0.0190)], 28, uv=A.flat('chrome'))
        extra.append(aimed(ring, at, n))
        eye = lathe('eye', [(0.018, 0.0192), (0.0245, 0.0165), (0.0285, 0.011), (0.0300, 0.0)], 24, 'lamp-white', A.flat('white'), angle=80)
        lamps[f'headlight-{key}'] = aimed(eye, at, n)
        shelf = box('shelf', (0, 0, 0), (0.05, 0.075, 0.003), 0.001, uv=A.flat('silver'))
        extra.append(aimed(shelf, at - n * 0.008 + np.array([0, 0, -0.027 if key == 'main' else -0.030]), n))
    # daytime strip under the lenses, lit with dipped beam; the indicator runs along the top edge
    strip = tube('drl', line_on(nose_ray, [(side * a, z) for a, z in ((31, 0.664), (38, 0.663), (46, 0.665), (55, 0.681), (63, 0.710), (69.5, 0.746))], -0.014),
                 0.0042, 6, 'lamp-white', A.flat('white'), per=4)  # fmt: skip
    lamps['headlight-dipped'] = join('dipped', lamps['headlight-dipped'], strip)
    lamps['indicator'] = tube('ind', line_on(nose_ray, [(side * a, z) for a, z in ((54, 0.7285), (60, 0.740), (68, 0.7625), (72.5, 0.775))], -0.013),
                              0.0040, 6, 'lamp-amber', A.flat('white'), per=4)  # fmt: skip
    return join('head', tub, *extra, glass), lamps


def tail_lamp(mesh, side):
    """Returns (tail part, brake part, {lamp: object}). The brake light is the lower section."""
    from .kit import thin

    level = lambda x, y, z: z - 0.838 - 0.35 * np.maximum(S.tail_arc(x, y) / S.DEG - 56, 0) * S.DEG
    out = {}
    for key, field in (('tail', lambda x, y, z: -level(x, y, z) + 0.0012), ('brake', lambda x, y, z: level(x, y, z) + 0.0012)):
        m = thin(clip(mesh, field, 0, S.skin), 260)
        m.v = project(S.skin, m.v, 2, 0.004)
        uv = lambda v, n: _prism_uv(v)
        tub = shell('tub', m, 0.030, uv)
        out[key] = join(key, tub, lens('lens', m, (0.55, 0.006, 0.010, 0.62)))
    lamps = {}
    lamps['tail'] = tube('t', line_on(tail_ray, [(side * a, z) for a, z in ((42.6, 0.850), (42.4, 0.898), (47, 0.903), (56, 0.907), (66, 0.906), (71, 0.902))], -0.008),
                         0.0045, 6, 'lamp-red', A.flat('redlens'), per=4)  # fmt: skip
    lamps['brake'] = join('b', *[
        tube('b', line_on(tail_ray, [(side * a, z + 0.35 * max(a - 52, 0) * S.DEG) for a in (42.6, 45.5, 48.5, 52, 55.5)], -0.008), 0.0042, 6, 'lamp-red', A.flat('redlens'), per=3)
        for z in (0.791, 0.806, 0.821)
    ])  # fmt: skip
    lamps['indicator'] = tube('i', line_on(tail_ray, [(side * a, z) for a, z in ((44, 0.874), (52, 0.877), (60, 0.884), (67, 0.890))], 0.0015),
                              0.0062, 6, 'lamp-amber', A.flat('amber'), per=4)  # fmt: skip
    return out['tail'], out['brake'], lamps


def _prism_uv(v):
    x0, y0, x1, y1 = A.rect('prism')
    a = np.abs(v[:, 0]) * 2.2 + v[:, 1] * 1.1
    b = v[:, 2] * 5
    fold01 = lambda t: np.abs((t % 2) - 1)
    return np.stack([x0 + fold01(a) * (x1 - x0), y0 + fold01(b) * (y1 - y0)], 1)


# ------------------------------------------------------------------ mirrors, handles, wipers


def mirror(side):
    """Door mirror: painted shell, black foot, glass, and a repeater lamp. Returns (object, lamp)."""
    cx, cy, cz = 0.968, -0.585, 1.052

    def head(x, y, z):
        u, v, w = np.abs(x) - cx, y - cy + 0.16 * (np.abs(x) - cx), z - cz
        w = w - 0.10 * u
        # squarer than an oval, or the corners of the glass would stick out
        across = (np.abs(u / 0.114) ** 3.4 + np.abs(w / 0.078) ** 3.4 + 1e-9) ** (1 / 3.4)
        body = (length(across, np.minimum(v, 0) / 0.105) - 1) * 0.076
        f = smax(body * 0.8, v - 0.048, 0.010)
        pocket = np.maximum(smax(np.abs(u) - 0.098, np.abs(w) - 0.060, 0.045), 0.026 - v)
        return smax(f, -pocket, 0.004)

    s = side
    low = (0.82, -0.75, 0.95) if s > 0 else (-1.12, -0.75, 0.95)
    high = (1.12, -0.50, 1.16) if s > 0 else (-0.82, -0.50, 1.16)
    cover = solid('m', head, low, high, 0.005, 900, 'paint')
    glass = plate('g', (s * cx, cy + 0.040, cz), 0.2, 0.124, A.rect('mirror'), u=(-1, 0, 0), mat='mirror', grid=10,
                  shape=lambda p: _mirror_shape(p, s, cx, cy, cz))  # fmt: skip

    def foot(x, y, z):
        ax = np.abs(x)
        a = np.clip((ax - 0.80) / 0.15, 0, 1)
        mid_z, mid_y = 0.968 + 0.040 * a, -0.602 + 0.012 * a
        return smax(length((y - mid_y) / 1.7, z - mid_z) - 0.017 - 0.010 * (1 - a) ** 2, np.maximum(ax - 0.95, 0.77 - ax), 0.006)

    arm = solid('a', foot, (0.76, -0.68, 0.92) if s > 0 else (-0.97, -0.68, 0.92), (0.97, -0.52, 1.03) if s > 0 else (-0.76, -0.52, 1.03), 0.006, 260, uv=A.flat('gloss'))
    pts = []
    for u in np.linspace(-0.055, 0.098, 7):
        p = np.array([[s * (cx + u), cy - 0.2, cz - 0.012 + 0.10 * u]])
        for _ in range(60):
            p[:, 1] += np.maximum(head(p[:, 0], p[:, 1], p[:, 2]), 0) * 0.9
        pts.append(p[0] + np.array([0, 0.0012, 0]))
    lamp = tube('r', pts, 0.0036, 6, 'lamp-amber', A.flat('white'), per=3)
    return join('mirror', cover, glass, arm), lamp


def _mirror_shape(p, s, cx, cy, cz):
    u = (p[:, 0] * s - cx) / 0.1
    w = (p[:, 2] - cz) / 0.062
    a, b = 0.0970, 0.0590
    k = np.maximum(np.abs(u), np.abs(w)) / np.maximum((np.abs(u) ** 5 + np.abs(w) ** 5) ** 0.2, 1e-6)
    q = p.copy()
    q[:, 0] = s * (cx + u * k * a)
    q[:, 2] = cz + w * k * b + 0.10 * (u * k * a)
    q[:, 1] = cy + 0.0375 - 0.16 * u * k * 0.1
    return q


def door_handle(side, y):
    z = S.shoulder_z(y) + 0.032
    pts, ns = [], []
    for d, lift in ((-0.098, -0.004), (-0.090, 0.018), (-0.070, 0.029), (0, 0.033), (0.070, 0.029), (0.090, 0.018), (0.098, -0.004)):
        p, n = on_skin((side * 1.2, y + d, z), (-side, 0, 0), 0.6)
        pts.append(p + n * lift)
        ns.append(n)
    bar = tube('bar', pts, 0.0115, 10, 'paint', per=3, oval=(1.35, 0.62, tuple(ns[3])))
    # scooped shadow behind the grip
    ys = np.linspace(-0.072, 0.072, 11)
    grid = []
    for d in ys:
        for w in (-1, 0, 1):
            h = 0.021 * math.sqrt(max(1 - (d / 0.075) ** 4, 0.02))
            p, n = on_skin((side * 1.2, y + d, z + w * h), (-side, 0, 0), 0.6)
            grid.append((p + n * 0.0008, n))
    t = []
    for i in range(len(ys) - 1):
        for j in range(2):
            q = (3 * i + j, 3 * i + 3 + j, 3 * i + 4 + j, 3 * i + 1 + j)
            t += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
    t = np.array(t) if side > 0 else np.array(t)[:, ::-1]
    cup = obj('cup', Tri(np.array([g[0] for g in grid]), t), np.array([g[1] for g in grid]), 'atlas', A.flat('black'))
    return bar, cup


def on_screen(x, up):
    """Point `up` metres up the windscreen from its lower edge, and the normal."""
    y = -0.985 + 0.155 * (abs(x) / 0.7) ** 2.2 + up * 0.87
    return on_skin((x, y, 1.6), (0, 0, -1), 0.9)


def wiper(pivot_x, tip_x):
    """Arm and blade parked along the foot of the windscreen. Returns (object, pivot, axis)."""
    pivot, axis = on_screen(pivot_x, -0.030)
    mid = pivot_x + (tip_x - pivot_x) * 0.62
    lift = lambda x, up, h: (lambda p, n: p + n * h)(*on_screen(x, up))
    d = 1 if tip_x > pivot_x else -1
    arm = tube('arm', [pivot + axis * 0.020, lift(pivot_x + d * 0.10, 0.006, 0.028), lift(mid, 0.030, 0.024)], 0.0065, 6, uv=A.flat('satin'), per=3, oval=(1.2, 0.6, tuple(axis)))
    xs = np.linspace(pivot_x + d * 0.09, tip_x, 7)
    blade = tube('blade', [lift(x, 0.030 + 0.010 * i / 6, 0.010) for i, x in enumerate(xs)], 0.0065, 6, uv=A.flat('rubber'), per=1, oval=(1.0, 1.25, tuple(axis)))
    knob = lathe('knob', [(0, 0.016), (0.022, 0.015), (0.030, 0.010), (0.031, 0)], 14, uv=A.flat('satin'), axis='Z')
    place(knob, pivot)
    return join('wiper', arm, blade, knob), pivot, axis


def rear_wiper():
    hit = lambda x, z, h: (lambda p, n: p + n * h)(*on_skin((x, 2.3, z), (0, -1, 0), 0.9))
    pivot, axis = on_skin((0, 2.3, 0.985), (0, -1, 0), 0.9)
    arm = tube('arm', [pivot + axis * 0.022, hit(0.10, 1.018, 0.026), hit(0.19, 1.036, 0.022)], 0.0065, 6, uv=A.flat('satin'), per=3)
    blade = tube('blade', [hit(x, 1.034, 0.010) for x in np.linspace(0.05, 0.33, 5)], 0.006, 6, uv=A.flat('rubber'), per=1)
    knob = solid('knob', lambda x, y, z: length(x / 1.3, y, z) - 0.024, (-0.035, -0.03, -0.03), (0.035, 0.03, 0.03), 0.006, 160, uv=A.flat('satin'))
    place(knob, pivot + axis * 0.006)
    return join('rear-wiper', arm, blade, knob), pivot, axis


# ------------------------------------------------------------------ plates and trim


def number_plate(end):
    z = 0.545 if end < 0 else 0.712
    p, n = on_skin((0, end * 2.3, z), (0, -end, 0), 0.9)
    tilt = math.degrees(math.asin(n[2]))
    art = 'plateFront' if end < 0 else 'plateRear'
    u, v = ((1, 0, 0), (0, 0, 1)) if end < 0 else ((-1, 0, 0), (0, 0, 1))
    ob = box('p', (0, 0, 0), (0.52, 0.006, 0.111), 0.0025, uv=A.facing(art, (0, 0, 0), 0.52, 0.111, u, v, 'satin'))
    back = box('b', (0, -end * 0.012, 0), (0.532, 0.026, 0.122), 0.005, uv=A.flat('satin'))
    ob = join('plate', ob, back)
    return place(ob, p + n * (0.016 if end < 0 else 0.008), (-end * tilt, 0, 0))


def l_plate(end):
    x, z = (0.435, 0.560) if end < 0 else (0.405, 0.703)
    return patch('l', end, (x - 0.089, x + 0.089) if end < 0 else (x + 0.089, x - 0.089), (z - 0.089, z + 0.089), 'learner', 0.0015, 6, 6, 0.0012, r=0.0005)


def slats(name, x_half, zs, depth, art='satin', thick=0.006, wide=0.030, lift=-0.012):
    """Horizontal blades across an opening in the nose."""
    out = []
    for z in zs:
        half = x_half(z)
        pts = [(lambda p, n: p + np.array([0, -lift, 0]))(*on_skin((x, -2.3, z), (0, 1, 0), 0.9)) for x in np.linspace(-half, half, 13)]
        out.append(tube('s', pts, 0.01, 4, uv=A.flat(art), per=1, flat=(wide, thick, (0, 0.25, 1)), caps=False))
    return out


def spoiler():
    """Roof spoiler over the rear window, with the third brake light under its lip."""

    def f(x, y, z):
        ax = np.abs(x)
        top = S._roof(y) - 0.045 * (ax / 0.55) ** 2.2 + 0.010 + 0.010 * ramp(y, 1.55, 1.78)
        under = top - 0.010 - 0.030 * ramp(y, 1.86, 1.66)
        g = smax(z - top, under - z, 0.008)
        g = smax(g, y - 1.815 + 0.075 * (ax / 0.5) ** 2.4, 0.012)
        return smax(smax(g, 1.50 - y, 0.01), ax - 0.500, 0.02)

    ob = solid('spoiler', f, (-0.53, 1.47, 1.24), (0.53, 1.84, 1.43), 0.008, 800, 'paint')
    lamp = box('l', (0, 1.7985, S._roof(1.8) + 0.007), (0.26, 0.012, 0.010), 0.002, 'lamp-red', A.flat('redlens'))
    return ob, lamp


def fin():
    def f(x, y, z):
        base = float(S._roof(1.24)) - 0.012
        h = np.clip((z - base) / 0.062, 0, 1.2)
        front, back = 1.17 + 0.105 * h**0.8, 1.335 - 0.020 * h
        wide = 0.022 * (1 - 0.72 * h) * np.sqrt(np.clip((y - front) / 0.10, 0.01, 1))
        return smax(smax(np.abs(x) - wide, front - y, 0.012), np.maximum(y - back, np.maximum(z - base - 0.062, base - z)), 0.006)

    return solid('fin', f, (-0.03, 1.15, 1.38), (0.03, 1.36, 1.49), 0.005, 260, 'paint')


def exhaust():
    tip = lathe('tip', [(-0.10, 0.030), (0.085, 0.034), (0.092, 0.036), (0.093, 0.0335), (0.085, 0.0315), (-0.02, 0.030)], 28, uv=A.flat('chrome'), axis='Y', at=(0.44, 1.880, 0.205))
    core = lathe('core', [(0.0, 0.030), (0.0, 0.0)], 20, uv=A.flat('liner'), axis='Y', at=(0.44, 1.880, 0.205))
    pipe = tube('pipe', [(0.44, 1.80, 0.205), (0.42, 1.72, 0.21), (0.20, 1.55, 0.215), (0.02, 1.2, 0.21), (0.02, -0.6, 0.19)], 0.024, 8, uv=A.flat('rust'), per=4)
    box_ = solid('silencer', lambda x, y, z: smax(length((x - 0.02) / 1.9, z - 0.215) - 0.055, np.abs(y - 1.68) - 0.12, 0.02), (-0.12, 1.5, 0.14), (0.16, 1.85, 0.29), 0.012, 220, uv=A.flat('rust'))
    return join('exhaust', tip, core, pipe, box_)


def indicator_bed(side):
    """Amber reflector behind the indicator strip, wide enough to tap."""
    pts = line_on(nose_ray, [(side * a, z) for a, z in ((53, 0.7230), (60, 0.7355), (68, 0.7575), (72.5, 0.7705))], -0.021)
    return tube('bed', pts, 0.01, 4, uv=A.flat('orange'), per=3, flat=(0.017, 0.003, (side * 0.8, -0.6, 0.0)))


def fuel_filler():
    """Bowl behind the flap with a black screw cap and its label."""
    x, y, z = -0.79, 1.457, 0.835
    bowl = lathe('bowl', [(0.0, 0.0), (0.0, 0.055), (0.005, 0.066), (0.060, 0.072)], 28, uv=A.flat('black'))
    bowl.data.flip_normals()
    cap = solid('cap', lambda a, b, c: smin(smax(length(b, c) - 0.036 + 0.0012 * np.cos(np.arctan2(c, b) * 16), np.abs(a - 0.012) - 0.010, 0.004), smax(rect(b, c, 0.060, 0.012, 0.004), np.abs(a - 0.025) - 0.010, 0.003), 0.003), (-0.005, -0.045, -0.045), (0.045, 0.045, 0.045), 0.0045, 420, uv=A.flat('satin'))
    note = plate('note', (0.0235, 0, 0.022), 0.022, 0.022, A.rect('fuelLabel'), (0, 1, 0), (0, 0, 1))
    return place(join('filler', bowl, cap, note), (x, y, z), (0, 0, 180))
