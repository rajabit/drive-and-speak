"""The other parked vehicle: a small white panel van of our own design.

Its shape is a side outline squeezed to a width; its colours are painted texel by texel from
where each texel sits on that shape.
"""

import math
import os
import sys

import bpy
import numpy as np

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'lib'))
sys.path.insert(0, os.path.join(HERE, '../../car'))
import common as C  # noqa: E402
import vehicle as V  # noqa: E402
from carlib import kit as K  # noqa: E402

PAINT, GLASS, GLOSS, LAMP, BLACK = range(5)
FRONT_AXLE, REAR_AXLE, TRACK, R, ARCH = -1.38, 1.38, 0.775, 0.322, 0.37

silhouette = K.polygon(
    [(-2.13, 0.27), (-2.21, 0.42), (-2.22, 0.66), (-2.18, 0.83), (-2.08, 0.925), (-1.85, 1.00), (-1.45, 1.10),
     (-1.15, 1.42), (-0.86, 1.70), (-0.66, 1.815), (-0.35, 1.86), (0.6, 1.875), (1.8, 1.86), (2.10, 1.825),
     (2.19, 1.73), (2.215, 1.2), (2.22, 0.55), (2.17, 0.33), (2.05, 0.27)],
    0.035,
)  # fmt: skip
front_window = K.polygon([(-1.17, 1.165), (-0.80, 1.60), (-0.62, 1.695), (-0.40, 1.715), (0.02, 1.71), (0.03, 1.14), (-0.95, 1.135)], 0.04)
windscreen = K.polygon([(-0.775, 1.13), (0.775, 1.13), (0.70, 1.62), (0.62, 1.735), (0.0, 1.76), (-0.62, 1.735), (-0.70, 1.62)], 0.05)
front_door = K.polygon([(-1.26, 0.40), (-1.30, 0.75), (-1.285, 1.17), (-0.84, 1.69), (-0.62, 1.765), (0.10, 1.775), (0.10, 0.40)], 0.04)
slide_door = K.polygon([(0.12, 0.40), (0.12, 1.775), (1.05, 1.775), (1.06, 0.62), (0.98, 0.40)], 0.04)
headlamp = K.polygon([(0.50, 0.735), (0.56, 0.855), (0.86, 0.90), (0.86, 0.79), (0.75, 0.725)], 0.025)  # (|x|, z)
tail_lamp = K.polygon([(0.775, 0.80), (0.95, 0.80), (0.95, 1.45), (0.79, 1.45)], 0.03)  # (|x|, z)
grille = K.polygon([(-0.44, 0.69), (0.44, 0.69), (0.47, 0.835), (-0.47, 0.835)], 0.03)  # (x, z)


def half_width(y, z):
    w = 0.90 - 0.085 * K.softplus(z - 1.12, 0.05) - 0.012 * K.bump(z, 0.72, 0.09)
    w = w - 0.20 * K.ramp(y, -1.55, -2.30) ** 2 - 0.05 * K.ramp(y, 1.9, 2.3) ** 2
    w = w - 0.05 * K.softplus(0.42 - z, 0.03)
    arch = np.minimum(K.length(y - FRONT_AXLE, z - R), K.length(y - REAR_AXLE, z - R))
    return w + 0.012 * K.ramp(arch, 0.49, 0.40)


def skin(x, y, z):
    side = np.abs(x) - half_width(y, z)
    f = K.smax(silhouette(y, z), side, 0.11)
    # the screen and bonnet curve back towards the pillars
    front = (-2.22 + 0.30 * (np.abs(x) / 0.9) ** 3) - y
    f = K.smax(f, front, 0.14)
    return K.smax(f, 0.25 - z, 0.04)


def axle(y, z):
    return np.minimum(K.length(y - FRONT_AXLE, z - R), K.length(y - REAR_AXLE, z - R))


