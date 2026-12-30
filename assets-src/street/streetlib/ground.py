"""Road, kerbs, pavement and everything painted or set into them, straight from layout.json."""

import math

import numpy as np

from .atlas import DECALS, corners
from .core import (
    BACK, CROSS_HALF, CROSS_Z, GIVE_WAY_Z, HALF, KERB, LAYOUT, PAVEMENT, RADIUS, REACH_X, START_Z, UP, vec,
)  # fmt: skip

ROAD_TILE = 2.6
STRIP_LENGTH, STRIP_WIDTH = 7.32, 2.2
KERB_WIDTH = 0.125
ARC_Z = GIVE_WAY_Z - RADIUS
ARC_X = HALF + RADIUS
FAR_KERB = CROSS_Z + CROSS_HALF
WHITE = vec(1, 1, 1)

"""Pieces of road and pavement that share one chart: x0, x1, z0, z1, texels per metre."""
REGIONS = [
    (-BACK, BACK, START_Z, -34, 9),
    (-BACK, BACK, -34, -8, 16),
    *[(-BACK, BACK, z, z + 38.5, 27) for z in (-8, 30.5, 69)],
    (-BACK, BACK, 107.5, 146, 27),
    (-14, 14, 146, FAR_KERB + PAVEMENT, 27),
    *[
        (min(s * a, s * b), max(s * a, s * b), GIVE_WAY_Z - PAVEMENT, FAR_KERB + PAVEMENT, density)
        for s in (1, -1)
        for a, b, density in ((14, 52, 24), (52, 82, 16), (82, REACH_X, 14))
    ],
]
Z_CUTS = sorted({r[2] for r in REGIONS[:7]} | {r[3] for r in REGIONS[:6]})
X_CUTS = sorted({v for r in REGIONS[7:] for v in r[:2]} | {-14, 14})


def length(stations):
    return sum(float(np.linalg.norm(b[0] - a[0])) for a, b in zip(stations, stations[1:]))


