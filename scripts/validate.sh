#!/usr/bin/env bash
# Checks the action's inputs against the runner before anything is installed.
# Env: PLATFORM, RUNNER_OS, APP (optional, relative to WORKING_DIRECTORY), WORKING_DIRECTORY
set -euo pipefail

fail() { echo "::error::$1"; exit 1; }

case "${PLATFORM:-}" in
  android) [[ "${RUNNER_OS:-}" == "Linux" ]] || fail "Android emulator needs an ubuntu runner (runs-on: ubuntu-latest), got ${RUNNER_OS:-unknown}." ;;
  ios)     [[ "${RUNNER_OS:-}" == "macOS" ]] || fail "iOS simulators need a macOS runner (runs-on: macos-latest), got ${RUNNER_OS:-unknown}." ;;
  *)       fail "platform must be 'android' or 'ios', got '${PLATFORM:-}'." ;;
esac

[[ -d "${WORKING_DIRECTORY:-.}" ]] || fail "working-directory not found: ${WORKING_DIRECTORY}"

if [[ -n "${APP:-}" ]]; then
  app_path="$APP"
  [[ "$app_path" == /* ]] || app_path="${WORKING_DIRECTORY:-.}/$APP"
  if [[ "$PLATFORM" == "ios" ]]; then
    [[ "$APP" == *.ipa ]] && fail "iOS simulators need a .app (or a zipped .app), not an .ipa: $APP"
    [[ "$APP" == *.app || "$APP" == *.zip ]] || fail "iOS app must be a .app folder or a .zip of one: $APP"
  else
    [[ "$APP" == *.apk ]] || fail "Android needs an .apk: $APP"
  fi
  [[ -e "$app_path" ]] || fail "app not found: $app_path"
fi

echo "Inputs OK: platform=$PLATFORM runner=$RUNNER_OS${APP:+ app=$APP}"
