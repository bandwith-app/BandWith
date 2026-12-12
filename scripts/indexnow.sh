#!/usr/bin/env bash
# Tells Bing, Yandex, Seznam, Naver and the other IndexNow engines that the
# product site and the Academy changed: every URL in their live sitemaps,
#   https://bandwith.fun/sitemap.xml          (the site)
#   https://app.bandwith.fun/academy/sitemap.xml (the Academy guide)
# Run it after a production deploy (scripts/deploy-site.sh --prod for the site,
# scripts/deploy-web.sh for the app + Academy), on the user's go, like the deploy
# itself. Google doesn't use IndexNow: it reads the sitemaps submitted in Search Console.
#
# The key is public by design. IndexNow only accepts URLs whose host serves the
# key, so both hosts carry the same file: site/public/<key>.txt and public/<key>.txt.
#
# Usage: scripts/indexnow.sh [site|academy]   (default: both)
set -euo pipefail

KEY="d35b19f98f99081da49e72443242515d"
ONLY="${1:-}"

submit() {
  local host="$1" sitemap="$2"
  local urls body code
  urls=$(curl -fsS "https://$host$sitemap" | grep -o '<loc>[^<]*</loc>' | sed -e 's#<loc>##' -e 's#</loc>##')
  [ -n "$urls" ] || { echo "No URLs in https://$host$sitemap: deploy first." >&2; return 1; }
  curl -fsS "https://$host/$KEY.txt" | grep -qx "$KEY" || { echo "Key file not live on $host yet: deploy first." >&2; return 1; }
  body=$(printf '%s\n' "$urls" | python3 -c '
import json, sys
urls = [u.strip() for u in sys.stdin if u.strip()]
print(json.dumps({"host": sys.argv[1], "key": sys.argv[2], "keyLocation": f"https://{sys.argv[1]}/{sys.argv[2]}.txt", "urlList": urls}))
' "$host" "$KEY")
  echo "Submitting $(printf '%s\n' "$urls" | wc -l | tr -d ' ') URLs of $host to IndexNow…"
  code=$(curl -sS -o /dev/stderr -w '%{http_code}' -X POST "https://api.indexnow.org/indexnow" \
    -H 'Content-Type: application/json; charset=utf-8' --data "$body")
  echo "IndexNow answered HTTP $code for $host (200 or 202 = accepted)."
}

status=0
[ "$ONLY" = "academy" ] || submit bandwith.fun /sitemap.xml || status=1
[ "$ONLY" = "site" ] || submit app.bandwith.fun /academy/sitemap.xml || status=1
exit $status
