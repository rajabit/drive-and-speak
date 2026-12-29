"""Stage 2: builds the geometry and lays out its light map. Writes out/model.pickle."""

import pickle
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from streetlib import core, plan  # noqa: E402

street = plan.Plan().build()
for page in core.PAGES:
    core.pack(street.charts, page)
core.OUT.mkdir(exist_ok=True)
data = dict(quads=street.quads, charts=street.charts, props=street.props)
(core.OUT / "model.pickle").write_bytes(pickle.dumps(data))
count = {}
for q in street.quads:
    count[q["material"]] = count.get(q["material"], 0) + 2
print(len(street.quads), "quads", {k: v for k, v in sorted(count.items(), key=lambda i: -i[1])}, len(street.props), "props")
