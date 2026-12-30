"""
The roundabout, from roundabout.json, in metres from its own middle. One edge joins a crossroads,
another one in each place it stands; houses close the others, in chunks the app can leave out.
"""

import math

import numpy as np

from . import houses as h
from . import plan
from .atlas import OPENINGS
from .core import BACK, HALF, KERB, NEXT, PAVEMENT, REACH_X, ROUNDABOUT, UP, Frame, srgb, unit, vec
from .crossroads import AWAY, REACH as CROSS_REACH, SIDES, SLABS, CrossGround, CrossPlan, is_hidden
from .ground import KERB_WIDTH, STRIP_LENGTH, WHITE, length
from .plan import BLOCK, BROWN_TILE, BUFF, DEEP, PALE, PLUM, RED, RED_TILE, RUNS, SLATE_GREY

REACH, ISLAND, OUTER = ROUNDABOUT["reach"], ROUNDABOUT["islandRadius"], ROUNDABOUT["outerRadius"]
BEND, GIVE_WAY, LAWN = ROUNDABOUT["cornerRadius"], ROUNDABOUT["giveWayRadius"], ISLAND - ROUNDABOUT["rimWidth"]
"""The middle of the curve between a road and the circle: so far beside the road, and so far along it."""
BESIDE, ALONG = HALF + BEND, math.sqrt((OUTER + BEND) ** 2 - (HALF + BEND) ** 2)
"""How far the curve goes round, and where on the circle it ends, from the road."""
ROUND, OPEN = math.atan2(ALONG, BESIDE), math.atan2(BESIDE, ALONG)
"""Steps round the curve. At the second-last of the road side the tar of the middle meets that of the road."""
BENDS = [0.0, 0.11, 0.22, 0.33, math.radians(25.2), 0.58, 0.72, 0.88, ROUND]
JOINT = ALONG - BEND * math.sin(BENDS[4])
FURTHER = 44
"""The entry side of each road, towards +X or +Z."""
LEFT = {"w": -1, "e": 1, "n": -1, "s": 1}
MARK_LEFT = 0.72
"""The painted wedge between the two lanes: half as wide as this at the circle, and gone here."""
WEDGE_END = 33.0

"""Chunks that come with small things to be seen close by, and others with lighter props for further away."""
SPLIT = ("main",)
JOINED = {}


def chunk(x, z):
    return "main"


def near_chunk(where, x, z):
    """One for each road, for whoever drives away from the others."""
    across = abs(x) > abs(z)
    return f"near-{where}-{('east' if x > 0 else 'west') if across else 'north' if z > 0 else 'south'}"


def spot(way, across, along):
    """A point beside the road that leaves the middle by `way`; `across` is metres towards +X or +Z."""
    side = vec(0, 0, 1) if way in "we" else vec(1, 0, 0)
    return AWAY[way] * along + side * across


def kerb(sx, sz, back=0.0):
    """The kerb round one corner, from the road along X to that along Z: points, and the way back from the road."""
    half = [(vec(BESIDE, 0, ALONG) - vec(math.cos(a), 0, math.sin(a)) * (BEND - back), vec(math.cos(a), 0, math.sin(a))) for a in BENDS]
    half += [(vec(math.sin(t), 0, math.cos(t)) * (OUTER + back), vec(math.sin(t), 0, math.cos(t))) for t in np.linspace(OPEN, math.pi / 4, 6)[1:]]
    turn = vec(sx, 1, sz)
    return [(p[::-1] * turn, d[::-1] * turn) for p, d in half] + [(p * turn, d * turn) for p, d in half[-2::-1]]


