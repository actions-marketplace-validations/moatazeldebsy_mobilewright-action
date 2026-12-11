import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'run-tests.sh');
const run = (dir, env) => spawnSync('bash', [script], {
  cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, SHARD: '', PLAYWRIGHT_JUNIT_OUTPUT_FILE: join(dir, 'res', 'junit.xml'), ...env },
});
// A fake test command that records its arguments.
const recorder = (dir) => `bash -c 'printf "%s\\n" "$@" > "${join(dir, 'args.txt')}"' rec`;

test('appends --shard to the test command', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  const r = run(dir, { TEST_COMMAND: `${recorder(dir)} --reporter html`, SHARD: '2/3' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readFileSync(join(dir, 'args.txt'), 'utf8').trim().split('\n'), ['--reporter', 'html', '--shard=2/3']);
});

test('a multi-line test command with a trailing newline still gets the shard', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  const r = run(dir, { TEST_COMMAND: `${recorder(dir)} --reporter html\n`, SHARD: '1/2' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readFileSync(join(dir, 'args.txt'), 'utf8').trim().split('\n'), ['--reporter', 'html', '--shard=1/2']);
});

test('no shard leaves the command unchanged', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  assert.equal(run(dir, { TEST_COMMAND: `${recorder(dir)} a` }).status, 0);
  assert.equal(readFileSync(join(dir, 'args.txt'), 'utf8').trim(), 'a');
});

test('removes a stale JUnit file before running', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  mkdirSync(join(dir, 'res'));
  writeFileSync(join(dir, 'res', 'junit.xml'), 'old');
  assert.equal(run(dir, { TEST_COMMAND: 'true' }).status, 0);
  assert.ok(!existsSync(join(dir, 'res', 'junit.xml')));
});

test('passes the test exit code through', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  assert.equal(run(dir, { TEST_COMMAND: 'exit 4' }).status, 4);
});
