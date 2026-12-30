"""
Stage 5: dirt, wear and repairs, multiplied into the light maps, which unlike the repeating
pictures are never the same twice. Then writes the meshes for finish.mjs: mesh.json and .bin.
"""

import json
import pickle
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from streetlib import centre, core, crossroads, plan, roundabout, stock  # noqa: E402
from streetlib.core import CROSS_HALF, CROSS_Z, GIVE_WAY_Z, HALF, LAYOUT, LIGHT_MAX, PAVEMENT, RADIUS, vec  # noqa: E402
from streetlib.pictures import fractal, load, save, smooth, to_linear, to_srgb  # noqa: E402

STREET, CROSSROADS, ROUNDABOUT, CENTRE = (core.SECTION == name for name in ("street", "crossroads", "roundabout", "centre"))
here = {"street": plan, "crossroads": crossroads, "roundabout": roundabout, "centre": centre}[core.SECTION]
data = pickle.loads((core.WORK / "model.pickle").read_bytes())
quads, charts = data["quads"], data["charts"]


# ---------------------------------------------------------------- the ground
def kerb_distance(x, z):
    """Metres from the nearest kerb: positive on the road, negative behind the kerb."""
    a = np.abs(x)
    if CROSSROADS:
        b = np.abs(z)
        d = np.maximum(HALF - a, HALF - b)
        dx, dz = HALF + RADIUS - a, HALF + RADIUS - b
        corner = (dx > 0) & (dz > 0) & (a > HALF - 1) & (b > HALF - 1)
        return np.where(corner, np.maximum(d, np.hypot(np.maximum(dx, 0), np.maximum(dz, 0)) - RADIUS), d)
    if ROUNDABOUT:
        across, along, out = np.minimum(a, np.abs(z)), np.maximum(a, np.abs(z)), np.hypot(x, z)
        curve = (along < roundabout.ALONG) & (across * roundabout.ALONG < along * roundabout.BESIDE)
        bend = np.hypot(roundabout.BESIDE - across, roundabout.ALONG - along) - roundabout.BEND
        d = np.where(curve, bend, np.maximum(HALF - across, roundabout.OUTER - out))
        return np.minimum(d, out - roundabout.ISLAND)
    if CENTRE:
        across, along = np.minimum(a, np.abs(z)), np.maximum(a, np.abs(z))
        bays = np.minimum(centre.BEHIND - across, centre.TO - along)
        return np.maximum(np.maximum(HALF - across, centre.SQUARE - along), bays)
    street = np.where(z < CROSS_Z, HALF - a, -99)
    cross = CROSS_HALF - np.abs(z - CROSS_Z)
    d = np.maximum(street, cross)
    dx, dz = HALF + RADIUS - a, z - (GIVE_WAY_Z - RADIUS)
    corner = (dx > 0) & (dz > 0) & (z < GIVE_WAY_Z + 1) & (a > HALF - 1)
    return np.where(corner, np.maximum(d, np.hypot(dx, dz) - RADIUS), d)


"""Where the road was dug up and filled in again: x0, x1, z0, z1, how dark."""
PATCHES = [
    (-0.2, 0.75, -7, 13.5, 0.8), (1.1, 2.5, 26.4, 29.3, 0.7), (-3.7, 3.7, 40.6, 41.5, 0.76), (2.3, 3.7, 52, 71, 0.82),
    (-2.6, -1.4, 62, 64.4, 0.72), (0.4, 1.7, 79.3, 82.1, 1.16), (-3.7, 0.1, 92.0, 93.1, 0.74), (1.5, 2.9, 97.5, 101.6, 0.78),
    (-1.3, 0.2, 109, 126, 0.86), (0.9, 3.7, 121.3, 122.3, 0.72), (-2.4, -1.2, 133, 136.4, 0.75), (1.9, 2.9, 137, 145, 1.12),
    (-0.9, 1.4, -24, -19, 0.78), (6.5, 9.4, 160.6, 162.2, 0.74), (17, 41, 157.6, 158.5, 0.8), (-15, -12.8, 156.3, 163.7, 0.8),
    (-37, -30, 161, 162.3, 0.74), (52, 56, 158, 160.5, 0.75),
]  # fmt: skip
if CROSSROADS:
    PATCHES = [
        (-56, -44, -2.9, -1.9, 0.78), (-31, -27.5, 0.6, 2.6, 0.74), (21, 34, 1.3, 2.2, 0.8), (46, 49, -3.0, -0.9, 1.14),
        (12.4, 14.4, -3.7, 3.7, 0.8), (-1.6, 1.9, 5.2, 8.4, 0.77), (-7.5, -4.4, -2.4, -0.6, 0.75), (0.7, 1.7, 22, 39, 0.8),
        (-3.7, 0.2, 47, 48.1, 0.74), (-2.4, -1.3, -41, -26, 0.8), (-0.3, 3.7, -53.2, -52.1, 0.76),
    ]  # fmt: skip
