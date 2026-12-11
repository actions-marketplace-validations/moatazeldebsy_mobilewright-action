import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'ios-install.sh');

test('a Finder-made zip installs the real .app, not the __MACOSX copy', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ios-install-'));
  // Finder zips contain __MACOSX/ metadata folders that mirror the real ones.
  mkdirSync(join(dir, 'src', '__MACOSX', 'MyApp.app'), { recursive: true });
  mkdirSync(join(dir, 'src', 'MyApp.app'), { recursive: true });
  writeFileSync(join(dir, 'src', 'MyApp.app', 'Info.plist'), 'x');
  execFileSync('zip', ['-qr', join(dir, 'app.zip'), '__MACOSX', 'MyApp.app'], { cwd: join(dir, 'src') });
  writeFileSync(join(dir, 'xcrun'), `#!/bin/sh\necho "$@" > "${join(dir, 'xcrun.log')}"\n`, { mode: 0o755 });

  const r = spawnSync('bash', [script], { encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, APP: join(dir, 'app.zip'), UDID: 'U1' } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const args = readFileSync(join(dir, 'xcrun.log'), 'utf8').trim();
  assert.match(args, /^simctl install U1 .*\/MyApp\.app$/);
  assert.doesNotMatch(args, /__MACOSX/);
});
