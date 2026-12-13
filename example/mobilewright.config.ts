import { defineConfig } from 'mobilewright';

// Tests drive the built-in Settings app, so no app build is needed.
// The mobilenext-* projects run on real devices in Mobile Next Cloud: the action
// switches the driver itself (platform: mobilenext), so this config needs no driver.
export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  // Simulators on CI runners are sometimes slow right after boot; retry once there.
  retries: process.env.CI ? 1 : 0,
  fullyParallel: true,
  // Fail after 5 minutes without a cloud device instead of MobileWright's default 15,
  // which is as long as the CI cloud job may run.
  use: { allocationTimeout: 5 * 60_000 },
  projects: [
    { name: 'android', use: { platform: 'android', bundleId: 'com.android.settings', deviceType: 'emulator' } },
    { name: 'ios', use: { platform: 'ios', bundleId: 'com.apple.Preferences', deviceType: 'simulator' } },
    { name: 'mobilenext-android', use: { platform: 'android', bundleId: 'com.android.settings', deviceType: 'real' } },
    { name: 'mobilenext-ios', use: { platform: 'ios', bundleId: 'com.apple.Preferences', deviceType: 'real' } },
  ],
});
