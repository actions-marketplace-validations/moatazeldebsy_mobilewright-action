import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'validate.sh');
const work = mkdtempSync(join(tmpdir(), 'with space-'));
mkdirSync(join(work, 'App.app'));
writeFileSync(join(work, 'app.apk'), '');
writeFileSync(join(work, 'App.ipa'), '');

function run(env) {
  const r = spawnSync('bash', [script], {
    cwd: tmpdir(),
    env: { PATH: process.env.PATH, PLATFORM: 'android', RUNNER_OS: 'Linux', APP: '', SHARD: '', MOBILENEXT_API_KEY: '', MERGE_REPORTS: '', WORKING_DIRECTORY: work, ...env },
    encoding: 'utf8',
  });
  return { code: r.status, out: r.stdout + r.stderr };
}

test('android on Linux is accepted', () => assert.equal(run({}).code, 0));
test('ios on macOS is accepted', () => assert.equal(run({ PLATFORM: 'ios', RUNNER_OS: 'macOS' }).code, 0));

test('ios on Linux is rejected', () => {
  const r = run({ PLATFORM: 'ios', RUNNER_OS: 'Linux' });
  assert.equal(r.code, 1);
  assert.match(r.out, /::error::.*iOS simulators need a macOS runner/);
});

test('android on macOS is rejected', () => {
  const r = run({ PLATFORM: 'android', RUNNER_OS: 'macOS' });
  assert.equal(r.code, 1);
  assert.match(r.out, /Android emulator needs an ubuntu runner/);
});

test('unknown platform is rejected', () => {
  const r = run({ PLATFORM: 'web' });
  assert.equal(r.code, 1);
  assert.match(r.out, /platform must be 'android', 'ios', 'mobilenext', 'browserstack', 'saucelabs', 'testingbot' or 'lambdatest'/);
});

test('ios with an .ipa is rejected', () => {
  const r = run({ PLATFORM: 'ios', RUNNER_OS: 'macOS', APP: 'App.ipa' });
  assert.equal(r.code, 1);
  assert.match(r.out, /simulators need a \.app/);
});

test('ios with a .app folder is accepted', () => {
  assert.equal(run({ PLATFORM: 'ios', RUNNER_OS: 'macOS', APP: 'App.app' }).code, 0);
});

test('android with a .app is rejected', () => {
  const r = run({ APP: 'App.app' });
  assert.equal(r.code, 1);
  assert.match(r.out, /needs an \.apk/);
});

test('android with an existing .apk is accepted', () => assert.equal(run({ APP: 'app.apk' }).code, 0));

test('missing app file is rejected', () => {
  const r = run({ APP: 'missing.apk' });
  assert.equal(r.code, 1);
  assert.match(r.out, /app not found/);
});

test('missing working-directory is rejected', () => {
  const r = run({ WORKING_DIRECTORY: join(work, 'nope'), });
  assert.equal(r.code, 1);
  assert.match(r.out, /working-directory not found/);
});

test('mobilenext with a key is accepted on Linux and macOS', () => {
  assert.equal(run({ PLATFORM: 'mobilenext', RUNNER_OS: 'Linux', MOBILENEXT_API_KEY: 'k' }).code, 0);
  assert.equal(run({ PLATFORM: 'mobilenext', RUNNER_OS: 'macOS', MOBILENEXT_API_KEY: 'k' }).code, 0);
});

test('mobilenext without a key is rejected', () => {
  const r = run({ PLATFORM: 'mobilenext', RUNNER_OS: 'Linux' });
  assert.equal(r.code, 1);
  assert.match(r.out, /platform 'mobilenext' needs mobilenext-api-key/);
});

test('mobilenext with an app input is rejected', () => {
  const r = run({ PLATFORM: 'mobilenext', MOBILENEXT_API_KEY: 'k', APP: 'app.apk' });
  assert.equal(r.code, 1);
  assert.match(r.out, /use installApps/);
});

test('a valid shard is accepted', () => assert.equal(run({ SHARD: '1/3' }).code, 0));

for (const bad of ['0/3', '4/3', 'abc', '1/0', '1/3/']) {
  test(`shard '${bad}' is rejected`, () => {
    const r = run({ SHARD: bad });
    assert.equal(r.code, 1);
    assert.match(r.out, /shard must look like 1\/3/);
  });
}

