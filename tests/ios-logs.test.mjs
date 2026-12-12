import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'ios-logs.sh');

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'ios-logs-'));
  writeFileSync(join(dir, 'xcrun'), `#!/bin/sh\necho "$@" >> "${join(dir, 'xcrun.log')}"\necho "log line"\n`, { mode: 0o755 });
  const crashes = join(dir, 'crashes');
  mkdirSync(crashes);
  writeFileSync(join(crashes, 'old.ips'), 'old');
  execFileSync('touch', ['-t', '202001010000', join(crashes, 'old.ips')]);
  writeFileSync(join(crashes, 'new.ips'), 'new');
  return { dir, crashes, logs: join(dir, 'device logs') };
}

const run = (dir, env) => spawnSync('bash', [script], { encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, ...env } });

test('collects the simulator log from boot time and crash reports since boot', () => {
  const { dir, crashes, logs } = setup();
  const r = run(dir, { UDID: 'U1', LOGS_DIR: logs, BOOTED_AT: '2025-01-01 00:00:00', CRASH_DIR: crashes });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(readFileSync(join(dir, 'xcrun.log'), 'utf8').trim(), 'simctl spawn U1 log show --start 2025-01-01 00:00:00 --style compact');
  assert.match(readFileSync(join(logs, 'simulator.log'), 'utf8'), /log line/);
  assert.deepEqual(readdirSync(logs).sort(), ['new.ips', 'simulator.log']);
});

test('falls back to the last 30 minutes without a boot time', () => {
  const { dir, crashes, logs } = setup();
  const r = run(dir, { UDID: 'U1', LOGS_DIR: logs, BOOTED_AT: '', CRASH_DIR: crashes });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(readFileSync(join(dir, 'xcrun.log'), 'utf8'), /log show --last 30m --style compact/);
});

test('a failing log command does not fail the step', () => {
  const { dir, crashes, logs } = setup();
  writeFileSync(join(dir, 'xcrun'), '#!/bin/sh\nexit 5\n', { mode: 0o755 });
  assert.equal(run(dir, { UDID: 'U1', LOGS_DIR: logs, BOOTED_AT: '', CRASH_DIR: crashes }).status, 0);
});

test("also saves mobilecli's daemon log, where MobileWright's device connection errors show up", () => {
  const { dir, logs } = setup();
  const daemonLog = join(dir, 'daemon.log');
  writeFileSync(daemonLog, 'websocket closed');
  const r = run(dir, { UDID: 'U', LOGS_DIR: logs, CRASH_DIR: join(dir, 'none'), MOBILECLI_LOG: daemonLog });
  assert.equal(r.status, 0);
  assert.equal(readFileSync(join(logs, 'mobilecli-daemon.log'), 'utf8'), 'websocket closed');
});

test('a missing mobilecli log is fine', () => {
  const { dir, logs } = setup();
  const r = run(dir, { UDID: 'U', LOGS_DIR: logs, CRASH_DIR: join(dir, 'none'), MOBILECLI_LOG: join(dir, 'nope.log') });
  assert.equal(r.status, 0);
  assert.ok(!readdirSync(logs).includes('mobilecli-daemon.log'));
});
