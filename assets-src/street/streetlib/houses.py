"""
House designs. Each builds one dwelling on a `Frame` whose `a` runs along the front from 0 to `w`,
`y` 0 is the garden and `d` 0 the front wall. A mirrored frame gives the mirrored house.
Only what the road sees is built: fronts, sides, roofs and chimneys, no backs.
"""

import math

import numpy as np

from .atlas import OPENINGS, corners
from .core import UP, Frame, srgb, unit, vec

BRICK = 2.55
"""Metres of wall on one brick picture; 34 courses of 75 mm."""
SLATE = 3.4
WHITE = srgb("#e9e8e2")
UPVC = srgb("#f1f2f0")
BLACK = srgb("#26272a")
LEAD = srgb("#7d8186")
STONE = srgb("#cbbf9f")
CREAM = srgb("#e6dcc0")
TERRACOTTA = srgb("#b4643f")


class Look:
    """What sets one house apart from its neighbour."""

    def __init__(self, rng, *, brick=None, render=None, door=None, trim=None, roof=None):
        self.rng = rng
        k = rng.uniform(0.88, 1.08)
        self.brick = np.asarray(brick if brick is not None else (1, 1, 1)) * k
        self.render = srgb(render or "#e4dfd0") * rng.uniform(0.95, 1.03)
        self.trim = srgb(trim or "#e9e8e2")
        self.door = door
        self.roof = np.asarray(roof if roof is not None else (1, 1, 1)) * rng.uniform(0.9, 1.12)
        self.shift = (rng.randrange(9) * 0.225, 0)
        self.curtains = rng.choice("abc")
        self.number = None


def opening(s, f, a, y, name, *, depth=0.09, tint=None, reveal=WHITE, tilt=None, rng=None):
    """A window or door set back in the hole at (a, y) of a wall. Returns the hole."""
    w, h = OPENINGS[name]
    # Glass is never quite flat or quite parallel to its neighbour, and its reflections show it
    lean = lambda: vec(*(rng.gauss(0, 0.011) for _ in range(3)))  # noqa: E731
    pane = lean()
    normals = [unit(f.n + pane + lean() * 0.35) for _ in range(4)]
    chart = s.chart("walls", w, h, 16, f.at(a, y, -depth), f.a, UP, "opening")
    st = [(0, 0), (w, 0), (w, h), (0, h)]
    tint = np.ones(3) if tint is None else tint
    s.quad("openings", [f.at(a + p, y + q, -depth) for p, q in st], corners("openings", name), tint, f.n, chart, st,
           normals=normals)  # fmt: skip
    b, t = a + w, y + h
    dark = reveal * 0.9
    # Thin, but without them there is a gap round every window
    s.small("plain", [f.at(a, y, -depth), f.at(a, y, 0), f.at(a, t, 0), f.at(a, t, -depth)], dark, f.a, reveal=True)
    s.small("plain", [f.at(b, y, -depth), f.at(b, y, 0), f.at(b, t, 0), f.at(b, t, -depth)], dark, -f.a, reveal=True)
    s.small("plain", [f.at(a, t, -depth), f.at(b, t, -depth), f.at(b, t, 0), f.at(a, t, 0)], dark, -UP, reveal=True)
    s.small("plain", [f.at(a, y, -depth), f.at(b, y, -depth), f.at(b, y, 0), f.at(a, y, 0)], dark, UP, reveal=True)
    return a, b, y, t


def sill(s, f, hole, tint, out=0.07, wide=0.06):
    a, b, y, _ = hole
    s.box(f, a - wide, b + wide, y - 0.09, y, 0, out, tint, skip="")


def lintel(s, f, hole, tint, height=0.2, wide=0.1, out=0.025):
    a, b, _, t = hole
    s.box(f, a - wide, b + wide, t, t + height, 0, out, tint, skip="lh")


def soldier(s, f, hole, look, height=0.215):
    """A row of upright bricks over an opening: the same picture turned on its side."""
    a, b, _, t = hole
    p = [f.at(a - 0.05, t, 0.004), f.at(b + 0.05, t, 0.004), f.at(b + 0.05, t + height, 0.004), f.at(a - 0.05, t + height, 0.004)]
    w = b - a + 0.1
    uv = [(0.31, 0), (0.31, w / BRICK), (0.31 + height / BRICK, w / BRICK), (0.31 + height / BRICK, 0)]
    s.quad("brick", p, uv, look.brick * 0.93, f.n)


