"""The cabin. The driver sits at -X; seen from the seat, +X is to the left."""

import math

import numpy as np

from . import atlas as A
from . import shape as S
from .kit import (
    Curve, Tri, box, box_uv, bump, capsule, clip, disc, fold, join, lathe, length, nets, normals, obj, place, plate,
    project, ramp, rbox, rect, smax, smin, solid, softplus, thin, tube,
)  # fmt: skip

DX = -0.37  # middle of the driver
EYE = (DX, 0.14, 1.20)
WHEEL = (DX, -0.335, 0.945)
RAKE = 25  # degrees the steering wheel leans
SOFT = (0.105, 0.107, 0.114, 1)
DARK = (0.085, 0.087, 0.092, 1)
MID = (0.270, 0.275, 0.285, 1)
PALE = (0.60, 0.59, 0.56, 1)
CARPET = (0.150, 0.150, 0.157, 1)
LEFT, UP = (-1, 0, 0), (0, 0, 1)  # drawing directions of things that face the driver


def button(name, art, at, w, h, tilt=0, deep=0.012, rest='satin'):
    """Raised switch facing the driver, its symbol on the face."""
    ob = box(name, (0, 0, 0), (w, deep, h), 0.0025, uv=A.facing(art, (0, 0, 0), min(w, h), min(w, h), LEFT, UP, rest))
    return place(ob, at, (-tilt, 0, 0))


# ------------------------------------------------------------------ dashboard

_face = Curve((0.50, -0.66), (0.58, -0.615), (0.68, -0.565), (0.78, -0.560), (0.83, -0.575), (0.90, -0.572), (0.95, -0.585), (1.0, -0.60))
CLUSTER = (DX, -0.600, 0.950)


def dash(x, y, z):
    ax = np.abs(x)
    face = _face(z) + 0.05 * ramp(ax, 0.45, 0.75) * ramp(z, 0.6, 0.8)
    top = 0.945 + 0.020 * ramp(y, -1.0, -0.65) - 0.012 * (ax / 0.7) ** 2
    f = smax(y - face, z - top, 0.035)
    f = smax(f, 0.585 + 0.25 * softplus(-0.62 - y, 0.02) - z, 0.03)
    # a groove that carries the trim strip and the vents
    f = f + 0.010 * ramp(np.abs(z - 0.878), 0.040, 0.034) * ramp(y, -0.66, -0.62)
    # hood over the dials
    hx, hy, hz = x - CLUSTER[0], y + 0.665, z - 0.955
    hood = smax(length(hx / 1.95, np.maximum(hz, -0.02) * 1.02) - 0.093, np.abs(hy) - 0.135, 0.03) * 0.8
    hood = smax(hood, 0.87 - z, 0.02)
    f = smin(f, hood, 0.03)
    hole = smax(rect(hx, z - 0.958, 0.330, 0.128, 0.045), -0.600 - y - 0.0, 0.006)
    f = smax(f, -hole, 0.008)
    # middle stack comes a little closer
    stack = rbox(x, y + 0.62, z - 0.755, (0.30, 0.17, 0.36), 0.03)
    f = smin(f, stack, 0.03)
    return smax(f, S.skin(x, y, z) + 0.050, 0.01)


GLOVE = (0.42, 0.715, 0.40, 0.165)  # x, z, width, height


def dashboard():
    """Returns (dashboard, glove box lid with its hinge)."""
    low, high, cell = (-0.80, -1.02, 0.52), (0.80, -0.47, 1.08), 0.011
    m = nets(dash, low, high, cell)
    m.v = project(dash, m.v, 4, cell)
    unseen = lambda x, y, z: np.maximum(-0.86 - y, 0.0) + np.where((z < 0.60) & (y < -0.72), 1.0, 0.0) - 0.001
    m = clip(m, unseen, 0, None)
    lid_at = lambda x, y, z: np.maximum(rect(x - GLOVE[0], z - GLOVE[1], GLOVE[2], GLOVE[3], 0.022), -0.75 - y)
    lid = clip(m, lid_at, -0.0035, dash)
    rest = clip(m, lambda x, y, z: -lid_at(x, y, z), -0.0025, dash)

    def sheet(name, mesh, count, depth, r=0.002):
        mesh = thin(mesh, count)
        mesh.v = project(dash, mesh.v, 2, 0.004)
        n = normals(dash, mesh.v)
        mesh, n = fold(mesh, n, depth, r, 1)
        two = np.where((mesh.v[:, 2] > 0.83)[:, None], SOFT, DARK)
        return obj(name, mesh, n, 'plastic', col=two)

    glove = sheet('glove', lid, 420, 0.018)
    pull = box('pull', (GLOVE[0], -0.548, GLOVE[1] + 0.055), (0.10, 0.012, 0.016), 0.004, uv=A.flat('satin'))
    body = sheet('dash', rest, 5200, 0.05)
    tray = box('tray', (GLOVE[0], -0.70, GLOVE[1]), (GLOVE[2] - 0.01, 0.20, GLOVE[3] - 0.01), 0, uv=A.flat('liner'))
    tray.data.flip_normals()
    # brushed strip that runs the width of the dash, broken by dials and screen
    strips = []
    for a, b in ((0.235, 0.575), (-0.575, -0.60)):
        if abs(b - a) < 0.05:
            continue
        xs = np.linspace(a, b, 9)
        pts = []
        for x in xs:
            t = np.linspace(-0.45, -0.75, 300)
            hit = t[np.argmax(dash(np.full(300, x), t, np.full(300, 0.878)) < 0)]
            pts.append((x, hit + 0.002, 0.878))
        strips.append(tube('strip', pts, 0.01, 4, uv=A.flat('silver'), per=2, flat=(0.030, 0.006, (0, 1, 0))))
    return join('dash', body, tray, *strips), join('glove', glove, pull)


def dash_y(x, z):
    t = np.linspace(-0.40, -0.80, 800)
    return float(t[np.argmax(dash(np.full(800, x), t, np.full(800, z)) < 0)])


