# Media tools

Both tools need `ffmpeg` on the machine that runs them. Neither downloads model weights.

## Footage: `process-clip.ts`

    pnpm exec tsx tools/media/process-clip.ts <clip id> <original> --models <dir> [--start s] [--end s]
    pnpm exec tsx tools/media/process-clip.ts publish <clip id>

It writes to `media-src/out/<clip id>/`. **Look through every `check-NN.jpg` before publishing:**
automatic blurring misses things. Add what it missed with `--boxes extra.json`, then run again:

    [{ "from": 2.0, "to": 4.5, "box": [0.41, 0.52, 0.45, 0.57] }]

Times are seconds of the finished clip; a box is `[x0, y0, x1, y1]` as fractions of the panorama.

The road ahead must be at the centre of the picture (`yawOffset: 0`), which is what the camera's
direction lock gives.

### Blurring

Meta's **EgoBlur, Gen1** models, run offline by `detect.py`. Code and models are Apache-2.0, one
project covers both faces and UK-style plates, and nothing is uploaded anywhere. Each model is
about 400 MB.

- Get `ego_blur_face_gen1.jit` and `ego_blur_lp_gen1.jit` from
  <https://www.projectaria.com/tools/egoblur/> (asks for an email address and licence agreement).
- Needs Python 3.10–3.12 with `torch` and `torchvision` (BSD-3-Clause); pass `--python <venv>/bin/python`.

The models were trained on pictures from a head-worn camera, not 360° road footage, so the
panorama is cut into six flat views first. Detections are widened and held for a few frames.

## Voices: `make-voices.ts`

    pnpm exec tsx tools/media/make-voices.ts

Kokoro-82M (Apache-2.0) through `kokoro-js`, on the CPU. The four British voice files come inside
the npm package; the model does not. Put these from
<https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX> under
`media-src/models/onnx-community/Kokoro-82M-v1.0-ONNX/`:

| File                    |       Bytes |
| ----------------------- | ----------: |
| `config.json`           |          44 |
| `tokenizer.json`        |       3,497 |
| `tokenizer_config.json` |         113 |
| `onnx/model.onnx`       | 325,532,232 |

| Speaker  | Voice                   |
| -------- | ----------------------- |
| narrator | `bf_emma`, at 0.8 speed |
| examiner | `bm_george`             |
| satnav   | `bf_isabella`           |
| learner  | `bm_fable`              |

`manifest.json` beside the recordings lists what the tool made. It remakes a file only when its
text or voice changed, and never overwrites or deletes a file it did not make, so a human
recording dropped in as `<line id>.mp3` stays. After the first real run, log Kokoro in
`docs/asset-licences.md` and listen to the official questions and the numbers.
