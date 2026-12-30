"""
The test centre and its car park, from centre.json, in metres from its own middle. A road comes in at
one of the four gates, another one in each place it stands. So each road is a chunk of its own,
`arm-`, and so is what closes its gate where there is no road, `end-`.
"""

import math

import numpy as np

from . import houses as h
from .core import BACK, CENTRE, HALF, KERB, UP, Frame, srgb, unit, vec
from .crossroads import AWAY, CORNER, SIDES, SLABS
from .ground import STRIP_LENGTH, length
from .plan import BROWN_TILE, BUFF, DEEP, PALE, RED, RED_TILE
from .roundabout import LEFT, RoundGround, RoundPlan, spot

REACH, GATE, SQUARE, BAYS = CENTRE["reach"], CENTRE["gate"], CENTRE["square"], CENTRE["bays"]
FROM, WIDE = BAYS["from"], BAYS["width"]
"""The bays: how far along the lane they go, and how far beside it."""
TO, BEHIND = FROM + BAYS["count"] * WIDE, HALF + BAYS["length"]
WALK = 1.0
"""The fence, the hedge outside it, and the fence round the back of the building."""
FENCE, HEDGE, YARD = GATE - 0.3, GATE + 0.6, 28.4
FURTHER = 46
EDGE = {"w": "west", "e": "east", "n": "north", "s": "south"}

"""Chunks that come with small things to be seen close by, and others with lighter props for further away."""
SPLIT = ("main",)
JOINED = {}


def chunk(x, z):
    return "main"


def near_chunk(where, x, z):
    return f"near-{where}"


def corner_kerb(sx, sz):
    """The kerb round one corner of the car park, from the gate along X to that along Z: points, and the way back from the tar."""
    half = [((GATE, HALF), (0, 1)), ((TO, HALF), (1, 1)), ((TO, BEHIND), (1, 1)), ((FROM, BEHIND), (1, 1)), ((SQUARE, SQUARE), (1, 1))]
    whole = half + [((z, x), (b, a)) for (x, z), (a, b) in half[-2::-1]]
    return [(vec(sx * x, 0, sz * z), vec(sx * a, 0, sz * b)) for (x, z), (a, b) in whole]


