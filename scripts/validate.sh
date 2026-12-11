#!/usr/bin/env bash
# Checks the action's inputs against the runner before anything is installed.
# Env: PLATFORM, RUNNER_OS, APP (optional, relative to WORKING_DIRECTORY), WORKING_DIRECTORY,
#      MOBILENEXT_API_KEY (mobilenext only), SHARD (optional, N/M)
set -euo pipefail

fail() { echo "::error::$1"; exit 1; }

# Hide the API key in logs even when it wasn't passed from a secret.
if [[ -n "${MOBILENEXT_API_KEY:-}" ]]; then echo "::add-mask::$MOBILENEXT_API_KEY"; fi

case "${PLATFORM:-}" in
  android) [[ "${RUNNER_OS:-}" == "Linux" ]] || fail "Android emulator needs an ubuntu runner (runs-on: ubuntu-latest), got ${RUNNER_OS:-unknown}." ;;
  ios)     [[ "${RUNNER_OS:-}" == "macOS" ]] || fail "iOS simulators need a macOS runner (runs-on: macos-latest), got ${RUNNER_OS:-unknown}." ;;
  mobilenext)
    [[ -n "${MOBILENEXT_API_KEY:-}" ]] || fail "platform 'mobilenext' needs mobilenext-api-key (e.g. \${{ secrets.MOBILENEXT_API_KEY }})."
    [[ -z "${APP:-}" ]] || fail "The app input isn't used with Mobile Next Cloud: use installApps in your mobilewright.config instead." ;;
  *)       fail "platform must be 'android', 'ios' or 'mobilenext', got '${PLATFORM:-}'." ;;
esac

if [[ -n "${SHARD:-}" ]]; then
  # 10# reads "08" as decimal 8 (bash would otherwise treat it as octal).
  if [[ ! "$SHARD" =~ ^([0-9]+)/([0-9]+)$ ]] || (( 10#${BASH_REMATCH[1]} < 1 || 10#${BASH_REMATCH[2]} < 1 || 10#${BASH_REMATCH[1]} > 10#${BASH_REMATCH[2]} )); then
    fail "shard must look like 1/3 (this machine's number / total), got '$SHARD'."
  fi
fi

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
