"""Which house stands where, with its garden, wall, drive, trees and lamp posts."""

import math
import random

import numpy as np

from . import houses as h
from .core import (
    BACK, GIVE_WAY_Z, HALF, KERB, LAYOUT, PAVEMENT, RADIUS, REACH_X, START_Z, UP, Frame, Street,
    srgb, unit, vec,
)  # fmt: skip
from .ground import ARC_X, ARC_Z, FAR_KERB, Ground

"""Boundary line of each run of houses: origin, the way it runs, the way its houses face, and how its kerb is named."""
RUNS = {
    "left": (vec(BACK, 0, 0), vec(0, 0, 1), vec(-1, 0, 0), ("z", 1)),
    "right": (vec(-BACK, 0, 0), vec(0, 0, 1), vec(1, 0, 0), ("z", -1)),
    "far": (vec(0, 0, FAR_KERB + PAVEMENT), vec(1, 0, 0), vec(0, 0, -1), ("far", 0)),
    "near-left": (vec(0, 0, GIVE_WAY_Z - PAVEMENT), vec(1, 0, 0), vec(0, 0, 1), ("near", 1)),
    "near-right": (vec(0, 0, GIVE_WAY_Z - PAVEMENT), vec(-1, 0, 0), vec(0, 0, 1), ("near", -1)),
}

RED, DEEP, BUFF, PLUM, PALE = (1, 1, 1), (0.92, 0.78, 0.72), (1.42, 1.34, 1.05), (0.74, 0.62, 0.62), (1.22, 1.1, 0.95)
SLATE_GREY, BROWN_TILE, RED_TILE = (1.35, 1.35, 1.42), (2.5, 1.75, 1.4), (3.6, 1.9, 1.35)
VIC_DOORS = ["door-vic-red", "door-vic-navy", "door-vic-green"]
NEW_DOORS = ["door-new-white", "door-new-blue", "door-new-grey"]
CONCRETE, TARMAC_DRIVE, BLOCK = srgb("#a7a298"), vec(0.75, 0.75, 0.78), vec(0.95, 0.62, 0.5)
FENCE = srgb("#84705a")
GRAVEL = srgb("#b7a98f")

DESIGNS = {
    "victorian": (h.victorian, 5.0, 2.6),
    "semi": (h.semi, 6.5, 5.2),
    "sixties": (h.sixties, 5.0, 4.6),
    "modern": (h.modern, 5.9, 5.0),
    "edwardian": (h.edwardian, 4.7, 3.6),
}


"""Chunks that come with small things to be seen close by, and others with lighter props for further away."""
SPLIT = ("street-0", "street-1", "street-2", "street-3", "cross-left", "cross-middle", "cross-right")


def chunk(x, z):
    """The stretch of road something belongs to, so that what is behind the learner is not drawn."""
    if z < GIVE_WAY_Z - 9 and (abs(x) < 30 or z < 90):
        return "street-0" if z < -12 else "street-1" if z < 34 else "street-2" if z < 90 else "street-3"
    return "cross-left" if x > 30 else "cross-right" if x < -30 else "cross-middle"


"""Chunks whose large things are drawn with those of another, because they are always seen together."""
JOINED = {"street-3": "cross-middle"}


def near_chunk(where, x, z):
    return f"near-{where}"


