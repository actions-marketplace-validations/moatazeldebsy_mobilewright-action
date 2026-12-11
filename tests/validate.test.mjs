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
    env: { PATH: process.env.PATH, PLATFORM: 'android', RUNNER_OS: 'Linux', APP: '', WORKING_DIRECTORY: work, ...env },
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
  assert.match(r.out, /platform must be 'android' or 'ios'/);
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
