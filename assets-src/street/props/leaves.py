"""Renders the leaf atlas every plant shares (.work/shared/leaves.png, 1024 x 1024 with alpha).

Twigs carrying many small leaves cut from the LeafSet024 scans, photographed from above.
    top left      lime-like spray, dense          (tree-a)
    top right     smaller leaves, more open       (tree-b)
    bottom left   privet spray                    (hedge outline, bush)
    bottom right  closed privet surface, repeats  (hedge and bush faces)
"""

import math
import os
import sys

import bpy
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))
import common as C  # noqa: E402
import plants as P  # noqa: E402


def leaf_boxes():
    """(u0, v0, u1, v1) of each scanned leaf, v downwards, the petiole at v1."""
    alpha = C.source('LeafSet024', 'Opacity')[..., 0]
    h, w = alpha.shape
    boxes = []
    for row in range(3):
        for col in range(3):
            y0, x0 = row * h // 3, col * w // 3
            ys, xs = np.nonzero(alpha[y0 : y0 + h // 3, x0 : x0 + w // 3] > 0.5)
            boxes.append(((x0 + xs.min()) / w, (y0 + ys.min()) / h, (x0 + xs.max()) / w, (y0 + ys.max()) / h))
    return boxes


class Sheet:
    def __init__(self, seed):
        self.rng = np.random.default_rng(seed)
        self.v, self.t, self.uv, self.tint, self.kind = [], [], [], [], []

    def quad_grid(self, pts, uv, tint, kind):
        rows, cols = pts.shape[:2]
        base = len(self.v)
        self.v.extend(pts.reshape(-1, 3).tolist())
        flat = uv.reshape(-1, 2)
        for i in range(rows - 1):
            for j in range(cols - 1):
                a, b, c, d = i * cols + j, i * cols + j + 1, (i + 1) * cols + j + 1, (i + 1) * cols + j
                for tri in ((a, b, c), (a, c, d)):
                    self.t.append([base + k for k in tri])
                    self.uv.append([flat[k] for k in tri])
                    self.tint.append(tint)
                    self.kind.append(kind)

    def fit(self, margin):
        """Scales the drawing so that it just fills its cell."""
        v = np.array(self.v)
        low, high = v[:, :2].min(0), v[:, :2].max(0)
        scale = (1 - 2 * margin) / (high - low).max()
        v[:, :2] = 0.5 + (v[:, :2] - (low + high) / 2) * scale
        # the stem end of a spray belongs at the foot of the card
        v[:, 1] += margin - v[:, 1].min()
        self.v = v.tolist()

    def leaf(self, at, angle, length, width, box, tint):
        """A folded, drooping leaf whose petiole sits at `at`, pointing along `angle` in the plane."""
        u0, v0, u1, v1 = box
        fold = self.rng.uniform(0.05, 0.45)
        droop = self.rng.uniform(-0.05, 0.35)
        roll = self.rng.uniform(-0.55, 0.55)
        forward = np.array((math.cos(angle), math.sin(angle), 0))
        side = np.array((math.sin(angle), -math.cos(angle), 0))
        rows, cols = 4, 3
        pts, uv = np.zeros((rows, cols, 3)), np.zeros((rows, cols, 2))
        for i in range(rows):
            s = i / (rows - 1)
            for j in range(cols):
                q = j / (cols - 1) - 0.5
                p = np.array(at) + forward * s * length + side * q * width
                p[2] += abs(q) * width * fold + q * width * roll - droop * length * s * s
                pts[i, j] = p
                uv[i, j] = (u0 + (u1 - u0) * (q + 0.5), v1 + (v0 - v1) * s)
        self.quad_grid(pts, uv, tint, 0)

    def stem(self, points, r0, r1, tint=(0.23, 0.17, 0.09)):
        points = np.array(points, float)
        pts = np.zeros((len(points), 2, 3))
        for i, p in enumerate(points):
            d = points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]
            side = np.array((d[1], -d[0], 0.0))
            side /= max(np.linalg.norm(side), 1e-9)
            r = r0 + (r1 - r0) * i / (len(points) - 1)
            pts[i, 0], pts[i, 1] = p - side * r, p + side * r
        self.quad_grid(pts, np.zeros((len(points), 2, 2)), tint, 1)

    def render(self, out, res, background=None):
        C.reset()
        me = bpy.data.meshes.new('leaves')
        me.from_pydata(self.v, [], self.t)
        layer = me.uv_layers.new(name='UVMap')
        flat = np.array(self.uv, np.float32).reshape(-1, 2)
        flat[:, 1] = 1 - flat[:, 1]
        layer.data.foreach_set('uv', flat.ravel())
        colour = me.color_attributes.new('tint', 'FLOAT_COLOR', 'CORNER')
        values = np.ones((len(self.t) * 3, 4), np.float32)
        values[:, :3] = np.repeat(np.array(self.tint), 3, axis=0)
        colour.data.foreach_set('color', values.ravel())
        for kind, textured in ((0, True), (1, False)):
            m = bpy.data.materials.new(f'm{kind}')
            m.use_nodes = True
            nodes, links = m.node_tree.nodes, m.node_tree.links
            nodes.clear()
            output = nodes.new('ShaderNodeOutputMaterial')
            emit = nodes.new('ShaderNodeEmission')
            tint = nodes.new('ShaderNodeAttribute')
            tint.attribute_name = 'tint'
            if textured:
                def picture(suffix, space):
                    node = nodes.new('ShaderNodeTexImage')
                    node.image = bpy.data.images.load(os.path.join(C.VENDOR, f'LeafSet024/LeafSet024_2K-JPG_{suffix}.jpg'))
                    node.image.colorspace_settings.name = space
                    return node

                col, alpha = picture('Color', 'sRGB'), picture('Opacity', 'Non-Color')
                times = nodes.new('ShaderNodeMix')
                times.data_type, times.blend_type = 'RGBA', 'MULTIPLY'
                times.inputs[0].default_value = 1
                links.new(col.outputs['Color'], times.inputs[6])
                links.new(tint.outputs['Color'], times.inputs[7])
                links.new(times.outputs[2], emit.inputs['Color'])
                clear = nodes.new('ShaderNodeBsdfTransparent')
                mixer = nodes.new('ShaderNodeMixShader')
                links.new(alpha.outputs['Color'], mixer.inputs[0])
                links.new(clear.outputs[0], mixer.inputs[1])
                links.new(emit.outputs[0], mixer.inputs[2])
                links.new(mixer.outputs[0], output.inputs['Surface'])
            else:
                links.new(tint.outputs['Color'], emit.inputs['Color'])
                links.new(emit.outputs[0], output.inputs['Surface'])
            me.materials.append(m)
        for p, kind in zip(me.polygons, self.kind):
            p.material_index = kind
        ob = bpy.data.objects.new('leaves', me)
        bpy.context.scene.collection.objects.link(ob)
        s = bpy.context.scene
        C.cycles(24)
        s.cycles.transparent_max_bounces = 64
        s.render.film_transparent = True
        s.view_settings.view_transform = 'Standard'
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
        s.collection.objects.link(cam)
        s.camera = cam
        cam.data.type = 'ORTHO'
        cam.data.ortho_scale = 1.0
        cam.location = (0.5, 0.5, 5)
        s.render.resolution_x = s.render.resolution_y = res
        s.render.filepath = out
        bpy.ops.render.render(write_still=True)
        return C.read_image(out)


def leaf_tint(rng, depth, base):
    """A little darker the deeper a leaf hangs, and no two quite alike."""
    light = (0.74 + 0.34 * depth) * rng.uniform(0.92, 1.08)
    warm = rng.uniform(-1, 1)
    return tuple(np.array(base) * light * np.array((1 + 0.06 * warm, 1 + 0.015 * warm, 1 - 0.05 * warm)))


def spray(seed, boxes, length, slim, base, sides, twiglets, per):
    """One bough seen from above: side twigs, twiglets on those, small leaves on the twiglets.

    The gaps between twiglets are what keep the outline fine and broken from far off.
    """
    s = Sheet(seed)
    rng = s.rng

    def heading(angle):
        return np.array((math.cos(angle), math.sin(angle), 0.0))

    def leaf(at, angle):
        stalk = at + heading(angle) * length * 0.25
        stalk[2] = rng.uniform(-0.06, 0.06)
        s.stem([at, stalk], 0.0011, 0.0008, (0.14, 0.17, 0.06))
        size = length * rng.uniform(0.75, 1.15)
        s.leaf(stalk, angle, size, size * slim * rng.uniform(0.85, 1.1), boxes[rng.integers(len(boxes))], leaf_tint(rng, (stalk[2] + 0.06) / 0.12, base))

    spine = [np.array((0.5 + 0.03 * math.sin(3.1 * t + 0.5), 0.04 + 0.78 * t, 0.0)) for t in np.linspace(0, 1, 12)]
    s.stem(spine, 0.006, 0.0012)
    for k in range(sides):
        t = 0.06 + 0.86 * k / sides
        side = 1 if k % 2 else -1
        angle = math.pi / 2 - side * rng.uniform(0.75, 1.35)
        reach = (0.42 - 0.2 * t) * rng.uniform(0.8, 1.1)
        path = [spine[int(t * 11)]]
        for j in range(1, 6):
            path.append(path[-1] + heading(angle + side * 0.08 * j) * reach / 5)
        s.stem(path, 0.0028, 0.001)
        for j in range(twiglets):
            f = 0.22 + 0.74 * (j + rng.uniform(0, 0.5)) / twiglets
            i = min(int(f * 5), 4)
            p = path[i] + (path[i + 1] - path[i]) * (f * 5 - i)
            a = angle + side * 0.08 * i + (1 if j % 2 else -1) * rng.uniform(0.6, 1.2)
            end = p + heading(a) * rng.uniform(0.6, 1.3) * length
            s.stem([p, end], 0.0014, 0.0008)
            for q in range(per):
                if q == 0:
                    leaf(end, a + rng.uniform(-0.3, 0.3))
                else:
                    at = p + (end - p) * rng.uniform(0.3, 0.9)
                    leaf(at, a + (1 if q % 2 else -1) * rng.uniform(0.6, 1.4))
        leaf(path[-1], angle + side * 0.4)
    for a in (0.4, 1.57, 2.7):
        leaf(spine[-1], a)
    s.fit(0.015)
    return s


def surface(seed, boxes, base):
    """Privet grown close: small leaves everywhere, wrapping round the edges so the tile repeats."""
    s = Sheet(seed)
    rng = s.rng
    s.quad_grid(
        np.array([[(-0.2, -0.2, -0.3), (1.2, -0.2, -0.3)], [(-0.2, 1.2, -0.3), (1.2, 1.2, -0.3)]], float),
        np.zeros((2, 2, 2)), (0.035, 0.055, 0.025), 1,
    )  # fmt: skip
    n = 3400
    depths = np.sort(rng.random(n) ** 0.75)
    for i in range(n):
        x, y = rng.random(2)
        angle = math.pi / 2 + rng.uniform(-2.0, 2.0)
        size = rng.uniform(0.048, 0.068)
        box = boxes[rng.integers(len(boxes))]
        tint = leaf_tint(rng, depths[i] ** 2 * 1.9 - 0.7, base)
        state = rng.bit_generator.state
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                px, py = x + dx, y + dy
                if -0.08 < px < 1.08 and -0.08 < py < 1.08:
                    rng.bit_generator.state = state  # the copies must be the same leaf
                    s.leaf((px, py, -0.15 + 0.2 * depths[i]), angle, size, size * 0.6, box, tint)
    return s


def finish(a, opaque=False):
    """A calm, greyish British green; crisp alpha, and leaf colour run out under the clear texels."""
    a = C.shrink(a, 512)
    alpha = a[..., 3]
    colour = a[..., :3].copy()
    luma = colour @ np.array((0.3, 0.6, 0.1))
    colour = (colour * 0.7 + luma[..., None] * 0.3) * np.array((0.92, 0.92, 1.0))
    if opaque:
        return np.concatenate([colour, np.ones_like(colour[..., :1])], -1)
    solid = alpha > 0.55
    colour = C.dilate(colour, solid, 24)
    alpha = C.smooth(0.15, 0.65, alpha)
    return np.concatenate([colour, alpha[..., None]], -1)


def coverage(cell, cutoff):
    """How much of a cell passes the alpha test at each mipmap: crowns thin out if this falls."""
    a = cell[..., 3]
    out = []
    for level in range(7):
        out.append(f'{(a > cutoff).mean():.2f}')
        a = C.shrink(a[..., None], a.shape[0] // 2)[..., 0]
    return ' '.join(out)


def build():
    C.reset()
    boxes = leaf_boxes()
    render = lambda sheet: sheet.render(C.work('shared', 'cell.png'), 1024)
    cells = [
        finish(render(spray(3, boxes, 0.082, 0.74, (0.95, 0.98, 0.86), 13, 4, 3))),
        finish(render(spray(11, boxes, 0.074, 0.66, (1.02, 1.04, 0.86), 13, 4, 3))),
        finish(render(spray(5, boxes, 0.104, 0.55, (0.68, 0.79, 0.64), 11, 4, 3))),
        finish(render(surface(8, boxes, (0.68, 0.8, 0.62))), opaque=True),
    ]
    for name, cell in zip(('lime', 'birch', 'privet'), cells):
        print(f'NOTE {name} cover by mipmap at {P.CUTOFF}: {coverage(cell, P.CUTOFF)}', file=sys.stderr)
    atlas = np.concatenate([np.concatenate(cells[:2], 1), np.concatenate(cells[2:], 1)], 0)
    C.write_png(C.work('shared', 'leaves.png'), atlas)


if __name__ == '__main__':
    build()
