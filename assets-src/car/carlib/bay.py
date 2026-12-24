"""Under the bonnet: a small transverse petrol engine and the things a driver has to check.

Looking in from the front, the driver's side (-X) is on the left.
"""

import math

import numpy as np

from . import atlas as A
from . import shape as S
from .kit import box, disc, join, lathe, length, obj, place, plate, ramp, rbox, rect, smax, smin, solid, tube

BLACK = (0.018, 0.018, 0.019, 1)
GREYISH = (0.055, 0.056, 0.058, 1)
METAL = (0.52, 0.52, 0.51, 1)
IRON = (0.16, 0.155, 0.15, 1)
WHITEISH = (0.62, 0.60, 0.52, 1)
FRONT, UP = (1, 0, 0), (0, 0, 1)  # drawing directions of things that face the front (-Y)
FLAT_U, FLAT_V = (1, 0, 0), (0, 1, 0)  # lying flat, read from in front of the car


def lid_label(art, at, w, h):
    """A sticker lying face up, the right way up for someone standing at the bumper."""
    return plate('label', at, w, h, A.rect(art), FLAT_U, FLAT_V)


def cap(art, r, h, ridges=18, finish='satin'):
    """Screw cap with a printed top, axis up, foot at the origin."""

    def f(x, y, z):
        a = np.arctan2(y, x)
        q = length(x, y) - r + 0.0011 * (1 + np.cos(a * ridges)) * ramp(z, h * 0.96, h * 0.75)
        return smax(q, np.abs(z - h / 2) - h / 2, 0.0035)

    body = solid('cap', f, (-r * 1.2, -r * 1.2, -0.006), (r * 1.2, r * 1.2, h * 1.25), max(r / 9, 0.0032), 420, uv=A.flat(finish))
    top = lathe('top', [(h + 0.0004, r * 0.84), (h + 0.0006, 0)], 28, uv=A.facing(art, (0, 0, 0), r * 1.7, r * 1.7, FLAT_U, FLAT_V, finish), axis='Z')
    return join('cap', body, top)


