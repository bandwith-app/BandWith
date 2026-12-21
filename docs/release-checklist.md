# Release checklist

How a release goes out: in stages, with a way back at every step.

**Releases are manual.**
- The owner (or the partner) triggers every web deploy, APK publish and TestFlight upload.
- Claude sessions stop at **Candidate ready** below.

**Merge order:** this checklist (#278) merges **after** #273 (kill switches, migration 173) and #277 (crash reports, migration 174). It describes `app_flags`, `client_errors` and the `live_pack` switch, which those two add.

Surfaces:

| Surface | Who gets it | How it updates |
| --- | --- | --- |
| Web app, app.bandwith.fun (Vercel project `bandwith`) | Everyone, at once | On the next page load (no service worker) |
| Product site, bandwith.fun (Vercel project `bandwith-site`) | Everyone | On the next page load |
| Android APK (GitHub releases `android-v*`) | Whoever has the link, or the in-app update | In-app update, from 1.0.3 |
| iOS (TestFlight) | The group the build is added to | TestFlight app |
| Database + edge functions (Supabase `elvlzpowkohjbhxjasvd`) | Every build at once, old ones included | Immediately |

The web app and the database reach everyone at once. That is why they get the most care: old builds must keep working against the new database, and the web app ships last.

## 1 · Candidate ready

- [ ] All PRs for the release are merged on `main`. CI and the e2e suite passed: they are required checks.
- [ ] Emulator check passed on the **exact release commit**:
  ```sh
  scripts/emulator-check.sh                            # on the Mac, or on GitHub (iOS billed):
  gh workflow run emulators.yml -f ref=<release sha> -f ios_runner=xcode-27-xlarge
  scripts/emulator-check.sh --from-cloud <run id>      # once that run is green
  scripts/emulator-check.sh --duo-ok
  ```
  - Either path writes the same marker (`.emulator-check/<sha>.json`). `--from-cloud` refuses a run of another commit than HEAD, a run still going, one with any failed job or flow, or an Android-only run (`maestro/README.md`).
  - The `--duo-ok` run is the sign-off after checking every Duo posture (by hand on the Mac, both paths).
  - `deploy-web.sh` and `release-android.sh --publish` refuse a commit without it.
- [ ] **What is in, from the objects, never from `schema_migrations`.** On prod `supabase_migrations.schema_migrations` stops at 038: everything since was applied by hand without a row, so that table can't tell what is applied or pending. `supabase/checks/release_migrations.sql` decides each migration by an object it creates (table, column, function, policy, index) **and** a marker from the final body of its functions: several files were edited in place, so an object alone only says that some version ran. The markers were checked against every commit of each file on its branch head; the test `scripts/release-checklist.test.ts` checks each one is still in its file once the file is on `main`. A file edited again needs its marker checked again. Read only, as the database owner:
  ```sh
  npx supabase db query --remote --yes -f supabase/checks/release_migrations.sql
  ```
  Write down the answer: a row already `true` is skipped on release day.
- [ ] **PGlite integration run on `main`, green.** A prerequisite: nothing goes to prod until it is green. With every PR of the release merged, one PGlite database loads every migration of the release, in the apply order of section 2 (173, 170 + 198, then step 4), on top of the ones already live, and runs every `supabase/tests/*.pglite.mjs` suite against it, the security suites included (each PR's suite alone only proves its own branch). Then `supabase/checks/release_migrations.sql` shows every row `true` but 177, and `supabase/checks/redefined_functions.sql` every row `ok = true`. Nothing goes to prod until it is green: a red suite is fixed on `main` first, and the run starts again.
  - Where it runs: the CI job **PGlite suites** (`.github/workflows/ci.yml`, `node supabase/tests/pglite-runner/run.mjs`), on every PR and on `main`. `supabase/tests/integration-chain.pglite.mjs` is the release run, on **one** database: every migration of the checkout from `001` in order (but the release's and 177), then `supabase/checks/release-sources.txt` in order (170 and 198 in one transaction, as in step 3), then both check files: every row `true` but 177, every redefinition `ok`. Last, a **combined RLS pass** on that same database: one fixture (admin, member, former member with their chat row kept, outsider, a gig, a quote on hold with its chat) checks the chat guard of 175 and #289 (messages, roster, push recipients, chat list, the RESTRICTIVE policies) and the quote privacy of 178 (event, lineup, chat, hold card). Each suite of a PR checks only its own database, so this is where a later migration undoing an earlier policy shows. Every check must hold after the release, and the ones the release brings must fail on the database right before it. On the way, every earlier code version of each release migration (the `git log` of its file) is applied on a copy of the database as it is right before that migration, and must read as **not** in: a row that an earlier version also satisfies fails the run.
    - What prod has that no migration made (tables and columns made by hand, the 002 variants, 024's FK test that never matched) is in `supabase/tests/fixtures/replay-bridge.sql`, each piece with its reason. Never change a migration to make the replay pass: add the missing piece there.
    - Heads: a migration on `main` is read from `main`; one not merged yet from `origin/<branch>`. Before the merge, main gives the frozen heads: `BW_PGLITE_STRICT=1 BW_RELEASE_HEADS=273=<sha>,281=<sha>,… node supabase/tests/pglite-runner/run.mjs . integration-chain.pglite.mjs`. This is the local release run, and it is **strict** (`BW_PGLITE_STRICT=1`): a release file missing at its head, a `SKIP` or a `PENDING` read fails it. In CI, before everything is merged, the same gaps only warn, never pass silently (or `BW_RELEASE_AT=verified` for the 4th column of `release-sources.txt`). With `BW_CHAIN_PICK=1` it also prints, for each row an earlier version still satisfies, the markers that tell the final version apart (`PICK` lines: add them to `release_migrations.sql`) or says that only an object proof can.
  - Until every migration of `release-sources.txt` is on `main`, a suite that reads one from its branch (`git show origin/<branch>`) only warns when it fails, and a `SKIP` only warns. Once all of them are on `main` the run is strict on its own: a failure, a `SKIP` or a branch read fails it. Green for this box means a **strict** run (the summary line ends in `(strict)`).
  - The CI job must be a **required check** on `main` (branch protection, the owner's setting), with *Typecheck, test, build* and *E2E* (the gate job that is green only when every E2E job passed, or was skipped on purpose for a docs-only or site-only change).
- [ ] **Never `supabase db push`, `supabase migration list` or `supabase migration repair` against prod.** They read `schema_migrations` and would try to apply 039 onwards again.
- [ ] **170 and 198 are not applied on prod yet**: their rows are `false`. 170 is frozen: the file on `main` (#269) is the one that ships, and this release's live pack changes are in `198_live_pack_flags.sql` (#273), which goes in with it. Check prod:
  ```sql
  SELECT to_regclass('public.live_pack_status');  -- NULL: no copy of any version
  ```
  - Prod: it must be `NULL`. If it isn't, stop and ask: never reset or drop anything on prod.
  - A dev or branch database with a copy of 170 (main's, or an earlier #273 one): apply 170 and 198 there as in step 3. Both are idempotent (tables `IF NOT EXISTS`, functions `CREATE OR REPLACE`, triggers dropped first), and `supabase/tests/live_pack.pglite.mjs` applies 198 over the earlier #273 copy. Then both rows are `true`.
  - Don't test the release with `supabase db reset` on a local database: `main`'s files alone don't rebuild prod (tables, columns and types were made by hand; 002 has variants), so a reset stops part way. The replay that works is `supabase/tests/integration-chain.pglite.mjs` with its bridge (above).
- [ ] **172 is already live in prod** (applied before this release): its row is `true` (`songs.vocal_parts` and `setlist_songs.vocal_parts`). It is not applied again.
- [ ] Each new migration was dry-run against prod and rolled back:
  - first strip the migration's own `BEGIN;` / `COMMIT;`, or it commits for real;
  - afterwards, check that its objects are **absent**.
- [ ] List the release's migrations in two groups:
  - **additive**: new tables, columns, functions, GRANTs;
  - **later**: revokes, drops, renames, anything an older build still uses.
- [ ] Each new feature has its kill switch in `app_flags` (see [flags.md](flags.md)). Seeded ON, unless it should start off.
- [ ] Academy and the handbook match the release. Run `node academy/scripts/prerender.mjs --update-lastmod` after text edits.
- [ ] **live_v2 on ⇒ flip the docs switch + regenerate the handbook PDF.** When the release turns `live_v2` on, in the same step set `"live-v2": true` in `academy/content/switches.json` and `SHIPPED['live-v2']` in `src/lib/whatsNew.ts` (a test keeps the two equal), check the older Live articles (`stage-mode` and its neighbours) against the new ones, run the prerender above and rebuild both handbook editions (`docs/handbook/README.md`).
- [ ] **Paid plans on ⇒ flip the docs switch `plans` + regenerate the handbook PDF.** On the launch day of the plans (`docs/plans/paid-plans.md` §0.7 step 3), in one PR set `"plans": true` in `academy/content/switches.json` and the expectation in `src/lib/docsPlans.test.ts` (“is off until the launch”), run the prerender above, deploy the Academy with the site, and rebuild both handbook editions (`docs/handbook/README.md`). Until then the Academy and the PDFs show the app as it is with the plans off.
- [ ] Release worktree (clean checkout of the release commit) has the local-only files copied in:
  - `ios/App/App/GoogleService-Info.plist`;
  - `android/app/google-services.json`;
  - `android/local.properties`.

  Without the plist: no dSYM upload, so iOS crashes are unreadable. Without the json: no push, and no Crashlytics on Android.
- [ ] Before archiving iOS or building the APK, in the release worktree, build the web code and copy it into both apps:
  ```sh
  npx -y pnpm@10.34.9 install --frozen-lockfile
  npx -y pnpm@10.34.9 build          # app + academy/ (vite build alone leaves the apps without /academy/)
  LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npx cap sync ios
  LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npx cap sync android
  ```
  - Without UTF-8, CocoaPods stops with a `unicode_normalize` error.
  - `cap sync ios` rewrites `ios/App/Podfile` to `node_modules/.pnpm/…` paths, and `pod install` then clashes on the Firebase subspecs. Undo it and install from the committed Podfile:
    ```sh
    git checkout ios/App/Podfile ios/App/Podfile.lock
    LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npx cap copy ios
    (cd ios/App && LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 pod install)
    ```
  - Check that `dist/academy/index.html` exists, then archive or build.

## 2 · Release-day order

Do it in this order, so every build in use keeps working at every step:

1. **Edge functions, before the migrations**
   - The new migrations' triggers and cron jobs call the functions (pushes, emails), so the new function code must already be there when they start.
   - A function that needs a table or column from this release must cope with it missing for those few minutes, or deploy that one right after its migration.
   - Deploy from a **clean worktree** on the release commit, only the functions that changed:
     ```sh
     supabase functions deploy <name> --no-verify-jwt --project-ref elvlzpowkohjbhxjasvd
     ```
   - Then check the function's logs in the Supabase dashboard for the first calls.
   - This release: `deputy-calendar` and `member-calendar` (#285) go here, before 182. Proof: `npx supabase functions list --project-ref elvlzpowkohjbhxjasvd` shows both with today's update time while 182's row is still `false` in `supabase/checks/release_migrations.sql`. (The new functions work on the feed from before 182; 182 needs them in first.)
   - **Not here**: `delete-account` and `send-push`, nor the other functions that import `_shared/auth.ts` (`send-email`, `invite-member`, `places`, `setup-invite-rls`) or the new `quote-pdf`. They wait for their migration (step 2, "Functions that wait for their migration").
2. **Additive migrations**
   - Migrations run as the **database owner** (`postgres`), not the service role: from `~/Developer/BandWith-main` with `npx supabase db query --remote --yes -f <file>` (BEGIN/COMMIT kept), or pasted in the dashboard's SQL editor.
   - One at a time, **kill switches first**, then in number order. For the live release:
     1. `173_app_flags`;
     2. turn the live pack **off**, before 170 starts its invites:
        ```sql
        UPDATE public.app_flags SET enabled = false, updated_at = now() WHERE key = 'live_pack';
        ```
     3. `170_live_pack` and `198_live_pack_flags`, in **one transaction**: 170 (frozen) doesn't read the switch, 198 makes it. Apart, an event changed in between would send invites with the switch off. Each file has its own `BEGIN;`/`COMMIT;`; drop them and wrap the pair once:
        ```bash
        { echo 'BEGIN;'; sed '/^BEGIN;$/d; /^COMMIT;$/d' supabase/migrations/170_live_pack.sql supabase/migrations/198_live_pack_flags.sql; echo 'COMMIT;'; } > /tmp/170_198.sql
        ```
        Apply `/tmp/170_198.sql` (for the dry run, end it with `ROLLBACK;` instead: the `sed` has already taken out both files' own `COMMIT;`, which would otherwise make the dry run real; check afterwards that `live_pack_status` is still absent). After it, the rows of 170 and 198 are both `true`;
     4. then, one at a time and in this order: 171, 174, 194, 184, 175, 176, 178, 180, 192, 193, 181, 182, 183, 185, 186, 187, 188, 189, 190, 191, 195, 196, 197, 199, 200, 201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 213, 215, 221, 217, 218, 219, 223, 229, 240, 242, 231, 232, 233, 235, 241, 243, 244, 245, 246, 247, 248, 250, 253, 254, 255, 257, 258, 252, 256, 262, 259, 260, 261, 263, 264, 265, 266, 267, 268, 269, 270, 271, 273, 293, 280, 281, 292.
        - The order keeps every line of "Constraints" (below). 194 and 184 come before 175 so that `send-push` goes out once, right after 175, with both already in. There is no 179.
        - 190 and 191 must be in before any new app build ships (stage 1).
        - All of them are additive.
        - **The sub emails (292)**: last in the list above and **not applied with the others**. In stage 3, in one sitting and in this order: 292, 291, 298 (with 301), then right away the **web app** (it has the "Stop these emails" page every one of those emails links to), then `send-email` again, once for all of them. (293 goes with the others: 292 uses its push when it is there.) Before 292 nothing queues such an email, so the earlier `send-email` deploys (after 187 and after 245) send none. After it, don't leave the sitting half done: an email sent before the web app is out links to a page that isn't there yet, and one nobody can send expires after 24 hours (the admins then get "We couldn't email ...").
     - **Functions that wait for their migration**: deploy each in the same session, right after its migration, before the next one. Each from a **clean worktree** on the release commit, with `--no-verify-jwt`, and each proven with `npx supabase functions list --project-ref elvlzpowkohjbhxjasvd` (today's update time).
       - right after 175: deploy `send-push`, `invite-member`, `places` and `setup-invite-rls`: every function that imports `_shared/auth.ts`, except `delete-account` (after 180), `quote-pdf` (after 176) and `send-email` (after 187). Find them again on the release commit with `grep -l "_shared/auth" supabase/functions/*/index.ts`.
         - Why right after: 175 keeps the `chat_participants` rows of people who left the band or the lineup. The deployed `auth.ts` reads that roster directly, so until the redeploy an ex-member still gets chat pushes. The release's `auth.ts` (#281) asks 175's `bw_chat_recipient_ids` and sends to nobody without it, so it can't go before 175 either.
         - The rule: `send-push` goes out **right after 175**, and only with **194 and 184 already in**: 175 (its recipients rule, above), 194 (the chat notice claim, so a deleted message's text never reaches a lock screen) and 184 (the stamped push tokens). It is deployed once, here.
         - Proof: the rows of **194, 184 and 175** are all `true` before the deploy (`supabase/checks/release_migrations.sql`: 194 by `bw_write_chat_notices` and the markers of its final body, 184 by `push_tokens.uid_gated` and `bw_register_push_token_stamped`, 175 by its markers and `messages_delete_guard`), then the functions list shows all four with today's update time. With 194 and 184 in, `send-push` runs neither fallback. Those fallbacks (no 194, no 184) are an emergency net only, never the plan: on the no-194 path a deleted message's text could reach a lock screen.
         - Check: in a test band, someone who has left (`band_members.is_active = false`, or removed from the gig's lineup) and still has a device registered. Send a message in that band's chat (or that gig's chat). The push to the ex-member must not reach them: no alert on their device, `SELECT public.bw_chat_recipient_ids('<chat>', '<sender>')` doesn't list them, and they have no new `notifications` row for the message. The current members still get it.
       - right after 187: deploy `send-email`. The release's `send-email` reads `quote_links.recipient_email` (183) and `balance_version` (185), so it can't go before 187 (the last of the quote link steps). Until then the deployed one keeps working: it doesn't read the chat roster, so 175 doesn't touch it. Proof: 187's row is `true` before the deploy, then the functions list shows `send-email` with today's update time. The sub emails (292) need one more `send-email` deploy, in stage 3, after the web app.
       - right after 176: deploy `quote-pdf` (new). It reads the PDF path through 176's `bw_quote_link_pdf_path`. Proof: 176's row is `true` before the deploy; nothing calls it until the web app ships in stage 3.
       - right after 180: first check `SELECT jobname, schedule FROM cron.job WHERE jobname = 'bw-finish-account-deletions';` returns one row (`*/5 * * * *`). Then, from a clean worktree on the release commit, `npx supabase functions deploy delete-account --no-verify-jwt --project-ref elvlzpowkohjbhxjasvd`. Proof: 180's row is `true` before the deploy, and the functions list shows `delete-account` with today's update time. Before 180 it answers 503 (fails safe, but no one can delete their account), so don't deploy it earlier.
     - **Not 172**: already live (section 1).
     - **Not 177** (quotes bucket private): not in this release. Builds in the field share the PDF's public storage URL by WhatsApp, email and copied text, and links already sent to clients would stop opening. It waits in the sunset list (section 6) for `min_version`.
   - 198 reads the switch (no table or no row means on), so 198 before 173 fails safe; it just leaves no way to stop the invites until 173 is in. 198 refuses to run without 170 (`55000`).
   - After each, run its test from `supabase/tests/` (they roll back), or a quick `SELECT` on what it added.
   - **Before each**, its row in `supabase/checks/release_migrations.sql` is `false`; **after it**, `true`. Run the file again after every one: that is the record of what is in (no `schema_migrations` row is added: the table is incomplete before 039 and nothing reads it).
   - **After the last one** (197): run `supabase/checks/redefined_functions.sql` (read only, as the database owner). It lists each function that more than one of the release's migrations defines, with the migration whose body must be live (the last in this order), and needs every row `ok = true`. A `false` row means an earlier body is live: stop, and apply that function's definition from the final migration's file again. **Except** the rows of the sub emails (292, stage 3): `bw_deputy_request_reply`, `bw_trg_deputy_deleted_free_spots` and `bw_deputy_request_open` stay `false` until stage 3. Don't apply their functions alone: they call others of 292.
   - 174 schedules one pg_cron job, `bw-prune-client-errors` (hourly, minute 7). Check it shows in `cron.job`.
   - **live_pack stays off until stage 3**, when the new builds reach everyone (see there). While it is off, nobody gets invites or new packs. The trade-off for stages 1 and 2: `app_flags` is global, there is no per-band switch for it. To try the live pack on two phones, the owner turns it on for a short test window and off again after; every band with automatic packs gets invites during that window. A per-band switch would need a follow-up change.
3. **Builds for stage 1**
   - TestFlight: archive and upload from the Xcode Organizer (the CLI can't use the Xcode account).
   - APK: publish as a prerelease (below).
4. **Stages 1 → 2 → 3**: see the next section. The **web app ships in stage 3**, because it has no stages of its own.
   - Exception: a web-only fix for a live bug can go out the same day, once the migrations it needs are in.
5. **"Later" migrations** (revokes, drops) only after **every** build that used the old thing has updated. Raise `min_version` first (section 4) so stragglers are asked to update. Example: 119 waited for every build, TestFlight included. The code that waits for the same moment is in the **sunset list** (section 6).

### Constraints

The orders the release depends on. The apply step (step 2, item 4) keeps all of them; `scripts/release-checklist.test.ts` fails when it doesn't, and the headers of `supabase/checks/release_migrations.sql` and `supabase/checks/redefined_functions.sql` repeat the hard ones. **hard**: the later migration raises without the earlier one, so the wrong order stops at that migration instead of leaving a wrong body.

- **170 → 198**, **hard** (198 raises without 170; the two go in one transaction, step 3)
- **170 → 171**, **hard** (171 puts the `bw_live_pack_song` trigger on 170's function)
- **178 → 182**, **hard** (182 uses 178's `bw_event_deputy_hidden`)
- **175 → 193**, **hard** (193 uses 175's `bw_chat_scope_ok_for` and `bw_chats_immutable_keys`)
- **175 → 181**, **hard** (181 raises without 175's final body, marker `bw:175-r4`)
- **193 → 181**, **hard** (181 raises without 193's `bw_open_group_chat`)
- **183 → 187**, **hard** (187 raises without 183's quote page fixes)
- **185 → 187**, **hard** (187 raises without 185's quote money fixes)
- **175 → 192**, **hard** (192 raises without 175's `bw_chat_scope_ok_for`)
- **194 → 192**, **hard** (192 raises without 194's `bw_write_chat_notices`)
- **171 → 201**, **hard** (201 re-creates 171's `bw_live_pack_song` trigger, which reads 171's columns: it raises without them)
- **201 → 202**, **hard** (202 re-creates the `bw_live_pack_song` trigger with 201's `first_downbeat_ms` and `start_cue` in it: it raises without them)
- **202 → 203**, **hard** (203 re-creates the `bw_live_pack_song` trigger with 202's `arrangement` in it: it raises without it)
- **203 → 215**, **hard** (215 re-creates the `bw_live_pack_song` trigger with 203's `tempo_map` in it: it raises without it. 214 is not on this list: a copy fix, already live)
- **205 → 206**, **hard** (206 re-creates `bw_rider_view` returning 205's `input_details`: it raises without it)
- **178 → 207**, **hard** (207's `bw_event_member_payouts` calls 178's `bw_event_quote_hidden`: it raises without it)
- **207 → 221**, **hard** (221 widens 207's `paid_method` check and its trigger follows 207's payout columns: it stops without them)
- **183 → 217**, **hard** (217's `bw_client_sends` is plain SQL that reads 183's `quote_link_retired`: it raises without it; 217 also re-creates 183's `bw_quote_link_mark_sent` and `bw_plan_count`)
- **178 → 223** and **221 → 223**, **hard** (223 re-creates 178's `bw_member_stats` as plain SQL that calls 178's `bw_event_quote_private` and reads 221's `payout_receipts`: it raises without either; `redefined_functions.sql` checks 223's is the live one)
- **221 → 231**, **hard** (231 re-creates 221's `bw_event_payout_prefs` as plain SQL over 221's `member_payout_prefs`: it raises without it; `redefined_functions.sql` checks 231's is the live one). 231 also needs the owner's OK before it goes in (RLS change, privacy review 12-13 P3/P6): current members stop reading a former member's e-mail and phone, and the reverse; app builds before it name former members through the profiles read, so after 231 they show "Unknown musician" on past gigs until the new build
- **232 after `invite-member`**, soft (no raise: deploy the `invite-member` edge function, which sends "Send again" by invitation id and refuses a masked address, before 232 masks the addresses in the Invited list). 232 also needs the owner's OK before it goes in (RLS and grant change, privacy review 12-13 P13/P1): the Invited list shows people who already have an account by name and masked address; nobody can write their own membership row from an invitation any more
- **178 → 233**, **hard**, and **182 → 233**, **210 → 233**, soft (233's `event_members_update_own` policy calls 178's `bw_event_quote_hidden`: it raises without it; 233 also re-creates 178's `bw_member_calendar_feed`, 182's `bw_member_calendar_event` and 210's `bw_event_rider_answer`, and applied before them their bodies would replace 233's; `redefined_functions.sql` checks 233's are the live ones). 233 also needs the owner's OK before it goes in (RLS and grant changes, privacy review 12-13 lows): nothing changes in the app; hand-made API calls lose a few doors (removing others from a lineup, editing a lineup row after leaving the band, a contract on another band's gig, a private quote's rider answer, the membership helpers for signed-out callers)
- **173 → 229**, **hard** (229 adds two rows to 173's `app_flags` and `bw_store_banner` is plain SQL over it: it raises without it). 229 also needs the owner's OK before it goes in (`bw_store_banner` is granted to `anon`); both switches stay off until the owner flips them (`docs/plans/apk-to-play.md`, "Smart banner")
- **240** (payments review 12-13: a Paddle plan from the price paid, a Paddle customer bound to one payer) builds on 224 and 225, both live, so no order inside this list. It needs the **owner's OK** before it goes in (billing), and `paddle-webhook` and `paddle-portal` are deployed right after it (the new webhook sends the price id 240 reads; before 240, the live `bw_billing_apply` would refuse its events as `unknown_sku`, and the old webhook's events are refused by 240 as `unknown_price`: deploy both in the same session)
- **217 → 242**, soft (no raise: 242 re-creates 217's `bw_trg_plan_contracts` and `bw_quote_link_mark_sent` with the band's lock around the plan guard, keeping 217's lines; applied before 217, 217's bodies would replace them. `redefined_functions.sql` checks 242's are the live ones). 242 (payments review 12-13: the client-event limit is checked before a contract goes out, a contract keeps its first send date, two sends at once can't both pass) needs the **owner's OK** before it goes in (a rule change, and `bw_contract_send_check` is granted to `authenticated`); no function deploy: builds without the check go on working and new builds treat a server without it as "go"
- **198 → 235**, **hard** (235 marks 198's `live_pack_status.partial`: its guard raises without it). 235 goes in with the release, not before: the apps' half (`src/lib/livePackStatus.ts` reports again when the server marked its copy) ships in the same builds, and an older app could otherwise stay "not ready" after a setlist change that was undone
- **240 → 241**, soft on apply, required in effect (241 re-creates 240's `bw_billing_apply`, keeping 240's line, and calls 240's `bw_billing_sku_for_price`: without 240 every Paddle event would fail; applied before 240, 240's body would replace 241's. `redefined_functions.sql` checks 241's is the live one). 241 (payments review 12-13: a paid band past its subscription's end reads Free, a daily job `bw-billing-reconcile` ends those accounts and records a `RECONCILE_ENDED` row, a deleted payer's subscription still takes its ending event) needs the **owner's OK** before it goes in (billing); `delete-account` is deployed after it (it cancels a deleted payer's Paddle subscriptions at the period's end)
- **241 → 243**, soft (no raise: 243 re-creates 241's `bw_billing_apply`, keeping 240's and 241's lines; applied before 241, 241's body would replace 243's. `redefined_functions.sql` checks 243's is the live one). 243 (payments review 12-13: a store TRANSFER takes the account it moved from, a Pro subscription moves with its new payer to their band, a cancellation or a scheduled pause never changes the status) needs the **owner's OK** before it goes in (billing); `revenuecat-webhook` is deployed right after it (it sends `transfer_from` and `keep_status`; before 243 the live writer ignores both, as today)
- **243 → 244** and **241 → 244**, soft (no raise: 244 re-creates 243's `bw_billing_apply` and 241's `bw_billing_reconcile`, keeping their lines, and calls 241's `bw_billing_account_over`; applied before them, their bodies would replace 244's. `redefined_functions.sql` checks 244's are the live ones). 244 (payments review 12-13: Bandleader is not offered over a running web/Play Pro nor when it covers no band, Pro is not offered over BandWith's offer, a subscription that could not take its band waits and takes it later, a full refund ends the plan) needs the **owner's OK** before it goes in (billing); `paddle-webhook` and `paddle-portal` are deployed right after it (full refunds as `refund`, the caller's waiting or Bandleader account in the portal), and the Paddle notification destination must include `adjustment.created` and `adjustment.updated`
- **187 → 245**, **hard** (245 adds a six-argument `bw_quote_link_respond` with the client's option, `p_option`, from 187's body, and keeps 187's five-argument one as its wrapper: its guard raises without 187; `redefined_functions.sql` checks both bodies are 245's). Additive (point 8, "choice = acceptance"): `send-email` (the `quote_final` email) is deployed right after it, and the web deploy comes after it (the page sends `p_option` only on a quote with options). The sub emails (292) need one more `send-email` deploy, in stage 3, after the web app.
- **178 → 246**, **hard** (246's guard raises without 178's `bw_date_hold_people`, `bw_date_hold_details`, `bw_date_hold_today`, and without `bw_quote_gig_id`, live since 168). 246 (quote list 12-15, point 2: a quote accepted, on the link page or in the app, tells the members with a pushed "Date confirmed" notice and leaves a card on Home until Got it; admins get "create the gig") is additive: one table, new functions, one trigger; it was applied on its own once merged, so on a database that already has it the check reads `true` and nothing is run again
- **247**, no dependency: two nullable columns on `events` (`estimated_guests`, `performance_minutes`, each checked ≥ 0) and their column `GRANT SELECT` (081 moved events to column grants). Additive; the app that reads them (`EVENT_PUBLIC_COLUMNS`) must not ship before it. It was applied on its own once merged, so on a database that already has it the check reads `true` and nothing is run again
- **178 → 248**, **hard** (248 re-creates 178's `bw_band_free_slots`, keeping its `bw_date_hold_live` rule, and its body calls `bw_date_hold_live` and `bw_event_is_quote`: without 178 the function can't be created; applied before 178, 178's body would replace 248's. `redefined_functions.sql` checks 248's is the live one). 248 (owner L2 12-15: members mark the days they can't make; a marked day counts busy all day in the band's free counts) adds one table (`member_busy_days`, own rows written, band-mates read) and replaces `bw_band_free_slots`: it needs the **owner's OK** before it goes in
- **250**, on its own (needs only what is live: `bands`, `bw_is_band_admin`, `bw_is_band_member`, `bw_active_band_member_ids`, `bw_i18n_short_date`, `bw_i18n_amount`). 250 (gig residencies 12-15: every night of a residency is a real gig of a `gig_series`, made in one call and capped at 104 nights; the night fee and each musician's fee stay with the admins; "all upcoming nights", a member's single answer, end early and extend; one notice per person, never per night) is additive: three tables (one private, for the marks of its bulk changes), `events.series_id`, new functions, one new trigger on `notifications` that only acts inside its own RPCs; it was applied on its own once merged, so on a database that already has it the check reads `true` and nothing is run again
- **233 → 253** and **182 → 253**, soft (no raise: 253 re-creates 233's `bw_deputy_request_reply`, keeping 233's lock-then-read lines, and its `bw_deputy_request_extras` calls 182's `bw_deputy_request_view`, left as it is; applied before 233, 233's body would replace 253's and two subs could both be booked. `redefined_functions.sql` checks 253's is the live one). 253 (audit 12-15 D-13 D-16 D-17: the first sub to say yes is booked, the others read "Already covered"; the booked sub sees that gig's setlist; the gig's lineup sees who covers whom) is additive: one column, one trigger, new functions, the reply re-created; it was applied on its own once merged, so on a database that already has it the check reads `true` and nothing is run again
- **221 → 254**, **hard** (254's guard raises without 221's `payout_receipts` and 161's `bw_plan_guard`, live since 161). 254 (UX audit 12-15, D-3 D-4 D-9 E-1: who sent a payout, a member's "I haven't received this" telling the admins, the member told when a payout is sent, an admin handing the band over on a plan with one admin) is additive apart from 161's `bw_trg_plan_admins`, re-created with its body as live plus the hand-over check, which honors only a `band_admin_handover_marks` row of the current transaction written by `bw_hand_over_admin` (no client can write it or forge it with a session setting; `redefined_functions.sql` checks 254's is the live one); it was applied on its own once merged, so on a database that already has it the check reads `true` and nothing is run again
- **255**, no order (it needs only `bw_my_band_ids` and `bw_is_band_admin`, live long before the release). 255 (audit 12-15 D-20: the band's shared files, members read, admins write, subs none) is additive: one table, one trigger, one private bucket and its policies; it was applied on its own once merged, so on a database that already has it the check reads `true` and nothing is run again
- **257**, no order (it needs only 219's `events.stage_manager_user_id` and `bw_i18n_short_date`, live long before the release). 257 (audit 12-15 C-5: the member named stage manager gets an inbox line and its push) is additive: one function, one trigger; applied on its own once merged, so on a database that already has it the check reads `true` and nothing is run again
- **178 → 258**, **250 → 258** and **182 → 258**, **hard** (258's guard raises without 178's `bw_event_is_quote`, 250's `bw_series_lang`, `bw_series_date`, `gig_series_bulk_marks`, `events.series_id`, and 182's `bw_calendar_next_occurrence` / `events.parent_event_id`). 258 (owner 12-16: a band event's new day or start time puts its members' yes / maybe back to pending and asks them again; who declined is only told; rehearsals too: a one-off, a whole series, “Only this date”) is additive: new functions and three triggers, from now on only (no backfill); on a database that already has it the check reads `true` and nothing is run again
- **262**, no order (it re-creates 090's live trigger `bw_notifications_server_text` with the same function, 195's `bw_trg_server_notification_text`; it only reads `data.kind`, so it is right before and after 254). 262 (Codex audit 12-17, 01-db-fns #7: a reader of another language got 254's payout notices rewritten as "your fee changed … 0,00 (before 0,00)" and the lineup's "the band recorded a payment") leaves `payout_sent` and `payout_received` out of the translator: 254 writes them in the recipient's language already. No function body, table, column, grant or row changes.
- **175 → 252**, **hard** (252's guard raises without 175's `bw_chat_scope_ok_for`). 252 (UX audit 12-15 B-2: an old build's "Delete chat" erased the other person's side of a DM for both) re-creates the live `bw_delete_chat_history` (175's) so it only sets the caller's `cleared_at` and deletes no message (`redefined_functions.sql` checks 252's is the live one). Same name, arguments, grants and refusals; old builds read only the error, so they keep working. Applied on prod 12-15 ahead of the merge with the **owner's OK** (it stops live data loss); on a database that already has it the check reads `true` and nothing is run again
- **256** has no order inside this list (it builds on objects live long before the release: band invitations, the notification triggers, the sign-up cap). 256 (UX audit 12-15: E-14 an invite opened with another email makes a join request an admin approves, E-19 open sign-up, B-13 a declined invite's French and Portuguese title) drops the `bw_beta_gate` trigger on `auth.users` (owner OK 12-15, "Sì, toglilo"; `beta_capacity` and its functions stay for `bw_band_nudge_sweep`) and adds `band_join_requests` with two functions granted to `authenticated` (owner OK 12-15, "Ok di un admin"). Applied once merged; no function deploy
- **250 → 259**, **257 → 259**, **258 → 259** and **216 → 259**, **hard** (259 re-creates 258's `bw_trg_event_reask` and `bw_trg_event_reask_moved`, 257's `bw_trg_stage_manager_notify` and 250's `bw_series_add_nights` and `bw_series_invite`; applied before them, their files would put the old bodies back, and without 216's `bw_band_time_zone` the triggers raise). 259 (pre-release audit 12-17: “today” is the band's, not UTC's, so an evening change to tonight's gig asks the lineup again and tells its new stage manager; a residency's new nights and their invite only for who is still in the band) is logic only: five functions with their bodies as live and one line changed each, no table, trigger or grant changes; `redefined_functions.sql` checks 259's are the live ones
- **250 → 260**, **hard** (260's guard raises without 250's `gig_series`, `bw_series_add_nights` and `bw_series_invite`). 260 (pre-release audit 12-17: a residency whose answer was lost on the way back was made a second time by the next tap, and “extend by 4” sent twice added 8 nights) adds the private table `gig_series_requests` (RLS on, no policy, no grant) and an optional last parameter `p_request_id` to `bw_create_gig_series` and `bw_extend_gig_series`: a request id already done by the caller returns the stored answer and changes nothing. The two old signatures are dropped and the new ones created in the same transaction, with 250's grants (signed-in users only); a call with the old arguments resolves to the new function, so builds without the request id keep working, and a web build with it works before 260 too (it sends the call again without the id). **Never apply 250 again after 260**: its file would add the three-argument signatures back next to the new ones (`redefined_functions.sql` reads every overload and shows it; fix by dropping the two old signatures). No order against 259 (other functions). On a database that already has it the check reads `true` and nothing is run again
- **221 → 261**, **245 → 261**, **248 → 261** and **254 → 261**, **hard** (261's guard raises without 221's `bw_close_unconfirmed_payout`, 245's six-argument `bw_quote_link_respond`, 248's `member_busy_days` and 254's `payout_notes`; 168's `bw_quote_confirm_gig` is live since before the release). 261 (Codex audit 12-17, owner OK 12-17 for logic-only fixes of confirmed audit bugs) changes four function bodies, with the same signatures and no grant, table, column or data change, and adds one trigger (owner OK 12-17 through the hub: `bw_event_band_currency`, BEFORE INSERT on `events`: a band event still on the column's EUR default takes its band's `pricing_currency`; from now on only, no existing row, no default changed; the 5 EUR events of USD bands already on prod are corrected by the hub by hand right after 261 is applied, not by the migration): the date on hold is confirmed at the accepted quote's price (168's confirm), a payout flagged as not arrived can't be closed as paid (221's close, `BW223`), the option the client accepts must be the stored one and not below the quote's extras (245's respond: `stale`, `BWQ02`), and a day marked busy counts from its midnight for the night before (248's free slots). It goes last: applied before 245 or 248, their bodies would replace its own (`redefined_functions.sql` checks 261's are the live ones). On a database that already has it the check reads `true` and nothing is run again
- **216 → 263**, **221 → 263**, **250 → 263**, **254 → 263**, **260 → 263** and **261 → 263**, **hard** (263's guard raises without 216's `bw_band_time_zone`, 221's `payout_receipts`, 250's `bw_series_notify`, 254's `payout_notes`, 260's `gig_series_requests` and four-argument `bw_extend_gig_series`, and 261's `bw_trg_event_band_currency`; it also raises if a night is already linked to another band's residency: prod has no residency, so it can't). 263 (Codex delta review 12-17: H1 H2 H3 H9 H10 M3, and its re-review) re-creates 250's `bw_series_notify`, `bw_update_gig_series`, `bw_answer_gig_series` and `bw_end_gig_series`, 260's `bw_extend_gig_series` and 261's `bw_trg_event_band_currency` with the same signatures and grants (keeping 250's, 260's and 261's marker lines), adds `bw_answer_gig_series_invite`, `bw_end_gig_series_preview`, `bw_gig_series_defaults` and `bw_extend_gig_series_from` (granted to `authenticated`), private helpers and the trigger `bw_event_series_band` on `events`, and drops the EUR default of `events.currency` (no row changed): settled (paid, received or flagged as not received), played and past nights are never edited or cancelled by a residency's bulk change or end early, decided on locked rows; end early and edit all do only the plan the admin confirmed (`plan_key`; end early's covers each night's date and decision; its two-argument signature is dropped for `bw_end_gig_series(uuid, date, text)`, granted to `authenticated` as 250's was: **never apply 250 again after 263**, its file would add the old signature back) and names the nights it keeps without saying why; "off the lineup" names the nights and those still played; a fee notice only for rows whose fee changed (amounts to the cent); edit all's plan covers the series' defaults, and the editor loads them with their key in one snapshot and carries that key, which edit all requires (another admin's save since refuses it); an extension confirms the first night it showed (`bw_extend_gig_series_from`), checked by `bw_extend_gig_series` on the very dates it adds; edit all's plan covers what changes on each night (time, venue fee, lineup, a member's row) and the changes asked for (amounts, people; no lineup and an empty one differ), a change needs its count's key and locks every night of the series first; a fee in any numeric form is rounded to the cent; an invite's answer and an extension count from the band's today; nights sharing a date are named with their time, their venue when the time is shared too, and their title when the venue is shared too (end early, "off the lineup"); end early's plan covers each night's venue and title; a night's series is its own band's; an invite's answer changes and announces only its nights, and an invite with no night left is refused; former members get no residency notice; a currency the app names is kept. Apply it before the web build that calls `bw_answer_gig_series_invite` and `bw_end_gig_series_preview` (the inbox's residency answer, the end early sheet). It goes last; `redefined_functions.sql` checks 263's are the live ones. On a database that already has it the check reads `true` and nothing is run again
- **253 → 264**, **254 → 264**, **255 → 264**, **256 → 264**, **261 → 264** and **262 → 264**, **hard** (264's guard raises without 253's `bw_event_booked_subs`, 254's `bw_flag_payout` and `bw_payout_note_amount`, 255's `band_files` and its storage policy `bw_band_files_member_select`, 256's `band_join_requests`, 261's six-argument `bw_quote_link_respond` with its stored-option check and 262's trigger `bw_notifications_server_text`; also 168's `bw_quote_confirm_gig` and 071's `bw_can_manage_event`, both live). **264 goes before the web build that calls `bw_event_confirm_as_gig` and `bw_event_unconfirm_gig`** (Event Detail's "Confirm as Gig" and its Undo). 264 (Codex delta review 12-17: B1, B2, H4, H5, H6, M1, M2) re-creates five function bodies with the same signatures (261's two respond functions: an option with no price is refused, `BWQ02`, and one priced with tax or a deposit the quote no longer has answers `stale`; 253's booked subs: the lineup branch needs an active member; 254's three payout notices: the gig's currency through the new `bw_payout_note_money`, no grant), re-creates 073's read policy `notifications_select_own` (owner OK needed: a policy change; `payout_flagged`, `payout_received` and `join_request` notices only for a current admin of their band, no row deleted), re-creates 255's storage read policy `bw_band_files_member_select` (owner OK needed too: a member reads a `band-files` object only while its `band_files` row exists, the band's admins every object of their band) with a new index `band_files_ref_idx` and 262's trigger `bw_notifications_server_text` with residency summaries (`data.series_summary`) left out of the translator. Rev 2 (Codex's second pass, owner OK needed for the last three): the respond also refuses (`stale`, nothing kept) a page published before 261 whose option's total or deposit differ from the stored option's, and keeps the deposit percentage to two decimals; **`quotes.vat_rate` becomes `numeric(6,3)`** (8.875% kept as it is; a widening, no row changes value); **`notifications`: signed-in users may UPDATE only `read` and `read_at`** (the table-wide UPDATE grant revoked; rewriting `data`, `band_id`, `type` or `user_id` of an own row made a hidden admin notice readable again); new **`bw_event_confirm_as_gig(uuid)`** for signed-in users (Event Detail's "Confirm as Gig" in one step: the date's quotes locked first, an accepted one confirmed through `bw_quote_confirm_gig` at its accepted total and currency, only a date on hold confirmed); new trigger **`band_invitations_join_requests_follow`** with `bw_trg_join_requests_follow_invite` (no grant: an invitation that stops being pending expires or cancels its pending join requests and marks the admins' cards read; no existing row is changed, production had none stranded on 12-17). Round 3 (Codex's third pass): the respond also refuses (`stale`) a page whose option's subtotal, discount, net, tax or currency differ from the stored option's; **`quotes.deposit_percentage` keeps two decimals** (widened to `numeric(5,2)` only where it is still an integer; production already has `numeric(5,2)`, so nothing changes there); `bw_event_confirm_as_gig` refuses (`BWQ10`, nothing changed) while the client can still choose an option on an open link; 256's **`bw_decide_join_request`** is re-created (same signature and grant: the invitation is locked before the request, the order the new trigger uses, so the two can't deadlock; an invitation that ended or ran out ends the request and answers `expired` / `cancelled` instead of raising, which had rolled those writes back); the same trigger function also follows a renewed invitation's expiry and, as the new trigger **`band_invitations_join_requests_gone`** (BEFORE DELETE), marks the admins' cards read when `bw_cancel_invitation` deletes the invitation. Round 4: the respond also compares the deposit's rate, and refuses (`BWQ01`, "This date is no longer available" on the client's page, nothing kept) a choice that would change the fee or currency of a date already confirmed or played; the follow trigger now also watches `role` and `expiry_notified_at`: an invitation sent again after it ran out, or with another role, ends its pending requests (never approved into the new role), the sweep's one renewal keeps them a week more, and the sweep's "expired" notice expires them. Codex loop r3: a choosable option needs its page's `src` (no open link in production had choices on 12-17), compared at the precision the quote keeps; a booked gig with no fee or currency also refuses a later choice; `bw_event_confirm_as_gig` answers `changed` (no Undo when it did nothing) and no longer waits for an offer past its "valid until"; the decision on a run-out invitation ends the request but leaves the invitation to the sweep (its one renewal); and 230's **`bw_email_invite_sweep`** (live) is re-created (**230 → 264**, hard: the guard needs it): every invitation still run out after its renewal and its "expired" email keeps no join request waiting, inviter or not. Run-4 (Codex's targeted round): the respond also refuses (`stale`, nothing kept) a page listing options without choices whose total, deposit or currency are no longer the quote's, and an option priced at another tax or deposit rate than the quote's own (its acceptance would have dropped the band's deposit); new **`bw_event_unconfirm_gig(uuid)`** for signed-in users (owner OK needed: a new grant; the Undo after "Confirm as Gig" in one step, only while the date is still the confirmed gig, and a quote the client accepted on their page stays accepted). Codex r7 (last targeted round): a page with options but no choices is also compared on subtotal, discount, net, tax and deposit rate (Codex r8: and the tax rate; a taxed one made without its rate goes out again first), and refused (`BWQ01`) on a date already booked at other terms (Codex r8: every acceptance without a choice, one offer included, when the booked date's recorded fee or currency is not the page's); `bw_event_confirm_as_gig` returns an undo record and the toast's Undo (`bw_event_unconfirm_gig(uuid, jsonb)`, same grant) undoes only that confirm (the date unchanged since) and restores the quote statuses it recorded (Codex r8: nothing at all when any of the date's quotes was answered or changed since that confirm, a later phone acceptance included); new **`bw_quote_balance_publish_checked(uuid, jsonb, jsonb)`** for signed-in users (owner OK needed: a new grant; 185's `bw_quote_balance_publish` is kept as it is and called by it) publishes Final balance only on the link, balance and paid state its sheet read (`BW_QUOTE_CHANGED` otherwise). Codex r8: it is `bw_quote_balance_publish_checked(uuid, jsonb, jsonb, jsonb)`, works the balance out again under the quote's, link's and gig's locks (agreed total or gig fee, the deposit as the gig has it received, the other payments typed) and publishes only that amount, records the send in the same transaction through 185's `bw_quote_balance_mark_sent` (Copy as pending, put back by `bw_quote_balance_send_failed` when the clipboard refuses), and returns the link's token for the message. Codex r9: the gig's fee is the total only when the sheet picked it (`basis` in the expectation), the deposit must be the gig's to the cent; every acceptance without a choice, one offer included, is compared with the stored quote (and its effective tax rate when the page carries it, which the app now publishes as `vatRate`) and refused on a booked date with another or no fee or currency. Codex r10: a page with no numeric total, or a taxed quote's page with no rate (pages from earlier builds; on 12-18 the two open links, both test bands), answers `stale` and is shared again before a yes. The app rounds an option's rates as stored and computes its amounts from them (PDF, client page, saved quote), puts an option's money terms in the content key, and Final balance makes its link only where none exists (version 0). No row is deleted. It goes after them: applied before, their files would put the old bodies and the old WHEN back (`redefined_functions.sql` checks 264's bodies are the live ones). On a database that already has it the check reads `true` and nothing is run again
- **178 → 265**, **182 → 265**, **216 → 265**, **250 → 265** and **258 → 265**, **hard** (265's guard raises without 178's `bw_event_quote_hidden`, 182's `bw_calendar_next_occurrence` / `bw_calendar_is_occurrence`, 216's `bw_band_time_zone`, 250's `bw_series_lang`, `bw_series_date`, `gig_series_bulk_marks`, `events.series_id`, and 258's `bw_reask_skips`). 265 (Codex delta 12-17 H12, M4, M5 and Codex rev2 of #703: an answer to an event is written only for the day and start time the member saw — for a repeating rehearsal, a day that is still one of its dates, the first included — and only on the row they answered (not on a new invitation after they were removed and invited again); an answer kept on a phone with no signal is written only over the row as that phone read it, or over that phone's own later answers; every answer moves `responded_at`; an answer sent again after its reply was lost gets its first reply, so the admins are told once (a request id is its member's: sent by another member it takes over nothing); an answer is written for the series the member saw (another cadence or first date since asks them again) and only for the account that gave it; a new date refreshes, in place, the open invitation of current band members who hadn't answered yet, never a residency's) is additive: one table (`event_answer_requests`, RLS on, no grant: the requests already written, read by the RPC only, rows older than 90 days removed by it), two functions and the text one, one trigger (`bw_event_000_invite_refresh`, AFTER UPDATE of the day / start on `events`, before 258's `bw_event_00_reask`), one grant (`bw_answer_own_invite` to signed-in users, as the direct update today: own row, as 233's `event_members_update_own`), one partial unique index on `notifications` (`notifications_answer_request_once`: the admins' notice of one answer request is there once per admin; only rows with `data.answer_request`, which nothing wrote before). No column, policy or data change; no redefinition (no order against 259). The apps call the RPC and fall back to the direct update while it isn't there, so the web can ship before or after it. On a database that already has it the check reads `true` and nothing is run again
- **264 → 266**, **hard** (266's guard raises without 264's respond). 266 (final audit 12-18 #1) re-creates 264's two `bw_quote_link_respond` functions with the same signatures and grants and every line of 264's body, plus one check: an acceptance whose page shows another date, start or end time than the quote answers `stale` and writes nothing (an admin moved a sent quote to another day, and the client said yes on the old page before the new one went out, or after that publish failed; the band's notice named the new day). Re-audit #1 (round 3): it is `stale` too while the quote's gig disagrees with the quote on a date or time the quote sets (a gig moved on its own in Event Detail, or a quote moved whose gig failed to follow): neither wins, the band can't tell which date the client accepted. The app (same release) refuses to publish such a quote and asks the admin to save the right date and times on the quote (saving moves its gig), so it never stays stuck. Only what the quote has counts (a quote with no start time got a gig at 8 PM by default; a gig with no date or end says nothing). Apply 266 any time after 264; on 12-18 the one open page with a gig (Gli Sprucidi) agrees with both. No table, policy, grant or row changed; on 12-18 the one open page with a date matched its quote, the other (a test band's, earlier build, no date) is already behind under 264. **Never apply 264 again after 266**: its file would put the old body back (`redefined_functions.sql` checks 266's is the live one). On a database that already has it the check reads `true` and nothing is run again
- **197 → 267**, **hard** (267's guard raises without 197's `bw_song_files_claim_for`; Codex final audit 12-18, songs #8: 267 re-creates the suggestion review `bw_review_song_suggestion` with the same signature and grants, so a key / tempo / length suggestion applied in Song info is marked handled with `p_applied` `'{}'` and the band notes stay as they are now, where the app used to send the notes as the admin opened them and overwrote notes another admin saved meanwhile; every other review is unchanged. Apply it before the web build that sends `'{}'`: on the older body `'{}'` adds the suggestion's text to the notes. `redefined_functions.sql` checks that 267's body is the live one)
- **246 → 268**, **hard** (268's guard raises without 246's `quote_date_reminders` and `bw_my_quote_reminders`, and without 168's `bw_quote_gig_id`). 268 (final audit 12-18 #10) adds `quotes.gig_retired_at` and the trigger `bw_quote_gig_retired` on `events` (BEFORE DELETE: an accepted quote whose gig is deleted, with no other event, is marked), and re-creates 246's `bw_my_quote_reminders` with the same signature and grants (keeping 246's marker line): a cancelled gig, or a deleted one with no gig now, no longer leaves the members' "Date confirmed" card or the admins' "create the gig" card; an accepted quote still waiting for its first gig keeps both. A new quote never starts retired (re-audit #7: the BEFORE INSERT trigger `bw_quote_new_not_retired` on `quotes` clears a copied mark, so a duplicate of a retired quote is a new booking with both cards). No row is changed by the migration; apply it any time after 246, before or with the release. Known issue (re-audit #3, accepted): a gig deleted before 268 left no mark, so its accepted quote keeps both cards; on 12-18 such quotes exist only in test bands (GB Admin Band 1, Gli Sprucidi 2, Velvet Static 1), so there is no backfill. `redefined_functions.sql` checks 268's body is the live one.
- **265 → 269**, **hard** (269's guard raises without 265's `bw_answer_own_invite`, `bw_own_answer_row` and `event_answer_requests`). 269 (final total audit 12-18 #9) re-creates 265's `bw_answer_own_invite` with the same signature and grants and every line of 265's body, plus one check: the event's status is read with the row held, and a cancelled event answers `cancelled` and writes nothing, from the screen and from an answer kept on a phone (a request written before the cancel keeps its first reply). `redefined_functions.sql` checks 269's is the live one.
- **253 → 270**, **hard** (270's guard raises without 253's `bw_deputy_same_spot`, `bw_deputy_covered_notify`, `bw_deputy_booked_notify`, `bw_deputy_request_extras` and `deputy_requests.closed_reason`, or without 086's `bw_deputy_notify`). 270 (urgent 12-20 #296) adds the trigger `bw_band_deputy_delete_free_spots` on `band_deputies` (BEFORE DELETE, named to fire before 182's `bw_band_deputy_delete_rotate` so it takes the spot locks before any row lock, as the reply does: a sub deleted from Subs has their pending, will-confirm-later and yes requests for gigs still to come cancelled, each spot taken with 253's lock first, so every spot they held is open again; a gig already played keeps its booking) and sends the sub one notice for the requests it really withdrew, never blocking the delete if it fails (`bw_notifications_deputy_text_removed` on `notifications` writes it in their language). It re-creates 086's `bw_trg_deputy_request_cancelled` to stay quiet during that delete (transaction-local `bw.deputy_deleting`), and 253's `bw_deputy_request_reply` with the same signature and grants and every line of 253's body, plus: only a request whose sub still exists holds a spot, the yes that takes a spot closes a leftover of that spot from a sub deleted before 270, and a leftover's own link answers withdrawn. No row is changed by the migration (leftovers close when the next sub takes their spot). `redefined_functions.sql` checks 270's reply and cancel trigger are the live ones.
- **185 → 271**, **hard** (271's guard raises without 185's `bw_quote_save_musicians` and 099's `bw_quote_admin_band`). 271 (urgent 12-20 #294) re-creates the lineup save `bw_quote_save_musicians` with the same signature and grants and every check of the body it replaces; only the rows it inserts change: a band member sent twice is stored once (the first entry), externals and names without a profile stay as sent. `bw_quote_save_lineup` and `bw_quote_save_with_lineup` call it, so every lineup save gets it. No row is changed by the migration; no grant changes. `redefined_functions.sql` checks 271's is the live one.
- **178 → 292**, **182 → 292** and **270 → 292**, **hard** (292's guard raises without the request open's `bw_event_deputy_hidden`, 086's `bw_deputy_notify`, 182's `bw_calendar_next_occurrence` or 270's `bw_trg_deputy_deleted_free_spots`). 292 (block 5 H2, lineup spots, #736) re-creates `bw_deputy_request_open` with the same signature and grants and every line of the body it replaces, plus: a request the sub said yes to keeps its fee, part and spot (case 197). It adds `bw_deputy_request_move` (case 196: the old request withdrawn and a fresh one opened in one transaction, quiet with 270's flag), the trigger `bw_band_member_left_spots` on `band_members` (cases 192 and 289: who leaves the band, deleted or set inactive, has their answers for the band's events still to come set to declined, and the other admins get one `member_dropped_out` push naming the gigs, in their language), the trigger `bw_deputy_withdrawn_email` on `deputy_requests` and the triggers `bw_event_deleted_sub_email` (BEFORE DELETE) and `bw_event_called_off_sub_email` (AFTER UPDATE OF status) on `events`, with the gate every email to a sub with no account goes through (#736, 291 and 298 use it): the server-only tables `sub_email_outbox` and `sub_email_stops`, the column `deputy_requests.answered_email`, `bw_sub_email_reserve` / `update` / `drop` / `flush` / `claim` / `sent` / `release` / `text`, `bw_sub_email_stop` / `stop_state` (anyone with the link), `bw_sub_email_results` (the band's admins) and the pg_cron job `bw-sub-email-flush` (every minute: check it shows in `cron.job`). 292 itself sends only 'withdrawn' (cases 282, 193, 194: a sub with no account who answered, from the address on file, once per request and one email for the gigs withdrawn together). Caps over the whole outbox, under one lock: per address 3 an hour and 5 a day, per admin 20 a day, per band 20 a day, tighter to someone who has not answered. **Deploy order for the sub emails, in stage 3: 292, 291, 298 (and 301), the web app, then `send-email`** (`--no-verify-jwt`, it also answers the one-click unsubscribe; step 4, "The sub emails"). The admins told of a leaver's gigs no longer also get 046's `member_left` for them (one notice each). One backfill: `answered_email` of the requests already answered, from the sub's address at that moment, once. No grant on an existing table changes. It re-creates 270's `bw_trg_deputy_deleted_free_spots` (one line: a gig that repeats counts by its next date) and 264's read policy `notifications_select_own` with two more of the admins' private notices, `sub_not_emailed` and `invite_declined` (**264 → 292**, soft: 264 again after 292 would let a former admin read a sub's email). `redefined_functions.sql` checks 292's request open, reply and delete trigger are the live ones.
- **090 → 273**, soft (no order to keep: 090 is live). 273 (urgent 12-20 #73) re-creates 090's `bw_trg_app_notification_text` with the same signature, SECURITY DEFINER, search_path and grants; only the invite's time changes: with no time sent and none on the event, the text in it / es / fr / de / pt gives the day only, as the app's English does, instead of "20:00". `bw_app_text` and the trigger are unchanged. No row is changed by the migration; no grant changes. Apply it before or with the web build that sends `event_time` null. `redefined_functions.sql` checks 273's is the live one.
- **244 → 280** and **241 → 280**, soft (no raise: 280 re-creates 244's `bw_billing_apply`, `bw_billing_reconcile`, `bw_checkout_offer` and `bw_billing_attach_waiting` and 241's `bw_bandleader_sync`, keeping their lines, and 222's `bw_bandleader_offer`, live already; applied before them, their bodies would replace 280's. `redefined_functions.sql` checks 280's are the live ones). 280 (12-20 #174, Terms §6) lets a founding band subscribe at the founding price during its free months: Pro and Bandleader are offered over the founding months, the payment takes the band at once (it is not flagged `band_granted`), and a plan that ends before the months are over gives them back (the daily job too, for a band a Bandleader stopped covering); a Bandleader takes founding months only at the founding price and only from its payer's own bands, after the Free ones, and the offer says which (`founding_until`, only the bands it would take: founding price, within the cap); a restore moves the founding price only to a band whose founding months are open; every other offer from BandWith still answers `granted`. Three new internal helpers (`bw_founding_window_open`, `bw_founding_grant_open`, `bw_founding_sole_admin`, no grants); same signatures and grants for the rest; no row is changed by the migration. A change of plan on the same subscription is decided again; one the store applies at the next renewal (an App Store downgrade) is decided when it was asked for, from the PRODUCT_CHANGE record `revenuecat-webhook` now stores with the product asked for (owner decision 174; App Store only: a Google Play change starts a new purchase): **re-deploy `revenuecat-webhook` after 280**. A subscription the band left and that starts again under the same store id is decided as a new purchase. Why it ended decides (App Store / Google Play; a Paddle subscription that ends never starts again under the same id), from the `end_reason` `revenuecat-webhook` now forwards: a refund (unless reversed), a billing error past the store's 60-day retry, a pause past 95 days, or any other store reason means it was left; a billing error or a pause within those days, UNKNOWN, or no reason (events from before this release) keep it as it was. It needs the **owner's OK** before it goes in (billing). Nothing is sold while `plans_checkout` is off.
- **221 → 281**, **hard** (281's guard raises without 221's `payout_receipts` and `bw_confirm_payout_received`). 281 (12-20 #176) adds `bw_undo_payout_received(uuid)`, EXECUTE for signed-in users only: the caller's own "Received" of a gig, tapped in the last 10 minutes, is taken back (its receipt deleted, so the payout reads sent again; paid_at, method, date and note stay) together with the admins' "received" notice it wrote (254); an admin's close, a payout closed before 221 or another member's receipt are never touched (P0002), and a tap older than 10 minutes is refused (BW224). A new function only: no table, column, policy or table grant changes, no row is changed by the migration. Apply it before the web build that offers "Marked as received · Undo" (an older database answers that the function is missing, and the app says the undo failed).
- **217 → 218**, soft (no raise: 218 re-creates 217's `bw_plan_count` and `bw_band_plan_usage` without the three unlimited keys; `redefined_functions.sql` checks 218's are the live ones)
- **190 → 219** and **191 → 219**, soft (no raise: 219 re-creates 190's `bw_stage_admin_band` and `bw_stage_set_signer` and 191's `bw_stage_topic_allowed` for the gig's stage manager, keeping the lines 190 and 191 are proven by; applied before them, their bodies would replace 219's. `redefined_functions.sql` checks 219's are the live ones)
- **180 → 219**, soft (no raise: 219 re-creates 180's `bw_deleting_account_writes` trigger on `events` with `stage_manager_user_id` in its list; without 180 it leaves the trigger alone)
- **205 → 208** and **206 → 208**, soft (no raise: 208's `bw_trg_event_copy_band_stage` copies `event_stage.input_details` (205) and `plot_extras` (206) into a new gig; without them the copy is skipped and the gig is still created.)
- **208 → 209**, **hard** (209 adds `monitor_mixes` to 208's `band_stage`: it raises without the table; it also re-creates 208's `bw_trg_event_copy_band_stage` with that column in it)
- **206 → 209**, soft (no raise: 209 re-creates `bw_rider_view` from 206's body, with `monitor_mixes` and `stage_units` added; `redefined_functions.sql` checks 209's is the live one.)
- **205 → 208** and **206 → 208**, soft (no raise: 208's `bw_trg_event_copy_band_stage` copies `event_stage.input_details` (205) and `plot_extras` (206) into a new gig; without them the copy is skipped and the gig is still created. 205 and 206 are not on this list's apply step: apply them before 208)
- **211 → 212**, **hard** (212's trigger on `events` calls 211's `bw_money_today`: 212 stops at apply time without it)
- **211 → 213**, **hard** (213's `bw_set_w9_on_file` calls 211's `bw_money_today`: 213 stops at apply time without it)
- **207 → 212**, soft (no raise at apply time: when called, `bw_money_overview` reads 207's `paid_on` / `paid_method` on `event_members`, 183's `quote_links.deposit_received_amount` and 185's `quote_links.balance_sent`)
- **180 → 197**, soft (no raise: its `bw_withdraw_song_suggestion` starts from that body; `redefined_functions.sql` checks the final one is live)
- **192 → 193** (soft, no SQL need: one PR, #291, applied in its own order)
- **183 → 185 → 186 → 187** (one quote link, built up in steps)
- **175 → 178 → 193** (178 keeps 175's `bw_chat_scope_ok`; 193 adds the one chat per gig that 181 uses)
- **178 → 191**, soft (no raise: the DO block adds the quote guard to the stage functions, and does nothing before it)
- **194 and 184 → 175** (not a SQL need: so `send-push`, deployed once after 175, has both)
- `member-calendar` and `deputy-calendar` → 182 (step 1: 182 needs the new functions first)
- 175 → `send-push` and the other `_shared/auth.ts` functions (right after; with 184 and 194 already in)
- 176 → `quote-pdf`
- 187 → `send-email` (it reads 183's `recipient_email` and 185's `balance_version`); again in stage 3, after 292, 291, 298, 301 and the web app (the sub emails)
- 180 → `delete-account` (`--no-verify-jwt`, clean worktree; `cron.job` has `bw-finish-account-deletions` first)

Which functions more than one migration defines comes from `node scripts/fn-redefinitions.mjs --check`, over the branches in `supabase/checks/release-sources.txt` (same order as the apply step); it fails when one has no row in `redefined_functions.sql`.

## 3 · Staged rollout

### Stage 1 · Us: owner + partner (at least a day, and one real use)

- **iOS**: in App Store Connect › TestFlight, add the build to the internal group **Team BandWith** only. Add the partner as an internal tester if they aren't one yet.
- **iPhone Duo and iPad (giPad)**: install the same build.
- **Android**: publish a prerelease. The in-app updater and the fixed latest link both **skip prereleases**, so only whoever gets its own link installs it:
  ```sh
  scripts/release-android.sh 1.0.14 --publish --prerelease
  ```
  It prints the prerelease link, `…/releases/download/android-v1.0.14/BandWith.apk`. Send it to the partner.
- **Use it for real**: a rehearsal, or Stage on two phones, on every surface the release touched.
- **Read the crash reports** (section 5). Go on only when the new version shows nothing new.

### Stage 2 · A few testers (1–2 days)

- **Android**: send the same prerelease link to 3–5 testers who play gigs soon.
- **iOS**: the external group **Amici** has a public link, so adding a build there reaches every iOS tester.
  - For a small iOS stage, create a second external group (e.g. "Amici · first") with a few testers, and add the build there first.
  - The first build of a new version waits for Apple's beta review on external groups.
- **Read the crash reports** again, grouped by `app_version`.

### Stage 3 · Everyone

1. **Android**: promote the prerelease. From now on the in-app update offers it, and the latest link serves it.
   - **Only an APK whose versionCode is its version's code and above every release ever published**, prereleases and withdrawn ones included (Android won't go to a lower code, and the in-app updater needs a higher one). The code encodes the version (`scripts/android-version-code.sh`: 1.0.14 → 41001400, 1.0.14.1 → 41001401), so a hotfix of an older line published during the pilot (1.0.14.1 while 1.0.15 is piloted) stays below the pilot and doesn't block it. Releases from before (up to 1.0.13) had minute-based codes, all below 40000000. Nothing below 1.0.14 can be built: a fix for 1.0.13 is released as 1.0.14, never as 1.0.12.x or 1.0.13.x. A prerelease whose `BandWith.apk` was removed (withdrawn) can't be promoted. `scripts/android-promote-check.sh` checks it against the code recorded in each release's notes (it fails closed: no answer from GitHub, no promotion), refuses a code other than `scripts/android-version-code.sh <version>` (another build) and any version below 1.0.14 or not canonical. Both it and `release-android.sh` take `1.0.14` or `android-v1.0.14`, never a doubled `android-vandroid-v…` (`android-version-code.sh --tag`). If it ever fails, don't promote: release a new version and pilot that.
   - Mark it **Latest only if it is the highest version** released, so a hotfix of an older line never takes the latest link. `scripts/android-latest-flag.sh --lookup` picks `--latest` or `--latest=false`, and stops if it can't read the current latest (network, auth), instead of guessing "first release".
   - **One publisher at a time.** Two people publishing or promoting Android releases at once can both read the same "latest" and leave it on the lower version. Agree who publishes; after any stable release or promotion, `scripts/android-latest-flag.sh --fix-latest` puts "latest" back on the highest stable version (`release-android.sh --publish` runs it by itself).
   - All in one command (`release-android.sh --publish --prerelease` prints it):
     ```sh
     scripts/android-promote-check.sh 1.0.14 && gh release edit android-v1.0.14 --repo bandwith-app/BandWith --prerelease=false \
       "$(scripts/android-latest-flag.sh --lookup 1.0.14)" && scripts/android-latest-flag.sh --fix-latest
     ```
   - `release-android.sh --publish` (without `--prerelease`) uses the same latest check.
2. **iOS**: add the build to **Amici**.
3. **Web**, with the sub emails, in one sitting (see "The sub emails (292)" in section 2; don't stop halfway):
   - first apply 292, 291, 298 and 301, in this order. Until then a build of stages 1 and 2 answers "Not moved" when an admin moves a sub's request, and its list before deleting a sub names repeating gigs the server doesn't withdraw yet.
   - from the `vercel-prod` worktree, on the release commit:
     ```sh
     scripts/deploy-web.sh
     ```
   - Note the deployment URL it prints: you need it to roll back.
   - then deploy `send-email` again, from a clean worktree on the release commit, with `--no-verify-jwt`.
   - run `supabase/checks/release_migrations.sql` and `supabase/checks/redefined_functions.sql` again: now every row is `true`, 292's too. Check that `bw-sub-email-flush` shows in `cron.job`.
4. **Product site** (only if `site/` changed):
   ```sh
   scripts/deploy-site.sh --prod
   scripts/indexnow.sh
   ```
5. **Turn the live pack on**, now that the new builds are out to everyone:
   ```sql
   UPDATE public.app_flags SET enabled = true, updated_at = now() WHERE key = 'live_pack';
   ```
   - **Trade-off: stragglers get invites they can't use.** The switch is server-wide, and the server doesn't know which app version each member runs (no last-seen version is recorded; `min_app_version` only hides things inside the app). So members still on APK 1.0.13 or an older TestFlight build also get the "ready without signal" push for gigs in the next days; their app opens the inbox but has no live pack to download. To keep it small, wait a few days after the APK promote and the Amici build (the in-app update reaches Android in up to 6 hours), or raise `min_version` first (section 4) so old builds must update. A per-version filter in 170's invites would need the app to record its version (follow-up).
6. **Announce the new store build** once it is live for everyone on that store (App Store released; Google Play rollout at 100%), never at upload or in review: `scripts/announce-store-version.sh ios <build number>` and/or `scripts/announce-store-version.sh android <version name>`. Older installs get the "A new version of BandWith is out" sheet once (soft, nothing blocked; `min_version` is section 4). Add the App Store URL as third argument the first time iOS is on the App Store.
   - **TODO at the App Store approval of 1.0 (site copy follows the store switch).** What bandwith.fun says about the Apple app is written twice in the page (`[data-ios="soon"]` / `[data-ios="live"]`, `site/src/content/store.ts`) and follows the `bw_store_banner` ios switch: the browser shows the right one as soon as the switch is on. Crawlers, `llms.txt`, the FAQ markup and the JSON-LD `operatingSystem` read the build-time value instead. So, the day the iOS switch is turned on: set `STORE_SWITCHES_GUESS.ios` to `true` in `src/lib/storeBanner.ts` and the same value in the inline script of `site/partials/head.html` (`site/test/store-banner-room.test.ts` keeps the two in step), run the site tests, and redeploy the site. No copy edit: "and for Apple ones", "Web · Android · Apple", the App Store door on `/get/` and `iOS, iPadOS` in the JSON-LD all come back from that one value (`site/test/site-truth.test.ts`).
7. **Tell the admins** what changed.
8. Watch the crash reports for the first hours, then the next morning.

## 4 · When something goes wrong

Pick the smallest fix that stops the harm, then ship a real fix through the stages again.

### A feature misbehaves: turn its flag off (seconds, every build)

Prod SQL editor (it runs as the database owner, `postgres`), or `npx supabase db query --remote --yes`:

```sql
UPDATE public.app_flags SET enabled = false, updated_at = now() WHERE key = 'live_pack';
```

- Open apps pick it up on resume, on reconnect, or within 10 minutes. The feature disappears cleanly: no half state.
- Turn it back on with `enabled = true`.
- To cut off only the builds below a fixed version, use `min_app_version`.
- Keys and details: [flags.md](flags.md).

### Web app: roll back on Vercel (seconds)

From the `vercel-prod` worktree (linked to the `bandwith` project):

```sh
npx vercel@latest list --environment production
npx vercel@latest rollback <previous-production-url> --yes
npx vercel@latest rollback status
```

- On the Hobby plan, rollback goes to the **previous** production deployment only.
- To go further back, promote any earlier Ready deployment from the list:
  ```sh
  npx vercel@latest promote <older-deployment-url> --yes
  ```
- **After a rollback, Vercel stops moving the domains to new production deploys.** The next `scripts/deploy-web.sh` builds but does not go live. When the fix is deployed, make it live with:
  ```sh
  npx vercel@latest promote <fixed-deployment-url> --yes
  ```
  Or use "Undo Rollback" in the dashboard.
- The same works in the dashboard: Project › Deployments › ⋯ › Instant Rollback / Promote.
- **Web app shell worker (`/sw.js`, `src/sw/shellWorker.ts`).** It keeps the build's files so the web app opens offline. A rollback is safe: the worker fetches pages network first, so people get the promoted build on their next launch. If the worker itself misbehaves, deploy with the kill switch:
  ```sh
  VITE_SHELL_WORKER=off scripts/deploy-web.sh
  ```
  That build's `/sw.js` deletes its caches and unregisters itself, and the page unregisters it too (`src/lib/webShell.ts`). Every open copy picks this up on its next launch (the worker is fetched with `updateViaCache: 'none'`, served `no-cache`). Deploy again without the variable to turn it back on.

### Product site: same, for the `bandwith-site` project

There is no linked folder, so link one for the commands:

```sh
mkdir -p /tmp/bw-site/.vercel && cd /tmp/bw-site
printf '{"projectId":"prj_EwNYSQ4eHF7xCnFWaoOMkzhqyBUB","orgId":"team_M6xaMWJfK2rvNzXwTs3ng8Km","projectName":"bandwith-site"}' > .vercel/project.json
npx vercel@latest list --environment production
npx vercel@latest rollback <previous-production-url> --yes
```

### Android: stop it spreading, then ship a fix

An installed APK can't be downgraded: the version code only goes up. So:

1. Hide the bad release from the updater and the latest link at once, then let the script put "latest" on the highest stable release that is not withdrawn (its `BandWith.apk` is there), never on a version typed by hand:
   ```sh
   gh release edit android-v1.0.14 --repo bandwith-app/BandWith --prerelease --latest=false
   scripts/android-latest-flag.sh --fix-latest
   ```
   It prints the release that is latest afterwards: check it is the one before the bad release.
2. Remove the bad APK itself. A prerelease's direct link (`…/download/android-v1.0.14/BandWith.apk`) keeps working, and testers have it. Delete the asset, or rename it so the old link stops:
   ```sh
   gh release delete-asset android-v1.0.14 BandWith.apk --repo bandwith-app/BandWith --yes
   ```
   To keep the file for debugging, download it first (`gh release download android-v1.0.14 --repo bandwith-app/BandWith`) and upload it again under another name, e.g. `BandWith-withdrawn.apk`. A release without `BandWith.apk` counts as withdrawn: `--fix-latest` skips it and `scripts/android-promote-check.sh` refuses it. Run `scripts/android-latest-flag.sh --fix-latest` again after this step.
3. **The in-app updater caches the newest release for 6 hours** (`src/lib/androidUpdate.ts`). A phone that checked just before can still offer the bad version for up to 6 hours. With the asset gone, its download fails instead of installing. Tell testers not to update until the fix is out.
4. Turn off the feature's flag if there is one.
5. Ship a **new version** (1.0.15) with the fix, or with the revert, through the stages.

### iOS: stop distributing, testers can go back

- App Store Connect › TestFlight: remove the build from **Amici**, from the external pilot group **Amici · first** (stage 2), and from Team BandWith if needed. New testers stop getting it.
- Testers who already have it can install the previous build: TestFlight app › BandWith › Previous Builds.
- Don't **expire** the build unless it is harmful: an expired build no longer opens.
- Ship a fixed build through the stages.

### Force an update after a fix (any platform)

Below `min_version` the app shows a full-screen "Update BandWith" (migration 162):
- iOS: compares the build number;
- Android: compares the version name;
- web: compares the build stamp.

```sql
INSERT INTO public.app_versions (platform, min_version, updated_at)
VALUES ('android', '1.0.15', now())
ON CONFLICT (platform) DO UPDATE SET min_version = EXCLUDED.min_version, updated_at = now();
```

- Set it only once the fixed build is **available to everyone** on that platform, or people get stuck on the block screen.
- For iOS, also set `store_url`: the TestFlight link while there is no App Store page.

### Edge function: redeploy the previous version

```sh
git worktree add /tmp/bw-fn-rollback <previous-release-commit>
cd /tmp/bw-fn-rollback
supabase functions deploy <name> --no-verify-jwt --project-ref elvlzpowkohjbhxjasvd
```

- **`send-push` after 175**: roll it back only to a build from after 175, one whose `_shared/auth.ts` takes recipients from `bw_chat_recipient_ids` (`grep -n bw_chat_recipient_ids supabase/functions/_shared/auth.ts` on that commit). **Never a build from before 175**: those read `chat_participants` directly, and 175 keeps a former member's row (archived), so a former member would get chat previews on their lock screen again. The same goes for the other functions that import `_shared/auth.ts`. If no post-175 build is good, fix forward.

### Migration: fix forward

- There is no automatic undo.
- An additive migration is safe to leave in place while the app is rolled back.
- If one breaks something, write the next-numbered migration that fixes it. Dry-run it as in section 1, then apply.

## 5 · Reading crash reports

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
- **Native crashes**: Firebase console › project `bandwith-79115` › Crashlytics:
  - Android: `com.bandwith.app`;
  - iOS: `app.bandwith.mobile`.

  Filter by the new version, and look at "New issues".

**Stop the rollout** (section 4) when either happens on the new version:
- a crash, or an error that repeats on the same screen;
- something a tester reports during a gig or rehearsal.

Go on when the new version shows nothing that the previous one didn't.

## 6 · After

- [ ] All surfaces are on the release, and the APK release is marked **Latest**.
- [ ] "Later" migrations scheduled, if any (section 2, step 5).
- [ ] **Catalogue clean-up** (`supabase/ops/catalog-cleanup/`, owner's OK 11-29: 4 Jackets and A-TEAS, 703 songs each): only once #340 is live on the web, on TestFlight and in the APK (older builds still list archived songs). Run `archive.sql` as it is (it ends with `ROLLBACK`, a dry run); if it runs clean, change its last line to `COMMIT;` and run it again. A few days later run `check-after.sql` (read only): rows it lists were used or changed after archiving; bring them back with `undo.sql` if needed.
- [ ] **Every January, from 2027: add the year's 1099-NEC threshold** (irs.gov, "About Form 1099-NEC") as a row of `NEC_1099_THRESHOLDS` in `src/lib/moneyExports.ts`, even when the amount did not move. Until then the year-end pack uses the last known figure and says of which year it is.
- [ ] Release notes for testers: `scripts/android-release-notes.md`, and the TestFlight "What to Test". Put in any line the admins need (stage 3, step 6).
  - What old builds (383f15b) still do, in the release notes and in the Academy:
    - **Stage Bluetooth after a member leaves:** on 383f15b the band's Stage Bluetooth key stays the old one until the user updates the app, or signs out and in again. Say so to the band ("update the app, or sign out and in").
    - **Quotes:** an old build that publishes a quote without a PDF after the client changed gets "Update BandWith". The line for admins: "Update the app to publish this quote."

### Sunset list: when `min_version` is raised past this release

Code that stays only for older builds. Remove it once `min_version` (section 4) is past the release that made it unnecessary, on every platform:

- **177, quotes bucket private.** Not applied in the release that brought it: builds before it share the quote PDF's public storage URL (WhatsApp, email, copied text), and those links stop opening once the bucket is private. Apply it only when both hold:
  - `min_version` (section 4) is raised past every build that shares public URLs, on every platform, so nobody can still send one;
  - the read-only query in the header of `supabase/migrations/177_quotes_bucket_private.sql` (#281), run right before applying, returns no rows, where `:t` is the moment `min_version` passed every build that shares public URLs: no live quote link (not revoked, not expired), of every status, drafts included, was created or shared before `:t`. Expired is the client page's rule (not accepted, and its `validUntil` more than a day ago); a link republished later with a new date is live again, hence right before. Stored `pdf_url` values keep the public format (they only locate the file for the gate), so they can't be the test. One live link left means wait, or revoke it, or re-send it from the app ("Re-send the quote from the app to get a fresh link."), then run the query again.

  Then, as the database owner: apply 177, check its row in `supabase/checks/release_migrations.sql` is `true`, and open a quote link made by the current app. Release notes line for admins still on an old build: "Update the app to share quote PDFs."
  - **Never roll the web back past 177** once it is in: a web build from before shares public PDF URLs, which don't open any more. Roll back only to a deployment that shares private links. If that isn't enough, fix forward: deploy a fix on top. The bucket stays private: don't make it public again.
- **Drop Bluetooth HMAC acceptance (audit #1).** Once `min_version` is raised past the release that shipped migration 190 (every leader signs), remove the band-key path on members:
  - `decodeStageState` fallback in `useStageBle` (`signedLink` false → band key);
  - the `'old-leader'` status and its line;
  - the leader's `StageBle.update` on `b7d50001` (keep the characteristic, empty).

  Until then, a member posing as an old leader can still lead phones out of range of the real admin.
- **Stop accepting deputy reply tokens as calendar keys** (182's fallback). 182 gives deputies a separate, read-only calendar key, but `bw_deputy_calendar_feed` still takes the old reply token, so calendar subscriptions made before 182 keep working. Remove that fallback once those subscriptions have been re-made: tell deputies to subscribe again from the reply page, and give it a release or two. Until then, whoever has a deputy's old subscription link can read that deputy's gigs with the band.
