#!/usr/bin/env bash
# Boots an iOS simulator in two phases, so it can start while dependencies install.
#   MODE=start: pick a simulator (IOS_DEVICE optional) and start booting it;
#               writes udid=<udid> and device=<name (iOS x.y)> to $GITHUB_OUTPUT
#   MODE=wait:  wait until simulator UDID has finished booting
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

case "${MODE:-}" in
  start)
    picked="$(xcrun simctl list devices available -j | node "$here/pick-simulator.mjs")" || { echo "$picked"; exit 1; }
    IFS=$'\t' read -r udid device <<< "$picked"
    if ! xcrun simctl list devices | grep -q "$udid) (Booted)"; then
      xcrun simctl boot "$udid"
    fi
    { echo "udid=$udid"; echo "device=$device"; } >> "${GITHUB_OUTPUT:-/dev/stdout}"
    ;;
  wait)
    echo "::group::Simulator boot status"
    xcrun simctl bootstatus "$UDID" -b
    echo "::endgroup::"
    ;;
  *)
    echo "::error::MODE must be 'start' or 'wait'"; exit 1 ;;
esac
