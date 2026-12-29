"""Reads the finished props."""

import json
import struct

import numpy as np

from .core import OUT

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