def cluster():
    """Dials, gauges and warning lights. Returns {name: object}, needle pivots included."""
    cx, cy, cz = CLUSTER
    y = cy + 0.0035
    back = box('back', (cx, cy - 0.004, cz + 0.003), (0.332, 0.012, 0.132), 0, uv=A.flat('black'))
    out = {'cluster-back': back}
    for key, art, x in (('speedometer', 'speedometer', cx - 0.104), ('rev-counter', 'revcounter', cx + 0.104)):
        face = plate(key, (x, y, cz + 0.002), 0.110, 0.110, A.rect(art), LEFT, UP)
        ring = lathe('ring', [(0.0, 0.0560), (0.007, 0.0572), (0.009, 0.0555), (0.004, 0.0535), (0.0, 0.0532)], 40, uv=A.flat('silver'), axis='Y', at=(x, y, cz + 0.002))
        out[f'part__{key}'] = join(key, face, ring)
        # pointing at zero: 130 degrees anticlockwise of straight up, as the driver sees it
        needle = box('needle', (0, 0, 0.018), (0.0032, 0.0015, 0.052), 0.0006, uv=A.flat('needle'))
        place(needle, (0, 0, 0), (0, 130, 0))
        hub = lathe('hub', [(-0.002, 0.0085), (0.003, 0.0085), (0.0045, 0.0065), (0.0045, 0)], 20, uv=A.flat('gloss'), axis='Y')
        out[f'needle__{key}'] = (place(join('needle', needle, hub), (x, y + 0.004, cz + 0.002)), (x, y + 0.004, cz + 0.002))
    tile = 0.027
    # the lamps draw their own unlit symbols; these two are parts, so they get a rim that can light up
    for name, x in (('main-beam-light', cx + 0.0285), ('abs-warning-light', cx)):
        out[f'part__{name}'] = plate(name, (x, y, cz + 0.0165), 0.028, 0.028, A.rect('black'), LEFT, UP)
    out['part__fuel-gauge'] = plate('fuel', (cx, y, cz - 0.0255), 0.086, 0.050, A.rect('fuelgauge'), LEFT, UP)
    for key, art, x, z, w, h, mat in (
        ('dash-indicator', 'tArrows', cx, cz + 0.044, 0.054, tile, 'lamp-tell-green'),
        ('dash-main-beam', 'tMainBeam', cx + 0.0285, cz + 0.0165, 0.0245, 0.0245, 'lamp-tell-blue'),
        ('dash-abs', 'tAbs', cx, cz + 0.0165, 0.0245, 0.0245, 'lamp-tell-amber'),
        ('dash-fog', 'tFog', cx - 0.0285, cz + 0.0165, 0.0245, 0.0245, 'lamp-tell-amber'),
    ):
        out[f'light__{key}'] = plate(key, (x, y + 0.0015, z), w, h, A.rect(art), LEFT, UP, mat)
    return out


def vent(x, z, w, h, turn=0):
    y = dash_y(x, z) + 0.004
    parts = [box('hole', (0, -0.004, 0), (w, 0.006, h), 0, uv=A.flat('liner'))]
    r = 0.008
    loop = [(-w / 2 + r, -h / 2), (w / 2 - r, -h / 2), (w / 2, -h / 2 + r), (w / 2, h / 2 - r), (w / 2 - r, h / 2), (-w / 2 + r, h / 2), (-w / 2, h / 2 - r), (-w / 2, -h / 2 + r)]
    loop = [(a, 0.006, b) for a, b in loop]
    parts.append(tube('frame', loop + loop[:2], 0.0042, 6, uv=A.flat('silver'), per=1, caps=False))
    for k in range(4):
        zz = (k - 1.5) * h * 0.235
        parts.append(box('slat', (0, 0.004, zz), (w - 0.006, 0.015, 0.0022), 0, uv=A.flat('satin'), turn=(14, 0, 0)))
    parts.append(box('tab', (0, 0.013, 0), (0.014, 0.006, 0.011), 0.002, uv=A.flat('satin')))
    return place(join('vent', *parts), (x, y, z), (0, 0, turn))


def controls():
    """Switches of the middle stack and to the right of the wheel."""
    out = {}
    z = 0.8785
    y = dash_y(0, z) + 0.005
    out['part__front-demister'] = button('fd', 'frontDemist', (0.052, y, z), 0.044, 0.040)
    out['part__hazard-light-switch'] = button('hz', 'hazard', (0.0, y + 0.002, z), 0.052, 0.042)
    out['part__rear-demister'] = button('rd', 'rearDemist', (-0.052, y, z), 0.044, 0.040)
    for side, s in (('left', 1), ('right', -1)):
        out[f'part__air-vent__{side}'] = join('v', vent(s * 0.145, z, 0.120, 0.050), vent(s * 0.655, 0.885, 0.112, 0.062, -s * 12))
    # climate: display between two knobs
    cz = 0.800
    cy = dash_y(0, cz)
    parts = [box('clim', (0, cy, cz), (0.27, 0.010, 0.062), 0.006, uv=A.flat('gloss')),
             plate('clim', (0, cy + 0.0056, cz), 0.130, 0.0325, A.rect('climate'), LEFT, UP)]  # fmt: skip
    for x in (-0.098, 0.098):
        parts.append(lathe('knob', [(0, 0.0245), (0.018, 0.0225), (0.021, 0.0205), (0.0215, 0.017), (0.0195, 0.0155), (0.0195, 0)], 36, uv=A.flat('silver'), axis='Y', at=(x, cy + 0.004, cz)))
    out['climate'] = join('climate', *parts)
    # sat nav: slim tablet standing on the dash
    at, tilt = (0.0, -0.590, 1.012), 10
    slab = box('nav', (0, 0, 0), (0.262, 0.014, 0.162), 0.006, uv=A.flat('gloss'), segments=3)
    face = plate('nav', (0, 0.0076, 0), 0.248, 0.1488, A.rect('satnav'), LEFT, UP)
    edge = box('nav', (0, 0.001, 0), (0.2655, 0.008, 0.1655), 0.003, uv=A.flat('silver'))
    foot = box('foot', (0, -0.035, -0.075), (0.12, 0.07, 0.03), 0.008, uv=A.flat('satin'))
    out['part__sat-nav'] = place(join('nav', slab, face, edge, foot), at, (tilt, 0, 0))
    # lights and fog, right of the wheel
    kx, kz = -0.640, 0.795
    ky = dash_y(kx, kz)
    ring = lathe('ring', [(-0.01, 0.040), (0.004, 0.040), (0.006, 0.038), (0.006, 0)], 40, uv=A.facing('lightKnob', (0, 0, 0), 0.080, 0.080, LEFT, UP, 'satin'), axis='Y')
    knob = lathe('knob', [(0.004, 0.0245), (0.022, 0.0215), (0.024, 0.019), (0.024, 0)], 32, uv=A.flat('satin'), axis='Y')
    bar = box('bar', (0, 0.026, 0), (0.010, 0.012, 0.041), 0.003, uv=A.flat('silver'))
    mark = box('mark', (0, 0.0325, 0.014), (0.0022, 0.0012, 0.010), 0, uv=A.flat('white'))
    out['light-ring'] = place(ring, (kx, ky, kz), (0, 0, 8))
    out['part__headlight-switch'] = (place(join('hs', knob, bar, mark), (kx, ky, kz), (0, 0, 8)), (kx, ky, kz))
    fx = -0.560
    out['part__fog-light-switch'] = button('fog', 'fogSwitch', (fx, dash_y(fx, 0.795) + 0.004, 0.795), 0.040, 0.040)
    return out