test('shard numbers with leading zeros are read as decimal', () => {
  const r = run({ SHARD: '08/10' });
  assert.equal(r.code, 0);
  assert.doesNotMatch(r.out, /value too great for base/);
});

test('a leading-zero shard larger than the total is rejected', () => {
  const r = run({ SHARD: '09/08' });
  assert.equal(r.code, 1);
  assert.match(r.out, /shard must look like 1\/3/);
});

test('the Mobile Next API key is masked in logs', () => {
  const r = run({ PLATFORM: 'mobilenext', MOBILENEXT_API_KEY: 'mn_secret_123' });
  assert.equal(r.code, 0);
  assert.match(r.out, /^::add-mask::mn_secret_123$/m);
});

test('merge mode runs on any runner and needs no API key or app checks', () => {
  assert.equal(run({ MERGE_REPORTS: 'true', PLATFORM: 'ios', RUNNER_OS: 'Linux' }).code, 0);
  assert.equal(run({ MERGE_REPORTS: 'true', PLATFORM: 'mobilenext', RUNNER_OS: 'Linux' }).code, 0);
});

test('merge mode still needs a known platform (it names the artifacts)', () => {
  const r = run({ MERGE_REPORTS: 'true', PLATFORM: 'web' });
  assert.equal(r.code, 1);
  assert.match(r.out, /platform must be 'android', 'ios', 'mobilenext', 'browserstack', 'saucelabs', 'testingbot' or 'lambdatest'/);
});

test('merge mode does not take a shard', () => {
  const r = run({ MERGE_REPORTS: 'true', SHARD: '1/2' });
  assert.equal(r.code, 1);
  assert.match(r.out, /merge-reports combines all shards; remove the shard input/);
});

test('android on an Arm Linux runner is rejected (no KVM there)', () => {
  const r = run({ PLATFORM: 'android', RUNNER_OS: 'Linux', RUNNER_ARCH: 'ARM64' });
  assert.equal(r.code, 1);
  assert.match(r.out, /::error::.*x64 Linux runner/);
});

for (const [platform, userVar, userInput, keyVar, keyInput] of [
  ['browserstack', 'BROWSERSTACK_USERNAME', 'browserstack-username', 'BROWSERSTACK_ACCESS_KEY', 'browserstack-access-key'],
  ['saucelabs', 'SAUCE_USERNAME', 'saucelabs-username', 'SAUCE_ACCESS_KEY', 'saucelabs-access-key'],
  ['testingbot', 'TESTINGBOT_KEY', 'testingbot-key', 'TESTINGBOT_SECRET', 'testingbot-secret'],
  ['lambdatest', 'LT_USERNAME', 'lambdatest-username', 'LT_ACCESS_KEY', 'lambdatest-access-key'],
]) {
  const creds = { PLATFORM: platform, [userVar]: 'user', [keyVar]: `${platform}_secret_1` };

  test(`${platform} with both credentials is accepted on Linux and macOS, with the secret masked`, () => {
    const r = run({ ...creds, RUNNER_OS: 'Linux' });
    assert.equal(r.code, 0, r.out);
    assert.ok(r.out.includes(`::add-mask::${platform}_secret_1\n`), r.out);
    assert.equal(run({ ...creds, RUNNER_OS: 'macOS' }).code, 0);
  });

  test(`${platform} without ${userInput} or ${keyInput} is rejected`, () => {
    let r = run({ ...creds, [userVar]: '' });
    assert.equal(r.code, 1);
    assert.ok(r.out.includes(`platform '${platform}' needs ${userInput}`), r.out);
    r = run({ ...creds, [keyVar]: '' });
    assert.equal(r.code, 1);
    assert.ok(r.out.includes(`platform '${platform}' needs ${keyInput}`), r.out);
  });

  test(`${platform} with an app input is rejected`, () => {
    const r = run({ ...creds, APP: 'app.apk' });
    assert.equal(r.code, 1);
    assert.match(r.out, /::error::The app input isn't used with/);
  });

  test(`merge mode accepts ${platform}`, () => {
    assert.equal(run({ MERGE_REPORTS: 'true', PLATFORM: platform }).code, 0);
  });
}
