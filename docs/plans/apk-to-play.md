# APK → Google Play: launch-day runbook

Android has two channels today:

- **The tester APK**, `com.bandwith.app`, sideloaded from GitHub releases (`scripts/release-android.sh`, latest 1.0.24, in-app updater `src/lib/androidUpdate.ts`);
- **The Google Play build**, `fun.bandwith.app` (`scripts/release-play.sh`, PR #501): 1.0.25 approved on 12-08 with managed publishing, waiting for the owner's Publish.

On launch day (the same day as the App Store release) the APK channel is retired. Every APK user ends up on Google Play, with no confusion and nothing lost: the account, the bands and the plan live on the server, so people sign in once in the new app.

## How it works

1. **Old APKs (≤ 1.0.24) are blocked** by the existing minimum-version gate (migration 162, `bw_app_version('android')`). Their full-screen **Update BandWith** button looks for the newest GitHub release and installs it inside the app. That release is the farewell APK. APKs older than the gate (before paid plans P4) still get the farewell APK through their in-app update toast ("BandWith … is available"), since every APK from 1.0.3 on checks GitHub.
2. **The farewell APK** (≥ 1.0.26, built by `release-android.sh` with `VITE_APK_FAREWELL=1`) covers the app with a branded full screen (`src/app/components/layout/ApkFarewell.tsx`, logic in `src/lib/apkFarewell.ts`). It never shows over Stage / Live; it waits for Live to end.
   - **Step 1 of 2: "BandWith is now on Google Play".** **Get it on Google Play** opens the Play Store app on `fun.bandwith.app` (`market://`), or the listing page if there is no Play Store app.
   - **Step 2 of 2: "Done! Remove the old version".** When the app comes back to the front with `fun.bandwith.app` installed (manifest `<queries>`), **Remove the old version** opens Android's uninstall dialog for `com.bandwith.app` (`ACTION_DELETE`, `REQUEST_DELETE_PACKAGES`; the person confirms, it can't be silent). **Open the new BandWith** launches the Play app.
   - **Nothing is lost.** Removal is offered only when nothing made on this phone still waits: Stage / rehearsal changes (live and rehearsal-notes outboxes), chat messages not sent (refused ones excluded: the server already said no), offline gig and calendar edits (sync queue) and **New gig** drafts not uploaded. Until then the screen says **Almost done: N changes still on this phone** with **Send now**, and the app underneath keeps sending them on its own.
   - The farewell APK looks for no more GitHub updates, and its **Update BandWith** screen steps aside (its update would be this same APK).
3. **The Play build, iOS and the web never show it**: the flag is read only on Android, never with `VITE_ANDROID_STORE=play`, and only `release-android.sh` sets it. The native methods live in `BwApkUpdate` (`ApkUpdatePlugin.java`), which the Play build does not register; the Play manifest also removes `REQUEST_DELETE_PACKAGES`.
4. **Surfaces**: bandwith.fun `/get/` and the home page send Android to the Play listing (`PLAY_URL` in `site/src/content/site.ts`); the APK install video is gone from `/get/`. The Academy article **On Android** (6 languages), the handbook PDF (EN/IT) and the GitHub release notes say Google Play.

## Launch day, in order

Releases are manual: every step below is the owner's go, never automatic.

