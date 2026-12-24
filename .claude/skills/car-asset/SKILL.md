---

name: car-asset
description: Rules for building, converting or replacing the car model (GLB). Use before touching assets-src/car, apps/web/public/models or any Blender script.
---

# Car model rules

The app knows the car only through `packages/contracts/src/parts.ts`. Read it first. A model that
passes `pnpm check:car` works everywhere without code changes.

## Conventions

- glTF space: metres, Y up, ground at y = 0, faces +Z. Driver on the right, which is **-X**.
  Blender's exporter turns its -Y into glTF +Z, so in Blender the car faces -Y and the driver is at -X.
- `part__<id>[__<instance>]` tappable, `light__<id>[__<instance>]` lamp, `anchor__<id>` empty,
  `action__<id>` clip. No dots: three.js strips them, and Blender adds `.001` to duplicates.
- Moving parts have their origin on the hinge. Clips run closed to open, 0.4 to 1.0 s.
- Lamp meshes need their own emissive colour. The app sets the intensity.
- Small switches need an invisible or slightly larger tap surface, at least 3 cm across.

## Left-hand to right-hand drive

Mirror across X, apply the scale, flip normals back, then fix what mirroring breaks:

- pedals, left to right: clutch, brake, accelerator
- indicator stalk on the left of the wheel, wipers on the right
- dials, text and badges read the right way; mph speedometer
- wipers rest towards the passenger side
- number plates: white in front, yellow behind, UK format with a letter that is never issued
  (`LC26 QRV`), so they belong to no real car
- mirror glass has its own material named `mirror`; the driving test makes it reflect the street

## Look

Real materials decide the quality more than polygons do: clear-coated paint, glass with
transmission kept cheap, rubber, fabric weave, brushed metal, a little dirt in the seams. Bake
ambient occlusion. Judge it in the browser under an HDRI, not in Blender.

## Budget

At most 8 MB and 150k triangles. Join meshes that share a material and never move. Textures 2K for
body and dashboard, 1K or less elsewhere, KTX2 (UASTC for normals, ETC1S for colour). Meshopt compression.

## Running Blender

`blender -b --factory-startup -P script.py -- args`. Scripts live in `assets-src/car` and rebuild the
model from its sources in one command. Third-party scripts: read them first, pin the commit, and run
them without network access (`unshare -rn`).
