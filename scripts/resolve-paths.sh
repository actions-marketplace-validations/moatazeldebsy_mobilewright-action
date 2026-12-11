#!/usr/bin/env bash
# Works out paths and artifact names for the rest of the action. Run from working-directory.
# Env: PLATFORM, REPORT_PATH, REPORT_NAME, SHARD, CACHE, RUNNER_TEMP, RUNNER_DEBUG
# Writes to $GITHUB_OUTPUT: junit-path, report-path, artifact, logs-artifact, logs-dir, npm-cache
set -euo pipefail

name="${REPORT_NAME:-mobilewright-report-$PLATFORM}"
logs="${REPORT_NAME:+$REPORT_NAME-device-logs}"
logs="${logs:-mobilewright-device-logs-$PLATFORM}"
if [[ -n "${SHARD:-}" ]]; then
  suffix="-shard-${SHARD%/*}-of-${SHARD#*/}"
  name="$name$suffix"
  logs="$logs$suffix"
fi

{
  echo "junit-path=$PWD/mobilewright-results/junit.xml"
  echo "report-path=$PWD/$REPORT_PATH"
  echo "artifact=$name"
  echo "logs-artifact=$logs"
  echo "logs-dir=$RUNNER_TEMP/mobilewright-device-logs"
  if [[ "${CACHE:-}" == "true" && -f package-lock.json ]]; then echo "npm-cache=npm"; fi
} >> "$GITHUB_OUTPUT"

# "Re-run with debug logging" also turns on MobileWright's own debug output.
if [[ "${RUNNER_DEBUG:-}" == "1" ]]; then echo "DEBUG=mw:*" >> "$GITHUB_ENV"; fi
