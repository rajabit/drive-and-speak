"""Small helpers around Blender: a clean scene, Cycles on the graphics card, meshes and materials."""

import bpy
import numpy as np

THREADS = 16


def reset(samples, denoise=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = THREADS
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "CUDA"
        prefs.get_devices()
        cards = [d for d in prefs.devices if d.type == "CUDA"]
        for d in prefs.devices:
            d.use = d.type == "CUDA"
    except TypeError:
        cards = []
    scene.cycles.device = "GPU" if cards else "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = denoise
    if denoise:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.view_settings.view_transform = "Raw"
    scene.world = bpy.data.worlds.new("world")
    return scene


def material(name, build):
    """`build(nodes, links, output)` makes the shader."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    tree = m.node_tree
    tree.nodes.clear()
    build(tree.nodes, tree.links, tree.nodes.new("ShaderNodeOutputMaterial"))
    return m


def diffuse(name, colour, emit=False):
    def build(nodes, links, out):
        n = nodes.new("ShaderNodeEmission" if emit else "ShaderNodeBsdfDiffuse")
        n.inputs["Color"].default_value = (*colour, 1)
        links.new(n.outputs[0], out.inputs["Surface"])

    return material(name, build)


def mesh(name, points, faces, uvs=None, colours=None, link=True):
    """`points` (n, 3) in Blender space; `faces` (m, 3) or (m, 4); `uvs` and `colours` per face corner."""
    points, faces = np.asarray(points, np.float32), np.asarray(faces, np.int32)
    m = bpy.data.meshes.new(name)
    k = faces.shape[1]
    m.vertices.add(len(points))
    m.vertices.foreach_set("co", points.ravel())
    m.loops.add(faces.size)
    m.loops.foreach_set("vertex_index", faces.ravel())
    m.polygons.add(len(faces))
    m.polygons.foreach_set("loop_start", np.arange(0, faces.size, k, dtype=np.int32))
    m.polygons.foreach_set("loop_total", np.full(len(faces), k, np.int32))
    for title, uv in (uvs or {}).items():
        layer = m.uv_layers.new(name=title)
        layer.data.foreach_set("uv", np.asarray(uv, np.float32).ravel())
    for title, c in (colours or {}).items():
        layer = m.color_attributes.new(title, "FLOAT_COLOR", "CORNER")
        layer.data.foreach_set("color", np.asarray(c, np.float32).ravel())
    m.update()
    o = bpy.data.objects.new(name, m)
    if link:
        bpy.context.scene.collection.objects.link(o)
    return o