# ------------------------------------------------------------------ steering


def tilted(v):
    """Wheel space (across, towards the driver, up) to the car."""
    a = math.radians(RAKE)
    x, w, u = v
    return np.array([WHEEL[0] + x, WHEEL[1] + w * math.cos(a) - u * math.sin(a), WHEEL[2] + w * math.sin(a) + u * math.cos(a)])


AXIS = tuple(np.array(tilted((0, 1, 0))) - np.array(WHEEL))


def steering_wheel():
    """Returns (wheel, horn pad)."""
    R = 0.176

    def rim(x, y, z):
        q = length(x, z)
        flat = R - 0.014 * ramp(z, -0.10, -0.17)  # flattened foot
        grip = 0.0150 + 0.0022 * bump(np.degrees(np.arctan2(z, np.abs(x))), 24, 14)
        return length((q - flat) / 0.95, y / 1.1) - grip

    ring = solid('rim', rim, (-0.2, -0.025, -0.2), (0.2, 0.025, 0.2), 0.0058, 2300, 'plastic', colour=DARK)

    def spokes(x, y, z):
        ax = np.abs(x)
        side = smax(np.abs(z - 0.012 + 0.05 * ax) - 0.021 + 0.05 * ax, 0.03 - ax, 0.01)
        down = smax(np.abs(ax - 0.020) - 0.010, z + 0.03, 0.01)
        plan = smin(side, down, 0.03)
        depth = np.abs(y + 0.006 - 0.10 * np.maximum(0.17 - length(x, z), 0) * 0.35) - 0.0085
        return smax(smax(plan, depth, 0.008), length(x, z) - R + 0.004, 0.004)

    arms = solid('arms', spokes, (-0.19, -0.03, -0.19), (0.19, 0.03, 0.06), 0.0055, 800, uv=A.flat('silver'))

    def hub(x, y, z):
        plan = rect(x, z + 0.004, 0.158 + 0.25 * np.clip(z, -0.07, 0.06), 0.112, 0.040)
        return smax(plan, np.abs(y - 0.004) - 0.024, 0.02)

    low = solid('hub', lambda x, y, z: hub(x, y, z) - 0.006 + 0.03 * np.maximum(y - 0.0, 0) * 3, (-0.12, -0.03, -0.08), (0.12, 0.03, 0.08), 0.006, 420, 'plastic', colour=DARK)
    pads = []
    for s in (-1, 1):
        pads.append(box('pad', (s * 0.104, 0.007, 0.007), (0.040, 0.012, 0.030), 0.005, uv=A.flat('gloss')))
        for k in (-1, 0, 1):
            pads.append(box('b', (s * 0.104 + k * 0.012, 0.0135, 0.007), (0.009, 0.003, 0.018), 0.001, uv=A.flat('charcoal')))
    wheel = join('wheel', ring, arms, low, *pads)
    pad = solid('horn', lambda x, y, z: smax(hub(x, y - 0.009, z) + 0.004, -0.004 - y, 0.004), (-0.12, -0.02, -0.08), (0.12, 0.05, 0.08), 0.0055, 620, 'plastic', colour=SOFT)
    badge = lathe('badge', [(0.030, 0.0185), (0.0385, 0.0185), (0.040, 0.0170), (0.040, 0)], 28, uv=A.facing('emblem', (0, 0, 0), 0.036, 0.036, LEFT, UP, 'silver'), axis='Y')
    horns = [plate('h', (s * 0.052, 0.0372, -0.010), 0.020, 0.020, A.rect('hornIcon'), LEFT, UP) for s in (-1, 1)]
    horn = join('horn', pad, badge, *horns)
    for ob in (wheel, horn):
        place(ob, WHEEL, (RAKE, 0, 0))
    return wheel, horn


def column():
    """Shroud and the two stalks. Returns {name: object or (object, pivot)}."""
    a = math.radians(RAKE)

    def shroud(x, y, z):
        dx, dy, dz = x - WHEEL[0], y - WHEEL[1], z - WHEEL[2]
        w = dy * math.cos(a) + dz * math.sin(a)
        u = -dy * math.sin(a) + dz * math.cos(a)
        return smax(rect(dx, u + 0.018, 0.135, 0.125, 0.04), np.abs(w + 0.155) - 0.115, 0.02)

    out = {'shroud': solid('shroud', shroud, (-0.46, -0.68, 0.70), (-0.28, -0.32, 1.0), 0.009, 700, 'plastic', colour=DARK)}
    for key, s, art in (('indicator-stalk', 1, 'stalkLeft'), ('wiper-stalk', -1, 'stalkRight')):
        base = np.array(tilted((s * 0.060, -0.066, 0.012)))
        tip = np.array(tilted((s * 0.205, -0.050, 0.030)))
        d = tip - base

        def stem(x, y, z):
            t = np.clip(((x - base[0]) * d[0] + (y - base[1]) * d[1] + (z - base[2]) * d[2]) / (d @ d), 0, 1)
            r = 0.0085 + 0.0035 * ramp(t, 0.32, 0.50)
            q = length(x - base[0] - t * d[0], (y - base[1] - t * d[1]) * 1.15, z - base[2] - t * d[2]) - r
            return q + 0.0016 * bump(t, 0.80, 0.012) + 0.0016 * bump(t, 0.36, 0.010)

        lo, hi = np.minimum(base, tip) - 0.02, np.maximum(base, tip) + 0.02
        stalk = solid('stalk', stem, lo, hi, 0.0042, 460, uv=A.flat('satin'))
        mid = base + d * 0.60
        print_ = plate('print', mid + np.array([0, 0.0118 * math.cos(0.25), 0.0118 * 0.25]), 0.062, 0.0155, A.rect(art), tuple(np.array(LEFT) * 1.0), UP)
        out[f'part__{key}'] = (join(key, stalk, print_), tuple(base))
    # ignition lock and key, on the right of the column
    at = np.array(tilted((-0.082, -0.120, -0.030)))
    ring = lathe('lock', [(-0.03, 0.021), (0.006, 0.021), (0.008, 0.019), (0.008, 0)], 28, uv=A.facing('ignition', (0, 0, 0), 0.042, 0.042, LEFT, UP, 'satin'), axis='Y')
    out['lock'] = place(ring, at)
    blade = box('blade', (0, 0.018, 0), (0.0028, 0.030, 0.009), 0.0005, uv=A.flat('steel'))
    head = solid('head', lambda x, y, z: smax(length((y - 0.050) / 1.25, z) - 0.019, np.abs(x) - 0.006, 0.006), (-0.012, 0.02, -0.025), (0.012, 0.08, 0.025), 0.004, 260, uv=A.flat('satin'))
    ring2 = lathe('ring', [(-0.001, 0.0125), (0.001, 0.0125), (0.001, 0.0105), (-0.001, 0.0105), (-0.001, 0.0125)], 18, uv=A.flat('chrome'), at=(0, 0.078, -0.004))
    out['part__ignition'] = (place(join('key', blade, head, ring2), at + np.array([0, 0.006, 0])), tuple(at))
    return out


