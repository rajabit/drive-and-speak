"""Bakes how much sky light reaches every surface, bounces included, into one shared texture."""

import bpy
import numpy as np

SIZE = 2048
# cabin and engine bay are seen from closer than the body, so they get more of the texture
CLOSE = 1.5


def shade(meshes, path):
    scene = bpy.context.scene
    unique, seen = [], set()
    for o in meshes:
        if o.data.name not in seen:
            seen.add(o.data.name)
            unique.append(o)
    bpy.context.view_layer.update()

    # one mesh of everything, in place, for unwrapping and baking
    copies = []
    for o in unique:
        c = o.copy()
        c.data = o.data.copy()
        if c.data.shape_keys:
            c.shape_key_clear()
        scene.collection.objects.link(c)
        w = o.matrix_world.copy()
        c.parent = None
        c.matrix_world = w
        copies.append(c)
    # copies of the other wheels only cast shade
    for o in copies:
        o.data.uv_layers.new(name='Shade')
        o.data.uv_layers['Shade'].active = True
    counts = [len(c.data.loops) for c in copies]
    bpy.ops.object.select_all(action='DESELECT')
    for c in copies:
        c.select_set(True)
    bpy.context.view_layer.objects.active = copies[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    whole = bpy.context.view_layer.objects.active
    whole.data.uv_layers['Shade'].active = True
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin=0.0008, margin_method='FRACTION', shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')

    # see-through glass must not shade the cabin
    names = [m.name.split('.')[0] for m in whole.data.materials]
    grey = bpy.data.materials.new('bake')
    grey.use_nodes = True
    nodes = grey.node_tree.nodes
    nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.55, 0.55, 0.55, 1)
    nodes['Principled BSDF'].inputs['Roughness'].default_value = 1
    nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0
    clear = bpy.data.materials.new('bake-clear')
    clear.use_nodes = True
    cn = clear.node_tree
    see = cn.nodes.new('ShaderNodeBsdfTransparent')
    cn.links.new(see.outputs[0], cn.nodes['Material Output'].inputs[0])
    image = bpy.data.images.new('shade', SIZE, SIZE, float_buffer=True)
    image.colorspace_settings.name = 'Non-Color'
    for m in (grey, clear):
        t = m.node_tree.nodes.new('ShaderNodeTexImage')
        t.image = image
        m.node_tree.nodes.active = t
    for i, name in enumerate(names):
        whole.data.materials[i] = clear if name == 'glass' else grey

    floor = bpy.data.meshes.new('floor')
    floor.from_pydata([(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)], [], [(0, 1, 2, 3)])
    floor.materials.append(grey)
    floor = bpy.data.objects.new('floor', floor)
    scene.collection.objects.link(floor)
    for o in meshes:
        o.hide_render = o in unique
    world = bpy.data.worlds.new('white')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    before, scene.world = scene.world, world
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type = 'CUDA'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == 'CUDA'
        scene.cycles.device = 'GPU'
    except TypeError:
        pass  # no graphics card: slower, same result
    scene.cycles.samples = 256
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 5
    scene.cycles.transparent_max_bounces = 16
    bpy.ops.object.select_all(action='DESELECT')
    whole.select_set(True)
    bpy.context.view_layer.objects.active = whole
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=6, use_clear=True)

    px = np.empty(SIZE * SIZE * 4, np.float32)
    image.pixels.foreach_get(px)
    print('shade: mean', px[0::4].mean())
    image.filepath_raw = path
    image.file_format = 'PNG'
    image.save()

    # hand the coordinates back to the real meshes; joining keeps their corner order
    uv = np.empty(len(whole.data.loops) * 2, np.float32)
    whole.data.uv_layers['Shade'].data.foreach_get('uv', uv)
    at = 0
    for o, n in zip(unique, counts):
        layer = o.data.uv_layers.new(name='Shade')
        layer.data.foreach_set('uv', uv[at * 2 : (at + n) * 2])
        o.data.uv_layers['UVMap'].active = True
        o.data.uv_layers['UVMap'].active_render = True
        at += n
    for o in (whole, floor):
        bpy.data.objects.remove(o, do_unlink=True)
    for o in meshes:
        o.hide_render = False
    scene.world = before
