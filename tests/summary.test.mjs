import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { parseJUnit, renderSummary } from '../scripts/summary.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (n) => readFileSync(join(here, 'fixtures', n), 'utf8');

test('parseJUnit counts passed, failed and skipped', () => {
  const r = parseJUnit(fixture('junit-fail.xml'));
  assert.equal(r.tests, 3);
  assert.equal(r.passed, 1);
  assert.equal(r.failed, 1);
  assert.equal(r.skipped, 1);
  assert.equal(r.time, 20.25);
});

test('parseJUnit decodes entities in names and messages', () => {
  const r = parseJUnit(fixture('junit-fail.xml'));
  assert.equal(r.failures[0].name, 'shows the "Wi-Fi" row');
  assert.equal(r.failures[0].suite, 'settings.test.ts');
  assert.match(r.failures[0].message, /failed & timed out/);
});

test('renderSummary shows header, counts, failures and report link', () => {
  const md = renderSummary({
    result: parseJUnit(fixture('junit-fail.xml')),
    platform: 'ios',
    reportUrl: 'https://example.test/artifact/1',
  });
  assert.match(md, /## MobileWright — ios/);
  assert.match(md, /\| 1 \| 1 \| 1 \|/);
  assert.match(md, /shows the "Wi-Fi" row/);
  assert.match(md, /https:\/\/example\.test\/artifact\/1/);
  assert.match(md, /line three/);
  assert.doesNotMatch(md, /line four/);
});

test('renderSummary for an all-pass run has no failures table', () => {
  const md = renderSummary({ result: parseJUnit(fixture('junit-pass.xml')), platform: 'android', reportUrl: '' });
  assert.match(md, /✅/);
  assert.doesNotMatch(md, /Failed tests/);
});

test('renderSummary without results explains how to get them', () => {
  const md = renderSummary({ result: null, platform: 'android', reportUrl: '' });
  assert.match(md, /No JUnit results found/);
  assert.match(md, /junit reporter/);
  assert.doesNotMatch(md, /default `test-command`/);
  assert.match(md, /If the tests didn't run, check the errors in the earlier steps/);
});

test('CLI appends to GITHUB_STEP_SUMMARY and exits 0 when the file is missing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sum-'));
  const out = join(dir, 'summary.md');
  writeFileSync(out, '');
  execFileSync(process.execPath, [join(here, '..', 'scripts', 'summary.mjs')], {
    env: { ...process.env, JUNIT_PATH: join(dir, 'nope.xml'), PLATFORM: 'ios', REPORT_URL: '', GITHUB_STEP_SUMMARY: out },
  });
  assert.match(readFileSync(out, 'utf8'), /No JUnit results found/);
});

test('total time comes from <testsuites time> when present', () => {
  assert.equal(parseJUnit(fixture('junit-real.xml')).time, 20.443179);
});

test('error column skips the title line and blank lines', () => {
  const md = renderSummary({ result: parseJUnit(fixture('junit-real.xml')), platform: 'ios', reportUrl: '' });
  assert.match(md, /\| ExpectError: deliberate failure<br>Expected element to be visible, but it was not<br>4 \\\| test/);
  assert.doesNotMatch(md, /───/);
});

test('renderSummary header shows the shard when given', () => {
  const md = renderSummary({ result: parseJUnit(fixture('junit-pass.xml')), platform: 'android', reportUrl: '', shard: '2/3' });
  assert.match(md, /^## MobileWright — android \(shard 2\/3\)$/m);
});

test('CLI passes SHARD through to the header', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sum-'));
  const out = join(dir, 'summary.md');
  writeFileSync(out, '');
  execFileSync(process.execPath, [join(here, '..', 'scripts', 'summary.mjs')], {
    env: { ...process.env, JUNIT_PATH: '', PLATFORM: 'ios', SHARD: '1/2', REPORT_URL: '', GITHUB_STEP_SUMMARY: out },
  });
  assert.match(readFileSync(out, 'utf8'), /## MobileWright — ios \(shard 1\/2\)/);
});

import { renderAnnotations } from '../scripts/summary.mjs';

const failingResult = (n, extra = {}) => ({
  tests: n, passed: 0, failed: n, skipped: 0, time: 1,
  failures: Array.from({ length: n }, (_, i) => ({
    name: `test ${i}`, suite: 'login.test.ts',
    message: `  [android] › login.test.ts:4:1 › test ${i} ───\n\n    Error: boom, 50% done\n\n      at /home/runner/work/app/app/example/tests/login.test.ts:${10 + i}:5`,
    ...extra,
  })),
});

test('renderAnnotations points each failure at its test file and line', () => {
  const [line] = renderAnnotations(failingResult(1), { workspace: '/home/runner/work/app/app' });
  assert.equal(line, '::error file=example/tests/login.test.ts,line=10,title=login.test.ts › test 0::Error: boom, 50%25 done');
});

test('renderAnnotations skips node_modules frames when finding the test line', () => {
  const r = failingResult(1, { message: 'Error: x\n    at /w/node_modules/ws/lib/websocket.js:300:10\n    at /w/tests/a.test.ts:7:3' });
  assert.match(renderAnnotations(r, { workspace: '/w' })[0], /^::error file=tests\/a\.test\.ts,line=7,/);
});

test('renderAnnotations without a stack frame has no file or line', () => {
  const r = failingResult(1, { message: 'Error: WebSocket connection closed' });
  assert.equal(renderAnnotations(r, { workspace: '/w' })[0], '::error title=login.test.ts › test 0::Error: WebSocket connection closed');
});

test('renderAnnotations escapes workflow-command characters in title', () => {
  const r = failingResult(1, { name: 'a, b: c', message: 'Error: x' });
  assert.match(renderAnnotations(r, { workspace: '/w' })[0], /title=login\.test\.ts › a%2C b%3A c::/);
});

test('renderAnnotations caps at 10 and adds a notice for the rest', () => {
  const lines = renderAnnotations(failingResult(13), { workspace: '/home/runner/work/app/app' });
  assert.equal(lines.length, 11);
  assert.equal(lines[10], '::notice::3 more failed tests are listed in the job summary and HTML report.');
});

test('CLI prints annotations to stdout', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sum-'));
  const out = join(dir, 'summary.md');
  writeFileSync(out, '');
  const stdout = execFileSync(process.execPath, [join(here, '..', 'scripts', 'summary.mjs')], {
    env: { ...process.env, JUNIT_PATH: join(here, 'fixtures', 'junit-fail.xml'), PLATFORM: 'ios', REPORT_URL: '', GITHUB_STEP_SUMMARY: out, GITHUB_WORKSPACE: '/w' },
    encoding: 'utf8',
  });
  assert.match(stdout, /^::error title=settings\.test\.ts › shows the "Wi-Fi" row::/m);
});

test('a merged run says so in the header', () => {
  const md = renderSummary({ result: parseJUnit(fixture('junit-pass.xml')), platform: 'android', reportUrl: '', merged: true });
  assert.match(md, /^## MobileWright — android \(all shards merged\)$/m);
});

test('a stack path from another runner OS (merged iOS shards on Linux) still points at the file', () => {
  const r = { failures: [{ suite: 'a.test.ts', name: 't', message: 'Error: x\n    at /Users/runner/work/app/app/tests/a.test.ts:7:5' }] };
  assert.match(renderAnnotations(r, { workspace: '/home/runner/work/app/app' })[0], /^::error file=tests\/a\.test\.ts,line=7,/);
});