# ------------------------------------------------------------------ pedals and floor


def pedals():
    """Clutch, brake, accelerator from left to right. Returns {name: (object, hinge)}."""
    out = {}
    for key, x, w, h, z in (('clutch', -0.245, 0.062, 0.056, 0.375), ('brake-pedal', -0.365, 0.076, 0.056, 0.385), ('accelerator', -0.485, 0.050, 0.150, 0.350)):
        y, lean = -0.790, 32
        pad = box('pad', (0, 0, 0), (w, 0.011, h), 0.004, uv=A.flat('silver'))
        parts = [pad]
        ribs = 3 if h < 0.1 else 7
        for k in range(ribs):
            parts.append(box('rib', (0, 0.0062, (k - (ribs - 1) / 2) * (h / (ribs + 0.6))), (w * 0.80, 0.005, 0.0075), 0.002, uv=A.flat('rubber')))
        pad = place(join('pad', *parts), (x, y, z), (lean, 0, 0))
        top = (x, -0.90, 0.66)
        if key == 'accelerator':
            arm = tube('arm', [(x, y - 0.012, z + 0.05), (x, y - 0.050, z + 0.13), (x, -0.88, 0.56), top], 0.0075, 6, uv=A.flat('satin'), per=3)
        else:
            arm = tube('arm', [(x, y - 0.006, z), (x, y - 0.045, z + 0.04), (x, -0.865, 0.52), top], 0.0095, 6, uv=A.flat('gunmetal'), per=3, oval=(0.65, 1.3, (0, 1, 0)))
        out[f'part__{key}'] = (join(key, pad, arm), top)
    return out


def floor():
    """Carpeted tub, footrest, mats, sills, bulkhead and load floor."""

    def tub(x, y, z):
        """Height field: floor, tunnel, bulkhead, seat box, boot floor."""
        ax = np.abs(x)
        base = 0.245 + 0.50 * ramp(y, -0.80, -1.02) ** 1.2 + 0.06 * ramp(y, 0.70, 0.86) + 0.25 * ramp(y, 1.26, 1.32)
        base = smax(base, 0.40 - 1.2 * np.maximum(ax - 0.07, 0), 0.05)
        wheel = 0.80 - 0.9 * np.maximum(np.abs(y - S.REAR_AXLE) - 0.20, 0) - 6 * np.maximum(0.60 - ax, 0)
        front = 0.74 - 0.9 * np.maximum(np.abs(y - S.FRONT_AXLE) - 0.22, 0) - 6 * np.maximum(0.60 - ax, 0)
        return z - smax(smax(base, wheel, 0.05), front, 0.05)

    ys, xs = np.linspace(-1.0, 1.86, 66), np.linspace(-0.715, 0.715, 34)
    a, b = np.meshgrid(xs, ys, indexing='ij')
    z = -tub(a, b, 0.0)
    v = np.stack([a.ravel(), b.ravel(), z.ravel()], 1)
    f = lambda x, y, z: tub(x, y, z)
    g = normals(f, v, 2e-3)
    m = len(ys)
    i = (np.arange(len(xs) - 1)[:, None] * m + np.arange(m - 1)).ravel()
    t = np.concatenate([np.stack([i, i + m, i + m + 1], 1), np.stack([i, i + m + 1, i + 1], 1)])
    mesh = thin(Tri(v, t), 1500)
    mesh.v[:, 2] = -tub(mesh.v[:, 0], mesh.v[:, 1], 0.0)
    carpet = obj('carpet', mesh, normals(f, mesh.v, 2e-3), 'felt', colour=CARPET)
    parts = [carpet]
    for s in (-1, 1):
        parts.append(solid('mat', lambda x, y, z: smax(rect(x - s * 0.375, y + 0.40, 0.38, 0.56, 0.05), np.abs(z - 0.252) - 0.006, 0.004), (s * 0.40 - 0.24, -0.75, 0.23), (s * 0.40 + 0.24, -0.08, 0.27), 0.012, 160, 'felt', colour=(0.200, 0.200, 0.210, 1)))
    rest = box('rest', (-0.135, -0.77, 0.345), (0.055, 0.014, 0.19), 0.004, 'plastic', colour=DARK, turn=(38, 0, 0))
    sills = []
    for s in (-1, 1):
        sills.append(box('sill', (s * 0.733, 0.21, 0.275), (0.080, 1.98, 0.115), 0.012, 'plastic', colour=DARK))
        sills.append(box('kick', (s * 0.735, 0.21, 0.335), (0.060, 1.60, 0.006), 0.002, uv=A.flat('silver')))
    under = box('under', (0, 0.0, 0.196), (1.50, 2.0, 0.03), 0.0, uv=A.flat('liner'))
    under2 = box('under', (0, 1.42, 0.31), (1.18, 1.0, 0.04), 0.0, uv=A.flat('liner'))
    for s in (-1, 1):  # ahead of the doors, and the back of the rear seats
        parts.append(box('side', (s * 0.735, -0.745, 0.560), (0.012, 0.200, 0.640), 0, 'felt', colour=CARPET))
    parts.append(box('seat-back', (0, 1.425, 0.650), (1.28, 0.008, 0.560), 0, 'felt', colour=CARPET, turn=(-21, 0, 0)))
    # closes the gap between the dashboard and the foot of the windscreen, or the engine shows
    parts.append(solid('cowl', lambda x, y, z: smax(rbox(x, y + 0.965, z - 0.92, (1.40, 0.05, 0.20), 0.004), S.skin(x, y, z) + 0.034, 0.004), (-0.72, -1.01, 0.80), (0.72, -0.92, 1.04), 0.012, 420, 'plastic', colour=DARK))
    wall = box('bulkhead', (0, -0.982, 0.62), (1.18, 0.01, 0.50), 0, 'felt', colour=CARPET)
    return join('floor', *parts, rest, *sills, under, under2, wall)


# ------------------------------------------------------------------ seats


