"""Street furniture: lamp post, wheelie bin, road signs, telegraph pole, garden gate, pillar box,
traffic light.

blender -b --factory-startup -P furniture.py -- <name>     (art.mjs first: build.sh does)

Blender space: front faces -Y. Road dirt low down is in the vertex colours, so the tiling
pictures can be shared between props.
"""

import json
import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))
import common as C  # noqa: E402

# ------------------------------------------------------------------ shared pictures


def grain(size=512):
    """Fine surface detail from the concrete scan, centred on zero."""
    a = C.resample(C.source('Concrete034', 'Color'), size, size)[..., :3].mean(-1)
    return a - a.mean()


def metal(model, name='metal'):
    """Galvanised steel weathered to a dull grey, rain streaks down it."""
    shape = (512, 512)
    col = np.zeros((*shape, 3)) + C.rgb('#8e9396')
    col *= (1 + 0.55 * grain())[..., None]
    col *= (0.9 + 0.2 * C.noise(shape, 22, 4, 2))[..., None]
    streaks = C.noise(shape, (170, 9), 6, 3)
    col *= (0.86 + 0.28 * streaks)[..., None]
    rust = C.smooth(0.70, 0.82, C.noise(shape, 48, 9, 4))
    col = C.mix(col, np.zeros_like(col) + C.rgb('#6b5f52'), rust * 0.45)
    model.material(name, map=model_texture('metal', col), metallic=0.55, roughness=0.5)


def model_texture(name, pixels):
    path = C.work('shared', f'{name}.png')
    C.write_png(path, pixels)
    return path


def normal_map(height, strength):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    n = np.stack([-dx, dy, np.ones_like(height)], -1)
    return n / np.linalg.norm(n, axis=-1)[..., None] * 0.5 + 0.5


def grime(mesh, top=0.45, strength=0.6, seed=2, shade=None):
    """Vertex colours: splashed with road dirt up to about `top`."""
    p = mesh.v[mesh.t]
    splash = C.smooth(top, 0.0, p[..., 2] + (C.noise3(p, 0.09, seed) - 0.5) * top * 0.6) * strength
    dirt = np.array((0.36, 0.30, 0.22))
    c = 1 - splash[..., None] * (1 - dirt)
    mesh.c = c * (1 if shade is None else np.asarray(shade))
    return mesh


def split_z(mesh_profile, heights):
    """Adds points to a lathe profile, so dirt has somewhere to be painted."""
    out = []
    for (z0, r0), (z1, r1) in zip(mesh_profile, mesh_profile[1:]):
        out.append((z0, r0))
        out += [(z, r0 + (r1 - r0) * (z - z0) / (z1 - z0)) for z in heights if z0 + 0.01 < z < z1 - 0.01]
    return out + [mesh_profile[-1]]


def column(profile, sides, v_metres, around=1.0):
    """A lathe whose picture repeats every `v_metres` up it."""
    m = C.lathe(profile, sides, smooth_angle=45)
    p = m.v[m.t]
    angle = np.arctan2(p[..., 1], p[..., 0]) / math.tau
    # keep the three corners of a face on the same side of the seam
    angle += np.where(angle - angle.max(1, keepdims=True) < -0.5, 1.0, 0.0)
    m.uv = np.stack([angle * around, -p[..., 2] / v_metres], -1)
    return m


def planar(mesh, scale):
    """Tiles a picture over a mesh, `scale` metres to the picture, seen along the nearest axis."""
    n = C.face_normals(mesh.v, mesh.t)
    p = mesh.v[mesh.t]
    axis = np.argmax(np.abs(n), axis=1)
    uv = np.zeros((mesh.count, 3, 2))
    for a, (i, j) in enumerate(((1, 2), (0, 2), (0, 1))):
        pick = axis == a
        uv[pick] = np.stack([p[pick][..., i], -p[pick][..., j]], -1) / scale
    mesh.uv = uv
    return mesh


# ------------------------------------------------------------------ lamp post


def lamp_post(model):
    metal(model)
    model.material('lens', color=C.linear('#c9cfd2'), roughness=0.12, metallic=0.3)
    profile = split_z(
        [(0.0, 0.098), (0.04, 0.098), (0.05, 0.085), (1.18, 0.083), (1.30, 0.062), (5.55, 0.045)], (0.12, 0.3, 0.55, 2.6, 4.0)
    )
    post = column(profile, 12, 1.0)
    # the base door and its two screws
    door = planar(C.box((0.085, 0.012, 0.56), (0, -0.081, 0.62), bevel=0.004), 1.0)
    post.add(door)
    for z in (0.40, 0.84):
        post.add(planar(C.box((0.02, 0.008, 0.02), (0, -0.09, z)), 1.0))
    arm = C.tube([(0, 0, 5.52), (0, -0.015, 5.73), (0, -0.09, 5.87), (0, -0.22, 5.935), (0, -0.36, 5.95)], [0.045, 0.043, 0.04, 0.037, 0.035], 8, v_metres=1.0)
    post.add(arm)
    # the lantern: a flat tapered head, its glass underneath
    tilt = C.turn((1, 0, 0), -6)

    def ring(z, w, d, y=0.0):
        r = C.rounded_rect(w, d, min(w, d) * 0.38, 3)
        return np.column_stack([r[:, 0], r[:, 1] + y, np.full(len(r), z)])

    head = [ring(-0.035, 0.2, 0.44), ring(-0.01, 0.27, 0.56), ring(0.025, 0.25, 0.53), ring(0.06, 0.16, 0.38, 0.02)]
    lantern = C.loft(head, smooth_angle=50).add(C.cap(head[-1])).add(C.cap(head[0], up=False))
    lantern = planar(lantern.moved(tilt, (0, -0.56, 5.95)), 1.0)
    post.add(lantern)
    model.add('metal', grime(post, 0.5, 0.65))
    lens = C.cap(ring(-0.0365, 0.15, 0.34), up=False).moved(tilt, (0, -0.56, 5.95))
    model.add('lens', lens)