def walls():
    """Bulkhead, inner wings with strut towers, slam panel, radiator and undertray."""
    parts = []

    def wing(x, y, z):
        ax = np.abs(x)
        inner = 0.625 - 0.02 * ramp(y, -1.6, -1.8)
        f = smax(np.abs(ax - inner - 0.02) - 0.02, z - 0.845 - 0.03 * ramp(y, -1.7, -1.1), 0.01)
        ledge = rbox(ax - 0.665, y + 1.36, z - 0.830 - 0.055 * (y + 1.36), (0.085, 0.86, 0.022), 0.008)
        tower = smax(length(ax - 0.555, y - S.FRONT_AXLE) - 0.098, z - 0.812, 0.018)
        tower = smax(tower, ax - 0.64, 0.01)
        f = smin(smin(f, ledge, 0.015), tower, 0.025)
        f = smax(f, S.skin(x, y, z) + 0.030, 0.006)
        f = np.maximum(f, np.minimum(0.384 - S.axle_r(y, z), ax - 0.592))  # stay out of the wheel arch
        return smax(f, np.maximum(np.maximum(-1.80 - y, y + 0.985), 0.40 - z), 0.01)

    for s in (-1, 1):
        lo = (0.44, -1.83, 0.39) if s > 0 else (-0.73, -1.83, 0.39)
        hi = (0.73, -0.96, 0.93) if s > 0 else (-0.44, -0.96, 0.93)
        parts.append(solid('wing', wing, lo, hi, 0.0135, 1150, 'paint'))
        # strut top: plate, rubber and three nuts
        at = (s * 0.555, S.FRONT_AXLE, 0.812)
        parts.append(lathe('strut', [(0, 0.062), (0.005, 0.062), (0.007, 0.058), (0.007, 0.030), (0.020, 0.026), (0.022, 0.012), (0.034, 0.010), (0.034, 0)], 24, uv=A.flat('satin'), axis='Z', at=at))
        for k in range(3):
            a = 2 * math.pi * k / 3 + 0.5
            parts.append(lathe('nut', [(0, 0.0085), (0.012, 0.0085), (0.012, 0.004), (0.018, 0.004), (0.018, 0)], 6, uv=A.flat('steel'), axis='Z', at=(at[0] + 0.047 * math.cos(a), at[1] + 0.047 * math.sin(a), at[2] + 0.004)))
    # bulkhead with felt insulation, and the scuttle shelf over it
    parts.append(box('bulkhead', (0, -1.000, 0.640), (1.18, 0.03, 0.56), 0.006, 'paint'))
    parts.append(solid('felt', lambda x, y, z: smax(rect(x, z - 0.665, 1.02, 0.34, 0.05), np.abs(y + 1.030 + 0.006 * np.cos(x * 38) * np.cos(z * 38)) - 0.014, 0.012), (-0.54, -1.06, 0.48), (0.54, -1.0, 0.85), 0.017, 620, 'plastic', colour=(0.05, 0.05, 0.052, 1)))
    parts.append(solid('shelf', lambda x, y, z: smax(rbox(x, y + 1.035, z - 0.888, (1.18, 0.07, 0.016), 0.004), S.skin(x, y, z) + 0.032, 0.004), (-0.61, -1.08, 0.80), (0.61, -0.99, 0.91), 0.008, 300, 'plastic', colour=BLACK))
    parts.append(tube('seal', [(-0.56, -1.085, 0.868), (-0.3, -1.095, 0.893), (0, -1.100, 0.900), (0.3, -1.095, 0.893), (0.56, -1.085, 0.868)], 0.009, 8, uv=A.flat('seal'), per=3))
    # slam panel across the front, with the latch, over radiator and fan
    parts.append(solid('slam', lambda x, y, z: smax(smax(np.abs(y + 1.800 - 0.10 * x * x) - 0.052, np.abs(z - 0.752 + 0.05 * x * x) - 0.014 - 0.006 * ramp(np.abs(np.abs(x) - 0.22), 0.10, 0.08), 0.010), np.abs(x) - 0.62, 0.02), (-0.64, -1.88, 0.68), (0.64, -1.68, 0.79), 0.0125, 760, 'plastic', colour=BLACK))
    parts.append(box('latch', (0, -1.800, 0.773), (0.085, 0.060, 0.012), 0.003, uv=A.flat('steel')))
    parts.append(tube('hook', [(-0.018, -1.800, 0.778), (-0.018, -1.800, 0.800), (0.018, -1.800, 0.800), (0.018, -1.800, 0.778)], 0.004, 6, uv=A.flat('chrome'), per=2))
    parts.append(box('radiator', (0, -1.755, 0.520), (0.86, 0.035, 0.42), 0.004, uv=A.flat('gunmetal')))
    parts.append(box('tank', (0, -1.750, 0.722), (0.84, 0.050, 0.040), 0.010, 'plastic', colour=BLACK))
    parts.append(solid('shroud', lambda x, y, z: smax(smax(np.abs(y + 1.715) - 0.018, rect(x, z - 0.52, 0.74, 0.38, 0.05), 0.008), 0.155 - length(np.abs(x) - 0.185, z - 0.52), 0.006), (-0.40, -1.75, 0.31), (0.40, -1.68, 0.73), 0.014, 760, 'plastic', colour=BLACK))
    for s in (-1, 1):
        parts.append(lathe('motor', [(0, 0.042), (0.028, 0.040), (0.032, 0.03), (0.032, 0)], 18, uv=A.flat('satin'), axis='Y', at=(s * 0.185, -1.715, 0.52)))
        for k in range(7):
            a = 2 * math.pi * k / 7
            parts.append(box('fan', (s * 0.185 + 0.095 * math.cos(a), -1.712, 0.52 + 0.095 * math.sin(a)), (0.11, 0.004, 0.036), 0, uv=A.flat('satin'), turn=(24, -math.degrees(a), 0)))
    parts.append(box('tray', (0, -1.40, 0.262), (1.18, 0.82, 0.02), 0, uv=A.flat('liner')))
    return parts


