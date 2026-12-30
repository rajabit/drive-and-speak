"""
What is on the two picture sheets, in metres, and where. `openings` holds windows and doors,
rendered by atlas.py; `decals` holds everything laid on top of a surface, painted by tiles.py.
"""

SHEETS = {"openings": (2048, 1024, 180), "decals": (1024, 1024, 256)}

OPENINGS = {
    **{f"casement-{i}": (1.2, 1.25) for i in "abc"},
    **{f"sash-{i}": (0.95, 1.55) for i in "abc"},
    **{f"picture-{i}": (2.3, 1.35) for i in "ab"},
    **{f"bayfront-{i}": (1.3, 1.45) for i in "ab"},
    **{f"bayside-{i}": (0.6, 1.45) for i in "ab"},
    **{f"sashbay-{i}": (1.1, 1.7) for i in "ab"},
    **{f"sashside-{i}": (0.5, 1.7) for i in "ab"},
    "frosted": (0.6, 0.9),
    **{f"door-vic-{i}": (0.9, 2.55) for i in ("red", "navy", "green")},
    **{f"door-30s-{i}": (1.0, 2.1) for i in ("sage", "black")},
    **{f"door-new-{i}": (0.95, 2.1) for i in ("white", "blue", "grey")},
    "garage": (2.3, 2.1),
    **{f"shopfront-{i}": (2.3, 1.35) for i in "ab"},
}

DECALS = {
    "white": (3.9, 0.22),
    "yellow": (3.9, 0.1),
    "tar": (3.9, 0.14),
    "roundel": (1.0, 1.5),
    "leaves": (1.0, 1.0),
    "manhole": (0.7, 0.7),
    "manhole-long": (0.98, 0.5),
    "gully": (0.48, 0.44),
    "railing": (1.04, 0.62),
    "crack": (2.0, 0.4),
    "weeds": (2.0, 0.3),
    "nameplate": (1.6, 0.36),
    "fascia-shop": (1.9, 0.32),
    "fascia-pub": (1.9, 0.32),
    "pubsign": (0.7, 0.95),
    "hall-name": (1.86, 0.2),
    "centre-name": (1.9, 0.32),
    "centre-way": (1.0, 0.3),
    "centre-bays": (0.6, 0.42),
    "meter": (0.42, 0.56),
    "alarm": (0.26, 0.3),
    "vent": (0.24, 0.16),
    "stopcock": (0.2, 0.2),
    **{f"digit-{i}": (0.1, 0.15) for i in range(10)},
}


def _place(items, sheet):
    width, height, density = SHEETS[sheet]
    gap = 4 / density
    # Free boxes: y, x, width, height
    free = [(gap, gap, width / density - gap, height / density - gap)]
    placed = {}
    for name, (w, h) in sorted(items.items(), key=lambda i: (-i[1][1], -i[1][0], i[0])):
        box = min((b for b in free if w + gap <= b[2] and h + gap <= b[3]), default=None)
        if not box:
            raise SystemExit(f"sheet '{sheet}' is too full for {name}")
        y, x, wide, high = box
        free.remove(box)
        # The rest of its row, and all that is above
        free += [(y, x + w + gap, wide - w - gap, h + gap), (y + h + gap, x, wide, high - h - gap)]
        placed[name] = (x, y, w, h)
    return placed


PLACED = {"openings": _place(OPENINGS, "openings"), "decals": _place(DECALS, "decals")}


def rect(sheet, name):
    """(u0, v0, u1, v1), v upwards from the bottom of the sheet."""
    x, y, w, h = PLACED[sheet][name]
    width, height, density = SHEETS[sheet]
    return x * density / width, y * density / height, (x + w) * density / width, (y + h) * density / height


def corners(sheet, name, part=(0, 0, 1, 1)):
    u0, v0, u1, v1 = rect(sheet, name)
    a, b, c, d = part
    us, vs = (lambda t: u0 + (u1 - u0) * t), (lambda t: v0 + (v1 - v0) * t)
    return [(us(a), vs(b)), (us(c), vs(b)), (us(c), vs(d)), (us(a), vs(d))]