# ------------------------------------------------------------------ road signs


def signs_picture():
    art = C.read_image(C.work('shared', 'signs-art.png'))[..., :3]
    shape = art.shape[:2]
    # road film and rain marks, not so much that the colours stop doing their job
    film = C.noise(shape, 90, 3, 4)
    streak = C.noise(shape, (220, 12), 8, 3)
    art = art * (0.93 + 0.1 * film)[..., None] * (0.95 + 0.08 * streak)[..., None]
    speck = C.smooth(0.78, 0.86, C.noise(shape, 5, 12, 2))
    art = C.mix(art, np.zeros_like(art) + C.rgb('#77705f'), speck * 0.35)
    return model_texture('signs', art)


def outline(corners, radius, steps=4):
    """Rounds the corners of a convex outline given as (x, z) points, anticlockwise from the front."""
    out = []
    n = len(corners)
    for i in range(n):
        p, a, b = (np.array(corners[k], float) for k in (i, i - 1, (i + 1) % n))
        u, v = (a - p) / np.linalg.norm(a - p), (b - p) / np.linalg.norm(b - p)
        half = math.acos(np.clip(u @ v, -1, 1)) / 2
        cut = radius / math.tan(half)
        start, end = p + u * cut, p + v * cut
        centre = p + (u + v) / np.linalg.norm(u + v) * radius / math.sin(half)
        a0 = math.atan2(*(start - centre)[::-1])
        a1 = math.atan2(*(end - centre)[::-1])
        turn = (a1 - a0 + math.pi) % math.tau - math.pi
        for k in range(steps + 1):
            t = a0 + turn * k / steps
            out.append(centre + radius * np.array((math.cos(t), math.sin(t))))
    return np.array(out)


def plate(model, shape, y, art, size=1024, thick=0.012):
    """A flat sign: artwork in front, grey behind. `art` = (x, z of its top left, px per metre,
    left, top of the region in the atlas)."""
    x0, z0, k, left, top = art
    n = len(shape)
    front = np.column_stack([shape[:, 0], np.full(n, y - thick), shape[:, 1]])
    back = front + (0, thick, 0)
    centre = front.mean(0)

    def fan(ring, mid, flip):
        v = np.concatenate([ring, mid[None]])
        t = np.array([(i, (i + 1) % n, n) for i in range(n)])
        if flip:
            t = t[:, ::-1]
        return C.Mesh(v, t)

    face = fan(front, centre, False)
    if C.face_normals(face.v, face.t)[:, 1].mean() > 0:
        face = fan(front, centre, True)
    p = face.v[face.t]
    face.uv = np.stack([(left + (p[..., 0] - x0) * k) / size, (top + (z0 - p[..., 2]) * k) / size], -1)
    model.add('sign', face)
    rear = fan(back, centre + (0, thick, 0), False)
    if C.face_normals(rear.v, rear.t)[:, 1].mean() < 0:
        rear = fan(back, centre + (0, thick, 0), True)
    edge = C.loft([front, back], smooth_angle=30)
    mid = edge.v[edge.t].mean(1) - centre
    if np.sum(C.face_normals(edge.v, edge.t)[:, [0, 2]] * mid[:, [0, 2]]) < 0:
        edge.t, edge.uv, edge.n = edge.t[:, ::-1], edge.uv[:, ::-1], -edge.n[:, ::-1]
    model.add('metal', planar(rear.add(edge), 1.0))


def sign_post(model, x, height, radius=0.038, sides=8):
    post = column(split_z([(0.0, radius), (height, radius)], (0.1, 0.3, 0.55)), sides, 1.0)
    ring = np.array([(radius * math.cos(a), radius * math.sin(a), height) for a in np.arange(sides) * math.tau / sides])
    post.add(planar(C.cap(ring), 1.0))
    model.add('metal', grime(post.moved(at=(x, 0, 0)), 0.45, 0.7))


def sign_materials(model):
    metal(model)
    model.material('sign', map=signs_picture(), roughness=0.34)


def clamps(model, heights):
    for z in heights:
        model.add('metal', planar(C.box((0.14, 0.085, 0.045), (0, -0.008, z), bevel=0.02), 1.0))


