#!/usr/bin/env bash
# Saves the simulator's system log, crash reports and mobilecli's daemon log (MobileWright's
# connection to the device) for a failed run. Never fails the step.
# Env: UDID, LOGS_DIR, BOOTED_AT (optional "YYYY-MM-DD HH:MM:SS"),
#      CRASH_DIR (default ~/Library/Logs/DiagnosticReports), MOBILECLI_LOG (default ~/.mobilecli/daemon.log)
set -uo pipefail

mkdir -p "$LOGS_DIR"
if [[ -n "${BOOTED_AT:-}" ]]; then
  range=(--start "$BOOTED_AT")
else
  range=(--last 30m)
fi
xcrun simctl spawn "$UDID" log show "${range[@]}" --style compact > "$LOGS_DIR/simulator.log" 2>&1

crash_dir="${CRASH_DIR:-$HOME/Library/Logs/DiagnosticReports}"
if [[ -d "$crash_dir" ]]; then
  if [[ -n "${BOOTED_AT:-}" ]]; then
    find "$crash_dir" -name '*.ips' -newermt "$BOOTED_AT" -exec cp {} "$LOGS_DIR/" \;
  else
    find "$crash_dir" -name '*.ips' -mmin -30 -exec cp {} "$LOGS_DIR/" \;
  fi
fi
mobilecli_log="${MOBILECLI_LOG:-${HOME:-}/.mobilecli/daemon.log}"
if [[ -f "$mobilecli_log" ]]; then cp "$mobilecli_log" "$LOGS_DIR/mobilecli-daemon.log"; fi
echo "Saved simulator log, crash reports and mobilecli log for the failed run."
exit 0
