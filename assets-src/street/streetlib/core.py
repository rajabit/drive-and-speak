"""
Shared by every stage: where things are, the geometry store, and how its light is laid out.

App space throughout (metres, Y up, learner faces +Z, left is +X); only `to_blender` leaves it.
Light reaches a face in one of two ways. Big flat faces own a `Chart`, a rectangle of the light map.
Small ones carry their light in their vertex colours and point at a white texel.
"""

import json
import math
import os
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent.parent
ROOT = HERE.parent.parent
OUT = HERE / "out"
VENDOR = HERE.parent / "vendor/ambientcg"
LAYOUT = json.loads((ROOT / "apps/web/src/features/sim/layout.json").read_text())
CROSSROADS = json.loads((ROOT / "apps/web/src/features/sim/crossroads.json").read_text())
ROUNDABOUT = json.loads((ROOT / "apps/web/src/features/sim/roundabout.json").read_text())
CENTRE = json.loads((ROOT / "apps/web/src/features/sim/centre.json").read_text())

"""Which part of the world this run builds. Pictures and props are shared; the rest has a folder of its own."""
SECTION = os.environ.get("SECTION", "street")
WORK = OUT / SECTION

HALF = LAYOUT["street"]["halfWidth"]
CROSS_Z = LAYOUT["cross"]["centreZ"]
CROSS_HALF = LAYOUT["cross"]["halfWidth"]
RADIUS = LAYOUT["cornerRadius"]
PAVEMENT = LAYOUT["pavementWidth"]
KERB = LAYOUT["kerbHeight"]
GIVE_WAY_Z = CROSS_Z - CROSS_HALF
BACK = HALF + PAVEMENT
"""The scenery goes on past where the learner can drive, so that no road stops in a void."""
START_Z = LAYOUT["street"]["fromZ"] - 48
"""Here the crossroads takes over, on both sides, with its middle this far from the street's."""
REACH_X = LAYOUT["cross"]["reachX"]
APART = REACH_X + CROSSROADS["reach"]
"""From the middle of a roundabout to that of a crossroads, or of a test centre."""
NEXT = CROSSROADS["reach"] + ROUNDABOUT["reach"]

"""
What stands beside each section, and how far off along X and Z its middle is from ours. Where a copy
has something else there, both throw the same shadows over the seam.
"""
BESIDE = {
    "street": [("crossroads", APART, CROSS_Z), ("crossroads", -APART, CROSS_Z)],
    "crossroads": [("street", APART, -CROSS_Z), ("street", -APART, -CROSS_Z), ("roundabout", 0, NEXT), ("roundabout", 0, -NEXT)],
    "roundabout": [("crossroads", NEXT, 0), ("crossroads", -NEXT, 0), ("crossroads", 0, NEXT), ("crossroads", 0, -NEXT)],
    "centre": [("roundabout", NEXT, 0), ("roundabout", -NEXT, 0), ("roundabout", 0, NEXT), ("roundabout", 0, -NEXT)],
}[SECTION]

"""Width and height of each light map."""
PAGES = {
    "street": {"ground": (2048, 2048), "walls": (2048, 2048)},
    "crossroads": {"ground": (2048, 1024), "walls": (2048, 1024)},
    "roundabout": {"ground": (1024, 1024), "walls": (1024, 1024)},
    "centre": {"ground": (1024, 1024), "walls": (1024, 1024)},
}[SECTION]
"""What the brightest texel of the light map stands for: light on a white surface, over pi."""
LIGHT_MAX = 1.5


def vec(*v):
    return np.array(v, dtype=np.float64)


UP = vec(0, 1, 0)


def unit(v):
    return v / np.linalg.norm(v)


