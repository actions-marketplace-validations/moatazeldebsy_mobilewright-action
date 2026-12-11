# MobileWright Test Action

[![Test action](https://github.com/moatazeldebsy/mobilewright-action/actions/workflows/test.yml/badge.svg)](https://github.com/moatazeldebsy/mobilewright-action/actions/workflows/test.yml)
[![Release](https://img.shields.io/github/release/moatazeldebsy/mobilewright-action.svg)](https://github.com/moatazeldebsy/mobilewright-action/releases)

Run [MobileWright](https://github.com/mobile-next/mobilewright) mobile tests on GitHub Actions with one step: it boots an **Android emulator** or **iOS simulator** (or uses real devices in **[Mobile Next Cloud](https://mobilenext.ai/pricing)**), installs your app, runs your tests, writes the results to the run page, and uploads the HTML report.

### What is MobileWright?

MobileWright is an open-source framework for testing iOS and Android apps, with an API inspired by Playwright. It drives simulators, emulators and real devices.

### What is the problem?

MobileWright needs a device that is already running. It does not start one, and on a CI machine nothing is running, so tests fail with `No online devices found`. Starting an emulator or simulator in CI takes a fair amount of setup.

### The solution

This action does that setup for you:

1. Checks your inputs against the runner (Android needs `ubuntu-latest`, iOS needs `macos-latest`, Mobile Next Cloud runs anywhere).
2. Sets up Node.js and installs your project, with the npm cache.
3. Boots an Android emulator (with KVM acceleration and a cached snapshot) or an iOS simulator (started while dependencies install, with MobileWright's agent installed up front). With Mobile Next Cloud, no local device is started.
4. Installs your app, if you give it one.
5. Runs `npx mobilewright test`.
6. Writes a summary to the run page and uploads the HTML report, even when tests fail.

If any test fails, the step fails.

## Usage

`.github/workflows/mobilewright.yml`:

```yaml
name: MobileWright
on: [push, pull_request]

jobs:
  test:
    strategy:
      fail-fast: false
      matrix:
        include:
          - { os: ubuntu-latest, platform: android }
          - { os: macos-latest,  platform: ios }
    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v7
      - uses: moatazeldebsy/mobilewright-action@v1
        with:
          platform: ${{ matrix.platform }}
```

Android only, installing an `.apk` built earlier in the job:

```yaml
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      # ... build your app ...
      - uses: moatazeldebsy/mobilewright-action@v1
        with:
          platform: android
          app: app/build/outputs/apk/debug/app-debug.apk
          android-api-level: 34
```

### Mobile Next Cloud (real devices)

If you have a [Mobile Next Cloud](https://mobilenext.ai/pricing) plan, run on real Android and iOS devices from a cheap `ubuntu-latest` runner. No emulator or simulator is started.

1. Add your API key as a repository secret named `MOBILENEXT_API_KEY`.
2. Use the Mobile Next driver in `mobilewright.config.ts` when the key is set (install it with `npm i -D @mobilewright/driver-mobilenext`):

```ts
import { defineConfig, type MobilewrightConfig } from 'mobilewright';
import { MobileNextDriver } from '@mobilewright/driver-mobilenext';

const config: MobilewrightConfig = {
  testDir: './tests',
  bundleId: 'com.example.app',
  projects: [
    { name: 'android', use: { platform: 'android', deviceType: 'real', installApps: ['./build/app.apk'] } },
  ],
};
if (process.env.MOBILENEXT_API_KEY) config.driver = new MobileNextDriver();
export default defineConfig(config);
```

3. Run it:

```yaml
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: moatazeldebsy/mobilewright-action@v1
        with:
          platform: mobilenext
          mobilenext-api-key: ${{ secrets.MOBILENEXT_API_KEY }}
          test-command: npx mobilewright test --workers=4 --reporter html,junit
```

The driver uploads the apps listed in `installApps`, so the `app` input isn't used here. Results also appear in your Mobile Next dashboard.

Your `mobilewright.config.ts` stays as it is. If it uses `projects`, pick one with the test command, for example `test-command: npx mobilewright test --project android --reporter html,junit`.

## Faster runs

**Caching (on by default)**
- `cache: true` caches npm downloads, keyed on `package-lock.json`.
- `android-avd-cache: true` saves a booted emulator snapshot on the first run, and later runs start from it (usually 1–2 minutes faster). The cache key includes the API level, target, architecture and profile.

**Split the suite across machines (local emulators and simulators)**

One machine can only run a few emulators or simulators, so split the tests with `shard`. Each machine uploads its own report (`mobilewright-report-android-shard-1-of-3`, ...) and writes its own summary:

```yaml
jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        shard: [1, 2, 3]
    steps:
      - uses: actions/checkout@v7
      - uses: moatazeldebsy/mobilewright-action@v1
        with:
          platform: android
          shard: ${{ matrix.shard }}/3
```

`--shard=N/M` is added to the end of `test-command`, so keep the mobilewright call last (for npm scripts use `npm test --`). For balanced shards, set `fullyParallel: true` in your config. To get one combined HTML report, use MobileWright's blob reporter and merge the shards in a follow-up job:

```yaml
      # in the test job: report blobs instead of HTML
      - uses: moatazeldebsy/mobilewright-action@v1
        with:
          platform: android
          shard: ${{ matrix.shard }}/3
          test-command: npx mobilewright test --reporter blob,junit
          report-path: blob-report

  merge-reports:
    needs: test
    if: ${{ !cancelled() }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci
      - uses: actions/download-artifact@v8
        with:
          path: all-blob-reports
          pattern: mobilewright-report-*
          merge-multiple: true
      - run: npx mobilewright merge-reports --reporter html ./all-blob-reports
      - uses: actions/upload-artifact@v7
        with:
          name: mobilewright-report-merged
          path: mobilewright-report/
```

**Cloud devices: more workers, not more machines**

With Mobile Next Cloud the devices run elsewhere, so one runner can drive many. Raise `--workers` in `test-command` up to the number of parallel devices in your plan, and make sure tests don't share backend state (for example, give each test its own account).

**Other tips**
- Build the app in its own job and pass it as an artifact, so a failed build fails fast and test reruns don't rebuild.
- Android `aosp_atd` or `google_atd` targets (API 30+) are lighter test images that boot faster: `android-target: google_atd`.
- iOS simulators need macOS runners, which are slower and cost more. If you have a cloud plan, iOS tests on real devices can run from `ubuntu-latest`.
- The first iOS run on a fresh runner spends a few minutes on simulator first-boot setup. That's GitHub's macOS image, not your tests.

## Debugging failures

When tests fail, the action gives you:

- **Error markers on the code.** Each failed test (up to 10) shows as an error on its test file and line, on the run page and in the pull request's "Files changed" view.
- **The job summary.** Every failed test with the start of its error.
- **The HTML report** (`mobilewright-report-<platform>` artifact), with a screenshot of the device at the moment each test failed. Add `viewTree: 'on-failure'` to your config to also attach the screen's accessibility tree.
- **Device logs** (`mobilewright-device-logs-<platform>` artifact, only when tests fail). Android: the emulator's `logcat`. iOS: the simulator's system log from the last 30 minutes plus any crash reports. Use them when the app crashed or the device misbehaved. With Mobile Next Cloud, device logs are in your Mobile Next dashboard.
- **A header line** at the start of the test step, with platform, device, OS version, shard and Node.js version.

**More detail:** re-run the job with **"Re-run jobs" → "Enable debug logging"**. The action then also turns on MobileWright's debug output (`DEBUG=mw:*`) and prints `mobilewright doctor` before the tests.

**Flaky iOS runs on GitHub's Mac runners.** Right after boot, a simulator on a busy hosted Mac is sometimes slow enough to hit MobileWright's 60-second device timeouts. Retrying once on CI is the usual fix, and the report still flags those tests as flaky:

```ts
export default defineConfig({
  retries: process.env.CI ? 1 : 0,
  // ...
});
```

## Known limitations

- **iOS runs on simulators only.** Real iPhones can't be attached to a hosted runner, so give the action a simulator build (`.app` or a zipped `.app`). An `.ipa` can't be installed on a simulator. For real iPhones, use [Mobile Next Cloud](#mobile-next-cloud-real-devices).
- **One local device per job.** The action starts one emulator or simulator, so `--workers` above 1 won't get more local devices. To run more at once, [split the suite across machines](#faster-runs) with `shard`. Cloud runs don't have this limit.
- **Cloud mode needs a config change.** The action can't switch MobileWright to the Mobile Next driver for you: add `MobileNextDriver` to your config as shown in [Mobile Next Cloud](#mobile-next-cloud-real-devices).
- **Other device clouds aren't built in.** MobileWright also has drivers for BrowserStack, Sauce Labs and TestingBot, but the action only has a mode for Mobile Next.
- **Tested runners:** `ubuntu-latest` (x86_64) for Android and Mobile Next Cloud, `macos-latest` for iOS. Windows runners aren't supported. Arm Linux runners haven't been tested and may not support Android emulator acceleration (KVM).
- **Sharding** adds `--shard=N/M` to the end of `test-command`, and combining shard reports into one is a separate job ([example](#faster-runs)).
- **The first iOS run on a hosted Mac is slow:** expect 2–5 minutes of one-time simulator setup, and occasional MobileWright timeouts right after boot ([retry advice](#debugging-failures)).
- **The emulator snapshot cache** is keyed on the API level, target, architecture and profile, not on the emulator or runner image version. If Android boots start failing after a runner image update, set `android-avd-cache: false`.
- **Error markers** are capped at 10 per run (the summary and report list every failure), and point to a file and line only when the error includes a stack trace from your test file.
- **Device logs:** iOS logs cover the last 30 minutes. Cloud runs have no device logs in GitHub; they're in your Mobile Next dashboard.

## Requirements

- GitHub-hosted runners: `ubuntu-latest` (Android, Mobile Next Cloud) or `macos-latest` (iOS).
- Self-hosted runners: Actions Runner 2.327.1 or newer (the actions used here run on Node.js 24).
- MobileWright: the action uses the version in your project's `package.json`. It's tested with MobileWright 1.x (currently 1.1.0), which needs Node.js 22.12 or newer. New MobileWright releases are tested here automatically.

## Inputs

| Input | Default | Description |
|---|---|---|
| `platform` | required | `android` (ubuntu runner), `ios` (macOS runner) or `mobilenext` (Mobile Next Cloud, any runner) |
| `mobilenext-api-key` | | Mobile Next Cloud API key, needed for `mobilenext`. Pass it from a secret |
| `shard` | | Run one part of the suite, e.g. `1/3` |
| `cache` | `true` | Cache npm downloads (needs `package-lock.json`) |
| `android-avd-cache` | `true` | Cache a booted Android emulator snapshot |
| `working-directory` | `.` | Folder with your `mobilewright.config` file |
| `node-version` | `24` | Node.js version (MobileWright needs 22.12 or newer) |
| `install-command` | `npm ci` | Installs your project dependencies |
| `test-command` | `npx mobilewright test --reporter html,junit` | Runs the tests. Keep the `junit` reporter for the summary. With `shard`, it must end with the mobilewright call (`npm test --` works, `npm test` doesn't), because `--shard` is added at the end |
| `summary` | `true` | Write the results to the job summary |
| `app` | | App to install first, relative to `working-directory`. Android: `.apk`. iOS: simulator `.app` or a `.zip` of one (an `.ipa` can't be installed on a simulator) |
| `android-api-level` | `34` | Android emulator API level |
| `android-target` | `google_apis` | Android system image target |
| `android-arch` | `x86_64` | Android emulator CPU architecture |
| `android-profile` | `pixel_6` | Android emulator hardware profile |
| `ios-device` | | Simulator name, e.g. `iPhone 16` or an iPad name. Empty picks an iPhone on the newest iOS runtime |
| `upload-report` | `true` | Upload the HTML report as an artifact |
| `report-path` | `mobilewright-report` | HTML report folder, relative to `working-directory` |
| `report-name` | `mobilewright-report-<platform>` | Artifact name (`-shard-N-of-M` is added when sharding) |

## Outputs

| Output | Description |
|---|---|
| `junit-path` | Absolute path to the JUnit results file, for other reporting tools |
| `report-path` | Absolute path to the HTML report folder |

## Test results

Each run writes a summary on the workflow run page: passed, failed and skipped counts, the duration, each failed test with the start of its error, and a link to the HTML report.

The HTML report is uploaded as the `mobilewright-report-<platform>` artifact. Download it and open it with:

```bash
npx mobilewright show-report ./mobilewright-report-android
```

Want failed tests as a pull request check? Pass the `junit-path` output to a JUnit reporter action of your choice.

## Contributing

Issues and pull requests are welcome. Run the unit tests with `npm test`.

## License

Released under the [MIT License](LICENSE).
