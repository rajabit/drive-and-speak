"""
The props as this street uses them: lighter copies for further away, all pictures of solid things on
one sheet and all leaves on another, so that a stretch of road draws its props in two or three calls.
"""

import pickle

import numpy as np

from . import props
from .core import CROSS_Z, OUT, srgb

SHEET = (1024, 1280)
"""Where on the sheet it is plain white."""
PLAIN = (8 / 1024, 8 / 1280)
"""Side of each picture on the sheet. Everything not named gets 128."""
ROOM = {"car-colour": 512, "van-colour": 512, "signs": 512, "wheel-colour": 256, "signal": 256}
"""
How much is kept of each prop close by, a little further away, and far off. The last, sometimes a
fourth, is for the light copies of a whole place seen from the next one. The traffic light is whole
until then: the app draws the lit lenses where the dark ones are, and thinning would move them.
"""
SHARES = {"parked-car": (0.4, 0.15, 0.07), "parked-car-b": (0.4, 0.15, 0.07), "tree-a": (0.55, 0.24, 0.065, 0.04), "tree-b": (0.55, 0.24, 0.065, 0.04),
          "bush": (0.25, 0.04, 0.025), "hedge": (0.25, 0.045, 0.02, 0.003),
          "lamp-post": (0.55, 0.25, 0.1), "telegraph-pole": (0.6, 0.25, 0.1), "wheelie-bin": (0.35, 0.13, 0.07), "gate": (0.2, 0.13, 0.08),
          "post-box": (0.35, 0.2, 0.1),
          "traffic-light": (1, 1, 1, 0.25), "sign-give-way": (1, 1, 1, 0.3), "sign-roundabout": (1, 1, 1, 0.3), "sign-20-zone": (1, 1, 1, 0.3)}  # fmt: skip


def load():
    return pickle.loads((OUT / "stock.pickle").read_bytes())


def rows(material):
    """What a glTF material looks like here: colour, how much it mirrors, and which group it joins."""
    pbr = material.get("pbrMetallicRoughness", {})
    colour = np.array(pbr.get("baseColorFactor", [1, 1, 1, 1])[:3], float)
    name = material["name"]
    if name == "glass":
        return np.array([0.012, 0.014, 0.015]), 1.0, "things"
    if material.get("alphaMode") == "MASK":
        # Lighter than the picture, to stand for the sun that comes through them
        return colour * (1.7, 1.5, 1.15), 0.0, "leaves"
    if name == "bark":
        return colour * 0.8, 0.0, "bark"
    rough = pbr.get("roughnessFactor", 1)
    # The iron of a gate is painted too, but its thin bars would glitter like chrome
    shine = 0.55 if name == "paint" and pbr.get("metallicFactor", 1) > 0 else 0.12 if rough < 0.45 else 0.0
    return colour, shine, "things"


"""British streets are full of grey, silver, black and white cars, with a few blue and red ones."""
PAINTS = [srgb(c) for c in ("#8d9196", "#1d1f22", "#e6e7e6", "#5b6168", "#1f3a63", "#7d1518", "#b9bcbd", "#2e4a3c", "#3f6f9a", "#c9c2ae")]


GATES = [srgb(c) for c in ("#1f2321", "#e4e2da", "#22352b", "#6b5138", "#2b3440")]


def level(p):
    """Which copy to use: the best where the learner drives past closely, the lightest far off."""
    x, z = abs(p["x"]), p["z"]
    near_road = min(x if z < CROSS_Z else 999, abs(z - CROSS_Z) if x < 60 else 999)
    past = -12 < z < CROSS_Z + 20 and x < (60 if p["prop"].startswith("parked") else 46)
    close = 7 if p["prop"].startswith("tree") else 6
    return 0 if past and near_road < close else 1 if past and near_road < 16 else 2


def hedge_pieces(p):
    """A run of hedge as whole props, each stretched a little to fit. One is 2 m long and 1.2 m high."""
    if p["prop"] != "hedge":
        return [p]
    n = max(1, round(p["length"] / 2))
    t = np.radians(p["heading"])
    pieces = []
    for i in range(n):
        a = p["length"] * ((i + 0.5) / n - 0.5)
        flip = 180 * (i % 2)
        pieces.append(dict(p, x=p["x"] + a * np.cos(t), z=p["z"] - a * np.sin(t), heading=p["heading"] + flip, length=p["length"] / n / 2, height=p["height"] / 1.2 * (0.95 + 0.1 * ((i * 7) % 5) / 4)))
    return pieces


def place(data, far=False):
    """Every placed prop as arrays of triangles in app space, with what the shader needs to know. `far`: the lightest copy of each."""
    ready = load()
    batches = []
    paint = 0
    for p in [q for p in data["props"] for q in hedge_pieces(p)]:
        if p["prop"] not in ready:
            continue
        versions = ready[p["prop"]]
        choice = len(versions) - 1 if far else min(len(versions) - 1, p.get("level", level(p)))
        m = props.matrix(p)
        turn = np.linalg.inv(m[:3, :3]).T
        colour = PAINTS[(paint * 7 + 3) % len(PAINTS)]
        paint += p["prop"].startswith("parked")
        if p["prop"] == "gate":
            colour = GATES[len(batches) % len(GATES)]
        for group, g in versions[choice].items():
            n = g["n"] @ turn.T
            tint = g["tint"].copy()
            tint[g["paint"]] = colour
            if group == "leaves":
                tint = tint * p.get("tint", 1.0)
            batches.append(
                dict(group=group, prop=p["prop"], level=choice, matrix=m, p=g["p"] @ m[:3, :3].T + m[:3, 3], uv=g["uv"], tint=tint, shine=g["shine"], part=p["part"],
                     n=n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9), at=(p["x"], p["z"]))
            )  # fmt: skip
    return batches