def wall(s, f, a0, a1, y0, y1, look, holes=(), material="brick", tint=None, d=0.0, density=16):
    if tint is None:
        tint = look.brick if material == "brick" else look.render
    scale = BRICK if material == "brick" else 2.4
    s.panel(material, f.at(a0, y0, d), f.a, UP, f.n, a1 - a0, y1 - y0, tint,
            holes=[(a - a0, b - a0, c - y0, e - y0) for a, b, c, e in holes], scale=scale,
            shift=(look.shift[0] + a0, y0), density=density)  # fmt: skip


def pipe(s, f, a, y0, y1, tint=BLACK, d=0.07):
    s.tube(f.at(a, y0, d), f.at(a, y1, d), 0.038, tint, 4)
    for y in np.arange(y0 + 1.0, y1, 1.8) if s.fine else ():
        s.box(f, a - 0.055, a + 0.055, y, y + 0.05, 0, d + 0.045, tint, skip="tblh")
    s.tube(f.at(a, y1, d), f.at(a, y1 + 0.32, 0.28), 0.038, tint, 4)


def gutter(s, f, a0, a1, y, out, tint=BLACK, board=WHITE):
    """Gutter, the board it hangs on, and the underside of the roof's edge."""
    s.small("plain", [f.at(a0, y - 0.16, out), f.at(a1, y - 0.16, out), f.at(a1, y + 0.03, out), f.at(a0, y + 0.03, out)], board, f.n)
    s.small("plain", [f.at(a0, y - 0.16, 0), f.at(a1, y - 0.16, 0), f.at(a1, y - 0.16, out), f.at(a0, y - 0.16, out)], board, -UP)
    g = [(out, y - 0.02), (out + 0.03, y - 0.085), (out + 0.09, y - 0.085), (out + 0.115, y - 0.02)]
    for (d0, y0), (d1, y1) in zip(g, g[1:]):
        n = f.n * (y0 - y1 if y1 != y0 else 0) + f.n * (0.5 if d1 > out + 0.09 else 0) - UP * (0.6 if y0 == y1 else 0.2)
        s.small("plain", [f.at(a0, y0, d0), f.at(a1, y0, d0), f.at(a1, y1, d1), f.at(a0, y1, d1)], tint, n)


def slope(s, f, corners_ay, d0, y0, pitch, look, material="roof", density=9, tint=None):
    """Roof face rising away from the road; corners are (a, metres up the slope)."""
    up = UP * math.sin(pitch) - f.n * math.cos(pitch)
    normal = UP * math.cos(pitch) + f.n * math.sin(pitch)
    low = min(c[0] for c in corners_ay)
    s.poly(material, f.at(low, y0, d0), f.a, up, normal, [(a - low, v) for a, v in corners_ay],
           look.roof if tint is None else tint, scale=SLATE, shift=look.shift, density=density)  # fmt: skip


def ridge_tint(look):
    return look.roof * vec(0.085, 0.088, 0.088) * 1.1


def gable_roof(s, f, a0, a1, eaves, depth, pitch, look, over=0.3, verge=0.12, ends="lh"):
    """Two slopes with the ridge along the front, and brick triangles are the caller's. Returns the ridge height."""
    run = depth / 2 + over
    length = run / math.cos(pitch)
    y0 = eaves - over * math.tan(pitch) + 0.1
    ridge = y0 + run * math.tan(pitch)
    lo, hi = a0 - (verge if "l" in ends else 0), a1 + (verge if "h" in ends else 0)
    slope(s, f, [(lo, 0), (hi, 0), (hi, length), (lo, length)], over, y0, pitch, look)
    back = [f.at(lo, ridge, -depth / 2), f.at(hi, ridge, -depth / 2), f.at(hi, y0, -depth - over), f.at(lo, y0, -depth - over)]
    s.small("roof", back, look.roof * 0.9, UP - f.n * 0.5, SLATE)
    s.tube(f.at(lo, ridge + 0.0, -depth / 2), f.at(hi, ridge + 0.0, -depth / 2), 0.115, ridge_tint(look), 6)
    for a, sign, key in ((lo, -1, "l"), (hi, 1, "h")):
        if key in ends:
            # Barge board down the front slope and the roof's thin edge
            p = [f.at(a, y0, over), f.at(a, ridge, -depth / 2), f.at(a, ridge - 0.19, -depth / 2), f.at(a, y0 - 0.19, over)]
            s.small("plain", p, WHITE, f.a * sign)
            q = [f.at(a, y0, -depth - over), f.at(a, ridge, -depth / 2), f.at(a, ridge - 0.19, -depth / 2), f.at(a, y0 - 0.19, -depth - over)]
            s.small("plain", q, WHITE, f.a * sign)
    return ridge