def sign_give_way(model):
    sign_materials(model)
    low, top = 2.1, 2.1 + 0.6495
    shape = outline([(0, low), (0.375, top), (-0.375, top)], 0.028)
    plate(model, shape, -0.05, (-0.375, top, 512 / 0.75, 0, 0))
    sign_post(model, 0, top + 0.02)
    clamps(model, (2.47, 2.69))


def sign_20_zone(model):
    sign_materials(model)
    low, top = 2.1, 2.85
    shape = outline([(-0.3, low), (0.3, low), (0.3, top), (-0.3, top)], 0.039)
    plate(model, shape, -0.05, (-0.3, top, 400 / 0.6, 512, 0))
    sign_post(model, 0, top + 0.02)
    clamps(model, (2.25, 2.7))


def sign_street_name(model):
    sign_materials(model)
    low, top = 0.62, 0.845
    shape = outline([(-0.45, low), (0.45, low), (0.45, top), (-0.45, top)], 0.008, 2)
    plate(model, shape, -0.028, (-0.45, top, 1024 / 0.9, 0, 768))
    for x in (-0.34, 0.34):
        sign_post(model, x, top - 0.01, 0.028, 6)


def sign_roundabout(model):
    sign_materials(model)
    low, top = 2.1, 2.1 + 0.6495
    shape = outline([(-0.375, low), (0.375, low), (0, top)], 0.028)
    plate(model, shape, -0.05, (-0.375, top, 340 / 0.75, 0, 460))
    sign_post(model, 0, top + 0.02)
    clamps(model, (2.2, 2.45))


def sign_chevron(model):
    """What stands on the island opposite each road: which way to turn, twice."""
    sign_materials(model)
    side, low = 0.55, 0.72
    for i in range(3):
        x = (i - 1.5) * side
        shape = outline([(x, low), (x + side, low), (x + side, low + side), (x, low + side)], 0.004, 1)
        plate(model, shape, -0.05, (x, low + side, 256 / side, 768, 508))
    middle = 1.68
    ring = np.arange(20) * math.tau / 20
    plate(model, np.column_stack([0.3 * np.cos(ring), middle + 0.3 * np.sin(ring)]), -0.05, (-0.3, middle + 0.3, 256 / 0.6, 512, 508))
    for x in (-0.55, 0.55):
        sign_post(model, x, low + side + 0.02)
    sign_post(model, 0, middle + 0.2)
    clamps(model, (0.85, 1.14, 1.6))


# ------------------------------------------------------------------ telegraph pole


def timber():
    """Creosoted pine after years outdoors: grain and splits running up it."""
    shape = (512, 512)
    fine = C.noise(shape, (90, 4), 2, 3)
    broad = C.noise(shape, (220, 34), 5, 3)
    cracks = C.smooth(0.035, 0.0, np.abs(C.noise(shape, (190, 17), 14, 2) - 0.5)) * C.smooth(0.45, 0.65, C.noise(shape, (130, 40), 3, 2))
    col = C.mix(np.zeros((*shape, 3)) + C.rgb('#3d2d21'), np.zeros((*shape, 3)) + C.rgb('#75665a'), C.smooth(0.3, 0.75, broad))
    col *= (0.66 + 0.68 * fine)[..., None] * (1 + 0.3 * grain())[..., None]
    col *= (1 - 0.7 * cracks)[..., None]
    height = fine * 0.6 + broad * 0.3 - cracks * 1.4
    return col, height


def telegraph_pole(model):
    col, height = timber()
    model.material('wood', map=model_texture('timber', col), normal_map=model_texture('timber-normal', normal_map(height, 2.2)), roughness=0.9)
    metal(model)
    profile = split_z([(0.0, 0.14), (8.25, 0.094), (8.34, 0.082), (8.38, 0.03)], (0.3, 0.55, 1.6, 3.0, 5.0, 6.8))
    pole = column(profile, 12, 1.2, 1.0)
    top = np.array([(0.03 * math.cos(a), 0.03 * math.sin(a), 8.38) for a in np.arange(12) * math.tau / 12])
    pole.add(planar(C.cap(top), 0.5))
    model.add('wood', grime(pole, 0.55, 0.5))
    radius = lambda z: 0.14 - 0.046 * z / 8.25
    steel = C.Mesh()
    # climbing steps, alternating, well out of reach
    for k, z in enumerate(np.arange(3.2, 7.2, 0.36)):
        s = 1 if k % 2 else -1
        r = radius(z)
        steel.add(planar(C.tube([(s * r * 0.9, 0, z), (s * (r + 0.13), 0, z), (s * (r + 0.135), 0, z + 0.035)], 0.011, 4), 1.0))
    # the ring the drop wires are tied to, its insulators, and a joint box
    for z in (7.86, 8.08):
        band = C.lathe([(z - 0.022, radius(z) + 0.006), (z + 0.022, radius(z) + 0.006)], 12)
        steel.add(planar(band, 1.0))
    for a in range(6):
        angle = a * math.tau / 6 + 0.3
        out = np.array((math.cos(angle), math.sin(angle), 0))
        r = radius(8.08)
        steel.add(planar(C.tube([out * r + (0, 0, 8.08), out * (r + 0.09) + (0, 0, 8.09)], 0.008, 4), 1.0))
        steel.add(planar(C.box((0.035, 0.035, 0.055), tuple(out * (r + 0.095) + (0, 0, 8.11))), 1.0))
    steel.add(planar(C.box((0.13, 0.09, 0.36), (0, -radius(6.6) - 0.035, 6.6), bevel=0.03), 1.0))
    # the cable run down to the box and the number plate
    steel.add(planar(C.tube([(0.03, -radius(6.8) - 0.012, 6.8), (0.04, -radius(7.5) - 0.012, 7.5), (0.02, -radius(8.0) - 0.008, 8.0)], 0.012, 4), 1.0))
    steel.add(planar(C.box((0.075, 0.008, 0.11), (0, -radius(1.75) - 0.002, 1.75)), 0.25))
    model.add('metal', grime(steel, 0.3, 0.4))


