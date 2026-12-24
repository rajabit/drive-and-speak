"""Builds the car in Blender and writes out/raw.glb, the baked shade and the movements.

blender -b --factory-startup -P build.py -- [--quick] [--sizes] [--trace] [--open] [--alldoors] [--shots name ...]

--quick stops before the bake and the export; --shots renders views from carlib/view.py.
"""

import os
import sys
import time

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy

for old in list(bpy.data.objects):
    bpy.data.objects.remove(old, do_unlink=True)

import faulthandler

from carlib import bake, scene, view

args = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
out = os.path.join(HERE, 'out')

if '--trace' in args:
    faulthandler.dump_traceback_later(20, repeat=True)
start = time.time()
scene.build(os.path.join(out, 'anim.json'))
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
print(f'built {len(meshes)} meshes, {sum(len(o.data.polygons) for o in meshes)} triangles, {time.time() - start:.0f} s')
if '--sizes' in args:
    for o in sorted(meshes, key=lambda o: -len(o.data.polygons))[:50]:
        print(f'  {len(o.data.polygons):6} {o.name}')
if '--quick' not in args:
    # shade under the bonnet is baked with it open: nobody sees the engine otherwise
    view.pose(os.path.join(out, 'anim.json'), ['bonnet'])
    bake.shade(meshes, os.path.join(out, 'textures/shade.png'))
    view.pose(os.path.join(out, 'anim.json'), ['bonnet'], 0)
    print(f'baked, {time.time() - start:.0f} s')
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(out, 'raw.glb'),
        export_format='GLB',
        export_materials='EXPORT',
        export_image_format='NONE',
        export_animations=False,
        export_morph_normal=False,
        export_morph_tangent=False,
        export_vertex_color='ACTIVE',
        export_all_vertex_colors=False,
        export_yup=True,
        export_apply=False,
    )
if '--shots' in args:
    os.makedirs(os.path.join(out, 'tmp'), exist_ok=True)
    if '--open' in args:
        view.pose(os.path.join(out, 'anim.json'), ['bonnet', 'dipstick'])
    if '--alldoors' in args:
        view.pose(os.path.join(out, 'anim.json'), ['door', 'boot', 'fuel-cap', 'seat-belt'])
    view.ground()
    view.setup(os.path.join(out, 'hdri/kloofendal_48d_partly_cloudy_puresky.hdr'), (1400, 900), 64)
    view.preview_materials()
    view.shoot(os.path.join(out, 'tmp'), [a for a in args[args.index('--shots') + 1 :] if not a.startswith('--')])
print(f'done, {time.time() - start:.0f} s')
