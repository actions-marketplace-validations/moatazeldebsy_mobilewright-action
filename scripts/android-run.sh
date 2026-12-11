#!/usr/bin/env bash
# Runs inside the emulator step: installs the app (optional), then the tests.
# Env: APP (optional .apk path), TEST_COMMAND, SHARD (optional)
set -euo pipefail

if [[ -n "${APP:-}" ]]; then
  echo "Installing $APP"
  adb install -r "$APP"
fi
bash "$(dirname "${BASH_SOURCE[0]}")/run-tests.sh"
