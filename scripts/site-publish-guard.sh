#!/usr/bin/env bash
# Is it time for the site's 2.0 pages? scripts/deploy-site.sh asks before anything else.
#
#   scripts/site-publish-guard.sh [today] [release.ts]
#
# The day is V2.day in site/src/content/release.ts, the date the new pages carry; today is New York's.
# Exit 1 before that day, or when the day can't be read. A release on another day: change it there.
set -euo pipefail
TODAY="${1:-$(TZ=America/New_York date +%F)}"
FILE="${2:-$(dirname "$0")/../site/src/content/release.ts}"
DAY="$(sed -n "s/^export const V2 = {.* day: '\([0-9]\{4\}-[0-9]\{2\}-[0-9]\{2\}\)' };.*/\1/p" "$FILE")"
if [[ ! "$DAY" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ || ! "$TODAY" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
  echo "Can't tell when the site's 2.0 pages come out (V2.day in $FILE). Not deploying." >&2
  exit 1
fi
if [[ "$TODAY" < "$DAY" ]]; then
  echo "This site describes BandWith 2.0, out on $DAY. Today is $TODAY in New York. Not deploying." >&2
  echo "2.0 is out on another day: change V2.day in site/src/content/release.ts and commit it." >&2
  echo "You want these pages online before the app, or a private preview: add --before-v2." >&2
  exit 1
fi
