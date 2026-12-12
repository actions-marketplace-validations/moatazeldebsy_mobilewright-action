#!/usr/bin/env bash
# Runs inside the emulator step: installs the app (optional), then the tests.
# When tests fail, saves logcat to DEVICE_LOGS_DIR before the emulator shuts down.
# Env: APP (optional .apk path), TEST_COMMAND, SHARD (optional), DEVICE_LOGS_DIR (optional)
set -euo pipefail

# A slow CI emulator can show "<app> isn't responding" popups over the app under test.
adb shell settings put global hide_error_dialogs 1 || echo "::warning::Could not turn off system error dialogs."

if [[ -n "${APP:-}" ]]; then
  echo "Installing $APP"
  adb install -r "$APP"
fi

status=0
bash "$(dirname "${BASH_SOURCE[0]}")/run-tests.sh" || status=$?

if (( status != 0 )) && [[ -n "${DEVICE_LOGS_DIR:-}" ]]; then
  mkdir -p "$DEVICE_LOGS_DIR"
  adb logcat -d > "$DEVICE_LOGS_DIR/logcat.txt" 2>&1 || true
  echo "Saved device log (logcat) for the failed run."
fi
exit "$status"
