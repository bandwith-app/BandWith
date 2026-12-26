# Release checklist

One page to follow, from top to bottom. Why the migrations are in this order: [migration-order.md](migration-order.md). What each switch does: [flags.md](flags.md).

**Rules**
- **The owner says yes twice**: before the first half of the database goes in (step 1), and "publish" on release day (step 5). Nothing else on this page is a yes.
- **Web, Google Play and TestFlight go out together.** Never the web alone, except for the urgent fix of a live bug that the owner asks for.
- The web app, the database and the functions reach everyone at once, old apps included. Phones keep the app they have for days: it must work after every step.
- **Never `supabase db push`, `supabase migration list` or `supabase migration repair` against prod.** They read `schema_migrations`, which stops at 038 there, and would apply 039 onwards again. What is in is read from the objects themselves, with `supabase/checks/release_migrations.sql`. And never reset or drop anything on prod.
- One person runs the steps. After each one, do its check before going on. A check that is not as written: stop, and see section 3.

| Surface | How it updates |
| --- | --- |
| Web app, app.bandwith.fun (Vercel `bandwith`), Academy included | On the next page load |
| Product site, bandwith.fun (Vercel `bandwith-site`) | On the next page load |
| Android (Google Play, `fun.bandwith.app`) | When Google Play updates the phone |
| iPhone and iPad (TestFlight) | In the TestFlight app |
| Database and edge functions (Supabase `elvlzpowkohjbhxjasvd`) | At once, for every app in use |

The old APK on GitHub is closed since Dec 9: no new one is published.

## 1 · Candidate ready

- [ ] Every PR of the release is merged on `main`, with CI and the e2e suite green. The commit is written here: `<release commit>`.
- [ ] **The six rules of every screen** (`guidelines/Guidelines.md`) checked on pictures of every new or changed page: phone, tablet, computer, Duo, light and dark. One "no" and it goes back.
- [ ] **PGlite integration run on `main`, green.** Nothing goes to prod until it is green. It is the CI job **PGlite suites** (`node supabase/tests/pglite-runner/run.mjs`), a **required check** on `main`: every `supabase/tests/*.pglite.mjs` suite, on a database with every migration of the release, in the apply order.
  - Green means a **strict** run: the summary line ends in `(strict)`. It is strict on its own once every migration of `supabase/checks/release-sources.txt` is on `main`: a `SKIP`, a `PENDING` or a file read from a branch then fails it.
  - `supabase/tests/integration-chain.pglite.mjs` is the release run, on **one** database: every migration from `001`, then the release in order, both check files true at the end, and a combined RLS pass. What prod has that no migration made is in `supabase/tests/fixtures/replay-bridge.sql`; never change a migration to make the replay pass.
  - Before the merge, on this computer: `BW_PGLITE_STRICT=1 BW_RELEASE_HEADS=<number>=<sha>,… node supabase/tests/pglite-runner/run.mjs . integration-chain.pglite.mjs`. `BW_CHAIN_PICK=1` picks each branch's own head.
  - Don't test the release with `supabase db reset` on a local database: `main`'s files alone don't rebuild prod.
- [ ] Emulator check passed on the **exact release commit**, then the Duo sign-off:
  ```sh
  gh workflow run emulators.yml -f ref=<release commit> -f ios_runner=xcode-27-xlarge
  scripts/emulator-check.sh --from-cloud <run id>
  scripts/emulator-check.sh --duo-ok
  ```
  The first runs it on GitHub (iOS is billed), the second takes its result once it is green, the third is for after checking every Duo posture by hand. On the Mac instead of the first two: `scripts/emulator-check.sh`.
  `deploy-web.sh` refuses a commit without it.
