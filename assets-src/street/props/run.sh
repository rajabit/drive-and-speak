#!/bin/sh
# Builds, packs and pictures one prop: run.sh <script.py> <name> [picture folder]
set -e
cd "$(dirname "$0")"
log=../out/props/.work/$2.log
mkdir -p ../out/props/.work
blender -b --factory-startup -t 6 --python-exit-code 1 -P "$1" -- "$2" >"$log" 2>&1 || { grep -v HIP "$log" | tail -30; exit 1; }
grep -E "^PROP|^NOTE" "$log" || true
node pack.mjs "$2"
[ -z "$3" ] || blender -b --factory-startup -t 6 --python-exit-code 1 -P view.py -- "$3" "$2" >"$log.view" 2>&1 || { tail -30 "$log.view"; exit 1; }
