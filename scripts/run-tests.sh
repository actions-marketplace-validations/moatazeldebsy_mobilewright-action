#!/usr/bin/env bash
# Runs the user's test command. Adds --shard when sharding, the html+junit reporters
# (plus blob when sharding) when the command sets none, and --config when the action
# generated one.
# Env: TEST_COMMAND, SHARD (optional, N/M), MW_CONFIG (optional), PLAYWRIGHT_JUNIT_OUTPUT_FILE,
#      PLATFORM, DEVICE_INFO (for the header), RUNNER_DEBUG (1 = run doctor first)
set -euo pipefail

echo "MobileWright run: platform=${PLATFORM:-?} device=${DEVICE_INFO:-?} shard=${SHARD:-none} node=$(node -v)"

if [[ "${RUNNER_DEBUG:-}" == "1" ]]; then
  echo "::group::mobilewright doctor (debug logging is on)"
  npx --no-install mobilewright doctor || true
  echo "::endgroup::"
fi

# A JUnit file left from an earlier run (self-hosted runners) would be reported as this run's.
rm -f "${PLAYWRIGHT_JUNIT_OUTPUT_FILE:-}"

cmd="$TEST_COMMAND"
# Drop trailing whitespace and newlines (YAML block scalars add one).
cmd="${cmd%"${cmd##*[![:space:]]}"}"
if [[ -n "${SHARD:-}" ]]; then
  cmd="$cmd --shard=$SHARD"
fi
if [[ ! "$cmd" =~ (^|[[:space:]])--reporter([=[:space:]]|$) ]]; then
  reporters="html,junit"
  if [[ -n "${SHARD:-}" ]]; then reporters="$reporters,blob"; fi
  cmd="$cmd --reporter $reporters"
fi
if [[ -n "${MW_CONFIG:-}" ]]; then
  cmd="$cmd --config $(printf '%q' "$MW_CONFIG")"
fi
bash -c "$cmd"