# ------------------------------------------------------------------ wheelie bin


def wheelie_bin(model):
    """A 240 litre bin. `body` is near white so the street can colour it."""
    shape = (512, 512)
    col = np.zeros((*shape, 3)) + 0.86
    col *= (1 + 0.16 * grain())[..., None]
    col *= (0.93 + 0.1 * C.noise(shape, 110, 5, 4))[..., None]
    scratch = C.smooth(0.03, 0.0, np.abs(C.noise(shape, (7, 70), 23, 2) - 0.5)) * C.smooth(0.55, 0.75, C.noise(shape, 80, 31, 2))
    col = np.clip(col + 0.22 * scratch[..., None], 0, 1)
    model.material('body', color=C.linear('#27392c'), map=model_texture('bin-plastic', col), roughness=0.46)
    model.material('trim', color=[0.8, 0.8, 0.8, 1], roughness=0.55)

    def ring(z, w, d, y=0.0, r=0.07):
        q = C.rounded_rect(w, d, r, 2)
        return np.column_stack([q[:, 0], q[:, 1] + y, np.full(len(q), z)])

    shell = [
        ring(0.035, 0.40, 0.46, -0.02), ring(0.085, 0.455, 0.53, -0.015), ring(0.30, 0.475, 0.56, -0.012), ring(0.62, 0.515, 0.615, -0.006),
        ring(0.89, 0.548, 0.658), ring(0.915, 0.575, 0.69), ring(0.985, 0.585, 0.70),
    ]  # fmt: skip
    body = C.loft(shell, smooth_angle=42).add(C.cap(shell[0], up=False))
    lid = [
        ring(0.975, 0.60, 0.735, -0.008), ring(1.012, 0.603, 0.738, -0.008), ring(1.035, 0.57, 0.70, -0.008), ring(1.058, 0.50, 0.60, -0.02, 0.1),
        ring(1.072, 0.34, 0.40, -0.02, 0.1),
    ]  # fmt: skip
    body.add(C.loft(lid, smooth_angle=50).add(C.cap(lid[-1])).add(C.cap(lid[0], up=False)))
    # moulded ribs up the front and the lifting comb under the rim
    for x in (-0.15, 0.15):
        body.add(C.box((0.035, 0.028, 0.56), (x, -0.312, 0.55), ).moved(C.turn((1, 0, 0), 4.0), (0, 0.04, 0)))
    body.add(C.box((0.36, 0.035, 0.055), (0, -0.345, 0.905)))
    planar(body, 0.8)
    model.add('body', grime(body, 0.34, 0.75, 5))

    black, grey, label = (0.022, 0.022, 0.024), (0.09, 0.09, 0.095), (0.35, 0.35, 0.33)
    parts = []

    def colour(mesh, c, dirty=True):
        mesh.c = np.zeros((mesh.count, 3, 3)) + c
        if dirty:
            p = mesh.v[mesh.t]
            mud = C.smooth(0.2, 0.0, p[..., 2])[..., None] * 0.6
            mesh.c = mesh.c * (1 - mud) + np.array((0.07, 0.055, 0.035)) * mud
        parts.append(mesh)

    for s in (1, -1):
        tyre = C.lathe([(-0.03, 0.07), (-0.022, 0.102), (0.022, 0.102), (0.03, 0.07)], 12, smooth_angle=60)
        hub = C.lathe([(0.03, 0.07), (0.032, 0.0)], 12, smooth_angle=60)
        axis = C.turn((0, 1, 0), 90 * s)
        colour(tyre.moved(axis, (s * 0.262, 0.265, 0.102)), black)
        colour(hub.moved(axis, (s * 0.262, 0.265, 0.102)), grey)
    colour(C.tube([(-0.25, 0.265, 0.102), (0.25, 0.265, 0.102)], 0.014, 5), black, False)
    # push bar at the back
    colour(C.tube([(-0.235, 0.40, 1.005), (0.235, 0.40, 1.005)], 0.019, 6, cap_end=True), black, False)
    for x in (-0.21, -0.07, 0.07, 0.21):
        colour(C.tube([(x, 0.33, 0.975), (x, 0.395, 1.003)], 0.017, 5), black, False)
    for x in (-0.19, 0.19):
        colour(C.box((0.075, 0.06, 0.09), (x, 0.315, 0.06)), black)
    colour(C.quad([(-0.075, -0.3405, 0.71), (0.075, -0.3405, 0.71), (0.075, -0.3455, 0.80), (-0.075, -0.3455, 0.80)]), label, False)
    for m in parts:
        model.add('trim', m)


