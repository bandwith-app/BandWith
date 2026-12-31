# Release checklist

One page to follow, from top to bottom. Why the migrations are in this order: [migration-order.md](migration-order.md). What each switch does: [flags.md](flags.md).

**Rules**
- **The owner says yes twice**: before the database goes in (step 1), and "publish" on release day (step 5). Nothing else on this page is a yes.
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
- [ ] **Invites open the installed app** (`/invite?invite=…`, and on iPhone the older `/?invite=…` too; no other address of the web app does). Without the three below nothing breaks: the link opens in the browser, as before.
  - Apple Developer › Identifiers › `app.bandwith.mobile`: **Associated Domains** is on. The provisioning profile is made again after that (Xcode does it by itself when it signs); without it the archive can't be signed.
  - `public/.well-known/assetlinks.json` has the SHA-256 fingerprint of the **app signing key** of Google Play (Play Console › the app › App integrity › App signing; not the upload key): in since Dec 29, all three that the page copies. A fingerprint only: never a key or a keystore.
  - Resend › Domains: click tracking is off for the sending domain. A rewritten link opens the browser.
- [ ] Release notes: TestFlight "What to Test" and Google Play "What's new", in the six languages. They say to update the app on every device: an older app has no My songs, and it shows a song's first file only.

## 2 · Release

### Step 0 · Before the first migration

1. **Dry run** on the release commit. It runs every migration in one transaction, checks that everything the old apps and the new one ask the database for is there, and takes everything back:
   ```sh
   node scripts/release-dry-run.mjs <release commit> <folder> c5626da61 8646bf5bb b8dcfbee3 90ef06cf4 835006045
   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f <folder>/release-dry-run-fingerprint.sql
   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f <folder>/release-dry-run.sql
   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f <folder>/release-dry-run-fingerprint.sql
   ```
   Good: it answers `DRY RUN OK`, and the fingerprint is the same before and after. No error but no `DRY RUN OK` either is not good: stop. A lock it can't get in 5 seconds stops it, with nothing saved: run it again.
   - The fingerprint file goes first for a second reason: it proves that `db query` sends a file in one piece. "one_session" does not exist: stop, the dry run would save. Don't run it.
   - Only before the first migration. Stopped half way and going on another evening, both files say `STOPPED`, and rightly: there is no dry run then. Make a new backup, run `release_migrations.sql`, and go on from the first `false` of step 1's list.
   - The commits after the folder are the apps still in use: 2.0.2, 2.0.0, 1.1.0 (Dec 23), Dec 19 and Dec 15 (Google Play 1.0.33).
   - While it runs, the tables it changes are locked: songs, setlists, bands and Storage wait. It is a few seconds, so at a quiet hour, and never during somebody's gig.
   - Once the migrations are in, the file to run is `release-dry-run-second-half.sql`, built by the same command: this release has no second half, so it applies nothing and only proves that everything is there. Each file stops if the database is anywhere else.
   - It also prints the few new calls it can't check, because the app builds them while it runs. Read those in the code. For this release they are four, read on Dec 28. A song read again for its score asks for the columns of before. The list of suggested songs asks for `track_plan` (360) and the backing track too, and without 360 reads the list as before. The quotes' list asks for `quote_links.change` (352), and without it reads the list as before. The answer to "How do you plug in?" (`plugIns.ts`) is `bw_set_plug_in` (361) with its own eight values.
   - Before the real one, on this computer: `node scripts/release-dry-run-local.mjs <folder>`, from a folder with PGlite. It tries the same files on the whole schema in memory, and makes them fail on purpose.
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
   Before step 1, `false`: the migrations of step 1, and 177. After step 1, `false`: only 177. Everything else `true`. If not, stop.
   - **`313 rules` `false`**: 313's rules were never written. Right after 313, by hand, the rules of the founding price and the free months: until then nobody reads the start date and no band gets a month. The two lists of band ids are never written here (public repository): test bands and the bands the owner took out in the first, the partner's in the second.
     ```sql
     INSERT INTO public.plan_settings (key, value) VALUES ('founding_rules', jsonb_build_object(
       'launch_date', '2027-01-01', 'window_months', 3, 'free_months', 'all',
       'exclude_band_ids', '["<band id>", "<band id>"]'::jsonb, 'partner_band_ids', '["<band id>"]'::jsonb))
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
     SELECT launch_at, window_months, cardinality(exclude_ids) AS excluded, cardinality(partner_ids) AS partners FROM public.bw_founding_rules();
     SELECT band_name, partner FROM public.bw_founding_candidates();
     ```
     The last query lists today's founding bands and the partner: no test band in it. It gives nothing to anyone: the grant is `bw_founding_grant()`, by hand on launch day. Then every row is `true` but 177 and those of step 1.