# ------------------------------------------------------------------ engine

EX, EY = -0.03, -1.40  # middle of the engine


def engine():
    parts = []

    def block(x, y, z):
        u, v = x - EX, y - EY
        body = rbox(u, v, z - 0.50, (0.44, 0.27, 0.34), 0.03)
        head = rbox(u, v - 0.015, z - 0.705, (0.46, 0.25, 0.10), 0.02)
        ribs = 0.008 * np.maximum(np.cos(u * 2 * math.pi / 0.072), 0) ** 4 * ramp(z, 0.62, 0.58)
        bell = length((v + 0.0) / 1.0, z - 0.47) - 0.150
        box_ = smax(bell, np.abs(u - 0.315) - 0.115, 0.03)
        sump = rbox(u, v, z - 0.32, (0.36, 0.23, 0.10), 0.03)
        return smin(smin(smin(body - ribs, head, 0.012), box_, 0.02), sump, 0.02)

    parts.append(solid('block', block, (-0.30, -1.62, 0.26), (0.43, -1.20, 0.78), 0.0145, 2300, 'cast', colour=METAL))
    # rocker cover with bolts along its edge
    parts.append(solid('rocker', lambda x, y, z: smax(rect(x - EX, y - EY - 0.015, 0.45, 0.24, 0.035), np.abs(z - 0.775) - 0.030, 0.014), (-0.28, -1.54, 0.73), (0.22, -1.24, 0.82), 0.0125, 460, 'plastic', colour=BLACK))
    for u in np.linspace(-0.195, 0.195, 5):
        for v in (-0.128, 0.128):
            parts.append(lathe('bolt', [(0, 0.0085), (0.008, 0.0085), (0.008, 0)], 6, uv=A.flat('steel'), axis='Z', at=(EX + u, EY + 0.015 + v * 0.95, 0.798)))

    # acoustic cover with raised ribs
    def cover(x, y, z):
        u, v = x - EX - 0.03, y - EY - 0.045
        top = 0.834 - 0.35 * v * v - 0.12 * u * u + 0.0045 * ramp(np.abs(((u + 0.0275) % 0.055) - 0.0275), 0.013, 0.009) * ramp(np.abs(v - 0.012), 0.070, 0.060) * ramp(u, -0.07, -0.05)
        return smax(smax(rect(u, v, 0.345, 0.185, 0.035), z - top, 0.012), 0.790 - z, 0.004)

    parts.append(solid('cover', cover, (-0.20, -1.48, 0.78), (0.20, -1.24, 0.86), 0.0078, 1900, 'plastic', colour=GREYISH))
    parts.append(plate('badge', (EX - 0.080, EY + 0.045, 0.8332), 0.11, 0.0275, A.rect('engineBadge'), FLAT_U, FLAT_V))
    # coils and plug leads along the front of the head
    for k in range(4):
        u = EX - 0.11 + k * 0.085
        parts.append(box('coil', (u, EY - 0.075, 0.822), (0.034, 0.052, 0.034), 0.005, uv=A.flat('satin')))
        parts.append(tube('lead', [(u, EY - 0.100, 0.826), (u + 0.01, EY - 0.135, 0.822), (u + 0.05, EY - 0.150, 0.800)], 0.0045, 6, uv=A.flat('charcoal'), per=3))
    parts.append(tube('loom', [(-0.25, EY - 0.140, 0.775), (-0.10, EY - 0.152, 0.798), (0.10, EY - 0.152, 0.798), (0.25, EY - 0.120, 0.790), (0.34, EY - 0.02, 0.785)], 0.0095, 8, uv=A.flat('charcoal'), per=4))
    # exhaust manifold behind its pressed heat shield, facing the radiator
    parts.append(solid('shield', lambda x, y, z: smax(rect(x - EX, z - 0.655, 0.34, 0.145, 0.03), np.abs(y - EY + 0.172 - 0.8 * (z - 0.655) ** 2 + 0.003 * np.cos(x * 130)) - 0.0065, 0.005), (-0.23, -1.62, 0.56), (0.17, -1.53, 0.75), 0.0095, 520, 'cast', colour=(0.70, 0.70, 0.69, 1)))
    # belt drive on the driver's side: pulleys, belt, alternator
    px = EX - 0.262
    pulleys = [(EY + 0.01, 0.40, 0.072), (EY - 0.115, 0.625, 0.034), (EY + 0.10, 0.60, 0.045), (EY - 0.02, 0.555, 0.028)]
    for y, z, r in pulleys:
        parts.append(place(lathe('pulley', [(-0.016, r), (-0.012, r * 0.93), (0.012, r * 0.93), (0.016, r), (0.016, r * 0.8), (0.004, r * 0.7), (0.004, r * 0.25), (0.012, r * 0.22), (0.012, 0)], 26, uv=A.flat('steel')), (px, y, z), (0, 0, 180)))
    belt = [(EY + 0.082, 0.402), (EY + 0.143, 0.59), (EY + 0.10, 0.645), (EY + 0.02, 0.590), (EY - 0.03, 0.583), (EY - 0.09, 0.650), (EY - 0.140, 0.645), (EY - 0.062, 0.385), (EY + 0.01, 0.328), (EY + 0.082, 0.402)]
    parts.append(tube('belt', [(px, y, z) for y, z in belt], 0.01, uv=A.flat('rubber'), per=4, flat=(0.024, 0.005, (1, 0, 0)), caps=False))
    alt = lathe('alternator', [(-0.065, 0), (-0.065, 0.045), (-0.050, 0.062), (0.040, 0.062), (0.055, 0.045), (0.055, 0)], 22, 'cast', colour=METAL, at=(px + 0.085, EY - 0.135, 0.625))
    parts.append(alt)
    # inlet: air box, bellows, throttle body
    ax, ay = 0.375, -1.560
    parts.append(solid('airbox', lambda x, y, z: smin(rbox(x - ax, y - ay, z - 0.715, (0.235, 0.215, 0.13), 0.022), smax(rbox(x - ax, y - ay, z - 0.792, (0.225, 0.205, 0.055), 0.02) + 0.003 * np.maximum(np.cos((x - ax) * 2 * math.pi / 0.038), 0) ** 6, 0.0 * z - 1, 0.001), 0.003), (0.23, -1.70, 0.63), (0.51, -1.43, 0.84), 0.0098, 1100, 'plastic', colour=BLACK))
    parts.append(tube('seam', [(ax - 0.12, ay - 0.108, 0.772), (ax + 0.12, ay - 0.108, 0.772), (ax + 0.12, ay + 0.108, 0.772), (ax - 0.12, ay + 0.108, 0.772), (ax - 0.12, ay - 0.108, 0.772)], 0.005, 6, uv=A.flat('satin'), per=1))
    for dx in (-0.075, 0.075):
        parts.append(box('clip', (ax + dx, ay - 0.114, 0.772), (0.016, 0.006, 0.036), 0.001, uv=A.flat('steel')))
    hose = [(ax - 0.06, ay + 0.095, 0.800), (0.285, -1.385, 0.812), (0.262, -1.295, 0.800), (0.215, -1.235, 0.775)]
    parts.append(tube('inlet', hose, lambda t: 0.034 + 0.0035 * math.cos(t * 2 * math.pi * 11), 14, uv=A.flat('rubber'), per=16))
    for at in (0, 3):
        parts.append(tube('clamp', [np.array(hose[at]) + d for d in ((np.array(hose[1]) - hose[0]) * (0.05 if at == 0 else -0.0), (np.array(hose[1]) - hose[0]) * (0.13 if at == 0 else 0.10))], 0.0385, 16, uv=A.flat('steel'), per=1))
    # coolant hoses to the radiator
    parts.append(tube('top hose', [(-0.33, -1.735, 0.705), (-0.335, -1.660, 0.725), (-0.300, -1.575, 0.735), (-0.235, -1.500, 0.720), (-0.175, -1.46, 0.71)], 0.0195, 10, uv=A.flat('rubber'), per=5))
    parts.append(tube('heater', [(0.10, -1.265, 0.72), (0.12, -1.18, 0.755), (0.06, -1.10, 0.74), (0.05, -1.03, 0.70)], 0.012, 8, uv=A.flat('rubber'), per=4))
    parts.append(tube('heater2', [(0.15, -1.265, 0.70), (0.175, -1.17, 0.735), (0.12, -1.09, 0.72), (0.11, -1.03, 0.68)], 0.012, 8, uv=A.flat('rubber'), per=4))
    parts.append(tube('fuel', [(-0.24, -1.05, 0.74), (-0.22, -1.17, 0.79), (-0.15, -1.255, 0.795), (0.05, -1.262, 0.800)], 0.005, 6, uv=A.flat('charcoal'), per=4))
    return join('part__engine', *parts)


