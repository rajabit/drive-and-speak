"""Stage 2: builds the geometry and lays out its light map. Writes out/model.pickle."""

import pickle
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from streetlib import core, plan  # noqa: E402

street = plan.Plan().build()


def driveways(run, side):
    """Those on the learner's left after one of the turns, in metres from the junction."""
    ends = [(d["from"], d["to"]) for d in street.drops if d["run"] == run and d["side"] == side]
    if run == "far":
        ends = [(-b, -a) for a, b in ends if b < 0]
    return sorted([round(float(a), 2), round(float(b), 2)] for a, b in ends)


# The app tells a learner who blocks a drive, so it has to know where the drives ended up
found = {"left": driveways("near", 1), "right": driveways("far", 0)}
if found != core.LAYOUT["driveways"]:
    sys.exit(f"The driveways have moved. Put these in layout.json: {found}")
for page in core.PAGES:
    core.pack(street.charts, page)
core.OUT.mkdir(exist_ok=True)
data = dict(quads=street.quads, charts=street.charts, props=street.props)
(core.OUT / "model.pickle").write_bytes(pickle.dumps(data))
count = {}
for q in street.quads:
    count[q["material"]] = count.get(q["material"], 0) + 2
print(len(street.quads), "quads", {k: v for k, v in sorted(count.items(), key=lambda i: -i[1])}, len(street.props), "props")
