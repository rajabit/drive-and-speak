#!/usr/bin/env bash
# Builds the car from nothing: textures, model, materials. Needs Blender 5.3 and `pnpm install`.
set -euo pipefail
cd "$(dirname "$0")"
node textures.mjs
blender -b --factory-startup --python-exit-code 1 -P build.py -- "$@"
node finish.mjs
node quick-look.mjs
cd ../..
pnpm check:car
