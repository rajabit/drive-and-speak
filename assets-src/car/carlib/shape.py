"""The outside of the car as one function: `skin(x, y, z)` is 0 on the surface, negative inside.

Blender space in metres: the nose points to -Y, up is +Z, the ground is z = 0, the driver sits at
-X. The curves below are the car's design; change them here and every panel follows.
"""

import numpy as np

from .kit import Curve, bump, length, polygon, ramp, smax, smin, smooth_loop, softplus

FRONT_AXLE, REAR_AXLE = -1.22, 1.34
WHEEL_R = 0.322
ARCH_R = 0.356
TRACK = 0.752  # centre of the tyre from the middle of the car

# Seen from the side
_edge_top = Curve((-2.0, 0.685), (-1.8, 0.765), (-1.4, 0.848), (-1.0, 0.905), (-0.5, 0.935), (0.2, 0.957), (0.9, 0.985), (1.5, 1.015), (1.95, 1.015))
_centre_top = Curve((-2.0, 0.745), (-1.88, 0.812), (-1.7, 0.870), (-1.4, 0.935), (-1.1, 0.985), (-0.9, 1.008), (0.3, 1.02), (1.95, 1.03))
_nose = Curve((0.14, -1.90), (0.24, -1.972), (0.34, -2.005), (0.46, -2.02), (0.58, -2.016), (0.70, -1.992), (0.81, -1.94))
_tail = Curve((0.14, 1.90), (0.26, 1.965), (0.4, 2.0), (0.52, 2.005), (0.6, 1.985), (0.7, 1.962), (0.86, 1.957), (0.96, 1.925))
_roof = Curve((-0.6, 1.36), (-0.25, 1.424), (0.15, 1.463), (0.55, 1.464), (1.0, 1.436), (1.4, 1.390), (1.75, 1.335))
_screen = Curve((0.9, -1.17), (1.0, -1.0), (1.2, -0.645), (1.38, -0.31), (1.5, -0.06))
_back = Curve((0.9, 1.935), (1.0, 1.892), (1.15, 1.815), (1.3, 1.722), (1.4, 1.65))
# Seen from above
_plan = Curve((-2.0, 0.80), (-1.6, 0.848), (-1.22, 0.866), (-0.6, 0.868), (0.0, 0.872), (0.8, 0.876), (1.34, 0.874), (1.7, 0.846), (2.0, 0.79))
_house = Curve((-1.0, 0.806), (-0.3, 0.822), (0.4, 0.822), (1.0, 0.805), (1.5, 0.762), (1.9, 0.70))


def shoulder_z(y):
    """The crease that runs from the headlight through the door handles to the tail light."""
    return 0.800 + 0.030 * (y + 1.2) - 0.025 * bump(y, 0.1, 1.0)


def axle_r(y, z):
    front = length(y - FRONT_AXLE, z - WHEEL_R)
    rear = length(y - REAR_AXLE, z - WHEEL_R)
    return np.minimum(front, rear)


def half_width(y, z):
    r = axle_r(y, z)
    near_arch = ramp(r, 0.80, 0.42)
    w = _plan(y)
    w = w - 0.40 * softplus(z - shoulder_z(y), 0.012)
    # hollow under the crease, and a lower crease that throws light upwards
    doors = ramp(y, -1.0, -0.55) * ramp(y, 1.25, 0.75)
    low = 0.435 + 0.03 * (y + 0.7)
    w = w - 0.020 * bump(z, 0.60, 0.10) * doors
    w = w - (0.42 * softplus(low - z, 0.012) - 0.20 * softplus(low - 0.10 - z, 0.03)) * doors * (1 - near_arch)
    w = w - 0.20 * softplus(0.40 - z, 0.03) * (1 - doors) * (1 - near_arch)
    # arches stand proud of the body, haunches swell over the rear wheels
    w = w + 0.014 * ramp(r, 0.46, 0.37)
    w = w + 0.012 * bump(y, 1.40, 0.35) * bump(z, 0.80, 0.12)
    return w


def skin(x, y, z):
    ax = np.abs(x)
    side = ax - half_width(y, z)
    across = np.minimum(ax / 0.82, 1.4)
    edge = _edge_top(y)
    top = edge + (_centre_top(y) - edge) * (1 - across**2.4)
    # two soft ribs along the bonnet
    top = top + 0.007 * ramp(ax, 0.50, 0.44) * ramp(y, -1.95, -1.6) * ramp(y, -0.9, -1.1)
    lid = z - top
    nose = (_nose(z) + 0.215 * (ax / 0.8) ** 2.5) - y
    tail = y - (_tail(z) - 0.15 * (ax / 0.8) ** 2.7)
    low = smax(side, lid, 0.055)
    low = smax(low, nose, 0.13)
    low = smax(low, tail, 0.13)
    low = smax(low, 0.15 - z, 0.06)

    up = z - 0.93
    glass = ax - (_house(y) - 0.36 * up - 0.30 * softplus(up, 0.02) ** 2)
    roof = z - (_roof(y) - 0.045 * (ax / 0.55) ** 2.2)
    screen = (_screen(z) + 0.15 * (ax / 0.7) ** 2.2 - y) / 2.05
    back = (y - _back(z) + 0.075 * (ax / 0.6) ** 2.4) / 1.17
    house = smax(glass, roof, 0.085)
    house = smax(house, screen, 0.075)
    house = smax(house, back, 0.07)
    house = smax(house, 0.84 - z, 0.02)  # the cabin's sides slope outwards going down: stop them inside the body
    return smin(low, house, 0.022)


