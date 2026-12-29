"""
Stage 4: sun, sky and the light that walls and ground throw on each other, from Cycles.
Writes the light alone, without any colour of the surface: light-<page>.npy for the light maps
and light-corners.npy for the small parts. `-- --quick` for a rough look.

It bakes twice. First the section with what stands across the seams in the sections beside it, and
without the houses that close its edges. Then those houses, the only things that know of themselves.
"""

import pickle
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from streetlib import blend, core, stock  # noqa: E402
from streetlib.core import to_blender  # noqa: E402

QUICK = "--quick" in sys.argv
SAMPLES = 48 if QUICK else 384
data = pickle.loads((core.WORK / "model.pickle").read_bytes())
quads, charts = data["quads"], data["charts"]
beside = pickle.loads((core.OUT / ("street" if core.SECTION == "crossroads" else "crossroads") / "edge.pickle").read_bytes())
at_end = [bool(q["part"]) for q in quads]
"""Average colour of each repeating surface, for the light it throws back."""
MEAN = dict(road=(0.12, 0.118, 0.114), paving=(0.24, 0.235, 0.215), brick=(0.25, 0.115, 0.075), oldbrick=(0.2, 0.1, 0.07),
            roof=(0.05, 0.054, 0.054), tiles=(0.053, 0.053, 0.053), plain=(0.88, 0.88, 0.88), grass=(0.075, 0.1, 0.035), openings=(0.3, 0.3, 0.3),
            fence=(0.6, 0.6, 0.6), decals=(0.4, 0.4, 0.4))  # fmt: skip

scene = blend.reset(SAMPLES)
scene.cycles.max_bounces = 5
scene.cycles.diffuse_bounces = 4
scene.cycles.transparent_max_bounces = 24
scene.cycles.sample_clamp_indirect = 8

# ---------------------------------------------------------------- light
world = scene.world
world.use_nodes = True
sky = world.node_tree.nodes.new("ShaderNodeTexEnvironment")
sky.image = bpy.data.images.load(str(core.OUT / "sky-light.exr"))
sky.image.colorspace_settings.name = "Non-Color"
world.node_tree.links.new(sky.outputs[0], world.node_tree.nodes["Background"].inputs[0])
SUN = (3.6, 3.28, 2.62)
sun = bpy.data.lights.new("sun", "SUN")
sun.energy, sun.color, sun.angle = SUN[0], [c / SUN[0] for c in SUN], 0.012
lamp = bpy.data.objects.new("sun", sun)
lamp.rotation_euler = Vector(to_blender(core.LAYOUT["sunDirection"])).to_track_quat("Z", "Y").to_euler()
scene.collection.objects.link(lamp)


# ---------------------------------------------------------------- the street
def tinted(name, image=None):
    def build(nodes, links, out):
        n, c = nodes.new("ShaderNodeBsdfDiffuse"), nodes.new("ShaderNodeVertexColor")
        c.layer_name = "tint"
        links.new(c.outputs[0], n.inputs["Color"])
        links.new(n.outputs[0], out.inputs["Surface"])
        if image:
            t = nodes.new("ShaderNodeTexImage")
            t.image = image
            nodes.active = t

    return blend.material(name, build)


def solid(name, mine, image=None, size=1):
    if not mine:
        return None
    p = to_blender(np.stack([q["p"] for q in mine]))
    tint = np.stack([np.clip(q["c"] * MEAN[q["material"]], 0, 0.85) for q in mine])
    tint = np.concatenate([tint, np.ones((*tint.shape[:2], 1))], -1)
    uv = np.stack([core.chart_uv(charts[q["chart"]], q["st"]) / size if image else np.zeros((4, 2)) for q in mine])
    # Quads whose last two corners meet are triangles, which Blender will not take as quads
    order = np.array([0, 1, 2, 0, 2, 3])
    faces = np.arange(len(mine) * 4).reshape(-1, 4)[:, order].reshape(-1, 3)
    pick = lambda a: a[:, order].reshape(len(mine) * 6, -1)  # noqa: E731
    p_corner = pick(p).reshape(-1, 3, 3)
    keep = np.linalg.norm(np.cross(p_corner[:, 1] - p_corner[:, 0], p_corner[:, 2] - p_corner[:, 0]), axis=1) > 1e-9
    three = lambda a: a.reshape(-1, 3, a.shape[-1])[keep].reshape(-1, a.shape[-1])  # noqa: E731
    o = blend.mesh(name, p.reshape(-1, 3), faces[keep], {"light": three(pick(uv))}, {"tint": three(pick(tint))})
    o.data.materials.append(tinted(name, image))
    return o


