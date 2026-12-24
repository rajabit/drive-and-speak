# Asset licences

Every model, texture, font, sound and clip that ships in the app. CC0 or CC-BY only.

| Asset                                | Author                          | Source                                             | Licence                      | Used for                           | Changes                                             |
| ------------------------------------ | ------------------------------- | -------------------------------------------------- | ---------------------------- | ---------------------------------- | --------------------------------------------------- |
| Hanken Grotesk                       | Alfredo Marco Pradil            | fontsource                                         | OFL-1.1                      | English text                       | none                                                |
| Estedad                              | Amin Abedi                      | fontsource                                         | OFL-1.1                      | Persian text                       | none                                                |
| "Show me, tell me" questions         | DVSA                            | gov.uk                                             | Open Government Licence v3.0 | Safety questions                   | none                                                |
| Urban Street 01, 02, 03, 04          | Andreas Mischok                 | polyhaven.com                                      | CC0                          | Placeholder 360° road pictures     | tone-mapped JPG resized, turned, saved as WebP      |
| Learner Park, Rooftop Day            | Greg Zaal                       | polyhaven.com                                      | CC0                          | Placeholder 360° car park pictures | tone-mapped JPG resized, turned, saved as WebP      |
| Spoken lines (all of `public/audio`) | made with Kokoro-82M by hexgrad | huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX | Apache-2.0                   | Voices                             | generated speech, trimmed, evened out, saved as MP3 |
| Car (`car.glb`)                      | Drive & Speak project           | `assets-src/car` in this repository                | Original work                | The car in 3D and AR               | built by `assets-src/car/build.sh`                  |
| Alan Sans                            | The Alan Sans Project Authors   | github.com/alan-eu/Alan-Sans                       | OFL-1.1                      | Lettering in the car's textures    | drawn into images; the font file does not ship      |

Contains public sector information licensed under the Open Government Licence v3.0. This app is
not connected to or endorsed by DVSA.

## Looked at or used for testing, not shipped

| Asset                                       | Author         | Source                                                       | Licence                                         | Note                                                                                                    |
| ------------------------------------------- | -------------- | ------------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| blender-vehicles, commit 7298506            | see its README | `assets-src/vendor/blender-vehicles`                         | scripts GPL-3.0-or-later, exported GLBs CC0-1.0 | Three cars built and compared as a base. None used: no code, geometry or texture from it is in our car. |
| Kloofendal 48d Partly Cloudy (Pure Sky), 2K | Poly Haven     | https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky | CC0-1.0                                         | Light for judging the car                                                                               |
| Wide Street 01, 2K                          | Poly Haven     | https://polyhaven.com/a/wide_street_01                       | CC0-1.0                                         | Light for judging the car                                                                               |