class CentreGround(RoundGround):
    regions = [
        (-GATE, GATE, -11.1, 11.1, 22),
        (-11.1, 11.1, 8, GATE, 22),
        (-11.1, 11.1, -GATE, -8, 22),
        *[
            r
            for s in (1, -1)
            for a, b, density in ((GATE, FURTHER + 2.2, 15), (FURTHER, REACH, 11))
            for r in (
                (min(s * a, s * b), max(s * a, s * b), -BACK, BACK, density),
                (-BACK, BACK, min(s * a, s * b), max(s * a, s * b), density),
            )
        ],
    ]

    def road(self):
        def tarred(x0, x1, z0, z1):
            points = [(x0, 0, z0), (x1, 0, z0), (x1, 0, z1), (x0, 0, z1)]
            self.flat("road", points, [self.tar(x, z) for x, _, z in points])

        tarred(-SQUARE, SQUARE, -SQUARE, SQUARE)
        for way, out in AWAY.items():
            for a, b, wide in ((SQUARE, TO, BEHIND), (TO, GATE, HALF), (GATE, FURTHER, HALF), (FURTHER, REACH, HALF)):
                self.s.part = f"arm-{EDGE[way]}" if a >= GATE else None
                (x0, _, z0), (x1, _, z1) = spot(way, -wide, a), spot(way, wide, b)
                tarred(min(x0, x1), max(x0, x1), min(z0, z1), max(z0, z1))
        self.s.part = None

    def pavements(self):
        for (sx, sz), (start, flow) in SLABS.items():
            ew, ns = "e" if sx > 0 else "w", "n" if sz > 0 else "s"
            come = [(vec(sx * x, 0, sz * HALF), vec(0, 0, sz)) for x in reversed(self.stops(f"{ew}-{ns}"))]
            go = [(vec(sx * HALF, 0, sz * z), vec(sx, 0, 0)) for z in self.stops(f"{ns}-{ew}")]
            inside = corner_kerb(sx, sz)
            # The slabs of the road are those of the crossroads that could stand here, so they fit the roundabout
            across = 2 * (REACH + 0.02 - CORNER) + sum(
                float(np.linalg.norm(self.round_corner(sx, sz, b)[0] - self.round_corner(sx, sz, a)[0]))
                for a, b in zip(np.linspace(0, 1, 13), np.linspace(0, 1, 13)[1:])
            )
            first, last = start + flow * 0.02, start + flow * (across - 0.02)
            self.s.part = f"arm-{EDGE[ew]}"
            self.strip(come, first, flow)
            self.s.part = f"arm-{EDGE[ns]}"
            self.strip(go, last - flow * (REACH - GATE), flow)
            self.s.part = None
            a, b, long = first + flow * (REACH - GATE), last - flow * (REACH - GATE), length(inside)
            left = (b - a - flow * long + STRIP_LENGTH / 2) % STRIP_LENGTH - STRIP_LENGTH / 2
            self.strip(inside, a, flow + left / long, WALK)

    def stops(self, run):
        return self.stations(0, run, (FURTHER,), GATE, REACH)

    # ---------------------------------------------------------------- paint
    def markings(self, rng):
        for way in AWAY:
            at = lambda across, along, way=way: spot(way, across, along)  # noqa: E731
            for side in (1, -1):
                for i in range(BAYS["count"] + 1):
                    along = min(max(FROM + i * WIDE, FROM + 0.06), TO - 0.06)
                    self.between("white", at(side * (HALF + 0.02), along), at(side * (BEHIND - 0.02), along), 0.1, rng)
            self.s.part = f"arm-{EDGE[way]}"
            for start, long in ((27, 4), (33, 4), (39, 2), (45, 2), (51, 2), (57, 2), (63, 2), (REACH - 1, 1)):
                self.between("white", at(0, start), at(0, start + long), 0.1, rng)
            self.s.part = None

    def ironwork(self, rng):
        for x, z in ((-5.5, 6.4), (6.9, -5.2), (16.2, -1.4), (-1.6, -15.5)):
            self.decal("manhole", x, z, 0.7, 0.7, rng.uniform(-0.4, 0.4))
        for x, z in ((0.2, 0.3), (-14.5, 3.3), (13.4, 3.3), (3.3, 12.6), (-3.3, -13.5)):
            self.decal("gully", x, z, 0.48, 0.44)
        for way in AWAY:
            self.s.part = f"arm-{EDGE[way]}"
            for side, along in ((1, 30.5), (-1, 33), (1, 56), (-1, 61)):
                x, _, z = spot(way, side * (HALF - 0.24), along)
                self.decal("gully", x, z, *((0.48, 0.44) if way in "we" else (0.44, 0.48)))
            x, _, z = spot(way, 1.2, 41)
            self.decal("manhole", x, z, 0.7, 0.7)
            x, _, z = spot(way, -(BACK - 0.8), 37)
            self.decal("manhole-long", x, z, 0.9, 0.45, 0 if way in "we" else math.pi / 2, y=KERB)
            self.s.part = None

    def wear(self, rng):
        for _ in range(16):
            way = rng.choice("wens")
            x, _, z = spot(way, rng.uniform(-7.5, 7.5), rng.uniform(1, 20))
            self.line("crack", x, z, rng.uniform(0.3, 0.45), 2, rng.uniform(0, math.pi), rng)
        for a, b, across, along_x in ((-19, -11, 0.5, True), (3, 9.5, 5.2, False), (-9, 2, -8.2, True)):
            self.run_of_tar(a, b, across, rng, along_x)


