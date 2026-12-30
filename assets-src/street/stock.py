"""Stage 3: gets the props ready. Writes out/stock.pickle and the sheets tiles/things.png and tiles/leaves.png."""

import hashlib
import pickle
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

sys.path.insert(0, str(Path(__file__).resolve().parent))
from streetlib import blend, core, props, stock  # noqa: E402
from streetlib.pictures import resize, save, to_linear  # noqa: E402

TILES = core.OUT / "tiles"
blend.reset(1)
SCRATCH = core.OUT / "props/.work"


def picture(ready, texture, name):
    raw, mime = props.picture(ready, texture)
    path = SCRATCH / f"sheet-{name}.{'png' if 'png' in mime else 'jpg'}"
    path.write_bytes(raw)
    image = bpy.data.images.load(str(path))
    image.colorspace_settings.name = "Non-Color"
    image.alpha_mode = "CHANNEL_PACKED"
    w, h = image.size
    a = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


class Sheet:
    def __init__(self, side, height):
        self.side, self.height = side, height
        self.colour, self.alpha = np.full((height, side, 3), 0.5, np.float32), np.ones((height, side, 1), np.float32)
        self.x = self.y = self.row = 0
        self.at = {}

    def add(self, name, a, w, h):
        if name in self.at:
            return self.at[name]
        if self.x + w > self.side:
            self.x, self.y, self.row = 0, self.y + self.row, 0
        if self.y + h > self.height:
            raise SystemExit("sheet is too full")
        box = (slice(self.y, self.y + h), slice(self.x, self.x + w))
        self.colour[box] = resize(a[..., :3], w, h)
        self.alpha[box] = resize(a[..., 3:], w, h)
        # Half a texel in, so that neighbours do not show at the edges
        self.at[name] = np.array([(self.x + 1) / self.side, (self.y + 1) / self.height, (w - 2) / self.side, (h - 2) / self.height])
        self.x, self.row = self.x + w, max(self.row, h)
        return self.at[name]


things = Sheet(*stock.SHEET)
things.add("white", np.ones((8, 8, 4), np.float32), 16, 16)
leaves = Sheet(1024, 1024)
ready = {}
names = sorted(p.stem for p in stock.props.FOLDER.glob("*.glb"))


def sheet_key(model, part):
    """Props that share a picture carry a copy each: the same bytes are kept once."""
    texture = part["material"].get("pbrMetallicRoughness", {}).get("baseColorTexture")
    if not texture or stock.rows(part["material"])[2] != "things":
        return None, 0
    # A picture that repeats cannot go on a sheet; its average colour has to do
    if part["uv"].min() < -0.01 or part["uv"].max() > 1.01:
        return None, 0
    image = model["gltf"]["images"][model["gltf"]["textures"][texture["index"]]["source"]]["name"]
    return f"{image}-{hashlib.sha1(props.picture(model, texture)[0]).hexdigest()[:6]}", stock.ROOM.get(image, 128)


order = []
for name in names:
    model = props.read(name)
    for part in model["parts"]:
        key, room = sheet_key(model, part)
        if key:
            order.append((room, key, model, part["material"]["pbrMetallicRoughness"]["baseColorTexture"]))
def dark_gaps(image):
    """Between the parts of a car the picture is plain beige, which shows as pale slivers round the wheels."""
    beige = np.array([165, 161, 158]) / 255
    image[np.abs(image[..., :3] - beige).max(-1) < 0.012, :3] = 0.05
    return image


for room, key, model, texture in sorted(order, key=lambda o: (-o[0], o[1])):
    if key not in things.at:
        a = picture(model, texture, key)
        if key.startswith(("car-colour", "van-colour")):
            a = dark_gaps(a)
        w, h = room, max(16, round(room * a.shape[0] / a.shape[1]))
        things.add(key, a, w, min(h, room))


def add(groups, group, p, n, uv, tint, shine=1.0, paint=False):
    # The shine travels as alpha, which for leaves must stay 1
    g = groups.setdefault(group, dict(p=[], n=[], uv=[], tint=[], shine=[], paint=[]))
    k = len(p)
    for key, value in dict(p=p, n=n, uv=uv, tint=np.ones((k, 3, 3)) * tint, shine=np.full((k, 3), shine), paint=np.full(k, paint)).items():
        g[key].append(value)


