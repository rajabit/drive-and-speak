"""
Stage 3: windows and doors, modelled in full and photographed straight on into one sheet.
Even light from all sides leaves only the shade of the shape itself; the street's own light is
multiplied in later. The second picture marks the glass, which the app makes reflect.
"""

import math
import random
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from streetlib import atlas, blend, core  # noqa: E402
from streetlib.core import srgb  # noqa: E402
from streetlib.pictures import load, resize, save, to_srgb  # noqa: E402

WIDTH, HEIGHT, DENSITY = atlas.SHEETS["openings"]
scene = blend.reset(192, denoise=True)
scene.cycles.max_bounces = 6
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)

"""Colours; the second value says whether it is seen through glass."""
COLOURS = {
    "frame": (srgb("#eeefec"), 0), "paint": (srgb("#e9e6dc"), 0), "gasket": (srgb("#2c2d2f"), 0),
    "gold": (srgb("#b08d4a"), 0), "chrome": (srgb("#9da1a5"), 0), "black": (srgb("#1b1c1f"), 0),
    "red": (srgb("#7c1a1c"), 0), "navy": (srgb("#1c2c49"), 0), "green": (srgb("#1f3b30"), 0),
    "sage": (srgb("#8a9a84"), 0), "blue": (srgb("#4b7193"), 0), "grey": (srgb("#50565c"), 0), "white": (srgb("#e8e8e4"), 0),
    "room": (srgb("#6b6358"), 1), "floor": (srgb("#4a3a2c"), 1), "sill": (srgb("#d9d6cc"), 1),
    "linen": (srgb("#d8d0bd"), 1), "slate-cloth": (srgb("#6d7680"), 1), "rust-cloth": (srgb("#9a5a3f"), 1),
    "sage-cloth": (srgb("#8c9a83"), 1), "net": (srgb("#a9aba6"), 1), "blind": (srgb("#c4c0b4"), 1),
    "shade": (srgb("#e3cfa4"), 1), "pot": (srgb("#a9552f"), 1), "leaf": (srgb("#3f6a30"), 1), "vase": (srgb("#5d7fa0"), 1),
    "frost": (srgb("#8d999b"), 1), "hall": (srgb("#4d4a45"), 1), "amber": (srgb("#a8702c"), 1), "ruby": (srgb("#7a2a2a"), 1),
}  # fmt: skip
MATERIALS = {}


def paint(key):
    if key not in MATERIALS:
        MATERIALS[key] = blend.diffuse(key, COLOURS[key][0])
    return MATERIALS[key]