class CentrePlan(RoundPlan):
    ground = CentreGround

    def __init__(self):
        super().__init__()
        self.numbers = dict(zip(SIDES, (84, 77, 45, 58, 63, 39, 51, 48)))

    def near(self, run, at):
        return False

    def build(self):
        s, rng = self.s, self.rng
        for sx in (1, -1):
            for sz in (1, -1):
                self.corner(sx, sz)
        self.building()
        self.cabin()
        self.planting()
        for way in AWAY:
            s.part = f"end-{EDGE[way]}"
            self.close_gate(way)
        self.lighten_ends()
        for way in AWAY:
            s.part = f"arm-{EDGE[way]}"
            self.beside_the_road(way)
        self.rows()
        s.part = None
        self.field(-REACH, REACH, -REACH, REACH)
        self.behind()
        for part, name, x, z, heading in POSTS:
            s.part = part
            s.prop(name, x, KERB, z, heading) if name == "lamp-post" else self.sign(name, x, z, heading)
        s.part = None
        for i, car in enumerate(CENTRE["parkedCars"]):
            s.prop("parked-car-b" if i == 3 else "parked-car", car["x"], 0.0, car["z"], car["heading"])
        self.g.road()
        self.g.pavements()
        self.g.markings(rng)
        self.g.ironwork(rng)
        self.g.wear(rng)
        for p in s.props:
            p.setdefault("level", level(p))
        return s

    # ------------------------------------------------------------------ the car park
    def fence_line(self, sx, sz):
        """The fence of one corner, from gate to gate, as (from, to)."""
        line = [(FENCE, HALF + 0.5), (FENCE, FENCE), (HALF + 0.5, FENCE)]
        if (sx, sz) == (1, 1):
            # Round the back of the building
            line[1:2] = [(FENCE, 10.7), (YARD, 10.7), (YARD, FENCE)]
        points = [vec(sx * x, KERB, sz * z) for x, z in line]
        return list(zip(points, points[1:]))

    def inward(self, p, q):
        """A frame along a piece of fence that faces the car park."""
        n = unit(np.cross(q - p, UP))
        return Frame(p, q - p, n if n @ (p + q) < 0 else -n), float(np.linalg.norm(q - p))

    def corner(self, sx, sz):
        s = self.s
        far = YARD + 0.6 if (sx, sz) == (1, 1) else GATE + 1.3
        chart = s.chart("ground", far - 3.6, GATE + 1.3 - 3.6, 6, (sx * 3.6, 0, sz * 3.6), (sx, 0, 0), (0, 0, sz), "flat-grass")
        for x0, x1, z0, z1 in ((10.7, far, 9.7, GATE + 1.3), (9.7, 10.7, 10.7, GATE + 1.3), (TO + 0.7, GATE + 1.3, HALF + 0.9, 9.7), (HALF + 0.9, 9.7, TO + 0.7, GATE + 1.3)):
            p = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
            s.quad("grass", [vec(sx * x, KERB - 0.03, sz * z) for x, z in p], [(sx * x / 1.7, sz * z / 1.7) for x, z in p], vec(0.95, 0.95, 0.95), UP,
                   chart, [(x - 3.6, z - 3.6) for x, z in p])  # fmt: skip
        for p, q in self.fence_line(sx, sz):
            f, wide = self.inward(p, q)
            self.palisade(f, 0, wide)
        low, high = HALF + 3.2, HEDGE + 0.4
        if (sx, sz) == (1, 1):
            back = YARD + HEDGE - FENCE
            pieces = [((HEDGE, low), (HEDGE, 10.4)), ((HEDGE, 9.8), (back, 9.8)), ((back, 9.4), (back, high)), ((back, HEDGE), (low, HEDGE))]
        else:
            pieces = [((HEDGE, low), (HEDGE, high)), ((high, HEDGE), (low, HEDGE))]
        for a, b in pieces:
            f, wide = self.inward(vec(sx * a[0], KERB, sz * a[1]), vec(sx * b[0], KERB, sz * b[1]))
            self.hedge("", f, 0, wide, 0, 1.75)

    def palisade(self, f, a0, a1, high=1.9):
        """Steel pales on two rails, painted dark green long ago."""
        s, green = self.s, srgb("#33443a")
        n = max(1, round((a1 - a0) / 2.7))
        for i in range(n + 1):
            a = a0 + (a1 - a0) * i / n
            s.box(f, a - 0.04, a + 0.04, 0, high - 0.12, -0.1, -0.03, green, skip="b")
        for y in (0.42, high - 0.42):
            s.box(f, a0, a1, y, y + 0.05, -0.045, 0, green, skip="lh")
        n = max(1, round((a1 - a0) / 1.1))
        wide = (a1 - a0) / n
        for i in range(n):
            for g, d in ((f, 0.006), (Frame(f.o, f.a, -f.n), 0.05)):
                h.fitting(s, g, "railing", a0 + i * wide, 0.06, wide, high - 0.06, d, vec(3.0, 4.0, 3.3))

    def planting(self):
        """Grass, a few trees and laurel: the side away from the building is quiet."""
        rng = self.rng
        for x, z, scale in ((-14.5, 14.6, 1.15), (-20.2, 18.4, 0.95), (-15.2, 20.4, 0.8), (14.6, -16.2, 1.2), (20.4, -12.8, 0.85), (19.6, -20.3, 1.0), (-20.4, -12.6, 0.9), (-13.4, -21.6, 0.8), (12.2, 21.9, 0.55)):
            self.tree(x, z, scale)
        for x, z in ((-11.9, 12.4), (-12.9, 11.8), (11.9, -12.6), (12.9, -11.9), (-11.8, -12.2), (22.3, -21.6), (-22.2, 21.4), (-21.8, 13.2), (12.4, 11.0), (27.7, 12.2)):
            self.shrub(x, z, KERB, rng.uniform(0.2, 0.32))
        self.bench(Frame(vec(-13.2, KERB, 11.2), vec(1, 0, 0), vec(0, 0, -1)))

    # ------------------------------------------------------------------ buildings
    def building(self):
        """Offices of about 1980: one storey of brown brick under a flat roof with a deep white edge."""
        s, rng = self.s, self.rng
        s.fine = True
        (x0, x1), (z0, z1) = CENTRE["building"]["x"], CENTRE["building"]["z"]
        look = h.Look(rng, brick=BUFF * vec(0.9, 0.82, 0.74))
        white, panel, concrete = srgb("#dcdcd6"), srgb("#40607a"), srgb("#a5a197")
        eaves, top = 2.72, 3.34
        front = Frame(vec(x0, KERB, z0), vec(1, 0, 0), vec(0, 0, -1))
        side = Frame(vec(x0, KERB, z0), vec(0, 0, 1), vec(-1, 0, 0))
        back = Frame(vec(x0, KERB, z1), vec(1, 0, 0), vec(0, 0, 1))
        far = Frame(vec(x1, KERB, z0), vec(0, 0, 1), vec(1, 0, 0))
        wide, deep = x1 - x0, z1 - z0

        def window(f, a, name, y=0.95):
            hole = h.opening(s, f, a, y, name, depth=0.1, reveal=white, rng=rng)
            h.sill(s, f, hole, concrete, 0.06, 0.04)
            return hole

        def under(f, a, w):
            """The coloured panel below a window."""
            s.panel("plain", f.at(a, 0.3, 0.012), f.a, UP, f.n, w, 0.56, panel, scale=1.4, density=14)

        # The front: waiting room, door, and offices to the right of it
        door = h.opening(s, front, 6.5, 0.06, "door-new-grey", depth=0.18, reveal=white, rng=rng)
        light = h.opening(s, front, 7.5, 0.06, "sashside-a", depth=0.18, reveal=white, rng=rng)
        holes = [window(front, a, f"picture-{k}") for a, k in ((0.7, "a"), (3.6, "b"), (9.3, "b"), (12.3, "a"))]
        h.wall(s, front, 0, wide, 0, eaves, look, [door, light, *holes])
        for a, b, _, _ in holes:
            under(front, a, b - a)
        holes = [window(side, a, name, y) for a, name, y in ((1.0, "picture-b", 0.95), (4.2, "frosted", 1.3), (5.3, "frosted", 1.3), (7.6, "picture-a", 0.95))]
        h.wall(s, side, 0, deep, 0, eaves, look, holes)
        for a, b, y, _ in holes:
            if y < 1:
                under(side, a, b - a)
        h.wall(s, back, 0, wide, 0, eaves, look, density=5)
        h.wall(s, far, 0, deep, 0, eaves, look, density=5)
        # The roof stands out over the walls
        out = 0.42
        for f, long in ((front, wide), (side, deep), (back, wide), (far, deep)):
            s.panel("plain", f.at(-out, eaves, out), f.a, UP, f.n, long + 2 * out, top - eaves, white, scale=2.4, density=12)
            s.panel("plain", f.at(-out, eaves, 0), f.a, f.n, -UP, long + 2 * out, out, white * 0.95, scale=2.4, density=8)
            s.box(f, -out - 0.03, long + out + 0.03, top, top + 0.06, out - 0.08, out + 0.03, srgb("#7e8184"), skip="lh")
            for a in np.arange(1.4, long, 2.4):
                s.box(f, a - 0.012, a + 0.012, eaves, top, out, out + 0.008, white * 0.7, skip="tb")
        s.panel("plain", vec(x0 - out, KERB + top, z0 - out), vec(1, 0, 0), vec(0, 0, 1), UP, wide + 2 * out, deep + 2 * out, srgb("#6f7072"), scale=2.4, density=2, kind="flat-felt")
        s.box(front, 9.6, 11.2, top, top + 0.65, -4.2, -3.0, srgb("#9a9da0"), skip="b")
        # Way in: canopy on two posts, a step, the name, and a board for notices
        s.box(front, 5.75, 8.75, 2.42, 2.6, 0, 1.5, white, skip="")
        for a in (5.9, 8.55):
            s.tube(front.at(a, 0, 1.36), front.at(a, 2.42, 1.36), 0.045, srgb("#40607a"), 8)
        path = srgb("#a7a397")
        s.panel("plain", front.at(-0.9, -0.012, 0), front.a, front.n, UP, wide + 0.9, 1.72, path, scale=1.4, density=9, kind="flat-concrete")
        s.panel("plain", side.at(0, -0.012, 0), side.a, side.n, UP, deep, 0.9, path, scale=1.4, density=7, kind="flat-concrete")
        h.fitting(s, front, "centre-name", 5.8, eaves + 0.07, 2.9, 0.49, out + 0.02)
        h.fitting(s, side, "centre-name", 0.7, eaves + 0.07, 2.9, 0.49, out + 0.02)
        s.box(front, 8.85, 9.15, 1.35, 1.8, 0, 0.09, srgb("#5a5f63"), skip="b")
        s.box(front, 3.05, 3.5, 1.15, 1.8, 0, 0.05, srgb("#33443a"), skip="b")
        for i in range(2):
            s.box(front, 3.09, 3.46, 1.19 + i * 0.3, 1.45 + i * 0.3, 0.05, 0.053, srgb("#e7e4da"), skip="lhb")
        h.fitting(s, side, "alarm", 10.4, 2.2, 0.26, 0.3, 0.05)
        h.fitting(s, side, "meter", 10.2, 0.4, 0.42, 0.56, 0.03)
        for f, a in ((front, 0.16), (front, wide - 0.16), (side, deep - 0.16)):
            s.tube(f.at(a, 0, 0.08), f.at(a, eaves, 0.08), 0.045, srgb("#8c8f92"), 6)
        s.prop("wheelie-bin", 24.4, KERB, 10.9, 176)
        s.prop("wheelie-bin", 25.1, KERB, 10.95, 184)
        s.fine = False

    def cabin(self):
        """A second-hand site office, for the overflow."""
        s, rng = self.s, self.rng
        s.fine = True
        wide, deep, low, high = 7.2, 3.0, 0.22, 2.75
        f = Frame(vec(-12.8, KERB, -20.6), vec(0, 0, 1), vec(1, 0, 0))
        grey, trim = srgb("#a9b0ad"), srgb("#58666b")
        look = h.Look(rng)
        holes = [h.opening(s, f, a, y, name, depth=0.04, reveal=trim, rng=rng) for a, y, name in ((0.8, 1.15, "casement-a"), (2.9, low + 0.1, "door-new-white"), (4.8, 1.15, "casement-b"))]
        h.wall(s, f, 0, wide, low, high, look, holes, "plain", grey)
        for a, n, o in ((deep, 1, f.at(wide, 0, 0)), (deep, -1, f.at(0, 0, 0))):
            g = Frame(o, -f.n, f.a * n)
            # The end towards the road has a window and the heater's box
            seen = [h.opening(s, g, 0.45, 1.15, "casement-c", depth=0.04, reveal=trim, rng=rng)] if n > 0 else []
            h.wall(s, g, 0, a, low, high, look, seen, "plain", grey, density=8)
            if seen:
                s.box(g, 2.05, 2.75, 0.55, 1.05, 0, 0.26, srgb("#c9ccca"), skip="b")
        h.wall(s, Frame(f.at(0, 0, -deep), f.a, -f.n), 0, wide, low, high, look, (), "plain", grey, density=4)
        s.box(f, -0.06, wide + 0.06, high, high + 0.16, -deep - 0.06, 0.08, trim, skip="b")
        s.box(f, 0, wide, low - 0.04, low + 0.05, 0, 0.03, trim, skip="lhb")
        for a in np.arange(0.0, wide + 0.1, 1.2):
            if not any(e - 0.1 < a < g + 0.1 for e, g, _, _ in holes):
                s.box(f, a - 0.02, a + 0.02, low, high, 0, 0.012, grey * 0.8, skip="tb")
        s.box(f, 0.1, wide - 0.1, 0, low, -deep + 0.2, -0.25, srgb("#3b3a37"), skip="tb")
        for i in range(2):
            s.box(f, 2.75, 4.0, 0, 0.16 - 0.08 * i + 0.02, 0, 0.35 + 0.35 * i, srgb("#8d8f8c"), skip="b")
        s.fine = False

    def sign(self, name, x, z, heading):
        """A plate on a post; the posts have a list of their own because the physics knows them too."""
        s = self.s
        n = vec(math.sin(math.radians(heading)), 0, math.cos(math.radians(heading)))
        f = Frame(vec(x, KERB, z), np.cross(UP, n), n)
        grey = srgb("#8d9296")
        if name == "post":
            s.tube(f.at(0, 0, 0), f.at(0, 1.95, 0), 0.045, h.WHITE * 0.9, 6)
            return
        w, high, y = {"centre-bays": (0.6, 0.42, 1.25), "centre-way": (1.4, 0.42, 1.95)}[name]
        s.tube(f.at(0, 0, 0), f.at(0, y + high, 0), 0.038, grey, 6)
        s.box(f, -w / 2, w / 2, y, y + high, 0.04, 0.06, grey, skip="")
        if name == "centre-bays":
            h.fitting(s, f, name, -w / 2, y, w, high, 0.063)
            return
        s.small("plain", [f.at(a, b, 0.062) for a, b in ((-w / 2, y), (w / 2, y), (w / 2, y + high), (-w / 2, y + high))], srgb("#f1f1ec"), n)
        h.fitting(s, f, name, -w / 2 + 0.39, y + 0.055, 1.0, 0.31, 0.066)
        # Straight on: an arrow that points up. `a` runs to the right of whoever reads the sign
        black, c = srgb("#17181a"), -w / 2 + 0.21
        s.small("plain", [f.at(a, b, 0.066) for a, b in ((c - 0.03, y + 0.07), (c + 0.03, y + 0.07), (c + 0.03, y + 0.25), (c - 0.03, y + 0.25))], black, n)
        tip = f.at(c, y + 0.36, 0.066)
        s.small("plain", [f.at(c - 0.09, y + 0.23, 0.066), f.at(c + 0.09, y + 0.23, 0.066), tip, tip], black, n)

    # ------------------------------------------------------------------ outside
    def leaf(self, way, middle, d):
        """The gate, which slides along the fence."""
        s, out = self.s, AWAY[way]
        f = Frame(spot(way, middle, FENCE + d) + UP * KERB, spot(way, 1, 0), -out)
        green, half = srgb("#33443a"), HALF + 0.55
        self.palisade(f, -half, half, 1.8)
        s.box(f, -half, half, 0.02, 0.12, -0.07, 0.03, green, skip="")
        for a in (-half, half - 0.08):
            s.box(f, a, a + 0.08, 0.02, 1.8, -0.07, 0.03, green, skip="b")

    def close_gate(self, way):
        out = AWAY[way]
        self.leaf(way, 0, -0.16)
        f = Frame(spot(way, 0, HEDGE + 0.5) + UP * KERB, spot(way, 1, 0), -out)
        self.hedge("", f, -HALF - 3.3, HALF + 3.3, 0, 2.3)
        for a, d, scale in ((-7.5, -4, 1.2), (2.2, -6.5, 1.35), (9.5, -4.5, 1.05), (-2.5, -11, 1.5), (14, -9, 1.4), (-14.5, -8, 1.4), (6, -14, 1.5)):
            p = f.at(a, 0, d)
            self.tree(p[0], p[2], scale)
        self.plain_row(f.shift(a=-14, d=-21), 28)

    def beside_the_road(self, way):
        """From the gate to the first houses."""
        s, rng = self.s, self.rng
        out, left = AWAY[way], LEFT[way]
        self.leaf(way, -left * (2 * HALF + 1.6), 0.24)
        # The name, on a board to the left of the gate
        f = Frame(spot(way, left * 7.15, 26.4) + UP * KERB, np.cross(UP, out), out)
        s.box(f, -1.15, 1.15, 0.95, 1.8, -0.03, 0.02, srgb("#e9e8e2"), skip="f")
        # Large enough to show its light
        s.panel("plain", f.at(-1.15, 0.95, 0.02), f.a, UP, f.n, 2.3, 0.85, srgb("#e9e8e2"), scale=2.4, density=12)
        h.fitting(s, f, "centre-name", -1.05, 1.2, 2.1, 0.354, 0.026)

    def rows(self):
        """Next to the roundabout the same houses as at the crossroads, whose shadows it carries on all sides."""
        s = self.s
        cream, white, sand, pink = "#e8e0c8", "#eceae3", "#dcc9a4", "#dfc2b4"
        board = ("plain", srgb("#dfe0dc"))
        hung = ("roof", vec(3.4, 1.75, 1.25))
        last = {
            "w-n": [(44.7, "victorian", 5, dict(brick=PALE))],
            "w-s": [(34.2, "sixties", 5, dict(brick=BUFF, roof=BROWN_TILE, band=board)), (60.2, "edwardian", 2, dict(brick=RED, renders=(white, pink)))],
            "e-n": [(49.7, "modern", 1, dict(brick=BUFF, roof=BROWN_TILE, drive=3.1)), (62, "sixties", 2, dict(brick=RED, roof=BROWN_TILE, joined="h", cars=True))],
            "e-s": [(59.0, "edwardian", 2, dict(brick=RED, roof=RED_TILE, renders=(sand, white)))],
            "n-w": [(44.2, "victorian", 5, dict(brick=DEEP))],
            "n-e": [(48.0, "semi", 2, dict(brick=RED, roof=RED_TILE, renders=(cream, white), drive=3.1))],
            "s-w": [(44.8, "modern", 2, dict(brick=RED, roof=BROWN_TILE, drive=3.1)), (62.8, "sixties", 1, dict(brick=DEEP, roof=BROWN_TILE, band=board))],
            "s-e": [(50.2, "semi", 2, dict(brick=BUFF, roof=RED_TILE, renders=(white, cream), drive=3.1, band=hung))],
        }
        for run, blocks in last.items():
            s.part = f"arm-{EDGE[run[0]]}"
            first = blocks[0][0]
            for start, design, units, how in blocks:
                end = self.block(run, start, design, units, **how)
            if end < REACH - 0.5:
                self.alley(run, end, REACH)
            # Up to there a hedge behind a low wall, and trees over it
            f = self.frame(run, 0)
            look = h.Look(self.rng, brick=RED)
            self.hedge_row(f, 30.5, first - 0.5, 1.5, look)
            for a in np.arange(33, first - 2, 7.5):
                p = f.at(a + self.rng.uniform(-1.5, 1.5), 0, self.rng.uniform(-6.5, -3))
                self.tree(p[0], p[2], self.rng.uniform(0.85, 1.25))
            for a in (31, 38):
                p = f.at(a, 0, self.rng.uniform(-14, -11))
                self.tree(p[0], p[2], self.rng.uniform(1.0, 1.3))

    def behind(self):
        """Roofs and trees seen over the hedge, whichever gate is open."""
        rng = self.rng
        for sx, sz, x, z, wide in ((1, 1, 36, 40, 25), (1, -1, 31, 43, 28), (-1, -1, 34, 38, 22), (-1, 1, 30, 45, 30)):
            self.plain_row(Frame(vec(sx * x, 0, sz * z), vec(sx, 0, 0), vec(0, 0, -sz)), wide)
            for _ in range(4):
                self.tree(sx * rng.uniform(32, 64), sz * rng.uniform(30, z - 3), rng.uniform(1.1, 1.6))
            for _ in range(3):
                self.tree(sx * rng.uniform(27.5, 31), sz * rng.uniform(31, 66), rng.uniform(1.1, 1.6))


