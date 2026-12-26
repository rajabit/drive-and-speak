"""Packs the car written by quick-look.mjs into a USDZ file and reads it back."""

import os
import sys

from pxr import Sdf, Usd, UsdGeom, UsdUtils

work, target = sys.argv[sys.argv.index("--") + 1 :]
os.chdir(work)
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
box = UsdGeom.BBoxCache(Usd.TimeCode.Default(), ["default"]).ComputeWorldBound(stage.GetDefaultPrim())
low, high = box.ComputeAlignedRange().GetMin(), box.ComputeAlignedRange().GetMax()
print("size in metres:", [round(high[i] - low[i], 2) for i in range(3)], "ground at", round(low[1], 3))
if not 3 < high[2] - low[2] < 5.2 or abs(low[1]) > 0.03:
    raise SystemExit("the car is not car-sized, or not on the ground")
