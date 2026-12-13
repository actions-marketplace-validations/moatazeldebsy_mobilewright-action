# MobileWright Test Action

[![Test action](https://github.com/moatazeldebsy/mobilewright-action/actions/workflows/test.yml/badge.svg)](https://github.com/moatazeldebsy/mobilewright-action/actions/workflows/test.yml)
[![Release](https://img.shields.io/github/release/moatazeldebsy/mobilewright-action.svg)](https://github.com/moatazeldebsy/mobilewright-action/releases)
[![GitHub Marketplace](https://img.shields.io/badge/Marketplace-MobileWright%20Test%20Action-blue?logo=github)](https://github.com/marketplace/actions/mobilewright-test-action)

Run [MobileWright](https://github.com/mobile-next/mobilewright) mobile tests on GitHub Actions with one step: it boots an **Android emulator** or **iOS simulator** (or uses real devices in **[Mobile Next Cloud](https://mobilenext.ai/pricing)**, **BrowserStack**, **Sauce Labs**, **TestingBot** or **LambdaTest**), installs your app, runs your tests, writes the results to the run page, and uploads the HTML report.

### What is MobileWright?

MobileWright is an open-source framework for testing iOS and Android apps, with an API inspired by Playwright. It drives simulators, emulators and real devices.

### What is the problem?

MobileWright needs a device that is already running. It does not start one, and on a CI machine nothing is running, so tests fail with `No online devices found`. Starting an emulator or simulator in CI takes a fair amount of setup.

### The solution

This action does that setup for you:

1. Checks your inputs against the runner (Android needs `ubuntu-latest`, iOS needs `macos-latest`, device clouds run anywhere).
2. Sets up Node.js and installs your project, with the npm cache.
3. Boots an Android emulator (with KVM acceleration and a cached snapshot) or an iOS simulator (started while dependencies install, with MobileWright's agent installed up front). With a device cloud, no local device is started.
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

### Starter workflow

Everything in one file: Android split across two machines with one combined report, iOS, and real devices on Mobile Next Cloud on demand. Copy it to `.github/workflows/mobile-tests.yml`:

```yaml
name: Mobile tests

on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:

jobs:
  # Android emulator, split across 2 machines
  android:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    strategy:
      fail-fast: false
      matrix:
        shard: [1, 2]
    steps:
      - uses: actions/checkout@v7
      # - run: ./gradlew assembleDebug   # build your app, then pass it with app:
      - uses: moatazeldebsy/mobilewright-action@v1
        with:
          platform: android
          shard: ${{ matrix.shard }}/2
          test-command: npx mobilewright test --project android
          # app: app/build/outputs/apk/debug/app-debug.apk

  # One report and one summary for both Android shards
  android-report:
    needs: android
    if: ${{ !cancelled() }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: moatazeldebsy/mobilewright-action@v1
        with:
          platform: android
          merge-reports: true

  # iOS simulator
  ios:
    runs-on: macos-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v7
      - uses: moatazeldebsy/mobilewright-action@v1
        with:
          platform: ios
          test-command: npx mobilewright test --project ios
          # app: build/MyApp.app.zip   # a simulator build (.app or zipped .app)

  # Real devices on Mobile Next Cloud. Uses your plan's minutes, so manual runs only.
  # Delete this job if you don't have a Mobile Next plan.
  cloud:
    if: github.event_name == 'workflow_dispatch'
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7
      - uses: moatazeldebsy/mobilewright-action@v1
        with:
          platform: mobilenext
          mobilenext-api-key: ${{ secrets.MOBILENEXT_API_KEY }}
          test-command: npx mobilewright test --project cloud
```

It expects these projects in your `mobilewright.config.ts` (rename them in the `--project` options to match yours):

```ts
import { defineConfig } from 'mobilewright';

export default defineConfig({
  testDir: './tests',
  bundleId: 'com.example.app',
  retries: process.env.CI ? 1 : 0, // iOS on GitHub's Macs needs it, see Known limitations
  fullyParallel: true,             // even shards
  projects: [
    { name: 'android', use: { platform: 'android', deviceType: 'emulator' } },
    { name: 'ios', use: { platform: 'ios', deviceType: 'simulator' } },
    { name: 'cloud', use: { platform: 'android', deviceType: 'real', installApps: ['./build/app.apk'] } },
  ],
});
```

To run the cloud job, add your API key as a repository secret named `MOBILENEXT_API_KEY` (see below), then start the workflow from the Actions tab with **Run workflow**.

### Mobile Next Cloud (real devices)

If you have a [Mobile Next Cloud](https://mobilenext.ai/pricing) plan, run on real Android and iOS devices from a cheap `ubuntu-latest` runner. No emulator or simulator is started, and you don't need to change your config to use the cloud.

1. Add your API key as a repository secret named `MOBILENEXT_API_KEY`.
2. Make sure your config asks for real devices, and lists your app in `installApps` (the cloud driver uploads it):

```ts
import { defineConfig } from 'mobilewright';

export default defineConfig({
  testDir: './tests',
  bundleId: 'com.example.app',
  projects: [
    { name: 'android', use: { platform: 'android', deviceType: 'real', installApps: ['./build/app.apk'] } },
  ],
});
```

3. Run it:

```yaml
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7
      - uses: moatazeldebsy/mobilewright-action@v1
        with:
          platform: mobilenext
          mobilenext-api-key: ${{ secrets.MOBILENEXT_API_KEY }}
          test-command: npx mobilewright test --workers=4
```

MobileWright waits up to 15 minutes for a cloud device before it fails (we saw iOS runs on a Hobby plan never get one). Set `use: { allocationTimeout: 5 * 60_000 }` in your config to give up sooner with `device allocation timed out`, and keep `timeout-minutes` on the job above that wait as a backstop. When your plan is out of minutes, the run fails right away with `insufficient_credits — No minutes remaining`. If the job is cancelled, the action passes the cancel on to MobileWright so it can stop the run cleanly.

The action generates `mobilewright.mobilenext.config.ts` next to your config: it loads your config and adds `MobileNextDriver`, and the tests run with `--config` pointing at it. The file is removed after the run. If your config already sets a driver, it's used as is. The driver comes with `mobilewright`; with pnpm, if the action can't find it, add it with `npm i -D @mobilewright/driver-mobilenext` (or your package manager's equivalent). To manage the driver yourself, set `cloud-auto-config: false`, or pass your own `--config` in `test-command`. The `app` input isn't used here, and results also appear in your Mobile Next dashboard.

Leave `--reporter` out of `test-command` for cloud runs. A `--reporter` on the command line replaces the reporter MobileWright uses to upload results (a MobileWright limitation), so the run won't show in your Mobile Next dashboard. The action sets the html and junit reporters through the generated config instead, and warns if it sees `--reporter`.

Your `mobilewright.config.ts` stays as it is. If it uses `projects`, pick one with the test command, for example `test-command: npx mobilewright test --project android`.

### BrowserStack, Sauce Labs, TestingBot and LambdaTest

These clouds work the same way as Mobile Next Cloud. Set `platform`, pass the credentials from secrets, and the action generates `mobilewright.<platform>.config.ts`, which adds the cloud's driver to your config. Your config's projects choose the devices (`deviceName`, `osVersion`, `deviceType`). Unlike Mobile Next, these drivers don't ship with `mobilewright`, so add the one you use to your project:

| `platform` | Driver package | Credential inputs | Secrets to create |
|---|---|---|---|
| `browserstack` | `@browserstack/mobilewright` | `browserstack-username`, `browserstack-access-key` | `BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY` |
| `saucelabs` | `@saucelabs/mobilewright-driver` | `saucelabs-username`, `saucelabs-access-key` | `SAUCE_USERNAME`, `SAUCE_ACCESS_KEY` |
| `testingbot` | `@testingbot/mobilewright-driver` | `testingbot-key`, `testingbot-secret` | `TESTINGBOT_KEY`, `TESTINGBOT_SECRET` |
| `lambdatest` | `@testmuai/mobilewright` (LambdaTest is now TestMu AI) | `lambdatest-username`, `lambdatest-access-key` | `LT_USERNAME`, `LT_ACCESS_KEY` |

```yaml
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v7
      - uses: moatazeldebsy/mobilewright-action@v1
        with:
          platform: saucelabs
          saucelabs-username: ${{ secrets.SAUCE_USERNAME }}
          saucelabs-access-key: ${{ secrets.SAUCE_ACCESS_KEY }}
          test-command: npx mobilewright test --project android
```

The generated config creates the driver with its default options, so the app under test comes from where that driver looks without options. The action's `app` input isn't used with any of them:

- **BrowserStack:** the `BROWSERSTACK_APP` env var on the step (a local path, `https://` URL or `bs://` id).
- **Sauce Labs:** `installApps` in your config.
- **TestingBot:** the driver's `apps` option. Set the driver in your config yourself; the action then uses your config as is.
- **LambdaTest:** the `TESTMU_APP` env var on the step (an `lt://` id, local path or `https://` URL). Every LambdaTest session needs an app.

For other driver options (region, build name, tunnels), set the driver in your config, and the action uses it as is.

The BrowserStack (0.2.0) and LambdaTest (0.1.0) drivers still list MobileWright below 0.1.0 as their peer, so `npm install` refuses them next to MobileWright 1.x. Install them with `npm i -D --legacy-peer-deps <package>`. Both load with MobileWright 1.x. `--legacy-peer-deps` also removes the peers npm installed for MobileWright, so first add `playwright` and `@playwright/test` as dev dependencies of your own (`npm i -D playwright @playwright/test`), or MobileWright fails with `Cannot find package 'playwright'`. The action's CI checks that each of these clouds' generated config loads, but doesn't run tests on their real devices.

## Faster runs

**Caching (on by default)**
- `cache: true` caches npm downloads, keyed on `package-lock.json`.
- `android-avd-cache: true` saves a booted emulator snapshot on the first run, and later runs start from it (usually 1–2 minutes faster). The cache key includes the API level, target, architecture and profile.

**Split the suite across machines (local emulators and simulators)**

One machine can only run a few emulators or simulators, so split the tests with `shard`, then combine the shards in one more job with `merge-reports: true`:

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

  merge:
    needs: test
    if: ${{ !cancelled() }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: moatazeldebsy/mobilewright-action@v1
        with:
          platform: android
          merge-reports: true
```

Each shard uploads its own HTML report (`mobilewright-report-android-shard-1-of-3`, ...) and summary, plus a blob report for merging. The merge job (any runner, no device) combines them into `mobilewright-report-android-merged` and one summary for the whole suite.

If you set `report-name` on the shards (for example to tell apart two sharded jobs in a matrix), set the same `report-name` in the merge job: it picks up only the shards with that name, and the merged report uses that name.

`--shard=N/M` and the reporters are added to the end of `test-command`, so keep the mobilewright call last (for npm scripts use `npm test --`). If your `test-command` sets its own `--reporter`, include `blob` for merging. For balanced shards, set `fullyParallel: true` in your config.

**Cloud devices: more workers, not more machines**

With a device cloud the devices run elsewhere, so one runner can drive many. Raise `--workers` in `test-command` up to the number of parallel devices in your plan, and make sure tests don't share backend state (for example, give each test its own account).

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
- **Device logs** (`mobilewright-device-logs-<platform>` artifact, only when tests fail). Android: the emulator's `logcat`. iOS: the simulator's system log since boot, any crash reports, and `mobilecli-daemon.log` (MobileWright's connection to the simulator; look here for dropped connections). Use them when the app crashed or the device misbehaved. With a device cloud, device logs are in that cloud's dashboard.
- **A header line** at the start of the test step, with platform, device, OS version, shard and Node.js version.

**More detail:** re-run the job with **"Re-run jobs" → "Enable debug logging"**. The action then also turns on MobileWright's debug output (`DEBUG=mw:*`) and prints `mobilewright doctor` before the tests.

**Flaky iOS runs on GitHub's Mac runners.** MobileWright's connection to the simulator is unreliable on hosted Macs: tests fail with `WebSocket connection closed`, `RPC call ... timed out after 60000ms` or `timed out waiting for DeviceKit agent`. In 20 measured runs without retries, half failed this way. Retrying once on CI is the fix for now, and the report still flags those tests as flaky:

```ts
export default defineConfig({
  retries: process.env.CI ? 1 : 0,
  // ...
});
```

## Known limitations

Each item says where the limit comes from: **GitHub** (the hosted runners), **MobileWright** (the test framework), or **this action** (planned work, with a link to its issue).

- **iOS runs on simulators only** (GitHub). Hosted runners can't attach real iPhones, so give the action a simulator build (`.app` or a zipped `.app`). An `.ipa` can't be installed on a simulator. For real iPhones, use [Mobile Next Cloud](#mobile-next-cloud-real-devices).
- **The first iOS run on a hosted Mac is slow** (GitHub). Every fresh macOS runner spends 2–5 minutes setting up a new simulator on its first boot. The action overlaps this with installing dependencies.
- **Cloud runs can wait a long time for a device** (MobileWright). MobileWright waits up to 15 minutes for a cloud device by default. Lower it with `use.allocationTimeout` and set `timeout-minutes` on cloud jobs ([example](#mobile-next-cloud-real-devices)).
- **iOS needs test retries on hosted Macs** (MobileWright). MobileWright's connection to the simulator drops or times out often enough on GitHub's Mac runners that about half of runs without retries fail. Set `retries: 1` on CI ([how](#debugging-failures)). Warming up the simulator before the tests didn't help in our measurements.
- **At most 10 error markers per run** (GitHub). GitHub shows up to 10 error annotations per step. The job summary and HTML report list every failure. A marker points to a file and line only when the error includes a stack trace from your test file.
- **Windows runners aren't supported** (GitHub). Use `ubuntu-latest` for Android and device clouds, and `macos-latest` for iOS.
- **Android needs an x64 Linux runner** (GitHub). GitHub's Arm Linux runners (`ubuntu-24.04-arm`) have no KVM, so the emulator can't start there. The action stops with a clear error.
- **Options are added to the end of `test-command`** (MobileWright). MobileWright reads the shard, reporters and config only from the command line, so with npm scripts use `npm test --`.
- **One local device per job** (this action, planned: [#1](https://github.com/moatazeldebsy/mobilewright-action/issues/1)). The action starts one emulator or simulator, so `--workers` above 1 won't get more local devices. Use [`shard`](#faster-runs) to run on more machines. Cloud runs don't have this limit.

## Requirements

- GitHub-hosted runners: `ubuntu-latest` (Android, device clouds) or `macos-latest` (iOS).
- Self-hosted runners: Actions Runner 2.327.1 or newer (the actions used here run on Node.js 24).
- MobileWright: the action uses the version in your project's `package.json`. It's tested with MobileWright 1.x (currently 1.1.0), which needs Node.js 22.12 or newer. New MobileWright releases are tested here automatically.

## Inputs

| Input | Default | Description |
|---|---|---|
| `platform` | required | `android` (ubuntu runner), `ios` (macOS runner), or a device cloud on any runner: `mobilenext`, `browserstack`, `saucelabs`, `testingbot` or `lambdatest` |
| `mobilenext-api-key` | | Mobile Next Cloud API key, needed for `mobilenext`. Pass it from a secret |
| `browserstack-username`, `browserstack-access-key` | | BrowserStack credentials, needed for `browserstack`. Pass the key from a secret |
| `saucelabs-username`, `saucelabs-access-key` | | Sauce Labs credentials, needed for `saucelabs`. Pass the key from a secret |
| `testingbot-key`, `testingbot-secret` | | TestingBot credentials, needed for `testingbot`. Pass the secret from a secret |
| `lambdatest-username`, `lambdatest-access-key` | | LambdaTest (TestMu AI) credentials, needed for `lambdatest`. Pass the key from a secret |
| `cloud-auto-config` | `true` | Run your config on the device cloud without editing it (the action adds the cloud's driver) |
| `mobilenext-auto-config` | `true` | Deprecated, use `cloud-auto-config`. `false` still turns the generated config off |
| `shard` | | Run one part of the suite, e.g. `1/3` |
| `merge-reports` | `false` | Combine the reports of all shard jobs for this platform into one HTML report and summary. Use in a job after the shard jobs |
| `cache` | `true` | Cache npm downloads (needs `package-lock.json`) |
| `android-avd-cache` | `true` | Cache a booted Android emulator snapshot |
| `working-directory` | `.` | Folder with your `mobilewright.config` file |
| `node-version` | `24` | Node.js version (MobileWright needs 22.12 or newer) |
| `install-command` | `npm ci` | Installs your project dependencies |
| `test-command` | `npx mobilewright test` | Runs the tests. Without `--reporter`, the action adds `html,junit` (plus `blob` when sharding). It must end with the mobilewright call (`npm test --` works, `npm test` doesn't), because options are added at the end |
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
