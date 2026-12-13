#!/usr/bin/env bash
# Checks the action's inputs against the runner before anything is installed.
# Env: PLATFORM, RUNNER_OS, APP (optional, relative to WORKING_DIRECTORY), WORKING_DIRECTORY,
#      MOBILENEXT_API_KEY, BROWSERSTACK_USERNAME, BROWSERSTACK_ACCESS_KEY, SAUCE_USERNAME, SAUCE_ACCESS_KEY,
#      TESTINGBOT_KEY, TESTINGBOT_SECRET, LT_USERNAME, LT_ACCESS_KEY (cloud credentials), SHARD (optional, N/M), MERGE_REPORTS (true = merge mode)
set -euo pipefail

fail() { echo "::error::$1"; exit 1; }

platforms="'android', 'ios', 'mobilenext', 'browserstack', 'saucelabs', 'testingbot' or 'lambdatest'"

# Hide cloud credentials in logs even when they weren't passed from a secret.
for secret in MOBILENEXT_API_KEY BROWSERSTACK_ACCESS_KEY SAUCE_ACCESS_KEY TESTINGBOT_SECRET LT_ACCESS_KEY; do
  if [[ -n "${!secret:-}" ]]; then echo "::add-mask::${!secret}"; fi
done

# needs <value> <input name> <secret name>: fails when a cloud credential input is empty.
needs() {
  [[ -n "$1" ]] || fail "platform '$PLATFORM' needs $2 (e.g. \${{ secrets.$3 }})."
}

# Merge mode only combines reports: any runner, no device, no app. The platform names the artifacts.
if [[ "${MERGE_REPORTS:-}" == "true" ]]; then
  [[ "${PLATFORM:-}" =~ ^(android|ios|mobilenext|browserstack|saucelabs|testingbot|lambdatest)$ ]] || fail "platform must be $platforms, got '${PLATFORM:-}'."
  [[ -z "${SHARD:-}" ]] || fail "merge-reports combines all shards; remove the shard input from the merge job."
  [[ -d "${WORKING_DIRECTORY:-.}" ]] || fail "working-directory not found: ${WORKING_DIRECTORY}"
  echo "Inputs OK: merging $PLATFORM shard reports"
  exit 0
fi

case "${PLATFORM:-}" in
  android)
    [[ "${RUNNER_OS:-}" == "Linux" ]] || fail "Android emulator needs an ubuntu runner (runs-on: ubuntu-latest), got ${RUNNER_OS:-unknown}."
    [[ "${RUNNER_ARCH:-X64}" == "X64" ]] || fail "Android emulator needs an x64 Linux runner (runs-on: ubuntu-latest): GitHub's Arm Linux runners have no KVM, got ${RUNNER_ARCH}." ;;
  ios)     [[ "${RUNNER_OS:-}" == "macOS" ]] || fail "iOS simulators need a macOS runner (runs-on: macos-latest), got ${RUNNER_OS:-unknown}." ;;
  mobilenext)
    needs "${MOBILENEXT_API_KEY:-}" mobilenext-api-key MOBILENEXT_API_KEY
    [[ -z "${APP:-}" ]] || fail "The app input isn't used with Mobile Next Cloud: use installApps in your mobilewright.config instead." ;;
  browserstack)
    needs "${BROWSERSTACK_USERNAME:-}" browserstack-username BROWSERSTACK_USERNAME
    needs "${BROWSERSTACK_ACCESS_KEY:-}" browserstack-access-key BROWSERSTACK_ACCESS_KEY
    [[ -z "${APP:-}" ]] || fail "The app input isn't used with BrowserStack: set the BROWSERSTACK_APP env var on the step (a local path, https:// URL or bs:// id) instead." ;;
  saucelabs)
    needs "${SAUCE_USERNAME:-}" saucelabs-username SAUCE_USERNAME
    needs "${SAUCE_ACCESS_KEY:-}" saucelabs-access-key SAUCE_ACCESS_KEY
    [[ -z "${APP:-}" ]] || fail "The app input isn't used with Sauce Labs: use installApps in your mobilewright.config instead." ;;
  testingbot)
    needs "${TESTINGBOT_KEY:-}" testingbot-key TESTINGBOT_KEY
    needs "${TESTINGBOT_SECRET:-}" testingbot-secret TESTINGBOT_SECRET
    [[ -z "${APP:-}" ]] || fail "The app input isn't used with TestingBot: set the apps option of TestingBotDriver in your mobilewright.config instead." ;;
  lambdatest)
    needs "${LT_USERNAME:-}" lambdatest-username LT_USERNAME
    needs "${LT_ACCESS_KEY:-}" lambdatest-access-key LT_ACCESS_KEY
    [[ -z "${APP:-}" ]] || fail "The app input isn't used with LambdaTest: set the TESTMU_APP env var on the step (an lt:// id, local path or https:// URL) instead." ;;
  *)       fail "platform must be $platforms, got '${PLATFORM:-}'." ;;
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