Every command names the project (`--remote=…`, `--project-ref …`): the release worktree is not linked to it, and `supabase/config.toml` names another one.

**How to apply one migration.** From the release worktree, one at a time. The order is `supabase/checks/release-sources.txt`:

```sh
bw_apply() { f=$(ls supabase/migrations/$1_*.sql) && sed "s/^BEGIN;\$/BEGIN; SET LOCAL lock_timeout = '3s';/" "$f" > /tmp/bw-$1.sql && npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f /tmp/bw-$1.sql; }
bw_apply 372
```

- At a quiet hour (early morning in New York). `lock_timeout`: a migration that finds a table busy stops instead of holding up the app: after 5 seconds, the files' own limit (3 where a file has none). It counts for each table: 325 takes about 60 of them one after another, and keeps those it has while it waits for the next. "canceling statement due to lock timeout" or "deadlock detected": nothing of it is saved. Wait a minute, run the same one again. Three times in a row: stop for the evening, the database is fine where it is.
- **After each**, run `release_migrations.sql` again: its row turned `true`, and no other row changed.
- An error saves nothing of that migration. Read it, don't skip to the next one.
- No error, but its row or a line of its check is `false`: stop there too. Don't run the next one, and don't run it again blindly: read which line, then section 3. The apps of today work on what is in.

**How to deploy one function.** From the same worktree: `npx supabase functions deploy <name> --no-verify-jwt --yes --project-ref elvlzpowkohjbhxjasvd` (without `--yes` the CLI may refuse to change a hosted project). Then `npx supabase functions list --project-ref elvlzpowkohjbhxjasvd` shows it with today's time, and its log in the dashboard has no new error.

**The day of the release** is written in: `site/src/content/release.ts` (V22), `src/lib/whatsNew.ts` (`shippedAt`), and "Last updated" of `public/legal/{privacy,privacy-it,privacy-es,terms,delete-account}.html` (December 31, 2026 for 2.2; `shippedAt` is midnight UTC, so it says January 1).

### Step 1 · The database (the owner's first yes)

All of it in one evening, before the builds go to the stores, so that whoever reviews them finds a database that knows them.