def end_wall(s, f, a, sign, eaves, depth, pitch, look, material="brick", tint=None, split=None, triangle=True, bare=False):
    """The side of a house with its gable; `sign` is the way it faces along `a`. Brick below `split`."""
    rng = look.rng
    side = Frame(f.at(a, 0, 0 if sign > 0 else -depth), -f.n * sign, f.a * sign)
    # Metres from the front corner, whichever way this side runs
    at = lambda d, w=0.0: depth - d - w if sign < 0 else d  # noqa: E731
    holes = []
    if not bare:
        for name, d, y in rng.choice((
            [("frosted", 3.1, 3.75), ("casement-c", 4.6, 1.1)], [("sash-c", 4.4, 2.5)], [("frosted", 2.2, 3.7), ("frosted", 5.4, 1.3)],
            [("casement-b", 3.6, 2.6)],
        )):  # fmt: skip
            holes.append(opening(s, side, at(d, OPENINGS[name][0]), y, name, rng=rng))
            sill(s, side, holes[-1], WHITE * 0.95, 0.05, 0.04)
            if material == "brick":
                soldier(s, side, holes[-1], look)
        if rng.random() < 0.4:
            x, y, z = side.at(at(rng.uniform(1.6, 6.4)), 0, 0)
            s.prop("ivy", float(x), float(y), float(z), math.degrees(math.atan2(side.n[0], side.n[2])), rng.uniform(0.75, 1.15))
    ridge = eaves + depth / 2 * math.tan(pitch)
    if split:
        wall(s, side, 0, depth, 0, split, look, holes, density=9)
        wall(s, side, 0, depth, split, eaves, look, holes, material=material, tint=tint, density=9)
    else:
        wall(s, side, 0, depth, 0, eaves, look, holes, material=material, tint=tint, density=9)
    if triangle:
        colour = tint if tint is not None else look.brick if material == "brick" else look.render
        s.poly(material, side.at(0, eaves), side.a, UP, side.n, [(0, 0), (depth, 0), (depth / 2, ridge - eaves)], colour,
               scale=BRICK if material == "brick" else 2.4, shift=(look.shift[0], eaves), density=9)  # fmt: skip
    if bare:
        return
    pipe(s, side, at(depth - 0.5), 0, eaves - 0.35)
    if rng.random() < 0.6:
        # Waste pipe from the bathroom down to its drain
        d = at(2.75)
        s.tube(side.at(d, 0.1, 0.09), side.at(d, eaves + 0.7, 0.09), 0.055, WHITE * 0.8 if rng.random() < 0.5 else BLACK, 6)
        s.tube(side.at(d, 3.45, 0.09), side.at(at(3.4), 3.6, 0.03), 0.022, WHITE * 0.8, 4)
    for d, y in ((1.1, 0.35), (4.1, 0.3), (6.3, 0.35), (1.6, 3.2)):
        if rng.random() < 0.75:
            fitting(s, side, "vent", at(d, 0.24), y, 0.24, 0.16, 0.006)
    if rng.random() < 0.5:
        fitting(s, side, "meter", at(0.6, 0.42), 0.4, 0.42, 0.56, 0.03)
    if rng.random() < 0.35:
        # Boiler flue
        c = at(5.9)
        s.tube(side.at(c, 1.95, 0), side.at(c, 1.95, 0.16), 0.05, WHITE, 8, cap=True)


def hidden_box(s, f, w, eaves, depth):
    """Keeps the sun from shining through the back of a house."""
    p = [f.at(-0.0, 0, -depth), f.at(w, 0, -depth), f.at(w, eaves, -depth), f.at(0, eaves, -depth)]
    s.small("plain", p, WHITE * 0.6, -f.n, shown=False)


