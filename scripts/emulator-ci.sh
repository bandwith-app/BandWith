#!/usr/bin/env bash
# The emulator check's steps on GitHub Actions (.github/workflows/emulators.yml).
# Same builds, devices and flows as scripts/emulator-check.sh (the local path),
# split so each device runs in its own job:
#
#   scripts/emulator-ci.sh checkout <ref>              fetch the commit under test into . (vetted:
#                                                    see below); prints sha=<sha> and main=<true|false>
#   scripts/emulator-ci.sh web <out>                   demo web bundle + Maestro setup script
#   scripts/emulator-ci.sh ios-sim <iphone|ipad>       create + boot the simulator, print its udid
#   scripts/emulator-ci.sh ios-build <web> <out>       fresh simulator App.app (CocoaPods + xcodebuild)
#   scripts/emulator-ci.sh ios-install <udid> <app>    keyboard setting + install
#   scripts/emulator-ci.sh avd-create                  BW_Check_API36 (Pixel 7, API 36, x86_64, hw keyboard)
#   scripts/emulator-ci.sh avd-boot <log>              start it headless (background)
#   scripts/emulator-ci.sh android-build <web> <out>   debug APK (JDK 21)
#   scripts/emulator-ci.sh avd-install <apk>           wait for boot, keyboard setting, install
#   scripts/emulator-ci.sh flows <iphone|ipad|android> <device> <out>   run the flows (exit = Maestro's)
#   scripts/emulator-ci.sh wait-artifact <name> <dir> <job>   wait for this run's build artifact
#                                                    (GH_TOKEN), download it; fail if <job> failed
#
# Run from the root of the checkout being tested (its app, native projects and
# maestro/ flows); the workflow runs its own copy of this script, so a commit
# from before the cloud check existed can be checked too.
# Only for CI runners: it changes dist/ and the native projects in place
# (the checkout is thrown away afterwards). Locally, use scripts/emulator-check.sh.
#
# checkout: the workflow runs the commit's code (pnpm install, Gradle, pod
# install, the flows) in jobs that can write the Actions cache, so it only
# takes commits of this repository: a ref of a pull request (refs/pull/...,
# which can come from a fork) is refused, and the commit has to be on one of
# the repository's own branches (fetched without file contents to check).
# main=true when the commit is on main: only then do the jobs save caches.
set -euo pipefail