- [ ] Academy, handbook and site match the release. After text edits: `node academy/scripts/prerender.mjs --update-lastmod`. Both handbook editions are rebuilt (`docs/handbook/README.md`) from the release commit.
- [ ] Each new feature that can be turned off has its switch in `app_flags`.
- [ ] **Paid plans on ⇒ flip the docs switch `plans` + regenerate the handbook PDF.** Only on the launch day of the plans (`docs/plans/paid-plans.md` §0.7 step 3): `"plans": true` in `academy/content/switches.json` and the expectation in `src/lib/docsPlans.test.ts`, then the prerender above and both handbook editions.
- [ ] The release worktree is a clean checkout of the release commit, with the local-only files copied in: `ios/App/App/GoogleService-Info.plist` (without it, iPhone crashes are unreadable), `android/app/google-services.json` (without it, no push), `android/local.properties`, and `.env.production.local` with `VITE_REVENUECAT_IOS_KEY` and `VITE_REVENUECAT_ANDROID_KEY` (without them, no plan can be bought).
- [ ] Release notes: TestFlight "What to Test" and Google Play "What's new", in the six languages. They say to update the app on every device: until then an admin's old app shows a cancelled gig as "DRAFT".

## 2 · Release

### Step 0 · Before the first migration

1. **Dry run** on the release commit. It runs every migration in one transaction, checks the state **between the two halves** for the old app and the new one, checks the end, and takes everything back:
   ```sh
   node scripts/release-dry-run.mjs <release commit> <folder> 90ef06cf4 835006045
   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f <folder>/release-dry-run-fingerprint.sql
   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f <folder>/release-dry-run.sql
   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f <folder>/release-dry-run-fingerprint.sql
   ```
   Good: no error, and the same fingerprint before and after. A lock it can't get in 3 seconds stops it, with nothing saved: run it again.
   - The last two commits are the apps still in use: Dec 19 and Dec 15 (Google Play 1.0.33).
   - Once the first half is in, the file to run is `release-dry-run-second-half.sql`, built by the same command. Each file stops if the database is anywhere else.
   - It also prints the few new calls it can't check, because the app builds them while it runs. Read those in the code.
2. **Backup.** It runs by itself every night at 2:15 AM in New York (3:15 in summer). Make a fresh one right before step 1 and again right before step 5: run **Nightly DB backup** by hand, read "tables with data", then go. About 3 minutes:
   ```sh
   gh workflow run nightly-db-backup.yml -R bandwith-app/BandWith-backups
   gh run list -R bandwith-app/BandWith-backups --limit 1
   gh run watch <run id> -R bandwith-app/BandWith-backups --exit-status
   gh run view <run id> -R bandwith-app/BandWith-backups --log | grep 'tables with data'
   ```
   - Good: the run is green and started after you asked for it, and the last line prints `tables with data: 157` or more (157 on Dec 22; it counts every table in the file, empty ones too). Fewer: stop. The run fails by itself if bands, songs, events, profiles or the accounts are missing.
   - The file is encrypted and kept 90 days. The key and how to open it: that repository's README. The first file (Dec 22) was opened with it.
   - If GitHub is down, by hand, on a computer with Docker or Podman running (the release Mac has neither):
   ```sh
   mkdir -p ~/bw-backup
   npx supabase db dump --remote=elvlzpowkohjbhxjasvd -f ~/bw-backup/schema.sql
   npx supabase db dump --remote=elvlzpowkohjbhxjasvd --data-only --use-copy -f ~/bw-backup/data.sql
   grep -cE '^COPY "?(public"?\."?)(events|bands|songs)"? ' ~/bw-backup/data.sql
   ```
   Never without `--remote=…`: it would save a local database instead. Good: the last line prints 3, and there are rows under those three names in the file. It has everyone's data in it: keep it out of git and of shared folders, and delete it when the release is over. Files in Storage are in neither.
3. **Write down where to go back to**: the web deployment in production (`npx vercel@latest list --environment production`, from the `vercel-prod` worktree) and the functions with their versions (`npx supabase functions list --project-ref elvlzpowkohjbhxjasvd`).
4. **What is in already**:
   ```sh
   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/release_migrations.sql
   ```
   Before step 1, `false`: the migrations of steps 1 and 5, and 177. Between step 1 and step 5, `false`: only those of step 5, and 177. Everything else `true`. If not, stop.