def oil_cap():
    ob = cap('oilCap', 0.0385, 0.026, 12, 'yellow')
    neck = lathe('neck', [(-0.03, 0.030), (0.001, 0.030)], 18, uv=A.flat('satin'), axis='Z')
    return place(join('part__engine-oil', ob, neck), (-0.205, -1.435, 0.806))


def dipstick():
    """Bright ring on a long blade; returns (object, origin)."""
    at = np.array([0.075, -1.575, 0.832])
    loop = [(0.0205 * math.cos(a), 0, 0.026 + 0.0235 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 22)]
    ring = tube('ring', loop, 0.0055, 8, uv=A.flat('orange'), per=1, caps=False)
    stem = lathe('stem', [(-0.022, 0.0075), (0.002, 0.0085), (0.006, 0.006), (0.006, 0)], 12, uv=A.flat('orange'), axis='Z')
    blade = box('blade', (0, 0, -0.19), (0.0055, 0.0018, 0.36), 0, uv=A.flat('steel'))
    marks = [box('mark', (0, -0.0011, z), (0.0058, 0.0006, 0.004), 0, uv=A.flat('black')) for z in (-0.310, -0.345)]
    oil = box('oil', (0, 0, -0.3525), (0.0060, 0.0024, 0.036), 0, uv=A.flat('copper'))
    ob = place(join('part__dipstick', ring, stem, blade, *marks, oil), at, (0, 0, 0))
    return ob, tuple(at)