# ------------------------------------------------------------------ garden gate


def painted_wood():
    """White paint over softwood, lifting along the grain and grubby at the bottom."""
    shape = (512, 512)
    plaster = C.resample(C.source('PaintedPlaster017', 'Color'), 512, 512)[..., :3].mean(-1)
    grain_lines = C.noise(shape, (110, 6), 41, 3)
    paint = np.zeros((*shape, 3)) + C.rgb('#e6e3da')
    paint *= (1 + 0.45 * (plaster - plaster.mean()) + 0.09 * (grain_lines - 0.5))[..., None]
    paint *= (0.92 + 0.12 * C.noise(shape, 75, 43, 4))[..., None]
    peel = C.smooth(0.73, 0.77, C.noise(shape, (44, 13), 47, 4))
    bare = np.zeros((*shape, 3)) + C.rgb('#8a7560')
    bare *= (0.7 + 0.6 * grain_lines)[..., None]
    col = C.mix(paint, bare, peel)
    return col, (1 - peel) * 0.5 + grain_lines * 0.3


def garden_gate(model):
    col, height = painted_wood()
    model.material('paint', map=model_texture('paintwood', col), normal_map=model_texture('paintwood-normal', normal_map(height, 1.4)), roughness=0.55)
    model.material('iron', color=C.linear('#232326'), metallic=0.7, roughness=0.55)
    wood = C.Mesh()
    rng = np.random.default_rng(3)

    def board(x, y, z0, z1, w, d, point):
        ring = lambda z, k=1.0: np.array([(x - w / 2 * k, y - d / 2, z), (x + w / 2 * k, y - d / 2, z), (x + w / 2 * k, y + d / 2, z), (x - w / 2 * k, y + d / 2, z)])
        rings = [ring(z0), ring(0.3), ring(z1)] + ([ring(z1 + point, 0.35)] if point else [])
        m = C.loft(rings, smooth_angle=30).add(C.cap(rings[-1]))
        m = planar(m, 0.5)
        m.uv[..., 0] += rng.random()
        return m

    for k in range(8):
        x = -0.43 + k * 0.86 / 7
        # the tops dip to the middle
        z1 = 0.90 + 0.11 * ((x / 0.43) ** 2)
        wood.add(board(x, -0.012, 0.075, z1, 0.072, 0.022, 0.05))
    for z in (0.23, 0.76):
        wood.add(planar(C.box((0.94, 0.032, 0.085), (0, 0.016, z)), 0.5))
    brace = C.box((0.97, 0.03, 0.075)).moved(C.turn((0, 1, 0), -31), (0, 0.016, 0.495))
    wood.add(planar(brace, 0.5))
    for x in (-0.56, 0.56):
        wood.add(board(x, 0.0, 0.0, 1.10, 0.10, 0.10, 0.0))
        lid = planar(C.box((0.13, 0.13, 0.03), (x, 0, 1.115)), 0.5)
        tip = np.array([(x - 0.065, -0.065, 1.13), (x + 0.065, -0.065, 1.13), (x + 0.065, 0.065, 1.13), (x - 0.065, 0.065, 1.13)])
        point = np.array((x, 0, 1.175))
        pyramid = C.Mesh(np.concatenate([tip, point[None]]), [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)])
        wood.add(lid.add(planar(pyramid, 0.5)))
    model.add('paint', grime(wood, 0.32, 0.8, 7))
    iron = C.Mesh()
    for z in (0.23, 0.76):
        iron.add(C.box((0.27, 0.008, 0.035), (-0.37, -0.027, z)))
        iron.add(C.tube([(-0.505, -0.027, z - 0.04), (-0.505, -0.027, z + 0.04)], 0.014, 6, cap_end=True))
    iron.add(C.box((0.15, 0.012, 0.022), (0.455, -0.03, 0.80)))
    iron.add(C.box((0.03, 0.03, 0.05), (0.515, -0.06, 0.80)))
    ring = [(0.41 + 0.028 * math.cos(a), -0.034, 0.765 + 0.028 * math.sin(a)) for a in np.linspace(0, math.tau, 7)]
    iron.add(C.tube(ring, 0.006, 3))
    model.add('iron', iron)


# ------------------------------------------------------------------ pillar box


def pillar_picture():
    art = C.read_image(C.work('shared', 'postbox-art.png'))[..., :3]
    shape = art.shape[:2]
    art = art * (0.9 + 0.17 * C.noise(shape, 130, 61, 4))[..., None] * (1 + 0.1 * grain(1024))[..., None]
    chips = C.smooth(0.80, 0.84, C.noise(shape, 9, 67, 3)) * C.smooth(0.5, 0.7, C.noise(shape, 120, 71, 2))
    art = C.mix(art, np.zeros_like(art) + C.rgb('#3c1c18'), chips * 0.8)
    faded = C.smooth(0.55, 0.8, C.noise(shape, 200, 73, 3))
    art = C.mix(art, np.clip(art * 1.12 + 0.035, 0, 1), faded * 0.5)
    return model_texture('postbox', art)


