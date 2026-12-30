#!/usr/bin/env bash
# Builds the street, the crossroads, the roundabout and the test centre from nothing. Needs Blender 5.3, `pnpm install`, the ambientCG
# pictures in assets-src/vendor and the finished props (props/build.sh).
#
#   build.sh                      every stage of all four whose inputs changed since it last ran
#   build.sh --quick              with a rough bake: 8 minutes instead of 40
#   build.sh crossroads           only that section, and what they share
#   build.sh model paint finish   only these stages, changed or not
#
# Each section keeps its work in a folder of out/, so changing one does not bake the others again,
# unless the change is near the seam, where they cast shadows on each other.
# Blender 5.3 wants NVIDIA driver 580 to bake on the graphics card, and uses the processor otherwise.
set -euo pipefail
shopt -s nullglob
cd "$(dirname "$0")"
mkdir -p out/{tiles,street,crossroads,roundabout,centre}
quick=
stages=()
sections=()
for word in "$@"; do
  case $word in
    --quick) quick=--quick ;;
    street | crossroads | roundabout | centre) sections+=("$word") ;;
    *) stages+=("$word") ;;
  esac
done
[ ${#sections[@]} -gt 0 ] || sections=(street crossroads roundabout centre)

python() {
  blender -b --factory-startup --python-exit-code 1 -P "$1.py" -- $quick |
    { grep -vE "^(Fra:|Info|Saved|Blender|Time|$)|WARNING|Deprecation|use_nodes" || true; }
}

# name, then the files it depends on. Its key goes in $keys, the folder of the section or out/ itself
stage() {
  local name=$1 key
  shift
  if [ ${#stages[@]} -gt 0 ]; then
    [[ " ${stages[*]} " == *" $name "* ]] || return 0
    key=
  else
    key=$(cat "$@" "$name".* 2>/dev/null | sha256sum)
    [[ $name != bake && $name != denoise ]] || key+=$quick
    [ "$(cat "$keys/$name.key" 2>/dev/null)" = "$key" ] && return 0
  fi
  echo "== $name ${SECTION-}"
  rm -f "${keys:?}/${name:?}.key"
  case $name in
    finish) node finish.mjs ;;
    around) node view.mjs around && node finish.mjs ;;
    *) python "$name" ;;
  esac
  [ -z "$key" ] || echo "$key" >"$keys/$name.key"
}

app=../../apps/web
layout=$app/src/features/sim/layout.json
keys=out
stage tiles decals.mjs streetlib/atlas.py streetlib/pictures.py $layout
stage atlas streetlib/atlas.py streetlib/blend.py
stage stock streetlib/stock.py streetlib/props.py out/props/*.glb
# What each section is made from besides the street's, which it takes after
declare -A own=([street]= [crossroads]=streetlib/crossroads.py
  [roundabout]="streetlib/crossroads.py streetlib/roundabout.py"
  [centre]="streetlib/crossroads.py streetlib/roundabout.py streetlib/centre.py")
declare -A beside=([street]=crossroads [crossroads]="street roundabout" [roundabout]=crossroads [centre]=roundabout)
# All of them, because each bake looks across the seams
for SECTION in street crossroads roundabout centre; do
  export SECTION
  keys=out/$SECTION
  stage model streetlib/{core,atlas,ground,houses,plan}.py $layout $app/src/features/sim/{crossroads,roundabout,centre}.json ${own[$SECTION]}
done
for SECTION in "${sections[@]}"; do
  export SECTION
  keys=out/$SECTION
  edges=()
  for other in ${beside[$SECTION]}; do edges+=(out/$other/edge.pickle); done
  stage bake $keys/model.pickle "${edges[@]}" out/stock.pickle out/sky-light.exr
  stage denoise $keys/light-ground.npy $keys/light-walls.npy
  stage paint $keys/light-*.npy $keys/model.pickle out/stock.pickle $layout streetlib/plan.py ${own[$SECTION]}
  pictures=()
  [ $SECTION != street ] || pictures=(out/tiles/*.png)
  stage finish $keys/mesh.json $keys/mesh.bin $keys/light-*.png "${pictures[@]}"
done
SECTION=street
keys=out/street
[[ " ${sections[*]} " != *" street "* ]] ||
  stage around view.mjs $app/public/models/street.glb $app/public/street/light-*.webp
