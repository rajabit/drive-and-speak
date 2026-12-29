"""What both parked vehicles share: wheels, plates, the dim interior, textures and materials."""

import math

import bpy
import numpy as np
from mathutils import Vector

import common as C

WHEEL_R = 0.322
WHEEL_SPAN = 0.332  # half the width of the square the wheel picture covers


# ------------------------------------------------------------------ reading a Blender model


def drop_faces(ob, materials):
    import bmesh

    names = [m.name.split('.')[0] if m else '' for m in ob.data.materials]
    bad = {i for i, n in enumerate(names) if n in materials}
    if not bad:
        return
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in bad], context='FACES')
    bm.to_mesh(ob.data)
    bm.free()


def flat_colour(material, white=False):
    """Turns a material into one that shows only its own colour, so a bake picks up no light."""
    nodes, links = material.node_tree.nodes, material.node_tree.links
    bsdf = next((n for n in nodes if n.type == 'BSDF_PRINCIPLED'), None)
    out = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL')
    if bsdf is None:
        return
    emit = nodes.new('ShaderNodeEmission')
    emit.name = 'flat'
    colour = bsdf.inputs['Base Color']
    if white:
        emit.inputs['Color'].default_value = (0.86, 0.86, 0.86, 1)
    elif colour.is_linked:
        links.new(colour.links[0].from_socket, emit.inputs['Color'])
    else:
        emit.inputs['Color'].default_value = colour.default_value
    links.new(emit.outputs[0], out.inputs['Surface'])


def shaded(on, distance=0.06):
    """Adds or removes a soft crevice shade on the flat colours, for the pictures of wheel and plates."""
    for m in bpy.data.materials:
        if not m.node_tree or 'flat' not in m.node_tree.nodes:
            continue
        nodes, links = m.node_tree.nodes, m.node_tree.links
        emit = nodes['flat']
        out = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL')
        if on:
            ao = nodes.new('ShaderNodeAmbientOcclusion')
            ao.inputs['Distance'].default_value = distance
            ao.samples = 16
            curve = nodes.new('ShaderNodeMapRange')
            curve.inputs['To Min'].default_value = 0.12
            strength = nodes.new('ShaderNodeMath')
            strength.operation = 'MULTIPLY'
            links.new(ao.outputs['AO'], curve.inputs['Value'])
            links.new(curve.outputs[0], strength.inputs[0])
            strength.inputs[1].default_value = 1.0
            links.new(strength.outputs[0], emit.inputs['Strength'])
        else:
            for link in list(emit.inputs['Strength'].links):
                links.remove(link)
            emit.inputs['Strength'].default_value = 1.0


def arrays(obs, label):
    """World-space (verts, tris, labels) of several objects; `label` names a material's group."""
    v, t, lab, base = [], [], [], 0
    for ob in obs:
        me = ob.data
        me.calc_loop_triangles()
        m = np.array(ob.matrix_world)
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
        names = [x.name if x else '' for x in me.materials]
        for tri in me.loop_triangles:
            t.append([base + i for i in tri.vertices])
            lab.append(label(names[tri.material_index]))
        v.append(co)
        base += len(co)
    return np.concatenate(v), np.array(t), np.array(lab)


# ------------------------------------------------------------------ pictures of details


def _picture(at, towards, width, height, res, keep):
    """A square-on picture of the objects in `keep`, see-through where there is nothing."""
    s = bpy.context.scene
    C.cycles(24)
    s.cycles.transparent_max_bounces = 16
    s.render.film_transparent = True
    s.view_settings.view_transform = 'Standard'
    hidden = [o for o in s.collection.all_objects if o not in keep and not o.hide_render]
    for o in hidden:
        o.hide_render = True
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    s.collection.objects.link(cam)
    s.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = max(width, height)
    cam.data.clip_start = 0.01
    cam.location = at
    cam.rotation_euler = Vector(towards).to_track_quat('-Z', 'Y').to_euler()
    s.render.resolution_x, s.render.resolution_y = res
    path = C.work('picture.png')
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    for o in hidden:
        o.hide_render = False
    bpy.data.objects.remove(cam)
    return C.read_image(path)