if [ "${1:-}" = checkout ]; then
  want="${2:?ref}"
  url="${BW_CI_REMOTE:-https://github.com/${GITHUB_REPOSITORY:-bandwith-app/BandWith}.git}"
  refuse() { echo "Refused \"$want\": $*" >&2; exit 1; }
  case "$want" in
    refs/pull/* | pull/* | */pull/*) refuse "a pull request ref (it can come from a fork). Check a commit of a branch of this repository." ;;
    -* | *..* | *:* | *[[:space:]]*) refuse "not a branch, tag or commit sha." ;;
  esac
  vet="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/bw-vet.XXXXXX")"
  git init -q --bare "$vet"
  # git's own clean-up runs in the background: it would still write here while rm (below) deletes.
  git -C "$vet" config gc.auto 0
  git -C "$vet" config maintenance.auto false
  # Commits only (no trees or blobs), and never fetch a missing object on demand:
  # a sha that is not on a branch or tag here is not resolved at all.
  export GIT_NO_LAZY_FETCH=1
  git -C "$vet" fetch -q --no-tags --filter=tree:0 "$url" '+refs/heads/*:refs/remotes/origin/*' '+refs/tags/*:refs/tags/*'
  sha=""
  for cand in "refs/remotes/origin/$want" "refs/tags/$want" "$want"; do
    sha="$(git -C "$vet" rev-parse -q --verify "$cand^{commit}" 2>/dev/null)" && break
    sha=""
  done
  [ -n "$sha" ] || refuse "no such branch, tag or commit in this repository."
  [ -n "$(git -C "$vet" for-each-ref --contains "$sha" --count=1 refs/remotes/origin/)" ] ||
    refuse "commit ${sha:0:12} is not on any branch of this repository."
  main=false
  git -C "$vet" merge-base --is-ancestor "$sha" refs/remotes/origin/main 2>/dev/null && main=true
  rm -rf "$vet" || true # only a temporary folder: it never fails the job
  unset GIT_NO_LAZY_FETCH
  git init -q .
  git remote add origin "$url" 2>/dev/null || git remote set-url origin "$url"
  git fetch -q --no-tags --depth=1 origin "$sha"
  git -c advice.detachedHead=false checkout -q --detach "$sha"
  printf '[%s] Checked out %s (%s, on main: %s)\n' "$(date +%H:%M:%S)" "$sha" "$want" "$main" >&2
  printf 'sha=%s\nmain=%s\n' "$sha" "$main"
  exit 0
fi

[ -d maestro/flows ] && [ -d ios/App ] && [ -d android ] || { echo "Run from the root of the BandWith checkout under test." >&2; exit 1; }
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true

IOS_RUNTIME="${BW_IOS_RUNTIME:-com.apple.CoreSimulator.SimRuntime.iOS-27-0}"
IOS_APP_ID="app.bandwith.mobile"
ANDROID_APP_ID="com.bandwith.app"
AVD_NAME="BW_Check_API36"
AVD_IMAGE="system-images;android-36;default;x86_64"
AVD_PORT=5584
ANDROID_SERIAL_ID="emulator-$AVD_PORT"
# One AVD folder for avdmanager and the emulator (newer cmdline-tools default to XDG paths).
export ANDROID_AVD_HOME="${ANDROID_AVD_HOME:-$HOME/.android/avd}"
DERIVED="${BW_EMULATOR_DERIVED_DATA:-$HOME/Library/Developer/Xcode/DerivedData/bw-emulator-check}"

abs() { mkdir -p "$1" && (cd "$1" && pwd); }
log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*" >&2; }

# Answers "Wait" to any "<app> isn't responding" dialog on the emulator.
dismiss_anr() {
  local quiet=0 xml bounds
  for _ in $(seq 1 30); do
    xml="$(adb -s "$ANDROID_SERIAL_ID" exec-out uiautomator dump /dev/tty 2>/dev/null || true)"
    if printf '%s' "$xml" | grep -q "isn't responding\|isn&apos;t responding"; then
      quiet=0
      bounds="$(printf '%s' "$xml" | grep -o 'text="Wait"[^>]*bounds="\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]"' | grep -o '\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]' | head -1)"
      log "Dismissing an ANR dialog ($bounds)"
      if [ -n "$bounds" ]; then
        set -- $(echo "$bounds" | tr -c '0-9' ' ')
        adb -s "$ANDROID_SERIAL_ID" shell input tap $((($1 + $3) / 2)) $((($2 + $4) / 2)) || true
      else
        adb -s "$ANDROID_SERIAL_ID" shell input keyevent KEYCODE_ENTER || true
      fi
    else
      quiet=$((quiet + 1))
      [ "$quiet" -ge 3 ] && return 0
    fi
    sleep 2
  done
}

cmd="${1:-}"; shift || true
case "$cmd" in
  web)
    out="${1:?out dir}"
    NODE_ENV=development VITE_DEMO_MODE=true npx vite build --mode development --outDir "$out" --emptyOutDir --logLevel error
    cp maestro/setup/bw-maestro-setup.js "$out/"
    node -e '
      const fs = require("fs"); const f = process.argv[1]; const html = fs.readFileSync(f, "utf8");
      if (!html.includes("<head>")) process.exit(1);
      fs.writeFileSync(f, html.replace("<head>", "<head>\n    <script src=\"/bw-maestro-setup.js\"></script>"));
    ' "$out/index.html"
    grep -q bw-maestro-setup "$out/index.html"
    git rev-parse HEAD >"$out/.bw-sha"
    ;;

  ios-sim)
    case "${1:?iphone|ipad}" in
      iphone) name="BW Check iPhone"; type="com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro-Max" ;;
      ipad) name="BW Check iPad"; type="com.apple.CoreSimulator.SimDeviceType.iPad-Pro-11-inch-M5-12GB" ;;
      *) echo "unknown device $1" >&2; exit 1 ;;
    esac
    if ! udid="$(xcrun simctl create "$name" "$type" "$IOS_RUNTIME" 2>/tmp/simctl-create.err)"; then
      cat /tmp/simctl-create.err >&2
      xcrun simctl list runtimes >&2
      xcrun simctl list devicetypes | grep -E 'iPhone 1[78]|iPad Pro 11' >&2
      exit 1
    fi
    log "Created $name ($type, $IOS_RUNTIME) $udid"
    start=$(date +%s)
    xcrun simctl boot "$udid" >/dev/null 2>&1 || true
    xcrun simctl bootstatus "$udid" -b >/dev/null
    log "Booted in $(($(date +%s) - start)) s"
    echo "$udid"
    ;;

  ios-build)
    web="${1:?web dir}"; out="$(abs "${2:?out dir}")"
    rm -rf dist && cp -R "$web" dist
    CAP_DEBUG=true npx cap copy ios >"$out/cap-ios.log" 2>&1 || { cat "$out/cap-ios.log" >&2; exit 1; }
    log "pod install"
    (cd ios/App && pod install >"$out/pod.log" 2>&1) || { tail -40 "$out/pod.log" >&2; exit 1; }
    log "xcodebuild"
    xcodebuild -workspace ios/App/App.xcworkspace -scheme App -configuration Debug -sdk iphonesimulator \
      -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DERIVED" \
      ENABLE_MODULE_VERIFIER=NO IPHONEOS_DEPLOYMENT_TARGET=17.0 CODE_SIGNING_ALLOWED=NO COMPILER_INDEX_STORE_ENABLE=NO \
      -quiet build >"$out/xcodebuild.log" 2>&1 || { tail -60 "$out/xcodebuild.log" >&2; exit 1; }
    rm -rf "$out/App.app" && cp -R "$DERIVED/Build/Products/Debug-iphonesimulator/App.app" "$out/App.app"
    # Unsigned simulator build: sign it ad hoc so WebKit's processes start.
    codesign --force --deep --sign - "$out/App.app" >/dev/null 2>&1
    grep -q bw-maestro-setup "$out/App.app/public/index.html" || { echo "The iOS app has no Maestro setup script." >&2; exit 1; }
    ;;

  ios-install)
    udid="${1:?udid}"; app="${2:?App.app}"
    xcrun simctl bootstatus "$udid" -b >/dev/null
    # Maestro types with XCTest's synthetic hardware keyboard; with automatic
    # minimization on, the iPad then shows only its shortcut bar (see
    # scripts/emulator-check.sh).
    xcrun simctl spawn "$udid" defaults write com.apple.keyboard.preferences AutomaticMinimizationEnabled -bool false
    xcrun simctl uninstall "$udid" "$IOS_APP_ID" >/dev/null 2>&1 || true
    xcrun simctl install "$udid" "$app"
    ;;

  avd-create)
    avdmanager="$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager"
    [ -x "$avdmanager" ] || avdmanager="$(ls "$ANDROID_HOME"/cmdline-tools/*/bin/avdmanager | head -1)"
    mkdir -p "$ANDROID_AVD_HOME"
    echo no | "$avdmanager" create avd --force -n "$AVD_NAME" -k "$AVD_IMAGE" -d pixel_7 -p "$ANDROID_AVD_HOME/$AVD_NAME.avd"
    cfg="$ANDROID_AVD_HOME/$AVD_NAME.avd/config.ini"
    # Typing needs a hardware keyboard; the on-screen one still shows.
    sed -i -e 's/^hw\.keyboard *=.*/hw.keyboard=yes/' -e 's/^hw\.ramSize *=.*/hw.ramSize=3072/' "$cfg"
    grep -q '^hw.keyboard=yes' "$cfg" || echo 'hw.keyboard=yes' >>"$cfg"
    grep -q '^hw.ramSize=' "$cfg" || echo 'hw.ramSize=3072' >>"$cfg"
    ;;

  avd-boot)
    logf="${1:?log file}"
    # No GPU on the runner: SwiftShader. The local check uses the Mac's GPU
    # because there the two iOS simulators share the machine; here the
    # emulator has the runner to itself. Vulkan off: on the headless runner
    # its SwiftShader path took the emulator down mid-run once ("device
    # offline"); the WebView draws with GLES either way.
    nohup "$ANDROID_HOME/emulator/emulator" -avd "$AVD_NAME" -port "$AVD_PORT" -no-window -no-audio -no-boot-anim \
      -no-snapshot -gpu "${BW_AVD_GPU:-swiftshader_indirect}" -feature -Vulkan -camera-back none -camera-front none \
      -accel on >"$logf" 2>&1 &
    echo $!
    ;;

  android-build)
    web="${1:?web dir}"; out="$(abs "${2:?out dir}")"
    rm -rf dist && cp -R "$web" dist
    CAP_DEBUG=true npx cap sync android >"$out/cap-android.log" 2>&1 || { cat "$out/cap-android.log" >&2; exit 1; }
    (cd android && ./gradlew assembleDebug -q >"$out/gradle.log" 2>&1) || { tail -60 "$out/gradle.log" >&2; exit 1; }
    cp android/app/build/outputs/apk/debug/app-debug.apk "$out/app-debug.apk"
    unzip -p "$out/app-debug.apk" assets/public/index.html | grep -q bw-maestro-setup || { echo "The APK has no Maestro setup script." >&2; exit 1; }
    ;;

  avd-install)
    apk="${1:?apk}"
    adb -s "$ANDROID_SERIAL_ID" wait-for-device
    for _ in $(seq 1 240); do
      [ "$(adb -s "$ANDROID_SERIAL_ID" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break
      sleep 2
    done
    [ "$(adb -s "$ANDROID_SERIAL_ID" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] || { echo "The Android emulator did not finish booting." >&2; exit 1; }
    adb -s "$ANDROID_SERIAL_ID" shell settings put secure show_ime_with_hard_keyboard 1 >/dev/null 2>&1 || true
    # Software rendering on a busy runner: System UI can miss a deadline while
    # the emulator boots next to the Gradle build, and its "isn't responding"
    # dialog then covers every flow. No error dialogs (read on the next
    # configuration change, hence the density round trip), and any one already
    # up is answered "Wait".
    adb -s "$ANDROID_SERIAL_ID" shell settings put global hide_error_dialogs 1 >/dev/null 2>&1 || true
    adb -s "$ANDROID_SERIAL_ID" shell wm density 421 >/dev/null 2>&1 && adb -s "$ANDROID_SERIAL_ID" shell wm density reset >/dev/null 2>&1 || true
    dismiss_anr
    adb -s "$ANDROID_SERIAL_ID" uninstall "$ANDROID_APP_ID" >/dev/null 2>&1 || true
    adb -s "$ANDROID_SERIAL_ID" install -r "$apk" >/dev/null
    ;;

  flows)
    id="${1:?iphone|ipad|android}"; dev="${2:?device}"; out="$(abs "${3:?out dir}")"
    case "$id" in
      iphone) app="$IOS_APP_ID"; form=phone; tags=(--include-tags ios) ;;
      ipad) app="$IOS_APP_ID"; form=tablet; tags=(--include-tags ios --exclude-tags phone-only) ;;
      android) app="$ANDROID_APP_ID"; form=phone; tags=(--include-tags android) ;;
      *) echo "unknown device $id" >&2; exit 1 ;;
    esac
    flows=(maestro/flows)
    [ -n "${BW_FLOWS:-}" ] && { flows=(); for f in ${BW_FLOWS//,/ }; do flows+=("maestro/flows/$f.yaml"); done; }
    # BW_SHARD=k/n: this job runs every n-th flow of the device's tag set,
    # starting at the k-th (1-based, by file name); the shards together run
    # exactly the flows the whole device would.
    if [ -n "${BW_SHARD:-}" ]; then
      k="${BW_SHARD%/*}"; n="${BW_SHARD#*/}"
      # The tags line of each flow's header: inline (tags: [a, b]) or a block
      # list. A tags: key in any other form fails the job: no flow drops out
      # of every shard silently.
      picked="$(node -e '
        const fs = require("fs"); const [inc, exc, k, n] = process.argv.slice(1);
        const unq = (t) => t.trim().replace(/^(["'"'"'])(.*)\1$/, "$2");
        const tagsOf = (f) => {
          const lines = fs.readFileSync(`maestro/flows/${f}`, "utf8").split(/^---\s*$/m)[0].split("\n");
          const i = lines.findIndex((l) => /^tags\s*:/.test(l));
          if (i < 0) return [];
          const rest = lines[i].replace(/^tags\s*:\s*/, "").replace(/\s+#.*$/, "").trim();
          const inline = rest.match(/^\[([^\]]*)\]$/);
          if (inline) return inline[1].split(",").map(unq).filter(Boolean);
          const block = [];
          for (let j = i + 1; j < lines.length && /^\s+-\s*\S/.test(lines[j]); j++) block.push(unq(lines[j].replace(/^\s+-\s*/, "").replace(/\s+#.*$/, "")));
          if (rest === "" && block.length) return block;
          console.error(`maestro/flows/${f}: cannot read its tags (${lines[i].trim()}). Write them as tags: [a, b] or a "- a" list.`);
          process.exit(1);
        };
        const files = fs.readdirSync("maestro/flows").filter((f) => f.endsWith(".yaml")).sort();
        const tagged = files.filter((f) => { const tags = tagsOf(f); return tags.includes(inc) && !(exc && tags.includes(exc)); });
        tagged.forEach((f, i) => { if (i % Number(n) === Number(k) - 1) console.log(`maestro/flows/${f}`); });
      ' "${tags[1]}" "${tags[3]:-}" "$k" "$n")"
      flows=()
      while IFS= read -r f; do [ -n "$f" ] && flows+=("$f"); done <<<"$picked"
      [ "${#flows[@]}" -gt 0 ] 2>/dev/null || { echo "Shard $BW_SHARD of $id has no flows." >&2; exit 1; }
      log "Shard $BW_SHARD: ${flows[*]}"
    fi
    # A simulator just booted starts hundreds of processes (load 300-500 on 5
    # cores, the iPad's highest): Maestro on top of that froze the runner. Wait
    # for it to calm down, 4 minutes at most.
    if [ "$id" != android ]; then
      from=$SECONDS
      while [ $((SECONDS - from)) -lt "${BW_SETTLE_S:-240}" ] && [ "$(sysctl -n vm.loadavg | awk '{ print int($2) }')" -ge 50 ]; do sleep 5; done
      log "Waited $((SECONDS - from)) s for the simulator to calm down (load $(sysctl -n vm.loadavg))"
    fi
    # A frozen machine (iPad 2/2 of run 51043377370) says nothing more, and the
    # job then burns its whole limit and loses its log. Maestro writes a line per
    # flow, and starts in up to 7 minutes: silent for BW_STALL_S (10 minutes),
    # it is stopped, and the simulator with it, while the job can still report.
    stall="${BW_STALL_S:-600}"
    set +e
    : >"$out/maestro.log"
    maestro --device "$dev" test "${flows[@]}" \
      --test-output-dir "$out/output" --format junit --output "$out/junit.xml" \
      -e APP_ID="$app" -e FORM="$form" -e SETUP= -e ROLE= "${tags[@]}" > >(tee "$out/maestro.log") 2>&1 &
    pid=$!
    size=0 quiet=$SECONDS stalled=
    while kill -0 "$pid" 2>/dev/null; do
      sleep 1
      now="$(wc -c <"$out/maestro.log")"
      if [ "$now" != "$size" ]; then size="$now" quiet=$SECONDS; continue; fi
      [ $((SECONDS - quiet)) -ge "$stall" ] || continue
      kill -0 "$pid" 2>/dev/null || break
      stalled=1
      echo "::error::No line from Maestro for $stall s on $id ${BW_SHARD:-}: the device or the runner is stuck. Run this job again. Last line: $(tail -n 1 "$out/maestro.log")" >&2
      tail -n 24 "$out/load.log" >&2 2>/dev/null
      # Its children too: one left behind would keep the step's output open.
      kids="$(pgrep -P "$pid")"
      kill -9 "$pid" $kids 2>/dev/null
      { [ "$id" = android ] || xcrun simctl shutdown "$dev"; } >/dev/null 2>&1 &
      break
    done
    wait "$pid" 2>/dev/null
    code=$?
    [ -z "$stalled" ] || code=124
    set -e
    # Screenshots of every flow in one folder, like the local check.
    mkdir -p "$out/screenshots" "$out/output"
    find "$out/output" -name '*.png' 2>/dev/null | while read -r f; do
      flow="$(echo "$f" | sed -E "s#^$out/output/[^/]+/([^/]+)/.*#\1#")"
      cp "$f" "$out/screenshots/$id--$flow--$(basename "$f")"
    done
    exit "$code"
    ;;

  wait-artifact)
    # The device jobs boot their device while one job builds the app; then
    # they take that build (one App.app / APK per run, like the local check).
    name="${1:?artifact}"; dir="${2:?dir}"; job="${3:?build job name}"
    repo="${GITHUB_REPOSITORY:?}"; run="${GITHUB_RUN_ID:?}"
    for _ in $(seq 1 240); do
      if gh api "repos/$repo/actions/runs/$run/artifacts?name=$name" --jq '.artifacts[].name' 2>/dev/null | grep -qx "$name"; then
        gh run download "$run" -R "$repo" -n "$name" -D "$dir"
        log "Downloaded $name"
        exit 0
      fi
      concl="$(gh api "repos/$repo/actions/runs/$run/jobs?per_page=100" --jq ".jobs[] | select(.name == \"$job\") | .conclusion" 2>/dev/null | head -1)"
      case "$concl" in failure | cancelled | timed_out) echo "The build job \"$job\" ended: $concl." >&2; exit 1 ;; esac
      sleep 10
    done
    echo "No $name after 40 minutes." >&2
    exit 1
    ;;

  *)
    sed -n '2,31p' "$0" | sed 's/^# \{0,1\}//' >&2
    exit 1
    ;;
esac
