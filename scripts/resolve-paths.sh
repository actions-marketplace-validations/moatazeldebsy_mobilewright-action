#!/usr/bin/env bash
# Works out paths and artifact names for the rest of the action. Run from working-directory.
# Env: PLATFORM, REPORT_PATH, REPORT_NAME, SHARD, CACHE, RUNNER_TEMP, RUNNER_DEBUG,
#      AVD_CONFIG (api-target-arch-profile), ANDROID_HOME, ImageOS, ImageVersion, MERGE_REPORTS
# Writes to $GITHUB_OUTPUT: junit-path, report-path, artifact, logs-artifact, logs-dir, npm-cache,
#   avd-key, blob-path, blob-artifact (shard runs), blob-pattern, blob-dir (merge mode)
set -euo pipefail

# Emulator snapshots can break when the runner image or emulator changes, so both go in the key.
avd_key() {
  local emu=unknown props="${ANDROID_HOME:-}/emulator/source.properties"
  if [[ -f "$props" ]]; then emu="$(sed -n 's/^Pkg.Revision=//p' "$props")"; fi
  echo "mobilewright-avd-${AVD_CONFIG:-}-${ImageOS:-unknown}-${ImageVersion:-unknown}-emu${emu:-unknown}"
}

name="${REPORT_NAME:-mobilewright-report-$PLATFORM}"
logs="${REPORT_NAME:+$REPORT_NAME-device-logs}"
logs="${logs:-mobilewright-device-logs-$PLATFORM}"
# Blob names follow report-name too, so two sharded jobs (e.g. a matrix) don't collide.
blob_prefix="mobilewright-blob-$PLATFORM"
if [[ -n "${REPORT_NAME:-}" ]]; then blob_prefix="$REPORT_NAME-blob"; fi
blob=""
if [[ -n "${SHARD:-}" ]]; then
  suffix="-shard-${SHARD%/*}-of-${SHARD#*/}"
  name="$name$suffix"
  logs="$logs$suffix"
  blob="$blob_prefix$suffix"
fi
if [[ "${MERGE_REPORTS:-}" == "true" ]]; then
  name="${REPORT_NAME:-mobilewright-report-$PLATFORM-merged}"
fi

{
  echo "junit-path=$PWD/mobilewright-results/junit.xml"
  echo "report-path=$PWD/$REPORT_PATH"
  echo "artifact=$name"
  echo "logs-artifact=$logs"
  echo "logs-dir=$RUNNER_TEMP/mobilewright-device-logs"
  if [[ "${CACHE:-}" == "true" && -f package-lock.json ]]; then echo "npm-cache=npm"; fi
  echo "avd-key=$(avd_key)"
  echo "blob-path=$PWD/blob-report"
  if [[ -n "$blob" ]]; then echo "blob-artifact=$blob"; fi
  echo "blob-pattern=$blob_prefix-shard-*"
  echo "blob-dir=$RUNNER_TEMP/mobilewright-blobs"
} >> "$GITHUB_OUTPUT"

# "Re-run with debug logging" also turns on MobileWright's own debug output.
if [[ "${RUNNER_DEBUG:-}" == "1" ]]; then echo "DEBUG=mw:*" >> "$GITHUB_ENV"; fi