def srgb(hex_colour):
    """Linear RGB of a colour written as people write them."""
    c = np.array([int(hex_colour[i : i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_blender(p):
    p = np.asarray(p)
    return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)


class Frame:
    """A wall to build on: `a` along it, `y` up, `d` out towards the road."""

    def __init__(self, origin, along, out):
        self.o, self.a, self.n = np.asarray(origin, float), unit(along), unit(out)

    def at(self, a, y, d=0.0):
        return self.o + self.a * a + UP * y + self.n * d

    def shift(self, a=0.0, y=0.0, d=0.0):
        return Frame(self.at(a, y, d), self.a, self.n)

    def mirrored(self, width):
        return Frame(self.at(width, 0), -self.a, self.n)


class Street:
    def __init__(self):
        self.quads = []
        self.charts = []
        self.props = []
        self.drops = []
        # Off where only distant glimpses are possible: small things are left out there
        self.fine = True
        # Set while building something that is a chunk of its own
        self.part = None

    # ---------------------------------------------------------------- the store
    def quad(self, material, points, uvs, tint, normal, chart=-1, st=None, **flags):
        """`normal` only says which side is the front, unless the material reflects."""
        p = np.asarray(points, float)
        uvs = np.asarray(uvs, float)
        st = np.zeros((4, 2)) if st is None else np.asarray(st, float)
        tint = np.asarray(tint, float)
        if tint.ndim == 1:
            tint = np.tile(tint, (4, 1))
        if material == "roof" and tint[0, 0] > 1.2 * tint[0, 2]:
            # Brown and red roofs are clay, not slate
            material = "tiles"
        face = np.cross(p[1] - p[0], p[2] - p[0]) + np.cross(p[2] - p[0], p[3] - p[0])
        normals = flags.pop("normals", None)
        if normals is None:
            normals = np.tile(normal, (4, 1))
        order = [0, 1, 2, 3] if face @ normal >= 0 else [0, 3, 2, 1]
        if order[1] == 3 and np.allclose(p[2], p[3]):
            order = [0, 2, 1, 1]
        self.quads.append(
            dict(material=material, p=p[order], uv=uvs[order], c=tint[order], n=np.asarray(normals)[order],
                 chart=chart, st=st[order], part=self.part, **flags)
        )  # fmt: skip

    def chart(self, page, w, h, density, origin, u, v, kind, **about):
        self.charts.append(
            dict(page=page, w=w, h=h, density=density, o=np.asarray(origin, float), u=np.asarray(u, float),
                 v=np.asarray(v, float), kind=kind, **about)
        )  # fmt: skip
        return len(self.charts) - 1

    # ---------------------------------------------------------------- shapes
    def panel(self, material, origin, u, v, normal, w, h, tint, *, holes=(), scale=1.0, shift=(0, 0),
              density=16, page="walls", kind=None, cuts=(), **flags):  # fmt: skip
        """A flat rectangle with rectangular `holes` (u0, u1, v0, v1), in metres."""
        origin, u, v = np.asarray(origin, float), unit(u), unit(v)
        holes = [e for e in holes if e[0] < w and e[1] > 0 and e[2] < h and e[3] > 0]
        chart = self.chart(page, w, h, density, origin, u, v, kind or material, holes=holes)
        us, vs = {0.0, w, *cuts}, {0.0, h}
        for a, b, c, d in holes:
            us |= {max(0, a), min(w, b)}
            vs |= {max(0, c), min(h, d)}
        us, vs = sorted(us), sorted(vs)
        for a, b in zip(us, us[1:]):
            for c, d in zip(vs, vs[1:]):
                if b - a < 1e-4 or d - c < 1e-4:
                    continue
                m, n = (a + b) / 2, (c + d) / 2
                if any(e < m < f and g < n < i for e, f, g, i in holes):
                    continue
                st = [(a, c), (b, c), (b, d), (a, d)]
                self.quad(
                    material,
                    [origin + u * s + v * t for s, t in st],
                    [((s + shift[0]) / scale, (t + shift[1]) / scale) for s, t in st],
                    tint, normal, chart, st, **flags,
                )  # fmt: skip
        return chart

    def poly(self, material, origin, u, v, normal, corners, tint, *, scale=1.0, shift=(0, 0), density=16,
             page="walls", kind=None):  # fmt: skip
        """A flat convex shape; `corners` are (u, v) in metres from the origin, none negative."""
        origin, u, v = np.asarray(origin, float), unit(u), unit(v)
        w, h = max(c[0] for c in corners), max(c[1] for c in corners)
        chart = self.chart(page, w, h, density, origin, u, v, kind or material)
        rest = list(corners)
        while len(rest) >= 3:
            st = rest[:4] if len(rest) >= 4 else [*rest, rest[-1]]
            self.quad(
                material,
                [origin + u * s + v * t for s, t in st],
                [((s + shift[0]) / scale, (t + shift[1]) / scale) for s, t in st],
                tint, normal, chart, st,
            )  # fmt: skip
            rest = [rest[0], *rest[3:]] if len(rest) > 4 else []

    def small(self, material, points, tint, normal, scale=0.6, **flags):
        """A face too small for the light map."""
        p = np.asarray(points, float)
        a = p[1] - p[0]
        a = unit(a) if np.linalg.norm(a) > 1e-6 else unit(p[2] - p[0])
        b = np.cross(unit(normal), a)
        uv = [((q - p[0]) @ a / scale, (q - p[0]) @ b / scale) for q in p]
        self.quad(material, p, uv, tint, normal, **flags)

    def box(self, f, a0, a1, y0, y1, d0, d1, tint, material="plain", skip="", scale=0.6):
        """`skip` leaves out faces nobody sees: f(ront) t(op) b(ottom) l(ow a) h(igh a)."""
        c = lambda a, y, d: f.at(a, y, d)  # noqa: E731
        faces = {
            "f": ([c(a0, y0, d1), c(a1, y0, d1), c(a1, y1, d1), c(a0, y1, d1)], f.n),
            "t": ([c(a0, y1, d0), c(a1, y1, d0), c(a1, y1, d1), c(a0, y1, d1)], UP),
            "b": ([c(a0, y0, d0), c(a1, y0, d0), c(a1, y0, d1), c(a0, y0, d1)], -UP),
            "l": ([c(a0, y0, d0), c(a0, y0, d1), c(a0, y1, d1), c(a0, y1, d0)], -f.a),
            "h": ([c(a1, y0, d0), c(a1, y0, d1), c(a1, y1, d1), c(a1, y1, d0)], f.a),
        }
        for name, (points, normal) in faces.items():
            if name not in skip:
                self.small(material, points, tint, normal, scale)

    def tube(self, p0, p1, r0, tint, sides=6, r1=None, material="plain", cap=False):
        if not self.fine:
            if r0 < 0.03:
                return
            sides = min(sides, 4)
        p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
        axis = unit(p1 - p0)
        side = unit(np.cross(axis, vec(0.3, 0.2, 1) if abs(axis[1]) > 0.9 else UP))
        other = np.cross(axis, side)
        r1 = r0 if r1 is None else r1
        ring = [math.tau * i / sides for i in range(sides + 1)]
        for a, b in zip(ring, ring[1:]):
            da, db = (side * math.cos(t) + other * math.sin(t) for t in (a, b))
            self.small(material, [p0 + da * r0, p0 + db * r0, p1 + db * r1, p1 + da * r1], tint, da + db)
            if cap:
                self.small(material, [p1, p1 + da * r1, p1 + db * r1, p1 + db * r1], np.asarray(tint) * 0.35, axis)

    def prop(self, name, x, y, z, heading=0.0, scale=1.0, **more):
        self.props.append(dict(prop=name, x=x, y=y, z=z, heading=heading, scale=scale, part=self.part, **more))


def pack(charts, page):
    """Shelf packing: gives every chart of a page its corner and size in texels, as large as will fit."""
    mine = [c for c in charts if c["page"] == page]
    share = 1.4
    width, height = PAGES[page]
    while (rows := _shelves(mine, width, share)) > height:
        share *= 0.98
    print(f"light map {page}: {len(mine)} charts, {rows}/{height} rows, detail x{share:.2f}")


def _shelves(mine, size, share):
    for c in mine:
        c["pw"] = max(2, round(c["w"] * c["density"] * share) + 1)
        c["ph"] = max(2, round(c["h"] * c["density"] * share) + 1)
        c["turned"] = c["ph"] > c["pw"]
    long = lambda c: max(c["pw"], c["ph"])  # noqa: E731
    short = lambda c: min(c["pw"], c["ph"])  # noqa: E731
    if max(map(long, mine)) + 2 > size:
        return math.inf
    gap = 3
    shelves = []  # [y, height, next free x]
    top = 8  # the first rows hold the white texels
    for c in sorted(mine, key=lambda c: (-short(c), -long(c))):
        shelf = next((s for s in shelves if s[2] + long(c) + gap <= size and short(c) <= s[1]), None)
        if shelf is None:
            shelf = [top, short(c), 1]
            shelves.append(shelf)
            top += short(c) + gap
        c["x"], c["y"] = shelf[2], shelf[0]
        shelf[2] += long(c) + gap
    return top


def chart_uv(c, st):
    """Light-map texel position (not yet divided by the page size) of a chart point in metres."""
    s = st[..., 0] / c["w"] * (c["pw"] - 1)
    t = st[..., 1] / c["h"] * (c["ph"] - 1)
    if c["turned"]:
        s, t = t, s
    return np.stack([c["x"] + 0.5 + s, c["y"] + 0.5 + t], -1)


def chart_points(c):
    """App-space position of every texel of a chart, as rows of the page."""
    w, h = (c["ph"], c["pw"]) if c["turned"] else (c["pw"], c["ph"])
    x, y = np.meshgrid(np.arange(w), np.arange(h))
    s, t = (y, x) if c["turned"] else (x, y)
    s = s / (c["pw"] - 1) * c["w"]
    t = t / (c["ph"] - 1) * c["h"]
    return c["o"] + s[..., None] * c["u"] + t[..., None] * c["v"], s, t