class RoundGround(CrossGround):
    regions = [
        (-18.7, 18.7, -18.7, 18.7, 27),
        *[
            r
            for s in (1, -1)
            for a, b, wide, density in ((16.9, FURTHER + 2.2, 7.2, 18), (FURTHER, REACH, BACK, 13))
            for r in (
                (min(s * a, s * b), max(s * a, s * b), -wide, wide, density),
                (-wide, wide, min(s * a, s * b), max(s * a, s * b), density),
            )
        ],
    ]

    def lit(self, points):
        """The first chart that holds all of them: near the middle, charts overlap."""
        p = np.asarray(points, float)
        x, z = p[:, 0], p[:, 2]
        for chart, (x0, x1, z0, z1, _) in zip(self.region_charts, self.regions):
            if x0 - 0.01 <= x.min() and x.max() <= x1 + 0.01 and z0 - 0.01 <= z.min() and z.max() <= z1 + 0.01:
                return chart, np.stack([np.clip(x, x0, x1) - x0, np.clip(z, z0, z1) - z0], -1)
        raise SystemExit(f"no light map under {x.mean():.1f}, {z.mean():.1f}")

    # ---------------------------------------------------------------- road
    def road(self):
        def tarred(points, place):
            self.flat("road", points, [place(p[0], p[2]) for p in points])

        own = lambda x, z: (x / 2.6 + 0.37, z / 2.6 + 0.11)  # noqa: E731
        inner = [0.0, math.radians(7), math.radians(14), math.radians(18), math.radians(22), math.radians(25.5), OPEN]
        angles = [*inner, *np.linspace(OPEN, math.pi / 4, 6)[1:]]
        angles = [t + q * math.pi / 2 for q in range(4) for t in (*angles, *[math.pi / 2 - a for a in angles[-2:0:-1]])] + [math.tau]
        ring = lambda r, t: vec(math.sin(t), 0, math.cos(t)) * r  # noqa: E731
        for a, b in zip(angles, angles[1:]):
            tarred([ring(ISLAND, a), ring(ISLAND, b), ring(OUTER, b), ring(OUTER, a)], own)
        bend = lambda a: (BESIDE - BEND * math.cos(a), ALONG - BEND * math.sin(a))  # noqa: E731
        for way, out in AWAY.items():
            # Where the road opens into the circle
            wide = bend(BENDS[4])[0]
            above = [(0.0, JOINT), (wide / 2, JOINT), *map(bend, BENDS[4:])]
            for s in (1, -1):
                low = [spot(way, s * OUTER * math.sin(t), OUTER * math.cos(t)) for t in inner]
                top = [spot(way, s * x, z) for x, z in above]
                for i in range(len(low) - 1):
                    points = [top[i], low[i], low[i + 1], top[i + 1]]
                    tarred(points if i < len(low) - 2 else [top[i], low[i], low[i + 1], low[i + 1]], own)
            # The tar of the crossroads runs on over the seam
            on = lambda x, z, out=out: self.tar(x - out[0] * NEXT, z - out[2] * NEXT)  # noqa: E731
            rows = [bend(a) for a in BENDS[4::-1]] + [(HALF, FURTHER), (HALF, REACH)]
            for (w0, z0), (w1, z1) in zip(rows, rows[1:]):
                tarred([spot(way, -w0, z0), spot(way, w0, z0), spot(way, w1, z1), spot(way, -w1, z1)], on)

    # ---------------------------------------------------------------- pavement
    def pavements(self):
        far, near = CROSS_REACH + 0.02, 12 * 2 * 6 * math.sin(math.pi / 48)
        whole = 2 * (far - (HALF + 6)) + near
        for sx in (1, -1):
            for sz in (1, -1):
                along_x = f"{'e' if sx > 0 else 'w'}-{'n' if sz > 0 else 's'}"
                bend = kerb(sx, sz)
                come = [(vec(sx * x, 0, sz * HALF), vec(0, 0, sz)) for x in reversed(self.stops(along_x))]
                go = [(vec(sx * HALF, 0, sz * z), vec(sx, 0, 0)) for z in self.stops(along_x[::-1])[1:]]
                middle = len(bend) // 2
                first, second = come + bend[1 : middle + 1], bend[middle:] + go
                # Counted on from the slabs of the crossroads on either side, and stretched a little to meet
                (s0, f0), (s1, f1) = SLABS[-sx, sz], SLABS[sx, -sz]
                start, end = s0 + f0 * 0.02, s1 + f1 * (whole - 0.02)
                left = (end - start + f0 * length(first) + f1 * length(second) + STRIP_LENGTH / 2) % STRIP_LENGTH - STRIP_LENGTH / 2
                flow = -f0 + left / length(first)
                self.strip(first, start, flow)
                self.strip(second, start + flow * length(first), -f1)

    def stops(self, run):
        return self.stations(0, run, (FURTHER,), ALONG, REACH)

    # ---------------------------------------------------------------- paint
    def between(self, name, p, q, width, rng):
        long = float(np.linalg.norm(q - p))
        n = math.ceil(long / 3.9)
        for i in range(n):
            m = p + (q - p) * (i + 0.5) / n
            self.line(name, m[0], m[2], width, long / n, math.atan2(q[0] - p[0], q[2] - p[2]), rng)

    def markings(self, rng):
        for way, left in LEFT.items():
            at = lambda across, along, way=way: spot(way, across, along)  # noqa: E731
            for start, long in ((33.8, 4), (39, 4), (45, 2), (51, 2), (57, 2), (63, 2), (REACH - 1, 1)):
                self.between("white", at(0, start), at(0, start + long), 0.1, rng)
            # Keeps the two directions apart; flat, like all of it
            self.between("white", at(-MARK_LEFT, 17.4), at(-0.05, WEDGE_END), 0.1, rng)
            self.between("white", at(MARK_LEFT, 17.4), at(0.05, WEDGE_END), 0.1, rng)
            for along in np.arange(18.0, WEDGE_END - 4.5, 2.1):
                wide = MARK_LEFT * (WEDGE_END - along) / (WEDGE_END - 17.4) - 0.06
                self.between("white", at(-left * wide, along), at(left * wide * 0.96, along + wide * 2.6), 0.16, rng)
            # Give way: two rows of 600 mm marks with 300 mm gaps, across the lane that comes in
            for row in (0.1, 0.6):
                r = GIVE_WAY + row
                t = math.asin((MARK_LEFT + 0.12) / r)
                last = OPEN - math.acos((r**2 + (OUTER + BEND) ** 2 - BEND**2) / (2 * r * (OUTER + BEND)))
                while t + 0.5 / r < last:
                    self.between("white", *(at(left * r * math.sin(k), r * math.cos(k)) for k in (t, min(t + 0.6 / r, last))), 0.2, rng)
                    t += 0.9 / r
            # The painted triangle, 3.75 m by 1.25 m, point towards the driver
            x, base, tip = left * 2.25, 19.6, 23.35
            self.between("white", at(x - 0.62, base + 0.1), at(x + 0.62, base + 0.1), 0.2, rng)
            for s in (1, -1):
                self.between("white", at(x + s * 0.55, base + 0.1), at(x + s * 0.03, tip), 0.15, rng)
        # No parking near the junction: two yellow lines by the kerb
        for sx in (1, -1):
            for sz in (1, -1):
                for offset in (0.27, 0.42):
                    line = [p for p, _ in kerb(sx, sz, -offset)]
                    line = [line[0] + vec(sx * 10, 0, 0), *line, line[-1] + vec(0, 0, sz * 10)]
                    for p, q in zip(line, line[1:]):
                        self.between("yellow", p, q + unit(q - p) * 0.01, 0.06, rng)

    def ironwork(self, rng):
        for x, z in ((-50, 1.2), (-28.5, -2.1), (9.5, 9.2), (-3.2, -13.1), (25, 2.0), (48, -1.1), (1.1, 40), (-1.2, 61), (-2.2, -26), (1.1, -52)):
            self.decal("manhole", x, z, 0.7, 0.7, rng.uniform(-0.4, 0.4))
        for way in AWAY:
            turned = way in "we"
            for side, along in ((1, 31.5), (-1, 34), (1, 58), (-1, 62)):
                x, _, z = spot(way, side * (HALF - 0.24), along)
                self.decal("gully", x, z, *((0.48, 0.44) if turned else (0.44, 0.48)))
                x, _, z = spot(way, -side * (BACK - 0.8), along + 7)
                self.decal("manhole-long", x, z, 0.9, 0.45, 0 if turned else math.pi / 2, y=KERB)
                x, _, z = spot(way, side * (BACK - 0.35), along + 4)
                self.decal("stopcock", x, z, 0.17, 0.17, y=KERB)

    def wear(self, rng):
        for _ in range(22):
            t = rng.uniform(0, math.tau)
            out = rng.uniform(10, 15.4)
            x, z = (math.sin(t) * out, math.cos(t) * out) if rng.random() < 0.4 else spot(rng.choice("wens"), rng.uniform(-3, 3), rng.uniform(20, 62))[[0, 2]]
            self.line("crack", x, z, rng.uniform(0.3, 0.45), 2, rng.uniform(0, math.pi), rng)
        for a, b, across, along_x in ((-52, -43, 0.4, True), (52, 63, -0.35, True), (46, 55, 0.3, False), (-64, -55, -0.3, False)):
            self.run_of_tar(a, b, across, rng, along_x)


