#!/usr/bin/env bash
# Installs a .app (or a .zip containing one) on a simulator.
# Env: APP (path), UDID
set -euo pipefail

app="$APP"
if [[ "$app" == *.zip ]]; then
  tmp="$(mktemp -d)"
  unzip -q "$app" -d "$tmp"
  app="$(find "$tmp" -maxdepth 2 -name '*.app' -type d -not -path '*/__MACOSX/*' | head -n 1)"
  [[ -n "$app" ]] || { echo "::error::No .app found inside $APP"; exit 1; }
fi
echo "Installing $app on $UDID"
xcrun simctl install "$UDID" "$app"