1. **The owner publishes Play.** Play Console › Publishing overview › **Publish changes** (managed publishing). Wait until the listing opens on a phone: https://play.google.com/store/apps/details?id=fun.bandwith.app
2. **Merge this PR** once CI is green. Merging deploys nothing (web, site and APK are released by hand), so it is safe before the APK, and it lets the farewell APK be built from `main`.
3. **Publish the farewell APK**, version 1.0.26 (it must be ≥ 1.0.25, so the new minimum doesn't block it). From a clean checkout of the merge commit on `main`, after the emulator check (`scripts/emulator-check.sh`):

   ```sh
   scripts/release-android.sh 1.0.26 --publish
   ```

   It becomes the latest release, so `releases/latest/download/BandWith.apk` and the in-app updater both serve it. Check on a phone with an old APK: **Update** installs it, and it opens on **BandWith is now on Google Play**.
4. **Raise the Android minimum to 1.0.25** (service role, SQL editor):

   ```sql
   INSERT INTO public.app_versions (platform, min_version, updated_at)
   VALUES ('android', '1.0.25', now())
   ON CONFLICT (platform) DO UPDATE SET min_version = EXCLUDED.min_version, updated_at = now();
   ```

   - Every APK ≤ 1.0.24 is now blocked by **Update BandWith**; on a sideloaded build its button fetches the farewell APK (step 3), so step 3 must be live first.
   - Play 1.0.25 is not affected. **`min_version` for android is shared by Play and the APK**: it is the version name on both packages. Later, raising it for a Play fix (say 1.0.30) also covers the farewell APK, but the farewell APK ignores the Update screen and keeps its own, so nobody gets stuck.
5. **Deploy site and web** (`scripts/deploy-web.sh` and the site deploy, from the merge commit), so bandwith.fun/get points to Google Play and the Academy says so. Run the IndexNow / sitemap step as for any site release.
6. **After 30 days, with the owner's OK**: delete the old GitHub releases (`android-v1.0.1` … `android-v1.0.24`, prereleases included), but **keep the farewell release as latest**. Anyone who still opens an old APK, or the fixed latest link, lands on the farewell APK, which sends them to Play.
7. **Retire `scripts/release-android.sh`** (and `android-latest-flag.sh`, `android-promote-check.sh`, the APK parts of `docs/release-checklist.md`, the updater in `src/lib/androidUpdate.ts`): a follow-up PR once the farewell APK has done its job. The in-app updater has to stay until then, because the old APKs need it to reach the farewell one.

## Checks before launch day

- Emulator pass on this PR: old release APK blocked → farewell APK → Play build (`fun.bandwith.app`, built locally) installed → detection → uninstall dialog, light and dark (screenshots in the PR).
- The farewell APK and the Play build are signed with the same upload key but are different packages, so both can be on a phone at once (which is the whole point of step 2).
- If Play publishing slips, do **not** run steps 3–5: without the Play listing live, the farewell screen would send people to a page that isn't there.

## Rollback

- Before step 4: delete the farewell release (`gh release delete android-v1.0.26 --repo bandwith-app/BandWith --yes` plus its tag) and run `scripts/android-latest-flag.sh --fix-latest`, so 1.0.24 is latest again.
- After step 4: set `min_version` back (`UPDATE public.app_versions SET min_version = NULL, updated_at = now() WHERE platform = 'android';`). People already on the farewell APK keep its screen; only a later APK built without `VITE_APK_FAREWELL=1` (≥ 1.0.27, after reverting that line in `release-android.sh`) would undo it.

## Smart banner: "Get the app" (opt-in, off by default)

A card at the top of **bandwith.fun** (every page but `/get/`, which is the install page already) and **app.bandwith.fun**, with the official **Download on the App Store** / **Get it on Google Play** badge as its button. Logic shared by both: `src/lib/storeBanner.ts`. Site: `site/src/ui/storeBanner.ts`. Web app: `src/app/components/layout/StoreBanner.tsx`.

- **Who sees it**: phone and tablet browsers. iPhone / iPad → the App Store page (`https://apps.apple.com/app/id6833975020`). Android → the Play listing (`fun.bandwith.app`, with an install referrer saying site or app). Never on a computer, never inside the native app, never in Facebook's or Instagram's in-app browser (the site's own way-out bar is there), never over Stage / Live, never while the site's menu is open.
- **Not an interstitial, never covers content**: the card pushes the page down. Site: an in-flow slot at the top of `<body>`; the fixed nav, menu and rack move down by the visible part (`--sb-h`), and the card scrolls away with the page. Web app: the banner's height goes into `--store-banner-h`, which is part of `--safe-top` and `--bw-head-top`, so every header starts below it (book, laptop and two-pane Duo postures included). It slides down; with reduced motion it just appears.
- **Badges**: the official, unmodified Apple and Google badges, self-hosted in `public/badges/` (6 languages) and `site/public/badges/` (EN/IT/ES), English where a language has none. Sources and rules in the `README.md` next to them.
- **The X** hides it for 30 days on that site (`localStorage` `bw-store-banner-closed`).
- **Analytics** (site only, only after a yes to cookies): a tap on the badge is `platform_click` with `link_spot = store_banner`; the X is `store_banner_dismiss { platform }`. The web app has no analytics, so it sends nothing; a Play install still says it came from the web app (referrer `utm_content=app`).
- **Switches**: two rows of `public.app_flags`, `store_banner_ios` and `store_banner_android` (migration 229, both `false`). Anyone reads them through the public RPC `bw_store_banner()` (two booleans, nothing else). No row, an error or no answer → no banner. Flipping one needs **no deploy and no new build**: open pages pick it up on their next load.

**Before the first flip**: migration 229 must be applied (it is part of this PR, not applied; it adds two rows that are off and a function readable by `anon`, so it needs the owner's OK like any grant change). Apply it after a clean dry run (strip its own `BEGIN;`/`COMMIT;` for the rollback dry run), then deploy site and web as usual. Until then the banner never shows: the RPC isn't there, and it fails closed.

Turn one on (SQL editor, service role). Turn on iOS only once the App Store listing is live, and Android once Play is:

```sql
UPDATE public.app_flags SET enabled = true, note = 'store banner on: why, who, when', updated_at = now() WHERE key = 'store_banner_ios';
UPDATE public.app_flags SET enabled = true, note = 'store banner on: why, who, when', updated_at = now() WHERE key = 'store_banner_android';
```

Off again: the same line with `enabled = false`. Check:

```sql
SELECT public.bw_store_banner();
```
