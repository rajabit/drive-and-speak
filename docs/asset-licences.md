# Asset licences

Every model, texture, font, sound and clip that ships in the app. CC0 or CC-BY only.

| Asset                                                                                                                         | Author                          | Source                                             | Licence                      | Used for                                   | Changes                                                              |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------- | ---------------------------- | ------------------------------------------ | -------------------------------------------------------------------- |
| Hanken Grotesk                                                                                                                | Alfredo Marco Pradil            | fontsource                                         | OFL-1.1                      | English text                               | none                                                                 |
| "Show me, tell me" questions                                                                                                  | DVSA                            | gov.uk                                             | Open Government Licence v3.0 | Safety questions                           | none                                                                 |
| Urban Street 01, 02, 03, 04                                                                                                   | Andreas Mischok                 | polyhaven.com                                      | CC0                          | Placeholder 360° road pictures             | tone-mapped JPG resized, turned, saved as WebP                       |
| Learner Park, Rooftop Day                                                                                                     | Greg Zaal                       | polyhaven.com                                      | CC0                          | Placeholder 360° car park pictures         | tone-mapped JPG resized, turned, saved as WebP                       |
| Spoken lines (all of `public/audio`)                                                                                          | made with Kokoro-82M by hexgrad | huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX | Apache-2.0                   | Voices                                     | generated speech, trimmed, evened out, saved as MP3                  |
| Car (`car.glb`, `car.usdz`)                                                                                                   | Drive & Speak project           | `assets-src/car` in this repository                | Original work                | The car in 3D and AR                       | built by `assets-src/car/build.sh`                                   |
| Alan Sans                                                                                                                     | The Alan Sans Project Authors   | github.com/alan-eu/Alan-Sans                       | OFL-1.1                      | Lettering in the car's textures            | drawn into images; the font file does not ship                       |
| Asphalt031, Bricks074, Bricks097, RoofingTiles003, PaintedPlaster017, Concrete034, Grass004, LeafSet024, Bark014              | Lennart Demes (ambientCG)       | ambientcg.com                                      | CC0                          | Surfaces of the street and its props       | shaded, recoloured, resized, combined, saved as WebP                 |
| DaySkyHDRI069B                                                                                                                | Lennart Demes (ambientCG)       | ambientcg.com                                      | CC0                          | Sky, light and reflections of the street   | turned and stretched to put the sun in place, resized, saved as WebP |
| Street, crossroads, roundabout, test centre (`street.glb`, `crossroads.glb`, `roundabout.glb`, `centre.glb`, `public/street`) | Drive & Speak project           | `assets-src/street` in this repository             | Original work                | The road to drive on                       | built by `assets-src/street/build.sh`                                |
| Liberation Sans, Liberation Serif                                                                                             | Red Hat and others              | github.com/liberationfonts                         | OFL-1.1                      | Name plate and house numbers in the street | drawn into images; the font file does not ship                       |

Contains public sector information licensed under the Open Government Licence v3.0. This app is
not connected to or endorsed by DVSA.

## Closed software that ships

8th Wall XR Engine 1.0.0 (`@8thwall/engine-binary`), © 2026 Niantic Spatial, Inc. All rights reserved. AR on
iPhones and iPads. Not CC0 or CC-BY: the
[XR Engine License Agreement](https://github.com/8thwall/engine/blob/main/LICENSE) was accepted by the
project's owner on 28 December 2026. It asks for unchanged files, a credit with a link to the
agreement, and no paid product whose value comes mainly from the engine. Niantic Spatial can end it with
five days' notice; Apple's viewer then remains.

## Looked at or used for testing, not shipped

| Asset                                       | Author                    | Source                                                       | Licence                                         | Note                                                                                                    |
| ------------------------------------------- | ------------------------- | ------------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| blender-vehicles, commit 7298506            | see its README            | `assets-src/vendor/blender-vehicles`                         | scripts GPL-3.0-or-later, exported GLBs CC0-1.0 | Three cars built and compared as a base. None used: no code, geometry or texture from it is in our car. |
| Kloofendal 48d Partly Cloudy (Pure Sky), 2K | Poly Haven                | https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky | CC0-1.0                                         | Light for judging the car                                                                               |
| Wide Street 01, 2K                          | Poly Haven                | https://polyhaven.com/a/wide_street_01                       | CC0-1.0                                         | Light for judging the car                                                                               |
| PavingStones128, 1K                         | Lennart Demes (ambientCG) | ambientcg.com                                                | CC0                                             | Downloaded for the street's pavement; the slabs were drawn from Concrete034 instead                     |