def render_face(wheel, centre, span, sources):
    """The wheel seen square on from the outside, the brake disc showing behind the spokes."""
    shaded(True, 0.09)
    keep = wheel + [o for o in sources if o.name.split('.')[0] == 'shell']
    x = 1 if centre[0] > 0 else -1
    a = _picture((centre[0] + x * 0.6, centre[1], centre[2]), (-x, 0, 0), span, span, (512, 512), keep)
    shaded(False)
    return a


def render_plate(sources, end):
    shaded(True, 0.03)
    ob = next(o for o in sources if o.name.split('.')[0] == f'part__number-plate__{end}')
    pts = np.array([(ob.matrix_world @ Vector(c))[:] for c in ob.bound_box])
    centre = (pts.min(0) + pts.max(0)) / 2
    s = -1 if end == 'front' else 1
    a = _picture((0, centre[1] + s * 0.5, centre[2]), (0, -s, 0), 0.516, 0.108, (512, 108), [ob])
    shaded(False)
    return a


# ------------------------------------------------------------------ textures


def finish_atlas(albedo, ao, at, labels, gloss, lamp, black, paint):
    """Baked colour + shade + road dirt, and the roughness/metal picture for the trim."""
    mask = at['mask']
    colour = C.srgb(albedo[..., :3])
    label = np.where(mask, labels[np.maximum(at['tri'], 0)], -1)
    # only faces the bake reached: a ray that missed everything leaves black paint behind
    missed = mask & (albedo[..., 3] < 0.5)
    colour[missed & (label == paint)] = 0.93
    colour[missed & (label != paint)] = 0.05
    # frames and black plastic: where the outline strays onto the paint of the real car, stay black
    colour = np.where((label == gloss)[..., None], np.minimum(colour, 0.06), colour)
    stray = (label == black) & (colour.mean(-1) > 0.4)
    colour[stray] = 0.08
    # likewise white paint caught at the rim of a tail lamp
    pale = (label == lamp) & (at['p'][..., 1] > 1.0) & (colour.min(-1) > 0.7)
    colour[pale] = (0.3, 0.02, 0.02)
    shade = 0.45 + 0.55 * np.clip(ao, 0, 1) ** 1.2
    colour = colour * np.where(label == lamp, 0.6 + 0.4 * shade, shade)[..., None]
    colour = np.where((label == black)[..., None], colour * 0.55 + 0.012, colour)
    p = at['p']
    spray = C.smooth(0.72, 0.22, p[..., 2] + (C.noise3(p, 0.11, 3) - 0.5) * 0.22)
    specks = C.smooth(0.55, 0.8, C.noise3(p, 0.018, 9))
    dirt = np.clip(spray * (0.22 + 0.25 * specks), 0, 1)
    colour = C.mix(colour, np.broadcast_to(C.rgb('#8a7c66'), colour.shape), dirt * np.select([label == lamp, label == black], [0.3, 0.35], 1.0))
    rough = np.select([label == lamp, label == gloss, label == black], [0.08, 0.16, 0.62], 0.4)
    rough = np.clip(rough + dirt * 0.6, 0, 1)
    mr = np.stack([np.ones_like(rough), rough, np.where(label == lamp, 0.55, 0.0)], -1)
    return {'colour': C.dilate(colour, mask, 8), 'mr': C.shrink(C.dilate(mr, mask, 8), 512)}