if ROUNDABOUT:
    PATCHES = [
        (-58, -47, 1.0, 2.1, 0.79), (-36.5, -33.8, -2.9, -0.8, 0.75), (28, 29.1, -3.7, 3.7, 0.77), (50, 61, -2.8, -1.7, 0.82),
        (9.6, 12.9, 7.2, 9.4, 0.76), (-12.2, -10.1, 3.4, 8.8, 0.8), (-6.2, -1.6, -15.2, -12.6, 0.77), (0.8, 2.0, 38, 57, 0.8),
        (-3.7, -0.1, 30.2, 31.3, 0.75), (-1.9, -0.6, -49, -35, 1.13), (0.4, 3.7, -60.8, -59.6, 0.76),
    ]  # fmt: skip
if CENTRE:
    PATCHES = [
        (-6.4, -5.3, -10, 4.2, 0.8), (1.2, 4.6, -3.1, -0.4, 0.75), (13.4, 16.2, -7.4, -2.6, 0.78), (-3.1, -1.2, 14, 21, 0.77),
        (-19.2, -13.6, 1.1, 2.3, 0.82), (5.0, 8.85, 16.4, 18.1, 1.14), (0.6, 1.7, -46, -29, 0.8), (31, 44, -2.4, -1.3, 0.8),
        (-52, -50.9, -3.7, 3.7, 0.76), (-0.4, 3.7, 48.2, 49.3, 0.75), (-2.9, -1.0, 57, 60.2, 1.13),
    ]  # fmt: skip


def cloudy(x, z, wide, deep, octaves, seed, crossroads=CROSSROADS or CENTRE):
    """
    Uneven tone that has no seams: at each of its ends the crossroads goes on with that of the street,
    and the roundabout with that of the crossroads. The test centre stands where a crossroads would.
    """
    if ROUNDABOUT and not crossroads:
        total, weights = 0, 0
        for _, dx, dz in core.BESIDE:
            towards, aside = (x * np.sign(dx), z) if dx else (z * np.sign(dz), x)
            weight = smooth(-4, 20, towards - np.abs(aside))
            total += weight * (cloudy(x - dx, z - dz, wide, deep, octaves, seed, True) - 0.5)
            weights += weight**2
        return 0.5 + total / np.sqrt(weights)
    if not crossroads:
        return fractal(x / wide, z / deep, octaves=octaves, seed=seed)
    west, east = (fractal((x + way * core.APART) / wide, (z + CROSS_Z) / deep, octaves=octaves, seed=seed) for way in (1, -1))
    t = smooth(-9, 9, x)
    # Two mixed together would be flatter than either
    return 0.5 + ((west - 0.5) * (1 - t) + (east - 0.5) * t) / np.sqrt(t**2 + (1 - t) ** 2)


