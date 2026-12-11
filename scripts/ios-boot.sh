#!/usr/bin/env bash
# Boots an iOS simulator and waits until it is ready.
# Env: IOS_DEVICE (optional name). Writes udid=<udid> to $GITHUB_OUTPUT.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

udid="$(xcrun simctl list devices available -j | node "$here/pick-simulator.mjs")" || { echo "$udid"; exit 1; }
if ! xcrun simctl list devices | grep -q "$udid) (Booted)"; then
  xcrun simctl boot "$udid"
fi
xcrun simctl bootstatus "$udid" -b
echo "udid=$udid" >> "${GITHUB_OUTPUT:-/dev/stdout}"