def seat_field(x, y, z, wide=0.0):
    """One front seat round x = 0; its backrest starts at y = 0.34."""
    ax = np.maximum(np.abs(x) - wide, 0)
    dip = ramp(ax, 0.120, 0.185)
    flute = lambda t: 0.0045 * np.abs(np.cos(t * math.pi / 0.075)) ** 6 * (1 - dip)
    ty = y - 0.09
    top = 0.482 + 0.030 * dip - 0.045 * (y - 0.1) + 0.012 * bump(y, -0.14, 0.08)
    cushion = smax(z - top + flute(y), 0.345 - z, 0.05)
    cushion = smax(cushion, np.abs(ty) - 0.262, 0.07)
    cushion = smax(cushion, ax - 0.258, 0.05)
    a = math.radians(17)
    dy, dz = y - 0.335, z - 0.40
    up, back = dz * math.cos(a) + dy * math.sin(a), dy * math.cos(a) - dz * math.sin(a)
    half = 0.252 - 0.045 * ramp(up, 0.30, 0.66)
    lumbar = 0.016 * bump(up, 0.20, 0.13)
    front = back + 0.040 + lumbar + 0.045 * dip * ramp(up, 0.66, 0.42) * ramp(up, -0.02, 0.10)
    rest = smax(-front + flute(up), back - 0.075 + 0.03 * ramp(up, 0.3, 0.66), 0.045)
    rest = smax(rest, ax - half, 0.045)
    rest = smax(rest, np.abs(up - 0.325) - 0.340, 0.06)
    return smin(cushion, rest, 0.020)


def seat_colour(wide=0.0):
    def f(v):
        ax = np.maximum(np.abs(v[:, 0]) - wide, 0)
        return np.where((ax < 0.148)[:, None], MID, SOFT)

    return f


def head_rest(x0, name, hidden=False):
    """Returns the cushion on its two chrome posts."""

    def f(x, y, z):
        dy, dz = y - 0.545, z - 1.145
        a = math.radians(9)
        u, w = dz * math.cos(a) + dy * math.sin(a), dy * math.cos(a) - dz * math.sin(a)
        return smax(rect(x, u, 0.265 - 0.10 * np.maximum(u, 0), 0.175, 0.06), np.abs(w + 0.10 * x * x * 8) - 0.046, 0.05)

    pad = solid('pad', f, (-0.16, 0.44, 1.02), (0.16, 0.65, 1.27), 0.011, 480, 'fabric', colour=SOFT)
    posts = [tube('post', [(s * 0.062, 0.500, 0.98), (s * 0.062, 0.540, 1.09)], 0.0062, 8, uv=A.flat('chrome')) for s in (-1, 1)]
    return place(join(name, pad, *posts), (x0, 0, 0))


def front_seat(x0, name):
    body = solid('seat', seat_field, (-0.29, -0.24, 0.31), (0.29, 0.66, 1.10), 0.0125, 2600, 'fabric', col=seat_colour())
    trim = solid('trim', lambda x, y, z: smax(rect(y - 0.10, z - 0.335, 0.46, 0.075 + 0.05 * np.clip(y, 0, 0.3), 0.03), np.abs(np.abs(x) - 0.262) - 0.014, 0.01), (-0.29, -0.16, 0.28), (0.29, 0.36, 0.40), 0.011, 320, 'plastic', colour=DARK)
    rails = [box('rail', (s * 0.20, 0.10, 0.285), (0.035, 0.56, 0.035), 0.003, uv=A.flat('gunmetal')) for s in (-1, 1)]
    return place(join(name, body, trim, *rails), (x0, 0, 0))


def rear_seats():
    """Bench for three, as one piece."""

    def f(x, y, z):
        ax = np.abs(x)
        lobe = np.minimum(np.abs(ax - 0.33), ax + 0.12)
        dip = ramp(lobe, 0.135, 0.20)
        top = 0.470 + 0.022 * dip - 0.05 * (y - 1.0)
        cushion = smax(smax(z - top, 0.31 - z, 0.05), np.abs(y - 1.03) - 0.26, 0.07)
        a = math.radians(21)
        dy, dz = y - 1.255, z - 0.40
        up, back = dz * math.cos(a) + dy * math.sin(a), dy * math.cos(a) - dz * math.sin(a)
        rest = smax(-back - 0.040 - 0.020 * dip * ramp(up, 0.55, 0.40), back - 0.06, 0.045)
        rest = smax(rest, np.abs(up - 0.29) - 0.30, 0.05)
        g = smin(cushion, rest, 0.02)
        return smax(g, ax - 0.655, 0.05)

    colour = lambda v: np.where(((np.abs(np.abs(v[:, 0]) - 0.33) < 0.15))[:, None], MID, SOFT)
    bench = solid('bench', f, (-0.70, 0.72, 0.28), (0.70, 1.60, 1.02), 0.018, 2400, 'fabric', col=colour)
    rests = []
    for x0 in (-0.33, 0.33):
        rests.append(solid('hr', lambda x, y, z: smax(rect(x - x0, z - 1.045, 0.25, 0.145, 0.05), np.abs(y - 1.495 - 0.2 * (z - 1.0)) - 0.042, 0.045), (x0 - 0.15, 1.40, 0.95), (x0 + 0.15, 1.60, 1.14), 0.014, 240, 'fabric', colour=SOFT))
    return join('rear-seats', bench, *rests)


# ------------------------------------------------------------------ console