def street_wear(p):
    x, z = p[..., 0], p[..., 2]
    k = kerb_distance(x, z)
    big, mid, speck = cloudy(x, z, 5, 7, 4, 61), cloudy(x, z, 0.9, 1.3, 4, 62), cloudy(x, z, 0.16, 0.16, 2, 63)
    shade = (0.74 + 0.5 * big) * (0.84 + 0.32 * mid) * (0.95 + 0.1 * speck)
    colour = np.repeat(shade[..., None], 3, -1)
    # Older and newer surfacing meet at a straight join
    if CROSSROADS:
        on_street = np.abs(z) > np.abs(x)
        # The middle was laid again when the lights came
        newer = smooth(0.0, 0.04, 15.2 - np.maximum(np.abs(x), np.abs(z)) + 0.02 * mid)
        along = np.where(on_street, x, z)
    elif ROUNDABOUT or CENTRE:
        on_street = np.abs(z) > np.abs(x)
        # The circle and the car park have tar of their own
        newer = smooth(0.0, 0.04, (roundabout.JOINT if ROUNDABOUT else centre.GATE) - np.maximum(np.abs(x), np.abs(z)))
        along = np.where(on_street, x, z)
    else:
        on_street = z < GIVE_WAY_Z
        newer = smooth(57.98, 58.02, z + 0.02 * mid) * smooth(90.02, 89.98, z) * on_street
        colour *= (1 - 0.1 * ((np.abs(z - GIVE_WAY_Z + 0.45) < 0.05) & (np.abs(x) < 8)))[..., None]
        along = np.where(on_street, x, z - CROSS_Z)
    colour *= (1 - 0.13 * newer)[..., None]
    # Everyone turns another way in the middle, so there the paths fade
    steady = 1.0 if STREET else smooth(*((17, 26) if ROUNDABOUT else (4, 11)), np.maximum(np.abs(x), np.abs(z)))
    if ROUNDABOUT:
        out = np.hypot(x, z)
        for wheel in (-0.8, 0.8):
            colour *= (1 + 0.1 * np.exp(-(((out - 12.4 - wheel) / 0.4) ** 2)))[..., None]
        colour *= (1 - 0.12 * np.exp(-(((out - 12.4) / 0.3) ** 2)) * (0.4 + mid))[..., None]
    # Wheels keep two paths clean and pale; oil drips between them
    for lane in (1.75, -1.55):
        for wheel in (-0.74, 0.74):
            colour *= (1 + 0.085 * steady * np.exp(-(((along - lane - wheel) / 0.26) ** 2)))[..., None]
        drip = steady * np.exp(-(((along - lane) / 0.22) ** 2)) * (0.4 + mid)
        colour *= (1 - 0.13 * drip)[..., None]
    for x0, x1, z0, z1, dark in PATCHES:
        ragged = 0.035 * (speck - 0.5) + 0.05 * (mid - 0.5)
        d = np.minimum(np.minimum(x - x0, x1 - x), np.minimum(z - z0, z1 - z)) + ragged
        colour *= (1 + (dark * (0.93 + 0.14 * mid) - 1) * smooth(-0.015, 0.015, d))[..., None]
        colour *= (1 - 0.28 * smooth(0.05, 0.0, np.abs(d)))[..., None]
    # Dirt, silt and leaf mould gather against the kerb
    silt = np.exp(-np.clip(k, 0, 9) / 0.16) * smooth(0.25, 0.75, mid * 0.7 + big * 0.5) + 0.35 * np.exp(-np.clip(k, 0, 9) / 0.45)
    road = (1 - 0.55 * silt)[..., None] * (1 + silt[..., None] * vec(0.05, 0.0, -0.16))
    if CENTRE:
        # Engines drip where cars stand, at the deep end of the bays
        across, along = np.minimum(np.abs(x), np.abs(z)), np.maximum(np.abs(x), np.abs(z))
        beside = (along - centre.FROM) % centre.WIDE - centre.WIDE / 2
        drip = np.exp(-((beside / 0.4) ** 2) - ((across - 7.4) / 0.8) ** 2) + 0.5 * np.exp(-((beside / 0.5) ** 2) - ((across - 5) / 0.9) ** 2)
        road *= (1 - 0.5 * drip * (along > centre.FROM) * (along < centre.TO) * smooth(0.3, 0.75, mid))[..., None]
    elif not STREET:
        # Those who wait at the line drip most
        line = 11.8 if CROSSROADS else 17.4
        for sx, sz in ((-1, -1), (1, 1), (-1, 1), (1, -1)):
            u, v = (x * sx, z * sz) if sx == sz else (z * sz, x * sx)
            road *= (1 - 0.3 * np.exp(-(((v - 1.7) / 0.5) ** 2)) * smooth(line, line + 1.2, u) * smooth(line + 12, line + 3, u) * smooth(0.3, 0.75, mid))[..., None]
    for car in {"street": LAYOUT, "crossroads": core.CROSSROADS, "roundabout": core.ROUNDABOUT, "centre": core.CENTRE}[core.SECTION]["parkedCars"]:
        d = np.hypot((x - car["x"]) / 0.45, (z - car["z"] - 0.9) / 0.7)
        road *= (1 - 0.42 * np.exp(-(d**2)) * smooth(0.3, 0.7, mid))[..., None]
    # Pavement: damp and moss along the back, grime along the kerb, drips under the trees
    back = PAVEMENT + k
    grime = 0.34 * np.exp(-np.clip(back, 0, 9) / 0.17) * (0.5 + mid) + 0.12 * np.exp(-np.clip(-k, 0, 9) / 0.12)
    stain = smooth(0.56, 0.7, cloudy(x, z, 1.7, 1.7, 4, 66)) * 0.2
    walk = (1.06 - grime - stain)[..., None] * (1 + grime[..., None] * vec(-0.02, 0.06, -0.2))
    return colour * np.where((k > 0)[..., None], road, walk) * 1.06


