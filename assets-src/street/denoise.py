"""Stage 4b: smooths the grain out of the baked light, chart by chart so that nothing bleeds between them."""

import pickle
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from streetlib import core  # noqa: E402

data = pickle.loads((core.WORK / "model.pickle").read_bytes())


def settle(a, noise, rounds=2):
    """An edge-keeping blur: neighbours count for less the more they differ beyond the grain."""
    for step in range(rounds):
        reach = 1 + step
        total, weight = a.copy(), np.ones(a.shape[:2], np.float32)
        level = a.mean(-1)
        pad = np.pad(a, ((reach, reach), (reach, reach), (0, 0)), "edge")
        for dy in (-reach, 0, reach):
            for dx in (-reach, 0, reach):
                if dy or dx:
                    b = pad[reach + dy : reach + dy + a.shape[0], reach + dx : reach + dx + a.shape[1]]
                    w = np.exp(-(((b.mean(-1) - level) / (noise * (0.35 + level))) ** 2)) * (0.7 if dy and dx else 1)
                    total += b * w[..., None]
                    weight += w
        a = total / weight[..., None]
    return a


strength = 0.16 if "--quick" in sys.argv else 0.05
for page in core.PAGES:
    a = np.load(core.WORK / f"light-{page}.npy")
    for c in data["charts"]:
        if c["page"] == page:
            w, h = (c["ph"], c["pw"]) if c["turned"] else (c["pw"], c["ph"])
            box = (slice(c["y"], c["y"] + h), slice(c["x"], c["x"] + w))
            a[box] = settle(a[box], strength)
    np.save(core.WORK / f"light-{page}-clean.npy", a)
print("denoised")