def body():
    m = K.nets(skin, (-1.0, -2.3, 0.2), (1.0, 2.3, 1.95), 0.03)
    m.v = K.project(skin, m.v, 6)
    m = K.clip(m, lambda x, y, z: np.where(np.abs(x) > 0.5, ARCH - axle(y, z), -1.0), 0, skin)
    m = K.clip(m, lambda x, y, z: 0.262 - z, 0, skin)  # open underneath
    pieces = []

    def take(label, field):
        nonlocal m
        pieces.append((label, K.clip(m, field, 0, skin)))
        m = K.clip(m, lambda x, y, z: -field(x, y, z), 0, skin)

    screen = lambda x, y, z: np.maximum(windscreen(x, z), y + 0.55)
    take(GLASS, lambda x, y, z: screen(x, y, z) + 0.028)
    take(GLOSS, screen)
    window = lambda x, y, z: np.maximum(front_window(y, z), 0.45 - np.abs(x))
    take(GLASS, lambda x, y, z: window(x, y, z) + 0.022)
    take(GLOSS, window)
    take(LAMP, lambda x, y, z: np.maximum(headlamp(np.abs(x), z), y + 1.5))
    take(LAMP, lambda x, y, z: np.maximum(tail_lamp(np.abs(x), z), 1.9 - y))
    take(BLACK, lambda x, y, z: np.maximum(grille(x, z), y + 1.8))
    take(BLACK, lambda x, y, z: np.maximum(z - 0.60, np.minimum(y + 1.82, 1.93 - y)))  # bumpers
    take(BLACK, lambda x, y, z: np.where(np.abs(x) > 0.5, axle(y, z) - ARCH - 0.065, 1.0))  # arch trims
    take(BLACK, lambda x, y, z: z - 0.40)  # sills
    pieces.append((PAINT, m))
    v = np.concatenate([p.v for _, p in pieces])
    start = np.cumsum([0] + [len(p.v) for _, p in pieces[:-1]])
    t = np.concatenate([p.t + at for (_, p), at in zip(pieces, start)])
    labels = np.concatenate([np.full(len(p.t), label) for label, p in pieces])
    v, t, labels = C.decimate(v, t, 2900, labels)
    v = K.project(skin, v, 2, 0.004)
    n = K.normals(skin, v)
    return C.Mesh(v, t, n[t]), labels


def mirrors():
    """Tall black mirrors on short arms. Faces are all BLACK."""
    out = C.Mesh()
    for s in (1, -1):
        out.add(C.box((0.15, 0.085, 0.25), bevel=0.04).moved(C.turn((0, 0, 1), -s * 10), (s * 1.06, -1.04, 1.27)))
        out.add(C.tube([(s * 0.86, -1.10, 1.14), (s * 0.97, -1.07, 1.17), (s * 1.03, -1.04, 1.19)], 0.028, 6))
    return out


def arch_returns():
    out = C.Mesh()
    for y0 in (FRONT_AXLE, REAR_AXLE):
        for s in (1, -1):
            outer, inner = [], []
            for a in np.linspace(math.radians(-10), math.radians(190), 17):
                y, z = y0 + ARCH * math.cos(a), R + ARCH * math.sin(a)
                xs = np.linspace(1.05, 0.6, 250)
                f = skin(s * xs, np.full(250, y), np.full(250, z))
                x = xs[np.argmax(f < 0)] if (f < 0).any() else 0.88
                outer.append((s * x, y, z))
                inner.append((s * (x - 0.06), y, z))
            out.add(C.grid(np.array([outer, inner]), np.zeros((2, len(outer) + 1, 2)), flip=s > 0).smooth_normals(60))
    return out


def line(d, width=0.0045):
    """1 on a line of `width` where the field d crosses zero."""
    return C.smooth(width, width * 0.3, np.abs(d))


