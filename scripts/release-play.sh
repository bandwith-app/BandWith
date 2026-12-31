#!/usr/bin/env bash
# Builds the Google Play app bundle (package fun.bandwith.app) for the Play
# Console. It never uploads or publishes: the bundle goes to a testing track by
# hand, and the owner starts every rollout (docs/release-checklist.md).
#
#   scripts/release-play.sh 1.0.24              # dist-android/BandWith-play-1.0.24.aab
#   scripts/release-play.sh 1.0.24 --no-billing # without the Play billing key (plans not buyable)
#   scripts/release-play.sh 2.0.0 --test 1      # try-out of 2.0.0 for Internal testing, 1 to 99
#
# A try-out has the version's name and a code just under it (2.0.0 is 42000000,
# its try-outs 41999901 to 41999999): Google takes a code only once, and the
# version that goes to everybody still installs over every try-out. Only for a
# version ending in .0: under 2.0.1 there are the codes of 2.0.0's own fixes.
#
# Same version names and codes as the tester APK (scripts/android-version-code.sh):
# the two are different packages, so their codes never meet.
# The build type `play` (android/app/build.gradle) has no APK installer and no
# self-update; the web bundle is built with VITE_ANDROID_STORE=play
# (src/lib/androidStore.ts): no GitHub update check, no web link to pay, and
# Google Play purchases through RevenueCat with VITE_REVENUECAT_ANDROID_KEY.
#
# Signing: the release keystore (scripts/release-android.sh) is the Play UPLOAD
# key; Play App Signing re-signs the app with Google's own key.
#
# Needs (none of it in the repo):
# - android/app/google-services.json with a client for fun.bandwith.app
#   (the Firebase project's file lists every Android app);
# - VITE_REVENUECAT_ANDROID_KEY (goog_…) in .env.production.local, unless --no-billing;
# - the release keystore and its Keychain password; openjdk 21; the Android SDK.
# Run it from a clean checkout of the commit to ship.
set -euo pipefail
cd "$(dirname "$0")/.."

USAGE='usage: scripts/release-play.sh <version, e.g. 1.0.24> [--no-billing] [--test <1-99>]'
VERSION="${1:?$USAGE}"
shift
BILLING=1
TEST=""
while [ $# -gt 0 ]; do
  case "$1" in
    --no-billing) BILLING="" ;;
    --test)
      TEST="${2:-}"
      [[ "$TEST" =~ ^[1-9][0-9]?$ ]] || { echo "$USAGE" >&2; exit 1; }
      [[ "$VERSION" =~ ^(android-v)?[0-9]+\.[0-9]+\.0$ ]] || { echo "--test only for a version ending in .0: under $VERSION there are codes of other releases." >&2; exit 1; }
      shift
      ;;
    *) echo "$USAGE" >&2; exit 1 ;;
  esac
  shift
done

# The status line (src/lib/trackStatus.ts) is for try-outs: the version for everybody never has it.
[ -n "$TEST" ] || unset VITE_TRACK_STATUS

TAG="$(scripts/android-version-code.sh --tag "$VERSION")" || exit 1
VERSION="${TAG#android-v}"
KEYSTORE="${BW_ANDROID_KEYSTORE:-$HOME/Developer/BandWith-keys/bandwith-release.jks}"
PACKAGE=fun.bandwith.app

[ -f "$KEYSTORE" ] || { echo "Release keystore not found: $KEYSTORE" >&2; exit 1; }
[ -f android/app/google-services.json ] || { echo "android/app/google-services.json is missing: push would be off." >&2; exit 1; }
grep -q "\"package_name\": *\"$PACKAGE\"" android/app/google-services.json \
  || { echo "google-services.json has no client for $PACKAGE: add the Android app $PACKAGE in Firebase and download the file again." >&2; exit 1; }
if [ -n "$BILLING" ]; then
  grep -hqs '^VITE_REVENUECAT_ANDROID_KEY=goog_' .env.production.local .env.production \
    || { echo "VITE_REVENUECAT_ANDROID_KEY (goog_…) is missing: Play purchases would be off. Add it, or pass --no-billing." >&2; exit 1; }