def dipstick_tube():
    return tube('tube', [(0.075, -1.575, 0.806), (0.075, -1.572, 0.70), (0.070, -1.540, 0.55), (0.06, -1.50, 0.45)], 0.0060, 8, uv=A.flat('steel'), per=4)


def coolant():
    """Clear-white pressure tank, pink to the level mark, by the driver's side wing."""
    x0, y0, z0 = -0.475, -1.560, 0.735

    def f(x, y, z):
        u, v, w = x - x0, y - y0, z - z0
        body = rbox(u, v, w, (0.185, 0.190, 0.135), 0.045)
        neck = smax(length(u + 0.01, v + 0.01) - 0.030, np.abs(w - 0.065) - 0.035, 0.005)
        seam = 0.004 * ramp(np.abs(w - 0.012), 0.006, 0.003)
        return smin(body - seam, neck, 0.012)

    # the pink shows through the milky wall up to the line
    paint = lambda v: np.where((v[:, 2] < z0 + 0.006)[:, None], (0.80, 0.22, 0.36, 1), (0.80, 0.78, 0.70, 1))
    tank = solid('tank', f, (x0 - 0.11, y0 - 0.11, z0 - 0.08), (x0 + 0.11, y0 + 0.11, z0 + 0.11), 0.0082, 1300, 'plastic', col=paint)
    lid = place(cap('coolantCap', 0.0375, 0.030, 10, 'satin'), (x0 - 0.01, y0 - 0.01, z0 + 0.088))
    note = plate('note', (x0, y0 - 0.0985, z0 + 0.004), 0.120, 0.060, A.rect('coolantText'), FRONT, UP)
    hose = tube('hose', [(x0 + 0.085, y0 + 0.03, z0 - 0.03), (x0 + 0.13, y0 + 0.05, z0 - 0.02), (x0 + 0.19, y0 + 0.07, z0 - 0.03), (x0 + 0.24, y0 + 0.10, z0 - 0.045)], 0.010, 8, uv=A.flat('rubber'), per=4)
    return join('part__coolant-reservoir', tank, lid, note, hose)


