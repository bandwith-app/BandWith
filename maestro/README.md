# Emulator check (Maestro)

The app on real emulators, before anything ships. Playwright (`e2e/`) proves the
flows in a browser; this proves what only the native shell can: the WKWebView on
iOS, the Android WebView, Android's system Back, the on-screen keyboard, the
custom-scheme links, safe areas.

**Rule:** nothing ships (Vercel deploy, Android release, device builds) before a
passing emulator check of that exact commit. The release scripts enforce it.

## Run it

```sh
scripts/emulator-check.sh            # or: pnpm emulator:check
```

One command, about 20–25 minutes on a busy Mac:

1. Builds the **demo** web bundle of HEAD (`VITE_DEMO_MODE`, dev mode: local
   sample data, no Supabase) and injects `setup/bw-maestro-setup.js` into it.
2. Builds a **fresh** iOS simulator `App.app` (xcodebuild, DerivedData in
   `~/Library/Caches/bandwith-emulator-check`) and a debug APK with that bundle.
   Never a re-signed old App.app: that gave the black WebView. `dist/`, the
   native `public/` folders, `Podfile.lock` and `capacitor.settings.gradle` are
   put back afterwards.
3. Boots private devices, created when missing:
   - **BW Check iPhone**: iPhone 17 Pro Max, iOS 27.0
   - **BW Check iPad**: iPad Pro 11-inch (M5), iOS 27.0
   - **BW_Check_API36**: Pixel 7 AVD, API 36, `hw.keyboard=yes`, headless, port 5584

   It never touches other sessions' simulators ("iPhone 17 Pro Max (splash
   QA)", `Modo_Taccuino_API36`, the EV/GS/… devices).
4. Installs the app and runs `maestro/flows` on the three devices in parallel:
   iPhone = tag `ios`, iPad = `ios` without `phone-only`, Android = `android`.