def console():
    """Returns {name: object or (object, pivot)}."""

    def body(x, y, z):
        ax = np.abs(x)
        top = 0.575 + 0.09 * ramp(y, -0.38, -0.56) - 0.015 * ramp(y, 0.0, 0.2) + 0.075 * ramp(y, 0.17, 0.21)
        half = 0.092 + 0.012 * ramp(y, -0.3, -0.55)
        f = smax(smax(z - top, ax - half, 0.03), np.maximum(-0.64 - y, y - 0.46), 0.03)
        f = smax(f, 0.25 - z, 0.01)
        tray = rbox(x, y + 0.405, z - 0.640, (0.135, 0.13, 0.15), 0.02)
        f = smax(f, -tray, 0.006)
        cups = np.minimum(length(x - 0.043, y + 0.075), length(x - 0.043, y - 0.010)) - 0.036
        f = smax(f, -np.maximum(cups, 0.515 - z), 0.005)
        return f

    colour = lambda v: np.where((v[:, 2] > 0.60)[:, None] & (v[:, 1] > 0.15)[:, None], SOFT, DARK)
    out = {'console': solid('console', body, (-0.13, -0.66, 0.24), (0.13, 0.48, 0.70), 0.0095, 2200, 'plastic', col=colour)}
    # gear stick: gaiter, stem and knob with the gate printed on top
    gx, gy, gz = 0.0, -0.235, 0.578
    plate_ = box('gate', (gx, gy, gz), (0.125, 0.150, 0.008), 0.003, uv=A.flat('gloss'))
    frame = tube('frame', [(gx + 0.052 * math.cos(t), gy + 0.062 * math.sin(t), gz + 0.005) for t in np.linspace(0, 2 * math.pi, 24)], 0.0045, 6, uv=A.flat('silver'), per=1, caps=False)
    out['gate'] = join('gate', plate_, frame)
    folds = [(0.004, 0.050), (0.014, 0.047), (0.021, 0.040), (0.029, 0.039), (0.036, 0.031), (0.044, 0.031), (0.052, 0.022), (0.066, 0.016), (0.075, 0.012)]
    gaiter = lathe('gaiter', folds, 24, 'plastic', colour=DARK, axis='Z', at=(gx, gy, gz), angle=70)
    stem = lathe('stem', [(0.06, 0.0075), (0.125, 0.0075)], 12, uv=A.flat('chrome'), axis='Z', at=(gx, gy, gz))
    knob = solid('knob', lambda x, y, z: smax(length((x - gx) / 1.0, (y - gy) / 1.12, (z - gz - 0.148) / 1.25) - 0.0265, z - gz - 0.172, 0.010), (gx - 0.04, gy - 0.04, gz + 0.10), (gx + 0.04, gy + 0.04, gz + 0.19), 0.0045, 520, 'plastic', colour=SOFT)
    collar = lathe('collar', [(0.117, 0.0135), (0.126, 0.0150), (0.130, 0.0135)], 20, uv=A.flat('silver'), axis='Z', at=(gx, gy, gz))
    top = lathe('top', [(0.1700, 0.0180), (0.1725, 0.0175), (0.1728, 0)], 24, uv=A.facing('gearGate', (gx, gy, 0), 0.034, 0.034, LEFT, (0, -1, 0), 'silver'), axis='Z', at=(gx, gy, gz))
    out['part__gear-stick'] = (join('gear', gaiter, stem, knob, collar, top), (gx, gy, gz))
    # handbrake, lying between the seats
    hx, hy, hz = -0.047, 0.160, 0.572
    lever = solid('lever', lambda x, y, z: smax(length((x - hx) * 1.1, z - hz - 0.016 - 0.10 * (hy - y)) - 0.0135 - 0.0030 * ramp(y, 0.06, -0.02), np.abs(y - hy + 0.105) - 0.105, 0.012), (hx - 0.03, hy - 0.24, hz - 0.02), (hx + 0.03, hy + 0.02, hz + 0.07), 0.005, 560, 'plastic', colour=SOFT)
    tip = lathe('tip', [(0, 0.0085), (0.012, 0.0085), (0.0145, 0.006), (0.0145, 0)], 16, uv=A.flat('chrome'), axis='Y')
    place(tip, (hx, hy - 0.209, hz + 0.0375), (0, 0, 180))
    cuff = box('cuff', (hx, hy - 0.010, hz + 0.004), (0.050, 0.085, 0.026), 0.008, 'plastic', colour=DARK)
    out['part__handbrake'] = (join('hb', lever, tip), (hx, hy, hz))
    out['cuff'] = cuff
    return out


# ------------------------------------------------------------------ doors, lining, belt, mirror


def skin_x(y, z):
    """How far out the skin is at (y, z)."""
    lo, hi = np.full(np.shape(y), 0.40), np.full(np.shape(y), 1.02)
    for _ in range(26):
        mid = 0.5 * (lo + hi)
        inside = S.skin(mid, y, z) < 0
        lo, hi = np.where(inside, mid, lo), np.where(inside, hi, mid)
    return lo


def door_trim(side, rear):
    """Inside of a door: soft top, cloth insert, armrest, pocket, speaker, handle."""
    outline = S.rear_door if rear else S.front_door
    y0, y1 = (0.40, 1.10) if rear else (-0.62, 0.24)
    if rear:
        ends = lambda y: ramp(y, 0.42, 0.50) * ramp(y, 1.02, 0.94)
    else:
        ends = lambda y: ramp(y, -0.46, -0.36) * ramp(y, 0.24, 0.14)

    def inwards(y, z):
        d = 0.070 + 0.022 * ramp(z, 0.90, 0.94) * ramp(z, 1.02, 0.95)
        d = d + 0.052 * smax(np.zeros_like(z), 1 - np.abs(z - 0.690) / 0.052, 0.35) * ends(y)  # armrest
        d = d + 0.045 * ramp(z, 0.47, 0.42) * ramp(z, 0.28, 0.33) * ends(y)  # pocket
        d = d - 0.012 * bump(z, 0.80, 0.055) * ends(y)
        return d - 0.052 * ramp(z, 0.99, 1.04)  # slim round the window

    ys, zs = np.arange(y0 - 0.20, y1 + 0.12, 0.022), np.arange(0.27, 1.40, 0.0165)
    a, b = np.meshgrid(ys, zs, indexing='ij')
    m = len(zs)
    i = (np.arange(len(ys) - 1)[:, None] * m + np.arange(m - 1)).ravel()
    t = np.concatenate([np.stack([i, i + m, i + m + 1], 1), np.stack([i, i + m + 1, i + 1], 1)])
    flat = Tri(np.stack([a.ravel() * 0, a.ravel(), b.ravel()], 1), t)
    flat = clip(flat, lambda x, y, z: outline(y, z), -0.010)
    if rear:
        glass = lambda y, z: np.maximum(np.maximum(S.daylight(y, z) + 0.012, 0.352 - 0.02 * (z - 1) - y), y - 1.075)
    else:
        glass = lambda y, z: np.maximum(np.maximum(S.daylight(y, z) + 0.012, y - 0.262 + 0.03 * (z - 1)), -0.545 - y)
    flat = clip(flat, lambda x, y, z: -np.maximum(glass(y, z), 0.985 - z), -0.002)

    def at(y, z):
        return skin_x(y, z) - inwards(y, z)

    flat.v[:, 0] = at(flat.v[:, 1], flat.v[:, 2])
    flat = thin(flat, 1300)
    y, z = flat.v[:, 1], flat.v[:, 2]
    x, h = at(y, z), 2e-3
    dy, dz = (at(y + h, z) - at(y - h, z)) / (2 * h), (at(y, z + h) - at(y, z - h)) / (2 * h)
    n = np.stack([-np.ones_like(x), dy, dz], 1)
    n /= np.linalg.norm(n, axis=1)[:, None]
    flat.v[:, 0] = x
    # triangles were built facing +X (y then z); the cabin is towards -X, before mirroring
    flat.t = flat.t[:, ::-1]
    # back to the door skin, never through it
    reach = lambda v: np.clip(skin_x(v[:, 1], v[:, 2]) - v[:, 0] - 0.005, 0.003, 0.050)
    mesh, n = fold(flat, n, reach, 0.004, 1, (1, 0, 0))
    colour = np.where((np.abs(mesh.v[:, 2] - 0.800) < 0.062)[:, None] & (ends(mesh.v[:, 1]) > 0.4)[:, None], MID, np.where((mesh.v[:, 2] > 0.75)[:, None], SOFT, DARK))
    if side < 0:
        mesh = Tri(mesh.v * (-1, 1, 1), mesh.t[:, ::-1])
        n = n * (-1, 1, 1)
    parts = [obj('trim', mesh, n, 'plastic', col=colour)]
    at1 = lambda y, z: float(at(np.array([y]), np.array([z]))[0])
    # handle in a chrome-rimmed cup, and a speaker
    hy, hz = (0.50, 0.835) if rear else (-0.40, 0.835)
    hx = at1(hy, hz)
    parts.append(box('cup', (side * (hx - 0.001), hy, hz), (0.006, 0.120, 0.046), 0.002, uv=A.flat('black')))
    parts.append(box('grip', (side * (hx - 0.012), hy + 0.008, hz), (0.008, 0.085, 0.017), 0.003, uv=A.flat('chrome')))
    sy, sz = (0.58, 0.545) if rear else (-0.545, 0.545)
    sx = at1(sy, sz)
    spk = lathe('spk', [(0, 0.066), (0.006, 0.066), (0.008, 0.062), (0.005, 0.058), (0.006, 0.0)], 32, uv=A.facing('honeycomb', (0, 0, 0), 0.12, 0.12, (0, 1, 0), (0, 0, 1), 'satin', 0.6), at=(0, 0, 0))
    parts.append(place(spk, (side * (sx - 0.001), sy, sz), (0, 0, 180 if side > 0 else 0)))
    return join('door-trim', *parts), at1