def brake_fluid():
    """Small clear tank on the master cylinder, in front of the driver's pedals."""
    x0, y0, z0 = -0.375, -1.150, 0.800

    def f(x, y, z):
        u, v, w = x - x0, y - y0, z - z0
        body = rbox(u, v, w, (0.082, 0.125, 0.066), 0.016)
        neck = smax(length(u, v + 0.012) - 0.026, np.abs(w - 0.032) - 0.020, 0.004)
        return smin(body, neck, 0.008)

    level = lambda v: np.where((v[:, 2] < z0 + 0.010)[:, None], (0.62, 0.50, 0.20, 1), WHITEISH)
    tank = solid('tank', f, (x0 - 0.06, y0 - 0.08, z0 - 0.05), (x0 + 0.06, y0 + 0.08, z0 + 0.07), 0.006, 760, 'plastic', col=level)
    lid = place(cap('brakeCap', 0.0335, 0.024, 14, 'yellow'), (x0, y0 - 0.012, z0 + 0.050))
    note = plate('note', (x0, y0 - 0.0632, z0 - 0.002), 0.070, 0.035, A.rect('brakeText'), FRONT, UP)
    master = lathe('master', [(-0.10, 0), (-0.10, 0.017), (0.09, 0.017), (0.09, 0.024), (0.10, 0.024)], 16, uv=A.flat('cast'), axis='Y', at=(x0, y0 + 0.01, z0 - 0.050))
    servo = lathe('servo', [(0.0, 0.02), (0.004, 0.060), (0.020, 0.105), (0.046, 0.112), (0.050, 0.118), (0.056, 0.112), (0.085, 0.100), (0.10, 0.06)], 30, uv=A.flat('gloss'), axis='Y', at=(x0, y0 + 0.055, z0 - 0.055))
    pipes = [tube('pipe', [(x0 + 0.018, y0 + d, z0 - 0.052), (x0 + 0.06, y0 + d, z0 - 0.06), (x0 + 0.10, y0 + d + 0.05, z0 - 0.10), (x0 + 0.12, y0 + 0.08, z0 - 0.2)], 0.003, 6, uv=A.flat('steel'), per=4) for d in (-0.05, 0.0)]
    return join('part__brake-fluid', tank, lid, note, master, servo, *pipes)


def washer_fluid():
    """Filler neck with a blue lid, in the corner by the passenger's headlight."""
    at = (0.545, -1.690, 0.780)
    neck = solid('neck', lambda x, y, z: smin(length(x - at[0], y - at[1]) - 0.026 - 0.010 * ramp(z, at[2] - 0.03, at[2] - 0.002), rbox(x - at[0] + 0.01, y - at[1] - 0.02, z - 0.60, (0.10, 0.13, 0.20), 0.03), 0.02) + np.maximum(z - at[2], 0), (0.46, -1.78, 0.48), (0.63, -1.58, 0.79), 0.0105, 620, 'plastic', colour=(0.42, 0.52, 0.62, 1))
    lid = place(cap('washerCap', 0.0420, 0.017, 8, 'blue'), at)
    tab = box('tab', (at[0], at[1] - 0.047, at[2] + 0.0085), (0.026, 0.018, 0.007), 0.002, uv=A.flat('blue'))
    return join('part__washer-fluid', neck, lid, tab)