def paint_texture(mesh, labels, ao):
    at = C.rasterize(mesh, 2048)
    mask = at['mask']
    p = at['p'][mask]
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    n = at['n'][mask]
    label = labels[at['tri'][mask]]
    ax = np.abs(x)
    side = C.smooth(0.55, 0.75, np.abs(n[:, 0]))
    nose = (y < -1.6).astype(float)
    tail = C.smooth(0.55, 0.75, n[:, 1])
    col = np.full((len(p), 3), 0.93)
    rough = np.full(len(p), 0.4)

    def put(where, value, amount=1.0):
        nonlocal col
        w = np.clip(where * amount, 0, 1)[:, None]
        col = col * (1 - w) + np.asarray(value, float) * w

    dark = (0.10, 0.10, 0.11)
    # shut lines, each with a faint lit edge below it
    seams = line(front_door(y, z)) * side
    seams = np.maximum(seams, line(slide_door(y, z)) * side * (x > 0))
    seams = np.maximum(seams, line(y - 1.06, 0.003) * side * (x < 0) * ((z > 0.45) & (z < 1.77)))
    bonnet = K.polygon([(-0.74, -2.10), (0.74, -2.10), (0.80, -1.47), (-0.80, -1.47)], 0.08)(x, y)
    seams = np.maximum(seams, line(bonnet) * (n[:, 2] > 0.35) * (y < -1.3))
    doors = K.rect(x, z - 1.165, 1.47, 1.20, 0.05)
    seams = np.maximum(seams, line(doors) * tail)
    seams = np.maximum(seams, line(x, 0.004) * tail * ((z > 0.57) & (z < 1.77)))
    seams = np.maximum(seams, line(K.rect(y - 1.73, z - 0.98, 0.15, 0.13, 0.03)) * side * (x < 0))
    put(seams, dark)
    # sliding door rail, moulded ribs and handles
    put(C.smooth(0.022, 0.016, np.abs(z - 1.15)) * side * ((x > 0) & (y > 1.06) & (y < 1.95)), dark, 0.9)
    for zz in (0.70,):
        put(C.smooth(0.028, 0.012, np.abs(z - zz)) * side * ((y > -1.2) & (y < 0.9)), (0.55, 0.56, 0.58), 0.35)
    handles = [(-0.08, 1.02, side, 1), (-0.08, 1.02, side, -1), (0.26, 1.02, side, 1)]
    for hy, hz, on, s in handles:
        d = K.rect(y - hy, z - hz, 0.16, 0.052, 0.024)
        put(C.smooth(0.006, -0.002, d) * on * (np.sign(x) == s), (0.05, 0.05, 0.055))
    d = K.rect(x - 0.12, z - 1.02, 0.15, 0.05, 0.02)
    put(C.smooth(0.006, -0.002, d) * tail, (0.05, 0.05, 0.055))
    for hz in (0.82, 1.5):
        put(C.smooth(0.004, 0.0, K.rect(ax - 0.71, z - hz, 0.055, 0.10, 0.015)) * tail, (0.25, 0.25, 0.27), 0.8)

    # black plastic: moulding grain, slats in the grille
    black = label == BLACK
    grain = C.noise3(p, 0.004, 4)
    col[black] = np.array((0.085, 0.087, 0.092)) * (0.8 + 0.4 * grain[black, None])
    rough[black] = 0.62
    g = black & (grille(x, z) < 0.0) & (y < -1.8)
    slat = 0.5 + 0.5 * np.sin((z - 0.69) / 0.0362 * 2 * math.pi)
    col[g] = (0.02 + 0.13 * C.smooth(0.55, 0.95, slat))[g, None]
    rough[g] = 0.3
    put(C.smooth(0.064, 0.052, K.length(x, z - 0.765)) * (y < -1.8), (0.62, 0.64, 0.66))
    put(line(K.length(x, z - 0.765) - 0.036, 0.008) * (y < -1.8), (0.08, 0.09, 0.1))
    put(line(z - 0.47, 0.006) * black * (np.abs(y) > 1.8), (0.02, 0.02, 0.02))
    put(C.smooth(0.004, 0.0, K.rect(ax - 0.60, z - 0.43, 0.22, 0.07, 0.02)) * (y < -1.8), (0.02, 0.02, 0.02))
    put(C.smooth(0.004, 0.0, K.rect(ax - 0.68, z - 0.45, 0.13, 0.05, 0.01)) * tail, (0.45, 0.03, 0.02))

    # windows' frames
    col[label == GLOSS] = 0.035
    rough[label == GLOSS] = 0.14

    lamp = label == LAMP
    front = lamp & (y < 0)
    d = headlamp(ax, z)
    # a clear lens over a silver bowl: dark along the top, bright where the bowl turns up
    bowl = 0.20 + 0.42 * C.smooth(0.88, 0.74, z) + 0.12 * C.noise3(p, 0.035, 8) + 0.04 * np.sin(ax * 300)
    col[front] = bowl[front, None] * np.array((0.95, 0.98, 1.02))
    r = K.length((ax - 0.66) * 0.85, z - 0.805)
    put(front * C.smooth(0.040, 0.030, r), (0.16, 0.18, 0.21), 0.85)
    put(front * line(r - 0.037, 0.006), (0.75, 0.77, 0.8), 0.7)
    put(front * C.smooth(0.012, 0.004, K.length(ax - 0.645, z - 0.818)), (0.9, 0.92, 0.95), 0.8)
    put(front * line(z - 0.755 - 0.18 * (ax - 0.62), 0.008) * (ax > 0.6), (0.9, 0.5, 0.05))
    put(front * line(d + 0.008, 0.008), (0.06, 0.06, 0.07))
    back = lamp & (y > 0)
    ribs = 0.85 + 0.15 * np.sin(z * 420)
    col[back] = (np.array((0.42, 0.015, 0.02)) * ribs[:, None])[back]
    put(back * ((z > 1.02) & (z < 1.14)), (0.82, 0.42, 0.04))
    put(back * ((z > 0.91) & (z < 1.02)), (0.82, 0.83, 0.85))
    for zz in (0.91, 1.02, 1.14):
        put(back * line(z - zz, 0.006), (0.12, 0.02, 0.02))
    put(back * line(tail_lamp(ax, z) + 0.009, 0.008), (0.1, 0.02, 0.02))
    rough[lamp] = 0.08

    occl = C.shrink(ao[..., None], 1024)[..., 0]
    occl = np.repeat(np.repeat(occl, 2, 0), 2, 1)[mask]
    col *= (0.45 + 0.55 * occl**1.2)[:, None]
    spray = C.smooth(0.85, 0.3, z + (C.noise3(p, 0.12, 3) - 0.5) * 0.25)
    spray = np.maximum(spray, 0.6 * C.smooth(0.55, 0.75, n[:, 1]) * C.smooth(1.3, 0.5, z))
    specks = C.smooth(0.55, 0.8, C.noise3(p, 0.018, 9))
    dirt = np.clip(spray * (0.22 + 0.3 * specks), 0, 1) * np.select([lamp, black], [0.3, 0.35], 1.0)
    put(dirt, C.rgb('#8a7c66'))
    rough = np.clip(rough + dirt * 0.5, 0, 1)

    image = np.zeros((2048, 2048, 3))
    image[mask] = col
    mr = np.zeros((2048, 2048, 3))
    mr[mask] = np.stack([np.ones_like(rough), rough, np.where(lamp, 0.55, 0.0)], 1)
    small = lambda a: C.shrink(a, 1024) / np.maximum(C.shrink(mask[..., None].astype(float), 1024), 1e-6)
    covered = C.shrink(mask[..., None].astype(float), 1024)[..., 0] > 0.2
    return C.dilate(small(image), covered, 8), C.shrink(C.dilate(small(mr), covered, 8), 512)


