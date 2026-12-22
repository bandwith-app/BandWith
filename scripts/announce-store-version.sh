#!/usr/bin/env bash
# "A new version of BandWith is out": tells the apps a newer build is on the
# store (app_versions.latest_version, migration 162). Installs older than it
# get the soft update sheet once (UpdateRequired.tsx, SoftUpdate); nothing is
# blocked (that is min_version, docs/release-checklist.md section 3).
#
#   scripts/announce-store-version.sh ios 202612200900      # build number (CFBundleVersion)
#   scripts/announce-store-version.sh android 1.0.30        # version name
#   scripts/announce-store-version.sh ios 202612200900 https://apps.apple.com/app/id6833975020
#   scripts/announce-store-version.sh --dry-run android 1.0.30
#
# Run it only once the build is LIVE for everyone on that store (App Store
# released, Google Play rollout at 100%), never at upload or in review:
# otherwise the button opens a store page without the update. A release step
# the owner triggers (releases are manual), like the rest of that page's section 2.
# Only latest_version (and store_url when given) change; min_version is kept.
set -euo pipefail
cd "$(dirname "$0")/.."

DRY_RUN=""
if [ "${1:-}" = "--dry-run" ]; then DRY_RUN=1; shift; fi
PLATFORM="${1:-}"; VERSION="${2:-}"; STORE_URL="${3:-}"
case "$PLATFORM" in ios|android) ;; *) echo "usage: scripts/announce-store-version.sh [--dry-run] ios|android <version> [store_url]" >&2; exit 1 ;; esac
[[ "$VERSION" =~ ^[0-9]+(\.[0-9]+)*$ ]] || { echo "version must be digits and dots (iOS: the build number, Android: the version name)" >&2; exit 1; }
if [ -n "$STORE_URL" ] && ! [[ "$STORE_URL" =~ ^(https://|itms-beta://|itms-apps://) ]]; then
  echo "store_url must start with https://, itms-beta:// or itms-apps://" >&2; exit 1
fi

URL_SQL="NULL"
[ -n "$STORE_URL" ] && URL_SQL="'${STORE_URL//\'/\'\'}'"
SQL="INSERT INTO public.app_versions (platform, latest_version, store_url, updated_at)
VALUES ('$PLATFORM', '$VERSION', $URL_SQL, now())
ON CONFLICT (platform) DO UPDATE SET latest_version = EXCLUDED.latest_version,
  store_url = coalesce(EXCLUDED.store_url, public.app_versions.store_url), updated_at = now();
SELECT platform, min_version, latest_version, store_url FROM public.app_versions ORDER BY platform;"

if [ -n "$DRY_RUN" ]; then echo "$SQL"; exit 0; fi
npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes "$SQL"