class Item:
    """Builds inside one rectangle of the sheet. x and y from its lower left, z towards the viewer."""

    def __init__(self, name):
        self.name = name
        self.x, self.y, self.w, self.h = atlas.PLACED["openings"][name]
        self.rng = random.Random(name)

    def put(self, o, key):
        o.data.materials.append(paint(key))
        o.location.x += self.x
        o.location.y += self.y
        return o

    def box(self, x0, x1, y0, y1, z0, z1, key, bevel=0.004):
        p = [(x, y, z) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)]
        f = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
        o = self.put(blend.mesh("box", p, f), key)
        if bevel:
            m = o.modifiers.new("bevel", "BEVEL")
            m.width, m.segments = bevel, 2
        return o

    def ring(self, x0, x1, y0, y1, t, z0, z1, key, bevel=0.005):
        self.box(x0, x1, y0, y0 + t, z0, z1, key, bevel)
        self.box(x0, x1, y1 - t, y1, z0, z1, key, bevel)
        # Bars that shared a corner would leave a black square there
        self.box(x0, x0 + t, y0 + t, y1 - t, z0, z1, key, bevel)
        self.box(x1 - t, x1, y0 + t, y1 - t, z0, z1, key, bevel)

    def cloth(self, x0, x1, y0, y1, z, key, folds=9, deep=0.022, gather=0.0):
        """A hanging curtain; `gather` pulls its middle towards x0 (or x1 when negative)."""
        n, m = folds * 8, 14
        phase, p, f = self.rng.uniform(0, 6), [], []
        for j in range(m + 1):
            v = j / m
            tie = abs(gather) * math.exp(-(((v - 0.42) / 0.3) ** 2))
            for i in range(n + 1):
                u = i / n
                s = u * (1 - tie) if gather >= 0 else 1 - (1 - u) * (1 - tie)
                fold = math.sin(u * folds * math.tau + phase + 0.5 * math.sin(v * 3)) + 0.4 * math.sin(u * folds * 2.7 * math.tau)
                p.append((x0 + (x1 - x0) * s, y0 + (y1 - y0) * v, z + deep * fold))
        for j in range(m):
            for i in range(n):
                a = j * (n + 1) + i
                f.append((a, a + 1, a + n + 2, a + n + 1))
        o = self.put(blend.mesh("cloth", p, f), key)
        for q in o.data.polygons:
            q.use_smooth = True

    def ball(self, x, y, z, r, key, tall=1.0):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=r, location=(x, y, z))
        o = bpy.context.object
        o.scale.y = tall
        for q in o.data.polygons:
            q.use_smooth = True
        return self.put(o, key)

    # ------------------------------------------------------------ rooms
    def room(self, x0, x1, y0, y1, deep=1.6, key="room"):
        """What is behind the glass: a dim box, open towards the viewer."""
        z = -0.075
        p = [(x, y, d) for d in (-deep, z) for y in (y0, y1) for x in (x0, x1)]
        f = [(0, 1, 3, 2), (0, 2, 6, 4), (1, 5, 7, 3), (2, 3, 7, 6)]
        self.put(blend.mesh("room", p, f), key)
        self.put(blend.mesh("floor", p, [(0, 4, 5, 1)]), "sill")

    def dress(self, x0, x1, y0, y1, style):
        """Curtains, blinds and things on the sill."""
        rng, w = self.rng, x1 - x0
        self.room(x0, x1, y0, y1)
        z = -0.17
        if style == "drapes":
            key = rng.choice(["linen", "slate-cloth", "rust-cloth", "sage-cloth"])
            part = w * rng.uniform(0.16, 0.24)
            self.cloth(x0, x0 + part, y0, y1, z, key, 4, 0.03, 0.12)
            self.cloth(x1 - part, x1, y0, y1, z, key, 4, 0.03, -0.12)
        elif style == "nets":
            # Not up to the top, or in the sun the whole window looks like a white board
            self.cloth(x0, x1, y0, y1 - (y1 - y0) * rng.uniform(0.08, 0.3), z, "net", int(w * 13) + 2, 0.013)
            self.cloth(x0, x0 + w * 0.12, y0, y1, z + 0.045, "linen", 3, 0.02)
            self.cloth(x1 - w * 0.12, x1, y0, y1, z + 0.045, "linen", 3, 0.02)
        elif style == "half":
            # Net below, open above, curtains at the sides
            self.cloth(x0, x1, y0, y0 + (y1 - y0) * 0.48, z, "net", int(w * 14) + 2, 0.012)
            self.cloth(x0, x0 + w * 0.17, y0, y1, z + 0.045, "rust-cloth", 3, 0.025)
            self.cloth(x1 - w * 0.17, x1, y0, y1, z + 0.045, "rust-cloth", 3, 0.025)
        elif style == "venetian":
            y = y1 - 0.02
            while y > y0:
                self.box(x0 + 0.01, x1 - 0.01, y - 0.004, y + 0.012, z, z + 0.022, "blind", 0)
                y -= 0.03
            for x in (x0 + w * 0.2, x1 - w * 0.2):
                self.box(x, x + 0.006, y0, y1, z + 0.02, z + 0.026, "blind", 0)
        elif style == "roller":
            low = y1 - (y1 - y0) * rng.uniform(0.3, 0.5)
            self.box(x0, x1, low, y1, z, z + 0.004, "blind", 0)
            self.box(x0, x1, low - 0.018, low, z - 0.004, z + 0.012, "sill", 0.003)
        if style in ("drapes", "roller", "half"):
            what = rng.choice(["plant", "vase", "lamp", "none"])
            x = x0 + w * rng.uniform(0.35, 0.65)
            if what == "plant":
                self.box(x - 0.05, x + 0.05, y0, y0 + 0.1, -0.15, -0.1, "pot", 0.01)
                for _ in range(16):
                    self.ball(x + rng.gauss(0, 0.07), y0 + 0.19 + rng.gauss(0, 0.06), -0.13 + rng.gauss(0, 0.02), rng.uniform(0.015, 0.03), "leaf", 1.6)
            elif what == "vase":
                self.ball(x, y0 + 0.08, -0.14, 0.05, "vase", 1.6)
            elif what == "lamp":
                self.box(x - 0.012, x + 0.012, y0, y0 + 0.2, -0.24, -0.22, "gold", 0.002)
                self.box(x - 0.1, x + 0.1, y0 + 0.2, y0 + 0.38, -0.28, -0.2, "shade", 0.02)

    # ------------------------------------------------------------ frames
    def pane(self, x0, x1, y0, y1, z=0.0, key="frame", t=0.05, lead=False):
        """One opening sash of a plastic window: frame, dark rubber seal, bars."""
        self.ring(x0, x1, y0, y1, t, z - 0.055, z, key, 0.009)
        self.ring(x0 + t - 0.002, x1 - t + 0.002, y0 + t - 0.002, y1 - t + 0.002, 0.006, z - 0.055, z - 0.014, "gasket", 0)
        if lead:
            step = 0.13
            for i in range(1, round((x1 - x0) / step)):
                x = x0 + (x1 - x0) * i / round((x1 - x0) / step)
                self.box(x - 0.004, x + 0.004, y0 + t, y1 - t, z - 0.035, z - 0.028, "grey", 0)
            for i in range(1, round((y1 - y0) / step)):
                y = y0 + (y1 - y0) * i / round((y1 - y0) / step)
                self.box(x0 + t, x1 - t, y - 0.004, y + 0.004, z - 0.035, z - 0.028, "grey", 0)

    def casement(self, columns, lights, style, lead=False):
        """`columns`: share of the width each; `lights`: which of them have a small pane above."""
        w, h, t = self.w, self.h, 0.055
        self.ring(0, w, 0, h, t, -0.075, -0.018, "frame", 0.008)
        inner = w - 2 * t
        x = t
        for share, light in zip(columns, lights):
            e = x + inner * share
            split = h - t - 0.36 if light else h - t
            self.pane(x - 0.012, e + 0.012, t - 0.012, split + 0.012, lead=lead == "all")
            if light:
                self.pane(x - 0.012, e + 0.012, split - 0.012, h - t + 0.012, lead=bool(lead))
            x = e
            if x < w - t - 0.02:
                self.box(x - 0.02, x + 0.02, t, h - t, -0.075, -0.02, "frame", 0.006)
        self.dress(t, w - t, t, h - t, style)

    def sash(self, style, bars=1):
        w, h, t = self.w, self.h, 0.045
        self.ring(0, w, 0, h, t, -0.09, 0.0, "paint", 0.006)
        half = h * 0.5
        for y0, y1, z in ((half - 0.02, h - t, -0.015), (t, half + 0.02, -0.05)):
            self.ring(t, w - t, y0, y1, 0.048, z - 0.04, z, "paint", 0.007)
            for i in range(1, bars + 1):
                x = t + (w - 2 * t) * i / (bars + 1)
                self.box(x - 0.011, x + 0.011, y0, y1, z - 0.034, z - 0.006, "paint", 0.004)
        for x in (t + 0.02, w - t - 0.05):
            self.box(x, x + 0.03, half - 0.075, half - 0.02, -0.05, -0.02, "paint", 0.008)
        self.dress(t, w - t, t, h - t, style)

    # ------------------------------------------------------------ doors
    def slab(self, x0, x1, y0, y1, key, panels):
        """A door with sunk panels, each with a raised middle; a panel of 'glass' is see-through."""
        z = -0.05
        xs, ys = sorted({x0, x1, *(v for p in panels for v in p[:2])}), sorted({y0, y1, *(v for p in panels for v in p[2:4])})
        for a, b in zip(xs, xs[1:]):
            for c, d in zip(ys, ys[1:]):
                if not any(p[0] < (a + b) / 2 < p[1] and p[2] < (c + d) / 2 < p[3] for p in panels):
                    self.box(a, b, c, d, z - 0.045, z, key, 0)
        for a, b, c, d, kind in panels:
            self.ring(a, b, c, d, 0.02, z - 0.03, z + 0.007, key, 0.009)
            if kind == "solid":
                self.box(a, b, c, d, z - 0.05, z - 0.02, key, 0)
                self.box(a + 0.045, b - 0.045, c + 0.045, d - 0.045, z - 0.03, z - 0.006, key, 0.013)
            else:
                self.box(a, b, c, d, z - 0.05, z - 0.03, kind, 0)
        self.box(x0 - 0.02, x1 + 0.02, y0 - 0.02, y0 - 0.002, z - 0.03, z + 0.03, "chrome", 0.004)

    def frame(self, key="frame", top=None, t=0.06):
        h = top or self.h
        for x in (0, self.w - t):
            self.box(x, x + t, 0.035, h - t, -0.09, 0, key, 0.008)
        self.box(0, self.w, h - t, h, -0.09, 0, key, 0.008)
        self.box(-0, self.w, 0, 0.035, -0.09, 0.01, "chrome" if key == "frame" else "paint", 0.004)
        self.put(blend.mesh("back", [(0, 0, -0.2), (self.w, 0, -0.2), (self.w, self.h, -0.2), (0, self.h, -0.2)], [(0, 1, 2, 3)]), "hall")

    def furniture(self, x, letter_y, key="gold", knocker=None):
        z = -0.05
        middle = self.w / 2
        self.box(middle - 0.13, middle + 0.13, letter_y, letter_y + 0.055, z, z + 0.012, key, 0.004)
        self.box(middle - 0.1, middle + 0.1, letter_y + 0.013, letter_y + 0.042, z + 0.008, z + 0.016, key, 0.004)
        self.box(x - 0.018, x + 0.018, 0.92, 1.14, z, z + 0.012, key, 0.006)
        self.ball(x, 1.03, z + 0.05, 0.024, key)
        self.ball(x, 1.38, z + 0.01, 0.018, key)
        if knocker:
            self.box(middle - 0.02, middle + 0.02, knocker, knocker + 0.13, z, z + 0.03, key, 0.01)

    def victorian_door(self, colour):
        w, t, top = self.w, 0.065, 2.08
        self.frame("paint", None, t)
        self.box(t, w - t, top, top + 0.07, -0.09, -0.006, "paint", 0.008)
        self.put(blend.mesh("fan", [(t, top, -0.15), (w - t, top, -0.15), (w - t, self.h - t, -0.15), (t, self.h - t, -0.15)], [(0, 1, 2, 3)]), "hall")
        for i in (1, 2):
            x = t + (w - 2 * t) * i / 3
            self.box(x - 0.01, x + 0.01, top + 0.07, self.h - t, -0.075, -0.045, "paint", 0.003)
        a, b, m = t + 0.1, w - t - 0.1, w / 2
        glass = "frost" if colour != "navy" else "solid"
        self.slab(t, w - t, 0.04, top, colour, [
            (a, m - 0.05, 1.16, 1.95, glass), (m + 0.05, b, 1.16, 1.95, glass),
            (a, m - 0.05, 0.2, 0.92, "solid"), (m + 0.05, b, 0.2, 0.92, "solid")])  # fmt: skip
        self.furniture(b + 0.05, 1.0, "gold", 1.5 if glass == "solid" else None)

    def thirties_door(self, colour):
        w = self.w
        side = 0.0
        self.frame("paint")
        a, b = 0.06 + side, w - 0.06
        n = 4
        panels = []
        for i in range(n):
            x0 = a + 0.13 + (b - a - 0.26) * i / n
            x1 = a + 0.13 + (b - a - 0.26) * (i + 1) / n
            tall = (1.72, 1.8, 1.8, 1.72)[i]
            panels.append((x0 + 0.012, x1 - 0.012, 1.42, tall, ("ruby", "amber", "frost", "amber")[(i + (colour == "sage")) % 4]))
        panels += [(a + 0.13 + (b - a - 0.26) * i / 3 + 0.015, a + 0.13 + (b - a - 0.26) * (i + 1) / 3 - 0.015, 0.2, 1.1, "solid") for i in range(3)]
        self.slab(a, b, 0.04, 2.04, colour, panels)
        self.furniture(b - 0.065, 1.2)

    def new_door(self, colour):
        w = self.w
        self.frame()
        a, b = 0.06, w - 0.06
        if colour == "white":
            panels = [(a + 0.14, b - 0.14, 1.3, 1.86, "frost"), (a + 0.12, w / 2 - 0.03, 0.2, 1.0, "solid"), (w / 2 + 0.03, b - 0.12, 0.2, 1.0, "solid")]
        elif colour == "blue":
            panels = [(w / 2 - 0.09, w / 2 + 0.09, 0.98, 1.88, "frost"), (a + 0.12, b - 0.12, 0.2, 0.8, "solid")]
        else:
            panels = [(b - 0.36, b - 0.2, 0.35, 1.85, "frost")]
        self.slab(a, b, 0.04, 2.04, colour, panels)
        if colour == "grey":
            self.box(a + 0.08, a + 0.105, 0.6, 1.7, 0.0, 0.025, "chrome", 0.01)
        self.furniture(a + 0.06 if colour == "grey" else b - 0.06, 1.12 if colour == "white" else 0.86, "chrome")

    def shop_window(self, seed):
        """Painted frame with small panes along the top, and shelves of goods in a lit shop."""
        w, h, t = self.w, self.h, 0.06
        rng = random.Random(seed)
        self.ring(0, w, 0, h, t, -0.09, 0, "navy", 0.008)
        top = h - 0.33
        self.box(t, w - t, top, top + 0.045, -0.08, -0.012, "navy", 0.006)
        for i in range(1, 8):
            x = t + (w - 2 * t) * i / 8
            self.box(x - 0.011, x + 0.011, top + 0.045, h - t, -0.075, -0.02, "navy", 0.003)
        x = w * (0.36 if seed % 2 else 0.62)
        self.box(x - 0.02, x + 0.02, t, top, -0.08, -0.012, "navy", 0.006)
        self.room(t, w - t, t, h - t, 0.9, "linen")
        goods = ["amber", "ruby", "leaf", "vase", "pot", "blind", "shade", "net", "slate-cloth", "rust-cloth", "sage-cloth"]
        for y in (t, t + 0.33, t + 0.64):
            z = -0.62 if y > t else -0.36
            self.box(t, w - t, y, y + 0.02, z - 0.18, z + 0.02, "sill", 0)
            x = t + 0.03
            while x < w - t - 0.12:
                # The same thing stands several times side by side
                wide, tall, key = rng.uniform(0.05, 0.11), rng.uniform(0.11, 0.24), rng.choice(goods)
                for _ in range(rng.randint(2, 5)):
                    if x + wide < w - t:
                        self.box(x, x + wide * 0.93, y + 0.02, y + 0.02 + tall, z - 0.12, z, key, 0.006)
                        self.box(x + wide * 0.12, x + wide * 0.8, y + 0.02 + tall * 0.35, y + 0.02 + tall * 0.62, z, z + 0.002, "linen", 0)
                    x += wide
                x += rng.uniform(0.0, 0.06)

    def garage(self):
        self.ring(0, self.w, -0.06, self.h, 0.06, -0.09, 0, "paint", 0.006)
        n = 15
        for i in range(n):
            x0 = 0.07 + (self.w - 0.14) * i / n
            x1 = 0.07 + (self.w - 0.14) * (i + 1) / n
            self.box(x0 + 0.004, x1 - 0.004, 0.03, self.h - 0.07, -0.09, -0.055, "white", 0.012)
        self.box(0.05, self.w - 0.05, 0.03, 0.1, -0.09, -0.045, "white", 0.008)
        self.box(0.05, self.w - 0.05, 1.0, 1.07, -0.09, -0.05, "white", 0.008)
        self.box(self.w / 2 - 0.03, self.w / 2 + 0.03, 0.85, 0.98, -0.06, -0.03, "black", 0.01)
        self.put(blend.mesh("back", [(0, 0, -0.1), (self.w, 0, -0.1), (self.w, self.h, -0.1), (0, self.h, -0.1)], [(0, 1, 2, 3)]), "black")


