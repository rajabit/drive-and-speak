"""Quick looks: renders the scene from fixed viewpoints on the graphics card."""

import math
import os

import bpy
from mathutils import Vector

VIEWS = {
    'front34': ((-3.6, -4.1, 1.55), (0, -0.1, 0.62), 50),
    'front34l': ((3.4, -4.3, 1.1), (0, -0.1, 0.62), 50),
    'rear34': ((-3.5, 4.3, 1.7), (0, 0.1, 0.62), 50),
    'side': ((-7.5, 0, 1.0), (0, 0, 0.68), 60),
    'front': ((0, -7, 0.9), (0, 0, 0.7), 70),
    'rear': ((0, 7, 1.0), (0, 0, 0.7), 70),
    'top': ((0, -0.01, 8), (0, 0, 0), 60),
    'lamp': ((-1.7, -3.0, 0.95), (-0.55, -1.8, 0.62), 50),
    'tail': ((-1.6, 3.2, 1.05), (-0.45, 1.9, 0.75), 50),
    'driver': ((-0.37, 0.12, 1.2), (-0.30, -0.9, 0.93), 20),
    'cabin': ((0.45, 0.75, 1.25), (-0.25, -0.6, 0.78), 20),
    'pedals': ((-0.36, -0.02, 0.72), (-0.40, -0.85, 0.30), 24),
    'bay': ((-0.25, -2.75, 1.75), (0, -1.45, 0.75), 38),
}


def setup(hdri, size=(1100, 700), samples=48):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            for d in prefs.devices:
                d.use = d.type == kind
            s.cycles.device = 'GPU'
            break
        except TypeError:
            continue
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.render.resolution_x, s.render.resolution_y = size
    s.view_settings.view_transform = 'AgX'
    world = bpy.data.worlds.new('w')
    s.world = world
    world.use_nodes = True
    n, l = world.node_tree.nodes, world.node_tree.links
    env = n.new('ShaderNodeTexEnvironment')
    env.image = bpy.data.images.load(os.path.abspath(hdri))
    l.new(env.outputs[0], n['Background'].inputs[0])


def shoot(folder, names, prefix=''):
    s = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    s.collection.objects.link(cam)
    s.camera = cam
    cam.data.clip_start = 0.02
    for name in names:
        at, to, lens = VIEWS[name]
        cam.location = at
        cam.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens
        s.render.filepath = os.path.join(folder, f'{prefix}{name}.png')
        bpy.ops.render.render(write_still=True)


def ground():
    me = bpy.data.meshes.new('ground')
    me.from_pydata([(-20, -20, 0), (20, -20, 0), (20, 20, 0), (-20, 20, 0)], [], [(0, 1, 2, 3)])
    m = bpy.data.materials.new('ground')
    m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.18, 0.18, 0.18, 1)
    me.materials.append(m)
    ob = bpy.data.objects.new('ground', me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# material: colour texture, normal, rough/metal texture, repeats per metre, plain settings
LOOK = {  # stands in for finish.mjs, close enough to judge shapes by
    'paint': dict(base=(0.40, 0.010, 0.014), rough=0.32, metal=0.55, coat=1.0),
    'glass': dict(rough=0.02, vertex=True),
    'plastic': dict(normal='plastic-normal', rough=0.64, vertex=True),
    'fabric': dict(colour='fabric-colour', normal='fabric-normal', rough=0.9, vertex=True),
    'felt': dict(colour='felt-colour', normal='felt-normal', rough=0.95, vertex=True),
    'cast': dict(colour='cast-colour', normal='cast-normal', orm='cast-orm', vertex=True),
    'rubber': dict(colour='tyre-colour', normal='tyre-normal', rough=0.8, tint=(0.035, 0.035, 0.036)),
    'atlas': dict(colour='atlas-colour', orm='atlas-orm', glow='atlas-glow'),
    'lamp-white': dict(colour='atlas-colour', orm='atlas-orm'),
    'lamp-amber': dict(colour='atlas-colour', orm='atlas-orm'),
    'lamp-red': dict(colour='atlas-colour', orm='atlas-orm'),
}


def preview_materials():
    for m in bpy.data.materials:
        spec = LOOK.get(m.name.split('.')[0]) or (LOOK['atlas'] if m.name.startswith('lamp') else None)
        if not spec:
            continue
        nodes, links = m.node_tree.nodes, m.node_tree.links
        shader = nodes['Principled BSDF']
        p = shader.inputs

        def image(name, colour=False):
            t = nodes.new('ShaderNodeTexImage')
            t.image = bpy.data.images.load(os.path.join(HERE, f'out/textures/{name}.png'), check_existing=True)
            if not colour:
                t.image.colorspace_settings.name = 'Non-Color'
            return t.outputs[0]

        p['Base Color'].default_value = (*spec.get('base', (1, 1, 1)), 1)
        p['Roughness'].default_value = spec.get('rough', 0.5)
        p['Metallic'].default_value = spec.get('metal', 0)
        p['Coat Weight'].default_value = spec.get('coat', 0)
        colour = image(spec['colour'], True) if 'colour' in spec else None
        factor = None
        if spec.get('vertex'):
            a = nodes.new('ShaderNodeVertexColor')
            a.layer_name = 'Col'
            factor = a.outputs[0]
            links.new(a.outputs[1], p['Alpha'])
        elif 'tint' in spec:
            r = nodes.new('ShaderNodeRGB')
            r.outputs[0].default_value = (*spec['tint'], 1)
            factor = r.outputs[0]
        if colour and factor:
            mix = nodes.new('ShaderNodeMix')
            mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
            mix.inputs[0].default_value = 1
            links.new(colour, mix.inputs[6])
            links.new(factor, mix.inputs[7])
            colour = mix.outputs[2]
        if colour or factor:
            links.new(colour or factor, p['Base Color'])
        if 'orm' in spec:
            sep = nodes.new('ShaderNodeSeparateColor')
            links.new(image(spec['orm']), sep.inputs[0])
            links.new(sep.outputs[1], p['Roughness'])
            links.new(sep.outputs[2], p['Metallic'])
        if 'normal' in spec:
            nm = nodes.new('ShaderNodeNormalMap')
            nm.uv_map = 'UVMap'
            links.new(image(spec['normal']), nm.inputs[1])
            links.new(nm.outputs[0], p['Normal'])
        if 'glow' in spec:
            links.new(image(spec['glow'], True), p['Emission Color'])
            p['Emission Strength'].default_value = 1


def pose(anim_path, ids, key=-1):
    """Puts parts at the end (-1) or start (0) of their movement."""
    import json

    from mathutils import Quaternion

    with open(anim_path) as handle:
        clips = json.load(handle)
    for part in ids:
        for c in clips[f'action__{part}']:
            ob, v = bpy.data.objects[c['node']], c['values'][key]
            if c['path'] == 'rotation':
                ob.rotation_mode = 'QUATERNION'
                ob.rotation_quaternion = Quaternion((v[3], v[0], -v[2], v[1]))
            elif c['path'] == 'translation':
                ob.location = (v[0], -v[2], v[1])
            else:
                ob.data.shape_keys.key_blocks[1].value = v[0]