def post_box(model):
    model.material('red', map=pillar_picture(), roughness=0.27)
    sides = 32
    # rows of the picture: column, lettering band, cap, plinth
    body = C.lathe(split_z([(0.14, 0.245), (1.36, 0.245)], (0.26, 0.42, 0.65)), sides, (0, 0.0, 1, 0.75), start=90)
    band = C.lathe([(1.36, 0.245), (1.372, 0.262), (1.443, 0.262), (1.452, 0.25)], sides, (0, 0.752, 1, 0.812), start=90)
    cap = C.lathe(
        [(1.452, 0.25), (1.462, 0.287), (1.496, 0.29), (1.512, 0.276), (1.528, 0.236), (1.556, 0.19), (1.582, 0.125),
         (1.597, 0.062), (1.602, 0.0)],
        sides, (0, 0.82, 1, 0.87), smooth_angle=55, start=90,
    )  # fmt: skip
    plinth = C.lathe([(0.0, 0.268), (0.10, 0.268), (0.125, 0.252), (0.142, 0.243)], sides, (0, 0.89, 1, 0.99), start=90)
    bead = C.lathe([(0.142, 0.243), (0.152, 0.254), (0.172, 0.254), (0.184, 0.245)], sides, (0, 0.82, 1, 0.83), start=90)
    hood = C.lathe(
        [(1.228, 0.244), (1.232, 0.283), (1.247, 0.287), (1.272, 0.244)], 8, (0.4, 0.83, 0.6, 0.86), 40, start=270 - 26, arc=52
    )
    for side, a in ((0, 244), (1, 296)):
        at = math.radians(a)
        d = np.array((math.cos(at), math.sin(at), 0))
        pts = [d * 0.244 + (0, 0, 1.228), d * 0.283 + (0, 0, 1.232), d * 0.287 + (0, 0, 1.247), d * 0.244 + (0, 0, 1.272)]
        order = [(0, 1, 2), (0, 2, 3)]
        end = C.Mesh(np.array(pts), order if side == 0 else [t[::-1] for t in order])
        end.uv[:] = (0.5, 0.84)
        hood.add(end)
    whole = body.add(band).add(cap).add(plinth).add(bead).add(hood)
    model.add('red', grime(whole, 0.38, 0.55, 8))


# ------------------------------------------------------------------ traffic light


"""Where the app draws the lit lens, 5 mm in front of ours: read from the file it reads itself."""
with open(os.path.join(C.ROOT, 'apps/web/src/features/sim/crossroads.json')) as _f:
    SIGNAL = json.load(_f)['signalHead']

# regions of the signal head's picture: (left, top, right, bottom) in texels of 512
BOARD = (0, 0, 240, 512)
LENS = {'red': (256, 0, 384, 128), 'amber': (384, 0, 512, 128), 'green': (256, 128, 384, 256)}
BLACK = (384, 128, 512, 256)
YELLOW = (256, 256, 384, 384)
BUTTON_FACE = (384, 256, 512, 492)
BOARD_SIZE = (0.54, 1.16)
BOARD_CORNER = 0.05


def region(box, inset=2):
    """A region as (u0, v0, u1, v1), a little inside it so that mipmaps do not mix neighbours."""
    x0, y0, x1, y1 = box
    return ((x0 + inset) / 512, (y0 + inset) / 512, (x1 - inset) / 512, (y1 - inset) / 512)