5. Shuts the devices down. On success it writes
   `.emulator-check/<full HEAD sha>.json` (git-ignored; also copied to the main
   clone's `.emulator-check/` when run from a worktree): date, devices, Maestro
   version, every flow's result and the screenshot folder. On failure it exits 1
   and prints `FAILED: <flow> on <device>`; everything is in
   `.emulator-check/runs/<run>/` (Maestro logs, JUnit, screenshots, the screen
   hierarchy at the failing step) and `.emulator-check/last-run.json`.

The app sources and the flows must be committed: the check is of HEAD.

Options, for iterating on flows (none of them writes a release marker):
`--devices iphone,android` (a subset), `--flows smoke,keyboard-chat` (a subset),
`--reuse-build` (skip the builds when they are of this commit),
`--keep-devices` (leave the devices booted afterwards).

## Run it on GitHub instead (the Mac stays free)

The same check runs on GitHub's runners: `.github/workflows/emulators.yml`,
started by hand (it is not automatic yet):

```sh
gh workflow run emulators.yml -f ref=<sha>                                  # Android only (free)
gh workflow run emulators.yml -f ref=<sha> -f ios_runner=xcode-27-xlarge    # all three (iOS billed)
gh run list -w emulators.yml -L 3                                           # its run id
gh run watch <run id>
scripts/emulator-check.sh --from-cloud <run id>      # on the Mac, with HEAD = that commit
scripts/emulator-check.sh --duo-ok                   # after the Duo, as usual
```

**iOS needs a larger, billed runner.** On the standard (free) macOS runners
(3 cores, 7 GB) an iOS simulator drives the load average to 300–500: with the
`xcode-27` image (the only one with iOS 27) the runner froze after the boot
every time (no step finished, not even its timeout, no logs), and with
`macos-26` (iOS 26.5) the flows ran but 6 of 19 failed from slowness
(`smoke`, keyboard probes, sheets) where the Mac passes. So the iPhone and
iPad jobs only run with `ios_runner=xcode-27-xlarge` (5-core M2 Pro,
$0.102/min, not free for public repos). That one can freeze too, though rarely
(iPad 2/2 of run 51043377370, Dec 22: no log, no artifact; the iPad job beside
it peaked at a load of 512). So the iOS flows wait up to 4 minutes for the load
to drop, and Maestro silent for 10 minutes is stopped, so the log is kept if the machine
still answers. A single
job can be run again without the others: `gh run rerun --job <job id>`.
Without a larger runner the run checks Android
only and its result is "partial": it never becomes a release marker.

What runs:

1. **Demo web bundle** (ubuntu): the demo build of the commit with
   `setup/bw-maestro-setup.js` injected, built once and shared
   (`scripts/emulator-ci.sh web`, same steps as the local check).
2. **Android APK** (ubuntu): one debug APK (JDK 21, `CAP_DEBUG`).
   **iOS app** (standard `xcode-27` runner, free, Xcode 27.3 = the Mac's build
   27C47; only with `ios_runner`): one fresh simulator `App.app` (CocoaPods +
   xcodebuild, UTF-8 locale, ad hoc signed).
3. Device jobs run their share of the flows (`BW_SHARD=k/n`: every n-th flow
   of the device's tag set, by file name; together the shards run exactly the
   device's flows):
   - **android 1/3 … 3/3** (ubuntu with KVM, free): BW_Check_API36, Pixel 7,
     API 36 x86_64, `hw.keyboard=yes`, `show_ime_with_hard_keyboard=1`, tag
     `android`. Each boots its emulator while the APK builds, then takes the
     run's APK (`wait-artifact`).
   - **iphone 1/2, 2/2**: "BW Check iPhone", iPhone 17 Pro Max, iOS 27.0, tag `ios`
   - **ipad 1/2, 2/2**: "BW Check iPad", iPad Pro 11-inch (M5), iOS 27.0, `ios`
     without `phone-only`

   The iOS jobs start after the App.app is built (a billed runner doesn't
   wait), and turn off the keyboard auto-minimization, as on the Mac.
4. **Result**: reads every shard's JUnit file and writes `result.json` (the
   artifact `emulator-result`): same shape and pass rule as the local
   `result.json` (every flow on all three devices passed; a missing shard
   fails its device). It fails on a failed flow and the job summary lists
   `FAILED: <flow> on <device>`.

Every device job uploads `results-<device>-<shard>`: Maestro's log, JUnit, the
screenshots (`screenshots/<device>--<flow>--<name>.png`), the failing step's
hierarchy (and a load log on iOS, the emulator log on Android). The build jobs
upload their logs. The shard counts are in the workflow (`SHARDS` and the two
matrices).

**Which commits, and the caches.** The jobs run the commit's own code (pnpm
install, Gradle, pod install, the flows), so `ref` must be a commit on one of
this repository's branches (a branch, a tag or a sha): a pull request ref
(`refs/pull/...`, which can be a fork's) or a commit on no branch is refused
(`scripts/emulator-ci.sh checkout`, in every job). The pnpm store, Gradle,
Pods and DerivedData caches are restored and saved only for commits on main;
other commits build without them (pnpm/Gradle) or only restore them
(Pods/DerivedData). Maestro and the Android emulator and system image are
saved right after their download, before any of the commit's code runs.
Checkouts keep no git credentials.

**A flaky shard: start a fresh run.** Don't use "Re-run failed jobs": the
re-run shard uploads `results-<device>-<shard>` again into the same run
(artifact name conflict) and the Result job then mixes the attempts. Run
`gh workflow run emulators.yml -f ref=<sha> ...` again and use the new run id
for `--from-cloud`.

The workflow uses its own `scripts/emulator-ci.sh` and
`scripts/emulator-cloud.mjs` (from the branch it is started on) and the app,
native projects and flows of the commit under test, so any commit can be
checked.

`--from-cloud <run id>` (`scripts/emulator-cloud.mjs marker`) downloads the
run's `emulator-result` with `gh` and writes the same
`.emulator-check/<sha>.json` as a local pass (plus `source: github-actions`,
the run URL and each job's time). It refuses a run that is still going, a run
of another workflow, a run with any job not successful, a result of another
commit than HEAD, a failed flow or a missing device (so an Android-only run
never counts), and a run not started by hand from main (the workflow and its
scripts are main's). To accept a run of the workflow from another branch on
purpose (for example while this workflow itself is on a branch), set
`BW_CLOUD_ALLOW_BRANCH=<branch>` (`emulator-cloud.mjs marker --allow-branch`).
The Duo stays a manual check on the Mac: `--duo-ok` signs off a cloud marker
the same way. A new `--from-cloud` replaces the commit's marker and resets
its Duo sign-off (it says so): run `--duo-ok` again.

Differences from the Mac: the Android image is x86_64 (the Mac's is arm64)
and renders with SwiftShader (no GPU on the runner); System UI can raise an
"isn't responding" dialog while it boots, so error dialogs are turned off
(`hide_error_dialogs`) and one already up is answered "Wait". Each device
shard gets its own machine, so no device slows the others.

### The Duo

Maestro can't set the iPhone Duo's postures (Device Hub does), so the Duo is a
manual step. The script prints the checklist at the end; check it on the Duo
simulator (by hand or with computer use), then:

```sh
scripts/emulator-check.sh --duo-ok
```

That marks the Duo signed off on the commit's passing run. Releases need both.

## The gate

`scripts/emulator-gate.mjs` checks `.emulator-check/<HEAD sha>.json`: it must
exist, name this exact commit, have every flow passed and the Duo signed off.
It is called by:

- `scripts/release-android.sh <version> --publish`: refuses before building.
  A build without `--publish` doesn't need it.
- `scripts/deploy-web.sh` (or `pnpm deploy:web`): the only way to deploy the web
  app to production. It wraps `npx vercel@latest deploy --prod --yes` and also
  refuses uncommitted app changes (the Vercel CLI uploads the working tree).
  `--dry-run` prints the command instead of deploying.

Emergency escape hatch, on both: `--skip-emulator-check "<reason>"`. It prints a
warning and records the reason: in the GitHub release notes (Android), in the
deployment's metadata `emulatorCheckSkipped` (Vercel). A reason is required.

The gate's tests: `scripts/emulator-gate.test.ts` (vitest, part of `pnpm test`).

## The flows

| Flow | What it proves | iPhone | iPad | Android |
| --- | --- | --- | --- | --- |
| `smoke` | Home, Calendar, a gig, Chat, Settings, Repertoire (songs) render; nothing blank | ✓ | ✓ | ✓ |
| `mark-all-read` | Mark all as read clears the unread count (admin, then member) | ✓ | ✓ | ✓ |
| `rsvp-reopen` | A member ACCEPTs a gig invitation: the gig stays open on the answer, counted in the lineup; Back, reopened: it stays open while the answer syncs | ✓ | ✓ | ✓ |
| `contracts-back` | "No contract yet" → Contracts & docs with the gig's contract filled in → Back → Go back → the gig | ✓ | ✓ | ✓ |
| `member-no-client` | A member never sees the client (Home, the gig, scrolled) | ✓ | ✓ | ✓ |
| `role-change-cache` | Same device, cache kept: admin → member hides the client; member → admin shows it and fills a new contract | ✓ | ✓ | ✓ |
| `unsaved-changes` | An edited overview sheet (another event type) asks "Save your changes?"; Keep editing keeps it, Discard drops it | ✓ | ✓ | ✓ |
| `venue-one-tap` | Poll location: one tap on a suggestion picks it and closes the list | ✓ | ✓ | ✓ |
| `keyboard-sheet-title`, `keyboard-sheet-venue` | Keyboard up in a gig's title / venue sheet: the field is in sight above the keyboard, not covered, got there in one move (keyboard probe) | ✓ | ✓ | ✓ |
| `keyboard-sheet-cancel` (`android`) | Keyboard up in the venue sheet: Cancel takes the first tap ("Save your changes?"), not only closes the keyboard. iOS by hand: with the keyboard up iOS reports WebView positions off by the page's scroll, so Maestro's taps miss | | | ✓ |
| `keyboard-contract`, `keyboard-contract-notes` | Keyboard probe on a new contract: the client email in Details (where the keyboard comes up on phones), the document's text (Edit the text) | ✓ | ✓ | ✓ |
| `keyboard-poll` | Keyboard probe on the poll location; phones: BACK / PUBLISH POLL steps aside and comes back | ✓ | ✓ | ✓ |
| `keyboard-gig-wizard`, `keyboard-chat` | Keyboard probe on the gig wizard (client) and a chat's message box | ✓ | ✓ | ✓ |
| `keyboard-sign-in`, `keyboard-create-account` | Keyboard probe on Sign in (email, password) and Create account (name, email, password), signed out | ✓ | ✓ | ✓ |
| `pinned-topbar` (`phone-only`) | A gig scrolled to the end keeps Back on screen | ✓ | | ✓ |
| `android-back` (`android`) | System Back closes one layer at a time: calendar search (keyboard, then search), date picker, Contracts & docs → gig, inbox, Create menu | | | ✓ |

Each flow starts from a clean install state (`launchApp: clearState`) and takes
screenshots at its key steps.

### Writing flows

- Before a tap on a gig's page scroll with `centerElement: true`: a row under a
  bar fixed at the bottom ("Open Live") counts as visible, and the tap meets the bar.
- Select by visible text and accessibility labels (the WebView exposes
  `aria-label`s). On Android the DevTools hierarchy gives an icon button's
  `aria-label` as its id, not its text: tap those with
  `subflows/tap-label.yaml`. Text the app shows in capitals (CSS `text-transform`) is
  exposed in capitals: match with `(?i)`.
- Setup goes through `subflows/start.yaml` (`env: SETUP`, `ROLE`) and the setup
  link, not through the UI: `app.bandwith.mobile://auth/maestro?role=member`
  (iOS) / `com.bandwith.app://auth/maestro?…` (Android). The app ignores these
  links; `setup/bw-maestro-setup.js` applies them to the demo database and
  reloads (`role`, `keep=1` to keep the offline cache, `pending=<event title>`,
  `signout=1`; `blur=1` only closes the keyboard).
  iOS asks "Open in BandWith?" first; the subflow answers it.
- The setup script also fixes the clock (Mon 16 Nov 2026, 10:00 device time,
  like the e2e suite), signs in to the demo, marks the role tours seen, closes
  the urgent pop-up whenever it appears, and answers Photon / Open-Meteo with
  canned data (no network needed).
- Keyboard: `subflows/type-and-check.yaml` focuses a field, types, and asks the
  keyboard probe (in `setup/bw-maestro-setup.js`). It follows the field from
  focus until it has rested for a second with the keyboard up (the app marks
  it: `data-keyboard="open"`), then checks its centre is inside the web view
  (which ends at the keyboard) and nothing covers it, and that it got there in
  one move: a field that goes one way and then back by more than 24 px
  jumped (or by more than the keyboard itself changed in height, 64 px at most: Android
  drops its suggestion strip from an email to a password).
  A failure names the field, why, and the field's path (`top 388 > 422 > …`).
  One flow per screen, so one bug doesn't hide the others.
  The Android AVD has a hardware keyboard (Maestro types with it) and
  `show_ime_with_hard_keyboard=1`, so the on-screen one still comes up.
  On iOS the subflow types after the probe's answer: Maestro types there with
  XCTest's synthetic hardware-keyboard events, and iOS answers the first one
  by hiding the on-screen keyboard and showing it again a second later (the
  web view grows back and shrinks again). Taps on the on-screen keys fire no
  keyboard events, so that bounce is Maestro's, not something a person sees.
  The script turns off the simulators' keyboard auto-minimization: after
  Maestro's synthetic typing the iPad otherwise shows only its shortcut bar,
  even after a reboot, and the probe sees no keyboard.
  `subflows/hide-keyboard.yaml` closes it (Android Back; on iOS the setup link
  `blur=1`: a tap outside a field doesn't blur it in WKWebView and Maestro's
  `hideKeyboard` can't close its keyboard).
- A new fix that a browser can't prove (system Back, keyboard, native plugin,
  WebView-only CSS) gets a flow here and a row in [e2e/FLOWS.md](../e2e/FLOWS.md).

Run one flow while writing it (devices booted, app installed by an earlier run):

```sh
maestro --device <udid or emulator-5584> test maestro/flows/smoke.yaml \
  -e APP_ID=app.bandwith.mobile -e SETUP= -e ROLE=        # com.bandwith.app on Android
```

## Install

```sh
brew tap mobile-dev-inc/tap && brew install mobile-dev-inc/tap/maestro   # 2.12.1 here
```

Maestro needs Java 17+: the script uses openjdk 21
(`/opt/homebrew/opt/openjdk@21`). It sets `MAESTRO_CLI_NO_ANALYTICS=1`.
Android also needs the `android-36` arm64 system image and the cmdline-tools
(`avdmanager`). CocoaPods needs a UTF-8 locale (the script sets it).