# ---------------------------------------------------------------- walls, roofs, gardens
def wall_wear(p, height, c, s, t):
    along = p @ c["u"]
    big = fractal(along / 1.8, height / 1.5, p[..., 0] / 3 + p[..., 2] / 50, octaves=4, seed=71)
    streak = fractal(along / 0.16, height / 2.6, octaves=3, seed=72)
    base = height - core.KERB
    shade = (0.8 + 0.38 * big) * (0.91 + 0.18 * streak)
    colour = np.repeat(shade[..., None], 3, -1)
    damp = np.exp(-np.clip(base, 0, 9) / (0.16 + 0.22 * big))
    colour *= 1 - damp[..., None] * vec(0.3, 0.28, 0.38)
    # Rain runs down from the eaves and from under the sills
    run = smooth(0.55, 0.8, fractal(along / 0.4, height / 4.5, octaves=3, seed=73))
    colour *= (1 - 0.14 * run * smooth(1.2, 5.5, base))[..., None]
    # Below each sill, mostly from its two ends
    for a, b, low, _ in c.get("holes", ()):
        below = low - t
        ends = np.exp(-(((s - a + 0.03) / 0.09) ** 2)) + np.exp(-(((s - b - 0.03) / 0.09) ** 2)) + 0.35 * ((s > a) & (s < b))
        colour *= (1 - 0.3 * ends * (0.3 + streak) * smooth(1.6, 0.0, below) * (below > 0))[..., None]
    return colour


def roof_wear(p, t):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    big = fractal(x / 2.2, z / 2.2, octaves=4, seed=81)
    # Single slates replaced or weathered differently
    along, row = (x + z) / 0.42, np.floor(t / 0.21)
    one = fractal(np.floor(along + 0.5 * (row % 2)) * 7.13, row * 3.7, octaves=1, seed=82)
    colour = np.repeat(((0.72 + 0.5 * big) * (0.84 + 0.32 * one))[..., None], 3, -1)
    lichen = smooth(0.58, 0.72, fractal(x / 0.45, z / 0.45, y / 0.45, octaves=4, seed=83)) * smooth(0.35, 0.65, big)
    colour *= 1 + lichen[..., None] * vec(0.55, 0.5, 0.12)
    moss = smooth(0.52, 0.7, fractal(x / 0.3, z / 0.3, octaves=3, seed=84)) * np.exp(-t / 0.5)
    return colour * (1 - 0.45 * moss[..., None] * vec(0.7, 0.35, 1.0))