def wheel_texture(face, plates):
    """1024 x 512: the wheel's face on the left, tread and the two plates on the right."""
    colour = np.zeros((512, 1024, 3))
    alpha = face[..., 3]
    tyre = C.rgb('#141416')
    colour[:, :512] = face[..., :3] * alpha[..., None] + tyre * (1 - alpha[..., None])
    y, x = np.mgrid[0:512, 0:512]
    r = np.hypot(x - 255.5, y - 255.5) / 256 * WHEEL_SPAN
    # road dust settles on the tyre wall
    wall = C.smooth(0.228, 0.25, r) * C.noise((512, 512), 40, 5, 3)
    colour[:, :512] = C.mix(colour[:, :512], np.broadcast_to(C.rgb('#6e6456'), (512, 512, 3)), wall * 0.35)
    alloy = (r < 0.222) & (colour[:, :512].mean(-1) > 0.28)
    grime = C.noise((512, 512), 24, 7, 4)
    colour[:, :512] = np.where(alloy[..., None], colour[:, :512] * (0.82 + 0.3 * grime[..., None]), colour[:, :512])

    tread = np.zeros((256, 512, 3)) + C.rgb('#1b1b1d')
    ty, tx = np.mgrid[0:256, 0:512]
    groove = np.zeros((256, 512), bool)
    for k in (0.3, 0.5, 0.7):
        groove |= np.abs(ty - k * 256) < 5
    groove |= (((tx + np.abs(ty - 128) * 0.35) % 18) < 3) & (np.abs(ty - 128) > 30) & (np.abs(ty - 128) < 100)
    tread[groove] = C.rgb('#08080a')
    tread *= (0.85 + 0.3 * C.noise((256, 512), 30, 2, 3))[..., None]
    colour[:256, 512:] = tread
    for k, plate in enumerate(plates):
        a = plate[..., 3:]
        rows = C.resample(plate, 128, 512)
        dirt = C.noise((128, 512), 24, 11 + k, 3)[..., None]
        ink = rows[..., :3] * rows[..., 3:] + 0.05 * (1 - rows[..., 3:])
        colour[256 + 128 * k : 384 + 128 * k, 512:] = ink * (0.9 + 0.1 * dirt)
        del a

    rough = np.full((512, 1024), 0.85)
    metal = np.zeros((512, 1024))
    rough[:, :512][alloy] = 0.34
    metal[:, :512][alloy] = 0.75
    rough[256:, 512:] = 0.3
    mr = np.stack([np.ones_like(rough), rough, metal], -1)
    return {'colour': colour, 'mr': C.shrink(mr, 256, 512)}


# ------------------------------------------------------------------ geometry


def wheel(r=WHEEL_R, sides=24):
    """One wheel round the origin, its outside facing +X."""
    k = r / WHEEL_R
    outer = C.lathe([(0.088 * k, 0.3125 * k), (0.104 * k, 0.268 * k), (0.095 * k, 0.228 * k), (0.078 * k, 0.212 * k)], sides, smooth_angle=60)
    ring = np.column_stack([0.212 * k * np.cos(np.linspace(0, 2 * math.pi, sides, False)), 0.212 * k * np.sin(np.linspace(0, 2 * math.pi, sides, False)), np.full(sides, 0.078 * k)])
    face = outer.add(C.cap(ring))
    axis = C.turn((0, 1, 0), 90)  # lathe's Z becomes the axle, X
    face = face.moved(axis)
    corner = face.v[face.t]
    span = WHEEL_SPAN * k
    face.uv = np.stack([0.25 + corner[..., 1] / span * 0.25, 0.5 - corner[..., 2] / span * 0.5], -1)
    tread = C.lathe([(-0.086 * k, 0.3125 * k), (0.0, 0.3222 * k), (0.088 * k, 0.3125 * k)], sides, (0.5, 0.0, 1.0, 0.5), 60)
    inner = C.lathe([(-0.088 * k, 0.225 * k), (-0.1 * k, 0.27 * k), (-0.086 * k, 0.3125 * k)], sides, (0.5, 0.04, 0.55, 0.06), 70)
    return face.add(tread.moved(axis)).add(inner.moved(axis))


def wheels(track, axles, r=WHEEL_R):
    one = wheel(r)
    out = C.Mesh()
    for y in axles:
        out.add(one.moved(at=(track, y, r)))
        out.add(one.moved(C.turn((0, 0, 1), 180), (-track, y, r)))
    return out


def arch_liners(track, axles, z, radius, inner=0.45, outer=0.79):
    """Dark half tubes over the wheels, facing the wheel, closed towards the middle of the car."""
    out = C.Mesh()
    a = np.linspace(math.radians(-18), math.radians(198), 11)
    for y in axles:
        for s in (1, -1):
            pts = np.array([[(s * x, y + radius * math.cos(k), z + radius * math.sin(k)) for k in a] for x in (inner, outer)])
            out.add(C.grid(pts, np.zeros((2, len(a) + 1, 2)), flip=s < 0).smooth_normals(60))
            ring = pts[0]
            fan = C.Mesh(ring, [(0, i, i + 1) if s > 0 else (0, i + 1, i) for i in range(1, len(ring) - 1)])
            out.add(fan)
    return out


