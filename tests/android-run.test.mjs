import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, chmodSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'android-run.sh');

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'android run-'));
  const log = join(dir, 'adb.log');
  writeFileSync(join(dir, 'adb'), `#!/bin/sh\necho "$@" >> "${log}"\n`);
  chmodSync(join(dir, 'adb'), 0o755);
  return { dir, log };
}

const run = (dir, env) => spawnSync('bash', [script], {
  cwd: dir, encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, APP: '', SHARD: '', PLAYWRIGHT_JUNIT_OUTPUT_FILE: join(dir, 'junit.xml'), ...env },
});

test('installs the apk with adb, then runs the test command', () => {
  const { dir, log } = setup();
  const r = run(dir, { APP: 'my app.apk', TEST_COMMAND: 'echo ran > out.txt' });
  assert.equal(r.status, 0);
  assert.match(readFileSync(log, 'utf8'), /^install -r my app\.apk$/m);
  assert.ok(existsSync(join(dir, 'out.txt')));
});

test('skips install when no app is given', () => {
  const { dir, log } = setup();
  assert.equal(run(dir, { TEST_COMMAND: 'true' }).status, 0);
  assert.doesNotMatch(readFileSync(log, 'utf8'), /install/);
});

test('the test command exit code is passed through', () => {
  const { dir } = setup();
  assert.equal(run(dir, { TEST_COMMAND: `sh -c 'exit 3' x` }).status, 3);
});

test('the shard is passed on to the test command', () => {
  const { dir } = setup();
  const r = run(dir, { TEST_COMMAND: `bash -c 'echo "$@" > shard.txt' rec --reporter list`, SHARD: '3/4' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(join(dir, 'shard.txt'), 'utf8').trim(), '--reporter list --shard=3/4');
});

test('saves logcat to DEVICE_LOGS_DIR when tests fail, keeping the exit code', () => {
  const { dir, log } = setup();
  const logs = join(dir, 'device logs');
  const r = run(dir, { TEST_COMMAND: `sh -c 'exit 1' x`, DEVICE_LOGS_DIR: logs });
  assert.equal(r.status, 1);
  assert.match(readFileSync(log, 'utf8'), /^logcat -d$/m);
  assert.ok(existsSync(join(logs, 'logcat.txt')));
});

test('does not collect logcat when tests pass', () => {
  const { dir, log } = setup();
  assert.equal(run(dir, { TEST_COMMAND: 'true', DEVICE_LOGS_DIR: join(dir, 'logs') }).status, 0);
  assert.doesNotMatch(readFileSync(log, 'utf8'), /logcat/);
  assert.ok(!existsSync(join(dir, 'logs')));
});

test('turns off system error dialogs before the tests, so an "isn\'t responding" popup cannot cover the app', () => {
  const { dir, log } = setup();
  assert.equal(run(dir, { TEST_COMMAND: 'true' }).status, 0);
  assert.equal(readFileSync(log, 'utf8').split('\n')[0], 'shell settings put global hide_error_dialogs 1');
});