def flat_wear(p, kind):
    x, z = p[..., 0], p[..., 2]
    big, mid = fractal(x / 2.4, z / 2.4, octaves=4, seed=91), fractal(x / 0.5, z / 0.5, octaves=4, seed=92)
    if kind in ("flat-grass", "field"):
        dry = smooth(0.45, 0.75, big)[..., None]
        return (0.72 + 0.56 * mid)[..., None] * (1 + dry * vec(0.42, 0.12, -0.05)) * (1 - 0.25 * smooth(0.6, 0.75, mid)[..., None])
    colour = np.repeat(((0.78 + 0.44 * big) * (0.86 + 0.28 * mid))[..., None], 3, -1)
    return colour * (1 - 0.35 * smooth(0.62, 0.74, fractal(x / 0.8, z / 0.8, octaves=3, seed=93)))[..., None]


def fence_wear(p, t, c):
    along = p @ c["u"]
    tone = fractal(along / 1.2, t / 1.1, octaves=3, seed=95)
    green = np.exp(-t / 0.3) * (0.4 + tone)
    return (0.75 + 0.5 * tone)[..., None] * (1 - green[..., None] * vec(0.45, 0.25, 0.5))


def wear(c):
    p, s, t = core.chart_points(c)
    kind = c["kind"]
    if kind == "street":
        return street_wear(p)
    if kind == "roof":
        return roof_wear(p, t) if abs(c["v"][1]) < 0.95 else wall_wear(p, p[..., 1], c, s, t)
    if kind.startswith("flat") or kind == "field":
        return flat_wear(p, kind)
    if kind == "fence":
        return fence_wear(p, t, c)
    if kind == "opening":
        return np.ones_like(p)
    return wall_wear(p, p[..., 1], c, s, t)


def filled(a, known, rounds=4):
    """Spreads the edges of each chart outwards, so that blurring brings in no black."""
    for _ in range(rounds):
        total, count = np.zeros_like(a), np.zeros(a.shape[:2])
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            k = np.roll(known, (dy, dx), (0, 1))
            total += np.roll(a, (dy, dx), (0, 1)) * k[..., None]
            count += k
        new = ~known & (count > 0)
        a[new] = (total[new] / count[new][:, None]).astype(a.dtype)
        known = known | new
    return a


def open_shade(light):
    """Lifts deep shade and leaves sunlight alone, as an eye used to the shade would see it."""
    return light * (1 + np.exp(-light.mean(-1, keepdims=True) / 0.2))


for page, (width, height) in core.PAGES.items():
    light = np.load(core.WORK / f"light-{page}-clean.npy")
    a, known = np.zeros((height, width, 3), np.float32), np.zeros((height, width), bool)
    for c in charts:
        if c["page"] != page:
            continue
        k = wear(c)
        box = (slice(c["y"], c["y"] + k.shape[0]), slice(c["x"], c["x"] + k.shape[1]))
        a[box] = open_shade(light[box]) * k
        known[box] = True
    a = filled(a, known)
    # Unused space takes the average, so the smallest sizes of the picture stay close to the truth
    a[a.sum(-1) == 0] = a[known].mean(0)
    a[:7] = LIGHT_MAX
    print(page, "used", f"{known.mean():.0%}", "over the top", f"{(a[8:] > LIGHT_MAX).mean():.4%}")
    # Rows from the top of the picture, as glTF counts v
    save(core.WORK / f"light-{page}.png", to_srgb(np.clip(a[::-1] / LIGHT_MAX, 0, 1)))


# ---------------------------------------------------------------- meshes
def is_small(q):
    """Too thin to be seen from 60 m: gutters, pipes, sills, chimney pots and the edges of holes for windows."""
    if q["chart"] >= 0 or q["material"] != "plain":
        return False
    if q.get("reveal"):
        return True
    p = q["p"]
    face = np.cross(p[1] - p[0], p[2] - p[0]) + np.cross(p[2] - p[0], p[3] - p[0])
    longest = max(np.linalg.norm(p[i] - p[i - 1]) for i in range(4))
    return q.get("tiny") or np.linalg.norm(face) / 2 < 0.16 * longest


