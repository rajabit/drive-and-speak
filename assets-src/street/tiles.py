"""
Stage 1: the repeating surfaces, the decals and the sky, from the ambientCG pictures.
Small relief is painted into the colour, because baked light cannot show it: the shapes in
their normal maps are lit from above, which suits walls in sun and in shade alike.
"""

import json
import math
import random
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from streetlib import atlas, core  # noqa: E402
from streetlib.pictures import fractal, load, noise, resize, save, smooth, source, to_linear, to_srgb  # noqa: E402

TILES = core.OUT / "tiles"
TILES.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(4)


def lit(name, res="2K", relief=0.5, occlusion=0.8):
    colour = to_linear(source(name, "Color", res))
    normal = source(name, "NormalGL", res) * 2 - 1
    colour *= 1 + relief * (normal[..., 1:2] * 0.8 + normal[..., 0:1] * 0.35)
    if (core.VENDOR / name / f"{name}_{res}-JPG_AmbientOcclusion.jpg").exists():
        ao = source(name, "AmbientOcclusion", res)
        colour *= 1 - occlusion * (1 - ao)
    return np.clip(colour, 0, 1)


def grid(w, h):
    return np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)


def level(a, w, h, amount=0.8, size=8):
    """Evens out large light and dark areas, which give a repeated picture away."""
    small = resize(a, size, size)
    wide = resize(np.tile(small, (3, 3, 1)), w * 3, h * 3)[h : 2 * h, w : 2 * w]
    return a * (1 + amount * (a.mean((0, 1)) / np.maximum(wide, 1e-4) - 1))


def road():
    a = level(resize(lit("Asphalt031", relief=0.9, occlusion=0.5), 1024, 1024), 1024, 1024, 0.7)
    grey = a.mean(-1, keepdims=True)
    # Worn stones are paler than the tar between them
    grey = grey.mean() * np.maximum(grey / grey.mean(), 0) ** 1.15
    save(TILES / "road.png", to_srgb(grey * core.vec(0.86, 0.845, 0.82).astype(np.float32)))


def paving():
    w, h = 2048, 512
    u, v = grid(w, h)
    along, across = u * 7.32, v * 2.2
    grain = resize(np.tile(lit("Asphalt031", relief=0.6).mean(-1, keepdims=True), (1, 2, 1)), w, h)[..., 0]
    grain = grain / grain.mean()
    stone = resize(np.tile(to_linear(source("Concrete034", "Color")), (1, 1, 1)), w, h).mean(-1)
    stone = stone / stone.mean()
    tone = np.ones((h, w), np.float32)
    warm = np.zeros((h, w), np.float32)
    joint = np.full((h, w), 9.0, np.float32)

    def piece(s0, s1, t0, t1, k, tilt):
        nonlocal tone, warm, joint
        for wrap in (-7.32, 0, 7.32):
            inside = (along >= s0 + wrap) & (along < s1 + wrap) & (across >= t0) & (across < t1)
            tone = np.where(inside, k, tone)
            warm = np.where(inside, tilt, warm)
            edge = np.minimum(np.minimum(along - s0 - wrap, s1 + wrap - along), np.minimum(across - t0, t1 - across))
            joint = np.where(inside, edge, joint)

    for i in range(8):
        piece(i * 0.915, (i + 1) * 0.915, 0.0, 0.225, rng.normal(1.0, 0.07), rng.normal(0, 0.02))
    rows = [0.225, 0.85, 1.475, 2.2]
    for r, (t0, t1) in enumerate(zip(rows, rows[1:])):
        at = (r % 2) * 0.4575
        for i in range(8):
            piece(at + i * 0.915, at + (i + 1) * 0.915, t0, t1, rng.normal(0.98, 0.09), rng.normal(0, 0.035))
    wander = 0.004 * (fractal(u * 90, v * 28, octaves=2, seed=5, wrap=(90, 28)) - 0.5)
    gap = 1 - smooth(0.002, 0.0085, joint + wander)
    rounded = 1 - 0.16 * (1 - smooth(0.0, 0.03, joint))
    blotch = fractal(u * 24, v * 7, octaves=4, seed=11, wrap=(24, 7))
    fine = fractal(u * 160, v * 48, octaves=3, seed=12, wrap=(160, 48))
    a = 0.30 * tone * stone**1.5 * (0.62 + 0.38 * grain) * (0.8 + 0.4 * blotch) * (0.93 + 0.14 * fine) * rounded
    # Trodden chewing gum
    for _ in range(46):
        x, y, r = rng.uniform(0, 7.32), rng.uniform(0.3, 2.1), rng.uniform(0.009, 0.02)
        a *= 1 - 0.32 * (1 - smooth(r * 0.6, r, np.hypot(along - x, across - y) + wander))
    colour = np.stack([a * (1.03 + warm), a, a * (0.93 - warm)], -1)
    # A few cracked slabs
    for x, y in ((1.3, 0.5), (4.55, 1.2), (6.1, 1.75), (3.1, 1.6)):
        line = np.abs((along - x) * 0.8 + (across - y) * 0.6 + 0.09 * (fractal(u * 40, v * 12, octaves=3, seed=21, wrap=(40, 12)) - 0.5))
        near = smooth(0.42, 0.3, np.hypot(along - x, across - y))
        colour *= 1 - (0.6 * near * (1 - smooth(0.0015, 0.005, line)))[..., None]
    moss = np.where(fractal(u * 40, v * 12, octaves=3, seed=31, wrap=(40, 12)) > 0.55, 1.0, 0.0)[..., None]
    fill = core.vec(0.055, 0.05, 0.04) * (1 - moss) + core.vec(0.045, 0.06, 0.02) * moss
    colour = colour * (1 - gap[..., None]) + fill * gap[..., None]
    save(TILES / "paving.png", to_srgb(colour))