def battery():
    x, y, z = 0.420, -1.262, 0.690
    w, d, h = 0.200, 0.250, 0.180
    x = 0.385
    case = box('case', (x, y, z), (w, d, h), 0.006, uv=A.flat('satin'))
    lid = box('lid', (x, y, z + h / 2 - 0.008), (w + 0.006, d + 0.006, 0.030), 0.005, uv=A.flat('black'))
    top = lid_label('battery', (x, y - 0.012, z + h / 2 + 0.0076), 0.180, 0.120)
    front = plate('front', (x, y - d / 2 - 0.0008, z - 0.012), 0.180, 0.120, A.rect('battery'), FRONT, UP)
    parts = [case, lid, top, front]
    ty, tz = y + 0.088, z + h / 2 + 0.006
    for dx, finish in ((-0.066, 'red'), (0.066, 'black')):
        parts.append(lathe('post', [(0, 0.0095), (0.020, 0.0085), (0.020, 0)], 14, uv=A.flat('silver'), axis='Z', at=(x + dx, ty, tz)))
        parts.append(solid('clamp', lambda a, b, c: smax(smin(length(a - x - dx, b - ty) - 0.0165, rect(a - x - dx, b - ty - 0.022, 0.018, 0.030, 0.004), 0.004), np.abs(c - tz - 0.010) - 0.007, 0.003), (x + dx - 0.025, ty - 0.025, tz - 0.002), (x + dx + 0.025, ty + 0.045, tz + 0.022), 0.0036, 240, uv=A.flat('steel')))
    parts.append(box('boot', (x - 0.066, ty + 0.006, tz + 0.021), (0.040, 0.052, 0.018), 0.006, uv=A.flat('red')))
    parts.append(tube('plus', [(x - 0.066, ty + 0.030, tz + 0.012), (x - 0.075, ty + 0.055, tz + 0.012), (x - 0.120, ty + 0.055, tz - 0.01), (x - 0.18, ty + 0.02, tz - 0.06), (x - 0.20, ty - 0.05, tz - 0.12)], 0.0075, 8, uv=A.flat('red'), per=5))
    parts.append(tube('minus', [(x + 0.066, ty + 0.034, tz + 0.010), (x + 0.075, ty + 0.055, tz + 0.006), (x + 0.115, ty + 0.05, tz - 0.03), (x + 0.125, ty, tz - 0.1)], 0.0075, 8, uv=A.flat('rubber'), per=5))
    parts.append(box('strap', (x, y - 0.075, z + h / 2 + 0.010), (w + 0.03, 0.016, 0.006), 0.001, uv=A.flat('steel')))
    parts.append(box('tray', (x, y, z - h / 2 - 0.006), (w + 0.03, d + 0.03, 0.016), 0.004, uv=A.flat('black')))
    return join('part__battery', *parts)