Every command names the project (`--remote=…`, `--project-ref …`): the release worktree is not linked to it, and `supabase/config.toml` names another one.

**How to apply one migration.** From the release worktree, one at a time. The order is `supabase/checks/release-sources.txt`:

```sh
bw_apply() { f=$(ls supabase/migrations/$1_*.sql) && sed "s/^BEGIN;\$/BEGIN; SET LOCAL lock_timeout = '3s';/" "$f" > /tmp/bw-$1.sql && npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f /tmp/bw-$1.sql; }
bw_apply 288
```

- At a quiet hour (early morning in New York). `lock_timeout`: a migration that finds a table busy stops after 3 seconds instead of holding up the app. Nothing of it is saved: run it again.
- **After each**, run `release_migrations.sql` again: its row turned `true`, and no other row changed.
- An error saves nothing of that migration. Read it, don't skip to the next one.

**How to deploy one function.** From the same worktree: `npx supabase functions deploy <name> --no-verify-jwt --yes --project-ref elvlzpowkohjbhxjasvd` (without `--yes` the CLI may refuse to change a hosted project). Then `npx supabase functions list --project-ref elvlzpowkohjbhxjasvd` shows it with today's time, and its log in the dashboard has no new error.

### Step 1 · The database, first half (the owner's first yes)

Before the builds go to the stores, so that whoever reviews them finds a database that knows them.

1. **First half**, in this order: 288, 293, 280, 281, 299, 300, 303, 282, 294, 295, 297, 284, 285, 304, 289, 307
   - **307 before any build**: the new app reads its column with every event, so without it no event loads or saves. If the rest of the first half is already in, apply 307 alone, before step 2.
2. Three functions, each right after its migration:
   - after 293: `invite-member`. Before it, the name and the instrument typed for an invite are lost. Old apps work with it.
   - after 280: `revenuecat-webhook`. Without it, a refunded store plan that starts again keeps the founding price.
   - after 299: `delete-account`, which also removes the chat files left behind. `SELECT jobname FROM cron.job WHERE jobname = 'bw-chat-files-cleanup';` returns one row.
3. **Not `send-email`, not now.** Of the first half, 297 has something for it (emailing a contract to the client) and 295 (the reason an email did not leave). Only the new app does that, and the page its email links to (`/contract.html`) comes with the web app in step 5 anyway. With the new `send-email` already out, 292's emails would leave during step 5, before the page behind their "Stop these emails" link is online.
4. Check: `release_migrations.sql` shows the 16 rows `true` and the second half still `false`.

**The database can stay like this for days.** Old apps work as before. The new app, until step 5:
- a contract can't go to the client by email ("The email could not be sent") or by link: use the PDF;
- an admin can't move a sub's request to another spot ("Not moved");
- a rehearsal or a poll made for a gig is saved without the gig, and its subs are not asked;
- a to-do given to two people keeps only the first, and "Required" is not saved, without a word;
- a gig put back on tells nobody;
- a cancelled gig edited on an older app is on again, as before this release (305 stops that);
- subs get no email about changes, and nobody gets the reminder the day before;
- a gig's kit can be read but not ticked off (310 brings the ticks).

So whoever tries the new build uses a test band for these.

**Way back**: leave the migrations in, old apps don't mind them. A function: section 3.

### Step 2 · Builds

1. In the release worktree, build the web code and copy it into both apps:
   ```sh
   npx -y pnpm@10.34.9 install --frozen-lockfile
   npx -y pnpm@10.34.9 build
   LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npx cap sync ios
   LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npx cap sync android
   ```
   - `cap sync ios` can rewrite `ios/App/Podfile`, and then `pod install` clashes on Firebase. Undo it and install from the committed file:
     ```sh
     git checkout ios/App/Podfile ios/App/Podfile.lock
     LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npx cap copy ios
     (cd ios/App && LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 pod install)
     ```
   - `dist/academy/index.html` is there (`vite build` alone leaves the apps without the Academy).