def bricks():
    a = lit("Bricks074", relief=0.8, occlusion=0.7)
    # The mortar photographed blue: make it the sandy grey of a British wall
    blue = smooth(-0.01, 0.05, a[..., 2:3] - a[..., 0:1] * 0.78)
    mortar = a.mean(-1, keepdims=True) * core.vec(1.12, 1.02, 0.86) * 0.95
    a = a * (1 - blue) + mortar * blue
    a = level(resize(a.astype(np.float32), 1024, 1024), 1024, 1024, 0.75)
    grey = a.mean(-1, keepdims=True)
    a = np.clip(grey + (a - grey) * 1.12, 0, 1) * core.vec(1.0, 0.93, 0.86)
    save(TILES / "brick.png", to_srgb(a * 0.92))
    b = level(resize(lit("Bricks097", relief=0.8), 1024, 512), 1024, 512, 0.7)
    grey = b.mean(-1, keepdims=True)
    save(TILES / "oldbrick.png", to_srgb((grey + (b - grey) * 0.8) * 0.85))


def clay_tiles(side, average):
    """Plain roof tiles, grey, to be coloured by their tint. The slate picture is all veins, which look like fur in brown."""
    across, up = 20, 32
    u, v = grid(side, side)
    row = np.floor(v * up)
    x = u * across + 0.5 * (row % 2)
    y = v * up - row
    r = np.random.default_rng(12)
    each = (row.astype(int), np.floor(x).astype(int) % across)
    tone = 1 + r.normal(0, 0.11, (up, across))[each]
    lift = r.uniform(0.02, 0.09, (up, across))[each]
    gap = np.abs(x - np.floor(x) - 0.5)
    # The tile above overhangs: a dark step under its lower edge, and a worn light edge on it
    k = tone * (1 - 0.72 * (1 - smooth(0.0, 0.06 + lift, 1 - y))) * (1 + 0.16 * (1 - smooth(0.04, 0.16, y)))
    k = k * (1 - 0.6 * smooth(0.455, 0.49, gap))
    grain = fractal(u * 96, v * 96, octaves=3, seed=5, wrap=(96, 96)) * 0.5 + fractal(u * 9, v * 9, octaves=4, seed=8, wrap=(9, 9)) * 0.5
    k = k * (0.72 + 0.56 * grain)
    return np.clip(k * average / k.mean(), 0, 1).astype(np.float32)


