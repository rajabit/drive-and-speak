#!/usr/bin/env bash
# Builds the street from nothing. Needs Blender 5.3, `pnpm install`, the ambientCG pictures in
# assets-src/vendor and the finished props (props/build.sh).
#
#   build.sh                      every stage whose inputs changed since it last ran
#   build.sh --quick              with a rough bake: 3 minutes instead of 20
#   build.sh model paint finish   only these stages, changed or not
#
# Blender 5.3 wants NVIDIA driver 580 to bake on the graphics card, and uses the processor otherwise.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p out/tiles
quick=
stages=()
for word in "$@"; do
  if [ "$word" = --quick ]; then quick=--quick; else stages+=("$word"); fi
done

python() {
  blender -b --factory-startup --python-exit-code 1 -P "$1.py" -- $quick |
    { grep -vE "^(Fra:|Info|Saved|Blender|Time|$)|WARNING|Deprecation|use_nodes" || true; }
}

# name, then the files it depends on
stage() {
  local name=$1 key
  shift
  if [ ${#stages[@]} -gt 0 ]; then
    [[ " ${stages[*]} " == *" $name "* ]] || return 0
    key=
  else
    key=$(cat "$@" "$name".* 2>/dev/null | sha256sum)$quick
    [ "$(cat "out/$name.key" 2>/dev/null)" = "$key" ] && return 0
  fi
  echo "== $name"
  rm -f "out/$name.key"
  case $name in
    finish) node finish.mjs ;;
    around) node view.mjs around && node finish.mjs ;;
    *) python "$name" ;;
  esac
  [ -z "$key" ] || echo "$key" >"out/$name.key"
}

layout=../../apps/web/src/features/sim/layout.json
stage tiles decals.mjs streetlib/atlas.py streetlib/pictures.py $layout
stage atlas streetlib/atlas.py streetlib/blend.py
stage stock streetlib/stock.py streetlib/props.py out/props/*.glb
stage model streetlib/{core,atlas,ground,houses,plan}.py $layout
stage bake out/model.pickle out/stock.pickle out/sky-light.exr
stage denoise out/light-ground.npy out/light-walls.npy
stage paint out/light-*.npy out/model.pickle out/stock.pickle
stage finish out/mesh.json out/mesh.bin out/tiles/*.png
stage around ../../apps/web/public/models/street.glb ../../apps/web/public/street/light-*.webp
