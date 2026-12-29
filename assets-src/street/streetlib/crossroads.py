"""
The crossroads with traffic lights, from crossroads.json, in metres from its own middle.
It joins the street at its west edge in one place and at its east edge in the other.
"""

import math

import numpy as np

from . import houses as h
from . import plan
from .atlas import OPENINGS
from .core import APART, BACK, CROSS_Z, CROSSROADS, HALF, KERB, PAVEMENT, RADIUS, REACH_X, UP, Frame, srgb, unit, vec
from .ground import ROAD_TILE, Ground
from .plan import BROWN_TILE, BUFF, DEEP, PALE, PLUM, RED, RED_TILE, RUNS, SLATE_GREY

REACH = CROSSROADS["reach"]
STOP = CROSSROADS["stopLine"]
CORNER = HALF + RADIUS
"""Where the light map of the middle gives way to those of the four roads: in a gap between two marks."""
MIDDLE, FURTHER = 16.6, 42

"""The eight half roads: `w-n` is the north side of the west road. All run away from the middle."""
AWAY = {"w": vec(-1, 0, 0), "e": vec(1, 0, 0), "n": vec(0, 0, 1), "s": vec(0, 0, -1)}
SIDES = [a + "-" + b for a, b in ("wn", "ws", "en", "es", "nw", "ne", "sw", "se")]
RUNS.update({run: (AWAY[run[2]] * BACK, AWAY[run[0]], -AWAY[run[2]], (run, 0)) for run in SIDES})
SHOP_BLUE, PUB_GREEN = srgb("#22344f"), srgb("#1f3a2e")


"""Chunks that come with small things to be seen close by, and others with lighter props for further away."""
SPLIT = ("main",)


def chunk(x, z):
    """Houses hide the roads along Z from most of the road along X, but not the roofs and trees behind it."""
    if abs(z) > 36 or (abs(z) > 21.5 and abs(x) < 20.5):
        return "north" if z > 0 else "south"
    return "main"


