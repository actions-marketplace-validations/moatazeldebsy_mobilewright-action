# MobileWright Test Action

[![Test action](https://github.com/moatazeldebsy/mobilewright-action/actions/workflows/test.yml/badge.svg)](https://github.com/moatazeldebsy/mobilewright-action/actions/workflows/test.yml)
[![Release](https://img.shields.io/github/release/moatazeldebsy/mobilewright-action.svg)](https://github.com/moatazeldebsy/mobilewright-action/releases)

Run [MobileWright](https://github.com/mobile-next/mobilewright) mobile tests on GitHub Actions with one step: it boots an **Android emulator** or **iOS simulator**, installs your app, runs your tests, writes the results to the run page, and uploads the HTML report.

### What is MobileWright?

MobileWright is an open-source framework for testing iOS and Android apps, with an API inspired by Playwright. It drives simulators, emulators and real devices.

### What is the problem?

MobileWright needs a device that is already running. It does not start one, and on a CI machine nothing is running, so tests fail with `No online devices found`. Starting an emulator or simulator in CI takes a fair amount of setup.

### The solution

This action does that setup for you:

1. Checks your inputs against the runner (Android needs `ubuntu-latest`, iOS needs `macos-latest`).
2. Sets up Node.js and installs your project.
3. Boots an Android emulator (with KVM acceleration) or an iOS simulator.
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
      - uses: actions/checkout@v4
      - uses: moatazeldebsy/mobilewright-action@v1
        with:
          platform: ${{ matrix.platform }}
```

Android only, installing an `.apk` built earlier in the job:

```yaml
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      # ... build your app ...
      - uses: moatazeldebsy/mobilewright-action@v1
        with:
          platform: android
          app: app/build/outputs/apk/debug/app-debug.apk
          android-api-level: 34
```

Your `mobilewright.config.ts` stays as it is. If it uses `projects`, pick one with the test command, for example `test-command: npx mobilewright test --project android --reporter html,junit`.

## Inputs

| Input | Default | Description |
|---|---|---|
| `platform` | required | `android` (ubuntu runner) or `ios` (macOS runner) |
| `working-directory` | `.` | Folder with your `mobilewright.config` file |
| `node-version` | `24` | Node.js version (MobileWright needs 22.12 or newer) |
| `install-command` | `npm ci` | Installs your project dependencies |
| `test-command` | `npx mobilewright test --reporter html,junit` | Runs the tests. Keep the `junit` reporter for the summary |
| `summary` | `true` | Write the results to the job summary |
| `app` | | App to install first, relative to `working-directory`. Android: `.apk`. iOS: simulator `.app` or a `.zip` of one (an `.ipa` can't be installed on a simulator) |
| `android-api-level` | `34` | Android emulator API level |
| `android-target` | `google_apis` | Android system image target |
| `android-arch` | `x86_64` | Android emulator CPU architecture |
| `android-profile` | `pixel_6` | Android emulator hardware profile |
| `ios-device` | | Simulator name, e.g. `iPhone 16`. Empty picks an iPhone on the newest iOS runtime |
| `upload-report` | `true` | Upload the HTML report as an artifact |
| `report-path` | `mobilewright-report` | HTML report folder, relative to `working-directory` |
| `report-name` | `mobilewright-report-<platform>` | Artifact name |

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
