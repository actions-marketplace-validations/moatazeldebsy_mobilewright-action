#!/usr/bin/env bash
# Runs the user's test command. Adds --shard when sharding, the html+junit reporters
# (plus blob when sharding) when the command sets none, and --config when the action
# generated one. With a generated config the reporters go in MW_REPORTERS instead of
# --reporter, which would replace the reporter MobileWright uses to upload results to a device cloud.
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
reporter_flag='(^|[[:space:]])--reporter([=[:space:]]|$)'
user_reporter=false
if [[ "$cmd" =~ $reporter_flag ]]; then user_reporter=true; fi
if [[ "$user_reporter" == false ]]; then
  reporters="html,junit"
  if [[ -n "${SHARD:-}" ]]; then reporters="$reporters,blob"; fi
  if [[ -n "${MW_CONFIG:-}" ]]; then
    export MW_REPORTERS="$reporters"
  else
    cmd="$cmd --reporter $reporters"
  fi
fi
case "${PLATFORM:-}" in
  mobilenext)   cloud="Mobile Next" ;;
  browserstack) cloud="BrowserStack" ;;
  saucelabs)    cloud="Sauce Labs" ;;
  testingbot)   cloud="TestingBot" ;;
  lambdatest)   cloud="LambdaTest" ;;
  *)            cloud="" ;;
esac
if [[ -n "$cloud" && "$cmd" =~ $reporter_flag ]]; then
  if [[ "$user_reporter" == true ]]; then
    echo "::warning::--reporter in test-command replaces the reporter MobileWright uses to upload results, so this run's results may not show in the $cloud dashboard. Leave --reporter out (the action adds html and junit) or set reporters in your config."
  else
    echo "::warning::Without the generated config the action passes --reporter html,junit, which replaces the reporter MobileWright uses to upload results, so this run's results may not show in the $cloud dashboard. Keep cloud-auto-config on to keep the upload."
  fi
fi
if [[ -n "${MW_CONFIG:-}" ]]; then
  cmd="$cmd --config $(printf '%q' "$MW_CONFIG")"
fi
status=0
# GitHub cancels a step by signalling only this script, then force-kills what is left, so the
# test command would never hear of it and a device cloud would show the run as running forever.
# Run it as its own job (process group) and pass a cancel on to the whole group, like Ctrl+C,
# so MobileWright can stop and report the run as ended.
set -m
bash -c "$cmd" &
child=$!
trap 'kill -INT -- "-$child" 2>/dev/null || true' INT TERM
while :; do
  wait "$child" && status=0 || status=$?
  # A trapped signal interrupts wait; keep waiting until the test command itself has exited.
  kill -0 "$child" 2>/dev/null || break
done
trap - INT TERM
# The generated Mobile Next config isn't needed after the run; don't leave it in the project.
if [[ -n "${MW_CONFIG:-}" ]]; then rm -f "$MW_CONFIG"; fi
exit "$status"