class Plan:
    ground = Ground

    def __init__(self, seed=7):
        self.rng = random.Random(seed)
        self.s = Street()
        self.trees = []
        # How far each run of houses has come
        self.done = {}
        self.g = self.ground(self.s)
        self.numbers = {"left": 2, "right": 1, "far": 40, "near-left": 41, "near-right": 14}

    def frame(self, run, c, d=0.0, y=KERB):
        o, along, out, _ = RUNS[run]
        return Frame(o + along * c + out * d + UP * y, along, out)

    # ------------------------------------------------------------------ houses
    def block(self, run, c, design, units, *, brick=RED, roof=SLATE_GREY, renders=("#e4dfd0",), drive=0.0, garden=None, band=None, leave=0, joined="", cars=None):  # fmt: skip
        """
        A terrace or pair starting at `c` along the run; `drive` is the width kept free on both sides. Returns its end.
        `leave`: how many of its first houses stand beyond the seam, where the next section builds them.
        `joined`: the end, l(ow) or h(igh), that leans on a house of the next section. `cars`: whether gardens are drives.
        """
        build, w, deep = DESIGNS[design]
        rng, s = self.rng, self.s
        deep = garden or deep
        at = c + drive
        s.fine = self.near(run, at)
        elsewhere = Street()
        elsewhere.fine, elsewhere.drops = s.fine, s.drops
        self.alley(run, self.done.get(run, c), c)
        self.done[run] = c + units * w + 2 * drive
        width = units * w
        base = self.frame(run, c + drive, -deep)
        looks = []
        for i in range(units):
            pick = {"victorian": VIC_DOORS, "semi": ["door-30s-sage", "door-30s-black"], "edwardian": VIC_DOORS + ["door-30s-sage"]}
            # Neighbours choose their own colours, but not each other's
            doors = [d for d in pick.get(design, NEW_DOORS) if not looks or d != looks[-1].door]
            look = h.Look(rng, brick=brick, render=rng.choice(renders), door=rng.choice(doors), roof=roof)
            if design == "edwardian":
                look.door = rng.choice(["door-30s-sage", "door-30s-black", "door-new-blue"])
            if design == "victorian":
                look.trim = srgb(rng.choice(["#efede6", "#e9e2cf", "#efede6", "#c9b99a", "#dfe3e4"]))
            look.band = band or ("plain", look.render)
            look.gable, look.beams = look.render, design == "semi" and rng.random() < 0.6
            look.number = self.numbers[run]
            self.numbers[run] += 2
            looks.append(look)
            mirrored = i % 2 == 1
            f = base.shift(a=i * w)
            store = elsewhere if i < leave else s
            eaves, _, pitch = build(store, f.mirrored(w) if mirrored else f, w, look)
            if rng.random() < 0.4 and design != "edwardian":
                h.dish(store, f, w * (0.9 if mirrored else 0.1), 4.9)
        depth = 8.0
        first, last = looks[0], looks[-1]
        dark = design in ("victorian", "semi")
        start = leave * w
        h.hidden_box(s, base.shift(a=start), width - start, eaves, depth)
        if design == "semi":
            self.hipped(base, width, eaves, depth, pitch, first)
            top = eaves + depth / 2 * math.tan(pitch)
        else:
            top = h.gable_roof(s, base, start, width, eaves, depth, pitch, first, ends="lh".replace("l" if leave else joined or " ", ""))
        h.gutter(s, base, start, width, eaves - 0.06, 0.3, h.BLACK if dark else h.UPVC * 0.9)
        for a, sign, look, inside in ((start, -1, first, leave or joined == "l"), (width, 1, last, joined == "h")):
            side = dict(material="brick")
            if design in ("semi", "edwardian"):
                side = dict(material="plain", tint=look.render, split=2.6 if design == "semi" else 0.76)
            h.end_wall(elsewhere if inside else s, base, a, sign, eaves, depth, pitch, look, triangle=design != "semi", **side)
        for i in range(0, units + 1, 2 if design != "victorian" else 1):
            if i < leave:
                continue
            h.pipe(s, base, min(max(i * w, 0.12), width - 0.12), 0, eaves - 0.35, h.BLACK if dark else h.UPVC * 0.9)
        self.chimneys(base, design, units, w, depth, top, looks)
        for i in range(units):
            mirrored = i % 2 == 1
            lo = c + drive + i * w - (drive if i == 0 else 0)
            hi = c + drive + (i + 1) * w + (drive if i == units - 1 else 0)
            self.s = elsewhere if i < leave else s
            self.garden(run, lo, hi, deep, looks[i], design, c + drive + i * w, w, mirrored,
                        "low" if i == 0 and drive > 2 else "high" if i == units - 1 and drive > 2 else None, cars)  # fmt: skip
        self.s = s
        return c + width + 2 * drive

    def near(self, run, at):
        """Whether small things show on a house here."""
        return run != "end" and (-12 < at if run in ("left", "right") else abs(at) < 62)

    def alley(self, run, a0, a1):
        """The narrow way between two blocks, closed by a boarded gate."""
        if run == "end" or a1 - a0 < 0.1:
            return
        f = self.frame(run, 0)
        self.flat(f, a0, a1, -14, 0, "concrete")
        self.fence(f.shift(d=-0.06), a0, a1, 1.7)

    def hipped(self, f, w, eaves, depth, pitch, look, over=0.3):
        s = self.s
        run = depth / 2 + over
        length = run / math.cos(pitch)
        y0 = eaves - over * math.tan(pitch) + 0.1
        lo, hi = -over, w + over
        h.slope(s, f, [(lo, 0), (hi, 0), (hi - run, length), (lo + run, length)], over, y0, pitch, look)
        for a, sign in ((0, -1), (w, 1)):
            side = Frame(f.at(a, 0, 0 if sign > 0 else -depth), -f.n * sign, f.a * sign)
            h.slope(s, side, [(-over, 0), (depth + over, 0), (depth / 2, length)], over, y0, pitch, look)
            h.gutter(s, side, 0, depth, eaves - 0.06, 0.3)
        ridge = y0 + run * math.tan(pitch)
        back = [f.at(lo + run, ridge, -depth / 2), f.at(hi - run, ridge, -depth / 2), f.at(hi, y0, -depth - over), f.at(lo, y0, -depth - over)]
        s.small("roof", back, look.roof, UP - f.n, h.SLATE)
        tile = h.ridge_tint(look)
        s.tube(f.at(lo + run, ridge, -depth / 2), f.at(hi - run, ridge, -depth / 2), 0.115, tile, 6)
        for a, b in ((lo, lo + run), (hi, hi - run)):
            s.tube(f.at(a, y0, over), f.at(b, ridge, -depth / 2), 0.1, tile, 5)

    def chimneys(self, f, design, units, w, depth, top, looks):
        rng, s = self.rng, self.s
        spots = {
            "victorian": [(i * w - 0.475, 3) for i in range(1, units)] + [(0.0, 2), (units * w - 0.95, 2)],
            "semi": [(units * w / 2 - 0.6, 4)],
            "edwardian": [(i * w - 0.475, 4) for i in range(1, units, 2)] + [(0.0, 2)],
            "sixties": [],
            "modern": [(units * w - 1.1, 1)] if units == 1 else [],
        }[design]
        for a, pots in spots:
            wide = 0.35 + 0.28 * pots if pots > 1 else 0.6
            h.chimney(s, f, a, -depth / 2 - 0.1 + rng.uniform(-0.3, 0.3), top - 0.75, top + rng.uniform(0.85, 1.2), looks[0], wide, 0.55, pots, rng)

    # ------------------------------------------------------------------ gardens
    def garden(self, run, lo, hi, deep, look, design, house, w, mirrored, drive, cars=None):
        """Everything between the pavement and one front door. `lo`, `hi`, `house` are metres along the run."""
        rng, s = self.rng, self.s
        f = self.frame(run, lo)
        total = hi - lo
        door = {"victorian": 0.79, "semi": 1.25, "sixties": 0.97, "modern": 1.17, "edwardian": 1.05}[design]
        door = house - lo + (w - door if mirrored else door)
        path = [door - 0.5, door + 0.5]
        gaps = [("path", *path)]
        if drive:
            d = (0.35, 3.0) if drive == "low" else (total - 3.0, total - 0.35)
            gaps.append(("drive", *d))
        elif design in ("sixties", "modern") and total > 4.8 and (rng.random() < 0.75 if cars is None else cars):
            # Front garden given over to the car
            d = (door + 0.75, total - 0.15) if door < total / 2 else (0.15, door - 0.75)
            d = (d[0], min(d[1], d[0] + 3.1)) if door < total / 2 else (max(d[0], d[1] - 3.1), d[1])
            gaps.append(("drive", *d))
        gaps.sort(key=lambda g: g[1])
        kind, side = RUNS[run][3]
        surface = rng.choice(["road", "plain", "blocks", "blocks"])
        cover = rng.choice(["grass", "grass", "grass", "gravel", "slabs"]) if design != "victorian" else rng.choice(["slabs", "gravel", "grass", "tiles"])
        flat = lambda a0, a1, what, far=deep: self.flat(f, a0, a1, -far, 0, what)  # noqa: E731
        at = 0.0
        beds = []
        for name, a0, a1 in gaps:
            if a0 > at + 0.02:
                flat(at, a0, cover)
                beds.append((at, a0))
            if name == "drive":
                flat(a0, a1, surface, deep + (7.5 if drive else 0))
                c0, c1 = lo + a0 - 0.1, lo + a1 + 0.1
                s.drops.append(dict(run=kind, side=side, **{"from": c0, "to": c1}))
                if drive:
                    self.drive_end(f, a0, a1, deep, look)
                self.maybe_parked(run, lo + (a0 + a1) / 2, deep, bool(drive))
            else:
                flat(a0, a1, "tiles" if design == "victorian" else rng.choice(["slabs", "concrete"]))
                if s.fine and design != "modern" and rng.random() < 0.5:
                    facing = math.degrees(math.atan2(f.n[0], f.n[2]))
                    s.prop("gate", *self.place(f, (a0 + a1) / 2, -0.12), facing, 0.8)
            at = a1
        if at < total - 0.02:
            flat(at, total, cover)
            beds.append((at, total))
        self.boundary(run, f, beds, design, look, total)
        # Between neighbours: a low wall for terraces, a fence or hedge elsewhere
        if lo > 0 or run != "left":
            self.divider(f, total, deep, design)
        for a0, a1 in beds:
            if a1 - a0 < 1.2:
                continue
            # Bushes under the window and behind the wall
            for _ in range(rng.choice((1, 2, 2, 3))):
                d = rng.choice((-deep + 0.65, -deep + 0.65, -1.0))
                grow = rng.uniform(0.7, 1.25) if d < -1 else rng.uniform(0.75, 1.0)
                s.prop("bush", *self.place(f, rng.uniform(a0 + 0.45, a1 - 0.45), d), rng.uniform(0, 360), grow, tint=self.green())
        self.plant(f, beds, deep, lo)
        if rng.random() < 0.6 and beds:
            a0, a1 = max(beds, key=lambda b: b[1] - b[0])
            if a1 - a0 > 1.0:
                facing = math.degrees(math.atan2(f.n[0], f.n[2]))
                for k in range(rng.choice((1, 2, 2))):
                    s.prop("wheelie-bin", *self.place(f, a0 + 0.42 + k * 0.68, -0.75 - rng.uniform(0, 0.15)), facing + rng.uniform(-14, 14), 1.0)

    def green(self):
        """No two plants are the same green."""
        k = self.rng.uniform(0.7, 1.05)
        warm = self.rng.uniform(-0.12, 0.16)
        return [k * (1 + warm), k, k * self.rng.uniform(0.75, 1.0)]

    def plant(self, f, beds, deep, lo):
        """A tree where the garden is deep enough to keep its crown off the house, and not too often."""
        rng = self.rng
        roomy = [b for b in beds if b[1] - b[0] > 1.3]
        if deep < 4 or not roomy:
            return
        a0, a1 = rng.choice(roomy)
        x, y, z = self.place(f, rng.uniform(a0 + 0.5, a1 - 0.5), -1.15)
        if any(math.hypot(x - q[0], z - q[1]) < 9.5 for q in self.trees) or rng.random() < 0.15:
            return
        self.trees.append((x, z))
        self.s.prop(rng.choice(("tree-a", "tree-a", "tree-b")), x, y, z, rng.uniform(0, 360), rng.uniform(0.62, 0.85), tint=self.green())

    def place(self, f, a, d):
        p = f.at(a, 0, d)
        return float(p[0]), float(p[1]), float(p[2])

    def flat(self, f, a0, a1, d0, d1, what):
        s, rng = self.s, self.rng
        origin = f.at(a0, 0, d0)
        if what == "grass":
            args = ("grass", vec(1, 1, 1) * rng.uniform(0.85, 1.1), 1.7, "ground")
        elif what == "road":
            args = ("road", TARMAC_DRIVE, 2.6, "ground")
        elif what == "blocks":
            args = ("paving", BLOCK * rng.uniform(0.7, 1.0), 2.6, "ground")
        elif what == "slabs":
            args = ("paving", vec(1, 1, 1) * rng.uniform(0.9, 1.1), 3.6, "ground")
        else:
            tint = {"gravel": GRAVEL, "tiles": srgb("#8d6a58"), "plain": CONCRETE, "concrete": CONCRETE}[what]
            args = ("plain", tint * rng.uniform(0.85, 1.1), 1.4, "walls")
        material, tint, scale, page = args
        if material == "paving":
            # Only the slab part of the kerb-and-pavement strip repeats sensibly: keep inside it
            self.slabs(f, a0, a1, d0, d1, tint, small=what == "blocks")
            return
        s.panel(material, origin, f.a, f.n, UP, a1 - a0, d1 - d0, tint, scale=scale, shift=(rng.random() * 3, rng.random() * 3),
                density=9, page=page, kind=f"flat-{what}")  # fmt: skip

    def slabs(self, f, a0, a1, d0, d1, tint, small):
        """Slab paths use the paving picture between v 0.33 and 0.92, which is slabs only."""
        w, d = a1 - a0, d1 - d0
        k = 0.45 if small else 1.0
        rows = max(1, math.ceil(d / (1.24 * k)))
        chart = self.s.chart("ground", w, d, 9, f.at(a0, 0, d0), f.a, f.n, "flat-slabs")
        for i in range(rows):
            t0, t1 = d * i / rows, d * (i + 1) / rows
            st = [(0, t0), (w, t0), (w, t1), (0, t1)]
            points = [f.at(a0 + p, 0, d0 + q) for p, q in st]
            uv = [((0.13 + p / k) / 7.32, 0.374 + (q - t0) / (t1 - t0) * 0.555) for p, q in st]
            self.s.quad("paving", points, uv, tint, UP, chart, st)

    def maybe_parked(self, run, c, deep, beside):
        if self.rng.random() < (0.5 if beside else 0.35) and deep > 4.4:
            f = self.frame(run, c, -deep * 0.5 - (1.6 if beside else 0.05))
            out = math.degrees(math.atan2(f.n[0], f.n[2]))
            kind = self.rng.choice(("parked-car", "parked-car", "parked-car", "parked-car-b"))
            self.s.prop(kind, *self.place(f, 0, 0), out + self.rng.choice((0, 180)) + self.rng.uniform(-2, 2))

    def drive_end(self, f, a0, a1, deep, look):
        """A garage or a tall gate closes the drive beside the house."""
        s, rng = self.s, self.rng
        far = -(deep + 7.5)
        if rng.random() < 0.55:
            g = f.shift(d=far)
            a = (a0 + a1) / 2 - 1.15
            hole = h.opening(s, g, a, 0.03, "garage", rng=rng, reveal=h.WHITE)
            h.wall(s, g, a0 - 0.2, a1 + 0.2, 0, 2.55, look, [hole], density=9)
            s.box(g, a0 - 0.3, a1 + 0.3, 2.55, 2.75, -5, 0.15, h.WHITE * 0.9)
        else:
            self.fence(f.shift(d=-(deep + 2.2)), a0 - 0.3, a1 + 0.3, 1.8)

    def fence(self, f, a0, a1, height, tint=None):
        """Upright boards on a dark gap, as wide panels between posts."""
        s, rng = self.s, self.rng
        tint = FENCE * rng.uniform(0.6, 1.05) if tint is None else tint
        a = a0
        while a < a1 - 0.05:
            b = min(a + 1.83, a1)
            s.panel("fence", f.at(a, 0, 0), f.a, UP, f.n, b - a, height, tint, scale=1.8, shift=(rng.randrange(6) * 0.3, 0), density=9)
            s.box(f, b - 0.05, b + 0.05, 0, height + 0.08, -0.05, 0.05, srgb("#97928a"), skip="b")
            a = b
        s.box(f, a0, a1, height, height + 0.03, -0.03, 0.04, tint * 0.9, skip="lhb")

    def boundary(self, run, f, beds, design, look, total):
        """The wall, hedge or railing along the back of the pavement."""
        s, rng = self.s, self.rng
        style = rng.choice({"victorian": ["brick", "brick", "render", "railing"], "semi": ["brick", "hedge", "brick", "old"],
                            "sixties": ["brick", "open", "hedge"], "modern": ["brick", "hedge", "open"],
                            "edwardian": ["old", "hedge", "brick"]}[design])  # fmt: skip
        height = rng.choice((0.55, 0.7, 0.85))
        for a0, a1 in beds:
            if a1 - a0 < 0.25:
                continue
            if a1 - a0 < 1:
                # Too narrow for a wall between two piers
                self.pier(f, a0, height + 0.28, look, style, a1 - a0)
                continue
            if style == "open":
                # Still solid: a knee-high wall
                height = 0.32
            if style == "hedge" and a1 - a0 > 0.8:
                self.low_wall(f, a0, a1, 0.3, look, "old")
                self.hedge(run, f, a0, a1, -0.5, rng.uniform(1.15, 1.6))
                continue
            self.low_wall(f, a0, a1, height, look, "old" if style == "old" else "render" if style == "render" else "brick")
            if style == "railing":
                n = max(1, round((a1 - a0) / 1.04))
                for i in range(n):
                    h.fitting(s, f, "railing", a0 + (a1 - a0) * i / n, height + 0.05, (a1 - a0) / n, 0.62, -0.11)
        for a0, a1 in beds:
            for a in (a0, a1):
                if 0.3 < a < total - 0.3 and style != "open" and a1 - a0 >= 1:
                    # A little past the end of the wall, so their faces do not flicker through each other
                    x = a - 0.35 if a == a1 else a - 0.01
                    top = height + 0.28
                    self.pier(f, x, top, look, style)

    def low_wall(self, f, a0, a1, height, look, style):
        s = self.s
        material = {"old": "oldbrick", "render": "plain", "brick": "brick"}[style]
        tint = {"old": np.ones(3), "render": look.render, "brick": look.brick * 0.95}[style]
        scale = {"old": 2.4, "render": 2.4, "brick": h.BRICK}[style]
        s.panel(material, f.at(a0, 0, 0), f.a, UP, f.n, a1 - a0, height, tint, scale=scale, shift=(look.shift[0] + a0, 0.15), density=14)
        for a, n in ((a0, -f.a), (a1, f.a)):
            s.small(material, [f.at(a, 0, -0.22), f.at(a, 0, 0), f.at(a, height, 0), f.at(a, height, -0.22)], tint, n, scale)
        s.box(f, a0 - 0.02, a1 + 0.02, height, height + 0.055, -0.25, 0.03, srgb("#a39c8f"), skip="b")

    def pier(self, f, a, top, look, style, w=0.36):
        s = self.s
        material = {"old": "oldbrick", "render": "plain", "hedge": "oldbrick"}.get(style, "brick")
        tint = {"old": np.ones(3), "hedge": np.ones(3), "render": look.render}.get(style, look.brick * 0.95)
        s.box(f, a, a + w, 0, top, -0.33, 0.025, tint, material, skip="tb", scale=2.4)
        s.box(f, a - 0.04, a + w + 0.04, top, top + 0.07, -0.37, 0.06, srgb("#a9a294"), skip="")
        c = f.at(a + w / 2, top + 0.17, -0.165)
        g = [f.at(a - 0.04, top + 0.07, -0.37), f.at(a + w + 0.04, top + 0.07, -0.37), f.at(a + w + 0.04, top + 0.07, 0.04), f.at(a - 0.04, top + 0.07, 0.04)]
        for p, q in zip(g, [*g[1:], g[0]]):
            n = np.cross(q - p, c - p)
            s.small("plain", [p, q, c, c], srgb("#a9a294"), n if n[1] > 0 else -n)

    def hedge(self, run, f, a0, a1, d, height):
        """A run of hedge from a0 to a1; stock.py cuts it into props."""
        self.s.props.append(
            dict(prop="hedge", x=float(f.at((a0 + a1) / 2, 0, d)[0]), y=KERB, z=float(f.at((a0 + a1) / 2, 0, d)[2]),
                 heading=math.degrees(math.atan2(f.n[0], f.n[2])), length=float(a1 - a0), height=float(height), tint=self.green(),
                 part=self.s.part)
        )  # fmt: skip

    def divider(self, f, a, deep, design):
        s, rng = self.s, self.rng
        side = Frame(f.at(a, 0, -deep), f.n, f.a)
        style = rng.choice(["wall", "fence", "hedge"]) if design != "victorian" else "wall"
        if style == "hedge" and deep > 3.4:
            self.hedge("", side, 0.2, deep - 0.4, 0, rng.uniform(1.0, 1.4))
        elif style == "fence":
            height = rng.choice((0.9, 1.2))
            tint = FENCE * rng.uniform(0.6, 1.0)
            for g, m in ((side, 0.02), (Frame(side.o, side.a, -side.n), 0.02)):
                s.panel("fence", g.at(0, 0, m), g.a, UP, g.n, deep - 0.3, height, tint, scale=1.8, density=8)
        else:
            look = h.Look(rng, brick=RED)
            for sign in (1, -1):
                g = Frame(side.at(0, 0, 0.11 * sign), side.a, side.n * sign)
                s.panel("oldbrick", g.o, g.a, UP, g.n, deep - 0.2, 0.7, np.ones(3), scale=2.4, shift=look.shift, density=8)
            s.box(side, 0, deep - 0.2, 0.7, 0.75, -0.14, 0.14, srgb("#a39c8f"), skip="b")

    # ------------------------------------------------------------------ the whole
    def build(self):
        s, rng = self.s, self.rng
        self.street_rows()
        self.junction()
        self.close(vec(0, KERB, START_Z), vec(1, 0, 0), vec(0, 0, 1))
        s.drops[:] = [d for d in s.drops if d["run"] != "none"]
        self.up_to_the_seams()
        self.behind()
        self.furniture()
        self.g.road()
        self.g.pavements()
        self.g.markings(rng)
        self.g.ironwork(rng)
        self.g.wear(rng)
        for car in LAYOUT["parkedCars"]:
            s.prop("parked-car", car["x"], 0.0, car["z"], car["heading"])
        return s

    def street_rows(self):
        cream, white, mint, sand, pink = "#e8e0c8", "#eceae3", "#cfd8cc", "#dcc9a4", "#dfc2b4"
        board = ("plain", srgb("#dfe0dc"))
        hung = ("roof", vec(3.4, 1.75, 1.25))
        z = START_Z + 1.0
        z = self.block("left", z, "sixties", 4, brick=BUFF, roof=BROWN_TILE, band=board)
        z = self.block("left", z + 1.2, "semi", 2, brick=RED, roof=RED_TILE, renders=(cream, white), drive=3.1, band=hung)
        z = self.block("left", z, "semi", 2, brick=DEEP, roof=BROWN_TILE, renders=(white, sand), drive=3.1)
        z = self.block("left", z + 0.2, "modern", 2, brick=BUFF, roof=BROWN_TILE, drive=3.1)
        # The first houses the learner sees: painted and light, because this side stands in its own shade
        z = self.block("left", z + 1.0, "edwardian", 4, brick=PALE, roof=SLATE_GREY, renders=(white, cream, pink, white))
        z = self.block("left", z + 0.2, "victorian", 6, brick=RED)
        z = self.block("left", z + 1.0, "semi", 2, brick=PLUM, roof=RED_TILE, renders=(cream, white), drive=3.1, band=hung)
        z = self.block("left", z, "sixties", 5, brick=PALE, roof=BROWN_TILE, band=("roof", vec(2.9, 1.8, 1.4)))
        z = self.block("left", z + 0.8, "modern", 2, brick=RED, roof=SLATE_GREY, drive=3.1)
        z = self.block("left", z + 0.6, "victorian", 6, brick=PALE)
        self.street_end = {"left": z}
        z = START_Z + 1.0
        z = self.block("right", z, "victorian", 5, brick=PALE)
        z = self.block("right", z + 1.2, "modern", 2, brick=RED, roof=SLATE_GREY, drive=3.1)
        z = self.block("right", z, "semi", 2, brick=RED, roof=BROWN_TILE, renders=(white, cream), drive=3.1, band=hung)
        z = self.block("right", z, "sixties", 4, brick=DEEP, roof=BROWN_TILE, band=board)
        z = self.block("right", z + 1.2, "semi", 2, brick=DEEP, roof=RED_TILE, renders=(sand, white), drive=3.1)
        z = self.block("right", z + 0.2, "victorian", 7, brick=(1.05, 0.9, 0.82))
        z = self.block("right", z + 1.2, "modern", 1, brick=PLUM, roof=BROWN_TILE, drive=3.1)
        z = self.block("right", z, "edwardian", 4, brick=RED, roof=RED_TILE, renders=(cream, white, sand))
        z = self.block("right", z + 1.0, "semi", 2, brick=RED, roof=SLATE_GREY, renders=(white, cream), drive=3.1, band=hung)
        z = self.block("right", z + 0.8, "victorian", 6, brick=DEEP)
        self.street_end["right"] = z
        print("street rows end at", {k: round(v, 1) for k, v in self.street_end.items()}, "of", round(GIVE_WAY_Z - PAVEMENT, 1))
        # The first two of these houses stand on the crossroads, which has them too
        x = self.block("far", -REACH_X - 8, "sixties", 5, brick=RED, roof=BROWN_TILE, leave=2)
        x = self.block("far", x + 1, "semi", 2, brick=DEEP, roof=RED_TILE, renders=(white, cream), drive=3.1)
        x = self.block("far", x, "victorian", 6, brick=PALE)
        x = self.block("far", x + 1.2, "semi", 2, brick=RED, roof=RED_TILE, renders=(cream, white), drive=3.1, band=hung)
        x = self.block("far", x, "modern", 2, brick=BUFF, roof=BROWN_TILE, drive=3.1)
        x = self.block("far", x, "semi", 2, brick=RED, roof=BROWN_TILE, renders=(white, sand), drive=3.1)
        x = self.block("far", x + 1, "edwardian", 4, brick=DEEP, renders=(white, cream, mint))
        x = self.block("far", x + 1, "victorian", 7, brick=RED)
        x = self.block("far", x + 1.2, "semi", 2, brick=PLUM, roof=RED_TILE, renders=(white, cream), drive=3.1)
        for run, first in (("near-left", 33), ("near-right", 31)):
            c = first
            c = self.block(run, c, "semi" if run == "near-left" else "modern", 2, brick=RED, roof=BROWN_TILE, renders=(white, cream), drive=3.1)
            c = self.block(run, c, "sixties" if run == "near-left" else "victorian", 5, brick=PALE, roof=BROWN_TILE if run == "near-left" else SLATE_GREY, band=board)
            c = self.block(run, c + 1, "semi", 2, brick=DEEP, roof=RED_TILE, renders=(cream, white), drive=3.1)

    def junction(self):
        """The corner gardens, whose boundary follows the pavement round."""
        s, rng = self.s, self.rng
        for side, run, near, start in ((1, "left", "near-left", 33), (-1, "right", "near-right", 31)):
            end = self.street_end[run]
            look = h.Look(rng, brick=RED)
            f = self.frame(run, 0)
            if end < ARC_Z:
                self.low_wall(f, end, ARC_Z, 0.85, look, "old")
                self.hedge(run, f, end + 0.1, ARC_Z, -0.55, 1.7)
            steps = np.linspace(0, 1, 7)
            # Just wide enough that its straight pieces leave no gap to the rounder pavement
            inner = (RADIUS - PAVEMENT) / math.cos(math.pi / 24)
            points = []
            for t in steps:
                a = t * math.pi / 2
                points.append(vec(side * (ARC_X - inner * math.cos(a)), KERB, ARC_Z + inner * math.sin(a)))
            for p, q in zip(points, points[1:]):
                n = unit(np.cross(q - p, UP))
                middle = vec(side * ARC_X, KERB, ARC_Z)
                n = n if n @ (p - middle) > 0 else -n
                g = Frame(p, q - p, n)
                self.low_wall(g, 0, float(np.linalg.norm(q - p)), 0.85, look, "old")
                self.hedge(run, g, -0.1, float(np.linalg.norm(q - p)) + 0.02, -0.55, 1.7)
            g = self.frame(near, 0)
            self.low_wall(g, ARC_X, 17.5, 0.85, look, "old")
            self.hedge(near, g, ARC_X, 17.5, -0.55, 1.7)
            self.fence(g, 17.5, start - 0.1, 1.8, FENCE * 0.85)
            # A little lower than the pavement, which rounds the corner over it
            s.panel("grass", f.at(end, -0.03, -28), f.a, f.n, UP, GIVE_WAY_Z - PAVEMENT - end, 28, vec(1, 1, 1) * 0.9,
                    scale=1.7, density=4, page="ground", kind="flat-grass")  # fmt: skip

    def up_to_the_seams(self):
        """The last houses before each crossroads. Built after the rest, whose drives are known to the app."""
        cream, white, mint = "#e8e0c8", "#eceae3", "#cfd8cc"
        c = self.block("far", self.done["far"] + 1.2, "victorian", 3, brick=RED)
        self.alley("far", c, REACH_X)
        c = self.block("near-left", self.done["near-left"] + 1.2, "edwardian", 2, brick=RED, roof=SLATE_GREY, renders=(cream, mint))
        self.alley("near-left", c, REACH_X)
        c = self.block("near-right", self.done["near-right"] + 1.2, "edwardian", 3, brick=DEEP, roof=RED_TILE, renders=(white, cream))
        self.alley("near-right", c, REACH_X)

    def close(self, origin, along, out):
        """Houses, a wall and a hedge close a road beyond where anyone can drive."""
        rng = self.rng
        f = Frame(origin, along, out)
        look = h.Look(rng, brick=RED)
        # In front of the garden walls of the houses there: two walls on one line would both bake black
        self.low_wall(f.shift(d=0.3), -9, 9, 0.8, look, "old")
        self.hedge("", f, -9, 9, -0.6, 1.8)
        RUNS["end"] = (origin - UP * KERB, along, out, ("none", 0))
        self.numbers["end"] = 100
        self.block("end", -10.0, "semi", 2, brick=RED, roof=RED_TILE, renders=("#eceae3",), garden=9)
        # Neighbours of the house that closes the road, so that it does not stand alone
        for a in (-38, 15):
            self.plain_row(Frame(f.at(a, 0, -13), along, out), 16.5)
        self.plain_row(Frame(f.at(-24, 0, -46), along, out), 44)
        for a, d, scale in ((-13, -3, 1.15), (-6, -4, 0.8), (7.5, -3.4, 0.95), (13, -4, 1.25), (-19, -10, 1.4), (20, -12, 1.5), (-11, -24, 1.7),
                            (0, -27, 1.8), (12, -25, 1.6), (-30, -20, 1.7), (31, -21, 1.7), (24, -30, 1.8), (-23, -32, 1.8)):  # fmt: skip
            p = f.at(a, 0, d)
            self.tree(p[0], p[2], scale)

    def tree(self, x, z, scale):
        rng = self.rng
        self.s.prop(rng.choice(("tree-a", "tree-a", "tree-b")), float(x), KERB, float(z), rng.uniform(0, 360), scale, tint=self.green())

    def field(self, x0, x1, z0, z1):
        """What lies under everything, seen through the gaps."""
        self.s.panel("grass", vec(x0, -0.04, z0), vec(1, 0, 0), vec(0, 0, 1), UP, x1 - x0, z1 - z0, vec(0.8, 0.85, 0.75), scale=3.1,
                     density=0.5, page="ground", kind="field", cuts=np.arange(40, x1 - x0 - 1, 40))  # fmt: skip

    def behind(self):
        """Ground, and the roofs of the next streets seen through the gaps."""
        s, rng = self.s, self.rng
        self.field(-REACH_X, REACH_X, -180, 340)
        for side in (1, -1):
            for x in (46, ):
                z = -80.0
                while z < 128:
                    n = rng.choice((2, 3, 4))
                    f = Frame(vec(side * x, 0, z), vec(0, 0, 1), vec(-side, 0, 0))
                    self.plain_row(f, n * 5.5)
                    z += n * 5.5 + rng.uniform(4, 8)
        x = -104.0
        while x < 90:
            n = rng.choice((2, 3, 4))
            self.plain_row(Frame(vec(x, 0, FAR_KERB + 42), vec(1, 0, 0), vec(0, 0, -1)), n * 5.5)
            x += n * 5.5 + rng.uniform(4, 8)

    def plain_row(self, f, width):
        s, rng = self.s, self.rng
        s.fine = False
        look = h.Look(rng, brick=rng.choice((RED, DEEP, BUFF, PALE)), roof=rng.choice((SLATE_GREY, BROWN_TILE, RED_TILE)))
        pitch = math.radians(rng.choice((34, 38)))
        holes = []
        for a in np.arange(1.2, width - 1.6, 2.75):
            holes.append(h.opening(s, f, float(a), 3.4, f"casement-{rng.choice('abc')}", rng=rng))
        h.wall(s, f, 0, width, 0, 5.3, look, holes, density=4)
        h.gable_roof(s, f, 0, width, 5.3, 8, pitch, look)
        h.end_wall(s, f, 0, -1, 5.3, 8, pitch, look, bare=True)
        h.end_wall(s, f, width, 1, 5.3, 8, pitch, look, bare=True)
        h.chimney(s, f, width / 2, -4.2, 5.3 + 4 * math.tan(pitch) - 0.7, 5.3 + 4 * math.tan(pitch) + 1, look, 1.2, 0.55, 3, rng)

    def furniture(self):
        """Trees, lamp posts, signs. Trees stand in the gardens, their crowns over the pavement."""
        s, rng = self.s, self.rng
        tree = self.tree
        for side in (1, -1):
            # Behind the houses, showing over the roofs and through the gaps
            for z in range(-70, 146, 12):
                tree(side * rng.uniform(23, 36), z + rng.uniform(-5, 5), rng.uniform(1.1, 1.75))
            for x in (22, 27, 38, 52, 66, 80, 95):
                tree(side * x, GIVE_WAY_Z - PAVEMENT - rng.uniform(19, 27) if x > 30 else GIVE_WAY_Z - PAVEMENT - rng.uniform(2, 4), rng.uniform(1.1, 1.5) if x > 30 else 0.9)
        for x in range(-104, 108, 13):
            tree(x + rng.uniform(-5, 5), FAR_KERB + PAVEMENT + rng.uniform(20, 32), rng.uniform(1.2, 1.8))
        for z in (-58, -20, 18, 54, 92, 130):
            side = 1 if (z // 36) % 2 else -1
            s.prop("lamp-post", side * (BACK - 0.22), KERB, z, 90 if side < 0 else -90)
        for x in (-88, -52, -20, 22, 56, 90):
            s.prop("lamp-post", x, KERB, FAR_KERB + PAVEMENT - 0.22, 180)
        for z in (36, 100):
            s.prop("telegraph-pole", BACK - 0.25, KERB, z)
        s.prop("post-box", 9.5, KERB, FAR_KERB + PAVEMENT - 0.4, 180)
        s.prop("sign-give-way", HALF + 0.55, KERB, GIVE_WAY_Z - 5.4, 180)
        for side in (1, -1):
            s.prop("sign-20-zone", side * (HALF + 0.45), KERB, 11.5, 180)
        for side, run in ((1, "left"), (-1, "right")):
            f = self.frame(run, 0)
            for _ in range(34):
                a = rng.uniform(-14, 149)
                if not any(d["run"] == "z" and d["side"] == side and d["from"] - 1.6 < a < d["to"] + 0.6 for d in s.drops):
                    h.fitting(s, f, "weeds", a, 0, rng.uniform(0.8, 1.7), rng.uniform(0.13, 0.26), rng.uniform(0.02, 0.05), h.WHITE)
        # Name plates low on the wall at the corner
        for side, run in ((1, "left"), (-1, "right")):
            g = self.frame("near-left" if side > 0 else "near-right", ARC_X + 0.7)
            h.fitting(s, g, "nameplate", 0, 0.28, 1.45, 0.326, 0.035)
        f = self.frame("far", -0.6)
        h.fitting(s, f, "nameplate", 0, 0.12, 1.45, 0.326, 0.05)
