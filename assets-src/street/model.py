"""Stage 2: builds the geometry of one section and lays out its light map. Writes model.pickle and edge.pickle."""

import pickle
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from streetlib import core, crossroads, plan  # noqa: E402

CROSSROADS = core.SECTION == "crossroads"
whole = (crossroads.CrossPlan if CROSSROADS else plan.Plan)().build()


def driveways(run, side):
    """Those on the learner's left after one of the turns, in metres from the junction."""
    ends = [(d["from"], d["to"]) for d in whole.drops if d["run"] == run and d["side"] == side]
    if run == "far":
        ends = [(-b, -a) for a, b in ends if b < 0]
    return sorted([round(float(a), 2), round(float(b), 2)] for a, b in ends)


if CROSSROADS:
    posts = [{"x": round(float(x), 2), "z": round(float(z), 2)} for _, x, z, _ in crossroads.POSTS]
    if posts != core.CROSSROADS["posts"]:
        sys.exit(f"The posts have moved. Put these in crossroads.json: {posts}".replace("'", '"'))
    # Two drives of the street's list are beyond its end. They have to be here
    across = [[a, b] for a, b in core.LAYOUT["driveways"]["right"] if b > core.REACH_X]
    if across != sorted([round(core.APART - b, 2), round(core.APART - a, 2)] for a, b in driveways("e-n", 0) if a > core.CROSSROADS["reach"] - 8):
        sys.exit("The drives on the seam do not agree with layout.json")
else:
    # The app tells a learner who blocks a drive, so it has to know where the drives ended up
    found = {"left": driveways("near", 1), "right": driveways("far", 0)}
    if found != core.LAYOUT["driveways"]:
        sys.exit(f"The driveways have moved. Put these in layout.json: {found}")
used = {q["chart"] for q in whole.quads}
for i, chart in enumerate(whole.charts):
    if i not in used:
        chart["page"] = None
for page in core.PAGES:
    core.pack(whole.charts, page)
core.WORK.mkdir(parents=True, exist_ok=True)
data = dict(quads=whole.quads, charts=whole.charts, props=whole.props)
(core.WORK / "model.pickle").write_bytes(pickle.dumps(data))

# What the next section must see while its own light is baked, so that both agree along the seam
SEAM, NEAR = core.CROSSROADS["reach"] if CROSSROADS else core.REACH_X, 32
middle = 0 if CROSSROADS else core.CROSS_Z



def trimmed(q):
    """Ends a little before the seam: two roads on top of each other would bake as a black line."""
    p = q["p"].copy()
    if q["material"] in ("road", "paving", "grass"):
        p[:, 0] = p[:, 0].clip(0.04 - SEAM, SEAM - 0.04)
    return dict(material=q["material"], p=p, c=q["c"])


edge = dict(
    quads=[
        trimmed(q)
        for q in whole.quads
        if not q["part"] and q["material"] != "decals" and np.abs(q["p"][:, 0]).max() > SEAM - NEAR and np.abs(q["p"][:, 2] - middle).min() < 60
    ],
    props=[p for p in whole.props if not p["part"] and abs(p["x"]) > SEAM - NEAR and abs(p["z"] - middle) < 40],
)
(core.WORK / "edge.pickle").write_bytes(pickle.dumps(edge))
count = {}
for q in whole.quads:
    count[q["material"]] = count.get(q["material"], 0) + 2
print(len(whole.quads), "quads", dict(sorted(count.items(), key=lambda i: -i[1])), len(whole.props), "props")
