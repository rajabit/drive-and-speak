"""Renders a finished GLB as a driver sees it, to judge it.

blender -b --factory-startup -P view.py -- <folder for pictures> <name> [name ...]
    [--views 4,15] [--turn 35] [--sun -10]
"""

import math
import os
import sys

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))
import common as C  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :]
opts = {'--views': '4,15', '--turn': '35', '--sun': '-10'}
args = []
while argv:
    a = argv.pop(0)
    if a in opts:
        opts[a] = argv.pop(0)
    else:
        args.append(a)
folder, names = args[0], args[1:]

for name in names:
    C.reset()
    path = name if name.endswith('.glb') else os.path.join(C.OUT, f'{name}.glb')
    name = os.path.splitext(os.path.basename(path))[0]
    bpy.ops.import_scene.gltf(filepath=path)
    obs = [o for o in bpy.context.scene.collection.all_objects if o.type == 'MESH']
    pts = [o.matrix_world @ Vector(c) for o in obs for c in o.bound_box]
    low = Vector([min(p[i] for p in pts) for i in range(3)])
    high = Vector([max(p[i] for p in pts) for i in range(3)])
    C.cycles(48)
    s = bpy.context.scene
    s.cycles.use_denoising = True
    s.cycles.transparent_max_bounces = 32
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    world = bpy.data.worlds.new('w')
    s.world = world
    world.use_nodes = True
    n, links = world.node_tree.nodes, world.node_tree.links
    env = n.new('ShaderNodeTexEnvironment')
    env.image = bpy.data.images.load(os.path.join(C.VENDOR, 'DaySkyHDRI069B/DaySkyHDRI069B_4K_HDR.exr'))
    links.new(env.outputs[0], n['Background'].inputs[0])
    mapping, coord = n.new('ShaderNodeMapping'), n.new('ShaderNodeTexCoord')
    links.new(coord.outputs['Generated'], mapping.inputs[0])
    links.new(mapping.outputs[0], env.inputs[0])
    mapping.inputs['Rotation'].default_value[2] = math.radians(float(opts['--sun']))
    n['Background'].inputs[1].default_value = 0.8
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    s.collection.objects.link(sun)
    sun.data.energy = 3.0
    sun.data.color = (1.0, 0.95, 0.87)
    sun.data.angle = math.radians(0.6)
    sun.rotation_euler = (math.radians(48), 0, math.radians(float(opts['--sun'])))
    s.view_settings.exposure = 0.1
    ground = C.to_object('ground', C.quad([(-60, -60, -0.003), (60, -60, -0.003), (60, 60, -0.003), (-60, 60, -0.003)]))
    m = bpy.data.materials.new('g')
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (0.09, 0.09, 0.095, 1)
    bsdf.inputs['Roughness'].default_value = 0.9
    ground.data.materials.append(m)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    s.collection.objects.link(cam)
    s.camera = cam
    angle = math.radians(float(opts['--turn']))
    for view in opts['--views'].split(','):
        dist = float(view)
        # from the driver's seat: eyes 1.2 m up, turned a little off the prop's front
        flat = Vector((math.sin(angle), -math.cos(angle), 0))
        at = flat * dist + Vector((0, 0, 1.2))
        top = high.z
        width = max(high.x - low.x, high.y - low.y)
        # near views frame the whole prop; far views keep a driver's angle of view
        if dist <= 7:
            span = max(top * 1.12, width * 1.25)
            aim = Vector((0, 0, min(max(top * 0.5, 0.5), 3.6)))
            need = math.atan2(span / 2, dist)
            fov = min(max(2 * need, math.radians(22)), math.radians(100))
            res = (900, 900)
        else:
            aim = Vector((0, 0, min(max(top * 0.45, 0.8), 3.0)))
            fov = math.radians(38)
            res = (900, 700)
        cam.location = at
        cam.rotation_euler = (aim - at).to_track_quat('-Z', 'Y').to_euler()
        cam.data.angle = fov
        s.render.resolution_x, s.render.resolution_y = res
        os.makedirs(folder, exist_ok=True)
        s.render.filepath = os.path.join(folder, f'{name}_{view}.png')
        bpy.ops.render.render(write_still=True)