2. **Android**: `scripts/release-play.sh <version>`. The version is above every one sent to Google Play (1.0.35 is the last). The code comes from the version (`scripts/android-version-code.sh`): 1.0.14 → 41001400, 1.0.14.1 → 41001401.
3. **iPhone and iPad**: archive, and upload from the Xcode Organizer. The version is typed on the archive command (`MARKETING_VERSION=1.0.1`): the project file still says 1.0. The build number is above 202612210858.

### Step 3 · To the stores, without going out

1. **Google Play: turn Managed publishing on first** (Play Console › Publishing overview; it has been off since Dec 10). With it off, the update goes live by itself as soon as Google approves it. Then upload the bundle and send it for review.
2. **TestFlight**: add the build to **Team BandWith** only. **Amici** gets it in step 5. If the iOS version is new (TestFlight is on 1.0.1), Apple reviews its first build for Amici, which takes a day or more: send it for that review now, with automatic notification of testers off.
3. The owner and the partner use it for real on their phones. The rest of the database is not in yet: see the list in step 1.

**Way back**: Google Play, remove the change from Publishing overview. TestFlight, remove the build from the group.

### Step 4 · Wait

Until Google Play says **ready to publish**, the phone checks are fine, and section 4 shows nothing new. If the release commit changes, go back to section 1, then do step 0 again: the first half is in, so with `release-dry-run-second-half.sql`. A migration of the first half can't change any more: what it needs goes in a new one, at the end of the second half.

### Step 5 · Release day (the owner says "publish")

**One sitting, about an hour, don't stop halfway.** Early in the morning and before 10 AM in New York, so that the first reminders (301) go out at their usual hour. First, from step 0 again: the dry run (`release-dry-run-second-half.sql`, on the final commit) and the backup.

1. **Second half of the database**, in this order: 292, 291, 298, 301, 290, 302, 305, 306, 308, 309, 310, 311, 312, 313, 314, 315
   - **309 before `send-push`**: the new `send-push` asks it for the number on the app icon. Without it pushes still arrive, and the icon keeps the number it has.
   - **Never run 292 again alone** later: it brings back two triggers that 298 removes, and every cancel would send two emails. If it happens, run 298 again right after it, then 290.
   - **Right after 313, by hand: the rules of the founding price and the free months.** Until they are written nobody reads the start date and no band gets a month; `release_migrations.sql` shows `313 rules` as `false`. The two lists of band ids are never written here (public repository): test bands and the bands the owner took out in the first, the partner's in the second.
     ```sql
     INSERT INTO public.plan_settings (key, value) VALUES ('founding_rules', jsonb_build_object(
       'launch_date', '2027-01-01', 'window_months', 3, 'free_months', 'all',
       'exclude_band_ids', '["<band id>", "<band id>"]'::jsonb, 'partner_band_ids', '["<band id>"]'::jsonb))
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
     SELECT launch_at, window_months, cardinality(exclude_ids) AS excluded, cardinality(partner_ids) AS partners FROM public.bw_founding_rules();
     SELECT band_name, partner FROM public.bw_founding_candidates();
     ```
     The last query lists today's founding bands and the partner: no test band in it. It gives nothing to anyone: the grant is `bw_founding_grant()`, by hand on launch day.
   - `release_migrations.sql`: every row is `true` but 177.
   - `npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/redefined_functions.sql`: every row `ok = true`. A `false` row means that an earlier body is live: run that function's definition again from the migration it names.
   - `SELECT jobname FROM cron.job WHERE jobname IN ('bw-sub-email-flush', 'bw-event-reminders', 'bw-icon-number', 'bw-report-emails');` returns all four.
2. **Web app**, right away, from the `vercel-prod` worktree on the release commit. Write down the address it prints.
   ```sh
   scripts/deploy-web.sh
   ```
   Check: app.bandwith.fun opens and signs in; `/contract.html`, `/deputy.html?stop=x` and `/academy/` open.