# ------------------------------------------------------------------ outlines

DEG = 0.0131  # metres along a corner per degree round it


def nose_arc(x, y):
    return np.degrees(np.arctan2(np.abs(x), -(y + 1.25))) * DEG


def tail_arc(x, y):
    return np.degrees(np.arctan2(np.abs(x), y - 1.25)) * DEG


def _arc(points):
    return [(a * DEG, z) for a, z in points]


# window line (glass and its black frame), then the doors round it: (y, z)
daylight = polygon(
    [(-0.690, 0.955), (-0.460, 1.150), (-0.230, 1.293), (-0.06, 1.340), (0.30, 1.362), (0.70, 1.360),
     (1.05, 1.336), (1.33, 1.298), (1.415, 1.262), (1.50, 1.055), (1.42, 1.020), (0.9, 0.995), (0.1, 0.970)],
    0.018,
)  # fmt: skip
front_door = polygon(
    [(-0.690, 0.262), (-0.742, 0.40), (-0.752, 0.70), (-0.735, 0.93), (-0.490, 1.158), (-0.250, 1.315),
     (-0.07, 1.364), (0.290, 1.386), (0.312, 0.95), (0.322, 0.262)],
    0.022,
)  # fmt: skip
_rear_door = polygon(
    [(0.322, 0.262), (0.312, 0.95), (0.290, 1.386), (0.70, 1.384), (1.05, 1.360), (1.145, 1.343),
     (1.185, 1.05), (1.165, 0.86), (1.11, 0.66), (1.0, 0.262)],
    0.022,
)  # fmt: skip


def rear_door(y, z):
    return smax(_rear_door(y, z), 0.418 - length(y - REAR_AXLE, z - WHEEL_R), 0.02)


fuel_flap = polygon([(1.375, 0.765), (1.385, 0.905), (1.53, 0.905), (1.535, 0.765)], 0.03)
bonnet = polygon(smooth_loop(
    [(-0.60, -1.712), (-0.40, -1.845), (-0.20, -1.892), (0.0, -1.905), (0.20, -1.892), (0.40, -1.845),
     (0.60, -1.712), (0.680, -1.45), (0.725, -1.15), (0.735, -0.93), (0.45, -1.035), (0.0, -1.085),
     (-0.45, -1.035), (-0.735, -0.93), (-0.725, -1.15), (-0.680, -1.45)]),
    0.025,
)  # fmt: skip
tailgate = polygon(
    [(-0.505, 0.585), (0.505, 0.585), (0.545, 0.74), (0.565, 0.95), (0.560, 1.10), (0.475, 1.50),
     (-0.475, 1.50), (-0.560, 1.10), (-0.565, 0.95), (-0.545, 0.74)],
    0.03,
)  # fmt: skip
windscreen = polygon(
    [(-0.695, 0.965), (0.695, 0.965), (0.668, 1.10), (0.606, 1.30), (0.555, 1.378), (0.0, 1.398), (-0.555, 1.378),
     (-0.606, 1.30), (-0.668, 1.10)],
    0.03,
)  # fmt: skip
rear_glass = polygon(
    [(-0.515, 1.010), (0.515, 1.010), (0.505, 1.10), (0.440, 1.325), (-0.440, 1.325), (-0.505, 1.10)], 0.03
)
headlight = polygon(
    _arc([(29.5, 0.655), (28.5, 0.704), (44, 0.722), (58, 0.742), (73, 0.782), (76, 0.779), (68, 0.725), (58, 0.678), (46, 0.655)]),
    0.007,
)  # fmt: skip
tail_light = polygon(
    _arc([(37.5, 0.795), (37.5, 0.905), (52, 0.918), (72, 0.915), (74, 0.900), (64, 0.850), (56, 0.785), (47, 0.775)]), 0.010
)  # fmt: skip


def intake(x, z):
    """Lower grille: wide at the bottom."""
    return polygon([(-0.56, 0.235), (0.56, 0.235), (0.47, 0.405), (-0.47, 0.405)], 0.03)(x, z)


side_vent = polygon(_arc([(47, 0.30), (45.5, 0.49), (50, 0.53), (56, 0.50), (57, 0.30)]), 0.012)
