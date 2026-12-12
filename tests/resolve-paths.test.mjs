import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'resolve-paths.sh');

function run(env = {}, { lockfile = false } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'paths dir-')));
  if (lockfile) writeFileSync(join(dir, 'package-lock.json'), '{}');
  const out = join(dir, 'github_output');
  const ghEnv = join(dir, 'github_env');
  writeFileSync(out, '');
  writeFileSync(ghEnv, '');
  const r = spawnSync('bash', [script], {
    cwd: dir, encoding: 'utf8',
    env: { PATH: process.env.PATH, GITHUB_OUTPUT: out, GITHUB_ENV: ghEnv, RUNNER_TEMP: '/tmp/rt',
      PLATFORM: 'android', REPORT_PATH: 'mobilewright-report', REPORT_NAME: '', SHARD: '', CACHE: 'true', ...env },
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const outputs = Object.fromEntries(readFileSync(out, 'utf8').trim().split('\n').filter(Boolean).map((l) => l.split(/=(.*)/s).slice(0, 2)));
  return { dir, outputs, env: readFileSync(ghEnv, 'utf8') };
}

test('default names and absolute paths', () => {
  const { dir, outputs } = run();
  assert.equal(outputs['junit-path'], `${dir}/mobilewright-results/junit.xml`);
  assert.equal(outputs['report-path'], `${dir}/mobilewright-report`);
  assert.equal(outputs.artifact, 'mobilewright-report-android');
  assert.equal(outputs['logs-artifact'], 'mobilewright-device-logs-android');
  assert.equal(outputs['logs-dir'], '/tmp/rt/mobilewright-device-logs');
});

test('shard adds -shard-N-of-M to both artifact names', () => {
  const { outputs } = run({ PLATFORM: 'ios', SHARD: '2/3' });
  assert.equal(outputs.artifact, 'mobilewright-report-ios-shard-2-of-3');
  assert.equal(outputs['logs-artifact'], 'mobilewright-device-logs-ios-shard-2-of-3');
});

test('a custom report-name is used for both artifacts, still with the shard suffix', () => {
  const { outputs } = run({ REPORT_NAME: 'my report', SHARD: '1/2' });
  assert.equal(outputs.artifact, 'my report-shard-1-of-2');
  assert.equal(outputs['logs-artifact'], 'my report-device-logs-shard-1-of-2');
});

test('npm cache only with cache=true and a package-lock.json', () => {
  assert.equal(run({}, { lockfile: true }).outputs['npm-cache'], 'npm');
  assert.equal(run({}, { lockfile: false }).outputs['npm-cache'], undefined);
  assert.equal(run({ CACHE: 'false' }, { lockfile: true }).outputs['npm-cache'], undefined);
});

test('debug logging turns on MobileWright debug output', () => {
  assert.match(run({ RUNNER_DEBUG: '1' }).env, /^DEBUG=mw:\*$/m);
  assert.doesNotMatch(run().env, /DEBUG=/);
});

test('the emulator snapshot cache key includes the runner image and emulator versions', () => {
  const sdk = mkdtempSync(join(tmpdir(), 'sdk-'));
  mkdirSync(join(sdk, 'emulator'));
  writeFileSync(join(sdk, 'emulator', 'source.properties'), 'Pkg.Desc=Android Emulator\nPkg.Revision=35.2.10\n');
  const { outputs } = run({ ANDROID_HOME: sdk, ImageOS: 'ubuntu24', ImageVersion: '20261208.1',
    AVD_CONFIG: '34-google_apis-x86_64-pixel_6' });
  assert.equal(outputs['avd-key'], 'mobilewright-avd-34-google_apis-x86_64-pixel_6-ubuntu24-20261208.1-emu35.2.10');
});

test('the cache key still works without an Android SDK or image info', () => {
  const { outputs } = run({ AVD_CONFIG: '34-google_apis-x86_64-pixel_6' });
  assert.equal(outputs['avd-key'], 'mobilewright-avd-34-google_apis-x86_64-pixel_6-unknown-unknown-emuunknown');
});

test('a shard run also names its blob report for merging', () => {
  const { dir, outputs } = run({ PLATFORM: 'ios', SHARD: '2/3' });
  assert.equal(outputs['blob-path'], `${dir}/blob-report`);
  assert.equal(outputs['blob-artifact'], 'mobilewright-blob-ios-shard-2-of-3');
});

test('a custom report-name also names the blob, so two sharded jobs (e.g. a matrix) do not collide', () => {
  const { outputs } = run({ SHARD: '1/2', REPORT_NAME: 'android-30' });
  assert.equal(outputs['blob-artifact'], 'android-30-blob-shard-1-of-2');
});

test('merge mode names the merged report and where the shard blobs go', () => {
  const { outputs } = run({ MERGE_REPORTS: 'true' });
  assert.equal(outputs.artifact, 'mobilewright-report-android-merged');
  assert.equal(outputs['blob-pattern'], 'mobilewright-blob-android-shard-*');
  assert.equal(outputs['blob-dir'], '/tmp/rt/mobilewright-blobs');
});

test('merge mode with a custom report-name collects that name\'s blobs and uses the name as is', () => {
  const { outputs } = run({ MERGE_REPORTS: 'true', REPORT_NAME: 'android-30' });
  assert.equal(outputs.artifact, 'android-30');
  assert.equal(outputs['blob-pattern'], 'android-30-blob-shard-*');
});
