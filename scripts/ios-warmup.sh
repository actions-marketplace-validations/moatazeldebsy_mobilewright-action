#!/usr/bin/env bash
# The first app launches on a just-booted simulator can take longer than MobileWright's
# fixed 60s RPC timeout, and sometimes MobileWright's agent doesn't come up at all.
# Open and close an app once, then take a screenshot through MobileWright. If the
# screenshot fails, the agent isn't responding: reinstall it and try again (3 tries).
# Failures only warn. Run from working-directory (uses the project's mobilewright).
# Env: UDID, RUNNER_TEMP, WARMUP_PAUSE (seconds between tries, default 5)
set -uo pipefail

start=$SECONDS
xcrun simctl launch "$UDID" com.apple.Preferences >/dev/null \
  && xcrun simctl terminate "$UDID" com.apple.Preferences \
  || echo "::warning::Could not open the Settings app to warm up the simulator."

log="$RUNNER_TEMP/mobilewright-warmup.log"
tries=3
for ((attempt = 1; attempt <= tries; attempt++)); do
  if npx --no-install mobilewright screenshot --device "$UDID" --output "$RUNNER_TEMP/mobilewright-warmup.png" >"$log" 2>&1; then
    echo "Simulator warmed up in $((SECONDS - start))s"
    exit 0
  fi
  echo "::warning::Warm-up screenshot through MobileWright failed (attempt $attempt of $tries): $(grep -v '^\s*$' "$log" | tail -1)"
  if (( attempt < tries )); then
    echo "Reinstalling the MobileWright agent on the simulator."
    npx --no-install mobilewright install --device "$UDID" >/dev/null 2>&1 || true
    sleep "${WARMUP_PAUSE:-5}"
  fi
done
echo "::warning::MobileWright's agent on the simulator still isn't responding after $tries tries; the tests will likely fail."