3. **Functions**: `send-email`, `deputy-calendar`, `send-push`.
   - The emails that 292 kept waiting leave now, within 2 minutes. Look 3 minutes later: `waiting` is 0. `sent` goes up, unless nobody had an email to get.
     ```sql
     SELECT count(*) FILTER (WHERE sent_at IS NULL) AS waiting, count(sent_at) AS sent
       FROM public.sub_email_outbox WHERE reason IS NULL AND replaced_at IS NULL AND send_after < now() - interval '2 minutes';
     ```
4. **Google Play**: Publishing overview › Publish changes. **TestFlight**: add the build to **Amici**.
5. Check, on a test band: create a gig, answer it from a second account, cancel it, put it back. Each notice arrives once.

**Way back**: the database, forward only. The web app and the functions: section 3.

### Step 6 · The same day

1. **Product site** (only if `site/` changed). The Academy is already out with the web app.
   ```sh
   scripts/deploy-site.sh --prod
   scripts/indexnow.sh
   ```
2. **Handbook PDF**: from now on, attach the two editions rebuilt in section 1.
3. **Tell the admins** what changed.
4. Read the crash reports (section 4) after one hour, in the evening and the next morning.
5. **Announce the new store build** once it is live for everyone on that store (App Store released; Google Play rollout at 100%), never at upload or in review: `scripts/announce-store-version.sh ios <build number>` and/or `scripts/announce-store-version.sh android <version name>`. The first time the app is on the App Store, add its page as a third argument (`https://apps.apple.com/app/id6833975020`). Older installs get the "A new version of BandWith is out" sheet once; nothing is blocked.

## 3 · When something goes wrong

Pick the smallest fix that stops the harm, then ship a real fix with a new release.

### A feature misbehaves: turn its switch off (seconds, every app)

As the database owner (dashboard SQL editor, or `npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes`):

```sql
UPDATE public.app_flags SET enabled = false, updated_at = now() WHERE key = '<key>';
```

- Open apps pick it up when they come back to the front, when they reconnect, or within 10 minutes. `enabled = true` turns it back on; `min_app_version` cuts off only the builds below a version. Keys and what each one stops: [flags.md](flags.md).
- **The emails to subs** have no switch there. This stops them all at once, and nothing else; "Unsubscribe" keeps working:
  ```sql
  REVOKE EXECUTE ON FUNCTION public.bw_sub_email_claim(uuid) FROM service_role;
  ```
  They wait. `GRANT EXECUTE ON FUNCTION public.bw_sub_email_claim(uuid) TO service_role;` sends them again. One that has waited 24 hours is not sent any more, and the admins read that the sub could not be emailed. Removing the cron job is not enough: an email due now is sent by the change itself.

### Web app: roll back on Vercel (seconds)

From the `vercel-prod` worktree (linked to the `bandwith` project):

```sh
npx vercel@latest list --environment production
npx vercel@latest rollback <previous-production-url> --yes
npx vercel@latest rollback status
```