def others():
    a = level(resize(lit("RoofingTiles003", relief=1.0), 1024, 1024), 1024, 1024, 0.6)
    save(TILES / "roof.png", to_srgb(a * 1.5))
    save(TILES / "tiles.png", to_srgb(clay_tiles(1024, a.mean() * 1.5)[..., None].repeat(3, -1)))
    a = resize(lit("PaintedPlaster017", relief=1.1), 512, 512)
    grey = a.mean(-1, keepdims=True)
    # White on average, so that the colour of each thing is the one it is given
    save(TILES / "plain.png", to_srgb(np.clip(grey / grey.mean() * 0.9, 0, 1).repeat(3, -1)))
    save(TILES / "bark.png", to_srgb(resize(lit("Bark014", "1K", relief=0.9), 512, 512) * 1.15))
    a = level(resize(lit("Grass004", "1K", relief=0.7), 512, 512), 512, 512, 0.8)
    grey = a.mean(-1, keepdims=True)
    save(TILES / "grass.png", to_srgb((grey + (a - grey) * 0.72) * core.vec(0.95, 0.98, 1.05)))
    # Fence: six boards to 1.8 m
    w, h = 512, 512
    u, v = grid(w, h)
    board = np.floor(u * 6)
    edge = np.abs(u * 6 - board - 0.5)
    fibre = fractal(u * 128, v * 5, octaves=3, seed=3, wrap=(128, 5)) * 0.6 + fractal(u * 40, v * 3, octaves=3, seed=9, wrap=(40, 3)) * 0.4
    tone = np.array([1.0, 0.86, 1.1, 0.93, 1.04, 0.88])[board.astype(int) % 6]
    k = tone * (0.62 + 0.75 * fibre) * (1 - 0.88 * smooth(0.465, 0.485, edge)) * (1 + 0.15 * smooth(0.3, 0.44, edge))
    save(TILES / "fence.png", to_srgb(np.clip(k * 0.82, 0, 1)[..., None].repeat(3, -1)))