def sundries():
    """Fuse box, engine computer, looms, bonnet stay: untappable, but a bay looks bare without."""
    parts = []
    fx, fy = -0.545, -1.360
    parts.append(solid('fuses', lambda x, y, z: rbox(x - fx, y - fy, z - 0.770, (0.095, 0.150, 0.085), 0.012) + 0.0022 * np.maximum(np.cos((y - fy) * 2 * math.pi / 0.03), 0) ** 6 * ramp(z, 0.79, 0.80), (fx - 0.06, fy - 0.09, 0.71), (fx + 0.06, fy + 0.09, 0.83), 0.0075, 520, 'plastic', colour=BLACK))
    parts.append(box('ecu', (0.13, -1.075, 0.80), (0.17, 0.045, 0.10), 0.006, uv=A.flat('cast')))
    for z in (0.775, 0.80, 0.825):
        parts.append(box('fin', (0.13, -1.100, z), (0.16, 0.008, 0.006), 0.001, uv=A.flat('cast')))
    parts.append(tube('loom', [(0.06, -1.10, 0.77), (-0.02, -1.13, 0.80), (-0.16, -1.12, 0.83), (-0.28, -1.09, 0.83), (-0.50, -1.10, 0.815), (-0.565, -1.24, 0.805)], 0.010, 8, uv=A.flat('charcoal'), per=5))
    parts.append(tube('loom2', [(-0.545, -1.44, 0.79), (-0.585, -1.55, 0.775), (-0.585, -1.68, 0.735), (-0.50, -1.735, 0.73)], 0.008, 8, uv=A.flat('charcoal'), per=5))
    parts.append(tube('cable', [(0.0, -1.79, 0.77), (-0.15, -1.745, 0.768), (-0.45, -1.74, 0.755), (-0.60, -1.66, 0.79), (-0.60, -1.2, 0.86), (-0.58, -1.05, 0.86)], 0.0032, 6, uv=A.flat('satin'), per=5))
    parts.append(dipstick_tube())
    # stay clipped along the slam panel
    parts.append(tube('stay', [(0.50, -1.765, 0.772), (0.20, -1.762, 0.780), (-0.36, -1.762, 0.776), (-0.40, -1.758, 0.770)], 0.0042, 6, uv=A.flat('steel'), per=4))
    return parts


def bonnet_inside():
    """Pressed frame and sound pad under the bonnet, moving with it."""
    from .body import on_skin
    from .kit import Tri, clip, nets, normals, project, thin

    m = nets(S.skin, (-0.78, -1.95, 0.70), (0.78, -0.90, 1.06), 0.02)
    m.v = project(S.skin, m.v, 6, 0.02)
    edge = lambda x, y, z: np.maximum(S.bonnet(x, y), 0.68 - z)
    m = clip(m, edge, -0.022, S.skin)

    # pressings stand further down between the ribs
    def drop(x, y):
        inner = ramp(S.bonnet(x, y), -0.055, -0.085)
        ribs = np.minimum(np.abs(np.abs(x) - 0.16 - 0.10 * (y + 1.5)), np.abs(y + 1.44) + 0.0)
        return 0.024 - 0.013 * inner * ramp(ribs, 0.020, 0.040)

    m = thin(m, 1500)
    m.v = project(S.skin, m.v, 2, 0.006)
    n0 = normals(S.skin, m.v)
    v = m.v - n0 * drop(m.v[:, 0], m.v[:, 1])[:, None]
    h = 3e-3
    gx = (drop(m.v[:, 0] + h, m.v[:, 1]) - drop(m.v[:, 0] - h, m.v[:, 1])) / (2 * h)
    gy = (drop(m.v[:, 0], m.v[:, 1] + h) - drop(m.v[:, 0], m.v[:, 1] - h)) / (2 * h)
    n = n0 + np.stack([gx, gy, 0 * gx], 1)
    n /= np.linalg.norm(n, axis=1)[:, None]
    frame = obj('frame', Tri(v, m.t[:, ::-1]), -n, 'paint')
    pad_mesh = clip(m, lambda x, y, z: smax(np.abs(x) - 0.50, np.abs(y + 1.36) - 0.30, 0.08), 0, S.skin)
    k = normals(S.skin, pad_mesh.v)
    quilt = 0.030 + 0.004 * np.cos(pad_mesh.v[:, 0] * 45) * np.cos(pad_mesh.v[:, 1] * 45)
    pad = obj('pad', Tri(pad_mesh.v - k * quilt[:, None], pad_mesh.t[:, ::-1]), -k, 'plastic', colour=(0.075, 0.075, 0.078, 1))
    p, _ = on_skin((0, -1.80, 1.3), (0, 0, -1), 0.8)
    striker = tube('striker', [p + (-0.02, 0, -0.02), p + (-0.02, 0, -0.055), p + (0.02, 0, -0.055), p + (0.02, 0, -0.02)], 0.004, 6, uv=A.flat('steel'), per=2)
    return join('bonnet-inside', frame, pad, striker)