images = {}
for page, size in core.PAGES.items():
    images[page] = bpy.data.images.new(page, *size, float_buffer=True, alpha=True)
    images[page].colorspace_settings.name = "Non-Color"
"""Everything of the section, and of the houses that close its edges, by which of the two it is."""
pages, shown = {}, {False: [], True: []}
for end in shown:
    mine = [q for q, e in zip(quads, at_end) if e == end]
    for page, image in images.items():
        pages[end, page] = solid(page, [q for q in mine if q["chart"] >= 0 and q.get("bake", True) and charts[q["chart"]]["page"] == page], image, core.PAGES[page])
        shown[end].append(pages[end, page])
    shown[end].append(solid("small", [q for q in mine if q["chart"] < 0 and q["material"] != "decals"]))
    shown[end].append(solid("kerb", [q for q in mine if q["chart"] >= 0 and not q.get("bake", True) and q["material"] != "decals"]))
neighbours = []


def across(p, way):
    """From the space of the section beside this one, which lies towards `way` along X, to ours."""
    return p + np.array([way * core.APART, 0, core.CROSS_Z if core.SECTION == "street" else -core.CROSS_Z])


for way in (1, -1):
    # Of the next section only the side that touches ours
    there = [dict(q, p=across(q["p"], way)) for q in beside["quads"] if q["p"][:, 0].mean() * way < 0]
    neighbours.append(solid("neighbour", there))

# ---------------------------------------------------------------- props
def leaf(name):
    """Leaves let some sun through, and nothing where their picture is clear."""

    def build(nodes, links, out):
        colour, cut, uv = nodes.new("ShaderNodeTexImage"), nodes.new("ShaderNodeTexImage"), nodes.new("ShaderNodeUVMap")
        uv.uv_map = "uv"
        for n, file in ((colour, "leaves"), (cut, "leaves-alpha")):
            n.image = bpy.data.images.load(str(core.OUT / f"tiles/{file}.png"), check_existing=True)
            links.new(uv.outputs[0], n.inputs[0])
        cut.image.colorspace_settings.name = "Non-Color"
        front, through = nodes.new("ShaderNodeBsdfDiffuse"), nodes.new("ShaderNodeBsdfTranslucent")
        both, clear, edge, final = (nodes.new(f"ShaderNode{k}") for k in ("MixShader", "BsdfTransparent", "Math", "MixShader"))
        for n in (front, through):
            links.new(colour.outputs[0], n.inputs["Color"])
        both.inputs[0].default_value = 0.4
        links.new(front.outputs[0], both.inputs[1])
        links.new(through.outputs[0], both.inputs[2])
        edge.operation = "GREATER_THAN"
        edge.inputs[1].default_value = 0.45
        links.new(cut.outputs[0], edge.inputs[0])
        links.new(edge.outputs[0], final.inputs[0])
        links.new(clear.outputs[0], final.inputs[1])
        links.new(both.outputs[0], final.inputs[2])
        links.new(final.outputs[0], out.inputs["Surface"])

    return blend.material(name, build)


placed = stock.place(data)
"""Props across the seams: they only cast shadows."""
passing = []
for way in (1, -1):
    mine = [p for p in beside["props"] if p["x"] * way < 0]
    for p in stock.place(dict(props=mine)):
        m = p["matrix"].copy()
        m[:3, 3] = across(m[:3, 3], way)
        passing.append(dict(p, matrix=m))
ready = stock.load()
turn = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1.0]])
sources = {}
for i, b in enumerate(placed + passing):
    key = (b["prop"], b["level"], b["group"])
    if key not in sources:
        g = ready[b["prop"]][b["level"]][b["group"]]
        n = len(g["p"])
        o = blend.mesh("-".join(map(str, key)), to_blender(g["p"].reshape(-1, 3)), np.arange(n * 3).reshape(-1, 3),
                       {"uv": g["uv"].reshape(-1, 2)}, {"tint": np.dstack([np.clip(g["tint"] * 0.6, 0, 0.8), np.ones((n, 3, 1))])}, link=False)  # fmt: skip
        o.data.materials.append(leaf(o.name) if b["group"] == "leaves" else tinted(o.name))
        sources[key] = o
    copy = bpy.data.objects.new(sources[key].name, sources[key].data)
    copy.matrix_world = Matrix((turn @ b["matrix"] @ turn.T).tolist())
    scene.collection.objects.link(copy)
    (neighbours if i >= len(placed) else shown[bool(b["part"])]).append(copy)

# ---------------------------------------------------------------- bake
def bake(o, **how):
    start = time.time()
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, **how)
    print(f"baked {o.name} in {time.time() - start:.0f} s", flush=True)


