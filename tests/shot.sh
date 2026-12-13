#!/bin/sh
# Screenshot a screen after a scripted run: sh tests/shot.sh <start|case|reveal|revealOpen|revealRevised|results|editor> <out.png> [scrollY or element id] [width] [open row]
cd "$(dirname "$0")/.." || exit 1
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
P=$(mktemp -d)
"$CHROME" --headless=new --disable-gpu --no-first-run --user-data-dir="$P" --window-size="${4:-1280},900" --hide-scrollbars \
  --virtual-time-budget=600000 --screenshot="$2" "http://127.0.0.1:8765/tests/ui_shot.html?screen=$1&y=${3:-0}&open=$5" 2>/dev/null
rm -rf "$P"
