"""Reads the finished props, or stands in for those that are not there yet."""

import json
import struct

import numpy as np

from .core import OUT, srgb

FOLDER = OUT / "props"
TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
SIZES = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def read(name):
    """The parts of a prop: dicts with `points`, `faces`, `uv`, `material` (the glTF one) in app space, or None."""
    path = FOLDER / f"{name}.glb"
    if not path.exists():
        return None
    data = path.read_bytes()
    length = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + length])
    blob = data[28 + length :]

    def accessor(i):
        a = gltf["accessors"][i]
        view = gltf["bufferViews"][a["bufferView"]]
        kind, n = TYPES[a["componentType"]], SIZES[a["type"]]
        start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        step = view.get("byteStride") or n * kind().nbytes
        raw = np.lib.stride_tricks.as_strided(
            np.frombuffer(blob, np.uint8, offset=start), (a["count"], n * kind().nbytes), (step, 1)
        )
        return np.ascontiguousarray(raw).view(kind).reshape(a["count"], n)

    parts = []
    for node in gltf["nodes"]:
        if "mesh" not in node:
            continue
        if any(k in node for k in ("rotation", "matrix")):
            raise SystemExit(f"{name}: rotated nodes are not handled")
        move, scale = np.array(node.get("translation", [0, 0, 0])), np.array(node.get("scale", [1, 1, 1]))
        for p in gltf["meshes"][node["mesh"]]["primitives"]:
            at = p["attributes"]
            material = gltf["materials"][p["material"]]
            colour = accessor(at["COLOR_0"]) if "COLOR_0" in at else None
            if colour is not None and colour.dtype != np.float32:
                colour = colour / np.iinfo(colour.dtype).max
            parts.append(
                dict(points=accessor(at["POSITION"]) * scale + move, normals=accessor(at["NORMAL"]), uv=accessor(at["TEXCOORD_0"]) if "TEXCOORD_0" in at else None,
                     colour=colour, faces=accessor(p["indices"]).reshape(-1, 3).astype(np.int32), material=material)
            )  # fmt: skip
    return dict(parts=parts, gltf=gltf, blob=blob)


def picture(prop, texture):
    """Bytes of one of a prop's pictures."""
    gltf = prop["gltf"]
    image = gltf["images"][gltf["textures"][texture["index"]]["source"]]
    view = gltf["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    return prop["blob"][start : start + view["byteLength"]], image["mimeType"]


def matrix(p):
    """App-space 4x4 of a placed prop."""
    t = np.radians(p.get("heading", 0))
    c, s = np.cos(t), np.sin(t)
    k = p.get("scale", 1.0)
    size = np.diag([p.get("length", 1.0) * k, p.get("height", 1.0) * k, k])
    m = np.eye(4)
    m[:3, :3] = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]) @ size
    m[:3, 3] = p["x"], p["y"], p["z"]
    return m


def stand_in(name):
    """Something of the right size and colour: (points, faces, colour) lists in app space."""

    def box(x, y, z, colour, base=0.0):
        p = np.array([(a * x / 2, base + b * y, c * z / 2) for c in (-1, 1) for b in (0, 1) for a in (-1, 1)])
        f = np.array([(0, 2, 3), (0, 3, 1), (4, 5, 7), (4, 7, 6), (0, 1, 5), (0, 5, 4), (2, 6, 7), (2, 7, 3), (0, 4, 6), (0, 6, 2), (1, 3, 7), (1, 7, 5)])
        return p, f, srgb(colour)

    def blob_of(r, y, colour, tall=1.0):
        n, m = 14, 9
        p, f = [], []
        for j in range(m + 1):
            for i in range(n):
                a, b = 2 * np.pi * i / n, np.pi * j / m
                k = r * (1 + 0.12 * np.sin(5 * a + 3 * b) + 0.1 * np.cos(7 * b + a))
                p.append((k * np.sin(b) * np.cos(a), y + tall * k * np.cos(b), k * np.sin(b) * np.sin(a)))
        for j in range(m):
            for i in range(n):
                a, b = j * n + i, j * n + (i + 1) % n
                f += [(a, b, b + n), (a, b + n, a + n)]
        return np.array(p), np.array(f), srgb(colour)

    if name.startswith("tree"):
        return [box(0.3, 2.8, 0.3, "#5a4a3a"), blob_of(2.4, 4.4, "#5a7a35", 0.95)]
    if name == "bush":
        return [blob_of(0.5, 0.42, "#4c6b30")]
    return {
        "parked-car": [box(1.72, 0.75, 4.05, "#5b6470", 0.25), box(1.5, 0.6, 2.2, "#22262a", 0.95)],
        "wheelie-bin": [box(0.58, 1.05, 0.72, "#2c3a30")],
        "hedge": [box(1, 1, 0.6, "#3f5a28")],
        "lamp-post": [box(0.12, 6, 0.12, "#6d7275"), box(0.2, 0.12, 0.7, "#6d7275", 5.95)],
        "telegraph-pole": [box(0.25, 8, 0.25, "#5b4632")],
    }.get(name, [box(0.08, 2.4, 0.08, "#8d9195"), box(0.6, 0.6, 0.03, "#d8d8d4", 2.0)])
