import { defineConfig } from 'mobilewright';

// Tests drive the built-in Settings app, so no app build is needed.
export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  projects: [
    { name: 'android', use: { platform: 'android', bundleId: 'com.android.settings', deviceType: 'emulator' } },
    { name: 'ios', use: { platform: 'ios', bundleId: 'com.apple.Preferences', deviceType: 'simulator' } },
  ],
});
