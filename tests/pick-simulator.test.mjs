import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickSimulator } from '../scripts/pick-simulator.mjs';

const json = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'simctl-devices.json'), 'utf8'));

test('no name picks an available iPhone on the newest iOS runtime', () => {
  assert.deepEqual(pickSimulator(json), { udid: 'I17-26', name: 'iPhone 17', runtime: 'iOS 26.1' });
});

test('runtimes compare numerically, not as text', () => {
  const only = { devices: { 'com.apple.CoreSimulator.SimRuntime.iOS-9-3': json.devices['com.apple.CoreSimulator.SimRuntime.iOS-9-3'],
    'com.apple.CoreSimulator.SimRuntime.iOS-18-0': [json.devices['com.apple.CoreSimulator.SimRuntime.iOS-18-0'][1]] } };
  assert.equal(pickSimulator(only).udid, 'I16-18');
});

test('an exact name picks that device', () => {
  assert.equal(pickSimulator(json, 'iPhone 16').udid, 'I16-18');
});

test('unavailable devices are never picked', () => {
  assert.throws(() => pickSimulator(json, 'iPhone 17 Pro'), /iPhone 17 Pro/);
});

test('an unknown name throws and lists the available simulators', () => {
  assert.throws(() => pickSimulator(json, 'iPhone 99'), (e) =>
    /No available simulator named "iPhone 99"/.test(e.message) && /iPhone 16 Pro/.test(e.message) && /iPad Air 13-inch/.test(e.message) && !/Apple Watch/.test(e.message));
});

test('a named iPad can be picked', () => {
  assert.deepEqual(pickSimulator(json, 'iPad Air 13-inch'), { udid: 'IPAD-26', name: 'iPad Air 13-inch', runtime: 'iOS 26.1' });
});

test('without a name, iPads are never picked', () => {
  assert.match(pickSimulator(json).name, /^iPhone/);
});

test('an already booted iPhone is preferred when no name is given', () => {
  const withBooted = structuredClone(json);
  withBooted.devices['com.apple.CoreSimulator.SimRuntime.iOS-26-1'] = [];
  assert.equal(pickSimulator(withBooted).udid, 'I16P-18');
});
