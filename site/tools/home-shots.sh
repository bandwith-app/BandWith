#!/bin/bash
# Takes again, in one run, every picture of the app that the home shows, from the app in this checkout:
#
#   STORE_TOOLS=<folder of store-shots.mjs> site/tools/home-shots.sh
#
#   site/public/shots/pads/   "Tap a pad": 11 screens × phone, tablet, computer, light (academy/scripts/capture.mjs)
#   site/public/shots/app/    under the title and in the stories: 6 screens × English, Italian (the store pictures' own
#                             screens; Spanish shows the English ones)
#   academy/public/shots/calendar-month@*   the same calendar in the dark look of the Academy, six devices, and the two lists
#   site/public/og/home-*.jpg the home's share cards, from a new build
#
# One part only: … home-shots.sh pads | app | calendar | cards. Nothing is published. Then: look at them, run the site's
# tests, and check the pieces cut from calendar-month (site/src/content/regions.json).
set -euo pipefail
cd "$(dirname "$0")/../.."
PORT=${PORT:-5195}
PADS=calendar-month,quote-client-confirmation,money-overview,shot-poll-card,people-band-members,shot-event-chat,music-setlist-editor,live-v2-screen,band-rider,my-money,basics-home-admin
PARTS=${*:-app pads calendar cards}
want() { [[ " $PARTS " == *" $1 "* ]]; }
TMP=$(mktemp -d)
SERVER=
trap '[ -z "$SERVER" ] || kill "$SERVER" 2>/dev/null || true; rm -rf "$TMP"' EXIT

if want app; then
  : "${STORE_TOOLS:?the folder of store-shots.mjs}"
  # A copy of the tools: their own demo build and their own pictures stay as they are.
  mkdir "$TMP/tools"
  cp "$STORE_TOOLS"/*.mjs "$STORE_TOOLS"/*.json "$TMP/tools/"
  # Live's line about Do Not Disturb closed from the start (as in capture.mjs): closed later, its room stays empty above the words.
  if ! grep -q 'bw:quiet-live:row' "$TMP/tools/"*.mjs; then
    sed -i.bak "s/localStorage.setItem('bw-live-v2', 'on');/& localStorage.setItem('bw:quiet-live:row', 'closed');/" "$TMP/tools/store-shots.mjs"
    grep -q 'bw:quiet-live:row' "$TMP/tools/store-shots.mjs" || { echo 'store-shots.mjs changed: close the Do Not Disturb line there'; exit 1; }
  fi
  node "$TMP/tools/store-shots.mjs" "${APP_IDS:-01-home,02-gig,03-live,04-song,06-quote,07-money}" --devices phone63 --lang en-US,it-IT --repo "$PWD" --out "$TMP/drafts"
  for name in 01-home 02-gig 03-live 04-song 06-quote 07-money; do
    [ -f "$TMP/tools/raw/$name@phone63.png" ] || continue
    cwebp -quiet -q 82 -resize 780 0 "$TMP/tools/raw/$name@phone63.png" -o "site/public/shots/app/${name#*-}.en.webp"
    cwebp -quiet -q 82 -resize 780 0 "$TMP/tools/raw/$name@phone63.it-IT.png" -o "site/public/shots/app/${name#*-}.it.webp"
  done
fi

if want pads || want calendar; then
  VITE_DEMO_MODE=true VITE_SUPABASE_URL="http://localhost:$PORT" VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_demo \
    node node_modules/vite/bin/vite.js --port "$PORT" --strictPort > "$TMP/vite.log" 2>&1 &
  SERVER=$!
  for _ in $(seq 1 60); do curl -s -o /dev/null "http://localhost:$PORT/" && break; sleep 1; done
  kill -0 "$SERVER" 2>/dev/null || { cat "$TMP/vite.log"; exit 1; }
  # The first load compiles the app: it must not eat the first picture's time.
  node academy/scripts/capture.mjs basics-home-admin@phone --base "http://localhost:$PORT" --out "$TMP/warm" > /dev/null || true
  ! want pads || node academy/scripts/capture.mjs "${IDS:-$PADS}" --theme light --day 2027-01-11 --base "http://localhost:$PORT" --out site/public/shots/pads
  ! want calendar || node academy/scripts/capture.mjs calendar-month --day 2026-12-22 --devices phone,tablet,web,duoClosed,duoBook,duoLaptop --base "http://localhost:$PORT" --out academy/public/shots
  kill "$SERVER"; SERVER=
  node academy/scripts/shot-files.mjs
fi

if want cards; then
  node node_modules/vite/bin/vite.js build --config site/vite.config.ts > /dev/null
  node site/tools/og-cards.mjs home
fi
echo 'finished: the pictures are in this checkout, not published'