1. **First half**, in this order: 372
   - **Done on Dec 31, 2026, 7:04 AM ET**: nothing of this release is left to apply.
   - It is the whole release: there is no second half. 323, 325, 326, 327 and 330 to 344 are in since 2.0, 345 to 348 and 350 to 364 since 2.1.0, 365 to 371 since the evening of 2.1.0: they are not run again.
   - 372 has a second part in its header, the data step (names of accounts deleted before it). It is **not** run with it: it needs the owner's own yes, and a fresh backup.
   - After each, its row in `release_migrations.sql` and its own check, where it has one: `npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/<file>` with `366_set_names.sql`, `345_owner_bands_bandleader.sql`, `346_score_anchor.sql`, `347_payments_told.sql`, `348_invite_said_no.sql`, `350_answers_reminded_and_kept.sql`, `351_notices_that_reach.sql`, `352_change_accepted_quote.sql`, `353_leaving_a_band.sql`, `354_calendar_answer_needed.sql`, `355_one_night.sql`, `356_past_night_alone.sql`, `357_moved_from.sql`, `358_playback_notice.sql`, `359_gig_for_the_band.sql`, `360_song_track_plan.sql`, `361_plug_ins.sql`, `362_stage_units.sql`, `363_who_counts_in.sql`, `364_gig_needs_by_kind.sql`, `365_band_pencil_marks.sql`, `367_quote_new_name_new_link.sql`, `368_band_link.sql`, `369_notice_kind_and_playback_confirmed.sql`, `370_ask_to_practice.sql`, `371_practice_from_members.sql`, `372_practice_and_names_private.sql`: every row `ok = true`.
   - **Never run one of these again alone** later: 325, 326 and 327 write functions that a later one changes. If it happens, run all the ones after it again, in this order: run twice, each leaves things as they are.
   - The whole order, where a shorter one stops half way or leaves an old body. For these, it goes instead of what the lines below say of each. `supabase/tests/run_again.pglite.mjs` reads the orders from here and tries them: the database is the same as before. All of them on the same evening, at a quiet hour: 341, 344 and 358 stop on a body they don't know, and then nothing of that file is in.
     - **Run again: 187** → 266, 342, 344, 352
     - **Run again: 209, 297** → 187, 266, 342, 344, 352, 362
     - **Run again: 250** → 259, 260, 263, 341, 350, 351, 355, 358, 359, 369
     - **Run again: 253** → 264, 266, 288, 292, 291, 298, 290, 308, 323, 330, 337, 341, 342, 350, 351, 355, 356, 359, 366, 368, 369
     - **Run again: 257** → 259, 341, 350, 355, 358, 359, 369
     - **Run again: 259** → 341, 350, 355, 358, 359, 369
     - **Run again: 260** → 263, 351, 355, 359
     - **Run again: 290** → 323, 341, 350, 355, 359
     - **Run again: 298** → 290, 323, 330, 337, 341, 350, 351, 355, 356, 359, 366
   - The short orders in the lines below, for a file that is not in this list, are not enough by themselves: tried on Dec 28, only those of 196, 198, 215, 223, 266, 293, 302, 315, 323, 335, 339, 341, 350 and 354 give the same database again; the others stop or leave an old body. Before you run one of those again, write its whole order in the list above and run the suite until it passes.
   - **Never run 256 or 264 again alone** either: each writes back a body of `bw_decide_join_request` without 368's line, and Approve on a request made by the band's link stops working. After 264, run 368 again. After 256, run 264 and then 368 (368 stops on 256's body, and then nothing of it is in).
   - **Never run 292 again alone** either: it brings back two triggers that 298 removes, and every cancel would send two emails. If it happens, run 298 again right after it, then 290.
   - **Never run 170, 178, 198, 223 or 235 again alone** either: each writes back a body without 339's lines, and a rehearsal that repeats is seen only on its first date again (offline copies, Remind, member numbers). If it happens, run 339 again right after it, and read its check. 339 taken off with the undo in its header is put back the same way: run it again (the undo drops `event_member_nights`: the nights kept so far are gone, and members who had said no since read a lower number).
   - **Never run 086, 088, 195, 253, 259, 288, 290, 292, 298 or 323 again alone** either: each writes back a body without 341's lines, and a notice of a repeating rehearsal names its first date again. If it happens, run 341 again after it (and after the ones it asks for), and read its check.
   - **Never run 187, 264, 266, 292 or 293 again alone** either: each writes back a body without 342's lines. A final balance after an admin said the client had paid less than the deposit can't be sent, and the client's page says the whole deposit. The client who meets a gig on another date is no longer told to the admins, one who declines again and again tells them every time, and a first night taken out is named again. If it happens, run 342 again after it, and read its check.
   - **Never run 195 or 323 again alone** for another reason too: `bw_trg_events_skip_notice` loses 350's lines, and "only this date" on the same day is said as a new date. Nor **294**: who said "I can't" for a possible date would be told "Date confirmed" again. Nor **258, 259, 290, 291, 292 or 298**: a sub or a member who had said yes would stay booked for a day they never saw. If it happens, run 350 again after it (and after 341), then 351, 352, 356 and 357, and read its check. To take 350 off, take 352 off first, and 355 before both.
   - **Never run 187, 209 or 297 again alone** either: each writes back a body without 344's line, and the client's quote page, the rider or the contract no longer says that the gig was called off. If it happens, don't run 344 by itself: with 352 in, it stops. The whole order is above.
   - **Never run 164, 216, 241, 244, 280, 311, 313, 315 or 325 again alone** either: each writes back a body without 347's lines. A refused card gets new days of grace every week, who pays and isn't an admin stops seeing their plan, and somebody whose card was refused, or whose payment is on its way, can buy a second subscription. If it happens, run 347 again after it, and read its check.
   - **Never run 168, 183, 187, 246, 258, 265, 294, 302 or 344 again alone** either: each writes back a body without 352's lines. The client's page no longer shows the change they are asked, the admins read "accepted the quote" without who recorded it or the night's other gig, a deposit with a zero too many goes in, and a date the client moved is told as a bandmate's. If it happens, run 352 again after it (after 351), and read its check. To take 344 off, take 352 off first.
   - **Never run 207 or 338 again alone** either: each writes back a `bw_member_statement` without 353's line, and a member who left can't read their own statement. If it happens, run 353 again after it, and read its check.
   - **Never run 165, 178, 182 or 233 again alone** either: each writes back a body without 354's line, and a date not answered yet reads as booked in the phone's calendar. If it happens, run 354 again after it, and read its check.
   - **Never run 089, 090, 165, 170, 178, 182, 195, 198, 223, 233, 248, 261, 273, 288, 291, 301, 323, 339, 341, 350 or 354 again alone** for one more reason: each writes back a body without 355's lines, and who said "I can't" to one date of a repeating rehearsal is reminded of it, or finds it in their phone's calendar. If it happens, run 355 again last, and read its check. To take 354, 350, 341 or 339 off, take 355 off first: 355's lines call `bw_remind_day`, which goes away with 350, and the setlist kept on the phones would no longer go out.
   - **Never run 131, 132, 195, 196, 291, 298 or 323 again alone** either: each writes back a body without 356's lines. Last week's rehearsal of a repeating one can't be changed on its own any more, its session and notes don't go with it, the band is told of a night gone by, or a sub hears that a rehearsal moved when only its cost changed. If it happens, run 356 again after it (after 341 and 350, where they are asked for too), and read its check.
   - **Never run 195 again alone**, once more: a night moved to another day no longer says which date it left, and its old day reads "Date canceled", also after the whole series goes to another weekday. If it happens, run 357 last, and read its check.
   - **Never run 257 or 259 again alone** for this too: the notice to who runs playback says "stage manager" and "In Live" again. If it happens, the whole order is above.
   - **Never run 253 or 298 again alone** for this too: a sub's link loses For the band. If it happens, the whole order is above: after 253 alone, 359 stops.
   - **Never run 290 or 298 again alone** for this too: after 298 a change of dress code, meal or parking tells nobody again, and after either a sub's unread line about it goes away when the notes change next. If it happens, the whole order is above.
   - **Never run 250, 259 or 260 again alone** for this too: a residency's nights are made without For the band. If it happens, the whole order is above.
   - **Never run 215, 235, 284, 326, 333 or 335 again alone** either: each writes back a body without 360's column, and a song's Track page no longer goes with its copies or reaches the offline copies. If it happens, run 360 again after it, and read its check.
   - **Never run 284, 326, 333, 334 or 360 again alone** for the pencil too: 284 and 326 write the copies without the band's pencil marks. If it happens, run 365 again after it (after the others it asks for), and read its check.
   - 360 has one row more, by hand with the service role (plan limits are not in the repository, 160): `plan_limits` free / click_track / 0. Without it every plan has the track's click. It goes in with 360; its check reads it.
   - **Never run 209 or 297 again alone** for this too: the venue's rider or contract reads feet or meters by the old rule. If it happens, the whole order is above.
   - **Never run 188, 235, 291, 298, 326, 330, 340 or 365 again alone** for the sets' names and the Spares: each can write back a body or a trigger without 366's lines, so a save stops keeping them, a sub's page stops showing them, or a kept copy isn't renewed. If it happens, run 366 again after it, and read its check.
   - **Never run 090, 257, 259, 273 or 288 again alone** for this too: each writes back a body without 369's line, and a club or pub gig reads "New event" in other languages, or a draft's confirmation tells nobody who runs playback. If it happens, run 369 again after it (after the others it asks for), and read its check.
   - **Never run 132 again alone**: it writes back the rules by which a note always has a rehearsal, and an ask to practice is refused. If it happens, run 370, 371 and 372 again after it, and read their checks.
   - **Never run 108, 180, 267, 314, 327, 337 or 370 again alone** for this too: each writes back a body without 371's lines, and a member's idea to practice a song is refused, rings the admins' phones, or loses its own words; what a member keeps for themselves could be reported by others, and a deleted account keeps its name in the asks. If it happens, run 371 again after it (after the others it asks for), and read its check.
   - **Never run 132 or 180 again alone** for 372 too: 132 lets any member read who practiced a song, 180 leaves a deleted account's name in the notice of its request to join. Run 372 again last, and read its check.
2. Nine functions:
   - after 325: `owner-stats`. The one of before counts everybody's My songs as a band.
   - `send-email`, at any moment: the quiet-band reminder counts repeating dates and leaves out cancelled ones. The one of before works on the new database as today.
   - after 336: `delete-account`. The one of before leaves the added pages of a song in Storage.
   - after 347: `send-email` (again if it went out before), `paddle-webhook`, `revenuecat-webhook`, `paddle-checkout`, `paddle-portal` and `delete-account`. The ones of before work on the new database, but a paused subscription, or a refunded one that still runs, isn't canceled with its account, and nobody is told of a payment that went wrong. The address is the secret `OWNER_ALERT_EMAIL` (without it, the reply address of the emails).
   - `member-calendar`, at any moment: a date not answered yet reads "Answer needed" in the phone's calendar. Before 354 it writes what it wrote until today.
   - `send-push`, at any moment: who turned off "Chat messages" gets no push for them (mentions still ring). Who has an older app gets them as today.
3. Check:
   - `release_migrations.sql`: every row is `true` but 177.
   - `npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/redefined_functions.sql`: every row `ok = true`. A `false` row means that an earlier body is live: run the migration it names again, and all the ones after it.
   - the dry run again, with `release-dry-run-second-half.sql`: OK, "every migration is in, and so is everything the apps ask for".

**The database can stay like this for days.** Old apps work as before, and nobody sees anything new until step 5, but the notices: from 350 on, a sub who had said yes is asked again when the gig moves, and so is everyone who had said yes to a gig that is confirmed again on another day; who had said "I can't" about a possible date isn't told "Gig confirmed". From 351 "Gig confirmed" rings the phone too. From 353 the other admins hear it when somebody leaves with money still open.

**It can also stop half way**, after any of them: old apps work the same. What can't happen is the new app out before 357, or before 359: the new app names 359's columns in every read of a gig, so without them no gig opens, on web and on phones. 359 goes in before the web app too. What it asks for and doesn't find, without this half (the "until then" lines of `release-sources.txt`): the key a score was loaded in (346), the plans somebody pays for and a payment on its way (347), what became of an invite and a no taken back (348), Remind (350), a change of an accepted quote, a copy that takes its place and "Write to the band" on the contract (352), the pay of a band one has left (353). Without 355 "Only this date" isn't offered when somebody says they can't make a repeating rehearsal: the no is for all the dates, as today. Without 356 a cost or a note for last week's rehearsal of a repeating one isn't saved on that date alone: the app says so, and offers all the dates. Without 357 the old day of a rehearsal moved to another one says "Date canceled", as today. The rest of the app works without them, but those screens don't.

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
2. **Android**: `scripts/release-play.sh <version>`. The version is above every one sent to Google Play (1.1.0 is the last), and the same number on every store. The code comes from the version (`scripts/android-version-code.sh`): 1.0.14 → 41001400, 1.0.14.1 → 41001401.
3. **iPhone and iPad**: archive, and upload from the Xcode Organizer. The version is typed on the archive command (`MARKETING_VERSION=2.0.0`): the project file still says 1.0. The build number is above every one uploaded.

### Step 3 · To the stores, without going out

1. **Google Play: turn Managed publishing on first** (Play Console › Publishing overview; it has been off since Dec 10). With it off, the update goes live by itself as soon as Google approves it. Then upload the bundle and send it for review.
2. **TestFlight**: add the build to **Team BandWith** only. **Amici** gets it in step 5. If the iOS version is new, Apple reviews its first build for Amici, which takes a day or more: send it for that review now, with automatic notification of testers off.
3. The owner and the partner use it for real on their phones. The database is all in.
4. **"Tell me when to leave" on a real Android phone**: turned on for the first time it asks for “Alarms & reminders” and stays off without it; allowed, the notice comes on the minute with the app closed, with the phone locked, and after a restart; permission taken away, the sheet says so and no notice comes.

**Way back**: Google Play, remove the change from Publishing overview. TestFlight, remove the build from the group.

### Step 4 · Wait

Until Google Play says **ready to publish**, the phone checks are fine, and section 4 shows nothing new. If the release commit changes, go back to section 1, then do step 0 again: the migrations are in, so with `release-dry-run-second-half.sql`. One that is in can't change any more: what it needs goes in a new one, in the second half.

### Step 5 · Release day (the owner says "publish")

**One sitting, don't stop halfway.** First, from step 0 again: the dry run (`release-dry-run-second-half.sql`, on the final commit) and the backup.

1. **Second half of the database**: nothing in this release. Only if a fix came after step 1: apply it now, as in step 1, then the three checks there.
2. **Web app**, right away, from the `vercel-prod` worktree on the release commit. Write down the address it prints.
   ```sh
   scripts/deploy-web.sh
   ```
   Check: `curl -sI https://app.bandwith.fun/.well-known/apple-app-site-association` says 200 and `application/json`, `/.well-known/assetlinks.json` says 200, and `https://app.bandwith.fun/invite?invite=x` opens the app's page, and so does `https://app.bandwith.fun/join?band=x`.
   The band's link (`/join`, 368) is left out of `apple-app-site-association` on purpose: the file is one for every version, and 2.0.2 and 2.1.0 must keep off it. Once almost nobody is on 2.1 or older (store statistics), add `{ "/": "/join", "?": { "band": "?*" } }` there, so that it opens the app on iPhone and iPad too, and change `inviteLinks.test.ts` with it. Android takes it already, by the manifest.
   Check: app.bandwith.fun opens and signs in; `/contract.html`, `/deputy.html?stop=x` and `/academy/` open.
3. **Functions**: `owner-stats`, `send-email` and `delete-account` went out in step 1. Now `invite-member` (and `send-email` again, if the one of step 1 is from before `/invite`), then `npx supabase secrets set INVITE_PATH=/invite --project-ref elvlzpowkohjbhxjasvd`: the invites they send open the installed app. **Never before the web app is out**: the one of before answers `/invite` with a 404.
   - The store links in the invite, reminder and welcome emails go out with `send-email`; those of the confirmation email when `confirm-signup.html` is pasted in the dashboard. Both need the owner's yes.
4. **Google Play**: Publishing overview › Publish changes. **TestFlight**: add the build to **Amici**.
5. Check, on a test band: bring a song to My songs, change it, propose it, say yes from a second account; add a photo to a song's score, open it on the other phone. Create a gig with a setlist: one notice.

**Way back**: the database, forward only. The web app and the functions: section 3.

### Step 6 · The same day

1. **Product site** (only if `site/` changed). The Academy is already out with the web app. Until the day 2.0 comes out (`V2.day` in `site/src/content/release.ts`) the script refuses: if 2.0 comes out on another day, change that date and commit it.
   ```sh
   scripts/deploy-site.sh --prod
   scripts/indexnow.sh
   ```
2. **Handbook PDF**: from now on, attach the two editions rebuilt in section 1.
3. **Tell the admins** what changed.
4. Read the crash reports (section 4) after one hour, in the evening and the next morning.
5. **Announce the new store build** once it is live for everyone on that store (App Store released; Google Play rollout at 100%), never at upload or in review: `scripts/announce-store-version.sh ios <build number>` and/or `scripts/announce-store-version.sh android <version name>`. The first time the app is on the App Store, add its page as a third argument (`https://apps.apple.com/app/id6833975020`). Older installs get the "A new version of BandWith is out" sheet once; nothing is blocked.
6. **Tell the site** when a store gives the new version to who installs today: its switch in `STORE_HAS_V2` (`site/src/content/release.ts`), one per store, then publish the site again. Until then the site says the version is on the web and reaches phones as an update.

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
- **What stops with the build before this release** (1.1.0): My songs, the pages added to a score, the second file of a song, the band's signs and the pencil are not shown. Nothing of them is lost: they are there again with the next build. On a song with two files 1.1.0 plays the one in front, and can't replace it ("Not saved. Nothing is lost.").
- **A build from before `/invite` answers it with a 404.** Rolling back to one: `npx supabase secrets unset INVITE_PATH --project-ref elvlzpowkohjbhxjasvd` right away, so new invites carry the old address. Those already out open again with the next build, so make it soon.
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

- For this release the previous commit is `b8dcfbee3` (1.1.0), and only `owner-stats`, `delete-account` and `send-email` changed (`delete-account` went out again on Dec 24, for the scores: that one is in `3338b4a37`). Both of before work on the new database: with that `owner-stats` the numbers count each My songs as a band, with that `delete-account` the added pages of a deleted account stay in Storage (empty them by hand).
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
- [x] **The App Store has the app (December 27, 2026): the site says so.** What bandwith.fun says about the Apple app follows `STORE_SWITCHES_GUESS.ios` in `src/lib/storeBanner.ts`, now `true`, with the same value in the inline script of `site/partials/head.html` (`site/test/store-banner-room.test.ts` keeps the two in step). The build leaves the "on its way" sentences (`[data-ios="soon"]`, `site/src/content/store.ts`) out of every page, so the `bw_store_banner` ios switch turns only the banner on and off, never the App Store link on `/get/`.

### Sunset list: when `min_version` is raised past this release

Code that stays only for older builds. Remove it once `min_version` (section 3) is past the release that made it unnecessary, on every platform:

- **A database without 291.** What the new app does when it doesn't find it (`before291` in `src/lib/services/rehearsalSubs.ts`, and the same for a rehearsal's gig in `events.ts` and for to-dos in `eventTasks.ts`) goes in the release after 1.1.0: the database has it for everyone by then.
- **A database without 325-341.** The same for My songs, the pages, the second file and the marks (what the 2.0 app does when a table, a column or a function isn't there; for 340 the second write in `replaceSetlistSongs`, `src/lib/services/songs.ts`) goes in the release after 2.0.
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