def signal_texture():
    """Black paint, the bordered backing board, three lenses that are off, and the yellow button box."""
    col = np.zeros((512, 512, 3)) + C.rgb('#131416')
    col *= (0.9 + 0.2 * C.noise((512, 512), 14, 31, 3))[..., None]
    rough = np.full((512, 512), 0.9)  # matte: a low sun otherwise greys the black
    y, x = np.mgrid[0:512, 0:512] + 0.5

    def inside(px, py, cx, cy, w, h, r):
        """Distance inwards from the edge of a rounded rectangle."""
        qx, qy = np.abs(px - cx) - (w / 2 - r), np.abs(py - cy) - (h / 2 - r)
        out = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0)
        return r - out

    # the white border: 25 mm wide, a hand's edge in from the outline
    scale = BOARD[3] / BOARD_SIZE[1]
    d = inside(x, y, BOARD[2] / 2, BOARD[3] / 2, BOARD[2], BOARD[3], BOARD_CORNER * scale) / scale
    band = (x < BOARD[2]) & (d > 0.008) & (d < 0.033)
    col[band] = C.rgb('#e2e3df')
    col[band] *= (0.93 + 0.1 * C.noise((512, 512), 6, 32, 2))[band][..., None]
    for name, glass in (('red', '#571a17'), ('amber', '#5a3c0c'), ('green', '#0e3b33')):
        x0, y0, x1, y1 = LENS[name]
        px, py = x - (x0 + x1) / 2, y - (y0 + y1) / 2
        r = np.hypot(px, py) / 64
        # pressed glass: rows of small round prisms, each catching a little light on its upper side
        row = np.floor(py / 7.8)
        dx = (px + (row % 2) * 4.5) % 9 - 4.5
        dy = py - (row + 0.5) * 7.8
        bead = C.smooth(4.6, 1.5, np.hypot(dx, dy)) * (1 - 0.5 * dy / 4.5)
        shade = (0.72 + 0.5 * bead) * (1.08 - 0.35 * r**2) * np.where(r > 0.9, 0.55, 1.0)
        here = (x > x0) & (x < x1) & (y > y0) & (y < y1)
        col[here] = (C.rgb(glass) * shade[..., None])[here]
        rough[here] = 0.12
    for x0, y0, x1, y1 in (YELLOW, BUTTON_FACE):
        here = (x > x0) & (x < x1) & (y > y0) & (y < y1)
        col[here] = (C.rgb('#d8a712') * (0.9 + 0.16 * C.noise((512, 512), 20, 33, 3))[..., None])[here]
        rough[here] = 0.65
    # the box's face: a dark window where the wait lamp sits, and a dark seat for the button
    x0, y0, x1, y1 = BUTTON_FACE
    window = (x > x0) & (y > y0) & (inside(x, y, (x0 + x1) / 2, y0 + 56, 96, 68, 8) > 0)
    col[window] = C.rgb('#1b1c1f')
    rough[window] = 0.15
    seat = (x > x0) & (y > y0 + 100) & (np.hypot(x - (x0 + x1) / 2, (y - (y0 + 160)) * 0.96) < 34)
    col[seat] = C.rgb('#202124')
    mr = np.stack([np.zeros_like(rough), rough, np.zeros_like(rough)], -1)
    return col, mr


def fan(points, normal_y):
    """A flat face in an upright plane, its corners given anticlockwise as seen from the front (-Y)."""
    n = len(points)
    t = [(0, i, i + 1) for i in range(1, n - 1)]
    return C.Mesh(points, t if normal_y < 0 else [f[::-1] for f in t])


def prism(outline, front, back, face=None, sides=BLACK):
    """An upright slab: `outline` (x, z) anticlockwise seen from -Y, from y = front to y = back.
    Its front shows the region `face` stretched over its bounds."""
    n = len(outline)
    a = np.column_stack([outline[:, 0], np.full(n, front), outline[:, 1]])
    b = a + (0, back - front, 0)
    low, high = outline.min(0), outline.max(0)

    def paint(mesh, box):
        u0, v0, u1, v1 = region(box)
        p = mesh.v[mesh.t]
        at = (p[..., [0, 2]] - low) / (high - low)
        mesh.uv = np.stack([u0 + (u1 - u0) * at[..., 0], v1 + (v0 - v1) * at[..., 1]], -1)
        return mesh

    t = []
    for i in range(n):
        j = (i + 1) % n
        t += [(i, n + i, n + j), (i, n + j, j)]
    rim = C.Mesh(np.concatenate([a, b]), t)
    u0, v0, u1, v1 = region(sides, 16)
    rim.uv = np.tile(np.array([(u0, v0), (u1, v0), (u1, v1)]), (rim.count, 1, 1))
    out = paint(fan(a, -1), face or sides).add(rim).add(paint(fan(b, 1), sides))
    return out.smooth_normals(50)


def board_outline(w, h, corner, per_corner, z):
    return C.rounded_rect(w, h, corner, per_corner) + (0, z)


def disc_ring(radius, y, z, count=16):
    a = np.arange(count) * math.tau / count
    return np.column_stack([radius * np.cos(a), np.full(count, y), z + radius * np.sin(a)])


def lens(box, z):
    """Flat glass with its front exactly `out` from the pole, and a black rim round it."""
    front = disc_ring(SIGNAL['lens'], -SIGNAL['out'], z)
    back = disc_ring(SIGNAL['lens'] + 0.007, -0.304, z)
    glass = fan(front, -1)
    u0, v0, u1, v1 = region(box, 1)
    p = (glass.v[glass.t] - (0, 0, z)) / SIGNAL['lens']
    glass.uv = np.stack([u0 + (u1 - u0) * (p[..., 0] + 1) / 2, v1 + (v0 - v1) * (p[..., 2] + 1) / 2], -1)
    n = len(front)
    t = []
    for i in range(n):
        j = (i + 1) % n
        t += [(i, n + i, n + j), (i, n + j, j)]
    rim = C.Mesh(np.concatenate([front, back]), t).smooth_normals(50)
    rim.uv[:] = (region(BLACK)[0] + 0.05, region(BLACK)[1] + 0.05)
    return glass.add(rim)