class CrossGround(Ground):
    regions = [
        (-MIDDLE, MIDDLE, -MIDDLE, MIDDLE, 27),
        *[
            (min(s * a, s * b), max(s * a, s * b), -BACK, BACK, density)
            for s in (1, -1)
            for a, b, density in ((MIDDLE, FURTHER, 20), (FURTHER, REACH, 14))
        ],
        *[
            (-BACK, BACK, min(s * a, s * b), max(s * a, s * b), density)
            for s in (1, -1)
            for a, b, density in ((MIDDLE, FURTHER, 16), (FURTHER, REACH, 10))
        ],
    ]

    def road(self):
        # The tar runs on from the street at both seams: a tile 1% wider makes it come out even
        west, east = REACH_X / ROAD_TILE, -REACH_X / ROAD_TILE
        turns = round((2 * REACH / ROAD_TILE) - (east - west)) + (east - west)
        place = lambda x, z: (west + (x + REACH) / (2 * REACH) * turns, (z + CROSS_Z) / ROAD_TILE)  # noqa: E731

        def patch(x0, x1, z0, z1):
            self.flat("road", [(x0, 0, z0), (x1, 0, z0), (x1, 0, z1), (x0, 0, z1)], [place(x0, z0), place(x1, z0), place(x1, z1), place(x0, z1)])

        # A hair over the seam, because the two models round their numbers differently
        cuts = [CORNER, MIDDLE, FURTHER, REACH + 0.02]
        patch(-CORNER, CORNER, -HALF, HALF)
        for a, b in zip(cuts, cuts[1:]):
            for s in (1, -1):
                patch(min(s * a, s * b), max(s * a, s * b), -HALF, HALF)
        cuts[0] = HALF
        for a, b in zip([HALF, *cuts[1:]], cuts[1:]):
            for s in (1, -1):
                patch(-HALF, HALF, min(s * a, s * b), max(s * a, s * b))
        for sx in (1, -1):
            for sz in (1, -1):
                hub = (sx * HALF, 0, sz * HALF)
                points = [self.round_corner(sx, sz, t)[0] for t in np.linspace(0, 1, 13)]
                for a, b in zip(points, points[1:]):
                    self.flat("road", [hub, a, b, b], [place(q[0], q[2]) for q in (hub, a, b, b)])

    def round_corner(self, sx, sz, t, back=0.0):
        """A point `t` of the way round a corner (0 on the road along X, 1 on that along Z), and the way back from the road."""
        a, r = t * math.pi / 2, RADIUS - back
        away = vec(sx * math.sin(a), 0, sz * math.cos(a))
        return vec(sx * CORNER, 0, sz * CORNER) - away * r, away

    def pavements(self):
        # Slabs are counted on from the street's, which are counted from its own seams
        first = {(-1, 1): (2 * REACH_X, 1), (1, 1): (0.0, -1), (-1, -1): (0.0, 1), (1, -1): (0.0, 1)}
        for (sx, sz), (start, flow) in first.items():
            along_x = f"{'e' if sx > 0 else 'w'}-{'n' if sz > 0 else 's'}"
            along_z = along_x[::-1]
            far = [(vec(sx * x, 0, sz * HALF), vec(0, 0, sz)) for x in reversed(self.stops(along_x))]
            curve = [self.round_corner(sx, sz, t) for t in np.linspace(0, 1, 13)[1:]]
            up = [(vec(sx * HALF, 0, sz * z), vec(sx, 0, 0)) for z in self.stops(along_z)[1:]]
            self.strip(far + curve + up, start, flow)

    def stops(self, run):
        return self.stations(0, run, (MIDDLE, FURTHER), CORNER, REACH + 0.02)

    def kerb_height(self, p, back):
        if max(map(abs, back)) < 1:
            return KERB
        along_x = abs(back[2]) == 1
        ew, ns = "e" if p[0] > 0 else "w", "n" if p[2] > 0 else "s"
        return self.dropped(f"{ew}-{ns}" if along_x else f"{ns}-{ew}", 0, abs(p[0] if along_x else p[2]))

    def markings(self, rng):
        quarter = math.pi / 2

        def mark(way, across, start, long, name="white", width=0.1):
            """A line along the road that leaves the middle by `way`; `across` is metres towards +X or +Z."""
            c = AWAY[way] * (start + long / 2)
            if c[0]:
                self.line(name, c[0], across, width, long, quarter, rng)
            else:
                self.line(name, across, c[2], width, long, 0, rng)

        for way, left in (("w", -1), ("e", 1), ("n", -1), ("s", 1)):
            # Longer marks warn of the junction, from the stop line back
            for start in (STOP + 0.15, 17.7, 23.7, 29.7):
                mark(way, rng.uniform(-0.015, 0.015), start, 4)
            for start in np.arange(39, REACH - 2, 6):
                mark(way, 0, start, 2)
            mark(way, 0, REACH - 1, 1)
            # The stop line, from the centre line to the kerb of the lane that comes in on the left
            middle, long = left * (HALF - 0.03) / 2, HALF - 0.09
            if way in "we":
                self.line("white", AWAY[way][0] * STOP, middle, 0.3, long, 0, rng)
            else:
                self.line("white", middle, AWAY[way][2] * STOP, 0.3, long, quarter, rng)
        # No parking near the junction: two yellow lines by the kerb
        for offset in (0.27, 0.42):
            for way in AWAY:
                for side in (1, -1):
                    for start in np.arange(CORNER, CORNER + 15, 2.5):
                        mark(way, side * (HALF - offset), start, 2.5, "yellow", 0.06)
            for sx in (1, -1):
                for sz in (1, -1):
                    steps = np.linspace(0, 1, 9)
                    for a, b in zip(steps, steps[1:]):
                        p, q = (self.round_corner(sx, sz, t, -offset)[0] for t in (a, b))
                        m, d = (p + q) / 2, q - p
                        self.line("yellow", m[0], m[2], 0.06, np.linalg.norm(d) + 0.01, math.atan2(d[0], d[2]), rng)

    def ironwork(self, rng):
        for x, z in ((-52, 1.2), (-27, -1.1), (3.1, 1.4), (24, 1.3), (47, 1.2), (1.1, 33), (-1.2, 58), (1.2, -21), (-1.1, -47)):
            self.decal("manhole", x, z, 0.7, 0.7, rng.uniform(-0.05, 0.05))
        for x, z in ((-34, -1.9), (19, 1.9), (-1.9, 24.5), (1.9, -36)):
            self.decal("manhole-long", x, z, 0.98, 0.5, 0 if abs(x) > 3 else math.pi / 2)
        for s in (1, -1):
            for c in (13.4, 38, 63):
                self.decal("gully", s * c, HALF - 0.24, 0.48, 0.44)
                self.decal("gully", s * (c + 2), -HALF + 0.24, 0.48, 0.44)
                self.decal("gully", HALF - 0.24, s * c, 0.44, 0.48)
                self.decal("gully", -HALF + 0.24, s * (c + 2), 0.44, 0.48)
            for c in (22, 31, 49, 60):
                self.decal("manhole-long", s * c, s * (BACK - 0.8), 0.9, 0.45, y=KERB)
                self.decal("stopcock", s * (c + 5.5), -s * (BACK - 0.35), 0.17, 0.17, y=KERB)
                self.decal("manhole-long", s * (BACK - 0.8), s * c, 0.9, 0.45, math.pi / 2, y=KERB)
        # Drawing pits of the lights, beside each pole
        for x, z in ((-9.6, -5.1), (9.6, 5.1), (5.1, -9.6), (-5.1, 9.6)):
            self.decal("manhole-long", x, z, 0.75, 0.45, math.pi / 4, y=KERB)

    def wear(self, rng):
        for _ in range(24):
            c, d = rng.uniform(-60, 60), rng.uniform(-3, 3)
            x, z = (c, d) if rng.random() < 0.55 else (d, c)
            self.line("crack", x, z, rng.uniform(0.3, 0.45), 2, rng.uniform(0, math.pi), rng)
        # Old joints
        for x0, x1, z in ((-49, -38, 0.3), (24, 33, -0.35), (-24, -18.5, 1.9)):
            self.run_of_tar(x0, x1, z, rng, True)
        for z0, z1, x in ((21, 32, 0.35), (-44, -33, -0.3)):
            self.run_of_tar(z0, z1, x, rng, False)

    def run_of_tar(self, a, b, across, rng, along_x):
        while a < b:
            long = rng.uniform(1.6, 3.9)
            x, z = (a + long / 2, across) if along_x else (across, a + long / 2)
            self.line("tar", x, z, rng.uniform(0.06, 0.11), long, (math.pi / 2 if along_x else 0) + rng.uniform(-0.03, 0.03), rng)
            a += long + rng.choice((0.4, 1.6))


