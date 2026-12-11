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
  assert.match(md, /--reporter html,junit/);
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
