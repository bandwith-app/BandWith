#!/usr/bin/env bash
# The owner's counter, on the owner's Mac. The token is made here, kept in
# the Mac's Keychain and in Supabase's secrets, and never printed: it goes
# to the clipboard (iPhone: Universal Clipboard) or into a QR code (Android).
#
#   bash scripts/owner-widget/owner-stats.sh new-token    make it, set OWNER_STATS_TOKEN, copy it
#   bash scripts/owner-widget/owner-stats.sh copy-token   copy it again
#   bash scripts/owner-widget/owner-stats.sh qr-token     show it as a QR code (scan with Android)
#   bash scripts/owner-widget/owner-stats.sh copy-url     copy the function's address
#   bash scripts/owner-widget/owner-stats.sh qr-url       show the address as a QR code
#   bash scripts/owner-widget/owner-stats.sh copy-ios     copy the iPhone script (Scriptable)
#   bash scripts/owner-widget/owner-stats.sh copy-android copy the Android script (HTTP Shortcuts)
#   bash scripts/owner-widget/owner-stats.sh check        is it live? (404 without token, 200 with)
#
# The project comes from the app's local .env.production (never committed).
# Every pbcopy runs with LC_ALL=en_US.UTF-8: without a locale (an agent's
# shell has no LANG) pbcopy reads UTF-8 as Mac Roman and "·" becomes "¬∑".
set -euo pipefail

SERVICE="bandwith-owner-stats"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${BW_ENV_FILE:-$HOME/Developer/BandWith-main/.env.production}"

project_url() {
  local url
  url="$(grep -E '^VITE_SUPABASE_URL=' "$ENV_FILE" | head -1 | cut -d= -f2- | tr -d '"' | tr -d "'")"
  [[ "$url" =~ ^https://[a-z0-9]+\.supabase\.co/?$ ]] || { echo "VITE_SUPABASE_URL not found in $ENV_FILE" >&2; exit 1; }
  printf '%s' "${url%/}"
}
project_ref() { project_url | sed -E 's#^https://([a-z0-9]+)\..*#\1#'; }
function_url() { printf '%s/functions/v1/owner-stats' "$(project_url)"; }
token() { security find-generic-password -a "$USER" -s "$SERVICE" -w 2>/dev/null || { echo "No token yet: run new-token first." >&2; exit 1; }; }

case "${1:-}" in
  new-token)
    if security find-generic-password -a "$USER" -s "$SERVICE" >/dev/null 2>&1; then
      read -r -p "A token exists: the widgets using it will stop until you enter the new one. Replace it? [y/N] " ok
      [[ "$ok" == "y" || "$ok" == "Y" ]] || exit 0
    fi
    t="$(openssl rand -hex 24)"
    security add-generic-password -U -a "$USER" -s "$SERVICE" -w "$t"
    # The secret travels on stdin (an env file), never as an argument.
    tmp="$(mktemp)"
    trap 'rm -f "$tmp"' EXIT
    chmod 600 "$tmp"
    printf 'OWNER_STATS_TOKEN=%s\n' "$t" > "$tmp"
    npx -y supabase@latest secrets set --env-file "$tmp" --project-ref "$(project_ref)"
    unset t
    token | tr -d '\n' | LC_ALL=en_US.UTF-8 pbcopy
    echo "Done: OWNER_STATS_TOKEN set, the token is in your Mac's Keychain ($SERVICE) and on the clipboard."
    ;;
  copy-token) token | tr -d '\n' | LC_ALL=en_US.UTF-8 pbcopy; echo "Token copied." ;;
  qr-token) npx -y qrcode@1.5.4 --small "$(token)" ;;
  copy-url) function_url | LC_ALL=en_US.UTF-8 pbcopy; echo "Address copied." ;;
  qr-url) npx -y qrcode@1.5.4 --small "$(function_url)" ;;
  copy-ios) LC_ALL=en_US.UTF-8 pbcopy < "$HERE/bandwith-stats-ios.js"; echo "iPhone script copied." ;;
  copy-android) LC_ALL=en_US.UTF-8 pbcopy < "$HERE/bandwith-stats-android.js"; echo "Android script copied." ;;
  check)
    url="$(function_url)"
    echo "without token: $(curl -s -o /dev/null -w '%{http_code}' "$url") (expected 404)"
    code="$(curl -s -o /dev/null -w '%{http_code}' -H "x-owner-token: $(token)" "$url")"
    echo "with token:    $code (expected 200)"
    curl -s -H "x-owner-token: $(token)" "$url" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(json.dumps({k: d[k] for k in ("today","signups","bands","active_bands_7d","beta","live_week","limits","excluded","errors")}, indent=1))'
    ;;
  *) sed -n '2,14p' "$0"; exit 1 ;;
esac