class RoundPlan(CrossPlan):
    ground = RoundGround

    def __init__(self):
        super().__init__()
        self.numbers = dict(zip([*SIDES, "corner"], (52, 61, 23, 32, 41, 18, 27, 36, 9)))

    def near(self, run, at):
        return run != "end" and at < 34

    def block(self, run, c, design, units, **how):
        # Nobody sees the back of the houses that close a road
        return plan.Plan.block(self, run, c, design, units, **how) if run == "end" else super().block(run, c, design, units, **how)

    def build(self):
        s, rng = self.s, self.rng
        self.island()
        self.rows()
        self.park(-1, 1)
        self.hall_corner(1, 1)
        self.pair_corner(1, -1)
        self.garden_corner(-1, -1)
        for edge, out in (("west", "w"), ("east", "e"), ("north", "n"), ("south", "s")):
            s.part = f"end-{edge}"
            along = vec(0, 0, 1) if out in "we" else vec(1, 0, 0)
            self.close(AWAY[out] * REACH + UP * KERB, along, -AWAY[out])
        s.part = None
        self.lighten_ends()
        s.drops[:] = [d for d in s.drops if d["run"] != "none"]
        self.field(-REACH, REACH, -REACH, REACH)
        self.behind()
        self.furniture()
        self.g.road()
        self.g.pavements()
        self.g.markings(rng)
        self.g.ironwork(rng)
        self.g.wear(rng)
        for p in s.props:
            p.setdefault("level", level(p))
        s.props[:] = [p for p in s.props if not is_hidden(p)]
        return s

    def lighten_ends(self):
        """Ends are only seen over their hedge and from afar: fewer materials there, so fewer draw calls."""
        s, same = self.s, {"oldbrick": "brick", "roof": "tiles"}
        closing = lambda q: (q["part"] or "").startswith("end")  # noqa: E731
        s.quads[:] = [q for q in s.quads if not closing(q) or q["material"] in ("brick", "oldbrick", "plain", "openings", "roof", "tiles")]
        for q in s.quads:
            if closing(q):
                q["material"] = same.get(q["material"], q["material"])
        s.props[:] = [p for p in s.props if not closing(p) or p["prop"].startswith(("tree", "hedge", "bush", "ivy"))]

    # ------------------------------------------------------------------ island
    def island(self):
        s, rng = self.s, self.rng
        ring = [vec(math.sin(t), 0, math.cos(t)) for t in np.linspace(0, math.tau, 49)]
        setts = BLOCK * vec(0.8, 0.95, 1.05) * 0.85
        rise = lambda r: 0.24 + 0.62 * (1 + math.cos(math.pi * r / LAWN))  # noqa: E731
        apron = s.chart("ground", 2 * ISLAND, 2 * ISLAND, 27, (-ISLAND, 0, -ISLAND), (1, 0, 0), (0, 0, 1), "street")
        lawn = s.chart("ground", 2 * LAWN, 2 * LAWN, 14, (-LAWN, 0, -LAWN), (1, 0, 0), (0, 0, 1), "flat-grass")
        on = lambda points, half: [(p[0] + half, p[2] + half) for p in points]  # noqa: E731
        for i, (a, b) in enumerate(zip(ring, ring[1:])):
            u0, u1 = (0.13 + i * 1.18) / STRIP_LENGTH / 0.45, (0.13 + (i + 1) * 1.18) / STRIP_LENGTH / 0.45
            out = a + b
            # The low kerb a long vehicle may cut over, lit like the setts behind it
            face = [a * ISLAND - UP * 0.02, b * ISLAND - UP * 0.02, b * (ISLAND - 0.03) + UP * KERB, a * (ISLAND - 0.03) + UP * KERB]
            back = [a * (ISLAND - 0.1), b * (ISLAND - 0.1), b * (ISLAND - 0.16), a * (ISLAND - 0.16)]
            s.quad("paving", face, [(u0 * 0.45, 0), (u1 * 0.45, 0), (u1 * 0.45, 0.045), (u0 * 0.45, 0.045)], WHITE * 0.72, out, apron, on(back, ISLAND), bake=False)
            edge = ISLAND - KERB_WIDTH
            top = [a * (ISLAND - 0.03) + UP * KERB, b * (ISLAND - 0.03) + UP * KERB, b * edge + UP * KERB, a * edge + UP * KERB]
            s.quad("paving", top, [(u0 * 0.45, 0.05), (u1 * 0.45, 0.05), (u1 * 0.45, 0.09), (u0 * 0.45, 0.09)], WHITE, UP, apron, on(top, ISLAND))
            for k, (r0, r1) in enumerate(((edge, (edge + LAWN) / 2), ((edge + LAWN) / 2, LAWN))):
                flat = [a * r0 + UP * KERB, b * r0 + UP * KERB, b * r1 + UP * KERB, a * r1 + UP * KERB]
                shift = k * 0.31
                s.quad("paving", flat, [(u0 + shift, 0.374), (u1 + shift, 0.374), (u1 + shift, 0.929), (u0 + shift, 0.929)], setts, UP, apron, on(flat, ISLAND))
            s.small("plain", [a * LAWN + UP * KERB, b * LAWN + UP * KERB, b * LAWN + UP * 0.25, a * LAWN + UP * 0.25], srgb("#a9a294"), out)
            s.small("plain", [a * LAWN + UP * 0.25, b * LAWN + UP * 0.25, b * (LAWN - 0.13) + UP * 0.25, a * (LAWN - 0.13) + UP * 0.25], srgb("#b1aa9c"), UP)
            if i % 2 == 0:
                c = ring[i + 2]
                radii = [LAWN - 0.1, 6.6, 5.0, 3.2, 0]
                for r0, r1 in zip(radii, radii[1:]):
                    slope = [a * r0 + UP * rise(r0), c * r0 + UP * rise(r0), c * r1 + UP * rise(r1), a * r1 + UP * rise(r1)]
                    s.quad("grass", slope, [(p[0] / 1.7, p[2] / 1.7) for p in slope], WHITE * 0.95, UP, lawn, on(slope, LAWN))
        # Laurel and trees in the middle, too dense and high to see the far road through them
        for r, n, low, high in ((3.3, 9, 0.5, 0.6), (1.2, 3, 0.62, 0.7), (5.0, 8, 0.24, 0.32)):
            for i in range(n):
                t = math.tau * (i + 0.5 + rng.uniform(-0.12, 0.12)) / n
                self.shrub(r * math.sin(t), r * math.cos(t), rise(r), rng.uniform(low, high))
        for x, z, name, scale in ((1.7, 1.2, "tree-a", 0.95), (-1.6, 1.5, "tree-b", 0.82), (0.3, -2.0, "tree-a", 0.88)):
            s.prop(name, x, rise(2) - 0.1, z, rng.uniform(0, 360), scale, tint=self.green())

    def shrub(self, x, z, y, scale):
        """A small tree up to its crown in the ground: that is as full as laurel, and not as square as a clipped bush."""
        kind, crown = self.rng.choice((("tree-a", 2.3), ("tree-b", 1.9)))
        self.s.prop(kind, float(x), float(y) - crown * scale, float(z), self.rng.uniform(0, 360), scale, tint=[0.7 * g for g in self.green()], level=2)

    # ------------------------------------------------------------------ houses
    def rows(self):
        cream, white, mint, sand, pink = "#e8e0c8", "#eceae3", "#cfd8cc", "#dcc9a4", "#dfc2b4"
        board = ("plain", srgb("#dfe0dc"))
        hung = ("roof", vec(3.4, 1.75, 1.25))
        # West road. In the east the crossroads builds the end of this terrace, which leans over the seam
        self.block("w-n", 48, "sixties", 4, brick=RED, roof=BROWN_TILE, joined="h", cars=True)
        # The last three as at the end of the street, whose shadows the crossroads carries in the west
        c = self.block("w-s", 24, "semi", 2, brick=DEEP, roof=RED_TILE, renders=(white, cream), drive=3.1, band=hung)
        self.block("w-s", c + 0.8, "sixties", 2, brick=PALE, roof=BROWN_TILE, band=board)
        c = self.block("w-s", REACH - (REACH_X - 95.4), "edwardian", 3, brick=DEEP, roof=RED_TILE, renders=(white, cream))
        self.alley("w-s", c, REACH)
        # East road
        c = self.block("e-n", 28.4, "victorian", 4, brick=PALE)
        c = self.block("e-n", c + 0.8, "semi", 2, brick=RED, roof=BROWN_TILE, renders=(white, sand), drive=3.1)
        self.alley("e-n", c, REACH)
        c = self.block("e-s", 29, "modern", 2, brick=BUFF, roof=BROWN_TILE, drive=3.1)
        c = self.block("e-s", c + 0.8, "victorian", 4, brick=RED)
        self.alley("e-s", c, REACH)
        # North road
        c = self.block("n-w", 43.5, "victorian", 5, brick=DEEP)
        self.alley("n-w", c, REACH)
        c = self.block("n-e", 29, "semi", 2, brick=BUFF, roof=RED_TILE, renders=(cream, white), drive=3.1)
        c = self.block("n-e", c + 0.8, "edwardian", 4, brick=RED, renders=(white, mint, cream, pink))
        self.alley("n-e", c, REACH)
        # South road
        c = self.block("s-w", 25, "edwardian", 4, brick=PALE, roof=RED_TILE, renders=(cream, white, white, sand))
        c = self.block("s-w", c + 0.8, "victorian", 5, brick=RED)
        self.alley("s-w", c, REACH)
        c = self.block("s-e", 30, "sixties", 4, brick=PLUM, roof=SLATE_GREY, band=board)
        c = self.block("s-e", c + 0.8, "semi", 2, brick=RED, roof=RED_TILE, renders=(white, cream), drive=3.1, band=hung)

    # ------------------------------------------------------------------ corners
    def round_the_back(self, sx, sz, build):
        """Calls `build` with a frame and a width for each straight piece along the back of the pavement."""
        # Just wide enough that its straight pieces leave no gap to the rounder pavement
        points = [p + UP * KERB for p, _ in kerb(sx, sz, PAVEMENT + 0.02)]
        for p, q in zip(points, points[1:]):
            n = unit(np.cross(q - p, UP))
            build(Frame(p, q - p, n if n @ (p + q) < 0 else -n), float(np.linalg.norm(q - p)), (p + q) / 2)

    def lawn(self, sx, sz, x1, z1, tint=0.95):
        """Grass from the back of the pavement out to (x1, z1), a little lower than the pavement, which rounds the corner over it."""
        rim = [p for p, _ in kerb(sx, sz, PAVEMENT - 0.12)]
        rim = [vec(sx * x1, 0, rim[0][2]), *rim, vec(rim[-1][0], 0, sz * z1)]
        far, low = vec(sx * x1, 0, sz * z1), np.min([*rim, vec(sx * x1, 0, sz * z1)], 0)
        size = np.max([*rim, far], 0) - low
        chart = self.s.chart("ground", size[0], size[2], 5, low, (1, 0, 0), (0, 0, 1), "flat-grass")
        for p, q in zip(rim, rim[1:]):
            points = [far, p, q, q]
            self.s.quad("grass", [k + UP * (KERB - 0.03) for k in points], [(k[0] / 1.7, k[2] / 1.7) for k in points], WHITE * tint, UP,
                        chart, [(k[0] - low[0], k[2] - low[2]) for k in points])  # fmt: skip

    def diagonal(self, sx, sz, out):
        """A frame across a corner, facing the island from `out` metres away, `a` 0 in its middle."""
        away = unit(vec(sx, 0, sz))
        return Frame(away * out + UP * KERB, np.cross(UP, away), -away)

    def hedge_row(self, f, a0, a1, height, look):
        self.low_wall(f, a0, a1, 0.45, look, "old")
        self.hedge("", f, a0 - 0.08, a1 + 0.08, -0.55, height)

    def park(self, sx, sz):
        """A small green with railings, a path and benches under old trees."""
        s, rng = self.s, self.rng
        look = h.Look(rng, brick=RED)
        far_x, far_z = 47.6, 43.2

        def rail(f, wide, _):
            self.low_wall(f, 0, wide, 0.34, look, "old")
            n = max(1, round(wide / 1.04))
            for i in range(n):
                h.fitting(s, f, "railing", wide * i / n, 0.39, wide / n, 0.78, -0.11)

        gate = 1.3
        k = self.diagonal(sx, sz, OUTER + PAVEMENT)

        def round_it(f, wide, middle):
            if np.linalg.norm(middle[[0, 2]] - k.o[[0, 2]]) > gate + 0.6:
                rail(f, wide, middle)

        self.round_the_back(sx, sz, round_it)
        for run, end in (("w-n", far_x), ("n-w", far_z)):
            n = 5
            for i in range(n):
                f = self.frame(run, ALONG + (end - ALONG) * i / n)
                rail(f, (end - ALONG) / n, None)
        self.lawn(sx, sz, far_x, far_z, 1.02)
        for a in (-gate - 0.25, gate - 0.1):
            self.pier(k, a, 1.25, look, "old")
        # The path from the gate to the far corner, and round a bed in the middle
        gravel = srgb("#b3a487")
        path = lambda f, a0, a1, d0, d1: s.panel("plain", f.at(a0, -0.015, d0), f.a, f.n, UP, a1 - a0, d1 - d0, gravel, scale=1.4, density=8, page="walls", kind="flat-gravel")  # noqa: E731
        path(k, -1.1, 1.1, -30, 0.1)
        for a, turn in ((-1.75, 1), (1.75, -1)):
            for d in (-7.5, -15.5):
                path(k, min(a, a + 0.75 * -turn), max(a, a + 0.75 * -turn), d - 1.2, d + 1.2)
                self.bench(Frame(k.at(a, 0, d), k.n, k.a * turn))
        for d in (-3.2, -12, -20):
            for a in (-2.1, 2.1):
                for _ in range(2):
                    self.shrub_at(k, a * rng.uniform(1.0, 1.35), d + rng.uniform(-0.9, 0.9), rng.uniform(0.55, 0.85))
        for a, d, scale in ((-9.5, -6.5, 1.2), (8.5, -8, 1.3), (-6, -17, 1.35), (7.5, -21, 1.25), (-15.5, -13.5, 1.15), (16, -12, 1.05), (-13, -27, 1.4), (1, -33, 1.5)):
            p = k.at(a, 0, d)
            self.tree(p[0], p[2], scale)
        # The back gardens on the other side
        for f, wide in ((Frame(vec(sx * far_x, KERB, sz * BACK), vec(0, 0, sz), vec(-sx, 0, 0)), far_z - BACK),
                        (Frame(vec(sx * BACK, KERB, sz * far_z), vec(sx, 0, 0), vec(0, 0, -sz)), far_x - BACK)):  # fmt: skip
            self.fence(f, 0.3, wide, 1.8, plan.FENCE * 0.8)
            for a in np.arange(3, wide, 7.5):
                self.shrub_at(f, a + rng.uniform(-1.5, 1.5), 0.8, rng.uniform(0.9, 1.5))

    def shrub_at(self, f, a, d, scale):
        self.s.prop("bush", *self.place(f, a, d), self.rng.uniform(0, 360), scale, tint=self.green())

    def bench(self, f):
        """Oak slats on cast iron legs, facing along the frame's front."""
        s, oak = self.s, srgb("#7a5a3c") * 1.1
        for a in (-0.72, 0.72):
            s.box(f, a - 0.03, a + 0.03, 0, 0.43, -0.42, -0.36, h.BLACK, skip="b")
            s.box(f, a - 0.03, a + 0.03, 0, 0.62, -0.03, 0.03, h.BLACK, skip="b")
            s.box(f, a - 0.03, a + 0.03, 0.6, 0.65, -0.46, 0.04, h.BLACK)
            s.box(f, a - 0.03, a + 0.03, 0.4, 0.92, -0.5, -0.44, h.BLACK)
        for d in (-0.36, -0.23, -0.1):
            s.box(f, -0.85, 0.85, 0.42, 0.46, d, d + 0.1, oak)
        for y in (0.55, 0.7, 0.84):
            s.box(f, -0.85, 0.85, y, y + 0.1, -0.45, -0.41, oak * 0.95)

    def garden_corner(self, sx, sz):
        """Side gardens behind a wall and a hedge, and one great tree."""
        s, rng = self.s, self.rng
        look = h.Look(rng, brick=RED)
        self.round_the_back(sx, sz, lambda f, wide, _: self.hedge_row(f, 0, wide, 1.55, look))
        self.hedge_row(self.frame("w-s", 0), ALONG, 24, 1.55, look)
        self.hedge_row(self.frame("s-w", 0), ALONG, 25, 1.55, look)
        self.lawn(sx, sz, 24, 25)
        k = self.diagonal(sx, sz, OUTER + PAVEMENT)
        for a, d, scale in ((0.5, -4.2, 1.35), (-7.5, -3.2, 0.8), (8, -9, 0.95)):
            p = k.at(a, 0, d)
            self.tree(p[0], p[2], scale)

    def pair_corner(self, sx, sz):
        """A pair of houses across the corner, looking at the roundabout."""
        s, rng = self.s, self.rng
        k = self.diagonal(sx, sz, OUTER + PAVEMENT + 0.9)
        RUNS["corner"] = (k.o - UP * KERB - k.a * 6.5, k.a, k.n, ("none", 0))
        self.block("corner", 0, "semi", 2, brick=DEEP, roof=RED_TILE, renders=("#eceae3", "#e8e0c8"), garden=4.6)
        self.lawn(sx, sz, 29, 30)
        look = h.Look(rng, brick=RED)

        def beside(f, wide, middle):
            if abs((middle - k.o) @ k.a) > 6.2:
                self.hedge_row(f, 0, wide, 1.35, look)

        self.round_the_back(sx, sz, beside)
        self.hedge_row(self.frame("e-s", 0), ALONG, 29, 1.35, look)
        self.hedge_row(self.frame("s-e", 0), ALONG, 30, 1.35, look)
        for sign in (1, -1):
            # From the front wall to the hedge at its side
            self.fence(Frame(k.at(sign * 6.55, 0, -4.7), k.a * sign, k.n), 0, 5.2, 1.7, plan.FENCE * 0.8)
            p = k.at(sign * 9.2, 0, -2.6)
            self.tree(p[0], p[2], 0.8)

    def hall_corner(self, sx, sz):
        """A mission hall of about 1890 on its own lawn."""
        s, rng = self.s, self.rng
        k = self.diagonal(sx, sz, OUTER + PAVEMENT)
        look = h.Look(rng, brick=RED, trim="#d9cfb4", roof=SLATE_GREY)

        def wall(f, wide, middle):
            if abs((middle - k.o) @ k.a) > 1.8:
                self.low_wall(f, 0, wide, 0.5, look, "old")

        self.round_the_back(sx, sz, wall)
        self.low_wall(self.frame("e-n", 0), ALONG, 28.4, 0.5, look, "old")
        self.low_wall(self.frame("n-e", 0), ALONG, 29, 0.5, look, "old")
        self.lawn(sx, sz, 28.4, 29)
        s.panel("road", k.at(-1.5, -0.015, -6.3), k.a, k.n, UP, 3.0, 6.4, plan.TARMAC_DRIVE, scale=2.6, density=8, page="ground", kind="flat-road")
        for a in (-1.85, 1.5):
            self.pier(k, a, 0.95, look, "old")
        self.hall(k.shift(d=-7.4), look)
        # A board with the name, turned to the road
        g = k.shift(a=-5.2, d=-1.5)
        for a in (-1.02, 1.02):
            s.tube(g.at(a, 0, -0.03), g.at(a, 1.75, -0.03), 0.035, h.BLACK, 5)
        s.box(g, -1.0, 1.0, 0.75, 1.65, -0.03, 0.02, srgb("#22344f"))
        h.fitting(s, g, "hall-name", -0.93, 1.38, 1.86, 0.2, 0.03)
        for i, tint in enumerate(("#e8e4d6", "#d8c987", "#dfe3e4")):
            s.box(g, -0.85 + i * 0.6, -0.35 + i * 0.6, 0.83, 1.3, 0.02, 0.026, srgb(tint), skip="lhb")
        for a, d, scale in ((-9, -4.5, 1.0), (9.4, -4, 0.9), (-8.6, -17, 1.4), (9.5, -15.5, 1.3)):
            p = k.at(a, 0, d)
            self.tree(p[0], p[2], scale)
        for a in (-3.6, -2.7, 2.8, 3.7):
            self.shrub_at(k, a, -6.5, rng.uniform(0.7, 1.0))

    def hall(self, f, look):
        """`f` runs along its front, `a` 0 in the middle."""
        s, rng = self.s, self.rng
        half, deep, eaves, pitch = 4.3, 15.0, 3.5, math.radians(50)
        stone = look.trim
        top = eaves + half * math.tan(pitch)
        front = f.shift(a=-half)
        h.wall(s, front, 0, 2 * half, 0, eaves, look)
        s.poly("brick", front.at(0, eaves), f.a, UP, f.n, [(0, 0), (2 * half, 0), (half, top - eaves)], look.brick, scale=h.BRICK, shift=(look.shift[0], eaves), density=12)

        def lancet(g, a, y, name, tall=0.0):
            """A window set in stone on the face of the wall, with a pointed head."""
            w, high = OPENINGS[name]
            s.box(g, a - 0.14, a + w + 0.14, y - 0.16, y, 0, 0.1, stone, skip="b")
            for x in (a - 0.14, a + w):
                s.box(g, x, x + 0.14, y, y + high, 0, 0.055, stone, skip="tb")
            h.opening(s, g, a, y, name, depth=-0.03, reveal=stone, rng=rng)
            peak = [g.at(a - 0.14, y + high, 0.055), g.at(a + w + 0.14, y + high, 0.055), g.at(a + w / 2, y + high + 0.5 + tall, 0.055)]
            s.small("plain", [*peak, peak[2]], stone, g.n)

        for a, y in ((-1.15, 3.75), (-0.25, 4.15), (0.65, 3.75)):
            lancet(f, a, y, "sashside-b")
        for a in (-3.2, 2.7):
            lancet(f, a, 1.25, "sashside-b")
        # Porch
        p = f.shift(a=-1.35)
        door = h.opening(s, p.shift(d=1.6), 0.9, 0.12, "door-vic-green", depth=0.3, reveal=stone, rng=rng)
        h.wall(s, p.shift(d=1.6), 0, 2.7, 0, 2.5, look, [door], density=14)
        s.poly("brick", p.at(0, 2.5, 1.6), f.a, UP, f.n, [(0, 0), (2.7, 0), (1.35, 1.35)], look.brick, scale=h.BRICK, density=12)
        h.step(s, p.shift(d=1.6), 0.7, 2.0, 0.12, 0.45)
        for a, n in ((0, -f.a), (2.7, f.a)):
            side = Frame(p.at(a, 0, 0), f.n, n)
            h.wall(s, side, 0, 1.6, 0, 2.5, look, density=9)
        h.gable_roof(s, Frame(p.at(0, 0, -0.1), f.n, -f.a), 0, 1.7, 2.5, 2.7, math.radians(45), look, 0.15, 0.1, "h")
        s.small("roof", [p.at(2.85, 2.4, 1.8), p.at(1.35, 3.95, 1.8), p.at(1.35, 3.95, -0.1), p.at(2.85, 2.4, -0.1)], look.roof, f.a + UP, h.SLATE)
        # Long walls with buttresses, then the roof with its stone edges
        for sign in (1, -1):
            g = Frame(f.at(sign * half, 0, 0 if sign > 0 else -deep), -f.n * sign, f.a * sign)
            h.wall(s, g, 0, deep, 0, eaves, look, density=9)
            for i in range(5):
                a = 0.2 + i * (deep - 0.8) / 4
                s.box(g, a, a + 0.42, 0, 2.5, 0, 0.42, look.brick * 0.95, "brick", skip="tb", scale=2.4)
                s.small("plain", [g.at(a - 0.03, 2.5, 0.47), g.at(a + 0.45, 2.5, 0.47), g.at(a + 0.45, 2.95, 0), g.at(a - 0.03, 2.95, 0)], stone, g.n + UP)
                if i < 4:
                    lancet(g, a + 1.85, 1.15, "sashside-b")
            h.slope(s, g, [(0, 0), (deep, 0), (deep, half / math.cos(pitch) + 0.42), (0, half / math.cos(pitch) + 0.42)], 0.27, eaves - 0.3, pitch, look)
            h.gutter(s, g, 0, deep, eaves - 0.36, 0.27)
            s.tube(f.at(sign * (half + 0.25), eaves - 0.1, 0.02), f.at(0, top + 0.22, 0.02), 0.13, stone, 4)
            s.box(f, sign * half - 0.3, sign * half + 0.3, eaves - 0.35, eaves + 0.12, -0.2, 0.13, stone)
        s.tube(f.at(0, top + 0.1, 0), f.at(0, top + 0.1, -deep), 0.13, h.ridge_tint(look), 5)
        back = f.shift(d=-deep)
        h.wall(s, Frame(back.at(-half, 0), f.a, -f.n), 0, 2 * half, 0, eaves, look, density=4)
        s.poly("brick", back.at(-half, eaves), f.a, UP, -f.n, [(0, 0), (2 * half, 0), (half, top - eaves)], look.brick, scale=h.BRICK, density=4)
        # A bell under a little roof at the front of the ridge
        c = f.shift(d=-0.9, y=top - 0.1)
        for a in (-0.42, 0.32):
            for d in (-0.35, 0.3):
                s.box(c, a, a + 0.1, 0, 1.25, d, d + 0.1, h.WHITE, skip="tb")
        s.box(c, -0.5, 0.5, 0, 0.35, -0.42, 0.47, h.WHITE)
        s.tube(c.at(0, 0.62, 0), c.at(0, 0.95, 0), 0.2, srgb("#6b5a34"), 7, 0.1)
        tip = c.at(0, 2.05, 0.02)
        eave = [c.at(a, 1.22, d) for a, d in ((-0.6, 0.6), (0.6, 0.6), (0.6, -0.56), (-0.6, -0.56))]
        for q, r in zip(eave, [*eave[1:], eave[0]]):
            n = np.cross(r - q, tip - q)
            s.small("roof", [q, r, tip, tip], look.roof, n if n[1] > 0 else -n, h.SLATE)

    # ------------------------------------------------------------------ around them
    def behind(self):
        """Roofs and trees seen over the houses and through the gaps."""
        rng = self.rng
        for sx, sz, x, z, wide in ((1, 1, 37, 37, 24), (1, -1, 34, 36, 26), (-1, -1, 26, 37, 28), (-1, 1, 53, 38, 14)):
            self.plain_row(Frame(vec(sx * x, 0, sz * z), vec(sx, 0, 0), vec(0, 0, -sz)), wide)
            for _ in range(4):
                self.tree(sx * rng.uniform(x - 2, 68), sz * rng.uniform(21, z - 4), rng.uniform(1.1, 1.6))
            for _ in range(2):
                self.tree(sx * rng.uniform(21, 25), sz * rng.uniform(z + 4, 68), rng.uniform(1.1, 1.6))
        # Two rows that look over the park
        k = self.diagonal(-1, 1, 62)
        self.plain_row(k.shift(a=-12), 24)

    def furniture(self):
        s, rng = self.s, self.rng
        for name, x, z, heading in POSTS:
            s.prop(name, x, KERB if math.hypot(x, z) > ISLAND else 0.24, z, heading)
        for run in SIDES:
            f = self.frame(run, 0)
            for _ in range(5):
                a = rng.uniform(27, 68)
                if not any(d["run"] == run and d["from"] - 1.6 < a < d["to"] + 0.6 for d in s.drops):
                    h.fitting(s, f, "weeds", a, 0, rng.uniform(0.8, 1.7), rng.uniform(0.13, 0.26), rng.uniform(0.02, 0.05), h.WHITE)
        h.fitting(s, self.frame("w-s", ALONG + 0.4), "nameplate", 0, 0.12, 1.45, 0.326, 0.035)


