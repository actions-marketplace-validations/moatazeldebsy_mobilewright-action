#!/usr/bin/env bash
# Runs inside the emulator step: installs the app (optional), then the tests.
# Env: APP (optional .apk path), TEST_COMMAND
set -euo pipefail

if [[ -n "${APP:-}" ]]; then
  echo "Installing $APP"
  adb install -r "$APP"
fi
bash -c "$TEST_COMMAND"