- On the Hobby plan, rollback goes to the **previous** production deployment only. To go further back: `npx vercel@latest promote <older-deployment-url> --yes`.
- **What stops with the build before this release** (Dec 21): the contract links already sent to clients (`/contract.html` is not in it) and the "Stop these emails" link in the emails to subs. So also stop the emails to subs (above), keep the new `send-email` (it answers the mail app's own Unsubscribe, in the emails already sent), tell the admins to send contracts as a PDF, and fix it the same day.
- **After a rollback, Vercel stops moving the domains to new production deploys.** The next `scripts/deploy-web.sh` builds but does not go live: make it live with `npx vercel@latest promote <fixed-deployment-url> --yes`, or "Undo Rollback" in the dashboard.
- **Web app shell worker (`/sw.js`, `src/sw/shellWorker.ts`).** It keeps the build's files so the web app opens offline. A rollback is safe: it fetches pages from the network first. If the worker itself misbehaves, deploy with the kill switch:
  ```sh
  VITE_SHELL_WORKER=off scripts/deploy-web.sh
  ```
  That build's `/sw.js` deletes its caches and unregisters itself on each copy's next launch. Deploy again without the variable to turn it back on.

### Product site: same, for the `bandwith-site` project

There is no linked folder, so link one for the commands:

```sh
mkdir -p /tmp/bw-site/.vercel && cd /tmp/bw-site
printf '{"projectId":"prj_EwNYSQ4eHF7xCnFWaoOMkzhqyBUB","orgId":"team_M6xaMWJfK2rvNzXwTs3ng8Km","projectName":"bandwith-site"}' > .vercel/project.json
npx vercel@latest list --environment production
npx vercel@latest rollback <previous-production-url> --yes
```

### Android: stop it spreading, then ship a fix

An installed app can't go back to an older version: the code only goes up.

1. Not published yet: Play Console › Publishing overview, remove the change.
2. Already out: Play Console › Production › the release, **Halt rollout** if it is still under 100%. At 100% it can't be stopped: only a new version replaces it.
3. Turn off the feature's switch, if it has one.
4. Send a **new version** with the fix, or with the old code and a higher number.

### iOS: stop distributing, testers can go back

- App Store Connect › TestFlight: remove the build from **Amici**, and from **Team BandWith** if needed. New testers stop getting it.
- Who already has it can install the previous build: TestFlight app › BandWith › Previous Builds.
- Don't **expire** the build unless it is harmful: an expired build no longer opens.

### Force an update after a fix (any platform)

Below `min_version` the app shows a full-screen "Update BandWith". iOS compares the build number, Android the version name, the web the build stamp.

```sql
INSERT INTO public.app_versions (platform, min_version, updated_at)
VALUES ('android', '<version>', now())
ON CONFLICT (platform) DO UPDATE SET min_version = EXCLUDED.min_version, updated_at = now();
```

- Only once the fixed build is **available to everyone** on that platform, or people get stuck on the block screen.
- For iOS, also set `store_url`: the TestFlight link while there is no App Store page.

### Edge function: redeploy the previous version

```sh
git worktree add /tmp/bw-fn-rollback <previous-release-commit>
cd /tmp/bw-fn-rollback
npx supabase functions deploy <name> --no-verify-jwt --yes --project-ref elvlzpowkohjbhxjasvd
```

- For this release the previous commit is `a096fadae` (Dec 21). Its `send-push`, `invite-member`, `deputy-calendar`, `delete-account` and `send-email` work on the new database. With its `send-email`, no email to a sub leaves and the Unsubscribe of those already sent stops working: to stop those emails, use the line above instead. With its `revenuecat-webhook`, a refunded store plan that starts again keeps the founding price.
- **`send-push`**, and every function that imports `_shared/auth.ts`: only a build from after 175, one that takes recipients from `bw_chat_recipient_ids`. **Never a build from before 175**: a former member would get chat previews on their lock screen again.

### Migration: fix forward

- There is no undo, and an old app works on the new database: leave the migration in while the app is rolled back.
- If one breaks something, write the next-numbered migration that fixes it, with its dry run.
- The backup of step 0 is for lost data only: restoring it takes the whole database back to that hour, everyone's work since then included.

## 4 · Reading crash reports

Details and more queries: [crash-reports.md](crash-reports.md).

- **JavaScript errors** (web app + the WebView in the apps): prod SQL editor, the last 24 hours by version. A new message on the new `app_version` is the signal:
  ```sql
  SELECT platform, app_version, route, kind, message, count(*) AS n, max(created_at) AS last_seen
    FROM public.client_errors
   WHERE created_at > now() - interval '24 hours'
   GROUP BY 1, 2, 3, 4, 5
   ORDER BY n DESC
   LIMIT 50;
  ```
- **Native crashes**: Firebase console › project `bandwith-79115` › Crashlytics (Android `fun.bandwith.app`, iOS `app.bandwith.mobile`). Filter by the new version, and look at "New issues".

**Stop** (section 3) when a crash, or an error that repeats on the same screen, or something that happened during a gig or rehearsal, is new in this version.

## 5 · After

- [ ] All surfaces are on the release: web, Google Play, TestFlight.
- [ ] The release worktree, `/tmp/bw-*.sql`, `~/bw-backup` and the dry run folder are cleaned up.
- [ ] **Every January, from 2027: add the year's 1099-NEC threshold** (irs.gov, "About Form 1099-NEC") as a row of `NEC_1099_THRESHOLDS` in `src/lib/moneyExports.ts`, even when the amount did not move. Until then the year-end pack uses the last known figure and says of which year it is.
- [ ] **TODO at the App Store approval of 1.0 (site copy follows the store switch).** What bandwith.fun says about the Apple app is written twice in the page (`[data-ios="soon"]` / `[data-ios="live"]`, `site/src/content/store.ts`) and follows the `bw_store_banner` ios switch: the browser shows the right one as soon as the switch is on. Crawlers, `llms.txt`, the FAQ markup and the JSON-LD `operatingSystem` read the build-time value instead. So, the day the iOS switch is turned on: set `STORE_SWITCHES_GUESS.ios` to `true` in `src/lib/storeBanner.ts` and the same value in the inline script of `site/partials/head.html` (`site/test/store-banner-room.test.ts` keeps the two in step), run the site tests, and redeploy the site. No copy edit: "and for Apple ones", "Web · Android · Apple", the App Store door on `/get/` and `iOS, iPadOS` in the JSON-LD all come back from that one value (`site/test/site-truth.test.ts`).

### Sunset list: when `min_version` is raised past this release

Code that stays only for older builds. Remove it once `min_version` (section 3) is past the release that made it unnecessary, on every platform:

- **A database without 291.** What the new app does when it doesn't find it (`before291` in `src/lib/services/rehearsalSubs.ts`, and the same for a rehearsal's gig in `events.ts` and for to-dos in `eventTasks.ts`) goes in the release after this one: the database has it for everyone by then.
- **177, quotes bucket private.** Not applied in the release that brought it: builds before it share the quote PDF's public storage URL (WhatsApp, email, copied text), and those links stop opening once the bucket is private. Apply it only when both hold:
  - `min_version` (section 3) is raised past every build that shares public URLs, on every platform, so nobody can still send one;
  - the read-only query in the header of `supabase/migrations/177_quotes_bucket_private.sql` (#281), run right before applying, returns no rows, where `:t` is the moment `min_version` passed every build that shares public URLs: no live quote link (not revoked, not expired), of every status, drafts included, was created or shared before `:t`. Expired is the client page's rule (not accepted, and its `validUntil` more than a day ago); a link republished later with a new date is live again, hence right before. Stored `pdf_url` values keep the public format (they only locate the file for the gate), so they can't be the test. One live link left means wait, or revoke it, or re-send it from the app ("Re-send the quote from the app to get a fresh link."), then run the query again.

  Then, as the database owner: apply 177, check its row in `supabase/checks/release_migrations.sql` is `true`, and open a quote link made by the current app. Release notes line for admins still on an old build: "Update the app to share quote PDFs."
  - **Never roll the web back past 177** once it is in: a web build from before shares public PDF URLs, which don't open any more. Roll back only to a deployment that shares private links. If that isn't enough, fix forward: deploy a fix on top. The bucket stays private: don't make it public again.
- **Drop Bluetooth HMAC acceptance (audit #1).** Once `min_version` is raised past the release that shipped migration 190 (every leader signs), remove the band-key path on members:
  - `decodeStageState` fallback in `useStageBle` (`signedLink` false → band key);
  - the `'old-leader'` status and its line;
  - the leader's `StageBle.update` on `b7d50001` (keep the characteristic, empty).

  Until then, a member posing as an old leader can still lead phones out of range of the real admin.
- **Stop accepting deputy reply tokens as calendar keys** (182's fallback). 182 gives deputies a separate, read-only calendar key, but `bw_deputy_calendar_feed` still takes the old reply token, so calendar subscriptions made before 182 keep working. Remove that fallback once those subscriptions have been re-made: tell deputies to subscribe again from the reply page, and give it a release or two. Until then, whoever has a deputy's old subscription link can read that deputy's gigs with the band.