def interior(floor, sill, half, front, back, seats, wheel, lift=0.0, bench=True):
    """What shows through the glass: a dark tub, seats with head restraints, dash and wheel."""
    out = C.Mesh()
    q = lambda *p: out.add(C.quad(list(p)))
    q((-half, front, floor), (half, front, floor), (half, back, floor), (-half, back, floor))
    for s in (1, -1):
        a, b = (front, back) if s < 0 else (back, front)
        q((s * half, a, floor), (s * half, b, floor), (s * half, b, sill), (s * half, a, sill))
    q((half, front, floor), (-half, front, floor), (-half, front, sill), (half, front, sill))
    q((-half, back, floor), (half, back, floor), (half, back, sill), (-half, back, sill))
    lean = C.turn((1, 0, 0), -12)
    for s in (1, -1):
        out.add(C.box((0.46, 0.12, 0.62), bevel=0.05).moved(lean, (s * 0.36, seats[0], 0.82 + lift)))
        out.add(C.box((0.23, 0.09, 0.17), bevel=0.04).moved(lean, (s * 0.36, seats[0] + 0.09, 1.215 + lift)))
    if bench:
        out.add(C.box((1.3, 0.13, 0.55), bevel=0.05).moved(lean, (0, seats[1], 0.80)))
        for x in (-0.44, 0.44):
            out.add(C.box((0.22, 0.09, 0.14), bevel=0.04).moved(at=(x, seats[1] + 0.09, 1.13)))
        q((-half, seats[1] + 0.1, sill - 0.03), (half, seats[1] + 0.1, sill - 0.03), (half, back, sill - 0.03), (-half, back, sill - 0.03))
    out.add(C.box((1.42, 0.3, 0.2), bevel=0.08).moved(at=(0, front + 0.14, sill - 0.08)))
    ring = [
        (wheel[0] + 0.18 * math.cos(a), wheel[1] - 0.06 * math.sin(a), wheel[2] + 0.17 * math.sin(a))
        for a in np.linspace(0, 2 * math.pi, 13)
    ]
    out.add(C.tube(ring, 0.017, 5))
    return out


def wipers(y_base, z_base, surface=None):
    """Two thin arms lying on the bottom of the windscreen."""
    out = C.Mesh()
    for x0, x1 in ((-0.55, -0.02), (0.02, 0.55)):
        a = np.array((x0, y_base - 0.01, z_base))
        b = np.array((x1, y_base + 0.085 - 0.05 * abs(x1), z_base + 0.055))
        up = np.array((0, 0.012, 0.016))
        out.add(C.quad([a, b, b + up, a + up]))
    return out


def plate_quad(end, centre, w, h, facing, surface):
    """A number plate standing just proud of the body. `facing` -1 for the front."""
    x, _, z = centre
    ys = np.linspace(facing * 2.6, facing * 1.0, 1600)
    deep = []
    for dz in (-h / 2, h / 2):
        f = surface(np.zeros_like(ys), ys, np.full_like(ys, z + dz))
        deep.append(ys[np.argmax(f < 0)] + facing * 0.014)
    s = -facing  # to the viewer's right
    half = w / 2
    pts = [
        (x - s * half, deep[0], z - h / 2),
        (x + s * half, deep[0], z - h / 2),
        (x + s * half, deep[1], z + h / 2),
        (x - s * half, deep[1], z + h / 2),
    ]
    v0 = 0.5 if end == 'front' else 0.75
    return C.quad(pts, (0.5, v0 + 0.012, 1.0, v0 + 0.238))


def materials(model, atlas, mr, wheel, wheel_mr, paint):
    model.material('paint', color=paint, map=atlas, metallic=0.35, roughness=0.3)
    model.material('trim', map=atlas, mr_map=mr, metallic=1.0, roughness=1.0)
    model.material('glass', color=[0.018, 0.026, 0.03, 0.66], metallic=0.0, roughness=0.03, blend=True)
    model.material('wheel', map=wheel, mr_map=wheel_mr, metallic=1.0, roughness=1.0)
    model.material('interior', color=C.linear('#1a1a1d'), roughness=0.92, double_sided=True)