def window_switches(at1):
    """Driver's armrest: four window rockers, central locking and the mirror control."""
    y0, z = -0.190, 0.734
    x = -(at1(y0, 0.700) + 0.022)
    parts = [box('panel', (x, y0, z), (0.070, 0.215, 0.012), 0.004, uv=A.flat('gloss'))]
    up, across = (0, -1, 0), (-1, 0, 0)
    for dx in (-0.016, 0.016):
        for dy in (-0.028, 0.018):
            uv = A.facing('windowSwitch', (x + dx, y0 + dy, z), 0.026, 0.026, across, up, 'satin')
            parts.append(box('sw', (x + dx, y0 + dy, z + 0.009), (0.027, 0.036, 0.010), 0.003, uv=uv, turn=(4, 0, 0)))
    parts.append(box('lock', (x, y0 + 0.066, z + 0.008), (0.034, 0.026, 0.008), 0.002, uv=A.facing('lockSwitch', (x, y0 + 0.066, z), 0.024, 0.024, across, up, 'satin')))
    parts.append(lathe('mir', [(0, 0.013), (0.010, 0.012), (0.012, 0.009), (0.012, 0)], 20, uv=A.flat('satin'), axis='Z', at=(x, y0 - 0.078, z + 0.006)))
    return join('window-switch', *parts)


def lining():
    """Roof lining and the trim on the pillars and beside the boot: the skin, moved in."""
    m = nets(S.skin, (-0.98, -2.12, 0.10), (0.98, 2.12, 1.52), 0.024)
    m.v = project(S.skin, m.v, 6, 0.02)
    doors = lambda y, z: np.minimum(S.front_door(y, z), S.rear_door(y, z))
    wide = lambda x: np.abs(x) > 0.45
    holes = [
        lambda x, y, z: 0.42 - z,
        lambda x, y, z: -0.99 - y,
        lambda x, y, z: np.where(y < -0.55, 0.90 - z, -1.0),
        lambda x, y, z: -0.012 - np.where(wide(x), doors(y, z), 1.0),
        lambda x, y, z: -0.022 - np.where(wide(x), S.daylight(y, z), 1.0),
        lambda x, y, z: -0.006 - np.where((y < 0.1) & (z > 0.8), S.windscreen(x, np.maximum(z, 1.02)), 1.0),
        lambda x, y, z: np.where((y < -0.1) & (np.abs(x) < 0.60) & (z < 1.1), 1.0, -1.0),
        lambda x, y, z: 0.0 - np.where(y > 1.40, S.tailgate(x, z), 1.0),
        lambda x, y, z: y - 1.90,
        lambda x, y, z: np.where(wide(x), 0.425 - np.hypot(y - S.REAR_AXLE, z - S.WHEEL_R), -1.0),
    ]
    for hole in holes:
        m = clip(m, hole, 0, S.skin)
    m = thin(m, 3600)
    m.v = project(S.skin, m.v, 2, 0.006)
    n = normals(S.skin, m.v)
    # slim on the windscreen pillars: they hide the road
    pillar = lambda v: ramp(v[:, 1], 0.05, -0.10) * ramp(v[:, 2], 0.98, 1.05) * ramp(np.abs(v[:, 0]), 0.50, 0.56)
    m.v = m.v - n * (0.046 - 0.029 * pillar(m.v))[:, None]
    m.t = m.t[:, ::-1]
    m, n = fold(m, -n, lambda v: 0.030 - 0.022 * pillar(v), 0.004, 1)
    colour = np.where((m.v[:, 2] > 1.03)[:, None], PALE, SOFT)
    return obj('lining', m, n, 'felt', col=colour)


def gate_lining():
    """Inside of the tailgate."""
    m = nets(S.skin, (-0.7, 1.4, 0.5), (0.7, 2.12, 1.5), 0.024)
    m.v = project(S.skin, m.v, 6, 0.02)
    m = clip(m, lambda x, y, z: np.maximum(S.tailgate(x, z), 1.45 - y), -0.022, S.skin)
    m = clip(m, lambda x, y, z: -S.rear_glass(x, z), 0.020, S.skin)
    m = thin(m, 700)
    n = normals(S.skin, m.v)
    m.v = m.v - n * 0.040
    m.t = m.t[:, ::-1]
    m, n = fold(m, -n, 0.030, 0.004, 1)
    return obj('gate-lining', m, n, 'plastic', colour=(0.17, 0.17, 0.18, 1))


