#!/usr/bin/env bash
# Runs the user's test command, adding --shard when sharding.
# Env: TEST_COMMAND, SHARD (optional, N/M), PLAYWRIGHT_JUNIT_OUTPUT_FILE,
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
bash -c "$cmd"
