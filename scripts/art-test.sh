#!/usr/bin/env bash
# Test whether this computer can put a picture into the Frame's Art Mode.
# Usage: scripts/art-test.sh [--no-upload | --raw]      (TV_IP=... to override)
set -euo pipefail
cd "$(dirname "$0")"

HOME_DIR="$HOME/.cache/fresco"
VENV="$HOME_DIR/frame-venv"
mkdir -p "$HOME_DIR"

if [ ! -x "$VENV/bin/python" ]; then
  echo "Setting up Python (one time)…"
  python3 -m venv "$VENV"
  "$VENV/bin/pip" install -q samsungframetv==4.4.0
fi

# A test picture: any 16:9 JPEG. Uses one Fresco made if there's no test.jpg yet.
[ -f "$HOME_DIR/test.jpg" ] || cp ../tv/img/styles/cinematic.jpg "$HOME_DIR/test.jpg"

if [ "${1:-}" = "--raw" ]; then
  "$VENV/bin/python" art_raw.py
else
  "$VENV/bin/python" art_test.py "$@"
fi
