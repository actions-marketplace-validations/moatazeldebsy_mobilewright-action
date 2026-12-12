#!/usr/bin/env bash
# The first app launches on a just-booted simulator can take longer than MobileWright's
# fixed 60s RPC timeout. Open and close an app once and take one screenshot through
# MobileWright, so the tests start on a warmed-up simulator. Failures only warn.
# Run from working-directory (uses the project's mobilewright). Env: UDID, RUNNER_TEMP
set -uo pipefail

start=$SECONDS
xcrun simctl launch "$UDID" com.apple.Preferences >/dev/null \
  && xcrun simctl terminate "$UDID" com.apple.Preferences \
  || echo "::warning::Could not open the Settings app to warm up the simulator."
npx --no-install mobilewright screenshot --device "$UDID" --output "$RUNNER_TEMP/mobilewright-warmup.png" >/dev/null \
  || echo "::warning::Could not take a warm-up screenshot through MobileWright."
echo "Simulator warmed up in $((SECONDS - start))s"
