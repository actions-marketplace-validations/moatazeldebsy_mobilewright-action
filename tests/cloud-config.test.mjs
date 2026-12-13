import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findUserConfig, wrapperSource, setsOwnConfig, resolveDriver, PROVIDERS } from '../scripts/cloud-config.mjs';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'cloud-config.mjs');

test('findUserConfig uses the same order as MobileWright (.ts, .js, .mts, .mjs, .cts, .cjs)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mn-'));
  assert.equal(findUserConfig(dir), null);
  writeFileSync(join(dir, 'mobilewright.config.cjs'), '');
  assert.equal(findUserConfig(dir), 'mobilewright.config.cjs');
  writeFileSync(join(dir, 'mobilewright.config.mts'), '');
  assert.equal(findUserConfig(dir), 'mobilewright.config.mts');
  writeFileSync(join(dir, 'mobilewright.config.ts'), '');
  assert.equal(findUserConfig(dir), 'mobilewright.config.ts');
});

test('the wrapper keeps a driver the user already set, otherwise adds MobileNextDriver', () => {
  const src = wrapperSource('mobilewright.config.js', '@mobilewright/driver-mobilenext');
  assert.match(src, /import userConfig from '\.\/mobilewright\.config\.js';/);
  assert.match(src, /import \{ MobileNextDriver \} from '@mobilewright\/driver-mobilenext';/);
  assert.match(src, /userConfig\.driver\s*\?\s*\{\s*\.\.\.userConfig/);
  assert.match(src, /driver: new MobileNextDriver\(\)/);
});

test("the wrapper removes MobileWright's own setup/teardown so defineConfig doesn't add them twice", () => {
  assert.match(wrapperSource('mobilewright.config.ts', 'x'), /device-pool\[\\\\\/\]\(setup\|teardown\)\\\.js/);
});

test('setsOwnConfig spots --config and -c in the test command', () => {
  assert.equal(setsOwnConfig('npx mobilewright test --config ci.config.ts'), true);
  assert.equal(setsOwnConfig('npx mobilewright test --config=ci.config.ts'), true);
  assert.equal(setsOwnConfig('npx mobilewright test -c ci.config.ts'), true);
  assert.equal(setsOwnConfig('npx mobilewright test --workers=4'), false);
  // -c belongs to bash/npx here, not to mobilewright
  assert.equal(setsOwnConfig('bash -c "npx mobilewright test"'), false);
  assert.equal(setsOwnConfig("npx -c 'mobilewright test'"), false);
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
  fakePackage(join(dir, 'node_modules', '@mobilewright', 'driver-mobilenext'));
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
  assert.match(r.stdout, /::error::No mobilewright\.config\.\(ts\|js\|mts\|mjs\|cts\|cjs\) found/);
});

function fakePackage(dir) {
  mkdirSync(join(dir, 'dist'), { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ type: 'module', exports: { '.': { default: './dist/index.js' } } }));
  writeFileSync(join(dir, 'dist', 'index.js'), '');
}

test('the wrapper sets the reporters from MW_REPORTERS, so MobileWright still adds its upload reporter after them', () => {
  const src = wrapperSource('mobilewright.config.ts', 'x');
  assert.match(src, /process\.env\.MW_REPORTERS/);
  assert.match(src, /observer-reporter/);
  // defineConfig() isn't called again when the user set a driver, so set MobileWright's html folder here.
  assert.match(src, /outputFolder: 'mobilewright-report'/);
});

test('resolveDriver uses the project\'s own driver package when it has one', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mn-')));
  fakePackage(join(dir, 'node_modules', '@mobilewright', 'driver-mobilenext'));
  assert.equal(resolveDriver(dir), '@mobilewright/driver-mobilenext');
});

test('resolveDriver finds the driver that mobilewright itself depends on (pnpm, nested installs)', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mn-')));
  const mw = join(dir, 'node_modules', 'mobilewright');
  fakePackage(mw);
  fakePackage(join(mw, 'node_modules', '@mobilewright', 'driver-mobilenext'));
  assert.equal(resolveDriver(dir), join(mw, 'node_modules', '@mobilewright', 'driver-mobilenext', 'dist', 'index.js'));
});

test('CLI fails clearly when the Mobile Next driver is not installed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mn-'));
  writeFileSync(join(dir, 'mobilewright.config.ts'), '');
  const r = cli(dir);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /::error::.*npm i -D @mobilewright\/driver-mobilenext/);
});

for (const [platform, importName, expr, pkg] of [
  ['browserstack', 'browserStackDriver', 'browserStackDriver()', '@browserstack/mobilewright'],
  ['saucelabs', 'sauceLabsDriver', 'sauceLabsDriver()', '@saucelabs/mobilewright-driver'],
  ['testingbot', 'TestingBotDriver', 'new TestingBotDriver()', '@testingbot/mobilewright-driver'],
  ['lambdatest', 'testMuDriver', 'testMuDriver()', '@testmuai/mobilewright'],
]) {
  test(`the ${platform} wrapper imports and creates its driver`, () => {
    assert.equal(PROVIDERS[platform].pkg, pkg);
    const src = wrapperSource('mobilewright.config.ts', pkg, platform);
    assert.ok(src.includes(`import { ${importName} } from '${pkg}';`), src);
    assert.ok(src.includes(`driver: ${expr},`), src);
    assert.ok(src.includes(`platform '${platform}'`), src);
  });

  test(`CLI writes mobilewright.${platform}.config.ts when the ${platform} driver is installed`, () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cloud-')));
    writeFileSync(join(dir, 'mobilewright.config.ts'), '');
    fakePackage(join(dir, 'node_modules', ...pkg.split('/')));
    const r = cli(dir, { PLATFORM: platform });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(r.outputs, `config=${join(dir, `mobilewright.${platform}.config.ts`)}\n`);
  });

  test(`CLI names the ${platform} package when its driver is missing (no fallback through mobilewright)`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'cloud-'));
    writeFileSync(join(dir, 'mobilewright.config.ts'), '');
    const mw = join(dir, 'node_modules', 'mobilewright');
    fakePackage(mw);
    fakePackage(join(mw, 'node_modules', ...pkg.split('/')));
    const r = cli(dir, { PLATFORM: platform });
    assert.equal(r.status, 1);
    assert.ok(r.stdout.includes(`npm i -D ${pkg}`), r.stdout);
  });
}

test('CLI rejects an unknown cloud', () => {
  const r = cli(mkdtempSync(join(tmpdir(), 'cloud-')), { PLATFORM: 'nope' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /::error::No device cloud named 'nope'/);
});