class CrossPlan(plan.Plan):
    ground = CrossGround

    def __init__(self):
        super().__init__(23)
        self.numbers = dict(zip(SIDES, (62, 71, 88, 95, 2, 1, 14, 9)))

    def near(self, run, at):
        return run != "end" and at < (34 if run[0] in "we" else 26)

    def block(self, run, c, design, units, **how):
        end = super().block(run, c, design, units, **how)
        if run != "end":
            # Seen from the road round the corner
            drive, deep = how.get("drive", 0), how.get("garden") or plan.DESIGNS[design][2]
            f = self.frame(run, c + drive, -deep - 8.03)
            self.s.panel("brick", f.at(0, 0, 0), f.a, UP, -f.n, end - c - 2 * drive, 5.2, how.get("brick", RED), scale=h.BRICK, density=3)
        return end

    def build(self):
        s, rng = self.s, self.rng
        self.pub()
        self.shop()
        self.rows()
        self.quiet_corners()
        for edge, way in (("west", "w"), ("east", "e"), ("north", "n"), ("south", "s")):
            s.part = f"end-{edge}"
            out = -AWAY[way]
            along = vec(0, 0, 1) if out[0] else vec(1, 0, 0)
            self.close(AWAY[way] * REACH + UP * KERB, along, out)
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
        for car in CROSSROADS["parkedCars"]:
            s.prop("parked-car", car["x"], 0.0, car["z"], car["heading"])
        for p in s.props:
            p["level"] = level(p)
        return s

    def lighten_ends(self):
        """Ends are only seen over their hedge and from afar: fewer materials there, so fewer draw calls."""
        s, same = self.s, {"oldbrick": "brick", "roof": "tiles"}
        s.quads[:] = [q for q in s.quads if not q["part"] or q["material"] in ("brick", "oldbrick", "plain", "openings", "roof", "tiles")]
        for q in s.quads:
            if q["part"]:
                q["material"] = same.get(q["material"], q["material"])
        s.props[:] = [p for p in s.props if not p["part"] or p["prop"].startswith(("tree", "hedge", "bush", "ivy"))]

    # ------------------------------------------------------------------ houses
    def rows(self):
        cream, white, mint, sand, pink = "#e8e0c8", "#eceae3", "#cfd8cc", "#dcc9a4", "#dfc2b4"
        board = ("plain", srgb("#dfe0dc"))
        hung = ("roof", vec(3.4, 1.75, 1.25))
        # West road. Its last houses stand beside those at the end of the street
        c = self.block("w-n", 24.5, "semi", 2, brick=DEEP, roof=RED_TILE, renders=(white, cream), drive=3.1)
        c = self.block("w-n", c + 1, "victorian", 5, brick=PALE)
        self.alley("w-n", c, REACH)
        c = self.block("w-s", 14, "semi", 2, brick=RED, roof=BROWN_TILE, renders=(cream, white), drive=3.1, band=hung)
        c = self.block("w-s", c + 1, "sixties", 5, brick=BUFF, roof=BROWN_TILE, band=board)
        c = self.block("w-s", c + 1, "edwardian", 2, brick=RED, renders=(white, pink))
        self.alley("w-s", c, REACH)
        # East road
        c = self.block("e-n", 14.2, "victorian", 4, brick=RED)
        c = self.block("e-n", c + 0.8, "edwardian", 3, brick=DEEP, roof=RED_TILE, renders=(cream, white, mint))
        c = self.block("e-n", c + 0.6, "modern", 1, brick=BUFF, roof=BROWN_TILE, drive=3.1)
        # The other houses of this terrace are the street's. The app knows their drives from layout.json
        self.block("e-n", REACH - 8, "sixties", 2, brick=RED, roof=BROWN_TILE, joined="h", cars=True)
        c = self.block("e-s", 14, "modern", 2, brick=PLUM, roof=SLATE_GREY, drive=3.1)
        c = self.block("e-s", c + 1, "victorian", 5, brick=PALE)
        c = self.block("e-s", c + 1, "edwardian", 2, brick=RED, roof=RED_TILE, renders=(sand, white))
        self.alley("e-s", c, REACH)
        # North road
        c = self.block("n-w", 24, "semi", 2, brick=RED, roof=RED_TILE, renders=(white, cream), drive=3.1, band=hung)
        c = self.block("n-w", c + 1, "victorian", 5, brick=DEEP)
        self.alley("n-w", c, REACH)
        c = self.block("n-e", 22, "sixties", 5, brick=PALE, roof=BROWN_TILE, band=board)
        c = self.block("n-e", c + 1, "semi", 2, brick=RED, roof=RED_TILE, renders=(cream, white), drive=3.1)
        self.alley("n-e", c, REACH)
        # South road
        c = self.block("s-w", 25, "edwardian", 4, brick=PALE, renders=(white, cream, sand, white))
        c = self.block("s-w", c + 1, "modern", 2, brick=RED, roof=BROWN_TILE, drive=3.1)
        c = self.block("s-w", c, "sixties", 1, brick=DEEP, roof=BROWN_TILE, band=board)
        self.alley("s-w", c, REACH)
        c = self.block("s-e", 24.4, "victorian", 5, brick=RED)
        c = self.block("s-e", c + 0.8, "semi", 2, brick=BUFF, roof=RED_TILE, renders=(white, cream), drive=3.1, band=hung)

    def quiet_corners(self):
        """South of the road the corners are gardens, their wall and hedge following the pavement round."""
        s, rng = self.s, self.rng
        for sx, along_x, along_z, first_x, first_z in ((-1, "w-s", "s-w", 14, 25), (1, "e-s", "s-e", 14, 24.4)):
            look = h.Look(rng, brick=RED)
            # Just wide enough that its straight pieces leave no gap to the rounder pavement
            points = [self.g.round_corner(sx, -1, t, RADIUS - (RADIUS - PAVEMENT) / math.cos(math.pi / 24))[0] + UP * KERB for t in np.linspace(0, 1, 7)]
            middle = vec(sx * CORNER, KERB, -CORNER)
            for p, q in zip(points, points[1:]):
                n = unit(np.cross(q - p, UP))
                g = Frame(p, q - p, n if n @ (p - middle) > 0 else -n)
                self.low_wall(g, 0, float(np.linalg.norm(q - p)), 0.85, look, "old")
                self.hedge("", g, -0.1, float(np.linalg.norm(q - p)) + 0.02, -0.55, 1.5)
            f = self.frame(along_x, 0)
            self.low_wall(f, CORNER, first_x, 0.85, look, "old")
            self.hedge("", f, CORNER, first_x, -0.55, 1.5)
            g = self.frame(along_z, 0)
            self.low_wall(g, CORNER, 17.5, 0.85, look, "old")
            self.hedge("", g, CORNER, 17.5, -0.55, 1.5)
            self.fence(g, 17.5, first_z - 0.1, 1.8, plan.FENCE * 0.85)
            # A little lower than the pavement, which rounds the corner over it
            for a0, a1, d0 in ((BACK, first_x, -8.5), (first_x, 33, -20)):
                k = self.frame(along_x, 0, y=KERB - 0.03)
                s.panel("grass", k.at(a0, 0, d0 if a0 == BACK else -20), k.a, k.n, UP, a1 - a0, 8.5 if a0 == BACK else 5, vec(1, 1, 1) * 0.9,
                        scale=1.7, density=4, page="ground", kind="flat-grass")  # fmt: skip
            self.tree(sx * 11.6, -11.4, 0.95)

    # ------------------------------------------------------------------ the busy corner
    def forecourt(self, along_x, along_z, far_x, far_z):
        """Slabs between a building and the pavement, a little lower than the pavement, which rounds the corner over them."""
        tint = vec(1, 1, 1) * 1.02
        f, g = self.frame(along_x, 0, y=KERB - 0.025), self.frame(along_z, 0, y=KERB - 0.025)
        self.slabs(f, BACK, far_x, -3.0, 0, tint, small=False)
        self.slabs(g, BACK + 3.0, far_z, -1.6, 0, tint, small=False)

    def front(self, f, name, a, y, **how):
        return h.opening(self.s, f, a, y, name, rng=self.rng, **how)

    def fascia(self, f, a0, a1, y, tint, name):
        """The painted board over a shop front, with its lettering."""
        s = self.s
        s.box(f, a0, a1, y, y + 0.5, 0, 0.1, tint)
        s.box(f, a0 - 0.03, a1 + 0.03, y + 0.5, y + 0.57, 0, 0.17, h.LEAD)
        if name:
            h.fitting(s, f, name, (a0 + a1) / 2 - 1.3, y + 0.03, 2.6, 0.44, 0.106)

    def pub(self):
        """A corner pub of about 1890: green tiles below, cream above, slate hips and tall chimneys."""
        s, rng = self.s, self.rng
        f = self.frame("w-n", BACK + 1.55, -1.5, y=KERB - 0.03)
        w, depth, eaves = 11.6, 8.0, 6.3
        side = Frame(f.at(0, 0, -depth), f.n, -f.a)
        look = h.Look(rng, render="#ece3cb", trim="#f2efe6", roof=SLATE_GREY)
        holes = [self.front(f, "door-vic-green", 5.35, 0.14, depth=0.3, reveal=PUB_GREEN)]
        h.step(s, f, 5.2, 6.4, 0.14, 0.5)
        for a in (0.7, 1.9, 3.1, 7.25, 8.45, 9.65):
            holes.append(self.front(f, "sashbay-" + "ab"[a > 5], a, 0.95, reveal=PUB_GREEN))
        for a in (0.9, 3.1, 5.33, 7.55, 9.75):
            holes.append(self.front(f, "sash-" + rng.choice("ac"), a, 4.15))
        self.pub_wall(f, w, holes, look, eaves, "fascia-pub")
        round_it = [self.front(side, "sashbay-a", a, 0.95, reveal=PUB_GREEN) for a in (4.2, 5.4, 6.6)]
        round_it += [self.front(side, "sash-a", a, 4.15) for a in (1.3, 3.6, 5.9)]
        round_it.append(self.front(side, "door-vic-green", 1.6, 0.14, depth=0.3, reveal=PUB_GREEN))
        h.step(s, side, 1.45, 2.65, 0.14, 0.4)
        self.pub_wall(side, depth, round_it, look, eaves, None)
        far = Frame(f.at(w, 0, 0), -f.n, f.a)
        h.wall(s, far, 0, depth, 0, eaves, look, density=8)
        back = Frame(f.at(0, 0, -depth), f.a, -f.n)
        h.wall(s, back, 0, w, 0, eaves, look, density=6)
        pitch = math.radians(36)
        self.hipped(f, w, eaves, depth, pitch, look)
        h.gutter(s, f, 0, w, eaves - 0.06, 0.3)
        top = eaves + depth / 2 * math.tan(pitch)
        for a in (0.9, w - 2.1):
            h.chimney(s, f, a, -5.6, top - 2.4, top + 1.5, look, 1.2, 0.6, 4, rng)
        for a in (0.14, w - 0.14):
            h.pipe(s, f, a, 0, eaves - 0.35)
        # The picture sign hangs over the pavement from a bracket at the corner
        g = Frame(f.at(0.35, 0, 0), f.n, -f.a)
        s.box(g, 0, 1.0, 5.05, 5.11, -0.03, 0.03, h.BLACK)
        for a in (0.2, 0.9):
            s.box(g, a - 0.01, a + 0.01, 4.95, 5.05, -0.01, 0.01, h.BLACK, skip="tb")
        s.box(g, 0.17, 0.93, 3.93, 4.95, -0.03, 0.03, PUB_GREEN)
        for k in (g, Frame(g.at(1.1, 0, 0), -g.a, -g.n)):
            h.fitting(s, k, "pubsign", 0.2, 3.97, 0.7, 0.95, 0.034)
        self.forecourt("w-n", "n-w", 24.5, BACK + 1.5 + depth)
        # Flower boxes under the windows and barrels by the pavement
        for a in (0.7, 1.9, 3.1, 7.25, 8.45, 9.65):
            s.box(f, a, a + 1.1, 0.72, 0.9, 0.02, 0.22, srgb("#3a3027"))
            for k in (0.3, 0.8):
                s.prop("bush", *self.place(f, a + k, 0.12), rng.uniform(0, 360), 0.33, tint=self.green())
                s.props[-1]["y"] += 0.8
        for a in (3.6, 7.6, 10.9):
            c = f.at(a, 0, 1.0)
            s.tube(c, c + UP * 0.55, 0.31, srgb("#6a4b30"), 9, 0.31)
            s.prop("bush", float(c[0]), float(c[1]) + 0.42, float(c[2]), rng.uniform(0, 360), 0.55, tint=self.green())
        for a in (5.05, 6.55):
            s.box(f, a - 0.09, a + 0.09, 2.45, 2.8, 0.05, 0.25, h.BLACK)
            s.box(f, a - 0.055, a + 0.055, 2.5, 2.7, 0.08, 0.262, srgb("#8f8361"), skip="tb")
        # Room for a few cars beside it, and a yard behind
        end = BACK + 1.55 + w
        k = self.frame("w-n", 0)
        self.flat(k, end, 24.5, -14, -3.0, "road")
        self.fence(k.shift(d=-13.9), end, 24.5, 1.9)
        out = math.degrees(math.atan2(k.n[0], k.n[2]))
        s.prop("parked-car", *self.place(k, 21.9, -8.3), out + 1.5)
        s.drops.append({"run": "w-n", "side": 0, "from": 19.6, "to": 24.2})
        yard = self.frame("n-w", 0)
        self.low_wall(yard, BACK + 1.5 + depth, 24, 1.9, look, "brick")
        self.flat(yard.shift(y=-0.03), BACK + 1.5 + depth, 24, -13, 0, "concrete")
        self.done["w-n"] = 24.5

    def pub_wall(self, f, w, holes, look, eaves, name):
        s = self.s
        h.wall(s, f, 0, w, 0, 0.5, look, holes, material="plain", tint=PUB_GREEN * 0.55)
        h.wall(s, f, 0, w, 0.5, 2.95, look, holes, material="plain", tint=PUB_GREEN * 1.1)
        h.wall(s, f, 0, w, 2.95, eaves, look, holes, material="plain", tint=look.render)
        s.box(f, 0, w, 0.5, 0.56, 0, 0.05, PUB_GREEN, skip="lhb")
        self.fascia(f, 0.0, w, 2.95, PUB_GREEN, name)
        for hole in holes:
            if hole[2] > 3:
                h.sill(s, f, hole, look.trim)
                h.lintel(s, f, hole, look.trim, 0.22)
        s.box(f, 0, w, 5.95, 6.1, 0, 0.07, look.trim, skip="lh")

    def shop(self):
        """The corner shop: the end of the terrace, built out to the pavement."""
        s, rng = self.s, self.rng
        c0, c1 = BACK + 1.55, 14.2
        f = self.frame("e-n", c0, -1.5, y=KERB - 0.03)
        w, depth, eaves = c1 - c0, 8.0, 5.75
        look = h.Look(rng, brick=RED, trim="#efede6", roof=SLATE_GREY)
        side = Frame(f.at(0, 0, -depth), f.n, -f.a)
        glass = [self.front(f, "shopfront-a", 0.35, 0.95, reveal=SHOP_BLUE), self.front(f, "door-vic-navy", 3.0, 0.1, depth=0.45, reveal=SHOP_BLUE),
                 self.front(f, "shopfront-b", 4.25, 0.95, reveal=SHOP_BLUE)]  # fmt: skip
        h.step(s, f, 2.85, 4.1, 0.1, 0.1)
        up = [self.front(f, "sash-" + rng.choice("ab"), a, 3.75) for a in (0.75, 2.8, 4.85)]
        h.wall(s, f, 0, w, 0, 2.75, look, glass, material="plain", tint=SHOP_BLUE)
        h.wall(s, f, 0, w, 2.75, eaves, look, up)
        round_it = [self.front(side, "shopfront-b", depth - 2.7, 0.95, reveal=SHOP_BLUE)]
        round_it += [self.front(side, "sash-a", 5.2, 3.75), self.front(side, "frosted", 2.4, 3.9)]
        h.wall(s, side, 0, depth - 3.1, 0, eaves, look, round_it)
        h.wall(s, side, depth - 3.1, depth, 0, 2.75, look, round_it, material="plain", tint=SHOP_BLUE)
        h.wall(s, side, depth - 3.1, depth, 2.75, eaves, look, round_it)
        for g, hole in [(f, e) for e in up] + [(side, e) for e in round_it[1:]]:
            h.sill(s, g, hole, look.trim)
            h.lintel(s, g, hole, look.trim, 0.24)
        self.fascia(f, 0, w, 2.75, SHOP_BLUE, "fascia-shop")
        self.fascia(side, depth - 3.1, depth, 2.75, SHOP_BLUE, "fascia-shop")
        pitch = math.radians(36)
        ridge = h.gable_roof(s, f, 0, w, eaves, depth, pitch, look, ends="l")
        s.poly("brick", side.at(0, eaves), side.a, UP, side.n, [(0, 0), (depth, 0), (depth / 2, ridge - eaves - 0.1)], look.brick,
               scale=h.BRICK, shift=(look.shift[0], eaves), density=9)  # fmt: skip
        # Its other side stands a step in front of the terrace
        g = Frame(f.at(w, 0, 0), -f.n, f.a)
        h.wall(s, g, 0, 1.2, 0, eaves + 0.4, look, density=9)
        back = Frame(f.at(0, 0, -depth), f.a, -f.n)
        h.wall(s, back, 0, w, 0, eaves, look, density=5)
        h.gutter(s, f, 0, w, eaves - 0.06, 0.3)
        h.chimney(s, f, 0.05, -depth / 2 - 0.3, ridge - 0.75, ridge + 1.0, look, 0.95, 0.55, 3, rng)
        h.pipe(s, side, 0.4, 0, eaves - 0.35)
        self.awning(f, 0.15, w - 0.15, 2.72)
        # Fruit and vegetables under the awning
        for a0, a1 in ((0.35, 2.55), (4.25, 6.4)):
            s.box(f, a0, a1, 0, 0.42, 0.12, 0.62, srgb("#5c4a35"))
            n = 4
            for i in range(n):
                a = a0 + (a1 - a0) * i / n
                b = a + (a1 - a0) / n
                s.box(f, a + 0.02, b - 0.02, 0.42, 0.55, 0.14, 0.64, srgb("#a98f63"), skip="b")
                fruit = srgb(rng.choice(("#c4641f", "#7d1f1c", "#5f8230", "#c9a227", "#8a9b3a", "#6a2f4a")))
                s.small("plain", [f.at(a + 0.04, 0.555, 0.18), f.at(b - 0.04, 0.555, 0.18), f.at(b - 0.04, 0.555, 0.6), f.at(a + 0.04, 0.555, 0.6)], fruit * 0.25, UP, 0.12)
                for j in range(9):
                    c = f.at(a + 0.1 + (b - a - 0.2) * (j % 3 + rng.uniform(-0.12, 0.12)) / 2, 0.555, 0.24 + 0.15 * (j // 3) + rng.uniform(-0.02, 0.02))
                    self.heap(c, 0.085, fruit * rng.uniform(0.75, 1.15))
        self.forecourt("e-n", "n-e", c1, BACK + 1.5 + depth)
        yard = self.frame("n-e", 0)
        self.low_wall(yard, BACK + 1.5 + depth, 22, 1.8, look, "brick")
        self.flat(yard.shift(y=-0.03), BACK + 1.5 + depth, 22, -13, 0, "concrete")
        self.done["e-n"] = c1

    def heap(self, c, r, tint):
        """A few of the same fruit or vegetable, as one round top."""
        ring = [vec(math.cos(t) * r, 0, math.sin(t) * r) for t in np.linspace(0, math.tau, 7)]
        for p, q in zip(ring, ring[1:]):
            top = c + UP * r * 0.75
            self.s.small("plain", [c + p, c + q, top + q * 0.45, top + p * 0.45], tint * 0.8, p + q, tiny=True)
            self.s.small("plain", [top + p * 0.45, top + q * 0.45, top, top], tint, UP, tiny=True)

    def awning(self, f, a0, a1, y):
        """Striped canvas on a frame."""
        s, out, drop, n = self.s, 1.25, 0.5, 14
        for i in range(n):
            a, b = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n
            tint = srgb("#e9e4d6") if i % 2 else SHOP_BLUE * 1.5
            s.small("plain", [f.at(a, y, 0.12), f.at(b, y, 0.12), f.at(b, y - drop, out), f.at(a, y - drop, out)], tint, UP + f.n * 0.4)
            s.small("plain", [f.at(a, y - 0.02, 0.12), f.at(b, y - 0.02, 0.12), f.at(b, y - drop - 0.02, out), f.at(a, y - drop - 0.02, out)], tint * 0.8, -UP)
            s.small("plain", [f.at(a, y - drop - 0.2, out), f.at(b, y - drop - 0.2, out), f.at(b, y - drop, out), f.at(a, y - drop, out)], tint, f.n)

    # ------------------------------------------------------------------ around them
    def behind(self):
        """Roofs and trees seen over the houses and through the gaps."""
        rng = self.rng
        for sx in (1, -1):
            for sz in (1, -1):
                self.plain_row(Frame(vec(sx * 27, 0, sz * 39), vec(sx, 0, 0), vec(0, 0, -sz)), 22)
                for x in range(24, 70, 11):
                    self.tree(sx * (x + rng.uniform(-3, 3)), sz * rng.uniform(23, 31), rng.uniform(1.1, 1.6))
                for z in range(40, 70, 13):
                    self.tree(sx * rng.uniform(22, 26), sz * (z + rng.uniform(-3, 3)), rng.uniform(1.1, 1.6))

    def furniture(self):
        s, rng = self.s, self.rng
        for lamp in CROSSROADS["signals"]:
            s.prop("traffic-light", lamp["x"], KERB, lamp["z"], 90 if lamp["axis"] == "x" else 0)
        for name, x, z, heading in POSTS:
            s.prop(name, x, KERB, z, heading)
        for run in SIDES:
            f = self.frame(run, 0)
            for _ in range(9 if run[0] in "we" else 6):
                a = rng.uniform(25, 68)
                if not any(d["run"] == run and d["from"] - 1.6 < a < d["to"] + 0.6 for d in s.drops):
                    h.fitting(s, f, "weeds", a, 0, rng.uniform(0.8, 1.7), rng.uniform(0.13, 0.26), rng.uniform(0.02, 0.05), h.WHITE)
        for run in ("w-s", "e-s"):
            h.fitting(s, self.frame(run, CORNER + 0.7), "nameplate", 0, 0.28, 1.45, 0.326, 0.035)


"""What stands at the back of the pavement: `posts` in crossroads.json has to say the same."""
POSTS = [
    ("lamp-post", -58, BACK - 0.22, 180), ("lamp-post", -29.5, BACK - 0.22, 180), ("lamp-post", 24, BACK - 0.22, 180), ("lamp-post", 56, BACK - 0.22, 180),
    ("lamp-post", BACK - 0.22, 33.6, -90), ("lamp-post", BACK - 0.22, 62, -90), ("lamp-post", 0.22 - BACK, -31, 90), ("lamp-post", 0.22 - BACK, -55.5, 90),
    ("post-box", 12.6, BACK - 0.4, 180), ("telegraph-pole", 40, 0.25 - BACK, 0),
    ("sign-street-name", 0.2 - BACK, 17.5, 90), ("sign-street-name", BACK - 0.2, -19.5, -90),
]  # fmt: skip


def level(p):
    """Which copy of a prop to use: the best by the lights, where the learner waits, the lightest at the ends."""
    x, z = abs(p["x"]), abs(p["z"])
    from_road, along = min((x, z), (z, x))
    if p["prop"] == "parked-car" and from_road < HALF:
        return 0
    if p["part"] or from_road > 13 or along > (40 if p["prop"].startswith("tree") else 30):
        return 2
    return 0 if along < 20 and from_road < 7 and not p["prop"].startswith(("bush", "hedge")) else 1