def seat_belt():
    """Webbing with two shapes: hanging by the pillar, and worn. Returns (object, worn offsets)."""
    ring = (-0.690, 0.395, 1.115)
    foot = (-0.690, 0.300, 0.330)
    rest = [ring, (-0.692, 0.380, 1.02), (-0.693, 0.365, 0.92), (-0.694, 0.350, 0.80), (-0.694, 0.340, 0.70), (-0.694, 0.330, 0.60), (-0.693, 0.320, 0.50), (-0.692, 0.310, 0.40), foot]
    worn = [ring, (-0.600, 0.330, 1.060), (-0.480, 0.232, 0.930), (-0.330, 0.165, 0.760), (-0.115, 0.150, 0.545), (-0.250, 0.075, 0.572), (-0.400, 0.062, 0.575), (-0.560, 0.150, 0.500), foot]
    face_rest = [(1, 0, 0)] * 9
    face_worn = [(1, 0, 0), (0.55, -0.6, 0.5), (0.1, -0.85, 0.45), (0.0, -0.85, 0.5), (0.0, -0.75, 0.65), (0, -0.4, 0.9), (0, -0.4, 0.9), (0.2, -0.3, 0.9), (1, 0, 0)]

    def strip(points, faces):
        from .kit import smooth_path

        p, up = smooth_path(points, 5), smooth_path(faces, 5)
        tang = np.gradient(p, axis=0)
        tang /= np.linalg.norm(tang, axis=1)[:, None]
        side = np.cross(up, tang)
        side /= np.linalg.norm(side, axis=1)[:, None]
        nn = np.cross(tang, side)
        v, n = [], []
        for w, h, sign in ((-1, 1, 1), (1, 1, 1), (1, -1, -1), (-1, -1, -1)):
            v.append(p + side * w * 0.0235 + nn * h * 0.0008)
            n.append(nn * sign)
        return np.concatenate(v), np.concatenate(n), len(p)

    v, n, k = strip(rest, face_rest)
    w, wn, _ = strip(worn, face_worn)
    i = np.arange(k - 1)
    t = []
    for a, b in ((0, 1), (2, 3)):
        q = (a * k + i, b * k + i, b * k + i + 1, a * k + i + 1)
        t += [np.stack([q[0], q[1], q[2]], 1), np.stack([q[0], q[2], q[3]], 1)]
    along = np.tile(np.linspace(0, 1.5, k), 4)
    across = np.repeat([0, 0.0235 * 2, 0.0235 * 2, 0], k)
    belt = obj('belt', Tri(v, np.concatenate(t)), n, 'fabric', np.stack([across, along], 1) * 22, colour=(0.055, 0.055, 0.06, 1))
    belt.shape_key_add(name='rest')
    key = belt.shape_key_add(name='worn')
    # welding never happened, so vertex order is still ours
    for i, p in enumerate(w):
        key.data[i].co = p
    return belt, (np.array(rest[4]), np.array(worn[4]))


def belt_tongue(at):
    tongue = box('t', (0, 0, -0.030), (0.004, 0.026, 0.034), 0.001, uv=A.flat('chrome'))
    grip = box('g', (0, 0, 0), (0.013, 0.056, 0.032), 0.004, uv=A.flat('satin'))
    return place(join('tongue', tongue, grip), at)


def belt_fixings():
    loop = box('loop', (-0.704, 0.395, 1.120), (0.020, 0.074, 0.050), 0.008, uv=A.flat('satin'))
    parts = [loop]
    for s in (-1, 1):
        stem = tube('stem', [(s * 0.128, 0.25, 0.40), (s * 0.120, 0.215, 0.475)], 0.0085, 6, uv=A.flat('satin'))
        buckle = box('buckle', (s * 0.115, 0.190, 0.515), (0.028, 0.042, 0.070), 0.006, uv=A.flat('satin'), turn=(18, 0, 0))
        press = box('press', (s * 0.115, 0.178, 0.5465), (0.020, 0.026, 0.012), 0.003, uv=A.flat('red'), turn=(18, 0, 0))
        parts += [stem, buckle, press]
    # passenger's belt hangs still
    parts.append(tube('belt', [(0.690, 0.395, 1.115), (0.693, 0.36, 0.90), (0.693, 0.33, 0.6), (0.690, 0.300, 0.33)], 0.01, uv=A.flat('belt'), flat=(0.047, 0.002, (1, 0, 0))))
    parts.append(box('loop', (0.704, 0.395, 1.120), (0.020, 0.074, 0.050), 0.008, uv=A.flat('satin')))
    return join('belt-fixings', *parts)


def rear_view_mirror():
    at = np.array([0.0, -0.375, 1.292])

    def shell(x, y, z):
        plan = rect(x, z, 0.248 - 0.12 * np.abs(z), 0.068, 0.026)
        return smax(smax(plan, -y - 0.030 + 0.6 * x * x, 0.022), y - 0.006, 0.003)

    body = solid('m', shell, (-0.14, -0.045, -0.045), (0.14, 0.02, 0.045), 0.0065, 460, uv=A.flat('satin'))
    ring = []
    for a in np.linspace(0, 2 * math.pi, 41)[:-1]:
        c, s = math.cos(a), math.sin(a)
        ring.append((math.copysign(abs(c) ** 0.45, c) * 0.1165, 0.0068, math.copysign(abs(s) ** 0.55, s) * 0.0285))
    v = np.array([(0, 0.0068, 0)] + ring)
    t = np.array([(0, (k + 1) % 40 + 1, k + 1) for k in range(40)])
    glass = obj('g', Tri(v, t), np.tile((0, 1.0, 0), (41, 1)), 'mirror', A.flat('mirror'))
    head = place(join('m', body, glass), at, (-6, 0, 9))
    stem = tube('stem', [at + (0, -0.028, 0.010), at + (0, -0.045, 0.045), at + (0, -0.040, 0.075)], 0.009, 8, uv=A.flat('satin'))
    pod = box('pod', at + (0, -0.050, 0.062), (0.080, 0.080, 0.040), 0.012, uv=A.flat('satin'), turn=(-28, 0, 0))
    return join('mirror', head, stem, pod)


def roof_fittings():
    parts = []
    for s in (-1, 1):
        parts.append(box('visor', (s * 0.33, -0.135, 1.352), (0.38, 0.150, 0.014), 0.006, 'felt', colour=PALE, turn=(11, 0, 0)))
        for y in (0.12, 0.80):
            if s < 0 and y < 0.5:
                continue
            p = [(s * 0.560, y - 0.085, 1.345), (s * 0.535, y - 0.070, 1.318), (s * 0.533, y, 1.312), (s * 0.535, y + 0.070, 1.318), (s * 0.560, y + 0.085, 1.345)]
            parts.append(tube('grab', p, 0.0085, 6, uv=A.flat('light'), per=2))
    parts.append(box('lamp', (0, -0.10, 1.385), (0.13, 0.10, 0.018), 0.006, uv=A.flat('light'), turn=(7, 0, 0)))
    return join('roof-fittings', *parts)


def bonnet_release():
    """Lever low on the right of the driver's footwell."""
    x, y, z = -0.655, -0.600, 0.530
    base = box('base', (x - 0.012, y, z), (0.020, 0.105, 0.085), 0.006, 'plastic', colour=DARK)
    ob = box('lever', (0, 0, 0), (0.024, 0.078, 0.056), 0.006, uv=A.facing('bonnetRelease', (0, 0, 0), 0.046, 0.046, LEFT, UP, 'charcoal', 0.6))
    side = plate('icon', (0.0123, 0, 0), 0.046, 0.046, A.rect('bonnetRelease'), (0, 1, 0), UP)
    return place(join('release', ob, side), (x + 0.010, y + 0.010, z)), base


def parcel_shelf():
    return box('shelf', (0, 1.66, 0.965), (1.12, 0.36, 0.018), 0.006, 'felt', colour=CARPET, turn=(2, 0, 0))
