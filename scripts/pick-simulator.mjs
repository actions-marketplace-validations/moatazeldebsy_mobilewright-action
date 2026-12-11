// Picks an iOS simulator from `xcrun simctl list devices available -j`.
// CLI: IOS_DEVICE="iPhone 16" node pick-simulator.mjs < devices.json  → prints "<udid>\t<name> (<runtime>)"
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function runtimeVersion(key) {
  const m = key.match(/SimRuntime\.iOS-(\d+)-(\d+)/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

export function pickSimulator(simctlJson, name = '') {
  // All available simulators on iOS runtimes (iPhones and iPads).
  const available = [];
  for (const [key, devices] of Object.entries(simctlJson.devices ?? {})) {
    const version = runtimeVersion(key);
    if (!version) continue;
    for (const d of devices) {
      if (d.isAvailable) available.push({ ...d, version });
    }
  }
  // A name picks that exact device (any kind); no name picks an iPhone.
  const candidates = name ? available.filter((d) => d.name === name) : available.filter((d) => d.name.startsWith('iPhone'));
  if (candidates.length === 0) {
    const names = [...new Set(available.map((d) => d.name))].sort().join(', ') || 'none';
    throw new Error(`No available simulator named "${name || 'iPhone*'}". Available simulators: ${names}`);
  }
  const booted = (d) => (d.state === 'Booted' ? 1 : 0);
  candidates.sort((a, b) => b.version[0] - a.version[0] || b.version[1] - a.version[1] || booted(b) - booted(a));
  const [best] = candidates;
  return { udid: best.udid, name: best.name, runtime: `iOS ${best.version.join('.')}` };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const picked = pickSimulator(JSON.parse(readFileSync(0, 'utf8')), process.env.IOS_DEVICE ?? '');
    console.error(`Using ${picked.name} (${picked.runtime}) ${picked.udid}`);
    console.log(`${picked.udid}\t${picked.name} (${picked.runtime})`);
  } catch (e) {
    console.log(`::error::${e.message}`);
    process.exit(1);
  }
}