def plate(text, colour):
    """A UK number plate, drawn with Blender's own lettering."""
    C.reset()

    def flat(rgba):
        m = bpy.data.materials.new('flat')
        m.use_nodes = True
        nodes, links = m.node_tree.nodes, m.node_tree.links
        e = nodes.new('ShaderNodeEmission')
        e.inputs['Color'].default_value = (*(C.linear(colour) if rgba is None else rgba), 1)
        links.new(e.outputs[0], nodes['Material Output'].inputs['Surface'])
        return m

    back = C.to_object('plate', C.quad([(-0.26, 0.001, -0.0555), (0.26, 0.001, -0.0555), (0.26, 0.001, 0.0555), (-0.26, 0.001, 0.0555)]))
    back.data.materials.append(flat(None))
    curve = bpy.data.curves.new('t', 'FONT')
    curve.body = text
    curve.size = 0.098
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    curve.offset = 0.0014
    words = bpy.data.objects.new('t', curve)
    bpy.context.scene.collection.objects.link(words)
    words.rotation_euler = (math.radians(90), 0, 0)
    words.scale = (0.92, 1.12, 1)
    words.data.materials.append(flat((0.003, 0.003, 0.003)))
    return V._picture((0, -0.5, 0), (0, 1, 0), 0.516, 0.108, (512, 108), [back, words])