def build(name):
    i = Item(name)
    kind, _, which = name.rpartition("-")
    n = "abc".find(which)
    if kind == "casement":
        i.casement([0.5, 0.5], [(True, False), (True, True), (False, True)][n], ["drapes", "nets", "venetian"][n])
    elif kind == "picture":
        i.casement([0.25, 0.5, 0.25], (True, False, True), ["drapes", "half"][n])
    elif kind == "shopfront":
        i.shop_window(n)
    elif kind == "bayfront":
        i.casement([0.5, 0.5], (True, True), ["drapes", "nets"][n], lead="top")
    elif kind == "bayside":
        i.casement([1], (True,), ["drapes", "nets"][n], lead="top")
    elif kind == "sash":
        i.sash(["drapes", "nets", "roller"][n])
    elif kind == "sashbay":
        i.sash(["half", "drapes"][n])
    elif kind == "sashside":
        i.sash(["half", "drapes"][n], 0)
    elif kind == "door-vic":
        i.victorian_door(which)
    elif kind == "door-30s":
        i.thirties_door(which)
    elif kind == "door-new":
        i.new_door(which)
    elif name == "garage":
        i.garage()
    else:
        i.ring(0, i.w, 0, i.h, 0.055, -0.075, -0.018, "frame", 0.008)
        i.pane(0.043, i.w - 0.043, 0.043, i.h - 0.043)
        i.put(blend.mesh("frost", [(0, 0, -0.06), (i.w, 0, -0.06), (i.w, i.h, -0.06), (0, i.h, -0.06)], [(0, 1, 2, 3)]), "frost")


