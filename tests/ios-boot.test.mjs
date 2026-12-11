import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, '..', 'scripts', 'ios-boot.sh');
const fixture = join(here, 'fixtures', 'simctl-devices.json');

// Fake xcrun: JSON device list from the fixture, a text list with the given
// booted udid, and every other call recorded in calls.log.
function setup({ booted = '' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ios-boot-'));
  writeFileSync(join(dir, 'xcrun'), `#!/bin/sh
case "$*" in
  "simctl list devices available -j") cat "${fixture}" ;;
  "simctl list devices") echo "    iPhone 17 (I17-26) (Shutdown)"; [ -n "${booted}" ] && echo "    iPhone 16 Pro (${booted}) (Booted)" ;;
  *) echo "$*" >> "${join(dir, 'calls.log')}" ;;
esac
`, { mode: 0o755 });
  writeFileSync(join(dir, 'out'), '');
  return dir;
}

const run = (dir, env) => spawnSync('bash', [script], {
  encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, GITHUB_OUTPUT: join(dir, 'out'), IOS_DEVICE: '', ...env },
});
const calls = (dir) => (existsSync(join(dir, 'calls.log')) ? readFileSync(join(dir, 'calls.log'), 'utf8') : '');

test('start boots the picked simulator and writes udid and device', () => {
  const dir = setup();
  const r = run(dir, { MODE: 'start' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(calls(dir).trim(), 'simctl boot I17-26');
  const out = readFileSync(join(dir, 'out'), 'utf8');
  assert.match(out, /^udid=I17-26$/m);
  assert.match(out, /^device=iPhone 17 \(iOS 26\.1\)$/m);
});

test('start does not boot a simulator that is already booted', () => {
  const dir = setup({ booted: 'I16P-18' });
  const r = run(dir, { MODE: 'start', IOS_DEVICE: 'iPhone 16 Pro' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(calls(dir), '');
  assert.match(readFileSync(join(dir, 'out'), 'utf8'), /^udid=I16P-18$/m);
});

test('start with an unknown device fails with the list of simulators', () => {
  const dir = setup();
  const r = run(dir, { MODE: 'start', IOS_DEVICE: 'iPhone 99' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /::error::No available simulator named "iPhone 99"/);
  assert.equal(calls(dir), '');
});

test('wait runs bootstatus for the udid inside a log group', () => {
  const dir = setup();
  const r = run(dir, { MODE: 'wait', UDID: 'I17-26' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(calls(dir).trim(), 'simctl bootstatus I17-26 -b');
  assert.match(r.stdout, /^::group::Simulator boot status$/m);
  assert.match(r.stdout, /^::endgroup::$/m);
});

test('an unknown MODE fails', () => {
  const r = run(setup(), { MODE: 'boot' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /::error::MODE must be 'start' or 'wait'/);
});

test('start records when the simulator was booted', () => {
  const dir = setup();
  assert.equal(run(dir, { MODE: 'start' }).status, 0);
  assert.match(readFileSync(join(dir, 'out'), 'utf8'), /^booted-at=\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/m);
});
