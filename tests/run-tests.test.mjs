import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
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
  assert.equal(run(dir, { TEST_COMMAND: `${recorder(dir)} --reporter=list` }).status, 0);
  assert.equal(readFileSync(join(dir, 'args.txt'), 'utf8').trim(), '--reporter=list');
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
  assert.equal(run(dir, { TEST_COMMAND: `sh -c 'exit 4' x` }).status, 4);
});

test('prints a header with platform, device and shard', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  const r = run(dir, { TEST_COMMAND: 'true', PLATFORM: 'ios', DEVICE_INFO: 'iPhone 17 (iOS 26.1)', SHARD: '1/2' });
  assert.match(r.stdout, /MobileWright run: platform=ios device=iPhone 17 \(iOS 26\.1\) shard=1\/2 node=v\d+/);
});

test('runs mobilewright doctor first when the run has debug logging on', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  writeFileSync(join(dir, 'npx'), `#!/bin/sh\necho "npx $@" >> "${join(dir, 'npx.log')}"\n`, { mode: 0o755 });
  const r = spawnSync('bash', [script], { cwd: dir, encoding: 'utf8',
    env: { PATH: `${dir}:${process.env.PATH}`, TEST_COMMAND: 'true', RUNNER_DEBUG: '1', PLAYWRIGHT_JUNIT_OUTPUT_FILE: join(dir, 'j.xml') } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(readFileSync(join(dir, 'npx.log'), 'utf8'), /npx --no-install mobilewright doctor/);
});

const argsOf = (dir) => readFileSync(join(dir, 'args.txt'), 'utf8').trim().split('\n');

test('adds the html and junit reporters when the command has none', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  assert.equal(run(dir, { TEST_COMMAND: recorder(dir) }).status, 0);
  assert.deepEqual(argsOf(dir), ['--reporter', 'html,junit']);
});

test('adds the blob reporter too when sharding, so shards can be merged', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  assert.equal(run(dir, { TEST_COMMAND: recorder(dir), SHARD: '1/2' }).status, 0);
  assert.deepEqual(argsOf(dir), ['--shard=1/2', '--reporter', 'html,junit,blob']);
});

test('leaves the reporters alone when the command sets its own', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  assert.equal(run(dir, { TEST_COMMAND: `${recorder(dir)} --reporter=list`, SHARD: '1/2' }).status, 0);
  assert.deepEqual(argsOf(dir), ['--reporter=list', '--shard=1/2']);
});

test('adds --config when the action generated one (Mobile Next)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  assert.equal(run(dir, { TEST_COMMAND: `${recorder(dir)} --reporter list`, MW_CONFIG: '/w/my dir/mn.config.ts' }).status, 0);
  assert.deepEqual(argsOf(dir), ['--reporter', 'list', '--config', '/w/my dir/mn.config.ts']);
});

test('with the generated Mobile Next config, reporters go through the config (MW_REPORTERS), not --reporter', () => {
  // A CLI --reporter would replace the reporter MobileWright adds to upload results to Mobile Next.
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  const cmd = `bash -c 'printf "%s\\n" "$MW_REPORTERS" "$@" > "${join(dir, 'args.txt')}"' rec`;
  assert.equal(run(dir, { TEST_COMMAND: cmd, SHARD: '1/2', MW_CONFIG: '/w/mn.config.ts' }).status, 0);
  assert.deepEqual(argsOf(dir), ['html,junit,blob', '--shard=1/2', '--config', '/w/mn.config.ts']);
});

test('warns that a --reporter on a Mobile Next run turns off the dashboard upload', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  const r = run(dir, { TEST_COMMAND: `${recorder(dir)} --reporter list`, PLATFORM: 'mobilenext', MW_CONFIG: '/w/mn.config.ts' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /::warning::.*Mobile Next dashboard/);
});

for (const [platform, label] of [['browserstack', 'BrowserStack'], ['saucelabs', 'Sauce Labs'], ['testingbot', 'TestingBot'], ['lambdatest', 'LambdaTest']]) {
  test(`warns that a --reporter on a ${platform} run can turn off the dashboard upload`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'rt-'));
    const r = run(dir, { TEST_COMMAND: `${recorder(dir)} --reporter list`, PLATFORM: platform, MW_CONFIG: '/w/c.config.ts' });
    assert.equal(r.status, 0);
    assert.ok(r.stdout.includes(`the ${label} dashboard`), r.stdout);
  });
}

test('no dashboard warning for local devices', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  const r = run(dir, { TEST_COMMAND: `${recorder(dir)} --reporter list`, PLATFORM: 'android' });
  assert.doesNotMatch(r.stdout, /::warning::/);
});

test('no dashboard warning when the reporters go through the generated config', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  const r = run(dir, { TEST_COMMAND: recorder(dir), PLATFORM: 'mobilenext', MW_CONFIG: '/w/mn.config.ts' });
  assert.doesNotMatch(r.stdout, /::warning::/);
});

test('removes the generated config after the run and keeps the test exit code', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  const cfg = join(dir, 'mobilewright.mobilenext.config.ts');
  writeFileSync(cfg, '');
  const r = run(dir, { TEST_COMMAND: `sh -c 'test -f "${cfg}" && exit 4' x`, MW_CONFIG: cfg });
  assert.equal(r.status, 4, 'the config must exist during the run');
  assert.ok(!existsSync(cfg));
});

test('a cancel (SIGINT) reaches the test command, which can finish its report before the script exits', async () => {
  // GitHub cancels a step by signalling only the step's own process, so without forwarding,
  // MobileWright is force-killed later and never tells the device cloud the run ended.
  const dir = mkdtempSync(join(tmpdir(), 'rt-'));
  const cfg = join(dir, 'mobilewright.mobilenext.config.ts');
  writeFileSync(cfg, '');
  const cmd = `bash -c 'trap "echo interrupted > \\"${join(dir, 'got.txt')}\\"; exit 130" INT; touch "${join(dir, 'ready')}"; for i in $(seq 100); do sleep 0.1; done'`;
  const child = spawn('bash', [script], { cwd: dir,
    env: { PATH: process.env.PATH, SHARD: '', TEST_COMMAND: cmd, MW_CONFIG: cfg, PLAYWRIGHT_JUNIT_OUTPUT_FILE: join(dir, 'j.xml') } });
  const exited = new Promise((resolve) => child.on('exit', (code) => resolve(code)));
  for (let i = 0; i < 100 && !existsSync(join(dir, 'ready')); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(existsSync(join(dir, 'ready')), 'the test command never started');
  child.kill('SIGINT');
  const timeout = setTimeout(() => child.kill('SIGKILL'), 5000);
  const code = await exited;
  clearTimeout(timeout);
  assert.equal(readFileSync(join(dir, 'got.txt'), 'utf8').trim(), 'interrupted');
  assert.equal(code, 130);
  assert.ok(!existsSync(cfg));
});
