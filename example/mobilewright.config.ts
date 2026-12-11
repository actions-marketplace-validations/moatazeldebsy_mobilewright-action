import { defineConfig, type MobilewrightConfig } from 'mobilewright';
import { MobileNextDriver } from '@mobilewright/driver-mobilenext';

// Tests drive the built-in Settings app, so no app build is needed.
const config: MobilewrightConfig = {
  testDir: './tests',
  timeout: 60_000,
  // Simulators on CI runners are sometimes slow right after boot; retry once there.
  retries: process.env.CI ? 1 : 0,
  projects: [
    { name: 'android', use: { platform: 'android', bundleId: 'com.android.settings', deviceType: 'emulator' } },
    { name: 'ios', use: { platform: 'ios', bundleId: 'com.apple.Preferences', deviceType: 'simulator' } },
  ],
};

// With a Mobile Next Cloud API key, run on real cloud devices instead.
if (process.env.MOBILENEXT_API_KEY) {
  config.driver = new MobileNextDriver();
  config.projects = [
    { name: 'mobilenext-android', use: { platform: 'android', bundleId: 'com.android.settings', deviceType: 'real' } },
  ];
}

export default defineConfig(config);
