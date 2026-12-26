#!/usr/bin/env bash
# Product site (site/) → its own Vercel project, bandwith-site.
#
#   scripts/deploy-site.sh          a preview (private *.vercel.app URL, printed at the end)
#   scripts/deploy-site.sh --prod   production https://bandwith.fun (manual release only)
#   … --before-v2                   either one before the day 2.0 comes out: without it the script
#                                   stops (scripts/site-publish-guard.sh), so the pages about 2.0
#                                   can't go online ahead of the app by mistake
#
# Builds site/dist from this checkout (it must be clean), copies it to a temp
# folder linked to the project and deploys that folder: no git link, the app's
# project and the root vercel.json are never touched. site/dist/api/geo.js is
# the edge function behind the language suggestion (x-vercel-ip-country).
set -euo pipefail
cd "$(dirname "$0")/.."

PROD=0
BEFORE_V2=0
for arg in "$@"; do
  case "$arg" in
    --prod) PROD=1 ;;
    --before-v2) BEFORE_V2=1 ;;
    *) echo "Unknown option $arg: --prod, --before-v2" >&2; exit 2 ;;
  esac
done

if [ "$BEFORE_V2" = 1 ]; then
  echo "--before-v2: the 2.0 pages go out whatever the day." >&2
else
  scripts/site-publish-guard.sh
fi

if [ -n "$(git status --porcelain --untracked-files=no -- site package.json pnpm-lock.yaml)" ]; then
  echo "site/ has uncommitted changes: deploy a committed state." >&2
  exit 1
fi

PNPM=(pnpm)
command -v pnpm >/dev/null || PNPM=(npx --yes pnpm@10)
"${PNPM[@]}" build:site

# The built pages must be able to read the beta's capacity: the public Supabase URL is in the
# bundle (vite.config.ts already refuses a build without it; this checks what is about to ship).
SB_URL="$(sed -n 's/^VITE_SUPABASE_URL=//p' .env.production | tr -d '"'"'"' \r')"
SB_URL="${VITE_SUPABASE_URL:-$SB_URL}"
if [ -z "$SB_URL" ] || ! grep -rqF "$SB_URL" site/dist/assets; then
  echo "site/dist was built without the public Supabase URL: the beta counter would never be read. Not deploying." >&2
  exit 1
fi

OUT="$(mktemp -d)/bandwith-site"
cp -R site/dist "$OUT"
mkdir -p "$OUT/.vercel"
cat > "$OUT/.vercel/project.json" <<JSON
{"projectId":"${BW_SITE_PROJECT_ID:-prj_EwNYSQ4eHF7xCnFWaoOMkzhqyBUB}","orgId":"${BW_SITE_ORG_ID:-team_M6xaMWJfK2rvNzXwTs3ng8Km}","projectName":"bandwith-site"}
JSON

cd "$OUT"
echo "Deploying $(git -C "$OLDPWD" rev-parse --short HEAD) from $OUT"
if [ "$PROD" = 1 ]; then
  npx --yes vercel@latest deploy --prod --yes
else
  npx --yes vercel@latest deploy --yes
fi