def keep_cards(groups, name, model, part, colour, share):
    """Leaves are loose cards of two triangles. Fewer but larger ones look the same from further away."""
    texture = part["material"]["pbrMetallicRoughness"]["baseColorTexture"]
    if "leaves" not in leaves.at:
        leaves.add("leaves", picture(model, texture, "leaves"), 1024, 1024)
        leaves.at["leaves"] = np.array([0, 0, 1, 1])
    corners = part["points"][part["faces"]].reshape(-1, 6, 3)
    uv = part["uv"][part["faces"]].reshape(-1, 6, 2)
    size = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1)
    # Trees need larger cards to stay full; hedges and bushes have a body that already is
    most = 2.2 if name.startswith("tree") else 1.25
    # A hedge has a solid core of a few large faces, which must stay whole
    core_faces = size > 4 * np.median(size)
    lottery = np.random.default_rng(5).random(len(corners))
    chosen = core_faces | (lottery < share)
    grow = np.where(core_faces, 1.0, min(most, share**-0.46))[chosen][:, None, None]
    corners, uv = corners[chosen], uv[chosen]
    middle = corners.mean(1, keepdims=True)
    corners = middle + (corners - middle) * grow
    n = np.zeros((len(corners) * 2, 3, 3))
    add(groups, "leaves", corners.reshape(-1, 3, 3), n, np.stack([uv[..., 0], 1 - uv[..., 1]], -1).reshape(-1, 3, 2), colour)


SPRAYS = ((0.0, 0.5), (0.5, 0.5), (0.0, 0.0))
"""Lower left corners of the three twigs on the sheet of leaves."""


def card(at, up, out, size, spray):
    """One twig as two triangles, growing from `at` along `up` and facing `out`."""
    side = np.cross(up, out)
    side, up = side / np.linalg.norm(side) * size / 2, up / np.linalg.norm(up) * size
    p = [at - side, at + side, at + side + up, at - side + up]
    u, v = SPRAYS[spray]
    t = [(u + 0.01, v + 0.01), (u + 0.49, v + 0.01), (u + 0.49, v + 0.49), (u + 0.01, v + 0.49)]
    order = [0, 1, 2, 0, 2, 3]
    return np.array([p[i] for i in order]).reshape(2, 3, 3), np.array([t[i] for i in order]).reshape(2, 3, 2)


def ivy(cards, seed):
    """Climbs the wall behind it (z = 0): 2.4 m wide, 4 m high, thinning towards the top and sides."""
    r, groups = np.random.default_rng(seed), {}
    while cards:
        x, y = r.normal(0, 0.55), 3.6 * r.uniform(0, 1) ** 1.25
        if abs(x) > 1.25 * (1 - y / 4.4):
            continue
        cards -= 1
        up = np.array([r.normal(0, 0.7), r.uniform(0.2, 1), r.uniform(0.02, 0.25)])
        p, uv = card(np.array([x, y, r.uniform(0.02, 0.09)]), up, np.array([r.normal(0, 0.25), r.normal(0.2, 0.25), 1.0]), r.uniform(0.42, 0.66), r.integers(3))
        add(groups, "leaves", p, np.zeros((2, 3, 3)), uv, 1.0)
    return groups


def largest_pieces(part, count):
    """The trunk and its thickest branches; twigs are hidden in the leaves anyway."""
    faces, group = part["faces"], np.arange(len(part["points"]))
    while True:
        low = group[faces].min(1)
        before = group.copy()
        for k in range(3):
            np.minimum.at(group, faces[:, k], low)
        if (group == before).all():
            break
    piece = group[faces[:, 0]]
    names, sizes = np.unique(piece, return_counts=True)
    return faces[np.isin(piece, names[np.argsort(-sizes)[:count]])]


def pieces(faces, uv):
    """For each face, which connected piece of the picture it is on."""
    _, corner = np.unique(np.round(uv[faces].reshape(-1, 2), 5), axis=0, return_inverse=True)
    corner = corner.reshape(-1, 3)
    group = np.arange(corner.max() + 1)
    while True:
        low = group[corner].min(1)
        before = group.copy()
        for k in range(3):
            np.minimum.at(group, corner[:, k], low)
        if (group == before).all():
            return group[corner[:, 0]]


def picture_again(part, uv, triangles):
    """
    Finds the picture for thinned triangles on the prop as it was. Thinning stretches some of them
    from one piece of the picture to another, which showed as smears and as pale slivers over the wheels.
    """
    points, faces = [Vector(p) for p in part["points"].tolist()], part["faces"]
    piece = pieces(faces, uv)
    trees = {}
    for k in np.unique(piece):
        own = np.flatnonzero(piece == k)
        trees[k] = own, BVHTree.FromPolygons(points, faces[own].tolist())
    whole = BVHTree.FromPolygons(points, faces.tolist())
    # Once for each corner of a piece: triangles side by side then share it, which keeps the file small
    known = {}

    def on_picture(k, corner):
        if (k, corner) not in known:
            own, tree = trees[k]
            at, _, face, _ = tree.find_nearest(Vector(corner))
            a, b, c = faces[own[face]]
            known[k, corner] = barycentric_transform(at, points[a], points[b], points[c], *(Vector((*uv[j].tolist(), 0)) for j in (a, b, c)))[:2]
        return known[k, corner]

    found = []
    for triangle in triangles:
        k = piece[whole.find_nearest(Vector(triangle.mean(0).tolist()))[2]]
        found.append([on_picture(k, tuple(corner)) for corner in triangle.tolist()])
    return np.array(found, np.float32)


"""Where the axles of the parked cars are along them."""
WHEELS = {"parked-car": (1.22, -1.34), "parked-car-b": (1.38, -1.38)}