for name in atlas.OPENINGS:
    build(name)
camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
scene.collection.objects.link(camera)
scene.camera = camera
camera.data.type = "ORTHO"
camera.data.ortho_scale = WIDTH / DENSITY
camera.location = (WIDTH / DENSITY / 2, HEIGHT / DENSITY / 2, 3)
scene.render.resolution_x, scene.render.resolution_y = WIDTH * 2, HEIGHT * 2
scene.render.film_transparent = True
scene.render.image_settings.file_format = "OPEN_EXR"
scene.render.image_settings.color_mode = "RGBA"


def shoot(name):
    scene.render.filepath = str(core.OUT / name)
    bpy.ops.render.render(write_still=True)
    return load(scene.render.filepath, 3)


picture = shoot("openings.exr")
for key, m in MATERIALS.items():
    m.node_tree.nodes.clear()
    out, glow = m.node_tree.nodes.new("ShaderNodeOutputMaterial"), m.node_tree.nodes.new("ShaderNodeEmission")
    glow.inputs["Color"].default_value = (*[COLOURS[key][1]] * 3, 1)
    m.node_tree.links.new(glow.outputs[0], out.inputs["Surface"])
scene.cycles.use_denoising = False
scene.cycles.samples = 16
glass = shoot("openings-glass.exr")[..., :1]
colour = resize(picture[..., :3], WIDTH, HEIGHT)
# A dark room is never black: some daylight always comes back out of it
colour = colour * 0.97 + 0.006
save(core.OUT / "tiles/openings.png", to_srgb(colour))
# Never fully clear, or browsers and WebP would throw the colour away: 1 is frame, a half is glass
save(core.OUT / "tiles/openings-alpha.png", 1 - 0.5 * resize(glass, WIDTH, HEIGHT))