def chimney(s, f, a, d, y0, y1, look, wide=0.95, deep=0.55, pots=3, rng=None):
    stack = look.brick * 0.82
    for normal, points in (
        (f.n, [(a, d + deep), (a + wide, d + deep)]),
        (-f.a, [(a, d), (a, d + deep)]),
        (f.a, [(a + wide, d + deep), (a + wide, d)]),
        (-f.n, [(a + wide, d), (a, d)]),
    ):
        (p, q), (r, t) = points
        length = abs(r - p) + abs(t - q)
        base = f.at(p, y0, q)
        s.panel("brick", base, f.at(r, y0, t) - base, UP, normal, length, y1 - y0, stack, scale=BRICK,
                shift=(look.shift[0], y0), density=9)  # fmt: skip
    g = f.shift(d=d)
    s.box(g, a - 0.05, a + wide + 0.05, y1 - 0.3, y1 - 0.16, -0.05, deep + 0.05, stack * srgb("#a5786a") * 1.6)
    s.box(g, a - 0.07, a + wide + 0.07, y1, y1 + 0.07, -0.07, deep + 0.07, srgb("#8b867c"), skip="b")
    for i in range(pots):
        x = a + wide * (i + 0.5) / pots
        tall = rng.choice((0.32, 0.42, 0.55))
        tint = rng.choice((TERRACOTTA, CREAM * 0.7, TERRACOTTA * 0.7))
        s.tube(f.at(x, y1 + 0.05, d + deep / 2), f.at(x, y1 + 0.05 + tall, d + deep / 2), 0.125, tint, 5, 0.1)
    if rng.random() < 0.45:
        aerial(s, f.at(a + 0.1, y1 - 0.4, d + deep + 0.05), f, rng)


def aerial(s, base, f, rng):
    """A television aerial on its pole."""
    if not s.fine:
        return
    grey = srgb("#a9adb0")
    top = base + UP * 1.7
    s.tube(base, top, 0.016, grey, 3)
    way = unit(f.a * rng.uniform(-1, 1) + f.n * rng.uniform(-1, 1))
    cross = np.cross(UP, way)
    s.tube(top - way * 0.35, top + way * 0.65, 0.011, grey, 3)
    for i in range(6):
        c = top + way * (-0.3 + i * 0.17)
        s.tube(c - cross * 0.17, c + cross * 0.17, 0.006, grey, 3)


def dish(s, f, a, y):
    """Satellite dish on a bracket, looking south-east as they all do."""
    if not s.fine:
        return
    grey = srgb("#6d7073")
    aim = unit(vec(0.62, 0.42, -0.66))
    if aim @ f.n < 0.1:
        aim = unit(aim + f.n * 0.75)
    c = f.at(a, y, 0.3)
    side = unit(np.cross(aim, UP))
    up = np.cross(side, aim)
    s.tube(f.at(a, y - 0.12, 0), c - aim * 0.04, 0.018, grey, 4)
    ring = [math.tau * i / 8 for i in range(9)]
    for p, q in zip(ring, ring[1:]):
        rim = [c + aim * 0.06 + side * math.cos(t) * 0.25 + up * math.sin(t) * 0.3 for t in (p, q)]
        s.small("plain", [c, rim[0], rim[1], rim[1]], grey, aim)
        s.small("plain", [c, rim[0], rim[1], rim[1]], grey * 0.8, -aim)
    s.tube(c - up * 0.26 + aim * 0.06, c + aim * 0.36 - up * 0.1, 0.01, grey, 3)
    s.tube(c + aim * 0.34 - up * 0.1, c + aim * 0.42 - up * 0.08, 0.035, grey, 5)


def fitting(s, f, name, a, y, w, h, d=0.02, tint=None):
    """Something small and flat screwed to a wall."""
    p = [f.at(a, y, d), f.at(a + w, y, d), f.at(a + w, y + h, d), f.at(a, y + h, d)]
    picture = corners("decals", name)
    if np.cross(f.a, UP) @ f.n < 0:
        picture = [picture[1], picture[0], picture[3], picture[2]]
    s.quad("decals", p, picture, np.ones(3) if tint is None else tint, f.n)


def number(s, f, a, y, value, size=0.13, d=0.012):
    text = str(value)
    if np.cross(f.a, UP) @ f.n < 0:
        text = text[::-1]
    for i, digit in enumerate(text):
        fitting(s, f, f"digit-{digit}", a + i * size * 0.62, y, size * 0.667, size, d)


# ---------------------------------------------------------------------- bays
def bay_faces(f, a0, a1, out, inset):
    """The three walls of a bay with slanting sides: frame and width of each."""
    points = [(a0, 0), (a0 + inset, out), (a1 - inset, out), (a1, 0)]
    for (a, d), (b, e) in zip(points, points[1:]):
        p, q = f.at(a, 0, d), f.at(b, 0, e)
        along = unit(q - p)
        normal = unit(np.cross(along, UP))
        yield Frame(p, along, normal if normal @ f.n > 0 else -normal), np.linalg.norm(q - p)