def hubcap():
    """The picture of a van wheel: steel rim with a silver trim, drawn flat on."""
    y, x = np.mgrid[0:1024, 0:1024]
    x, y = (x - 511.5) / 512 * V.WHEEL_SPAN, (511.5 - y) / 512 * V.WHEEL_SPAN
    r = np.hypot(x, y)
    a = np.arctan2(y, x)
    col = np.zeros((1024, 1024, 3)) + 0.078
    col += (0.035 * C.smooth(0.004, 0.0, np.abs(r - 0.262)) + 0.02 * C.smooth(0.003, 0.0, np.abs(r - 0.29)))[..., None]
    silver = C.rgb('#b9bdc1')
    inside = C.smooth(0.214, 0.212, r)[..., None]
    dish = 0.72 + 0.28 * C.smooth(0.21, 0.13, r) + 0.10 * np.cos(a - 2.1) * C.smooth(0.05, 0.2, r)
    face = silver * dish[..., None]
    step = 2 * math.pi / 8
    rel = (a % step - step / 2) * np.maximum(r, 1e-6)
    slot = C.smooth(0.004, -0.001, K.rect(r - 0.158, rel, 0.055, 0.052, 0.022))
    face = C.mix(face, np.zeros_like(face) + 0.07, slot)
    for rr in (0.197, 0.095):
        face *= (1 - 0.35 * C.smooth(0.004, 0.0, np.abs(r - rr)))[..., None]
    face = C.mix(face, np.zeros_like(face) + silver * 0.55, C.smooth(0.052, 0.05, r))
    face = C.mix(face, np.zeros_like(face) + silver * 0.95, C.smooth(0.04, 0.038, r))
    col = col * (1 - inside) + face * inside
    col *= (1 - 0.55 * C.smooth(0.006, 0.0, np.abs(r - 0.216)))[..., None]
    return C.shrink(np.concatenate([col, np.ones((1024, 1024, 1))], -1), 512)


def build():
    plates = [plate('LD73 QVB', '#f2f2ee'), plate('LD73 QVB', '#f7c600')]
    C.reset()
    model = C.Model('parked-car-b')
    mesh, labels = body()
    extra = mirrors()
    mesh.add(extra)
    labels = np.concatenate([labels, np.full(extra.count, BLACK)])
    glass = labels == GLASS
    solid = mesh.take(~glass)
    solid_labels = labels[~glass]
    C.unwrap(solid, boost=np.where(solid_labels == LAMP, 2.0, 1.0), groups=solid_labels != PAINT)

    wheels = V.wheels(TRACK, (FRONT_AXLE, REAR_AXLE), R)
    cab = V.interior(floor=0.55, sill=1.11, half=0.76, front=-1.30, back=0.24, seats=(-0.25, 0), wheel=(-0.36, -0.90, 1.08), lift=0.26, bench=False)
    liners = V.arch_liners(TRACK, (FRONT_AXLE, REAR_AXLE), R, 0.385, 0.45, 0.82)
    ao = C.bake_ao(solid, (1024, 1024), 0.45, 96, blockers=[wheels, liners, mesh.take(glass)])
    colour, mr = paint_texture(solid, solid_labels, ao)
    atlas = model.texture('van-colour', colour)
    atlas_mr = model.texture('van-mr', mr)
    tex = V.wheel_texture(hubcap(), plates)
    wheel_map = model.texture('wheel-colour', tex['colour'])
    wheel_mr = model.texture('wheel-mr', tex['mr'])

    V.materials(model, atlas, atlas_mr, wheel_map, wheel_mr, C.linear('#d8dadb'))
    model.add('paint', solid.take(solid_labels == PAINT))
    model.add('trim', solid.take(solid_labels != PAINT))
    model.add('glass', mesh.take(glass))
    model.add('wheel', wheels)
    model.add('wheel', V.plate_quad('front', (0, 0, 0.52), 0.52, 0.111, -1, skin))
    model.add('wheel', V.plate_quad('rear', (-0.40, 0, 0.70), 0.52, 0.111, 1, skin))
    model.add('interior', cab.add(liners).add(arch_returns()).add(V.wipers(-1.42, 1.135)))
    model.save()


if __name__ == '__main__':
    build()