def decals():
    width, height, density = atlas.SHEETS["decals"]
    placed = atlas.PLACED["decals"]
    (core.OUT / "decals.json").write_text(json.dumps(dict(size=[width, height], density=density, placed=placed)))
    subprocess.run(["node", str(Path(__file__).with_name("decals.mjs"))], check=True)
    colour, alpha = to_linear(load(core.OUT / "decals-clean.png")), load(core.OUT / "decals-clean-alpha.png")[..., 0]
    x, y = np.meshgrid(np.arange(width) / density, np.arange(height) / density)
    grain = resize(source("Asphalt031", "Displacement"), 800, 800)[..., 0]
    grain = np.tile(grain, (2, 2))[:height, :width]
    grain = (grain - grain.mean()) / grain.std()
    slow = fractal(x * 2.2, y * 2.2, octaves=4, seed=41)
    fine = fractal(x * 30, y * 30, octaves=3, seed=42)
    box = lambda n: tuple(slice(round(placed[n][1 - i] * density), round((placed[n][1 - i] + placed[n][3 - i]) * density)) for i in (0, 1))  # noqa: E731
    local = lambda n: (x[box(n)] - placed[n][0], y[box(n)] - placed[n][1], placed[n][2], placed[n][3])  # noqa: E731

    # Paint is worn off the tops of the stones and at its edges
    for name, wear in (("white", 0.42), ("yellow", 0.5), ("roundel", 0.62), ("tar", 0.38)):
        b = box(name)
        px, py, w, h = local(name)
        edge = np.minimum(py, h - py)
        if name == "roundel":
            edge = np.full_like(edge, 1.0)
        keep = grain[b] * 0.13 + slow[b] * 1.1 + fine[b] * 0.35 - wear
        ragged = smooth(0.0, 0.016, edge - 0.012 * fine[b] - 0.002)
        alpha[b] *= smooth(-0.12, 0.2, keep) * ragged * (0.93 if name != "tar" else 0.62)
        colour[b] *= (0.78 + 0.24 * slow[b] + 0.05 * grain[b])[..., None] * (0.86 if name != "tar" else 1)
    for name in ("manhole", "manhole-long", "gully", "stopcock"):
        b = box(name)
        colour[b] *= (0.45 + 0.7 * slow[b] + 0.3 * fine[b])[..., None] * core.vec(1.0, 0.93, 0.85) * 0.75
    # Cracks: thin dark lines that wander and fork
    b = box("crack")
    px, py, w, h = local("crack")
    line = np.full(px.shape, 9.0)
    for seed, start, slant in ((51, 0.5, 0.0), (52, 0.42, 0.22), (53, 0.62, -0.25)):
        middle = h * (start + slant * (px / w - 0.3)) + 0.16 * (fractal(px * 3.2, 0 * px, octaves=5, seed=seed) - 0.5)
        reach = np.where(seed == 51, 0, smooth(0.05, 0.0, np.abs(px / w - 0.55) - 0.25) * 0 + np.where(px / w > 0.35, 0, 1))
        line = np.minimum(line, np.abs(py - middle) + reach)
    ends = smooth(0, 0.25, px) * smooth(0, 0.25, w - px)
    alpha[b] = (1 - smooth(0.002, 0.0085, line + 0.004 * fine[b])) * ends * 0.85
    colour[b] = 0.018
    leaves_and_weeds(colour, alpha, placed, density)
    # Colour carries on under the transparent parts, so edges do not go pale or dark when shrunk
    solid = alpha > 0.02
    for name in placed:
        b = box(name)
        if solid[b].any():
            colour[b][~solid[b]] = colour[b][solid[b]].mean(0)
    save(TILES / "decals.png", to_srgb(colour))
    save(TILES / "decals-alpha.png", alpha[..., None])


def leaves_and_weeds(colour, alpha, placed, density):
    """Litter and gutter weeds, put together from the photographed leaves."""
    pick = random.Random(8)
    sheet = to_linear(source("LeafSet024", "Color"))
    mask = source("LeafSet024", "Opacity")[..., 0]
    n = sheet.shape[0]
    third = n // 3
    leaves = [(slice(i * third, (i + 1) * third), slice(j * third, (j + 1) * third)) for i in range(3) for j in range(3)]

    def stamp(px, py, size, turn, squeeze, tint, limit):
        k = pick.choice(leaves)
        r = max(2, int(size * density * 0.75))
        cx, cy = int(px * density), int(py * density)
        yy, xx = np.mgrid[cy - r : cy + r + 1, cx - r : cx + r + 1]
        dx, dy = (xx - px * density) / (size * density), (yy - py * density) / (size * density)
        s = dx * math.cos(turn) + dy * math.sin(turn)
        t = (-dx * math.sin(turn) + dy * math.cos(turn)) / squeeze
        ok = (np.abs(s) < 0.49) & (np.abs(t) < 0.49) & (xx >= limit[0]) & (xx < limit[1]) & (yy >= limit[2]) & (yy < limit[3])
        yy, xx, s, t = yy[ok], xx[ok], s[ok], t[ok]
        sy, sx = ((t + 0.5) * third).astype(int), ((s + 0.5) * third).astype(int)
        m = mask[k][sy, sx]
        keep = m > 0.4
        colour[yy[keep], xx[keep]] = sheet[k][sy[keep], sx[keep]] * tint
        alpha[yy[keep], xx[keep]] = 1

    x, y, w, h = placed["leaves"]
    limit = [int(v * density) for v in (x, x + w, y, y + h)]
    for _ in range(26):
        brown = pick.random()
        tint = core.vec(1.5, 0.62, 0.5) * 0.55 if brown < 0.55 else core.vec(2.2, 1.15, 0.5) * 0.6 if brown < 0.85 else core.vec(0.8, 0.7, 0.6)
        stamp(x + w * pick.gauss(0.5, 0.2), y + h * pick.gauss(0.5, 0.2), pick.uniform(0.05, 0.085), pick.uniform(0, 6.28), pick.uniform(0.6, 1), tint, limit)
    x, y, w, h = placed["weeds"]
    limit = [int(v * density) for v in (x, x + w, y, y + h)]
    for _ in range(14):
        cx, tall = x + pick.uniform(0.06, w - 0.06), pick.uniform(0.05, 0.24)
        for _ in range(int(12 + tall * 110)):
            up = pick.random() ** 0.8
            px = cx + pick.gauss(0, 0.05) * (0.5 + up)
            stamp(px, y + 0.01 + up * tall, pick.uniform(0.03, 0.055), pick.uniform(0.2, 2.9), pick.uniform(0.35, 0.8),
                  core.vec(0.62, 0.72, 0.5) * (0.35 + 0.6 * up) * pick.uniform(0.8, 1.2), limit)  # fmt: skip


