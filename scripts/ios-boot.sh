#!/usr/bin/env bash
# Boots an iOS simulator in two phases, so it can start while dependencies install.
#   MODE=start: pick a simulator (IOS_DEVICE optional) and start booting it; writes udid=<udid> to $GITHUB_OUTPUT
#   MODE=wait:  wait until simulator UDID has finished booting
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

case "${MODE:-}" in
  start)
    udid="$(xcrun simctl list devices available -j | node "$here/pick-simulator.mjs")" || { echo "$udid"; exit 1; }
    if ! xcrun simctl list devices | grep -q "$udid) (Booted)"; then
      xcrun simctl boot "$udid"
    fi
    echo "udid=$udid" >> "${GITHUB_OUTPUT:-/dev/stdout}"
    ;;
  wait)
    xcrun simctl bootstatus "$UDID" -b
    ;;
  *)
    echo "::error::MODE must be 'start' or 'wait'"; exit 1 ;;
esac