def bay(s, f, a0, a1, y0, y1, out, inset, look, floors, *, base="brick", base_tint=None, trim=WHITE, band=None):
    """`floors`: (sill height, front window, side window). Walls between are `base` or `band`."""
    for i, (g, w) in enumerate(bay_faces(f, a0, a1, out, inset)):
        holes = []
        for y, front, side in floors:
            name = front if i == 1 else side
            ww, _ = OPENINGS[name]
            n = max(1, int((w - 0.1) // (ww + 0.08))) if i == 1 else 1
            gap = (w - n * ww) / (n + 1)
            for k in range(n):
                holes.append(opening(s, g, gap + k * (ww + gap), y, name, depth=0.05, reveal=trim, rng=look.rng))
            s.box(g, -0.04, w + 0.04, y - 0.1, y, 0, 0.07, trim, skip="lh")
        first = floors[0]
        top = first[0] + OPENINGS[first[1]][1]
        # Below the first sill in brick; beside and above the windows in the trim
        wall(s, g, 0, w, y0, first[0] - 0.09, look, material=base, tint=base_tint)
        wall(s, g, 0, w, first[0] - 0.09, top + 0.08, look, holes, material="plain", tint=trim)
        y = top + 0.08
        for sill_y, front, _ in floors[1:]:
            wall(s, g, 0, w, y, sill_y - 0.09, look, material=band[0], tint=band[1])
            top = sill_y + OPENINGS[front][1]
            wall(s, g, 0, w, sill_y - 0.09, top + 0.08, look, holes, material="plain", tint=trim)
            y = top + 0.08
        if y1 > y + 0.01:
            wall(s, g, 0, w, y, y1, look, material="plain", tint=trim)


def bay_roof(s, f, a0, a1, y, out, inset, rise, look, over=0.12, material="roof", tint=None):
    """The small sloping roof of a one-storey bay, leaning on the front wall."""
    outer = [(a0 - over, 0), (a0 + inset - over * 0.6, out + over), (a1 - inset + over * 0.6, out + over), (a1 + over, 0)]
    inner = [(a0 + inset * 0.9, 0), (a1 - inset * 0.9, 0)]
    tint = look.roof if tint is None else tint
    P = lambda q, h: f.at(q[0], h, q[1])  # noqa: E731
    front = [P(outer[1], y), P(outer[2], y), P(inner[1], y + rise), P(inner[0], y + rise)]
    s.small(material, front, tint, f.n + UP, SLATE)
    s.small(material, [P(outer[0], y), P(outer[1], y), P(inner[0], y + rise), P(inner[0], y + rise)], tint, f.n * 0.5 - f.a * 0.5 + UP, SLATE)
    s.small(material, [P(outer[2], y), P(outer[3], y), P(inner[1], y + rise), P(inner[1], y + rise)], tint, f.n * 0.5 + f.a * 0.5 + UP, SLATE)
    for p, q in zip(outer, outer[1:]):
        n = np.cross(P(q, 0) - P(p, 0), UP)
        n = n if n @ f.n > 0 else -n
        s.small("plain", [P(p, y - 0.14), P(q, y - 0.14), P(q, y + 0.02), P(p, y + 0.02)], WHITE, n)
        s.small("plain", [P(p, y - 0.14), P(q, y - 0.14), f.at(q[0], y - 0.14, 0), f.at(p[0], y - 0.14, 0)], WHITE, -UP)
    s.small("plain", [f.at(inner[0][0], y + rise - 0.03, 0.02), f.at(inner[1][0], y + rise - 0.03, 0.02),
                      f.at(inner[1][0], y + rise + 0.12, 0.012), f.at(inner[0][0], y + rise + 0.12, 0.012)], LEAD, f.n + UP * 0.2)  # fmt: skip


def step(s, f, a0, a1, y, out=0.35):
    s.box(f, a0, a1, 0, y, -0.02, out, srgb("#a9a397"))


# ---------------------------------------------------------------------- the designs
def victorian(s, f, w, look):
    """Terraced house of about 1895: bay below, sashes above, painted stone trim, slate roof."""
    rng, door = look.rng, look.door
    hall = 1.45
    c = look.curtains
    holes = [opening(s, f, 0.34, 0.16, door, depth=0.28, reveal=look.brick * srgb("#8a4a38") * 1.1, rng=rng)]
    step(s, f, 0.24, 1.34, 0.16)
    b0, b1 = hall + 0.25, w - 0.35
    up = f"sash-{c}"
    holes.append(opening(s, f, 0.32, 3.55, up, rng=rng, tint=look.trim / WHITE))
    mid = (b0 + b1) / 2
    for k in (-1, 1):
        holes.append(opening(s, f, mid + k * 0.62 - 0.475, 3.55, up, rng=rng, tint=look.trim / WHITE))
    for h in holes[1:]:
        sill(s, f, h, look.trim)
        lintel(s, f, h, look.trim, 0.24)
    lintel(s, f, holes[0], look.trim, 0.26, 0.14, 0.05)
    wall(s, f, 0, w, 0, 5.75, look, holes)
    s.box(f, 0, w, 3.08, 3.2, 0, 0.035, look.trim, skip="lh")
    bay(s, f, b0, b1, 0, 2.95, 0.62, 0.52, look, [(0.85, f"sashbay-{'ab'[ord(c) % 2]}", f"sashside-{'ab'[ord(c) % 2]}")], trim=look.trim)
    bay_roof(s, f, b0, b1, 2.98, 0.62, 0.52, 0.42, look)
    # Brackets under the eaves
    for a in np.arange(0.2, w, 0.62) if s.fine else ():
        s.box(f, a, a + 0.09, 5.42, 5.6, 0, 0.17, look.trim, skip="t")
    number(s, f, 0.62, 2.79, look.number, 0.15, 0.06)
    return 5.75, 8.2, math.radians(36)


def semi(s, f, w, look):
    """Half of a 1930s pair: two-storey bay under a gable, render above brick, porch."""
    rng = look.rng
    k = "ab"[rng.randrange(2)]
    door = opening(s, f, 0.75, 0.14, look.door, depth=0.35, reveal=look.brick * srgb("#8a4a38") * 1.1, rng=rng)
    box_room = opening(s, f, 0.62, 3.35, f"casement-{look.curtains}", rng=rng)
    sill(s, f, box_room, UPVC)
    wall(s, f, 0, w, 0, 2.62, look, [door])
    wall(s, f, 0, w, 2.62, 5.3, look, [box_room], material="plain", tint=look.render)
    s.box(f, 0, w, 2.55, 2.66, 0, 0.05, look.brick * srgb("#8a4a38"), skip="lh")
    step(s, f, 0.6, 1.9, 0.14, 0.5)
    b0, b1 = 2.55, w - 0.35
    band = look.band
    bay(s, f, b0, b1, 0, 5.05, 0.7, 0.45, look,
        [(0.8, f"bayfront-{k}", f"bayside-{k}"), (3.35, f"bayfront-{k}", f"bayside-{k}")], trim=UPVC, band=band)  # fmt: skip
    # Gable over the bay
    pitch = math.radians(42)
    half = (b1 - b0) / 2 + 0.22
    mid, y0, out = (b0 + b1) / 2, 5.0, 0.95
    ridge = y0 + half * math.tan(pitch)
    for sign in (-1, 1):
        edge = mid + sign * half
        rise = unit(-f.a * sign * math.cos(pitch) + UP * math.sin(pitch))
        length = half / math.cos(pitch)
        s.panel("roof", f.at(edge, y0, out), -f.n, rise, unit(f.a * sign * math.sin(pitch) + UP * math.cos(pitch)), 3.4, length,
                look.roof, scale=SLATE, density=9)  # fmt: skip
        p = [f.at(edge, y0 - 0.02, out), f.at(mid, ridge - 0.02, out), f.at(mid, ridge - 0.24, out), f.at(edge + -sign * 0.0, y0 - 0.24, out)]
        s.small("plain", p, WHITE, f.n)
    s.small("plain", [f.at(b0 - 0.2, y0 - 0.02, 0), f.at(b1 + 0.2, y0 - 0.02, 0), f.at(b1 + 0.2, y0 - 0.02, out), f.at(b0 - 0.2, y0 - 0.02, out)], WHITE, -UP)
    s.poly("plain", f.at(mid - half, y0, out - 0.12), f.a, UP, f.n, [(0, 0), (2 * half, 0), (half, ridge - y0)], look.gable, scale=2.4)
    if look.beams:
        for k in range(-2, 3):
            a = mid + k * half * 0.36
            top = ridge - abs(k) * half * 0.36 * math.tan(pitch) - 0.1
            s.box(f, a - 0.06, a + 0.06, y0, top, out - 0.12, out - 0.09, BLACK, skip="tb")
    # Porch: a small tiled roof on brackets
    s.box(f, 0.4, 2.1, 2.42, 2.5, 0, 0.75, WHITE)
    slope(s, f, [(0.32, 0), (2.18, 0), (2.18, 0.95), (0.32, 0.95)], 0.82, 2.48, math.radians(30), look)
    for a in (0.45, 1.97):
        s.box(f, a, a + 0.08, 1.95, 2.42, 0, 0.08, WHITE, skip="t")
        s.small("plain", [f.at(a + 0.04, 2.0, 0.08), f.at(a + 0.04, 2.42, 0.08), f.at(a + 0.04, 2.42, 0.6), f.at(a + 0.04, 2.42, 0.6)], WHITE, f.a)
        s.small("plain", [f.at(a + 0.04, 2.0, 0.08), f.at(a + 0.04, 2.42, 0.08), f.at(a + 0.04, 2.42, 0.6), f.at(a + 0.04, 2.42, 0.6)], WHITE, -f.a)
    number(s, f, 0.42, 1.55, look.number)
    if rng.random() < 0.7:
        fitting(s, f, "alarm", 0.2, 4.6, 0.26, 0.3, 0.03)
    return 5.3, 8.0, math.radians(40)


def sixties(s, f, w, look):
    """Terrace of about 1965: wide windows, hung tiles or boards between them, flat canopy."""
    rng = look.rng
    k = "ab"[rng.randrange(2)]
    door = opening(s, f, 0.5, 0.12, look.door, depth=0.1, reveal=UPVC, rng=rng)
    big = opening(s, f, 2.35, 0.75, f"picture-{k}", rng=rng, reveal=UPVC)
    small = opening(s, f, 0.42, 3.35, f"casement-{look.curtains}", rng=rng, reveal=UPVC)
    wide = opening(s, f, 2.35, 3.25, f"picture-{'ba'[ord(k) % 2]}", rng=rng, reveal=UPVC)
    sill(s, f, big, UPVC)
    sill(s, f, small, UPVC, 0.09)
    sill(s, f, wide, UPVC, 0.09)
    wall(s, f, 0, w, 0, 2.55, look, [door, big])
    soldier(s, f, big, look)
    wall(s, f, 0, w, 2.55, 5.2, look, [small, wide], material=look.band[0], tint=look.band[1])
    s.box(f, 0, w, 2.5, 2.6, 0, 0.06, WHITE, skip="lh")
    if look.band[0] == "plain":
        for y in np.arange(2.75, 5.1, 0.17):
            # Shadow line of each board
            for a, b in ((0, 0.42), (1.62, 2.35), (4.65, w)) if 3.2 < y < 4.6 else ((0, w),):
                p = [f.at(a, y, 0.004), f.at(b, y, 0.004), f.at(b, y + 0.018, 0.004), f.at(a, y + 0.018, 0.004)]
                s.small("plain", p, look.band[1] * 0.35, f.n)
    s.box(f, 0.25, 1.75, 2.36, 2.5, 0, 0.95, WHITE)
    step(s, f, 0.35, 1.6, 0.12, 0.6)
    fitting(s, f, "meter", 1.72, 0.35, 0.42, 0.56, 0.03)
    number(s, f, 1.62, 1.6, look.number)
    return 5.2, 8.0, math.radians(27)


def modern(s, f, w, look):
    """Brick semi or detached house of about 1995 with a gabled porch and coloured brick bands."""
    rng, c = look.rng, look.curtains
    door = opening(s, f, 0.7, 0.14, look.door, reveal=UPVC, rng=rng)
    windows = [
        opening(s, f, 2.75, 0.85, f"picture-{'ab'[rng.randrange(2)]}", rng=rng, reveal=UPVC),
        opening(s, f, 0.55, 3.45, f"casement-{c}", rng=rng, reveal=UPVC),
        opening(s, f, 3.3, 3.45, f"casement-{c}", rng=rng, reveal=UPVC),
    ]
    holes = [door, *windows]
    if w > 5.6:
        holes.append(opening(s, f, 2.12, 3.75, "frosted", rng=rng, reveal=UPVC))
    for h in holes[1:]:
        s.box(f, h[0] - 0.05, h[1] + 0.05, h[2] - 0.1, h[2], 0, 0.05, look.brick * srgb("#9a6b54") * 0.9)
        lintel(s, f, h, look.trim, 0.2, 0.12, 0.02)
    wall(s, f, 0, w, 0, 5.2, look, holes)
    s.quad("brick", [f.at(0, 2.75, 0.012), f.at(w, 2.75, 0.012), f.at(w, 2.98, 0.012), f.at(0, 2.98, 0.012)],
           [(0, 0.1), (w / BRICK, 0.1), (w / BRICK, 0.1 + 0.23 / BRICK), (0, 0.1 + 0.23 / BRICK)], look.brick * vec(0.55, 0.45, 0.42), f.n)  # fmt: skip
    # Porch with its own gable on two posts
    a0, a1, out, y0 = 0.35, 2.0, 1.0, 2.35
    pitch = math.radians(35)
    half, mid = (a1 - a0) / 2 + 0.12, (a0 + a1) / 2
    ridge = y0 + half * math.tan(pitch)
    for sign in (-1, 1):
        rise = unit(-f.a * sign * math.cos(pitch) + UP * math.sin(pitch))
        s.panel("roof", f.at(mid + sign * half, y0, out + 0.12), -f.n, rise, unit(f.a * sign * math.sin(pitch) + UP * math.cos(pitch)),
                out + 0.12, half / math.cos(pitch), look.roof, scale=SLATE, density=10)  # fmt: skip
        p = [f.at(mid + sign * half, y0 - 0.12, out + 0.12), f.at(mid, ridge - 0.12, out + 0.12),
             f.at(mid, ridge + 0.02, out + 0.12), f.at(mid + sign * half, y0 + 0.02, out + 0.12)]  # fmt: skip
        s.small("plain", p, WHITE, f.n)
        a = a0 if sign < 0 else a1 - 0.1
        s.box(f, a, a + 0.1, 0, y0, out - 0.12, out - 0.02, WHITE, skip="tb")
    s.small("plain", [f.at(a0, y0, out), f.at(a1, y0, out), f.at(mid, ridge - 0.1, out), f.at(mid, ridge - 0.1, out)], UPVC * 0.95, f.n)
    s.small("plain", [f.at(a0, y0, 0), f.at(a1, y0, 0), f.at(a1, y0, out), f.at(a0, y0, out)], WHITE, -UP)
    step(s, f, 0.35, 2.0, 0.12, 1.0)
    fitting(s, f, "meter", 2.22, 0.35, 0.42, 0.56, 0.03)
    if rng.random() < 0.6:
        fitting(s, f, "alarm", 2.3, 4.55, 0.26, 0.3, 0.03)
    number(s, f, 0.45, 1.55, look.number)
    return 5.2, 8.4, math.radians(38)


def edwardian(s, f, w, look):
    """Rendered cottage pair of about 1910: brick below, painted roughcast above, wide eaves."""
    rng, c = look.rng, look.curtains
    door = opening(s, f, 0.55, 0.16, look.door, depth=0.2, reveal=WHITE, rng=rng)
    low = [opening(s, f, 2.1 + k * 1.05, 0.85, f"sash-{c}", rng=rng) for k in (0, 1)]
    high = [opening(s, f, 0.55, 3.4, f"sash-{c}", rng=rng), *(opening(s, f, 2.1 + k * 1.05, 3.4, f"sash-{c}", rng=rng) for k in (0, 1))]
    for h in (*low, *high):
        sill(s, f, h, look.trim)
    lintel(s, f, (low[0][0], low[1][1], 0.85, 2.4), look.trim, 0.2)
    lintel(s, f, door, look.trim, 0.2, 0.14, 0.05)
    base = 1.0
    wall(s, f, 0, w, 0, base - 0.24, look, [door])
    wall(s, f, 0, w, base - 0.24, 5.5, look, [door, *low, *high], material="plain", tint=look.render)
    s.box(f, 0, 0.42, base - 0.3, base - 0.2, 0, 0.03, look.trim, skip="l")
    s.box(f, 1.58, w, base - 0.3, base - 0.2, 0, 0.03, look.trim, skip="h")
    step(s, f, 0.45, 1.55, 0.16, 0.45)
    number(s, f, 1.62, 1.75, look.number)
    return 5.5, 8.0, math.radians(38)