def dark_box(low, high):
    p = np.array([[(low, high)[i >> k & 1][k] for k in range(3)] for i in range(8)], np.float32)
    f = np.array([(0, 4, 6, 2), (1, 3, 7, 5), (0, 1, 5, 4), (2, 6, 7, 3), (0, 2, 3, 1), (4, 5, 7, 6)])
    corners = p[f[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)]
    n = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    return corners, np.repeat((n / np.linalg.norm(n, axis=1, keepdims=True))[:, None], 3, 1)


for name in names:
    model = props.read(name)
    versions = []
    for share in stock.SHARES.get(name, (1.0,)):
        groups = {}
        for i, part in enumerate(model["parts"]):
            colour, shine, group = stock.rows(part["material"])
            if part["material"]["name"] == "interior":
                continue
            if group == "leaves":
                keep_cards(groups, name, model, part, colour, share)
                continue
            texture = part["material"].get("pbrMetallicRoughness", {}).get("baseColorTexture")
            uv = part["uv"] if part["uv"] is not None else np.zeros((len(part["points"]), 2))
            if group == "things":
                key = sheet_key(model, part)[0]
                box = things.at[key or "white"]
                if texture and not key:
                    a = to_linear(picture(model, texture, f"{name}-{i}")[..., :3])
                    colour = colour * a.mean((0, 1))
            if group == "bark" and share < 1:
                part = dict(part, faces=largest_pieces(part, {0: 60, 1: 9}.get(len(versions), 1)))
            o = blend.mesh("part", part["points"], part["faces"], {"uv": uv[part["faces"]].reshape(-1, 2)})
            o.data.normals_split_custom_set(part["normals"][part["faces"]].reshape(-1, 3).tolist())
            if share < 1:
                bpy.context.view_layer.objects.active = o
                # Corners that only differ in their picture coordinates must move together
                weld = o.modifiers.new("weld", "WELD")
                weld.merge_threshold = 0.0005
                thin = o.modifiers.new("thin", "DECIMATE")
                thin.ratio = share
                bpy.ops.object.modifier_apply(modifier="weld")
                bpy.ops.object.modifier_apply(modifier="thin")
            m = o.data
            m.calc_loop_triangles()
            n = len(m.loop_triangles)
            loops, points = np.empty(n * 3, np.int32), np.empty(len(m.vertices) * 3, np.float32)
            m.loop_triangles.foreach_get("loops", loops)
            m.vertices.foreach_get("co", points)
            corner, uvs, normals = np.empty(len(m.loops), np.int32), np.empty(len(m.loops) * 2, np.float32), np.empty(len(m.loops) * 3, np.float32)
            m.loops.foreach_get("vertex_index", corner)
            m.uv_layers["uv"].data.foreach_get("uv", uvs)
            m.corner_normals.foreach_get("vector", normals)
            uvs = uvs.reshape(-1, 2)[loops]
            if share < 1 and texture and group == "things":
                uvs = picture_again(part, uv, points.reshape(-1, 3)[corner[loops]].reshape(-1, 3, 3)).reshape(-1, 2)
            # Sheets are kept bottom row first, glTF counts v from the top
            if group == "bark":
                uvs = np.stack([uvs[:, 0], 1 - uvs[:, 1]], -1)
            else:
                uvs = np.stack([box[0] + np.clip(uvs[:, 0], 0, 1) * box[2], box[1] + (1 - np.clip(uvs[:, 1], 0, 1)) * box[3]], -1)
            add(groups, group, points.reshape(-1, 3)[corner[loops]].reshape(-1, 3, 3), normals.reshape(-1, 3)[loops].reshape(-1, 3, 3), uvs.reshape(-1, 3, 2),
                (np.ones((n * 3, 3)) * colour).reshape(-1, 3, 3), shine, part["material"]["name"] == "paint")  # fmt: skip
            bpy.data.objects.remove(o)
        if name in WHEELS and len(versions) < 2:
            # Thinned cars leave out what is behind the wheels, and one would look right through under them
            for z in WHEELS[name]:
                add(groups, "things", *dark_box((-0.6, 0.25, z - 0.44), (0.6, 0.74, z + 0.44)), np.full((12, 3, 2), stock.PLAIN), 0.006, 0.0)
        versions.append({k: {a: np.concatenate(b) for a, b in g.items()} for k, g in groups.items()})
    ready[name] = versions
    print(name, [{k: len(g["p"]) for k, g in v.items()} for v in versions])
if leaves.at:
    join = lambda groups: {k: {a: np.concatenate(b) for a, b in g.items()} for k, g in groups.items()}  # noqa: E731
    ready["ivy"] = [join(ivy(n, 4)) for n in (150, 80, 30)]
(core.OUT / "stock.pickle").write_bytes(pickle.dumps(ready))
save(TILES / "things.png", things.colour)
if leaves.at:
    save(TILES / "leaves.png", leaves.colour)
    save(TILES / "leaves-alpha.png", leaves.alpha)