ends_too = any(shown[True])


def passes():
    """First without the houses at the edges, for everything else; then for those houses, without the neighbours."""
    for end in (False, True) if ends_too else (False,):
        for o, hidden in ((neighbours, end), (shown[True], not end)):
            for each in filter(None, o):
                each.hide_render = hidden
        yield end


for end in passes():
    for page in images:
        if pages[end, page]:
            bake(pages[end, page], target="IMAGE_TEXTURES", margin=3, margin_type="EXTEND", use_clear=not end)
for page, (width, height) in core.PAGES.items():
    a = np.empty(width * height * 4, np.float32)
    images[page].pixels.foreach_get(a)
    np.save(core.WORK / f"light-{page}.npy", a.reshape(height, width, 4)[..., :3])

# Small parts and props: the light at each corner, taken a little inside the face and off its surface,
# where a neighbour that touches it does not turn it black. The copies cast no shadow themselves.
def probe(name, corners, off):
    """Light on triangles given as (n, 3, 3) in app space, as (n, 3, 3) colours."""
    middle = corners.mean(1, keepdims=True)
    n = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    flat = to_blender(middle + (corners - middle) * 0.8 + n[:, None] * off).reshape(-1, 3)
    o = blend.mesh(name, flat, np.arange(len(flat)).reshape(-1, 3), colours={"light": np.zeros((len(flat), 4))})
    o.data.materials.append(blend.diffuse(name, (0.8, 0.8, 0.8)))
    for ray in ("diffuse", "glossy", "transmission", "shadow", "volume_scatter"):
        setattr(o, f"visible_{ray}", False)
    o.data.color_attributes.active_color = o.data.color_attributes["light"]
    bake(o, target="VERTEX_COLORS")
    a = np.empty(len(flat) * 4, np.float32)
    o.data.color_attributes["light"].data.foreach_get("color", a)
    bpy.data.objects.remove(o)
    return a.reshape(-1, 3, 4)[..., :3]


def by_pass(name, corners, off, ends):
    """`probe` for things of which some, by `ends`, belong to the houses at the edges."""
    light, ends = np.zeros((len(corners), 3, 3), np.float32), np.asarray(ends)
    for end in passes():
        if (ends == end).any():
            light[ends == end] = probe(name, corners[ends == end], off)
    return light


p = np.stack([q["p"] for q in quads if q["chart"] < 0])
of_small = np.repeat([e for q, e in zip(quads, at_end) if q["chart"] < 0], 2)
light = by_pass("small", p[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3, 3), 0.004, of_small).reshape(-1, 6, 3)
# Of a quad whose last corners meet, the second triangle is empty and saw nothing
empty = np.linalg.norm(p[:, 3] - p[:, 2], axis=1) < 1e-6
light[empty, 3:] = light[empty][:, [0, 2, 2]]
np.save(core.WORK / "light-corners.npy", np.stack([(light[:, 0] + light[:, 3]) / 2, light[:, 1], (light[:, 2] + light[:, 4]) / 2, light[:, 5]], 1))


def rounded(p, n, light):
    """One light for all corners that meet in a point of a curved surface."""
    _, same = np.unique(np.round(np.concatenate([p, n * 0.35], -1).reshape(-1, 6) * 100).astype(int), axis=0, return_inverse=True)
    same = same.ravel()
    total = np.zeros((same.max() + 1, 4))
    np.add.at(total, same, np.concatenate([light.reshape(-1, 3), np.ones((len(same), 1))], -1))
    return (total[:, :3] / total[:, 3:])[same].reshape(light.shape)


for group in ("things", "bark"):
    mine = [b for b in placed if b["group"] == group]
    p, n = (np.concatenate([b[k] for b in mine]) for k in ("p", "n"))
    ends = np.concatenate([np.full(len(b["p"]), bool(b["part"])) for b in mine])
    np.save(core.WORK / f"light-{group}.npy", rounded(p, n, by_pass(group, p, 0.012, ends)))
leafy = [b for b in placed if b["group"] == "leaves"]
p = np.concatenate([b["p"] for b in leafy])
ends = np.concatenate([np.full(len(b["p"]), bool(b["part"])) for b in leafy])
# What falls on a leaf, and what shines through it from behind
np.save(core.WORK / "light-leaves.npy", 0.62 * by_pass("leaves", p, 0.01, ends) + 0.38 * by_pass("leaves behind", p[:, ::-1], 0.01, ends)[:, ::-1])
print("range", {k: np.percentile(np.load(core.WORK / f"light-{k}.npy"), (5, 50, 99.9)).round(3).tolist() for k in (*core.PAGES, "corners")})
