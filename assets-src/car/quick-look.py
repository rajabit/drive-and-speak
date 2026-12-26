"""Packs the car written by quick-look.mjs into a USDZ file and reads it back."""

import json
import os
import sys

from pxr import Plug

work, target = sys.argv[sys.argv.index("--") + 1 :]
os.chdir(work)
# Apple's own setting. USD drops what it does not know, and only learns new names before its first use.
apple = {"SdfMetadata": {"sceneName": {"type": "string", "appliesTo": ["prims"]}}}
plugin = {"Name": "appleAr", "Type": "resource", "Root": ".", "ResourcePath": ".", "Info": apple}
with open("plugInfo.json", "w") as file:
    json.dump({"Plugins": [plugin]}, file)
Plug.Registry().RegisterPlugins(work)

from pxr import Sdf, Usd, UsdGeom, UsdUtils  # noqa: E402

# The binary form is a fraction of the size of the text and opens faster.
text = Sdf.Layer.FindOrOpen("car.usda")
text.Export("car.usdc")
if os.path.exists(target):
    os.remove(target)
if not UsdUtils.CreateNewUsdzPackage(Sdf.AssetPath("car.usdc"), target):
    raise SystemExit("could not write the USDZ file")

stage = Usd.Stage.Open(target)
_, _, missing = UsdUtils.ComputeAllDependencies(target)
if missing:
    raise SystemExit(f"missing from the package: {missing}")
if stage.GetPrimAtPath("/Root/Scenes/Scene").GetMetadata("sceneName") != "Scene":
    raise SystemExit("the scene lost its name")
for prim in stage.Traverse():
    for link in prim.GetRelationships():
        for path in link.GetTargets():
            if not stage.GetPrimAtPath(path):
                raise SystemExit(f"{link.GetPath()} points at {path}, which is not in the file")
box = UsdGeom.BBoxCache(Usd.TimeCode.Default(), ["default"]).ComputeWorldBound(stage.GetDefaultPrim())
low, high = box.ComputeAlignedRange().GetMin(), box.ComputeAlignedRange().GetMax()
print("size in metres:", [round(high[i] - low[i], 2) for i in range(3)], "ground at", round(low[1], 3))
if not 3 < high[2] - low[2] < 5.2 or abs(low[1]) > 0.03:
    raise SystemExit("the car is not car-sized, or not on the ground")
