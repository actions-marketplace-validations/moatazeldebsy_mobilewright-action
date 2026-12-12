import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'ios-warmup.sh');

// Fake xcrun and npx that log their calls; FAIL=<tool> makes that tool exit 1.
// SHOT_FAILS=N makes the first N mobilewright screenshots fail.
function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'warmup-'));
  const log = join(dir, 'calls.log');
  const shots = join(dir, 'shots');
  writeFileSync(join(dir, 'xcrun'), `#!/bin/sh\necho "xcrun $*" >> "${log}"\n[ "$FAIL" = xcrun ] && exit 1\nexit 0\n`, { mode: 0o755 });
  writeFileSync(join(dir, 'npx'), `#!/bin/sh
echo "npx $*" >> "${log}"
[ "$FAIL" = npx ] && { echo "agent not ready" >&2; exit 1; }
case "$*" in *screenshot*)
  n=$(cat "${shots}" 2>/dev/null || echo 0); n=$((n + 1)); echo $n > "${shots}"
  [ "$n" -le "\${SHOT_FAILS:-0}" ] && { echo "Error: timed out waiting for DeviceKit agent" >&2; exit 1; } ;;
esac
exit 0
`, { mode: 0o755 });
  return { dir, log };
}
const run = (dir, env) => spawnSync('bash', [script], { cwd: dir, encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, UDID: 'U-1', RUNNER_TEMP: dir, WARMUP_PAUSE: '0', ...env } });
const shot = (dir) => `npx --no-install mobilewright screenshot --device U-1 --output ${join(dir, 'mobilewright-warmup.png')}`;
const reinstall = 'npx --no-install mobilewright install --device U-1';

test('opens and closes an app, then takes a screenshot through MobileWright', () => {
  const { dir, log } = setup();
  const r = run(dir);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n'), [
    'xcrun simctl launch U-1 com.apple.Preferences',
    'xcrun simctl terminate U-1 com.apple.Preferences',
    shot(dir),
  ]);
  assert.match(r.stdout, /Simulator warmed up in \d+s/);
});

test('a failed warm-up only warns: the tests still run', () => {
  for (const tool of ['xcrun', 'npx']) {
    const { dir } = setup();
    const r = run(dir, { FAIL: tool });
    assert.equal(r.status, 0, tool);
    assert.match(r.stdout, /::warning::/, tool);
  }
});

test('reinstalls the agent and tries again when the warm-up screenshot fails', () => {
  const { dir, log } = setup();
  const r = run(dir, { SHOT_FAILS: '1' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n').slice(2), [shot(dir), reinstall, shot(dir)]);
  assert.match(r.stdout, /::warning::.*attempt 1 of 3.*DeviceKit agent/);
  assert.match(r.stdout, /Simulator warmed up/);
});

test('gives up after 3 tries with a clear warning', () => {
  const { dir, log } = setup();
  const r = run(dir, { SHOT_FAILS: '9' });
  assert.equal(r.status, 0);
  assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n').slice(2), [shot(dir), reinstall, shot(dir), reinstall, shot(dir)]);
  assert.match(r.stdout, /::warning::MobileWright's agent on the simulator still isn't responding after 3 tries/);
});
