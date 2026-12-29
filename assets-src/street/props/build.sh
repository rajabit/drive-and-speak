#!/bin/sh
# Rebuilds the street's props into ../out/props. All of them, or those named:
#   build.sh [tree-a] [hedge] ...
# PICTURES=<folder> also renders each prop from the driver's seat into that folder.
set -e
cd "$(dirname "$0")"
[ $# -gt 0 ] || set -- parked-car parked-car-b tree-a tree-b hedge bush lamp-post wheelie-bin \
  sign-give-way sign-20-zone sign-street-name telegraph-pole gate post-box traffic-light
mkdir -p ../out/props/.work/shared
leaves= art=
for name in "$@"; do
  case $name in
    parked-car)
      node decode.mjs
      script=car.py ;;
    parked-car-b) script=van.py ;;
    tree-a | tree-b) script=trees.py leaves=${leaves:-needed} ;;
    hedge | bush) script=shrubs.py leaves=${leaves:-needed} ;;
    lamp-post | wheelie-bin | telegraph-pole | gate | traffic-light) script=furniture.py ;;
    sign-give-way | sign-20-zone | sign-street-name | post-box) script=furniture.py art=${art:-needed} ;;
    *) echo "unknown prop: $name" >&2; exit 1 ;;
  esac
  # the pictures several props share are made once a run
  if [ "$leaves" = needed ]; then
    blender -b --factory-startup -t 6 --python-exit-code 1 -P leaves.py >../out/props/.work/leaves.log 2>&1 ||
      { tail -30 ../out/props/.work/leaves.log; exit 1; }
    leaves=made
  fi
  if [ "$art" = needed ]; then
    node art.mjs
    art=made
  fi
  ./run.sh "$script" "$name" "$PICTURES"
done