SKY_MAX = 1.6


def sky():
    """Turns the sky so that its sun is where layout.json has it, and splits the sun off."""
    a = load(core.VENDOR / "DaySkyHDRI069B/DaySkyHDRI069B_4K_HDR.exr")
    h, w, _ = a.shape
    sun = core.unit(core.vec(*core.LAYOUT["sunDirection"]))
    sun_u = math.atan2(sun[2], sun[0]) / math.tau + 0.5
    sun_up = math.degrees(math.asin(sun[1]))
    shift = sun_u - 0.50061
    u = (np.arange(w) + 0.5) / w
    up = np.degrees(((np.arange(h) + 0.5) / h - 0.5) * math.pi)
    # The photographed sun is lower than ours: stretch the sky upwards, only around it
    away = (u - sun_u + 0.5) % 1 - 0.5
    pull = np.exp(-((away * 360 / 60) ** 2))[None, :]
    e = up[:, None]
    lower = np.where(e < 0, e, np.where(e < sun_up, e * 25.18 / sun_up, 90 - (90 - e) * (90 - 25.18) / (90 - sun_up)))
    source_up = e + (lower - e) * pull
    y = np.clip((source_up / 180 + 0.5) * h - 0.5, 0, h - 1.001)
    x = ((u - shift) % 1 * w - 0.5) % w
    y0, x0 = np.floor(y).astype(int), np.floor(x).astype(int)[None, :].repeat(h, 0)
    fy, fx = (y - y0)[..., None], (x - np.floor(x))[None, :, None]
    x1 = (x0 + 1) % w
    b = (a[y0, x0] * (1 - fx) + a[y0, x1] * fx) * (1 - fy) + (a[y0 + 1, x0] * (1 - fx) + a[y0 + 1, x1] * fx) * fy
    b = b.astype(np.float32)
    save(core.OUT / "sky-visible.png", to_srgb(np.clip(b[h // 2 :] / SKY_MAX, 0, 1)))
    # A camera set for daylight sees shade less blue than it is, and thin cloud fills it a little
    calm = np.minimum(b, 2.5)
    calm = (calm + (calm @ np.float32([0.2126, 0.7152, 0.0722]))[..., None] * 0.7) / 1.7 * 1.3
    save(core.OUT / "sky-light.exr", resize(calm, 2048, 1024))
    ring = b[h // 2 + 10 : h // 2 + 60].mean((0, 1))
    print("horizon", ring, "ahead", b[h // 2 + 5 : h // 2 + 50, int(0.72 * w) : int(0.78 * w)].mean((0, 1)))


wanted = [a for a in sys.argv[sys.argv.index("--") + 1 :] if not a.startswith("--")] if "--" in sys.argv else []
for stage in (road, paving, bricks, others, decals, sky):
    if not wanted or stage.__name__ in wanted:
        stage()
        print(stage.__name__)
