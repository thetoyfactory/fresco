#!/usr/bin/env bash
# Build, sign, install and launch the Fresco TV app (tv/) on the Frame.
# The API is deployed separately: `vercel deploy --prod`.
# Usage: ./deploy.sh            (defaults below)
#        TV_IP=1.2.3.4 CERT=MyProfile ./deploy.sh
set -euo pipefail

TV_IP="${TV_IP:-192.168.1.138}"
CERT="${CERT:-SamsungProfile}"
APP_ID="FrscoTV001.FrescoTV"
TIZEN_HOME="${TIZEN_HOME:-$HOME/code/tizen-studio}"
export PATH="$TIZEN_HOME/tools:$TIZEN_HOME/tools/ide/bin:$PATH"

cd "$(dirname "$0")"

[ -f tv/js/config.js ] || { echo "Missing tv/js/config.js (copy tv/js/config.example.js)"; exit 1; }

# Stage the TV app, minus the example config.
BUILD=.build
rm -rf "$BUILD" && mkdir -p "$BUILD"
cp -R tv/. "$BUILD"/
rm -f "$BUILD/js/config.example.js"

# sdb sometimes gets stuck; restart it if it can't see the TV.
if ! sdb connect "$TV_IP" >/dev/null 2>&1 || ! sdb devices | grep -q "$TV_IP"; then
    echo "Restarting sdb…"
    sdb kill-server >/dev/null 2>&1 || true
    pkill -f 'sdb fork-server' 2>/dev/null || true
    sleep 1
    sdb connect "$TV_IP"
fi
TARGET="$(sdb devices | awk -v ip="$TV_IP" 'index($1, ip) {print $3}')"
[ -n "$TARGET" ] || { echo "TV $TV_IP not connected. Is Developer Mode on?"; exit 1; }

tizen package -t wgt -s "$CERT" -- "$BUILD"
# The TV installer chokes on spaces in the file name ("Fresco TV.wgt").
mv "$BUILD"/*.wgt "$BUILD/FrescoTV.wgt"

tizen install -n FrescoTV.wgt -t "$TARGET" -- "$BUILD"
tizen run -p "$APP_ID" -t "$TARGET"