fi
if [ -n "$(git status --porcelain --untracked-files=no -- src academy android/app/src android/app/build.gradle)" ]; then
  echo "Uncommitted changes in the app: build from a clean checkout." >&2
  exit 1
fi

BW_ANDROID_KEYSTORE_PASSWORD="$(security find-generic-password -s 'BandWith Android release key' -w)"
export BW_ANDROID_KEYSTORE="$KEYSTORE" BW_ANDROID_KEYSTORE_PASSWORD
export BW_ANDROID_VERSION_NAME="$VERSION"
export BW_ANDROID_VERSION_CODE="$(scripts/android-version-code.sh "$VERSION")"
[ -z "$TEST" ] || BW_ANDROID_VERSION_CODE=$((BW_ANDROID_VERSION_CODE - 100 + TEST))
case "$BW_ANDROID_VERSION_CODE" in '' | *[!0-9]*) echo "BW_ANDROID_VERSION_CODE must be a number." >&2; exit 1 ;; esac
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8

if [ -n "$BILLING" ]; then
  VITE_ANDROID_STORE=play npx vite build >/dev/null
else
  VITE_ANDROID_STORE=play VITE_REVENUECAT_ANDROID_KEY= npx vite build >/dev/null
fi
npx vite build --config academy/vite.config.ts >/dev/null
grep -rqs "api.github.com/repos/bandwith-app" dist/assets && echo "note: the GitHub releases URL is in the bundle (dead code in the Play build)." >&2 || true
npx cap sync android >/dev/null
(cd android && ./gradlew bundlePlay -q)

AAB=android/app/build/outputs/bundle/play/app-play.aab
[ -f "$AAB" ] || { echo "No bundle at $AAB." >&2; exit 1; }
# Signed with the upload key (CN=BandWith)?
"$JAVA_HOME/bin/jarsigner" -verify -certs "$AAB" >/dev/null 2>&1 || { echo "The bundle's signature does not verify." >&2; exit 1; }
# Checks read from variables, never a pipe into grep -q: with pipefail, grep closing the pipe early
# kills the writer (SIGPIPE) and the check reads as failed even when it matched.
CERT="$("$JAVA_HOME/bin/keytool" -printcert -jarfile "$AAB")"
grep -q "CN=BandWith" <<<"$CERT" || { echo "The bundle is not signed with the release key." >&2; exit 1; }
# The manifest inside the bundle (protobuf, strings stay readable).
MANIFEST="$(unzip -p "$AAB" base/manifest/AndroidManifest.xml | LC_ALL=C tr -c '[:print:]' '\n')"
grep -q "$PACKAGE" <<<"$MANIFEST" || { echo "The bundle is not $PACKAGE." >&2; exit 1; }
if grep -q "REQUEST_INSTALL_PACKAGES" <<<"$MANIFEST"; then
  echo "The bundle asks for REQUEST_INSTALL_PACKAGES: not allowed on Play." >&2
  exit 1
fi
# Optimized by R8? Google Play asks for it above 10 MB of DEX (Dec 2026 notice), and the mapping
# inside the bundle is what makes the Play Console's crash reports readable.
CONTENTS="$(unzip -l "$AAB")"
grep -q "obfuscation/proguard.map" <<<"$CONTENTS" || { echo "The bundle has no R8 mapping: minifyEnabled is off for the play build." >&2; exit 1; }
DEX_BYTES="$(awk '$NF ~ /\.dex$/ { sum += $1 } END { print sum + 0 }' <<<"$CONTENTS")"
[ "$DEX_BYTES" -gt 0 ] && [ "$DEX_BYTES" -lt 10485760 ] || { echo "The bundle holds $DEX_BYTES bytes of DEX: it should be under 10 MB." >&2; exit 1; }
if grep -q "debuggable" <<<"$MANIFEST"; then
  echo "The bundle is debuggable: not a release build." >&2
  exit 1
fi

mkdir -p dist-android
OUT="dist-android/BandWith-play-$VERSION${TEST:+-test$TEST}.aab"
cp "$AAB" "$OUT"
echo "Built $OUT: $PACKAGE $VERSION (code $BW_ANDROID_VERSION_CODE)$([ -n "$BILLING" ] || echo ', without Play billing')"
echo "Next: Play Console › Test and release › Internal testing › Create new release › upload it; the owner starts the rollout."
