"""The parked hatchback: a light copy of the app's own car.

The outline comes from the functions the car was built from (assets-src/car/carlib, only read
here), so the shape is the same; its colours, lamps, plates and wheels are baked from car.glb.
"""

import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'lib'))
sys.path.insert(0, os.path.join(HERE, '../../car'))
import common as C  # noqa: E402
import vehicle as V  # noqa: E402
from carlib import kit as K  # noqa: E402
from carlib import shape as S  # noqa: E402

PAINT, GLASS, GLOSS, LAMP, BLACK = range(5)


def side_of(sign, f):
    return lambda x, y, z: np.maximum(f(y, z), 0.3 - sign * x)


def body():
    """The outline as one mesh, its faces labelled by what they are made of."""
    m = K.nets(S.skin, (-0.98, -2.12, 0.10), (0.98, 2.12, 1.52), 0.028)
    m.v = K.project(S.skin, m.v, 6)
    arch = lambda x, y, z: np.where(np.abs(x) > 0.5, S.ARCH_R - S.axle_r(y, z), -1.0)
    under = lambda x, y, z: 0.200 - z + 0.03 * K.ramp(np.abs(y), 1.6, 1.95)
    m = K.clip(K.clip(m, arch, 0, S.skin), under, 0, S.skin)
    pieces = []

    def take(label, field):
        nonlocal m
        piece = K.clip(m, field, 0, S.skin)
        m = K.clip(m, lambda x, y, z: -field(x, y, z), 0, S.skin)
        pieces.append((label, piece))

    base = lambda x: -0.985 + 0.155 * (np.abs(x) / 0.7) ** 2.2
    screen = lambda x, y, z: np.maximum(np.maximum(S.windscreen(x, np.maximum(z, 1.02)), y - 0.1), (base(x) - y) * 0.8)
    take(GLASS, lambda x, y, z: screen(x, y, z) + 0.022)
    take(GLOSS, screen)
    for sign in (1, -1):
        front = side_of(sign, lambda y, z: K.smax(K.smax(S.daylight(y, z) + 0.012, y - 0.262 + 0.03 * (z - 1), 0.02), -0.545 - y, 0.02))
        rear = side_of(sign, lambda y, z: K.smax(K.smax(S.daylight(y, z) + 0.012, 0.352 - 0.02 * (z - 1) - y, 0.02), y - 1.075, 0.02))
        take(GLASS, front)
        take(GLASS, rear)
        take(GLOSS, side_of(sign, S.daylight))
    gate = lambda x, y, z: np.maximum(S.rear_glass(x, z), 1.45 - y)
    take(GLASS, lambda x, y, z: gate(x, y, z) + 0.030)
    take(GLOSS, gate)
    for sign in (1, -1):
        take(LAMP, lambda x, y, z: np.maximum(np.maximum(S.tail_light(S.tail_arc(x, y), z), 0.2 - sign * x), 1.4 - y))
        take(LAMP, lambda x, y, z: np.maximum(np.maximum(S.headlight(S.nose_arc(x, y), z), 0.2 - sign * x), y + 1.2))
    nose = lambda x, y, z: y + 1.45
    take(BLACK, lambda x, y, z: np.maximum(nose(x, y, z), S.polygon([(-0.52, 0.664), (0.52, 0.664), (0.50, 0.712), (0.0, 0.722), (-0.50, 0.712)], 0.008)(x, z)))
    take(BLACK, lambda x, y, z: np.maximum(nose(x, y, z), S.intake(x, z)))
    take(BLACK, lambda x, y, z: np.maximum(nose(x, y, z), S.side_vent(S.nose_arc(x, y), z)))
    skirt = lambda x, y, z: np.maximum(S.polygon([(-1, 0.1), (1, 0.1), (1, 0.27), (0.62, 0.30), (0.50, 0.395), (-0.50, 0.395), (-0.62, 0.30), (-1, 0.27)], 0.015)(x, z), 1.44 - y)
    take(BLACK, skirt)
    take(BLACK, lambda x, y, z: z - 0.236)
    pieces.append((PAINT, m))

    v = np.concatenate([p.v for _, p in pieces])
    base_index = np.cumsum([0] + [len(p.v) for _, p in pieces[:-1]])
    t = np.concatenate([p.t + at for (_, p), at in zip(pieces, base_index)])
    labels = np.concatenate([np.full(len(p.t), label) for label, p in pieces])
    v, t, labels = C.decimate(v, t, 3200, labels)
    v = K.project(S.skin, v, 2, 0.004)
    n = K.normals(S.skin, v)
    mesh = C.Mesh(v, t, n[t])
    return mesh, labels


def arch_lips():
    """A short black return inside each wheel arch, so the body has a thickness there."""
    out = C.Mesh()
    for axle in (S.FRONT_AXLE, S.REAR_AXLE):
        for sign in (1, -1):
            outer, inner = [], []
            for a in np.linspace(math.radians(-18), math.radians(198), 17):
                y = axle + S.ARCH_R * math.cos(a)
                z = S.WHEEL_R + S.ARCH_R * math.sin(a)
                xs = np.linspace(1.0, 0.5, 250)
                f = S.skin(sign * xs, np.full(250, y), np.full(250, z))
                x = xs[np.argmax(f < 0)] if (f < 0).any() else 0.83
                outer.append((sign * x, y, z))
                inner.append((sign * (x - 0.05), y, z))
            pts = np.array([outer, inner])
            uv = np.zeros((2, len(outer) + 1, 2))
            out.add(C.grid(pts, uv, flip=sign > 0).smooth_normals(60))
    return out


