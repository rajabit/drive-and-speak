# Drive & Speak

Web app that teaches British English to learners at A2–B2. Everything on screen is English. Learners explore a
right-hand-drive car (AR on Android phones, iPhones and iPads, 3D viewer elsewhere), then take a simulated UK driving
test in 360°. Speech is scored by AI. Progress stays on the device. Driving, exploring and the quiz need no account; with real
scores, speaking needs a LinguaCulture sign-in and counts against the learner's AI allowance.

## Commands

- `pnpm dev` – web on http://localhost:5180, API on 127.0.0.1:8790
- `pnpm dev:phone` – run beside `pnpm dev` to open the app on a phone: https on port 5181, with a
  self-signed certificate the phone has to accept once
- Set `WEB_PORT` and `API_PORT` to run a second copy, for example in a git worktree
- `pnpm check` – types, lint, tests, content and car file. Must pass before a branch is merged.
- `pnpm e2e` – the learner's journeys in a real browser, about 4 minutes; needs `/usr/bin/chromium`. Starts
  its own servers and uses made-up scores. Run it before a release or after changing a screen.
- `pnpm format` – fix formatting
- `ffmpeg` must be installed: the API uses it to convert recordings, and the media tools and their
  tests need it
- `pnpm car:placeholder` – rebuild the box car the tests use (`apps/web/src/car/box-car.glb`)
- `node assets-src/car/quick-look.mjs` – rebuild `apps/web/src/xr/car.usdz` for iPhones after changing `car.glb`; needs Blender

## Map

- `packages/contracts` – part ids, content schemas, API types, learning events. **Shared: only
  the lead changes it.** If you need a change, say so in your report and work around it.
- `packages/content/data` – all lesson content as JSON. No lesson text in code.
- `packages/scoring` – learning events in, report out.
- `apps/web/src/car` – `CarModel` and `Car` (`use`, `setOpen`, `press`, `setLight`, `highlight`).
- `apps/web/src/{ui,audio,speech,progress}` – shared building blocks.
- `apps/web/src/xr` – AR. `webxr.tsx` for Android; `eighthWall.tsx` for iPhones and
  iPads, with Apple's viewer to fall back on. `tools/copy-vendor.mjs` copies the 8th Wall engine out
  of its package. Its licence: never change its files, keep the credit on screen, no paid product built on it.
- `apps/web/src/features/sim` – the drivable road at `/road`, a trial. The world is made of sections, each
  with its own model: `layout.json` is the street, then `crossroads.json`, `roundabout.json` and
  `centre.json` (the test centre), and `places.ts` says where they stand. The world grows on the way:
  `round` in the store is the roundabout the learner is going to, and test centres stand beyond it, also
  where the street was. Sections are moved, never turned, or their baked sun would be wrong. These files
  are the one place for roads, kerbs and parked cars: the physics and the Blender scripts both read them.
  `posts` only stop the car; move a pole in its section's script in `assets-src/street/streetlib` as well.
  Models hold small things twice, `near-*` and `far-*`; `world/hidden.ts` decides which one shows.
  `assets-src/street/build.sh` rebuilds the models and their baked light; the scanned textures in
  `assets-src/vendor` are not in git.
- `apps/web/src/features/*` – one folder per area; features do not import each other.
- `apps/api` – holds the keys. Gemini checks speech, with SpeechSuper for pronunciation when it has
  keys; `SPEECH_CONFIG_FILE` can point at the LinguaCulture `.env` so keys are not copied. The browser sends ids, never reference text or grading rules.
  `src/accounts` signs learners in through the LinguaCulture website and charges each recording there; made-up scores are free and need no account.

## Rules

- Car space: metres, Y up, faces +Z, **driver on the right = negative X**. GLB names use
  double underscores (`part__bonnet`); see `packages/contracts/src/parts.ts`.
- British English everywhere in lessons: bonnet, boot, tyre, windscreen, indicator.
- English only: no other language in the interface, the lessons or the feedback. Explain a word with
  its simple English meaning (`meaningEn`).
- Everything must work with the keyboard and a screen reader. Where a part is tapped, `PartChoice` offers
  the same question as a list. Put panels whose buttons come and go in `KeepFocus`.
- `WordCard`, `SpeakLine`, `SpeakAnswer`, `CarModel` and `playLine` are shared. Their props are fixed;
  only the owner changes how they look and work.
- Text marked `TODO` in the content waits for the lesson writer.
- Features record what the learner did with `useProgress().record(...)`; they never compute scores.
- `MODE_RULES` decides what Learning and Test mode show. Do not check the mode name in components.
- Realistic, textured graphics. No low-poly asset kits.
- Only CC0 or CC-BY assets with a traceable author. Log each in `docs/asset-licences.md`.
- Never commit keys. Never store recordings.
- Comments say why, not what. No code for cases that cannot happen.