def _posts():
    for sx in (1, -1):
        for sz in (1, -1):
            yield None, "lamp-post", sx * 10.45, sz * 10.45, math.degrees(math.atan2(-sx, -sz))
    lamps = {"w": 38, "e": 40.5, "n": 36.5, "s": 39}
    for way, left in LEFT.items():
        arm, out = f"arm-{EDGE[way]}", AWAY[way]
        faces = math.degrees(math.atan2(out[0], out[2]))
        # Behind the bays on the left on the way in
        p, to = spot(way, left * (BEHIND + 0.62), FROM + 4.5), -left * spot(way, 1, 0)
        yield None, "centre-bays", p[0], p[2], math.degrees(math.atan2(to[0], to[2]))
        p, to = spot(way, -left * (BACK - 0.22), lamps[way]), left * spot(way, 1, 0)
        yield arm, "lamp-post", p[0], p[2], math.degrees(math.atan2(to[0], to[2]))
        p = spot(way, left * (HALF + 1.05), 41.5)
        yield arm, "centre-way", p[0], p[2], faces
        for side in (6.15, 8.15):
            p = spot(way, left * side, 26.4)
            yield arm, "post", p[0], p[2], faces


"""Poles, and the chunk each is in: `posts` in centre.json has to say the same."""
POSTS = [(part, name, round(float(x), 2) + 0.0, round(float(z), 2) + 0.0, heading) for part, name, x, z, heading in _posts()]


def level(p):
    """Which copy of a prop to use: the best in the car park, the lightest over the hedge."""
    x, z = abs(p["x"]), abs(p["z"])
    across, along = min(x, z), max(x, z)
    if p["part"]:
        return 2 if p["part"].startswith("end") or across > 7 or along > 45 else 1
    return 0 if p["prop"].startswith("parked") else 1 if along < FENCE else 2
