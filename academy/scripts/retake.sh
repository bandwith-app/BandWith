#!/bin/bash
# Takes the pictures of the Academy and of the site again, in one run: the demo server, the captures,
# the list of the files (shotFiles.ts) and the color of their top edges (site/src/content/tops.json).
#
#   academy/scripts/retake.sh edges          # the pictures whose top edge changed color in 2.0 (EDGES below)
#   academy/scripts/retake.sh site           # every picture the site shows, or cuts a piece from
#   academy/scripts/retake.sh <id>[@<device>],…   # just these
#   OUT=<folder> academy/scripts/retake.sh …  # into another folder, to look first: nothing in the repo changes
#   academy/scripts/retake.sh lists          # no pictures: only the two lists, after unzipping the "Academy screenshots" artifact
#
# All the Academy's pictures (more than 300): run the "Academy screenshots" workflow on GitHub, unzip its artifact in
# academy/public/shots, then `retake.sh lists`.
# Prints BROKEN for a picture whose steps no longer work, and the pieces the site cuts (regions.json) out of the
# pictures just taken: look at each of those, a page laid out anew needs its piece aimed again.
set -euo pipefail
cd "$(dirname "$0")/../.."

EDGES='quote-hold-answers@phone,quote-hold-answers@tablet,quote-hold-answers@web'
PORT=${PORT:-5185}
WHAT=${1:?edges, site, lists, or picture ids}

site_pictures() {
  node -e '
    const fs = require("fs"), path = require("path");
    const have = new Set(fs.readdirSync("academy/public/shots").map((f) => f.replace(/\.webp$/, "")));
    const ids = new Set(Object.values(JSON.parse(fs.readFileSync("site/src/content/regions.json", "utf8"))).map((r) => `${r.shot}@${r.device}`));
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    for (const f of [...walk("site/src"), ...walk("site/partials"), "site/index.html"].filter((f) => /\.(ts|html)$/.test(f))) {
      const text = fs.readFileSync(f, "utf8");
      for (const m of text.matchAll(/\/shots\/([a-z0-9-]+@[A-Za-z]+)/g)) ids.add(m[1]);
      for (const m of text.matchAll(/\[\W([a-z0-9-]+)\W, ?\W(phone|tablet|web|duoLaptop)\W\]/g)) ids.add(`${m[1]}@${m[2]}`);
      for (const m of text.matchAll(/shot: ?\W([a-z0-9-]+)\W/g)) ids.add(`${m[1]}@phone`);
    }
    console.log([...ids].filter((id) => have.has(id)).sort().join(","));'
}

case "$WHAT" in
  edges) IDS=$EDGES ;;
  site) IDS=$(site_pictures) ;;
  lists) IDS='' ;;
  *) IDS=$WHAT ;;
esac

if [ -n "$IDS" ]; then
  LOG=$(mktemp)
  # The venue's page reads its rider from this address; the capture answers from the demo data.
  CHOKIDAR_USEPOLLING=0 VITE_DEMO_MODE=true VITE_SUPABASE_URL="http://localhost:$PORT" VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_demo \
    node node_modules/vite/bin/vite.js --port "$PORT" --strictPort > "$LOG" 2>&1 &
  SERVER=$!
  trap 'kill $SERVER 2>/dev/null; wait $SERVER 2>/dev/null || true' EXIT  # gone before a next round asks for the port
  for _ in $(seq 1 60); do curl -s -o /dev/null "http://localhost:$PORT/" && break; sleep 1; done
  kill -0 $SERVER 2>/dev/null || { cat "$LOG"; exit 1; }
  # The first load compiles the app: it must not eat the first picture's time.
  WARM=$(mktemp -d)
  node academy/scripts/capture.mjs basics-home-admin@phone --base "http://localhost:$PORT" --out "$WARM" > /dev/null || true
  BROKEN=0
  if [ -n "${OUT:-}" ]; then
    mkdir -p "$OUT"
    node academy/scripts/capture.mjs "$IDS" --base "http://localhost:$PORT" --out "$OUT" || BROKEN=1
  else
    node academy/scripts/capture.mjs "$IDS" --base "http://localhost:$PORT" || BROKEN=1
  fi
  node -e '
    const taken = new Set(process.argv[1].split(","));
    const cuts = Object.entries(JSON.parse(require("fs").readFileSync("site/src/content/regions.json", "utf8"))).filter(([, r]) => taken.has(`${r.shot}@${r.device}`));
    if (cuts.length) console.log(`Look at the site'\''s ${cuts.length} cuts from these pictures (site/src/content/regions.json, top and bottom as parts of the height):`);
    for (const [k, r] of cuts) console.log(`  ${k}  ${r.shot}@${r.device}  ${r.region.join(" to ")}`);' "$IDS"
  [ $BROKEN = 0 ] || { echo 'Some pictures are BROKEN (above): the lists are not written.'; exit 1; }
fi
if [ -n "${OUT:-}" ]; then
  node site/tools/tops.mjs --check --shots "$OUT" || true
else
  node academy/scripts/shot-files.mjs
  node site/tools/tops.mjs
fi
