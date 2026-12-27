#!/bin/bash
# The whole picture round for a release, on one commit: Academy, site, the pieces the site cuts, share cards, checks.
# Every step checks itself, and the round stops at the first thing broken. Nothing is committed, pushed or published.
#
#   STORE_TOOLS=<folder of store-shots.mjs> site/tools/retake-all.sh <commit> --academy <where> [--from <step>] [--ok <pieces>]
#
#   --academy run:<id>       the pictures of an "Academy screenshots" run on GitHub (waits for it when it is still going)
#   --academy new:<branch>   starts that run on a branch that is already on GitHub, and waits
#   --academy mac            takes them here, 13 at a time (about two hours)
#   --academy keep           the Academy's pictures are already right: leaves them
#   --from 4                 goes on from a step, after fixing what stopped it: 1 academy, 2 lists, 3 site, 4 pieces, 5 cards, 6 checks
#   --to 3                   stops after that step: --from 3 --to 3 takes the site's own pictures while GitHub is still at the
#                            Academy's; then --from 1 --to 2, then --from 4
#   --ok songs/2,stage/0     pieces looked at and right where they are (step 4 says which ones it can't find)
#   DAY=2026-12-22           the day in the Academy's pictures (calendar-month has the same one)
#   SAME=1                   the run's app differs from this commit's, and that is all right for the pictures
#
# Start it in a clean checkout of the commit, or of one it follows. It leaves site/.retake/: the logs, and pieces.html
# to look at.
set -uo pipefail
cd "$(dirname "$0")/../.."
COMMIT=${1:?the commit}; shift
ACADEMY=; FROM=1; TO=6; OK=
while [ $# -gt 0 ]; do case "$1" in
  --academy) ACADEMY=${2:-}; shift 2 ;; --from) FROM=${2:-}; shift 2 ;; --to) TO=${2:-}; shift 2 ;; --ok) OK=${2:-}; shift 2 ;; *) echo "Unknown: $1" >&2; exit 2 ;;
esac; done
DAY=${DAY:-2026-12-22}
LOGS=$PWD/site/.retake; mkdir -p "$LOGS"
unset CHROME  # Playwright's own browser, never the Chrome of who is working on this machine
HEAVY=${HEAVY:-$HOME/Developer/BandWith-worktrees/heavy.sh}
work() { if [ -x "$HEAVY" ]; then "$HEAVY" "$@"; else "$@"; fi; }
pics() { if [ -x "$HEAVY" ]; then "$HEAVY" --pics "$@"; else "$@"; fi; }
STEP=0
stop() { echo; echo "STOPPED at step $STEP: $*"; [ "$STEP" = 0 ] || echo "Fix it, then the same command with --from $STEP."; exit 1; }
say() { [ "$1" -le "$TO" ] || { echo; echo "Step $TO done ($(date +%H:%M)). Go on with --from $1, or the step still missing."; exit 0; }; STEP=$1; echo; echo "── $1 · $2 ($(date +%H:%M))"; }
# run <log> <command…>: its output in the log, its end on the screen when it fails.
run() { local log="$LOGS/$1.log"; shift; "$@" > "$log" 2>&1 || { tail -25 "$log"; stop "$* (whole log: $log)"; }; }
changed() { git status --porcelain -- "$@" | wc -l | tr -d ' '; }
# Every picture that was there is there, and is a picture.
whole() { local n=0 f; for f in $(git ls-files "$1" | grep '\.webp$'); do { [ -s "$f" ] && head -c 12 "$f" | grep -aq WEBP; } || { echo "  missing or broken: $f"; n=1; }; done; return $n; }

# ── 0 · before anything is touched
case "$FROM" in 1|2|3|4|5|6) ;; *) stop "--from takes 1 to 6" ;; esac
case "$TO" in 1|2|3|4|5|6) ;; *) stop "--to takes 1 to 6" ;; esac
WANT=$(git rev-parse --verify --quiet "$COMMIT^{commit}") || stop "$COMMIT is not in this checkout"
if [ "$(git rev-parse HEAD)" != "$WANT" ]; then
  [ -z "$(git status --porcelain)" ] || stop "this checkout has changes, and is not on $COMMIT"
  git merge --ff-only "$WANT" > /dev/null 2>&1 || stop "this checkout is not on $COMMIT, and can't simply follow it there"
