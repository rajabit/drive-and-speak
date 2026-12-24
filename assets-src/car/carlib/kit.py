"""Modelling with distance fields.

Every smooth shape on the car is a function that is negative inside and positive outside. It is
meshed with surface nets, moved exactly onto the surface, thinned, and given the function's own
gradient as normals, so reflections stay clean however few triangles are left.
"""

import math

import bmesh
import bpy
import numpy as np

# ---------------------------------------------------------------- fields


def smax(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + h * h * k * 0.25


def smin(a, b, k):
    return -smax(-a, -b, k)


def smooth_all(join, k, *fields):
    out = fields[0]
    for f in fields[1:]:
        out = join(out, f, k)
    return out


def ramp(x, a, b):
    """0 below a, 1 above b, smooth between. a may be above b."""
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(x, centre, width):
    return np.exp(-(((x - centre) / width) ** 2))


def softplus(x, k):
    """max(x, 0) with its corner rounded over about k."""
    return 0.5 * (x + np.sqrt(x * x + k * k))


class Curve:
    """Smooth (natural cubic) curve through points; straight beyond the ends."""

    def __init__(self, *points):
        self.x = np.array([p[0] for p in points], float)
        self.y = np.array([p[1] for p in points], float)
        n = len(points)
        h = np.diff(self.x)
        a = np.eye(n)
        r = np.zeros(n)
        for i in range(1, n - 1):
            a[i, i - 1 : i + 2] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
            r[i] = 6 * ((self.y[i + 1] - self.y[i]) / h[i] - (self.y[i] - self.y[i - 1]) / h[i - 1])
        self.m = np.linalg.solve(a, r)
        self.h = h

    def __call__(self, v):
        v = np.asarray(v, float)
        x, y, m, h = self.x, self.y, self.m, self.h
        c = np.clip(v, x[0], x[-1])
        i = np.clip(np.searchsorted(x, c) - 1, 0, len(h) - 1)
        a, b = (x[i + 1] - c) / h[i], (c - x[i]) / h[i]
        out = a * y[i] + b * y[i + 1]
        out = out + ((a**3 - a) * m[i] + (b**3 - b) * m[i + 1]) * h[i] ** 2 / 6
        start = (y[1] - y[0]) / h[0] - h[0] * m[1] / 6
        end = (y[-1] - y[-2]) / h[-1] + h[-1] * m[-2] / 6
        return out + np.minimum(v - x[0], 0) * start + np.maximum(v - x[-1], 0) * end


def length(*v):
    return np.sqrt(sum(c * c for c in v))


def rbox(x, y, z, size, r):
    """Box of full `size` round the origin, edges rounded by r."""
    qx, qy, qz = (np.abs(c) - s / 2 + r for c, s in zip((x, y, z), size))
    outside = length(np.maximum(qx, 0), np.maximum(qy, 0), np.maximum(qz, 0))
    return outside + np.minimum(np.maximum(qx, np.maximum(qy, qz)), 0) - r


def rect(x, y, w, h, r):
    qx, qy = np.abs(x) - w / 2 + r, np.abs(y) - h / 2 + r
    return length(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def capsule(x, y, z, a, b, r):
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / (d @ d), 0, 1)
    return length(x - a[0] - t * d[0], y - a[1] - t * d[1], z - a[2] - t * d[2]) - r


def disc(u, v, w, r, half, edge=0.002):
    """Cylinder of radius r along w."""
    qx, qy = length(u, v) - r + edge, np.abs(w) - half + edge
    return length(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - edge


def polygon(points, r=0.0):
    """Signed distance to a closed 2D polygon, its corners rounded by r (the outline shrinks first)."""
    pts = np.array(points, float)
    if r:
        pts = inset(pts, r)
    ends = np.roll(pts, -1, axis=0)

    def f(u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        best = np.full(u.shape, 1e9)
        inside = np.zeros(u.shape, bool)
        for (ax, ay), (bx, by) in zip(pts, ends):
            ex, ey = bx - ax, by - ay
            wx, wy = u - ax, v - ay
            t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1)
            best = np.minimum(best, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
            if ay != by:
                inside ^= ((ay > v) != (by > v)) & (u < ex * (v - ay) / ey + ax)
        return np.where(inside, -1, 1) * np.sqrt(best) - r

    return f


def inset(pts, r):
    area = 0.5 * np.sum(pts[:, 0] * np.roll(pts[:, 1], -1) - np.roll(pts[:, 0], -1) * pts[:, 1])
    sign = 1 if area > 0 else -1
    before, after = pts - np.roll(pts, 1, 0), np.roll(pts, -1, 0) - pts
    unit = lambda e: e / np.linalg.norm(e, axis=1)[:, None]
    n1, n2 = (sign * np.stack([-e[:, 1], e[:, 0]], 1) for e in (unit(before), unit(after)))
    mid = n1 + n2
    return pts + mid * (r / np.maximum(0.25, 0.5 * np.sum(mid * mid, 1)))[:, None]


# ---------------------------------------------------------------- meshing


class Tri:
    """Bare triangle mesh: verts (n,3), tris (m,3)."""

    def __init__(self, v, t):
        self.v, self.t = v, t

    def tidy(self):
        used, back = np.unique(self.t, return_inverse=True)
        return Tri(self.v[used], back.reshape(-1, 3))


def grad(f, p, h=2e-4):
    g = np.empty_like(p)
    for a in range(3):
        d = np.zeros(3)
        d[a] = h
        q, r = p + d, p - d
        g[:, a] = (f(q[:, 0], q[:, 1], q[:, 2]) - f(r[:, 0], r[:, 1], r[:, 2])) / (2 * h)
    return g


def normals(f, p, h=4e-4):
    g = grad(f, p, h)
    return g / np.maximum(np.linalg.norm(g, axis=1), 1e-9)[:, None]


def project(f, p, steps=5, limit=0.01):
    p = p.copy()
    for _ in range(steps):
        g = grad(f, p)
        d = (f(p[:, 0], p[:, 1], p[:, 2]) / np.maximum((g * g).sum(1), 1e-6))[:, None] * g
        size = np.linalg.norm(d, axis=1)[:, None]
        p -= d * np.minimum(1, limit / np.maximum(size, 1e-12))
    return p


def nets(f, low, high, cell):
    """Surface nets of f = 0 inside the box low..high."""
    low, high = np.array(low, float), np.array(high, float)
    n = np.ceil((high - low) / cell).astype(int) + 1
    axes = [low[a] + cell * np.arange(n[a]) for a in range(3)]
    value = np.empty(tuple(n), np.float32)
    for i in range(0, n[0], 24):  # in slabs, to keep memory small
        x, y, z = np.meshgrid(axes[0][i : i + 24], axes[1], axes[2], indexing='ij')
        value[i : i + 24] = f(x, y, z)
    neg = value < 0
    total = np.zeros(tuple(n - 1) + (3,), np.float32)
    count = np.zeros(tuple(n - 1), np.int16)
    corner = lambda a, o: a[tuple(slice(k, a.shape[i] - 1 + k) for i, k in enumerate(o))]
    for axis in range(3):
        for u in (0, 1):
            for w in (0, 1):
                o = [u, w]
                o.insert(axis, 0)
                e = list(o)
                e[axis] = 1
                a, b = corner(value, o), corner(value, e)
                cross = corner(neg, o) != corner(neg, e)
                t = np.where(cross, a / np.where(cross, a - b, 1), 0)
                for c in range(3):
                    total[..., c] += np.where(cross, t if c == axis else o[c], 0)
                count += cross
    has = count > 0
    index = np.full(has.shape, -1, np.int64)
    index[has] = np.arange(has.sum())
    cells = np.argwhere(has)
    verts = low + cell * (cells + total[has] / count[has][:, None])
    quads = []
    for axis in range(3):
        b, c = [(1, 2), (2, 0), (0, 1)][axis]
        lo, hi = [slice(None)] * 3, [slice(None)] * 3
        lo[axis], hi[axis] = slice(0, -1), slice(1, None)
        flip = neg[tuple(lo)] != neg[tuple(hi)]
        at = np.argwhere(flip)
        keep = np.all([(at[:, d] > 0) & (at[:, d] < n[d] - 1) for d in (b, c)], axis=0)
        at = at[keep]
        out = neg[tuple(lo)][tuple(at.T)]
        q = []
        for db, dc in ((1, 1), (0, 1), (0, 0), (1, 0)):
            p = at.copy()
            p[:, b] -= db
            p[:, c] -= dc
            q.append(index[tuple(p.T)])
        q = np.stack(q, 1)
        q[~out] = q[~out][:, ::-1]
        quads.append(q)
    quads = np.concatenate(quads)
    # split along the shorter diagonal
    d1 = np.linalg.norm(verts[quads[:, 0]] - verts[quads[:, 2]], axis=1)
    d2 = np.linalg.norm(verts[quads[:, 1]] - verts[quads[:, 3]], axis=1)
    a, b, c, d = quads.T
    first = np.where((d1 <= d2)[:, None], np.stack([a, b, c], 1), np.stack([a, b, d], 1))
    second = np.where((d1 <= d2)[:, None], np.stack([a, c, d], 1), np.stack([b, c, d], 1))
    return Tri(verts, np.concatenate([first, second]))


def clip(mesh, field, keep_below, surface=None):
    """The part of mesh where field < keep_below, cut exactly along the line."""
    v, t = mesh.v, mesh.t
    val = lambda p: field(p[:, 0], p[:, 1], p[:, 2]) - keep_below
    d = val(v)
    d[np.abs(d) < 1e-6] = -1e-6
    neg = d < 0
    k = neg[t].sum(1)
    whole = t[k == 3]
    mixed = t[(k == 1) | (k == 2)]
    if not len(mixed):
        return Tri(v, whole).tidy()
    # rotate so the odd one out comes first
    odd = np.where(neg[mixed].sum(1) == 1, 1, 0)[:, None] == neg[mixed]
    s = np.argmax(odd, 1)
    r = np.arange(len(mixed))
    a, b, c = mixed[r, s], mixed[r, (s + 1) % 3], mixed[r, (s + 2) % 3]
    edges = np.concatenate([np.stack([a, b], 1), np.stack([a, c], 1)])
    key, back = np.unique(np.sort(edges, 1), axis=0, return_inverse=True)
    back = back.reshape(-1)
    p, q = v[key[:, 0]], v[key[:, 1]]
    dp, dq = d[key[:, 0]], d[key[:, 1]]
    lo, hi = np.zeros(len(key)), np.ones(len(key))
    s_lo = dp < 0
    for _ in range(14):
        m = 0.5 * (lo + hi)
        same = (val(p + (q - p) * m[:, None]) < 0) == s_lo
        lo, hi = np.where(same, m, lo), np.where(same, hi, m)
    cut = p + (q - p) * (0.5 * (lo + hi))[:, None]
    if surface is not None:
        cut = project(surface, cut, 2)
    base = len(v)
    ab, ac = base + back[: len(a)], base + back[len(a) :]
    one = neg[a]
    tris = [
        whole,
        np.stack([a, ab, ac], 1)[one],
        np.stack([ab, b, c], 1)[~one],
        np.stack([ab, c, ac], 1)[~one],
    ]
    return Tri(np.concatenate([v, cut]), np.concatenate(tris)).tidy()


def to_bmesh(mesh, weld=2e-5):
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in mesh.v]
    for t in mesh.t:
        if len(set(t)) == 3:
            try:
                bm.faces.new([vs[i] for i in t])
            except ValueError:
                pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld)
    bmesh.ops.dissolve_degenerate(bm, dist=weld, edges=bm.edges)
    loose = [x for x in bm.verts if not x.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    return bm


def from_bmesh(bm):
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.index_update()
    v = np.array([x.co[:] for x in bm.verts]).reshape(-1, 3)
    t = np.array([[x.index for x in f.verts] for f in bm.faces], int).reshape(-1, 3)
    return Tri(v, t)


def thin(mesh, target):
    """Quadric decimation to about `target` triangles; outlines keep their shape."""
    bm = to_bmesh(mesh)
    if len(bm.faces) <= target:
        out = from_bmesh(bm)
        bm.free()
        return out
    me = bpy.data.meshes.new('thin')
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('thin', me)
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new('d', 'DECIMATE')
    mod.ratio = target / len(me.polygons)
    done = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    done.calc_loop_triangles()
    v = np.empty(len(done.vertices) * 3)
    done.vertices.foreach_get('co', v)
    t = np.empty(len(done.loop_triangles) * 3, np.int64)
    done.loop_triangles.foreach_get('vertices', t)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return Tri(v.reshape(-1, 3), t.reshape(-1, 3)).tidy()


def rim(mesh):
    """Boundary edges, directed as their triangle runs."""
    e = np.concatenate([mesh.t[:, [0, 1]], mesh.t[:, [1, 2]], mesh.t[:, [2, 0]]])
    _, first, count = np.unique(np.sort(e, 1), axis=0, return_index=True, return_counts=True)
    return e[first[count == 1]]


def fold(mesh, n, depth, r=0.0025, steps=2, direction=None):
    """Rolls the edge of a panel inwards, as pressed steel is. `depth`: metres, or a function of
    the edge points. `direction`: run the flange along this instead of the surface normal."""
    e = rim(mesh)
    if not len(e):
        return mesh, n
    v = mesh.v
    side = np.zeros_like(v)
    run = v[e[:, 1]] - v[e[:, 0]]
    out = np.cross(run, 0.5 * (n[e[:, 0]] + n[e[:, 1]]))
    out /= np.maximum(np.linalg.norm(out, axis=1), 1e-12)[:, None]
    np.add.at(side, e[:, 0], out)
    np.add.at(side, e[:, 1], out)
    ids = np.unique(e)
    t = side[ids]
    nn = n[ids]
    t -= (t * nn).sum(1)[:, None] * nn
    t /= np.maximum(np.linalg.norm(t, axis=1), 1e-9)[:, None]
    deep = depth(v[ids]) if callable(depth) else np.full(len(ids), depth)
    local = np.full(len(v), -1)
    local[ids] = np.arange(len(ids))
    a, b = local[e[:, 0]], local[e[:, 1]]
    rings, ring_n = [v[ids]], [nn]
    for k in range(1, steps + 1):
        th = 0.5 * math.pi * k / steps
        rings.append(v[ids] + t * r * math.sin(th) - nn * r * (1 - math.cos(th)))
        ring_n.append(nn * math.cos(th) + t * math.sin(th))
    down = -nn if direction is None else np.broadcast_to(np.array(direction, float), nn.shape)
    rings.append(rings[-1] + down * deep[:, None])
    ring_n.append(t)
    verts, norms, tris = [v], [n], [mesh.t]
    base, m = len(v), len(ids)
    for k in range(len(rings)):
        verts.append(rings[k])
        norms.append(ring_n[k])
        if k:
            i, j = base + (k - 1) * m, base + k * m
            tris += [np.stack([i + b, i + a, j + a], 1), np.stack([i + b, j + a, j + b], 1)]
    return Tri(np.concatenate(verts), np.concatenate(tris)), np.concatenate(norms)


def gap_shade(count, total, rings):
    """Vertex colours that run to black down the folded edge `fold` added: a panel gap is dark
    whatever the light, and a baked texture is too coarse to say so."""
    c = np.ones((total, 4))
    added = total - count
    if added:
        m = added // rings
        for k, tone in enumerate(np.linspace(1, 0.12, rings - 1)):
            c[count + k * m : count + (k + 1) * m, :3] = tone
        c[total - m :, :3] = 0.02
    return c


# ---------------------------------------------------------------- objects

WHITE = (1, 1, 1, 1)
# how often a tiling texture repeats per metre
REPEATS = {'plastic': 11.0, 'fabric': 11.0, 'felt': 9.0, 'cast': 5.0, 'paint': 14.0}


def obj(name, mesh, n=None, mat='atlas', uv=None, colour=WHITE, col=None):
    """Blender object from a Tri. `uv`: function of (verts, normals per corner) or (n,2) per vertex.
    `col`: optional per-vertex RGBA."""
    mesh = mesh if n is not None else mesh.tidy()
    me = bpy.data.meshes.new(name)
    me.from_pydata(mesh.v.tolist(), [], mesh.t.tolist())
    me.materials.append(material(mat))
    for f in me.polygons:
        f.use_smooth = True
    corners = np.empty(len(me.loops), np.int64)
    me.loops.foreach_get('vertex_index', corners)
    layer = me.uv_layers.new(name='UVMap')
    if uv is None:
        uv = box_uv(REPEATS.get(mat, 1.0))
    if callable(uv):
        fn = np.cross(
            mesh.v[mesh.t[:, 1]] - mesh.v[mesh.t[:, 0]], mesh.v[mesh.t[:, 2]] - mesh.v[mesh.t[:, 0]]
        )
        uvs = uv(mesh.v[corners], np.repeat(fn, 3, 0))
    else:
        uvs = np.asarray(uv)[corners]
    layer.data.foreach_set('uv', np.asarray(uvs, np.float32).ravel())
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    values = np.asarray(col)[corners] if col is not None else np.tile(colour, (len(corners), 1))
    ca.data.foreach_set('color', np.asarray(values, np.float32).ravel())
    if n is not None:
        me.normals_split_custom_set_from_vertices(n.tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def material(name):
    found = bpy.data.materials.get(name)
    if not found:
        found = bpy.data.materials.new(name)
        found.use_nodes = True
        found.use_backface_culling = False
    return found


def box_uv(scale):
    """Projects from the axis each triangle faces most; `scale` repeats per metre."""

    def f(v, fn):
        axis = np.argmax(np.abs(fn), 1)
        u = np.where(axis == 0, v[:, 1], v[:, 0])
        w = np.where(axis == 2, v[:, 1], v[:, 2])
        return np.stack([u, w], 1) * scale

    return f


def solid(name, f, low, high, cell, target, mat='atlas', uv=None, colour=WHITE, col=None, only=None):
    """Meshes a distance field into an object. `only`: a second field; what lies outside it is cut
    away, for shapes whose back is never seen."""
    mesh = nets(f, low, high, cell)
    mesh.v = project(f, mesh.v, 4, cell)
    if only is not None:
        mesh = clip(mesh, only, 0, f)
    mesh = thin(mesh, target)
    mesh.v = project(f, mesh.v, 2, cell * 0.5)
    n = normals(f, mesh.v, min(4e-4, cell * 0.2))
    c = col(mesh.v) if callable(col) else col
    return obj(name, mesh, n, mat, uv, colour, c)


def bm_obj(name, bm, mat='atlas', uv=None, colour=WHITE, angle=35):
    """Object from a bmesh, smooth except across edges sharper than `angle` degrees."""
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    limit = math.radians(angle)
    sharp = [e for e in bm.edges if len(e.link_faces) != 2 or e.calc_face_angle(0) > limit]
    bmesh.ops.split_edges(bm, edges=sharp)
    bm.normal_update()
    bm.verts.index_update()
    n = np.array([v.normal[:] for v in bm.verts]).reshape(-1, 3)
    mesh = from_bmesh(bm)
    bm.free()
    return obj(name, mesh, n, mat, uv, colour)


def box(name, at, size, bevel=0.002, mat='atlas', uv=None, colour=WHITE, turn=None, segments=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(
            bm, geom=bm.edges[:], offset=bevel, segments=segments, affect='EDGES', profile=0.5
        )
    ob = bm_obj(name, bm, mat, uv, colour, 60 if bevel else 20)
    return place(ob, at, turn)


def place(ob, at, turn=None):
    """Moves (and turns, degrees XYZ) the mesh itself; the origin stays at the world's."""
    from mathutils import Euler, Matrix

    m = Matrix.Translation(at)
    if turn is not None:
        m = m @ Euler([math.radians(a) for a in turn]).to_matrix().to_4x4()
    ob.data.transform(m)
    return ob


def lathe(name, profile, steps=32, mat='atlas', uv=None, colour=WHITE, axis='X', at=(0, 0, 0), angle=35):
    """Turns (along, radius) points about an axis."""
    bm = bmesh.new()
    rings = []
    for along, r in profile:
        if r < 1e-6:
            rings.append([bm.verts.new((along, 0, 0))])
            continue
        th = [2 * math.pi * k / steps for k in range(steps)]
        rings.append([bm.verts.new((along, r * math.cos(a), r * math.sin(a))) for a in th])
    for a, b in zip(rings, rings[1:]):
        for k in range(steps):
            j = (k + 1) % steps
            if len(a) == 1 and len(b) == 1:
                break
            if len(a) == 1:
                bm.faces.new((a[0], b[k], b[j]))
            elif len(b) == 1:
                bm.faces.new((a[k], b[0], a[j]))
            else:
                bm.faces.new((a[k], b[k], b[j], a[j]))
    if axis == 'Y':
        bmesh.ops.transform(bm, matrix=_rot('Z', 90), verts=bm.verts)
    if axis == 'Z':
        bmesh.ops.transform(bm, matrix=_rot('Y', -90), verts=bm.verts)
    ob = bm_obj(name, bm, mat, uv, colour, angle)
    return place(ob, at)


def _rot(axis, degrees):
    from mathutils import Matrix

    return Matrix.Rotation(math.radians(degrees), 4, axis)


def smooth_path(points, per=8):
    """Catmull-Rom through points."""
    p = np.array(points, float)
    if len(p) < 3:
        return p
    q = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    out = []
    for i in range(1, len(q) - 2):
        for t in np.arange(per) / per:
            a, b, c, d = q[i - 1 : i + 3]
            out.append(
                0.5
                * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3)
            )
    return np.array(out + [p[-1]])


def smooth_loop(points, per=5, corner=50):
    """Rounds a closed outline through its points; corners sharper than `corner` degrees stay."""
    p = np.array(points, float)
    n = len(p)
    out = []
    unit = lambda v: v / np.linalg.norm(v)
    turn = [
        math.degrees(math.acos(np.clip(unit(p[i] - p[i - 1]) @ unit(p[(i + 1) % n] - p[i]), -1, 1)))
        for i in range(n)
    ]
    for i in range(n):
        b, c = p[i], p[(i + 1) % n]
        a = 2 * b - c if turn[i] > corner else p[i - 1]
        d = 2 * c - b if turn[(i + 1) % n] > corner else p[(i + 2) % n]
        for t in np.arange(per) / per:
            out.append(
                0.5
                * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3)
            )
    return np.array(out)


def tube(name, points, r, sides=8, mat='atlas', uv=None, colour=WHITE, per=6, flat=None, caps=True, oval=None):
    """Sweeps a circle (or, with `flat`=(width, thickness, up), a ribbon) along a smooth path."""
    path = smooth_path(points, per)
    tang = np.gradient(path, axis=0)
    tang /= np.linalg.norm(tang, axis=1)[:, None]
    # flat=(width, thickness, up): ribbon. oval=(wide, thick, up): round section scaled by both.
    fixed = flat or oval
    up = np.array(fixed[2] if fixed else (0.13, 0.31, 0.94), float)
    bm = bmesh.new()
    rings = []
    radius = r if callable(r) else (lambda t: r)
    for i, (p, t) in enumerate(zip(path, tang)):
        side = np.cross(up, t)
        side /= max(np.linalg.norm(side), 1e-6)
        top = np.cross(t, side)
        if not fixed:
            up = top  # carry the frame along so the tube does not twist
        ring = []
        if flat:
            w, h = flat[0] / 2, flat[1] / 2
            corners = [(-w, -h), (w, -h), (w, h), (-w, h)]
        else:
            k = radius(i / (len(path) - 1))
            corners = [
                (k * math.cos(2 * math.pi * j / sides), k * math.sin(2 * math.pi * j / sides))
                for j in range(sides)
            ]
            if oval:
                corners = [(a * oval[0], b * oval[1]) for a, b in corners]
        for a, b in corners:
            ring.append(bm.verts.new(p + side * a + top * b))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(len(a)):
            j = (k + 1) % len(a)
            bm.faces.new((a[k], a[j], b[j], b[k]))
    if caps:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    return bm_obj(name, bm, mat, uv, colour, 50)


def plate(name, at, w, h, uv_rect, u=(1, 0, 0), v=(0, 0, 1), mat='atlas', grid=1, shape=None):
    """Flat w x h card facing u x v, showing uv_rect = (u0, v0, u1, v1). `shape` bends it: maps
    points to points."""
    u, v, at = np.array(u, float), np.array(v, float), np.array(at, float)
    s = np.linspace(-0.5, 0.5, grid + 1)
    a, b = np.meshgrid(s, s, indexing='ij')
    pts = at + a.reshape(-1, 1) * w * u + b.reshape(-1, 1) * h * v
    if shape:
        pts = shape(pts)
    k = grid + 1
    q = [(i * k + j, (i + 1) * k + j, (i + 1) * k + j + 1, i * k + j + 1) for i in range(grid) for j in range(grid)]
    tris = np.array([t for a0, b0, c0, d0 in q for t in ((a0, b0, c0), (a0, c0, d0))])
    x0, y0, x1, y1 = uv_rect
    uvs = np.stack([x0 + (a.ravel() + 0.5) * (x1 - x0), y0 + (b.ravel() + 0.5) * (y1 - y0)], 1)
    n = np.tile(np.cross(u, v), (len(pts), 1))
    return obj(name, Tri(pts, tris), n, mat, uvs)


def join(name, *obs):
    """One object from several; materials merge by name."""
    obs = [o for o in obs if o is not None]
    if len(obs) > 1:
        with bpy.context.temp_override(
            active_object=obs[0], object=obs[0], selected_objects=obs, selected_editable_objects=obs
        ):
            bpy.ops.object.join()
    obs[0].name = name
    obs[0].data.name = name
    return obs[0]


def empty(name, at=(0, 0, 0)):
    ob = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = at
    return ob


def hinge(ob, at):
    """Moves the origin to `at` without moving the mesh."""
    from mathutils import Matrix, Vector

    at = Vector(at)
    ob.data.transform(Matrix.Translation(-at))
    ob.location = at
    return ob


def parent(child, to):
    """Parents while keeping the child where it is (origins are unrotated here)."""
    bpy.context.view_layer.update()
    m = child.matrix_world.copy()
    child.parent = to
    child.matrix_parent_inverse.identity()
    child.matrix_basis = to.matrix_world.inverted() @ m
    return child


def recolour(ob, colour):
    n = len(ob.data.loops)
    ob.data.color_attributes['Col'].data.foreach_set('color', np.tile(np.float32(colour), n))
    return ob