class Ground:
    regions = REGIONS

    def __init__(self, street):
        self.s = street
        self.region_charts = [
            street.chart("ground", x1 - x0, z1 - z0, density, (x0, 0, z0), (1, 0, 0), (0, 0, 1), "street")
            for x0, x1, z0, z1, density in self.regions
        ]

    def lit(self, points):
        """The chart under some points and where they are on it."""
        p = np.asarray(points, float)
        x, z = p[:, 0].mean(), p[:, 2].mean()
        for chart, (x0, x1, z0, z1, _) in zip(self.region_charts, self.regions):
            if x0 <= x <= x1 and z0 <= z <= z1:
                st = np.stack([np.clip(p[:, 0], x0, x1) - x0, np.clip(p[:, 2], z0, z1) - z0], -1)
                return chart, st
        raise SystemExit(f"no light map under {x:.1f}, {z:.1f}")

    def flat(self, material, points, uvs, tint=WHITE, **flags):
        chart, st = self.lit(points)
        self.s.quad(material, points, uvs, tint, UP, chart, st, **flags)

    # ---------------------------------------------------------------- road
    def road(self):
        def patch(x0, x1, z0, z1):
            p = [(x0, 0, z0), (x1, 0, z0), (x1, 0, z1), (x0, 0, z1)]
            self.flat("road", p, [(x / ROAD_TILE, z / ROAD_TILE) for x, _, z in p])

        zs = [z for z in Z_CUTS if z < GIVE_WAY_Z] + [ARC_Z, GIVE_WAY_Z]
        zs = sorted(set(zs))
        for a, b in zip(zs, zs[1:]):
            patch(-HALF, HALF, a, b)
        xs = X_CUTS
        for a, b in zip(xs, xs[1:]):
            patch(a, b, GIVE_WAY_Z, FAR_KERB)
        for side in (1, -1):
            hub = (side * HALF, 0, GIVE_WAY_Z)
            points = [self.arc_point(side, t, 0)[0] for t in np.linspace(0, 1, 13)]
            for a, b in zip(points, points[1:]):
                p = [hub, a, b, b]
                self.flat("road", p, [(q[0] / ROAD_TILE, q[2] / ROAD_TILE) for q in p])

    # ---------------------------------------------------------------- kerb and pavement
    def arc_point(self, side, t, back):
        """A point `t` of the way round the corner (0 on the street, 1 on the cross road)."""
        angle = t * math.pi / 2
        r = RADIUS - back
        x = ARC_X - r * math.cos(angle)
        z = ARC_Z + r * math.sin(angle)
        return vec(side * x, 0, z), vec(side * math.cos(angle), 0, -math.sin(angle))

    def pavements(self):
        for side in (1, -1):
            straight = [(vec(side * HALF, 0, z), vec(side, 0, 0)) for z in self.stations(side, "z", Z_CUTS, START_Z, ARC_Z)]
            curve = [self.arc_point(side, t, 0) for t in np.linspace(0, 1, 13)[1:]]
            away = [
                (vec(side * x, 0, GIVE_WAY_Z), vec(0, 0, -1))
                for x in self.stations(side, "near", [abs(x) for x in X_CUTS], ARC_X, REACH_X)[1:]
            ]
            # Slabs are counted from the seam, where those of the crossroads carry on
            self.strip(straight + curve + away, -length(straight + curve + away))
        far = [(vec(x, 0, FAR_KERB), vec(0, 0, 1)) for x in self.stations(0, "far", X_CUTS, -REACH_X, REACH_X)]
        self.strip(far)

    def stations(self, side, run, cuts, start, end):
        points = {start, end, *(c for c in cuts if start < c < end)}
        for drop in self.s.drops:
            if drop["run"] == run and drop["side"] == side:
                a, b = drop["from"], drop["to"]
                points |= {p for p in (a - 0.9, a, b, b + 0.9) if start < p < end}
        points = sorted(points)
        return [p for p, q in zip(points, [*points[1:], 1e9]) if q - p > 0.02]

    def kerb_height(self, p, back):
        run = "z" if abs(back[0]) == 1 else "near" if back[2] == -1 else "far" if back[2] == 1 else None
        along = p[2] if run == "z" else abs(p[0]) if run == "near" else p[0]
        return self.dropped(run, 0 if run == "far" else math.copysign(1, p[0]), along)

    def dropped(self, run, side, along):
        """The height of the kerb there, which dips in front of a drive."""
        for drop in self.s.drops:
            if drop["run"] == run and drop["side"] == side:
                outside = max(drop["from"] - along, along - drop["to"], 0)
                if outside < 0.9:
                    return 0.025 + (KERB - 0.025) * outside / 0.9
        return KERB

    def strip(self, stations, start=0.0, flow=1, wide=PAVEMENT):
        """Kerb and slabs along `stations`: points on the kerb with the way back from the road. `flow` -1 counts slabs down."""
        s = start
        at = lambda q, back, d, y: q + back * d + UP * y  # noqa: E731
        for (p0, b0), (p1, b1) in zip(stations, stations[1:]):
            h0, h1 = self.kerb_height(p0, b0), self.kerb_height(p1, b1)
            e = s + flow * np.linalg.norm(p1 - p0)
            u0, u1 = s / STRIP_LENGTH, e / STRIP_LENGTH
            v = lambda d: d / STRIP_WIDTH  # noqa: E731
            face = [at(p0, b0, 0, -0.02), at(p1, b1, 0, -0.02), at(p1, b1, 0.012, h1), at(p0, b0, 0.012, h0)]
            # Lit like the kerb's top just behind it, darker by how much less it faces the light
            chart, st = self.lit([at(p0, b0, 0.06, 0), at(p1, b1, 0.06, 0), at(p1, b1, 0.09, 0), at(p0, b0, 0.09, 0)])
            out = -(b0 + b1) / 2
            shade = 0.42 + 0.5 * max(0.0, float(out @ vec(*LAYOUT["sunDirection"])) / 0.62)
            tint = np.array([[shade * 0.6] * 3] * 2 + [[shade] * 3] * 2)
            self.s.quad("paving", face, [(u0, v(0)), (u1, v(0)), (u1, v(0.1)), (u0, v(0.1))], tint, out, chart, st, bake=False)
            level = lambda d, h: h if d <= KERB_WIDTH else h + (KERB - h) * min(1, (d - KERB_WIDTH) / 0.9)  # noqa: E731
            edges = [0.012, KERB_WIDTH, KERB_WIDTH + 0.9, wide] if min(h0, h1) < KERB else [0.012, KERB_WIDTH, wide]
            for a, b in zip(edges, edges[1:]):
                p = [at(p0, b0, a, level(a, h0)), at(p1, b1, a, level(a, h1)), at(p1, b1, b, level(b, h1)), at(p0, b0, b, level(b, h0))]
                self.flat("paving", p, [(u0, v(0.1 + a)), (u1, v(0.1 + a)), (u1, v(0.1 + b)), (u0, v(0.1 + b))])
            s = e

    # ---------------------------------------------------------------- laid on top
    def decal(self, name, x, z, width, length, turn=0.0, y=0.0, part=(0, 0, 1, 1), tint=WHITE):
        """`length` runs along +Z when not turned; the picture's top points that way."""
        c, s = math.cos(turn), math.sin(turn)
        p = []
        # Seen from above with +Z up the picture, +X is on the left
        for a, b in ((0.5, -0.5), (-0.5, -0.5), (-0.5, 0.5), (0.5, 0.5)):
            dx, dz = a * width, b * length
            p.append((x + dx * c + dz * s, y + 0.003, z - dx * s + dz * c))
        self.flat("decals", p, corners("decals", name, part), tint, bake=False)

    def line(self, name, x, z, width, length, turn, rng):
        """A painted line, cut from a random part of the worn strip, which lies sideways."""
        share = min(1.0, length / DECALS[name][0])
        start = rng.uniform(0, 1 - share)
        a, b, c, d = corners("decals", name, (start, 0, start + share, 1))
        co, si = math.cos(turn), math.sin(turn)
        p = []
        for u, v in ((0.5, -0.5), (0.5, 0.5), (-0.5, 0.5), (-0.5, -0.5)):
            dx, dz = u * width, v * length
            p.append((x + dx * co + dz * si, 0.003, z - dx * si + dz * co))
        self.flat("decals", p, [a, b, c, d], bake=False)

    def markings(self, rng):
        quarter = math.pi / 2
        # Centre line: 2 m marks and 4 m gaps; the last 26 m longer marks that warn of the junction
        z = START_Z + 2
        while z < GIVE_WAY_Z - 3:
            warning = z > GIVE_WAY_Z - 27
            length = 4 if warning else 2
            if z + length < GIVE_WAY_Z - 1.2:
                self.line("white", rng.uniform(-0.015, 0.015), z + length / 2, 0.1, length, 0, rng)
            z += 6
        for side in (1, -1):
            x = 13.0
            while x < REACH_X:
                # The crossroads paints the rest of the mark on the seam
                long = min(2, REACH_X - x)
                self.line("white", side * (x + long / 2), CROSS_Z, 0.1, long, quarter, rng)
                x += 6
        # Give way: two rows of 600 mm marks with 300 mm gaps, 200 mm wide and 300 mm apart,
        # from the kerb to the centre line; the learner's half only
        for row in (0, 1):
            x = 0.15
            while x < HALF + 0.9:
                self.line("white", x + 0.3, GIVE_WAY_Z - 0.12 - row * 0.5, 0.2, 0.6, quarter, rng)
                x += 0.9
        # The painted triangle, 3.75 m by 1.25 m, point towards the driver
        x, base, tip = HALF / 2 + 0.05, GIVE_WAY_Z - 2.6, GIVE_WAY_Z - 6.35
        self.line("white", x, base - 0.1, 0.2, 1.25, quarter, rng)
        lean = math.atan2(0.625 - 0.075, base - tip)
        for sign in (1, -1):
            self.line("white", x + sign * 0.29, (base + tip) / 2, 0.15, 3.7, sign * lean, rng)
        # No parking near the junction: two yellow lines by the kerb
        for side in (1, -1):
            for offset in (0.27, 0.42):
                for z in np.arange(GIVE_WAY_Z - 16, ARC_Z - 0.1, 2.5):
                    length = min(2.5, ARC_Z - z)
                    self.line("yellow", side * (HALF - offset), z + length / 2, 0.06, length, 0, rng)
                steps = np.linspace(0, 1, 9)
                for a, b in zip(steps, steps[1:]):
                    p, q = self.arc_point(side, a, -offset)[0], self.arc_point(side, b, -offset)[0]
                    m, d = (p + q) / 2, q - p
                    self.line("yellow", m[0], m[2], 0.06, np.linalg.norm(d) + 0.01, math.atan2(d[0], d[2]), rng)
                for x in np.arange(ARC_X, ARC_X + 6, 2.0):
                    self.line("yellow", side * (x + 1), GIVE_WAY_Z + offset, 0.06, 2, quarter, rng)
        # The painted 20 is stretched so that a driver reads it as a circle
        self.decal("roundel", HALF / 2, 17, 1.35, 3.4)
        self.decal("roundel", -HALF / 2, 143, 1.35, 3.4, math.pi)

    def ironwork(self, rng):
        for z in (-14, 21, 47.5, 83, 119, 146.5):
            self.decal("manhole", rng.choice((0.9, -1.1, 1.3)), z, 0.7, 0.7, rng.uniform(-0.05, 0.05))
        for z in (9, 58.5, 101):
            self.decal("manhole-long", -1.9, z, 0.98, 0.5, math.pi / 2)
        for x in (-31, -9, 24, 47):
            self.decal("manhole", x, CROSS_Z + 1.2, 0.7, 0.7)
        for side in (1, -1):
            for z in (-22, 12.5, 49, 88, 126, 147):
                self.decal("gully", side * (HALF - 0.24), z + side * 1.4, 0.44, 0.48)
            for x in (16, 45, 70):
                self.decal("gully", side * x, GIVE_WAY_Z + 0.24, 0.48, 0.44)
                self.decal("gully", side * (x + 5), FAR_KERB - 0.24, 0.48, 0.44)
            for z in (4.3, 27, 39.2, 63, 77, 96, 113.6, 133):
                self.decal("manhole-long", side * (BACK - rng.uniform(0.6, 1.1)), z + side, 0.9, 0.45, math.pi / 2, y=KERB)
                self.decal("stopcock", side * (BACK - 0.35), z + 5.5 * side, 0.17, 0.17, y=KERB)

    def wear(self, rng):
        """Cracks, tar over old joints and fallen leaves along the kerb."""
        for _ in range(26):
            z = rng.uniform(-6, 150)
            self.line("crack", rng.uniform(-3, 3), z, rng.uniform(0.3, 0.45), 2, rng.uniform(-0.6, 0.6), rng)
        # Sealed joints: short runs with gaps, never a line down the whole road
        for x, z0, z1 in ((0.4, 9, 22), (-1.75, 33, 44), (0.35, 66, 78), (0.3, 97, 106), (1.95, 126, 134)):
            z = z0
            while z < z1:
                length = rng.uniform(1.6, 3.9)
                self.line("tar", x + rng.uniform(-0.05, 0.05), z + length / 2, rng.uniform(0.06, 0.11), length, rng.uniform(-0.03, 0.03), rng)
                z += length + rng.choice((-0.1, 0.4, 1.6))
        for z in (36.5, 70, 131):
            for x in (-1.85, 1.8):
                if rng.random() < 0.8:
                    self.line("tar", x, z + rng.uniform(-0.1, 0.1), 0.09, 3.4, math.pi / 2 + rng.uniform(-0.05, 0.05), rng)