elif [ "$FROM" = 1 ] && [ -n "$(git status --porcelain -- . ':!site/public/shots')" ]; then stop "this checkout has changes: commit or drop them first"; fi
for tool in node npm cwebp dwebp gh git; do command -v $tool > /dev/null || stop "$tool is not installed"; done
[ -d node_modules ] || stop "no node_modules here"
[ "$FROM" -gt 3 ] || [ -f "${STORE_TOOLS:-}/store-shots.mjs" ] || stop "STORE_TOOLS is not the folder of store-shots.mjs"
[ "$FROM" -gt 1 ] || case "$ACADEMY" in run:?*|new:?*|mac|keep) ;; *) stop "--academy run:<id>, new:<branch>, mac or keep" ;; esac
node -e "require('@playwright/test').chromium.launch().then((b) => b.close())" > /dev/null 2>&1 || stop "Playwright's browser doesn't start: npx playwright install chromium"
for port in 5185 5195; do ! lsof -nP -iTCP:$port -sTCP:LISTEN > /dev/null 2>&1 || stop "somebody is using port $port"; done
echo "The round on $(git log -1 --format='%h %s' | cut -c1-90)"

if [ "$FROM" -le 1 ]; then
  say 1 "the Academy's pictures"
  case "$ACADEMY" in
    keep) echo 'left as they are' ;;
    mac)
      ls academy/public/shots | sed 's/\.webp$//' > "$LOGS/ids"; n=0
      while ids=$(sed -n "$((n * 13 + 1)),$((n * 13 + 13))p" "$LOGS/ids" | paste -sd, -) && [ -n "$ids" ]; do
        n=$((n + 1)); echo "round $n"; export CAPTURE_DAY=$DAY; run "academy-$n" pics academy/scripts/retake.sh "$ids"
      done
      unset CAPTURE_DAY ;;
    *)
      if [ "${ACADEMY%%:*}" = new ]; then
        BRANCH=${ACADEMY#new:}; newest() { gh run list --workflow academy-shots.yml --branch "$BRANCH" -L 1 --json databaseId -q '.[0].databaseId // 0'; }
        LAST=$(newest) || stop 'gh does not answer'; ID=$LAST
        gh workflow run academy-shots.yml --ref "$BRANCH" -f day="$DAY" || stop "GitHub didn't start the run: is $BRANCH there?"
        for _ in $(seq 1 30); do sleep 5; ID=$(newest); [ "$ID" != "$LAST" ] && break; done
        [ "$ID" != "$LAST" ] || stop 'the run never showed up on GitHub'
      else ID=${ACADEMY#run:}; fi
      echo "run $ID on GitHub"
      gh run watch "$ID" --exit-status --interval 30 > "$LOGS/run.log" 2>&1 || {
        # A run that missed a few pictures fails too: its joined pictures and logs say which ones.
        rm -rf "$LOGS/failed-$ID"; gh run download "$ID" -n academy-shots -D "$LOGS/failed-$ID" > /dev/null 2>&1 && grep -rhE 'BROKEN|NO RECIPE' "$LOGS/failed-$ID" --include='*.log'
        stop "run $ID did not finish well (pictures it could not take above, if any): gh run view $ID --log-failed"; }
      SHA=$(gh run view "$ID" --json headSha -q .headSha) || stop 'gh does not answer'
      git cat-file -e "$SHA" 2>/dev/null || git fetch -q origin "$SHA" || stop "the run's commit $SHA is not here"
      DIFF=$(git diff --name-only "$SHA" HEAD -- src academy/scripts/capture.mjs ':!*__tests__*' ':!*.test.*')
      [ -z "$DIFF" ] || [ "${SAME:-}" = 1 ] || { echo "$DIFF" | head -12; stop "the app changed since the run ($(echo "$DIFF" | wc -l | tr -d ' ') files). No picture shows it? SAME=1"; }
      GOT=$LOGS/academy-$ID; rm -rf "$GOT"; mkdir -p "$GOT"
      run download gh run download "$ID" -n academy-shots -D "$GOT"
      ! grep -rhE 'BROKEN|NO RECIPE' "$GOT" --include='*.log' || stop 'pictures GitHub could not take (above)'
      find "$GOT" -name '*.webp' -path '*shots*' | sed 's#.*/##' | sort > "$LOGS/got"; ls academy/public/shots | grep '\.webp$' | sort > "$LOGS/had"
      MISS=$(comm -13 "$LOGS/got" "$LOGS/had"); [ -z "$MISS" ] || { echo "$MISS"; stop 'the run has no new picture for these'; }
      find "$GOT" -name '*.webp' -path '*shots*' -exec cp {} academy/public/shots/ \; ;;
  esac
  whole academy/public/shots || stop 'pictures of the Academy are missing'
  echo "$(ls academy/public/shots | wc -l | tr -d ' ') pictures, $(changed academy/public/shots) changed"
fi

if [ "$FROM" -le 2 ]; then
  say 2 'the lists of the files and of their top edges'
  run lists academy/scripts/retake.sh lists; tail -1 "$LOGS/lists.log"
fi

if [ "$FROM" -le 3 ]; then
  say 3 "the site's own pictures"
  export STORE_TOOLS
  echo 'the home and What is new'; touch "$LOGS/app.start"; run app pics site/tools/home-shots.sh app
  for f in home gig song live money quote; do for l in en it; do [ -n "$(find site/public/shots/app/$f.$l.webp -newer "$LOGS/app.start" 2>/dev/null)" ] || stop "site/public/shots/app/$f.$l.webp was not taken"; done; done
  for ids in calendar-month,quote-client-confirmation,analytics shot-poll-card,people-band-members,shot-event-chat music-setlist-editor,live-v2-screen,band-rider my-money,basics-home-admin; do
    echo "Tap a pad: $ids"; export IDS=$ids; run "pads-${ids%%,*}" pics site/tools/home-shots.sh pads
  done
  unset IDS
  echo 'the calendar'; run calendar pics site/tools/home-shots.sh calendar
  ! grep -hE 'BROKEN|NO RECIPE' "$LOGS"/app.log "$LOGS"/pads-*.log "$LOGS"/calendar.log || stop 'pictures that could not be taken (above)'
  whole site/public/shots || stop 'pictures of the site are missing'
  echo "$(changed site/public/shots) changed"
fi

if [ "$FROM" -le 4 ]; then
  say 4 'the pieces the site cuts from those pictures'
  run build-1 work npm run -s build:site
  node site/tools/aim.mjs --write --sheet "$LOGS/pieces.html" --ok "$OK" || stop "pieces to aim by hand in site/src/content/regions.json (they are first in $LOGS/pieces.html), or --ok <piece> when it is right as it is"
fi

if [ "$FROM" -le 5 ]; then
  say 5 'the share cards'
  run build-2 work npm run -s build:site
  [ "$(tr -d ' \n' < site/.i18n-missing.json)" = '[]' ] || stop 'sentences without Italian or Spanish: site/.i18n-missing.json'
  node -p '[...new Set(Object.keys(require("./site/tools/og-cards.json")).map((k) => k.replace(/-(en|it|es)(\.jpg)?$/, "")))].join("\n")' > "$LOGS/pages"
  n=0
  while names=$(sed -n "$((n * 10 + 1)),$((n * 10 + 10))p" "$LOGS/pages" | paste -sd' ' -) && [ -n "$names" ]; do
    n=$((n + 1)); echo "$names"; run "cards-$n" pics node site/tools/og-cards.mjs $names
  done
  echo "$(changed site/public/og) changed"
fi

say 6 'the checks'
run lists academy/scripts/retake.sh lists
echo types; for p in site academy; do run "types-$p" work npx tsc --noEmit -p $p/tsconfig.json; done
echo tests; run tests work npx vitest run site/test academy; grep -E '^ +Tests ' "$LOGS/tests.log"
# After the tests: one of them empties site/dist.
run build-3 work npm run -s build:site
echo search; node site/tools/serve.mjs > "$LOGS/address" & SERVER=$!; trap 'kill $SERVER 2>/dev/null' EXIT; sleep 2
run search node scripts/site-seo-check.mjs "$(cat "$LOGS/address")"; tail -1 "$LOGS/search.log"
echo speed; run speed pics node site/tools/speed.mjs; cat "$LOGS/speed.log"

echo; echo "DONE. $(changed academy/public/shots) pictures of the Academy, $(changed site/public/shots) of the site, $(changed site/public/og) cards changed. Not committed."
echo "Look, then commit: $LOGS/pieces.html, site/public/shots, site/public/og"
