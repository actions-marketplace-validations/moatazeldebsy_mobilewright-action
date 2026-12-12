import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findUserConfig, wrapperSource, setsOwnConfig } from '../scripts/mobilenext-config.mjs';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'mobilenext-config.mjs');

test('findUserConfig uses the same order as MobileWright (.ts, .js, .mjs)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mn-'));
  assert.equal(findUserConfig(dir), null);
  writeFileSync(join(dir, 'mobilewright.config.mjs'), '');
  assert.equal(findUserConfig(dir), 'mobilewright.config.mjs');
  writeFileSync(join(dir, 'mobilewright.config.ts'), '');
  assert.equal(findUserConfig(dir), 'mobilewright.config.ts');
});

test('the wrapper keeps a driver the user already set, otherwise adds MobileNextDriver', () => {
  const src = wrapperSource('mobilewright.config.js');
  assert.match(src, /import userConfig from '\.\/mobilewright\.config\.js';/);
  assert.match(src, /import \{ MobileNextDriver \} from '@mobilewright\/driver-mobilenext';/);
  assert.match(src, /userConfig\.driver\s*\?\s*userConfig/);
  assert.match(src, /driver: new MobileNextDriver\(\)/);
});

test("the wrapper removes MobileWright's own setup/teardown so defineConfig doesn't add them twice", () => {
  assert.match(wrapperSource('mobilewright.config.ts'), /device-pool\[\\\\\/\]\(setup\|teardown\)\\\.js/);
});

test('setsOwnConfig spots --config and -c in the test command', () => {
  assert.equal(setsOwnConfig('npx mobilewright test --config ci.config.ts'), true);
  assert.equal(setsOwnConfig('npx mobilewright test --config=ci.config.ts'), true);
  assert.equal(setsOwnConfig('npx mobilewright test -c ci.config.ts'), true);
  assert.equal(setsOwnConfig('npx mobilewright test --workers=4'), false);
});

function cli(dir, env) {
  const out = join(dir, 'out');
  writeFileSync(out, '');
  const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, GITHUB_OUTPUT: out, TEST_COMMAND: 'npx mobilewright test', ...env } });
  return { ...r, outputs: readFileSync(out, 'utf8') };
}

test('CLI writes the wrapper next to the user config and outputs its path', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mn dir-')));
  writeFileSync(join(dir, 'mobilewright.config.ts'), '');
  const r = cli(dir);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const wrapper = join(dir, 'mobilewright.mobilenext.config.ts');
  assert.ok(existsSync(wrapper));
  assert.equal(r.outputs, `config=${wrapper}\n`);
  assert.match(readFileSync(wrapper, 'utf8'), /from '\.\/mobilewright\.config\.ts'/);
});

test('CLI does nothing when the test command picks its own config', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mn-'));
  writeFileSync(join(dir, 'mobilewright.config.ts'), '');
  const r = cli(dir, { TEST_COMMAND: 'npx mobilewright test -c other.config.ts' });
  assert.equal(r.status, 0);
  assert.equal(r.outputs, '');
  assert.match(r.stdout, /::notice::.*sets its own --config/);
});

test('CLI fails clearly when there is no mobilewright config', () => {
  const r = cli(mkdtempSync(join(tmpdir(), 'mn-')));
  assert.equal(r.status, 1);
  assert.match(r.stdout, /::error::No mobilewright\.config\.\(ts\|js\|mjs\) found/);
});