def source():
    """Imports car.glb, ready to bake its colours from: flat colour, no glass, no L plates."""
    bpy.ops.import_scene.gltf(filepath=C.work('car-source.glb'))
    for ob in list(bpy.context.scene.collection.all_objects):
        if ob.type != 'MESH':
            continue
        if 'l-plate' in ob.name:
            bpy.data.objects.remove(ob)
            continue
        V.drop_faces(ob, {'glass'})
    for m in bpy.data.materials:
        V.flat_colour(m, white=m.name.startswith('paint'))
    return [o for o in bpy.context.scene.collection.all_objects if o.type == 'MESH']


def mirrors(sources):
    """The door mirrors, decimated from the real ones. Labels: PAINT or GLOSS."""
    out = []
    for side in ('left', 'right'):
        obs = [o for o in sources if o.name.split('.')[0] in (f'part__wing-mirror__{side}', f'light__indicator-{side}__mirror')]
        v, t, lab = V.arrays(obs, lambda m: PAINT if m.startswith('paint') else GLOSS)
        # the mirror glass was removed with the other glass: add it back as a dark pane
        v, t, lab = C.decimate(v, t, 120, lab, edge_weight=4)
        m = C.Mesh(v, t)
        m.smooth_normals(55)
        out.append((m, lab))
    return out


def mirror_panes(sources):
    out = C.Mesh()
    for s in (1, -1):
        cx, cy, cz = s * 0.975, -0.535, 1.055
        w, h = 0.085, 0.05
        pts = [(cx - w, cy, cz - h), (cx + w, cy, cz - h), (cx + w, cy, cz + h), (cx - w, cy, cz + h)]
        out.add(C.quad(pts))
    return out


def build():
    C.reset()
    model = C.Model('parked-car')
    mesh, labels = body()
    print('body', mesh.count, file=sys.stderr, flush=True)

    sources = source()
    mir = mirrors(sources)
    for m, lab in mir:
        mesh = mesh.add(m)
        labels = np.concatenate([labels, lab])

    wheel_parts = ('part__wheel__front-left', 'part__tyre__front-left', 'part__tyre-tread__front-left')
    wheel = [o for o in sources if o.name.split('.')[0] in wheel_parts]
    face = V.render_face(wheel, (S.TRACK, S.FRONT_AXLE, S.WHEEL_R), 2 * V.WHEEL_SPAN, sources)
    plates = [V.render_plate(sources, end) for end in ('front', 'rear')]

    glass = labels == GLASS
    solid = mesh.take(~glass)
    solid_labels = labels[~glass]
    C.unwrap(solid, boost=np.where(solid_labels == LAMP, 2.2, 1.0), groups=solid_labels != PAINT)

    wheels = V.wheels(S.TRACK, (S.FRONT_AXLE, S.REAR_AXLE), S.WHEEL_R)
    interior = V.interior(floor=0.45, sill=0.93, half=0.74, front=-0.80, back=1.80, seats=(0.18, 1.12), wheel=(-0.37, -0.40, 0.92))
    liners = V.arch_liners(S.TRACK, (S.FRONT_AXLE, S.REAR_AXLE), S.WHEEL_R, 0.37)

    # colours from the real car
    C.cycles(4)
    bpy.ops.object.select_all(action='DESELECT')
    target = C.to_object('low', solid)
    for o in sources:
        o.select_set(True)
    res = (2048, 2048)
    albedo = C.bake_into(
        target, res, 'EMIT', use_selected_to_active=True, cage_extrusion=0.035, max_ray_distance=0.13,
        margin=0, use_clear=False,
    )  # fmt: skip
    bpy.data.objects.remove(target)
    for o in sources:
        bpy.data.objects.remove(o)
    albedo[..., :3] *= albedo[..., 3:]  # average only what the bake reached
    albedo = C.shrink(albedo, 1024)
    albedo[..., :3] /= np.maximum(albedo[..., 3:], 1e-6)
    albedo[..., 3] = albedo[..., 3] > 0.2
    ao = C.bake_ao(solid, (1024, 1024), 0.45, 96, blockers=[wheels, liners, mesh.take(glass)])
    at = C.rasterize(solid, 1024)
    atlas = V.finish_atlas(albedo, ao, at, solid_labels, gloss=GLOSS, lamp=LAMP, black=BLACK, paint=PAINT)
    atlas_path = model.texture('car-colour', atlas['colour'])
    mr_path = model.texture('car-mr', atlas['mr'])

    wheel_tex = V.wheel_texture(face, plates)
    wheel_path = model.texture('wheel-colour', wheel_tex['colour'])
    wheel_mr = model.texture('wheel-mr', wheel_tex['mr'])

    V.materials(model, atlas_path, mr_path, wheel_path, wheel_mr, C.linear('#1d3a63'))
    model.add('paint', solid.take(solid_labels == PAINT))
    model.add('trim', solid.take(solid_labels != PAINT))
    model.add('glass', mesh.take(glass))
    model.add('wheel', wheels)
    front = -2.05
    model.add('wheel', V.plate_quad('front', (0, front + 0.012, 0.545), 0.52, 0.111, -1, S.skin))
    model.add('wheel', V.plate_quad('rear', (0, 2.05, 0.712), 0.52, 0.111, 1, S.skin))
    model.add('interior', interior.add(liners).add(arch_lips()).add(V.wipers(-0.93, 1.0)))
    model.save()


if __name__ == '__main__':
    build()
