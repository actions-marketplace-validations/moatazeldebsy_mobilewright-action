import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'merge-reports.sh');

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'merge-'));
  writeFileSync(join(dir, 'npx'), `#!/bin/sh\necho "$@" > "${join(dir, 'npx.log')}"\nenv | grep PLAYWRIGHT_ > "${join(dir, 'env.log')}"\n`, { mode: 0o755 });
  return dir;
}
const run = (dir, env) => spawnSync('bash', [script], { cwd: dir, encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, ...env } });

test('merges the shard blobs into one html report and one junit file', () => {
  const dir = setup();
  const blobs = join(dir, 'all blobs');
  shard(blobs, 'mobilewright-blob-android-shard-1-of-2', 'report-1.zip');
  shard(blobs, 'mobilewright-blob-android-shard-2-of-2', 'report-2.zip');
  const r = run(dir, { BLOB_DIR: blobs, REPORT_DIR: '/w/report', JUNIT_PATH: '/w/results/junit.xml' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(readFileSync(join(dir, 'npx.log'), 'utf8').trim(), `--no-install mobilewright merge-reports --reporter html,junit ${join(blobs, 'merged')}`);
  assert.doesNotMatch(r.stdout, /::warning::/);
  const env = readFileSync(join(dir, 'env.log'), 'utf8');
  assert.match(env, /^PLAYWRIGHT_HTML_OUTPUT_DIR=\/w\/report$/m);
  assert.match(env, /^PLAYWRIGHT_JUNIT_OUTPUT_FILE=\/w\/results\/junit\.xml$/m);
  assert.match(r.stdout, /Merging 2 shard reports/);
});

test('fails clearly when no shard reports were downloaded', () => {
  const dir = setup();
  const blobs = join(dir, 'empty');
  mkdirSync(blobs);
  const r = run(dir, { BLOB_DIR: blobs, REPORT_DIR: '/w/r', JUNIT_PATH: '/w/j.xml' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /::error::No shard reports found/);
});

function shard(blobs, artifact, zip) {
  mkdirSync(join(blobs, artifact), { recursive: true });
  writeFileSync(join(blobs, artifact, zip), '');
}

test('warns which shards are missing when some uploaded no report', () => {
  const dir = setup();
  const blobs = join(dir, 'blobs');
  shard(blobs, 'x-blob-shard-2-of-3', 'report-2.zip');
  const r = run(dir, { BLOB_DIR: blobs, REPORT_DIR: '/w/r', JUNIT_PATH: '/w/j.xml' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /::warning::Merging 1 of 3 shards: no report from shard 1, 3\./);
});
