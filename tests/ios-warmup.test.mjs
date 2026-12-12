import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'ios-warmup.sh');

// Fake xcrun and npx that log their calls; FAIL=<tool> makes that tool exit 1.
function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'warmup-'));
  const log = join(dir, 'calls.log');
  for (const tool of ['xcrun', 'npx']) {
    writeFileSync(join(dir, tool), `#!/bin/sh\necho "${tool} $*" >> "${log}"\n[ "$FAIL" = "${tool}" ] && exit 1\nexit 0\n`, { mode: 0o755 });
  }
  return { dir, log };
}
const run = (dir, env) => spawnSync('bash', [script], { cwd: dir, encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, UDID: 'U-1', RUNNER_TEMP: dir, ...env } });

test('opens and closes an app, then takes a screenshot through MobileWright', () => {
  const { dir, log } = setup();
  const r = run(dir);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n'), [
    'xcrun simctl launch U-1 com.apple.Preferences',
    'xcrun simctl terminate U-1 com.apple.Preferences',
    `npx --no-install mobilewright screenshot --device U-1 --output ${join(dir, 'mobilewright-warmup.png')}`,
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