def chunk(q):
    """The stretch of road a face belongs to, so that what is behind the learner is not drawn."""
    if q.get("shown") is False:
        return None
    at = q["p"][:, 0].mean(), q["p"][:, 2].mean()
    where = q["part"] or here.chunk(*at)
    return here.near_chunk(where, *at) if where in here.SPLIT and is_small(q) else here.JOINED.get(where, where)


PAGE = dict(road="ground", paving="ground", grass="ground", decals="ground")
corners = open_shade(np.load(core.WORK / "light-corners.npy"))
groups, at = {}, 0
for q in quads:
    if q["chart"] < 0:
        q["light"] = corners[at]
        at += 1
    where = chunk(q)
    if where:
        groups.setdefault((where, q["material"]), []).append(q)

blob, listing = bytearray(), []


def put(a):
    start = len(blob)
    blob.extend(np.ascontiguousarray(a).tobytes())
    return start


for (where, material), mine in sorted(groups.items()):
    size = np.array(core.PAGES[PAGE.get(material, "walls")])
    p = np.stack([q["p"] for q in mine])
    uv = np.stack([q["uv"] for q in mine])
    if material == "oldbrick":
        uv[..., 1] *= 2  # half as high as it is wide
    if material not in ("openings", "decals"):
        uv = uv - np.floor(uv.min(1, keepdims=True))
    uv[..., 1] = 1 - uv[..., 1]
    light, tint = [], []
    for q in mine:
        if q["chart"] >= 0:
            light.append(core.chart_uv(charts[q["chart"]], q["st"]) / size)
            # Paint on the road takes the same wear as the road, so it starts brighter
            tint.append(q["c"])
        else:
            light.append(np.full((4, 2), 3.5 / size))
            tint.append(q["c"] * q["light"] / LIGHT_MAX)
    order = np.array([0, 1, 2, 0, 2, 3])
    faces = (np.arange(len(mine))[:, None] * 4 + order).reshape(-1, 3)
    corner = p.reshape(-1, 3)[faces]
    keep = np.linalg.norm(np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0]), axis=1) > 1e-9
    n = len(mine) * 4
    entry = dict(chunk=where, material=material, vertices=n, indices=int(keep.sum() * 3))
    entry["position"] = put(p.reshape(-1, 3).astype(np.float32))
    entry["uv"] = put(uv.reshape(-1, 2).astype(np.float32))
    entry["light"] = put(np.stack(light).reshape(-1, 2).astype(np.float32))
    entry["colour"] = put(np.stack(tint).reshape(-1, 3).astype(np.float32))
    if material == "openings":
        entry["normal"] = put(np.stack([q["n"] for q in mine]).reshape(-1, 3).astype(np.float32))
    entry["index"] = put(faces[keep].astype(np.uint32))
    listing.append(entry)
def soften(p, light, cell, share):
    """Mixes the light of each corner with that of its neighbours, or every leaf card would look like one huge leaf."""
    at, flat = p.reshape(-1, 3) / cell, light.reshape(-1, 3)
    total = np.zeros_like(flat)
    for shift in (0, 0.5):
        _, near = np.unique(np.floor(at + shift).astype(int), axis=0, return_inverse=True)
        near = near.ravel()
        average = np.stack([np.bincount(near, flat[:, k]) for k in range(3)], -1) / np.bincount(near)[:, None]
        total += average[near] / 2
    return (flat * (1 - share) + total * share).reshape(light.shape)


def carried_over(near, far):
    """The light of the lighter copy of a prop, from the nearest corners of the one that was baked."""
    if near["level"] == far["level"]:
        return near["light"]
    at = lambda b: np.concatenate([b["p"], b["n"] * 0.3], -1).reshape(-1, 6)  # noqa: E731
    known, light = at(near), near["light"].reshape(-1, 3)
    apart = ((at(far)[:, None] - known[None]) ** 2).sum(-1)
    closest = np.argpartition(apart, 3, axis=1)[:, :3]
    return light[closest].mean(1).reshape(far["p"].shape)