def _posts():
    lamps = {"w": ((1, 27), (-1, 53.9)), "e": ((-1, 28), (1, 48.8)), "n": ((1, 28.3), (-1, 57)), "s": ((-1, 27.5), (1, 51))}
    for way, left in LEFT.items():
        faces = math.degrees(math.atan2(AWAY[way][0], AWAY[way][2]))
        p = spot(way, left * 1.0, -0.0) + AWAY[way] * 6.7
        yield "sign-chevron", p[0], p[2], faces
        p = spot(way, left * (HALF + 0.55), 21.6)
        yield "sign-give-way", p[0], p[2], faces
        p = spot(way, left * (HALF + 0.5), 45)
        yield "sign-roundabout", p[0], p[2], faces
        for side, along in lamps[way]:
            p, to = spot(way, side * (BACK - 0.22), along), -side * spot(way, 1, 0)
            yield "lamp-post", p[0], p[2], math.degrees(math.atan2(to[0], to[2]))


"""What stands on the pavement and the island: `posts` in roundabout.json has to say the same."""
POSTS = [(name, round(float(x), 2) + 0.0, round(float(z), 2) + 0.0, heading) for name, x, z, heading in _posts()]


def level(p):
    """Which copy of a prop to use: the better one round the island, the lightest at the ends."""
    x, z = abs(p["x"]), abs(p["z"])
    across, along = min(x, z), max(x, z)
    out = math.hypot(x, z)
    if out < ISLAND:
        return 1
    from_road = min(across, abs(out - OUTER) if out < 30 else 99)
    if p["part"] or from_road > 20:
        return 3
    if from_road > (6.5 if p["prop"].startswith(("bush", "hedge")) else 13) or along > (30 if p["prop"].startswith("tree") else 40):
        return 2
    return 1