def hood(z):
    """The visor: over the top and down the sides, open below. All of it lies outside the lens."""
    angles = np.radians(np.linspace(-25, 205, 9))
    reach = 0.035 + 0.115 * np.maximum(np.sin(angles), 0) ** 0.8
    out = C.Mesh()
    for radius, inwards in ((0.118, False), (0.112, True)):
        x, up = radius * np.cos(angles), z + radius * np.sin(angles)
        rows = np.stack([np.column_stack([x, -0.304 - reach, up]), np.column_stack([x, np.full(len(x), -0.304), up])])
        n = len(angles)
        t = []
        for i in range(n - 1):
            t += [(i, n + i, n + i + 1), (i, n + i + 1, i + 1)]
        part = C.Mesh(rows.reshape(-1, 3), t)
        # outwards on the outer skin, inwards on the inner one
        mid = part.v[part.t].mean(1) - np.array((0, 0, z))
        facing = (C.face_normals(part.v, part.t)[:, [0, 2]] * mid[:, [0, 2]]).sum(1) > 0
        if facing.mean() < 0.5 and not inwards or facing.mean() > 0.5 and inwards:
            part.t = part.t[:, ::-1]
            part = C.Mesh(part.v, part.t)
        part.smooth_normals(50)
        u0, v0, u1, v1 = region(BLACK, 16)
        part.uv = np.tile(np.array([(u0, v0), (u1, v0), (u1, v1)]), (part.count, 1, 1))
        out.add(part)
    return out


def head():
    """One signal head facing -Y, as it hangs on a pole at the origin."""
    heights = [SIGNAL[k] for k in ('red', 'amber', 'green')]
    middle = SIGNAL['amber']
    mesh = prism(board_outline(*BOARD_SIZE, BOARD_CORNER, 2, middle), -0.3, -0.293, face=BOARD)
    mesh.add(prism(board_outline(0.3, 0.92, 0.06, 3, middle), -0.305, -0.09))
    for name, z in zip(('red', 'amber', 'green'), heights):
        mesh.add(lens(LENS[name], z)).add(hood(z))
    for z in (heights[2] - 0.05, heights[0] + 0.05):
        bracket = C.box((0.08, 0.055, 0.06), (0, -0.07, z))
        bracket.uv[:] = (region(BLACK)[0] + 0.1, region(BLACK)[1] + 0.1)
        mesh.add(bracket)
    return mesh


def traffic_light(model):
    metal(model)
    colour, mr = signal_texture()
    model.material('signal', map=model.texture('signal', colour), mr_map=model.texture('signal-mr', mr), metallic=1.0, roughness=1.0)

    profile = [(0.0, 0.11), (0.022, 0.11), (0.024, 0.066), (0.07, 0.057), (3.38, 0.057), (3.4, 0.047)]
    profile = split_z(profile, (0.18, 0.38, 0.65, 2.0))
    pole = column(profile, 12, 1.0)
    pole.add(planar(C.cap(np.column_stack([0.047 * np.cos(np.arange(12) * math.tau / 12), 0.047 * np.sin(np.arange(12) * math.tau / 12), np.full(12, 3.4)])), 1.0))
    # the access door on the side away from the button, its two screws, and the flange's bolts
    pole.add(planar(C.box((0.014, 0.072, 0.4), (0.055, 0, 0.52), bevel=0.004), 1.0))
    for z in (0.36, 0.68):
        pole.add(planar(C.box((0.008, 0.018, 0.018), (0.065, 0, z)), 1.0))
    for a in range(4):
        angle = math.pi / 4 + a * math.pi / 2
        pole.add(planar(C.box((0.018, 0.018, 0.016), (0.087 * math.cos(angle), 0.087 * math.sin(angle), 0.03)), 1.0))

    front = head()
    signal = front.moved(C.turn((0, 0, 1), 180)).add(front)
    # the button box, built facing -Y and then turned to face -X
    to_side = C.turn((0, 0, 1), -90)
    box = prism(board_outline(0.125, 0.23, 0.022, 2, 1.05), -0.145, -0.048, face=BUTTON_FACE, sides=YELLOW)
    signal.add(box.moved(to_side))
    rear, front_ring = disc_ring(0.022, -0.145, 1.013, 10), disc_ring(0.019, -0.16, 1.013, 10)
    t = []
    for i in range(10):
        j = (i + 1) % 10
        t += [(i, 10 + i, 10 + j), (i, 10 + j, j)]
    knob = C.Mesh(np.concatenate([front_ring, rear]), t).smooth_normals(50).add(fan(front_ring, -1))
    pole.add(planar(knob, 1.0).moved(to_side))

    model.add('metal', grime(pole, 0.5, 0.65))
    model.add('signal', grime(signal, 0.45, 0.6))


PROPS = {
    'lamp-post': lamp_post,
    'wheelie-bin': wheelie_bin,
    'sign-give-way': sign_give_way,
    'sign-20-zone': sign_20_zone,
    'sign-street-name': sign_street_name,
    'sign-roundabout': sign_roundabout,
    'sign-chevron': sign_chevron,
    'telegraph-pole': telegraph_pole,
    'gate': garden_gate,
    'post-box': post_box,
    'traffic-light': traffic_light,
}


def build(name):
    C.reset()
    model = C.Model(name)
    PROPS[name](model)
    model.save()


if __name__ == '__main__':
    for prop in sys.argv[sys.argv.index('--') + 1 :]:
        build(prop)