def show_lenses(b):
    """Lifts the unlit lenses out of the dark of their hoods: which of the three is where has to show."""
    head = core.CROSSROADS["signalHead"]
    p = (b["p"].mean(1) - b["matrix"][:3, 3]) @ b["matrix"][:3, :3]
    heights = np.array([head[k] for k in ("red", "amber", "green")])
    off = np.hypot(p[:, :1], p[:, 1:2] - heights)
    lens = (off.min(1) < head["lens"]) & (np.abs(np.abs(p[:, 2]) - head["out"]) < 0.03)
    b["light"][lens] = LENS * np.maximum(b["light"][lens], 0.2)


LENS = 3
"""Average colour of the picture of bark."""
BARK = to_linear(load(core.OUT / "tiles/bark.png")).mean((0, 1))[:3]
"""Not worth a triangle from afar."""
ONLY_NEAR = ("bush", "wheelie-bin", "gate", "ivy", "post-box", "sign-chevron", "sign-give-way", "sign-street-name")

# Props: every corner carries its own light, and how much it mirrors in the alpha of its colour
batches, lighter = stock.place(data), stock.place(data, far=True)
moved = []
for group in ("bark", "things", "leaves"):
    mine = [b for b in batches if b["group"] == group]
    light, start = open_shade(np.load(core.WORK / f"light-{group}.npy")), 0
    if group == "leaves":
        p = np.concatenate([b["p"] for b in mine])
        hedge = np.concatenate([np.full(len(b["p"]), b["prop"] == "hedge") for b in mine])
        light[~hedge] = soften(p[~hedge], light[~hedge], 0.8, 0.6)
        # The ends of each piece of hedge stand inside the next one, in the dark: spread the light along, not up
        light[hedge] = 1.2 * soften(p[hedge], light[hedge], vec(2.5, 0.35, 2.5), 0.92)
    chunks = {}
    for b in mine:
        b["light"] = light[start : start + len(b["p"])]
        start += len(b["p"])
        if b["prop"] == "traffic-light":
            show_lenses(b)
        where = b["part"] or here.chunk(*b["at"])
        chunks.setdefault(here.near_chunk(where, *b["at"]) if where in here.SPLIT else where, []).append(b)
    for near, far in zip(mine, (b for b in lighter if b["group"] == group)):
        where = near["part"] or here.chunk(*near["at"])
        if where in here.SPLIT and near["prop"] not in ONLY_NEAR:
            far["light"], there = carried_over(near, far), here.near_chunk(where, *near["at"]).replace("near", "far")
            if group == "bark":
                # Six triangles in plain brown among the other things, to save drawing them on their own
                moved.append((there, dict(far, uv=np.full_like(far["uv"], stock.PLAIN), tint=far["tint"] * BARK)))
            else:
                chunks.setdefault(there, []).append(far)
    if group == "things":
        for where, b in moved:
            chunks.setdefault(where, []).append(b)
    for where, part in sorted(chunks.items()):
        join = lambda k: np.concatenate([b[k] for b in part])  # noqa: E731
        n = len(join("p")) * 3
        uv = join("uv")
        if group == "bark":
            uv = uv - np.floor(uv.min(1, keepdims=True))
        uv = uv.reshape(-1, 2)
        colour = np.dstack([join("tint") * join("light"), join("shine")]).reshape(-1, 4)
        entry = dict(chunk=where, material=group, vertices=n, indices=n)
        entry["position"] = put(join("p").reshape(-1, 3).astype(np.float32))
        entry["uv"] = put(np.stack([uv[:, 0], 1 - uv[:, 1]], -1).astype(np.float32))
        entry["colour"] = put(colour.astype(np.float32))
        entry["index"] = put(np.arange(n, dtype=np.uint32))
        if group == "things":
            entry["normal"] = put(join("n").reshape(-1, 3).astype(np.float32))
        listing.append(entry)
(core.WORK / "mesh.bin").write_bytes(blob)
(core.WORK / "mesh.json").write_text(json.dumps(dict(meshes=listing)))
print(sum(m["indices"] for m in listing) // 3, "triangles in", len(listing), "meshes")
