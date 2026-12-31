-- Which of this release's migrations are on a database (docs/release-checklist.md).
-- Read only. 177 is expected false: it waits in the sunset list.
-- Run as the database owner:
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/release_migrations.sql
--
-- Each row is decided by what the migration creates, never by
-- supabase_migrations.schema_migrations: on prod that table stops at 038
-- (everything since was applied by hand), so it can't tell what is in.
--
-- Every proof takes a marker from the FINAL body on its branch head (review
-- #278, Codex): an object (table, column, function) only says that some
-- version ran, and several of these files were edited in place. A marker is
-- a line that is in that function's body at the head named in
-- supabase/checks/release-sources.txt (4th column) and in none of main's
-- bodies of it from before this release. It tells the final version from the
-- edits that changed that function's marked lines; an older commit that
-- differed only elsewhere in the file can still match (none of this release is
-- live yet, and main's prod dry runs roll back; 170, applied on dev databases,
-- has its own check in the candidate step). A file edited again needs its
-- markers checked again: scripts/fn-redefinitions.mjs lists the files that
-- changed since their head was checked, and scripts/release-checklist.test.ts
-- checks each marker is still in its file once the file is on main.
-- Markers are matched as plain text (strpos), never with LIKE: _ and % in a
-- body are not wildcards. The markers sit in functions that no later
-- migration of the release redefines (175's dropped_out rule is read in
-- bw_event_recipient_ids, not in bw_chat_scope_ok, which 178 redefines), so
-- a row stays true after the rest of the release is in. Functions that a later
-- migration redefines are checked after the apply by
-- supabase/checks/redefined_functions.sql.
--
-- Rows without a body marker: 199 (no function: its column and check),
-- 200 (no function: its table and insert policy),
-- 201 (no function: its columns, a check and the trigger it re-creates),
-- 202 (no function: its columns, their checks and the trigger it re-creates),
-- 203 (no function: its column, its check and the trigger it re-creates),
-- 204 (no function: its columns and check), 205 and 206 (bw_rider_view, which
-- 206 redefines: redefined_functions.sql checks its final body; here their columns and checks),
-- 207 (new functions only, none redefined later: its columns, functions and trigger),
-- 330, 331 and 332 (2.0; no function of their own: a column, a table, two rows of app_flags),
-- 340 (2.0; lines in the live bw_save_setlist_songs, read in its row),
-- 210 (new functions only, none redefined later: its table, functions and trigger),
-- 208 (new functions only: its table, policies and the trigger on events),
-- 208 (its table, policies and the trigger on events; 209 redefines its function:
-- redefined_functions.sql checks the final body),
-- 211 (its counter table, columns, function and trigger; a line of the final bw_quote_invoice_assign, fixed after review),
-- 212 (its columns, function and trigger; a line of the final bw_event_payment_days, fixed after review),
-- 213 (its table, policy and function; a line of the final bw_set_w9_on_file, fixed after review),
-- 215 (no function: its column, its check and the trigger it re-creates),
-- 221 (new functions only; 231 redefines bw_event_payout_prefs, checked by redefined_functions.sql: its tables, policy, functions and trigger),
-- 217 and 218 (paid plans L2/L3, live since 12-06): markers in functions no later
-- migration of the release redefines (217's bw_client_sends, bw_trg_plan_contracts and
-- bw_quote_link_mark_sent, whose 217 lines 242 keeps; 218's bw_band_plan_usage) and their objects,
-- 219 (the stage manager of one event, live since 12-06): its column, its three triggers,
-- 180's guard on events reading the new column, and a line of each function it defines last
-- (bw_stage_topic_allowed, bw_stage_admin_band, bw_stage_set_signer, bw_stage_manager_left),
-- 223 (M1 follow-up, live since 12-06: bw_member_stats counts only closed payouts; a line of
-- its final body and the new output column "sent"),
-- 229 (the "Get the app" banner's two switches, both off, and their public reader; it needs
-- the owner's OK: bw_store_banner is granted to anon),
-- 240 (payments review 12-13, F1 + F2: a Paddle plan from the price paid, a Paddle customer
-- bound to one payer; a line of its bw_billing_apply and its new bw_billing_sku_for_price;
-- billing: the owner's OK before it goes in),
-- 242 (payments review 12-13, F11 + F16 + R8: the client-event limit holds; a line of the
-- final bw_trg_plan_contracts and bw_quote_link_mark_sent, which keep 217's markers, and its
-- new bw_contract_send_check; a rule change: the owner's OK before it goes in),
-- 231 (privacy P3/P6, external review 12-13: a band gig's lineup holds only band members; the
-- insert policy's text, a line of bw_shares_event and bw_lineup_names; 231 re-creates 221's
-- bw_event_payout_prefs: redefined_functions.sql checks its final body; it needs the owner's OK),
-- 232 (privacy P13/P1, external review 12-13: invitations private, no self-join; a line of the
-- new bw_band_invitations and the policy that is gone; it needs the owner's OK),
-- 233 (privacy lows, external review 12-13: small guards on doors the app never uses; the
-- policies' text and lines of the functions it re-creates; 233 re-creates 178's bw_member_calendar_feed,
-- 182's bw_member_calendar_event and 210's bw_event_rider_answer: redefined_functions.sql checks
-- their final bodies; it needs the owner's OK),
-- 235 (offline review 12-13, A9: a changed setlist makes the copies already reported "not
-- ready"; a line of its marker and of its song trigger function),
-- 241 (payments review 12-13, R7 + F7 + F10 + R6: an end always ends; a line of its
-- bw_billing_apply, which keeps 240's, and its new bw_billing_reconcile with the daily job;
-- billing: the owner's OK before it goes in),
-- 243 (payments review 12-13, F3 + F4 + F13 + F8/F9: store events as the stores mean them;
-- a line of its bw_billing_apply, which keeps 240's and 241's; billing: the owner's OK),
-- 244 (payments review 12-13, F5 + F6 + F14 + F15 + F12: one payment, one plan; a line of
-- its bw_billing_apply, bw_billing_reconcile and bw_checkout_offer, which keep the earlier
-- lines, and its new bw_billing_attach_waiting; billing: the owner's OK),
-- 245 (point 8, the client chooses an option: a line of its bw_quote_link_respond, after 187's,
-- and its new bw_quote_snapshot_choosable),
-- 246 (quote list 12-15, point 2: a quote accepted tells the members too and leaves a card
-- on Home; a line of its trigger function and of its RPC, and the reminders table),
-- 307 (owner, Dec 22: what a gig doesn't need; no function: its column, check and grant),
-- 310 (owner, Dec 22: what is packed for a gig; the table and its two functions, new),
-- 311 (Dec 23, the App Store review window: its new helpers, closed to signed-in users, and a
-- line of the four billing functions of 280 and of 227's bw_band_entitlements, which keep theirs),
-- 312 (Dec 23: a hidden Apple address is never a name; a line of its bw_display_name, after 066's),
-- 313 (Dec 23, Pro free for early accounts and the start date in Settings > Plan: its new helpers,
-- closed to signed-in users, its trigger on new bands, the reason in band_plans' check, and a line
-- of 220's grant and status, 216's ending notices and 311's bw_band_entitlements),
-- 314 (Dec 23, App Store guideline 1.2: report, block and the words a chat refuses; its two
-- tables, its functions and triggers, new, and a line of its bw_icon_unread, after 309's,
-- and of its bw_chat_files_orphans, after 299's),
-- 315 (Dec 23: an App Store subscription that ended and is bought again pays for the band it is bought
-- for now; a line of 311's bw_billing_apply, which keeps its own),
-- 247 (ux-gigs 12-15: a gig's estimated guests and performance duration; no function: its two
-- columns),
-- 248 (owner L2 12-15: members mark busy days; the table, and a line of its final
-- bw_band_free_slots, which keeps 178's hold rule: redefined_functions.sql checks it too),
-- 250 (gig residencies 12-15: every night a real gig of a series; a line of its create RPC
-- and of its "all upcoming nights" RPC, and events.series_id),
-- 253 (audit 12-15 D-13 D-16 D-17: the first sub to say yes is booked, the others
-- "Already covered"; a line of its reply and of its extras reader, and the column),
-- 254 (UX audit 12-15, D-3 D-4 D-9 E-1: who sent a payout, "I haven't received this", the
-- member told when a payout is sent, the admin hand-over; a line of its RPCs and of 161's
-- bw_trg_plan_admins, which keeps 161's body, and the payout_notes and hand-over marks tables),
-- 255 (audit 12-15 D-20: the band's shared files; a line of its rename trigger, and the table),
-- 257 (audit 12-15 C-5: the stage manager is told; a line of its trigger function, and the trigger),
-- 258 (owner 12-16: a new date or start time asks the lineup again; a line of its trigger function),
-- 262 (Codex audit 12-17, 01 #7: no function, 090's trigger re-created with 254's payout kinds left out
-- of the translator, read with pg_get_triggerdef),
-- 261 (Codex audit 12-17: five logic fixes in function bodies only; a line of each: the respond that
-- checks the stored option, the close that refuses a flagged payout, the confirm at the accepted
-- quote's price, the free slots that count the night before a marked day. It keeps 245's and 248's lines.
-- And one guard (hub 12-17): the trigger that gives a band event its band's currency),
-- 263 (Codex delta 12-17 and its re-review: residencies; a line of each function it re-creates or adds,
-- keeping 250's, 260's and 261's lines, and its trigger bw_event_series_band),
-- 264 (Codex delta 12-17, B1 B2 H4 H5 M1 M2 and rev 2: a line of each body it re-creates, 261's respond,
-- 253's booked subs, 254's three payout notices, and its new bw_payout_note_money,
-- bw_event_confirm_as_gig and bw_trg_join_requests_follow_invite; the read policy of notifications,
-- 255's read policy on the band-files bucket and 262's trigger, read with pg_get_expr /
-- pg_get_triggerdef; the notifications UPDATE grant and quotes.vat_rate's scale, read from the catalog;
-- r3: 256's bw_decide_join_request re-created, the delete trigger on band_invitations, the deposit's scale),
-- 265 (Codex delta 12-17 H12, M5, Codex rev2 of #703: an answer is written only for the date the member
-- saw, on the row answered, never over a newer one; a line of the answer RPC and of the trigger that
-- refreshes who hadn't answered, its table of requests already written, and the index that keeps
-- an answer's notice to one per admin),
-- 266 (final audit 12-18 #1: 264's respond with the page's date and times checked against the quote,
-- and re-audit #1: stale while its gig disagrees with it; a line of both respond functions),
-- 267 (Codex final audit 12-18, songs #8: a details suggestion handled without writing the notes;
-- a line of the review RPC it re-creates from 197),
-- 268 (final audit 12-18 #10: a deleted or cancelled gig takes its quote's Home cards with it; a line
-- of the reminder RPC it re-creates, keeping 246's, and of its trigger function; re-audit #7: a line
-- of the insert trigger that keeps a new quote, a duplicate too, from starting retired),
-- 271 (urgent 12-20 #294: a quote's lineup has nobody twice; a line of 185's lineup save it re-creates),
-- 273 (urgent 12-20 #73: an invite with no start time gives the day only in every language, not
-- 20:00; a line of 090's text trigger it re-creates),
-- 288 (Dec 20 feedback 72 and 104: that invite says "(time TBD)" in the reader's language; a line of
-- 273's text trigger it re-creates; the column rehearsal_polls.carry),
-- 289 (Dec 20 feedback #103: a residency answer saved only for the nights as the member saw them;
-- a line of its new answer function),
-- 280 (12-20 #174: a founding band subscribes at the founding price during its free months; a line
-- of each function it re-creates from 222, 241 and 244, which keep their lines, and its three new helpers),
-- 281 (12-20 #176: a member undoes their own "Received" right after the tap; a line of its new
-- bw_undo_payout_received),
-- 299 (feedback 12-20 #223, #225: files in the chat; a line of its new message trigger, with its
-- columns, its bucket and the bucket's policies),
-- 300 (block 8, 259 + 260: "venue agreed" for that version only, a save only over the revision it
-- read; a line of each of its three new functions and of 210's bw_rider_answer and
-- bw_rider_answer_view, which it re-creates; its two columns and two triggers),
-- 303 (audit of block 8, 12-21: a chat whose creator is gone is joined only by who is in it; a line of
-- 104's bw_can_add_chat_participant, which it re-creates),
-- 294 (12-20 #142 #144 #161: Accepted / Declined as one server step with each result and an Undo,
-- "Date confirmed" only for a confirmed gig, "Revert to quote" that says why not; a line of 246's
-- trigger and 268's reminder RPC it re-creates, of its new trigger and of its three new RPCs, and its Undo's server-side table),
-- 295 (12-20 #139: an email that did not go out takes back its send; a line of its new
-- bw_quote_link_send_failed),
-- 297 (12-20 review M3 and M1, block 6 #170 #167: a contract keeps its date when its gig moves, its
-- column and grant; the client's contract link and its server-side guard, a line of each new function:
-- bw_contract_share_link, bw_contract_view, bw_contract_email_begin, bw_contract_email_release,
-- bw_contract_email_done, bw_plan_guard_core (161's guard without its role test) and the
-- server-only columns' trigger function),
-- 282 (12-20 #118(b): the fee and lineup sheets save the gig's and the musicians' fees only over the ones they loaded, and a
-- save sent twice writes once: its table event_fee_saves; three lines of its new bw_save_event_fees),
-- 292 (block 5 H2, lineup spots: a sub's yes keeps its fee, a line of 178's request open it
-- re-creates; the move, the leaver's trigger and the sub email gate with its cron job are its own),
-- 306 (final audit S1: a task is brought into an event only by who runs that event; a line of 071's guard, last here;
-- and S7: 009's send_push_notification is only the server's),
-- 308 (Dec 22: the to-dos given to someone are one notice and one push; a line of 291's trigger function and of
-- 301's dispatch it re-creates, and of its job; its two tables, closed to everyone, and its cron job),
-- 302 (follow-up of 12-20 #118: a deposit given back after the gig was cancelled can be marked as not
-- received; a line of 183's deposit function it re-creates),
-- 290 (Dec 20 feedback #74, #75: a past gig removed from the archive tells nobody, a cancelled gig
-- put back tells its lineup and subs; a line of 178's event trigger and of 298's subs trigger it
-- re-creates, and of its new bw_event_over; put back on another day, everyone is asked again: its
-- table event_off_dates, trigger bw_event_00_back_on, and 258's trigger not for a gig that was off),
-- 291 (block 4-5 H1: rehearsals with subs; its own functions, and the sub page, calendars and list of 182 and 253,
-- re-created for a repeating rehearsal: a line of
-- the invite, the change trigger, the poll answer and the task notice, its columns and triggers,
-- and bw_poll_subs_to_tell, which only the final version has),
-- 284 (Dec 20 feedback case 55, Copy to my bands: a new function only, none redefined later; a line
-- of bw_copy_song_to_band and its grant to authenticated, and one only the final version has, so
-- an earlier round of the file reads as not in),
-- 304 (audit of #725 M5, a suggestion accepted over newer lyrics: a new function only; a line of it and its grant),
-- 285 (12-20 feedback #251, block 3: who saved a song last, for the editor's "Marta changed these
-- notes"; a line of its new trigger function, its column and its trigger on songs),
-- 298 (b8 12-20 #278 #279 #280 #281 #299 #300: every change told once; a line of its merge and text
-- triggers, its sub email queue and its details notice, none redefined later; its triggers and table.
-- It re-creates 046's bw_notify, 175's bw_event_recipient_ids, keeping 175's marker line, 086's
-- bw_trg_deputy_gig_changed and 253's bw_deputy_request_extras, keeping 253's marker line:
-- redefined_functions.sql checks their final bodies),
-- 301 (b8 12-20 #283 #286 #287 #292: the day before, a poll's end, new band files; a line of its
-- reminder sweep, poll trigger and band-files trigger, and the triggers; it re-creates 178's
-- bw_trg_dispatch_push: redefined_functions.sql checks its final body),
-- 172 (live before this release), 173 and 170
-- (one version only, 170 frozen on main: their tables), 177 (no function: a bucket flag), 171 (its
-- final trigger, read with pg_get_triggerdef).
-- Where an earlier version differs from the final one only outside function
-- bodies, the object proof reads that difference instead: 180 the column
-- committed_at (earlier: prepared_at), 184 push_tokens.uid_gated, 195 the
-- policy role (TO authenticated), 191 the quote guard its DO block adds to
-- bw_stage_clock_topic_allowed once 178 is in.
--
-- Apply order (docs/release-checklist.md, "Constraints").
-- Hard (the later one raises without the earlier): 170 → 198 (and they go
-- in one transaction), 170 → 171, 178 → 182, 175 → 193, 175 → 181, 193 → 181,
-- 183 → 187, 185 → 187, 175 → 192, 194 → 192, 171 → 201, 201 → 202, 202 → 203, 205 → 206, 178 → 207, 208 → 209, 211 → 212, 211 → 213, 203 → 215, 207 → 221, 183 → 217, 178 → 223, 221 → 223, 173 → 229, 221 → 231, 209 → 300, 209 → 362.
-- Soft (no raise): 180 → 197, 192 → 193, 183 → 185 → 186 → 187,
-- 175 → 178 → 193, 178 → 191, 205 → 208, 206 → 208. A row can be true out of order;
-- 175 → 178 → 193, 178 → 191, 205 → 208, 206 → 208, 206 → 209, 217 → 218, 190 → 219, 191 → 219, 180 → 219. A row can be true out of order;
-- redefined_functions.sql catches a wrong live body.
-- The source column: the PR whose branch head the markers were taken from.
--
-- applied = true: in. false: not in. A migration half applied can't happen
-- (each runs in one transaction).
WITH col(t, c) AS (
  SELECT table_name::text, column_name::text FROM information_schema.columns WHERE table_schema = 'public'
),
fn(n) AS (
  SELECT p.proname::text FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
),
body(n, src) AS (
  SELECT p.proname::text, p.prosrc FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
),
-- One row per marker: migration, function, a line of its final body.
-- The rows of app_flags (173), read as text: naming the table would stop the whole check on a database without it.
flag AS (SELECT CASE WHEN to_regclass('public.app_flags') IS NULL THEN '{}'::text[]
                     ELSE xpath('//key/text()', query_to_xml('SELECT key FROM public.app_flags', true, false, ''))::text[] END AS keys),
marker(m, f, txt) AS (VALUES
  ('209', 'bw_rider_view', '''monitor_mixes'', s.monitor_mixes,'),
  -- (209's stage_units line is gone from bw_rider_view: 362 rewrites it, its proof is 362's own marker below)
  ('209', 'bw_trg_event_copy_band_stage', 'OR jsonb_array_length(b.monitor_mixes) > 0)'),
  -- an earlier 209 swallowed a failed copy in silence: the final one warns
  ('209', 'bw_trg_event_copy_band_stage', 'RAISE WARNING ''bw_trg_event_copy_band_stage: %'', SQLERRM;'),
  ('198', 'bw_live_pack_can_hold', 'AND (p_user_id = auth.uid() OR public.bw_is_band_admin(e.band_id))'),
  ('198', 'bw_live_pack_on', 'RAISE WARNING ''bw_live_pack_on: % (%), treated as on'', SQLERRM, SQLSTATE;'),
  ('198', 'bw_live_pack_invite_row', 'IF NOT public.bw_live_pack_on() THEN RETURN; END IF;'),
  ('198', 'bw_live_pack_invite_sweep', 'EXIT WHEN NOT public.bw_live_pack_on();'),
  ('198', 'bw_live_pack_refresh_targets', 'AND ((coalesce(p.live_pack_auto, false) AND public.bw_live_pack_on())'),
  ('198', 'bw_live_pack_refresh_flush', 'v_off := v_off OR NOT public.bw_live_pack_on();'),
  ('198', 'bw_live_pack_refresh_flush', 'CONTINUE WHEN NOT EXISTS (SELECT 1 FROM public.bw_live_pack_window_events(q.event_id));'),
  ('198', 'bw_live_pack_remind', 'IF NOT public.bw_live_pack_on() THEN RETURN false; END IF;'),
  ('198', 'bw_live_pack_keep', 'WHEN auth.uid() IS NULL OR cardinality(coalesce(p_event_ids, ''{}''::uuid[])) > 500 THEN NULL'),
  ('174', 'bw_report_client_error', 'IF auth.uid() IS NULL OR p_message IS NULL OR btrim(p_message) = '''' THEN'),
  ('174', 'bw_report_client_error', 'left(public.bw_client_error_scrub(left(p_app_version, 200)), 40),'),
  ('194', 'bw_write_chat_notices', 'AND public.bw_chat_push_claim_free(public.bw_try_timestamptz(n.data ->> ''push_claimed_at''))'),
  ('194', 'bw_chat_push_claim_free', 'OR p_claimed > now() + interval ''1 minute'';'),
  ('194', 'bw_release_chat_notice_claims', 'WHERE n.id = ANY (coalesce(p_ids, ''{}''::uuid[]))'),
  ('194', 'bw_claim_chat_push_only', 'AND public.bw_chat_push_claim_free(l.claimed_at)'),
  ('194', 'bw_chat_preview', 'SELECT coalesce(nullif(public.bw_js_left(coalesce(p_content, ''''), 120), ''''), ''New message'');'),
  ('194', 'bw_chat_preview_in', '{"it":"Nuovo messaggio","es":"Nuevo mensaje"'),
  ('184', 'bw_revoke_push_token', 'AND (p_registered_at IS NULL OR updated_at = p_registered_at);'),
  ('184', 'bw_register_push_token_stamped', 'ELSIF length(v_secret) < 32 OR length(v_secret) > 256 THEN'),
  ('184', 'bw_revoke_push_token', 'WHERE token = p_token AND user_id = p_user_id AND coalesce(is_active, true)'),
  ('184', 'bw_revoke_push_token', 'WHERE token = p_token AND user_id = p_user_id AND updated_at = p_registered_at'),
  ('184', 'bw_revoke_push_token', 'goes off) and the stamp (no updated_at bump, as send-push switches'),
  ('175', 'bw_chat_recipient_ids', 'FROM ok WHERE user_id IS DISTINCT FROM p_sender'),
  ('175', 'bw_event_recipient_ids', 'AND lower(btrim(coalesce(status::text, ''invited''))) NOT IN (''declined'', ''dropped_out'', ''removed'')'),
  ('175', 'bw_chat_row_ok', 'SELECT ch.type::text AS type, ch.band_id, ch.event_id INTO c FROM chats ch WHERE ch.id = p_chat_id;'),
  ('176', 'bw_quote_link_doc_id', 'md5(concat_ws(''|'', ''doc'', p_link.token, p_link.version, p_link.pdf_url))'),
  ('176', 'bw_quote_link_doc_id', 'CASE WHEN lower(btrim(p_link.status::text)) = ''accepted'''),
  ('178', 'bw_event_quote_hidden', 'OR public.bw_is_band_admin(e.band_id, auth.uid())))'),
  ('178', 'bw_event_quote_hidden', 'OR EXISTS (SELECT 1 FROM event_members em WHERE em.event_id = e.id AND em.user_id = auth.uid()))'),
  ('178', 'bw_trg_date_hold_quote_moved', 'AND ((NEW.event_date IS DISTINCT FROM OLD.event_date AND NEW.event_date IS NOT NULL AND e.event_date IS DISTINCT FROM NEW.event_date)'),
  ('178', 'bw_date_hold_sweep', 'AND NOT EXISTS (SELECT 1 FROM event_date_holds h WHERE h.event_id = e.id AND h.released_at IS NULL)'),
  ('178', 'bw_quote_private_period', 'v_end := clock_timestamp();'),
  ('180', 'bw_mark_chat_read', 'to_regprocedure(''public.bw_chat_scope_ok_for(uuid,uuid)'') IS NOT NULL'),
  ('180', 'bw_account_deletion_polls', 'updated_at = CASE WHEN cardinality(array_remove(array_remove(rp.invited_user_ids, p_uid), NULL)) = 0'),
  ('180', 'bw_account_storage_versions', 'AND o.name LIKE replace(replace(replace(trim(trailing ''/'' from $2), ''\'', ''\\''), ''%'', ''\%''), ''_'', ''\_'') || ''/%'''),
  ('192', 'bw_purge_chat_notices', 'FROM jsonb_to_recordset(p_gone) AS g(chat_id uuid)) AS e'),
  ('192', 'bw_purge_chat_notices', 'AND public.bw_chat_notice_shows(n.body, n.data, m.content)'),
  ('192', 'bw_trg_messages_edit_notices', 'PERFORM pg_advisory_xact_lock(hashtextextended(''bw_chat_notices:'' || NEW.chat_id::text, 0));'),
  ('192', 'bw_trg_messages_edit_notices', 'AND coalesce(public.bw_chat_scope_ok_for(NEW.chat_id, n.user_id), false));'),
  ('192', 'bw_write_chat_notices', 'AND coalesce(public.bw_chat_scope_ok_for(v_chat, n2.user_id), false)'),
  ('192', 'bw_claim_chat_push_only', 'AND coalesce(public.bw_chat_scope_ok_for((SELECT m3.chat_id FROM messages m3 WHERE m3.id = p_message_id), u), false)'),
  ('193', 'bw_open_group_chat', 'IF to_regprocedure(''public.bw_chat_scope_ok_for(uuid, uuid)'') IS NOT NULL THEN'),
  ('193', 'bw_trg_chats_one_group_chat', 'OR public.bw_chat_joinable_rule(NEW.type::text, v_rule_band, NEW.event_id, auth.uid()) THEN'),
  ('181', 'bw_trg_event_member_left_chat', 'AND NOT coalesce(public.bw_chat_scope_ok(c.type::text, c.band_id, c.event_id, cp.user_id), false)'),
  ('181', 'bw_trg_event_member_left_chat', 'AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = cp.user_id);'),
  ('181', 'bw_trg_event_band_fixed', 'AND (EXISTS (SELECT 1 FROM chats c WHERE c.type::text = ''event'' AND c.event_id = OLD.id)'),
  ('182', 'bw_member_calendar_flag_shared', 'NOT review_link AND NOT review_kept'),
  ('182', 'bw_my_event_calendar_link', 'IF NOT coalesce(v_when.ok, false) THEN RETURN NULL; END IF;'),
  ('182', 'bw_event_date_deleted', 'SELECT coalesce(p_date IS NOT NULL AND jsonb_typeof(p_rule) = ''object'' AND jsonb_typeof(p_rule->''skip_dates'') = ''array'''),
  ('182', 'bw_member_calendar_event', 'AND NOT public.bw_event_quote_hidden(e.id, p_uid)'),
  ('182', 'bw_deputy_request_view', '''venue_address'', CASE WHEN r.status = ''available'' AND NOT v_cancelled THEN e.venue_address END,'),
  ('182', 'bw_deputy_request_view', 'IF v IS NOT NULL AND coalesce(v_orphan, false) AND NOT coalesce(v_hidden, false) THEN'),
  ('183', 'bw_quote_link_publish', 'BW_LINK_CHANGED: the quote link was replaced'),
  ('183', 'bw_trg_quote_recipient_changed', '''deposit_required'', ''deposit_percentage'', ''deposit_amount''];'),
  ('183', 'bw_trg_quote_totals', 'v_rate := CASE WHEN coalesce((v_new ->> ''vat_exempt'')::boolean, false) OR coalesce((v_new ->> ''reverse_charge'')::boolean, false)'),
  ('183', 'bw_quote_link_publish', 'RAISE EXCEPTION ''BW_LINK_CHANGED: the quote now goes to another client, open the quote again'' USING ERRCODE = ''40001'';'),
  ('183', 'bw_quote_link_rotate', 'reassign_guard = CASE WHEN l.recipient_changed_at IS NOT NULL AND public.bw_quote_link_current(v_link)'),
  ('183', 'bw_trg_quote_recipient_changed', 'IF v_base IS NOT NULL THEN'),
  ('185', 'bw_quote_balance_mark_sent', 'IF v_link.balance_paid_at IS NOT NULL AND v_link.balance_sent IS DISTINCT FROM v_link.balance THEN'),
  ('185', 'bw_quote_balance_mark_paid', 'balance_paid_deposit_amount = CASE WHEN v_paid THEN v_amount END,'),
  ('185', 'bw_quote_lineup_current', '(SELECT coalesce(jsonb_agg(to_jsonb(qm)), ''[]''::jsonb) FROM public.quote_musicians qm WHERE qm.quote_id = p_quote_id), v_band) THEN'),
  ('185', 'bw_quote_lock_events', 'WHERE e.band_id = v_band AND (e.id = v_linked OR e.quote_id = p_quote_id OR e.id = p_also)'),
  ('185', 'bw_quote_save_with_lineup', 'CASE WHEN (p_updates ->> ''converted_to_event_id'') ~* ''^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'''),
  ('186', 'bw_mark_event_paid', 'COALESCE(em.fee, 0) > 0'),
  ('187', 'bw_quote_link_view', '''client_name'', CASE WHEN v_signer THEN coalesce(v_link.accepted_client_name, v_client) ELSE v_client END'),
  ('187', 'bw_quote_link_view', '''balance'', CASE WHEN v_show_balance THEN v_link.balance_sent END,'),
  ('187', 'bw_quote_link_message', 'INSERT INTO public.quote_activity (quote_id, band_id, kind, body, version, link_id)'),
  ('187', 'bw_quote_link_message', 'WHERE a.link_id = v_link.id AND a.kind = ''client_message'' AND a.created_at > now() - interval ''1 hour'';'),
  ('187', 'bw_quote_link_set_outcome', 'WHERE e.id = public.bw_quote_gig_id(p_quote_id)'),
  ('187', 'bw_quote_link_set_outcome', 'PERFORM 1 FROM public.quotes q WHERE q.id = p_quote_id FOR UPDATE;'),
  ('188', 'bw_save_setlist_songs', 'AS k(id uuid, song_id uuid, pos int, set_number int, has_notes boolean, notes text'),
  ('188', 'bw_save_setlist_songs', 'FROM jsonb_to_recordset(v_plan) AS k(id uuid, pos int)'),
  ('188', 'bw_save_setlist_songs', 'FROM n JOIN prev p ON p.id = n.want AND p.song_id = n.song_id'),
  ('188', 'bw_save_setlist_songs', 'v_exp := CASE WHEN jsonb_typeof(p_expected -> ''songs'') = ''array'' THEN p_expected -> ''songs'' ELSE ''[]''::jsonb END;'),
  ('188', 'bw_setlist_song_skip_deleted', 'v_prefer := lower(coalesce(nullif(current_setting(''request.headers'', true), '''')::jsonb ->> ''prefer'', ''''));'),
  ('189', 'bw_save_song_lyrics', 'WHERE k <> ALL (v_allowed);'),
  ('190', 'bw_stage_verify_key', 'SELECT s.sign_public, s.sign_version INTO k, ver FROM public.stage_keys s'),
  ('190', 'bw_stage_set_signer', 'band := public.bw_stage_admin_band(p_event_id);'),
  ('190', 'bw_stage_set_signer', 'SET sign_public = p_public, sign_private = p_private,'),
  ('190', 'bw_stage_set_signer', 'IF NOT pg_try_advisory_xact_lock_shared(hashtextextended(''bw-stage-band:'' || band::text, 0)) THEN'),
  ('191', 'bw_stage_topic_allowed', 'RETURN public.bw_is_band_admin(band) AND public.bw_can_view_event(ev::uuid);'),
  ('191', 'bw_stage_event_hidden', 'AND NOT public.bw_stage_quote_gig(OLD.id, OLD.status::text, OLD.event_type::text, OLD.quote_id)) THEN'),
  ('191', 'bw_stage_band_going', 'PERFORM 1 FROM public.band_members m WHERE m.band_id = OLD.id ORDER BY m.id FOR UPDATE;'),
  ('191', 'bw_stage_event_going', 'PERFORM 1 FROM public.event_members m WHERE m.event_id = OLD.id ORDER BY m.id FOR UPDATE;'),
  ('195', 'bw_skip_rehearsal_date', 'This rehearsal does not repeat any more'),
  ('195', 'bw_move_rehearsal_date', 'FROM public.setlists sl WHERE sl.id = v_ev.setlist_id AND sl.band_id = v_ev.band_id;'),
  ('195', 'bw_known_tz', 'SELECT CASE WHEN p_tz IS NOT NULL AND length(p_tz) <= 50'),
  ('195', 'bw_trg_poll_options_keep_voted', 'OR EXISTS (SELECT 1 FROM public.rehearsal_poll_unavailable u WHERE u.poll_id = v_poll)) THEN'),
  ('196', 'bw_trg_rehearsal_session_guard', 'COALESCE(jsonb_typeof(NEW.summary -> ''pauses'') = ''array'', false)'),
  ('196', 'bw_trg_rehearsal_session_guard', 'AND NOT (NEW.started_at < OLD.started_at AND COALESCE(jsonb_typeof(NEW.summary -> ''pauses'') = ''array'', false)) THEN'),
  ('196', 'bw_trg_rehearsal_session_guard', 'v_old_played := CASE WHEN jsonb_typeof(OLD.summary -> ''played'') = ''array'' THEN OLD.summary -> ''played'' ELSE ''[]''::jsonb END;'),
  ('197', 'bw_trg_song_file_not_removed', 'WHERE o.band_id = NEW.band_id AND o.id IS DISTINCT FROM NEW.id'),
  ('197', 'bw_song_file_adopt_repoint', 'OR coalesce(v_parts[4], '''') NOT IN (''audio'', ''chart'') OR coalesce(v_parts[5], '''') = '''' THEN'),
  ('197', 'bw_song_files_claim_for', 'AND (p_check OR (p_band_id IS NOT NULL AND split_part(substr(x, length(''sb://song-files/'') + 1), ''/'', 1) = p_band_id::text))'),
  ('197', 'bw_song_file_sweep_list', 'RAISE LOG ''bw_song_file_sweep_list: repair of band % skipped this visit: %'', p_band_id, SQLERRM;'),
  ('197', 'bw_song_file_sweep_list', 'SET audio_url = CASE WHEN s.audio_url = ''sb://song-files/'' || f.a_from THEN ''sb://song-files/'' || f.a_dest ELSE s.audio_url END,'),
  ('211', 'bw_quote_invoice_assign', 'USING ERRCODE = ''P0001'', HINT = ''BW_INVOICE_DATE_ORDER'';'),
  ('212', 'bw_event_payment_days', 'IF TG_OP = ''INSERT'' OR NOT coalesce(OLD.deposit_paid, false) THEN'),
  ('212', 'bw_money_overview', 'AND coalesce(em.paid_on, public.bw_money_day(em.paid_at)) BETWEEN p_from AND p_to)'),
  ('213', 'bw_set_w9_on_file', 'v_today date := public.bw_money_today();'),
  ('217', 'bw_client_sends', 'FROM quote_link_retired r WHERE r.band_id = p_band_id AND r.sent_at IS NOT NULL'),
  ('217', 'bw_trg_plan_contracts', 'AND NOT public.bw_client_engagement_sent(NEW.band_id, COALESCE(NEW.event_id::text, ''contract:'' || NEW.id::text)) THEN'),
  ('217', 'bw_quote_link_mark_sent', 'AND NOT public.bw_client_engagement_sent(v_band, public.bw_client_engagement_of_quote(p_quote_id)) THEN'),
  ('218', 'bw_band_plan_usage', 'FROM unnest(ARRAY[''client_events_month'', ''admins'', ''storage_mb'']) AS k;'),
  ('219', 'bw_stage_topic_allowed', 'IF public.bw_is_stage_manager(ev::uuid) THEN'),
  ('219', 'bw_stage_admin_band', 'IF band IS NULL OR NOT (public.bw_is_band_admin(band) OR public.bw_is_stage_manager(p_event_id)) THEN'),
  ('219', 'bw_stage_set_signer', 'AND (COALESCE(is_admin, false) OR e.stage_manager_user_id = auth.uid())'),
  ('219', 'bw_stage_manager_left', 'WHERE e.band_id = OLD.band_id AND e.stage_manager_user_id = OLD.user_id;'),
  ('223', 'bw_member_stats', 'EXISTS (SELECT 1 FROM payout_receipts pr WHERE pr.event_id = em.event_id AND pr.user_id = em.user_id) AS closed,'),
  ('229', 'bw_store_banner', '''android'', coalesce((SELECT f.enabled FROM public.app_flags f WHERE f.key = ''store_banner_android''), false)'),
  ('240', 'bw_billing_apply', 'v_sku := public.bw_billing_sku_for_price(p_event ->> ''price_id'');'),
  ('242', 'bw_trg_plan_contracts', 'PERFORM public.bw_client_send_lock(NEW.band_id);'),
  ('242', 'bw_quote_link_mark_sent', 'PERFORM public.bw_client_send_lock(v_band);'),
  ('231', 'bw_shares_event', 'AND public.bw_is_band_member(e.band_id, b.user_id)'),
  ('231', 'bw_lineup_names', 'AND lower(btrim(pr.full_name)) IS DISTINCT FROM lower(split_part(coalesce(pr.email, ''''), ''@'', 1))'),
  ('232', 'bw_band_invitations', 'THEN left(split_part(bi.email, ''@'', 1), 2) || ''•••@'' || split_part(bi.email, ''@'', 2)'),
  ('233', 'bw_trg_quote_notification_text', 'AND public.bw_is_band_admin(q.band_id, NEW.user_id);'),
  ('233', 'bw_deputy_request_reply', 'SELECT * INTO v_row FROM public.deputy_requests WHERE token = p_token FOR UPDATE;'),
  ('235', 'bw_live_pack_mark_stale', 'OR (p_song_id IS NOT NULL AND e.setlist_id IS NOT NULL AND EXISTS ('),
  ('235', 'bw_trg_live_pack_stale_song', 'WHERE o -> k IS DISTINCT FROM n -> k'),
  ('241', 'bw_billing_apply', 'OR (a.last_event_at = v_at AND a.status = ''ended'' AND v_status <> ''ended'')) THEN'),
  ('243', 'bw_billing_apply', 'AND (o.payer_user_id::text = ANY (COALESCE(v_from, ''{}'')) OR o.provider_customer_id = ANY (COALESCE(v_from, ''{}'')))'),
  ('244', 'bw_billing_apply', 'v_flags := array_append(v_flags, ''band_granted'');'),
  ('244', 'bw_billing_reconcile', 'PERFORM public.bw_billing_attach_waiting(r.band_id);'),
  ('244', 'bw_checkout_offer', 'v_reason := ''nothing_to_cover'';'),
  ('245', 'bw_quote_link_respond', 'p_option => NULL::text);'),
  ('246', 'bw_trg_quote_accepted_notify', 'CROSS JOIN LATERAL (SELECT public.bw_quote_accept_lang(bm.user_id) AS lang) l'),
  ('246', 'bw_my_quote_reminders', 'AND (p.k <> ''create_gig'' OR coalesce(p.gstatus, '''') NOT IN (''confirmed'', ''completed''))'),
  ('248', 'bw_band_free_slots', 'JOIN public.member_busy_days d ON d.user_id = m.user_id AND d.day BETWEEN p_from AND p_to'),
  ('250', 'bw_create_gig_series', 'v_ids := public.bw_series_add_nights(v_id, v_dates);'),
  ('250', 'bw_update_gig_series', 'PERFORM public.bw_series_bulk(s.id, true);'),
  ('253', 'bw_deputy_request_reply', 'PERFORM public.bw_deputy_booked_notify(v_row.id);'),
  ('253', 'bw_deputy_request_extras', 'v_out := jsonb_build_object(''covered'', v_row.status = ''cancelled'' AND v_row.closed_reason = ''covered'');'),
  ('254', 'bw_flag_payout', 'IF v_last IS NULL OR v_last < v_at - interval ''20 hours'' THEN'),
  ('254', 'bw_trg_plan_admins', 'IF TG_OP = ''UPDATE'' AND EXISTS (SELECT 1 FROM band_admin_handover_marks h'),
  ('255', 'bw_trg_touch_band_file', 'NEW.ref := OLD.ref;'),
  ('257', 'bw_trg_stage_manager_notify', 'IF v_who IS NOT DISTINCT FROM auth.uid() THEN RETURN NEW; END IF;'),
  ('258', 'bw_reask_lineup', 'SET status = ''pending'', responded_at = NULL'),
  ('252', 'bw_delete_chat_history', '252: remove from my list only; nobody''s messages are deleted.'),
  ('256', 'bw_decide_join_request', 'IF NOT public.bw_is_band_admin(v_req.band_id, v_uid) THEN'),
  ('256', 'bw_trg_decline_notification_title', ' ne pourra pas venir'),
  ('259', 'bw_trg_event_reask', 'v_today date := (now() AT TIME ZONE public.bw_band_time_zone(NEW.band_id))::date;'),
  ('259', 'bw_trg_stage_manager_notify', 'IF v_date IS NOT NULL AND v_date < (now() AT TIME ZONE public.bw_band_time_zone(NEW.band_id))::date THEN RETURN NEW; END IF;'),
  ('259', 'bw_series_add_nights', 'WHERE m.series_id = p_series AND public.bw_is_band_member(s.band_id, m.user_id);'),
  ('260', 'bw_create_gig_series', 'INSERT INTO gig_series_requests (request_id, user_id, result) VALUES (p_request_id, auth.uid(), v_done);'),
  ('260', 'bw_extend_gig_series', 'IF (v_done ? ''first'') OR (v_done ->> ''series_id'') IS DISTINCT FROM s.id::text THEN'),
  ('261', 'bw_quote_link_respond', '261: the six-argument respond checks the stored option.'),
  ('261', 'bw_close_unconfirmed_payout', 'RAISE EXCEPTION ''The musician says this payout has not arrived'' USING ERRCODE = ''BW223'';'),
  ('261', 'bw_quote_confirm_gig', 'fee = CASE WHEN q.total IS NOT NULL AND lower(coalesce(q.status, '''')) = ''accepted'' THEN q.total ELSE e.fee END,'),
  ('261', 'bw_band_free_slots', 'SELECT d.user_id, (d.day - 1)::date, 1440, 2880'),
  ('261', 'bw_trg_event_band_currency', 'SELECT upper(btrim(b.pricing_currency)) INTO v_cur FROM public.bands b WHERE b.id = NEW.band_id;'),
  ('263', 'bw_series_notify', 'IF v_args ? ''removed_list'' THEN'),
  ('263', 'bw_update_gig_series', 'CASE WHEN v_fee THEN to_jsonb(v_night_fee) END,'),
  ('263', 'bw_gig_series_defaults', 'INTO v_band, v FROM gig_series s WHERE s.id = p_series_id;'),
  ('263', 'bw_series_defaults_text', 'SELECT jsonb_build_array(s.start_time, s.end_time, s.night_fee,'),
  ('263', 'bw_series_end_plan_key', 'e.venue_name, e.title, p.cancel) ORDER BY p.event_id), ''[]''::jsonb))::text)'),
  ('263', 'bw_series_labels', 'AND (o.title IS NOT DISTINCT FROM e.title OR coalesce(btrim(o.venue_name), '''') <> coalesce(btrim(e.venue_name), '''')))'),
  ('263', 'bw_answer_gig_series', 'RETURN public.bw_series_answer(p_series_id, NULL, p_cant, p_today);'),
  ('263', 'bw_answer_gig_series_invite', 'RETURN public.bw_series_answer(p_series_id, p_event_ids, p_cant, p_today);'),
  ('263', 'bw_series_answer', 'v_today := public.bw_series_band_today(s.band_id);'),
  ('263', 'bw_end_gig_series', 'PERFORM 1 FROM events e WHERE e.series_id = s.id ORDER BY e.id'),
  ('263', 'bw_end_gig_series_preview', 'v_kept := public.bw_series_end_kept(s.id, s.band_id, v_cut);'),
  ('263', 'bw_extend_gig_series', 'IF nullif(current_setting(''bw.extend_first'', true), '''') IS NOT NULL THEN'),
  ('263', 'bw_extend_gig_series_from', 'RETURN public.bw_extend_gig_series(p_series_id, p_until, p_count, p_request_id);'),
  ('263', 'bw_trg_event_band_currency', 'NEW.currency := CASE WHEN v_cur ~ ''^[A-Z]{3}$'' THEN v_cur ELSE ''EUR'' END;'),
  ('263', 'bw_trg_event_series_band', 'RAISE EXCEPTION ''residency_series_band'' USING ERRCODE = ''23514'';'),
  ('264', 'bw_quote_link_respond', '264: a choosable option needs its price, and the quote''s tax and deposit as they are now.'),
  ('264', 'bw_event_booked_subs', 'OR (public.bw_is_band_member(v_band, auth.uid())'),
  ('264', 'bw_trg_payout_sent', 'public.bw_payout_note_money(NEW.fee, v_band, NEW.event_id)'),
  ('264', 'bw_trg_payout_received', 'public.bw_payout_note_money(v_fee, v_band, NEW.event_id)'),
  ('264', 'bw_flag_payout', 'public.bw_payout_note_money(v_fee, v_band, p_event_id)'),
  ('264', 'bw_payout_note_money', 'RETURN public.bw_payout_note_amount(p_amount, p_band_id);'),
  ('264', 'bw_event_confirm_as_gig', 'v_res := public.bw_quote_confirm_gig(v_quote);'),
  ('264', 'bw_event_unconfirm_gig', 'RETURN jsonb_build_object(''event_id'', p_event_id, ''undone'', true);'),
  ('264', 'bw_quote_balance_publish_checked', '264: the balance published only on the link its sheet read.'),
  ('264', 'bw_trg_join_requests_follow_invite', 'SELECT array_agg(id) INTO v_ids FROM done;'),
  ('264', 'bw_email_invite_sweep', 'AND i.status = ''pending'' AND i.expires_at IS NOT NULL AND i.expires_at <= now()'),
  ('264', 'bw_decide_join_request', 'SELECT r.invitation_id INTO v_inv_id FROM band_join_requests r WHERE r.id = p_request_id;'),
  ('265', 'bw_answer_own_invite', 'WHERE r.member_id = EXCLUDED.member_id;'),
  ('265', 'bw_trg_event_invite_refresh', 'AND NOT (coalesce(n.data ->> ''residency'', '''') = ''true'' OR n.data ? ''event_ids'')'),
  ('266', 'bw_quote_link_respond', '266: the page''s date and times must still be the quote''s.'),
  ('267', 'bw_review_song_suggestion', 'IF p_applied = ''{}''::jsonb THEN'),
  -- 288 re-creates 273's text trigger (the no-time line); 273's marker is its time line, which stays.
  ('273', 'bw_trg_app_notification_text', 'v_time := left(coalesce(nullif(d ->> ''event_time'', ''''), to_char(v_ev_start, ''HH24:MI'')), 5);'),
  ('288', 'bw_trg_app_notification_text', 'v_body := replace(regexp_replace(v_body, '' (alle|a las|à|um|às) '' || chr(1), '' ('' || v_tbd || '')''), chr(1), '''');'),
  ('288', 'bw_trg_app_notification_text', 'v_until := CASE WHEN nullif(d -> ''repeat'' ->> ''until'', '''') IS NOT NULL'),
  ('288', 'bw_trg_app_notification_text', 'v_every := CASE d -> ''repeat'' ->> ''every'''),
  ('291', 'bw_trg_gig_back_rehearsals', 'v_missed := v_missed || r;'),
  ('291', 'bw_trg_gig_back_rehearsals_lock', 'WHERE q.event_id = NEW.id OR q.closed_with_gig = NEW.id ORDER BY q.id FOR UPDATE;'),
  ('291', 'bw_trg_gig_back_rehearsals', 'e.event_date, e.date) > q.closed_gig_day, false)'),
  ('291', 'bw_trg_gig_back_rehearsals', 'IF public.bw_event_deputy_hidden(NEW.id) THEN RETURN NEW; END IF;'),
  ('291', 'bw_trg_poll_ask_subs', 'g.id = NEW.for_event_id AND g.status IN (''cancelled'', ''draft'')'),
  ('291', 'bw_rehearsal_invite_subs', '(g.status IN (''cancelled'', ''draft'') OR public.bw_event_deputy_hidden(g.id))'),
  ('291', 'bw_rehearsal_invite_subs', 'v_channel := public.bw_sub_rehearsal_notify((v_one ->> ''request_id'')::uuid, ''rehearsal'', NULL,'),
  ('291', 'bw_trg_rehearsal_subs_changed', 'PERFORM public.bw_sub_rehearsal_date(r.id, v_day::date, NOT v_restoring, v_to);'),
  ('291', 'bw_trg_sub_rehearsal_heard', 'ON CONFLICT (request_id, day) DO UPDATE SET heard_off = EXCLUDED.heard_off WHERE NOT l.tell;'),
  ('291', 'bw_sub_rehearsal_date', 'AND (o.claimed_at > now() - interval ''10 minutes'' OR o.attempts BETWEEN 1 AND 4)'),
  ('291', 'bw_deputy_poll_answer', 'ON CONFLICT (poll_id, request_id) DO UPDATE SET option_ids = EXCLUDED.option_ids, answered_at = now();'),
  ('291', 'bw_trg_rehearsal_songs_added', 'WHERE e.setlist_id IN (SELECT DISTINCT a.setlist_id FROM added a)'),
  ('291', 'bw_close_gig_rehearsals', 'WHERE e.id = q.event_id AND e.for_event_id = p_gig_id AND e.event_type = ''rehearsal'''),
  ('291', 'bw_trg_poll_gone_subs', 'PERFORM public.bw_sub_rehearsal_notify(r.id, ''poll_gone'', NULL, jsonb_build_object(''poll_id'', OLD.id));'),
  ('291', 'bw_poll_subs_to_tell', 'AND o.replaced_at IS NULL AND (o.reason <> ''obsolete'' OR o.told_at IS NOT NULL OR o.sent_at IS NOT NULL OR o.claimed_at IS NOT NULL))'),
  ('291', 'bw_rehearsal_invite_subs', 'PERFORM pg_advisory_xact_lock(hashtextextended(''bw_rehearsal_invite:'' || p_event_id::text, 0));'),
  ('291', 'bw_guard_task_people', '(public.bw_can_manage_event(OLD.event_id) AND public.bw_can_manage_event(NEW.event_id))'),
  ('291', 'bw_deputy_request_rehearsal', 'JOIN public.songs s ON s.id = ss.song_id AND s.band_id = v_ev.band_id'),
  ('291', 'bw_trg_task_assignees_notify', 'AND (TG_OP = ''INSERT'' OR NOT (x = ANY (coalesce(OLD.assignee_ids, ''{}''::uuid[]))))'),
  ('291', 'bw_poll_subs_to_tell', 'OR EXISTS (SELECT 1 FROM public.rehearsal_poll_sub_answers a WHERE a.poll_id = v.id AND a.request_id = q.id))'),
  ('299', 'bw_trg_message_file', 'IF coalesce(NEW.deleted, false) OR coalesce(OLD.deleted, false) THEN'),
  ('299', 'bw_chat_files_orphans', 'OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id::text = split_part(o.name, ''/'', 2))'),
  ('299', 'bw_chat_files_cleanup_dispatch', 'IF NOT EXISTS (SELECT 1 FROM public.bw_chat_files_orphans(1)) THEN'),
  ('268', 'bw_my_quote_reminders', 'AND (p.gid IS NOT NULL OR p.retired IS NULL)'),
  ('268', 'bw_trg_quote_gig_retired', 'AND (q.converted_to_event_id = OLD.id OR q.id = OLD.quote_id)'),
  ('268', 'bw_trg_quote_new_not_retired', 'NEW.gig_retired_at := NULL;'),
  ('269', 'bw_answer_own_invite', 'RETURN jsonb_build_object(''result'', ''cancelled'', ''member'', public.bw_own_answer_row(m.id));'),
  ('293', 'bw_trg_member_role_notify', 'IF auth.uid() IS NOT DISTINCT FROM NEW.user_id THEN RETURN NEW; END IF;'),
  ('293', 'bw_trg_invite_declined_notify', 'IF NEW.invited_by IS NOT NULL AND public.bw_is_band_admin(NEW.band_id, NEW.invited_by) THEN'),
  ('293', 'bw_trg_invite_declined_notify', 'AND lower(btrim(p.full_name)) IS DISTINCT FROM lower(split_part(NEW.email, ''@'', 1))'),
  ('293', 'bw_trg_invite_accepted_details', 'AND nullif(btrim(m.instrument), '''') IS NULL;'),
  ('270', 'bw_deputy_request_reply', 'WHERE r.id <> v_row.id AND r.status = ''available'' AND r.deputy_id IS NOT NULL'),
  ('270', 'bw_trg_deputy_deleted_free_spots', 'WHERE r.deputy_id = OLD.id AND r.status IN (''pending'', ''maybe'', ''available'', ''unavailable'')'),
  ('270', 'bw_trg_deputy_request_cancelled', 'IF coalesce(current_setting(''bw.deputy_deleting'', true), '''') = ''1'' THEN RETURN NEW; END IF;'),
  ('270', 'bw_trg_deputy_removed_text', 'WHEN ''pt'' THEN ''Seus pedidos para '' || v_n || '' datas foram retirados.'''),
  ('271', 'bw_quote_save_musicians', 'WHERE e.ord < x.ord'),
  ('289', 'bw_answer_gig_series_seen', 'RETURN jsonb_build_object(''nights'', 0, ''in'', 0, ''out'', 0, ''moved'', v_moved);'),
  ('289', 'bw_answer_gig_series_seen', 'ORDER BY e.id FOR NO KEY UPDATE;'),
  ('280', 'bw_checkout_offer', 'AND NOT public.bw_founding_grant_open(bp.grant_reason, p_band_id, now())'),
  ('280', 'bw_billing_apply', 'AND NOT public.bw_founding_grant_open(bp.grant_reason, v_band, now()) THEN'),
  ('280', 'bw_billing_attach_waiting', 'WHERE pf.band_id = p_band_id AND public.bw_founding_window_open(p_band_id, now())'),
  ('280', 'bw_bandleader_sync', 'public.bw_founding_sole_admin(b.id, a.payer_user_id))'),
  ('280', 'bw_bandleader_offer', 'public.bw_founding_sole_admin(b.id, v_uid)'),
  ('280', 'bw_billing_apply', 'AND public.bw_founding_window_open(v_band, v_decide_at)'),
  ('280', 'bw_billing_apply', 'AND e.payload ->> ''kind'' = ''record'' AND e.payload ->> ''subscription_id'' = v_sub'),
  ('280', 'bw_billing_apply', 'AND NOT public.bw_founding_window_open(v_band, v_at) THEN'),
  ('280', 'bw_bandleader_offer', 'b.id = ANY (COALESCE(v_listed, ''{}''))'),
  ('280', 'bw_billing_apply', 'v_fresh := a.id IS NULL OR a.plan IS DISTINCT FROM prod.plan OR COALESCE(v_lapsed, false);'),
  ('280', 'bw_billing_apply', 'WHEN v_end_reason = ''BILLING_ERROR'' THEN v_at > v_end_at + interval ''60 days'''),
  ('280', 'bw_billing_apply', 'WHEN COALESCE(v_end_reason, ''UNKNOWN'') = ''UNKNOWN'' THEN false'),
  ('280', 'bw_checkout_offer', 'AND public.bw_founding_window_open(p_band_id, now());'),
  ('280', 'bw_billing_reconcile', 'PERFORM public.bw_billing_attach_waiting(x.band_id) FROM band_plans x WHERE x.billing_account_id = r.id;'),
  ('281', 'bw_undo_payout_received', 'c_window CONSTANT interval := interval ''10 minutes'';'),
  ('300', 'bw_trg_event_stage_revision', 'IF v_content AND OLD.venue_agreed AND NEW.venue_agreed THEN'),
  ('300', 'bw_save_event_stage', 'IF v_row.revision IS DISTINCT FROM p_expected THEN'),
  ('300', 'bw_trg_event_stage_revision', 'AND coalesce(current_setting(''bw.stage_save'', true), '''') <> ''1'' THEN'),
  ('300', 'bw_save_event_stage', 'PERFORM set_config(''bw.stage_save'', ''1'', true);'),
  ('300', 'bw_trg_event_stage_revision', 'IF NEW.updated_by IS NOT NULL THEN'),
  ('300', 'bw_trg_rider_version_unmark', 'UPDATE public.event_stage s SET agreed_reset_at = NULL'),
  ('300', 'bw_rider_answer', 'WHERE s.event_id = v_c.event_id AND s.agreed_reset_at > v_last.created_at) THEN'),
  ('300', 'bw_rider_answer', 'IF p_seen <> public.bw_rider_seen_key(v_c.id) THEN'),
  ('300', 'bw_rider_answer_view', '|| jsonb_build_object(''seen'', public.bw_rider_seen_key(v_id));'),
  ('303', 'bw_can_add_chat_participant', 'coalesce(c.created_by = actor, false)'),
  ('294', 'bw_trg_quote_accepted_notify', 'PERFORM public.bw_quote_tell_date_confirmed(NEW.id, v_actor);'),
  ('294', 'bw_my_quote_reminders', 'AND (p.k <> ''date_confirmed'' OR coalesce(p.gstatus, '''') IN (''confirmed'', ''completed''))'),
  ('294', 'bw_trg_quote_gig_confirmed_notify', 'PERFORM public.bw_quote_tell_date_confirmed(r.id, auth.uid());'),
  ('294', 'bw_quote_mark_outcome', 'RAISE EXCEPTION ''This quote was answered meanwhile'' USING ERRCODE = ''BWQ21'';'),
  ('294', 'bw_quote_outcome_undo', 'RETURN jsonb_build_object(''undone'', false, ''reason'', ''changed'');'),
  ('294', 'bw_quote_tell_date_confirmed', 'AND n.reference_type = ''date_hold'' AND n.type = ''date_hold_released'''),
  ('294', 'bw_quote_outcome_undo', 'UPDATE public.event_date_holds h SET released_at = NULL, release_reason = NULL'),
  ('294', 'bw_quote_tell_date_confirmed', 'AND n.created_at >= (SELECT h.announced_at FROM public.event_date_holds h WHERE h.event_id = v_gig));'),
  ('294', 'bw_quote_mark_outcome', 'SELECT jsonb_build_object(''existed'', true, ''confirmed_once_at'', h.confirmed_once_at,'),
  ('294', 'bw_quote_outcome_undo', 'IF now() - v_row.created_at > interval ''10 minutes'' THEN'),
  ('294', 'bw_quote_outcome_undo', 'RETURN jsonb_build_object(''undone'', false, ''reason'', ''too_late'');'),
  ('294', 'bw_quote_outcome_undo', 'p_undo := v_row.record;'),
  ('294', 'bw_quote_outcome_undo', 'release_reason = ho ->> ''release_reason'','),
  ('294', 'bw_quote_mark_outcome', 'VALUES (v_activity, p_quote_id, v_band, auth.uid(), v_now, v_rec);'),
  ('294', 'bw_quote_outcome_undo', 'private_periods = nullif(ho ->> ''private_periods'', '''')::tstzmultirange'),
  ('294', 'bw_quote_mark_outcome', 'DELETE FROM public.quote_outcome_undo u WHERE u.band_id = v_band AND u.created_at < v_now - interval ''1 hour'';'),
  ('294', 'bw_event_revert_to_quote', 'RETURN jsonb_build_object(''event_id'', p_event_id, ''undone'', false, ''reason'', ''deposit_paid'');'),
  ('295', 'bw_quote_link_send_failed', 'v_link.last_emailed_at >= v_act.created_at - interval ''5 seconds'' THEN'),
  ('297', 'bw_contract_share_link', 'RAISE EXCEPTION ''A rider has its own web link'' USING ERRCODE = ''22023'';'),
  ('297', 'bw_contract_share_link', 'IF v_token IS NULL OR v_emailed <> v_email THEN'),
  ('297', 'bw_contract_view', 'IF v_c.view_token_email <> lower(btrim(coalesce(v_c.client_email, ''''))) THEN RETURN NULL; END IF;'),
  ('297', 'bw_contract_view', 'IF v_c.status = ''draft'' AND v_c.sent_at IS NOT NULL THEN'),
  ('297', 'bw_contract_email_begin', 'ON CONFLICT (band_id, day) DO UPDATE SET n = d.n + 1 WHERE d.n < v_cap'),
  ('297', 'bw_contract_email_begin', 'ON CONFLICT (user_id, day) DO UPDATE SET n = u.n + 1 WHERE u.n < v_user_cap'),
  ('297', 'bw_contract_email_begin', 'PERFORM public.bw_plan_guard_core(c.band_id, ''client_events_month'', 1 + v_inflight);'),
  ('297', 'bw_contract_email_begin', 'SELECT count(DISTINCT COALESCE(o.event_id::text, ''contract:'' || o.id::text))::integer INTO v_inflight'),
  ('297', 'bw_contract_email_release', 'WHERE id = p_contract_id AND emailed_at = p_at'),
  ('297', 'bw_contract_email_release', 'WHEN view_token = p_token THEN p_prev_token_email ELSE view_token_email END'),
  ('297', 'bw_contract_view', 'AND c.view_token = p_token'),
  ('297', 'bw_contract_view', 'AND (c.view_token_email IS NULL OR c.view_token_email = lower('),
  ('297', 'bw_contract_email_release', 'WHEN view_token = p_token AND p_prev_token IS NOT NULL THEN p_prev_token ELSE view_token END'),
  ('297', 'bw_contract_email_done', 'PERFORM public.bw_plan_guard_core(c.band_id, ''client_events_month'', 1);'),
  ('297', 'bw_contract_email_done', 'RETURN jsonb_build_object(''ok'', false, ''code'', ''plan_limit'');'),
  ('297', 'bw_plan_guard_core', 'IF p_band_id IS NULL THEN'),
  ('297', 'bw_trg_contract_server_cols', 'IF current_user IN (''authenticated'', ''anon'') THEN'),
  ('282', 'bw_save_event_fees', 'WHERE m.user_id IS NULL OR COALESCE(m.fee, 0) <> round(COALESCE(r.expected, 0), 2)) THEN'),
  ('282', 'bw_save_event_fees', 'WHERE COALESCE(m.fee, 0) <> round(COALESCE(r.fee, 0), 2)) THEN'),
  ('282', 'bw_save_event_fees', 'WHERE s.request_id = p_request AND s.event_id = p_event_id AND s.user_id = v_uid) THEN'),
  ('292', 'bw_deputy_request_open', '292 (case 197): the sub said yes to this fee, part and spot: they stay.'),
  ('292', 'bw_deputy_request_move', 'PERFORM set_config(''bw.deputy_moving'', ''1'', true);'),
  ('292', 'bw_trg_band_member_left_spots', '292 (cases 192, 289): their answers for the band''s events still to come'),
  ('292', 'bw_trg_deputy_withdrawn_email', 'IF NOT (NEW.status = ''cancelled'' AND OLD.status IN (''pending'', ''maybe'', ''available'')) THEN RETURN NULL; END IF;'),
  ('292', 'bw_sub_email_gate', 'PERFORM pg_advisory_xact_lock(hashtext(''bw_sub_email_outbox''));'),
  ('292', 'bw_event_next_day', 'THEN coalesce(public.bw_calendar_next_occurrence(p_rule, p_first, p_today), p_first)'),
  ('292', 'bw_sub_email_gate', 'The gig''s own day decides if it is past, never a date in the payload.'),
  ('292', 'bw_sub_email_claim', 'IF v_reason <> ''obsolete'' OR v.kind IN (''cancelled'', ''withdrawn'') THEN'),
  ('292', 'bw_sub_email_gate', 'they heard since that the gig is on (re-review L2, L3).'),
  ('292', 'bw_sub_email_moot', 'AND (q.status = ''available'' OR (v.kind = ''rehearsal'' AND q.status = ''maybe''))))'),
  ('292', 'bw_sub_email_unsent', 'Ids only (re-review L1): the sub''s address and phone stay in the notice.'),
  ('292', 'bw_trg_deputy_withdrawn_email', 'Sent to an address corrected since: they didn''t hear it (re-review L3).'),
  ('292', 'bw_trg_deputy_deleted_free_spots', '292 (re-review M2): a gig that repeats counts by its next date.'),
  ('292', 'bw_sub_email_flush', 'DELETE FROM public.sub_email_outbox WHERE greatest(created_at, send_after) < now() - interval ''30 days'';'),
  ('292', 'bw_sub_email_moot', 'SELECT v.kind NOT IN (''cancelled'', ''withdrawn'') AND ('),
  ('292', 'bw_sub_email_results', 'AND public.bw_is_band_admin(o.band_id)'),
  ('292', 'bw_sub_email_stop', 'SET stopped_at = CASE WHEN coalesce(p_stop, true) THEN coalesce(stopped_at, now()) END'),
  ('292', 'bw_sub_email_text', 'v := regexp_replace(v, ''([^[:space:].])\.(?=[[:alpha:]]{2})'', ''\1. '', ''g'');'),
  ('292', 'bw_sub_email_withdrawn', 'PERFORM public.bw_sub_email_reserve_gig(v_req.id, ''withdrawn'','),
  ('292', 'bw_trg_event_off_sub_email', 'PERFORM public.bw_sub_email_withdrawn(r.id);'),
  ('292', 'bw_deputy_request_reply', 'PERFORM set_config(''bw.deputy_reply'', ''1'', true);'),
  ('292', 'bw_trg_deputy_answer_guard', 'An answer is written by the sub only'),
  ('290', 'bw_trg_deputy_gig_changed', 'PERFORM public.bw_deputy_notify(r.id, ''changed'', v_changes);'),
  ('290', 'bw_trg_event_changed', 'v_over := NOT coalesce(OLD.is_recurring, false) AND public.bw_event_over(OLD.band_id, coalesce(OLD.event_date, OLD.date),'),
  ('290', 'bw_trg_event_changed', 'v_data || jsonb_build_object(''back_on'', true, ''restored'', true), NEW.id, ''event'');'),
  ('290', 'bw_trg_deputy_gig_changed', 'OR NOT public.bw_event_over(OLD.band_id, coalesce(OLD.event_date, OLD.date), coalesce(OLD.start_time, OLD.time), OLD.end_time))'),
  ('290', 'bw_trg_deputy_gig_changed', 'OR (public.bw_b8_event_over(NEW)'),
  ('290', 'bw_event_over', 'THEN (p_day + 1) + p_end'),
  ('290', 'bw_trg_event_changed', 'IF public.bw_back_on_mark(NEW.id) IS NOT NULL THEN RETURN NEW; END IF;'),
  ('290', 'bw_trg_deputy_gig_changed', 'v_on := public.bw_back_on_mark(NEW.id);'),
  ('290', 'bw_trg_deputy_gig_changed', 'IF coalesce(OLD.status, '''') = ''cancelled'' OR (NEW.status IS DISTINCT FROM OLD.status AND public.bw_back_on_was_off(NEW.id)) THEN'),
  ('290', 'bw_trg_event_back_on', 'AND NOT (coalesce(n.data ->> ''residency'', '''') = ''true'' OR n.data ? ''event_ids'')'),
  ('290', 'bw_trg_event_back_on', 'INSERT INTO event_off_dates (event_id, was) VALUES (NEW.id, v_was || jsonb_build_object(''rule'', OLD.recurrence_rule))'),
  ('309', 'bw_icon_unread', 'AND m.created_at > mine.since'),
  ('309', 'bw_icon_number_flush', 'INSERT INTO public.icon_number_changes (user_id, attempt) VALUES (g.user_id, g.attempt + 1);'),
  ('306', 'bw_guard_rehearsal_task_update', 'AND NOT coalesce(public.bw_can_manage_event(NEW.event_id), false) THEN'),
  ('308', 'bw_trg_task_assignees_notify', 'ON CONFLICT (task_id, user_id) DO UPDATE SET queued_at = now();'),
  ('308', 'bw_task_notice_flush', 'FOR UPDATE SKIP LOCKED'),
  ('308', 'bw_task_notice_waits', 'AND public.bw_event_quote_private(e.id, e.status::text, e.event_type::text, e.quote_id)'),
  ('308', 'bw_trg_task_removed_known', 'INSERT INTO public.task_notice_known (task_id, user_id, event_id)'),
  ('308', 'bw_trg_dispatch_push', '''type'', ''event_task_assigned'','),
  ('310', 'bw_pack_gear', 'ELSE g.packed <> excluded.packed AND g.changed_at <= excluded.changed_at END;'),
  ('310', 'bw_can_pack_gear', 'NOT IN (''declined'', ''dropped_out'', ''removed'')'),
  ('311', 'bw_checkout_offer', 'OR (public.bw_ios_app_request() AND public.bw_ios_review_band(p_band_id));'),
  ('311', 'bw_checkout_offer', 'OR (public.bw_ios_app_request() AND public.bw_ios_review_payer(v_uid));'),
  ('311', 'bw_checkout_offer', 'AND NOT (public.bw_ios_app_request() AND public.bw_ios_review_payer(v_uid)) THEN'),
  ('311', 'bw_band_entitlements', 'OR (v_admin AND public.bw_ios_app_request() AND public.bw_ios_review_band(p_band_id));'),
  ('311', 'bw_billing_apply', 'AND NOT (p_provider = ''apple'' AND CASE prod.plan'),
  ('311', 'bw_bandleader_sync', 'v_listed := public.bw_billing_sandbox_bands(a.id);'),
  ('311', 'bw_bandleader_offer', '''eligible'', v_count >= 2 OR (public.bw_ios_app_request() AND public.bw_ios_review_payer(v_uid)),'),
  ('311', 'bw_bandleader_offer', 'v_listed := public.bw_billing_sandbox_bands(v_acct.id);'),
  ('312', 'bw_display_name', 'LIKE ''%@privaterelay.appleid.com'' THEN NULL'),
  ('313', 'bw_band_entitlements', 'public.bw_plans_start_on() END'),
  ('313', 'bw_founding_grant', '''early_accounts'', public.bw_early_months_grant());'),
  ('313', 'bw_founding_grant', 'IS DISTINCT FROM ''founding'' AND bp.grant_until < EXCLUDED.grant_until); -- 313: an offer that ends sooner'),
  ('313', 'bw_early_months_grant', 'OR (bp.source = ''grant'' AND bp.grant_until < EXCLUDED.grant_until); -- an offer that ends sooner'),
  ('313', 'bw_founder_status', 'public.bw_founding_upcoming(p_band_id)'),
  ('313', 'bw_plan_ending_notices', '(p.grant_until AT TIME ZONE ''America/New_York'')::date'),
  ('314', 'bw_block_user', 'PERFORM public.bw_block_tell(auth.uid(), p_user, p_from, p_band_id, p_chat_id);'),
  ('314', 'bw_block_tell', 'WHERE c.reporter_id = p_blocker AND c.reported_id = p_blocked AND (c.reason = ''block'' OR c.also_blocked)'),
  ('314', 'bw_chat_file_unsent', 'SELECT NOT public.bw_chat_file_used(p_name, false)'),
  ('314', 'bw_chat_files_orphans', 'WHERE r.kind = ''message'' AND r.file_ref = o.name AND r.handled_at IS NULL)'),
  ('314', 'bw_trg_message_words', 'RAISE EXCEPTION ''message_words'' USING ERRCODE = ''23514'', HINT = ''bw_message_words'';'),
  ('314', 'bw_icon_unread', 'AND NOT EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.blocker_id = p_user AND b.blocked_id = m.sender_id)) u'),
  ('315', 'bw_billing_apply', 'AND e.type <> ''TRANSFER'' AND COALESCE(e.payload ->> ''keep_status'', '''') <> ''true'''),
  ('302', 'bw_quote_deposit_received', 'IF v_gig_status = ''cancelled'' AND v_received THEN'),
  ('305', 'bw_trg_event_stays_cancelled', 'IF current_user = ''authenticated'' THEN NEW.status := OLD.status; END IF;'),
  ('284', 'bw_copy_song_to_band', 'RAISE EXCEPTION ''Only an admin of both bands can copy a song'' USING ERRCODE = ''42501'';'),
  ('284', 'bw_copy_song_to_band', 'IF v_src.audio_url IS NOT NULL AND v_row ->> ''audio_url'' IS NULL THEN'),
  ('284', 'bw_copy_song_to_band', 'WHERE CASE WHEN e.key = ''singers'' THEN u.value ->> ''id'' ELSE u.value #>> ''{}'' END IN (SELECT m.id FROM m))'),
  ('304', 'bw_review_song_suggestion_seen', 'The song changed since the admin opened it (audit #725 M5)'),
  ('285', 'bw_trg_song_updated_by', 'NEW.updated_by := auth.uid();'),
  ('298', 'bw_trg_notification_merge', 'AND x.created_at < now()'),
  ('298', 'bw_trg_notification_b8_text', 'b8 12-20 #299: "New time" and merged changes in the reader''s language.'),
  ('298', 'bw_sub_email_enqueue', 'v_only_dates := v_dates <> ''{}''::jsonb AND (jsonb_array_length(v_changes) = 0 OR r.over) AND NOT v_back;'),
  ('298', 'bw_sub_email_back_on', 'PERFORM public.bw_sub_email_stop_gig(p_request, ''cancelled'');'),
  ('298', 'bw_sub_email_stop_gig', 'UPDATE public.sub_email_outbox SET attempts = 5, told_at = now() WHERE id = o.id;'),
  ('298', 'bw_sub_email_enqueue', 'IF p_kind = ''changed'' AND v_res ->> ''reason'' IS NOT NULL AND (v_back OR v_stopped) THEN'),
  ('298', 'bw_sub_email_tell_refused', 'y.reason NOT IN (''obsolete'', ''past'', ''hidden'')'),
  ('298', 'bw_sub_email_drop_waiting', 'PERFORM public.bw_sub_email_stop_gig(p_request, ''changed'');'),
  ('298', 'bw_trg_event_dates_sub_email', 'PERFORM public.bw_sub_email_enqueue(r.id, ''changed'', NULL, NULL, v_dates);'),
  ('298', 'bw_trg_event_details_notice', 'b8 12-20 #280: a title or notes change is a quiet inbox line.'),
  ('298', 'bw_trg_notification_merge', 'IF (v_mark ->> ''over'')::boolean THEN RETURN NULL; END IF;'),
  ('298', 'bw_b8_event_past', 'AND p_day < (now() AT TIME ZONE public.bw_band_time_zone(p_band))::date'),
  ('298', 'bw_trg_event_b8_put_back', 'v_answer := nullif(v_answers -> r.user_id::text, ''null''::jsonb);'),
  ('298', 'bw_trg_event_b8_put_back', 'v_end := coalesce(v_end, b -> ''end_was'');'),
  ('298', 'bw_deputy_request_extras', 'JOIN public.songs s ON s.id = ss.song_id AND s.band_id = v_row.band_id'),
  ('301', 'bw_event_reminder_sweep', 'b8 12-20 #283: the day before, from 10 AM where the band is.'),
  ('301', 'bw_trg_poll_gone', 'b8 12-20 #287: a poll gone while open tells who voted or was asked.'),
  ('301', 'bw_poll_gone_notify', 'SELECT p.created_by FROM public.rehearsal_polls p WHERE p.id = p_poll AND v_actor IS NOT NULL'),
  ('301', 'bw_trg_band_file_added', 'b8 12-20 #292: new band files, one inbox line.'),
  ('241', 'bw_band_effective_plan', 'WHEN public.bw_billing_account_over(a.cancel_at, a.current_period_end, g.days, p_at) THEN ''free'''),
  ('320', 'bw_save_score', 'RETURN jsonb_build_object(''unused'', public.bw_score_files_unused(v_band, p_song_id, v_old));'),
  ('323', 'bw_notify_setlist', 'AND NOT EXISTS (SELECT 1 FROM public.events e WHERE e.setlist_id = s.id) THEN'),
  ('323', 'bw_trg_joined_name', 'AND (lower(r.data ->> ''member_name'') = lower(NEW.email) OR r.data ->> ''member_name'' = ''A member'')) was'),
  ('325', 'bw_my_space', 'INSERT INTO bands (name, personal_owner) VALUES (''My songs'', v_uid)'),
  ('325', 'bw_guard_personal_bands', 'CONTINUE WHEN r.now_mode IS NOT DISTINCT FROM r.mode || ''\000'';'),
  ('334', 'bw_trg_personal_mark', 'RAISE EXCEPTION ''too_many_marks'' USING ERRCODE = ''check_violation'';'),
  ('365', 'bw_trg_band_pencil_mark', 'IF current_user = ''authenticated'' THEN NEW.written_by := auth.uid(); END IF;'),
  ('365', 'bw_trg_band_pencil_mark', 'ELSIF EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = OLD.written_by) THEN'),
  ('336', 'bw_trg_song_pages_left', 'UPDATE song_pages SET chart_ref = NEW.chart_url'),
  ('326', 'bw_bring_songs', 'INSERT INTO song_links (song_id, owner_id, band_id, band_name, source_song_id, base, recording)'),
  ('327', 'bw_tidy_voice_lines', 'IF length(v_line) > 2000 OR public.bw_is_lyric_heading(v_line) THEN'),
  ('327', 'bw_trg_my_songs_going', 'DELETE FROM songs s WHERE s.id = g.song_id AND s.status = ''suggested'' AND NOT EXISTS (SELECT 1 FROM setlist_songs r WHERE r.song_id = s.id);'),
  ('333', 'bw_keep_bar_marks', 'IF v_bars = ''[]'' AND NOT p_all THEN RETURN; END IF;'),
  ('333', 'bw_take_band_marks', 'v_same := public.bw_same_song_part(p_base, v_mine, ''words'');'),
  ('335', 'bw_trg_song_files_kept', 'RAISE EXCEPTION ''BW_FILE_IN_USE: this song has a recording and a backing track (BW_SONG_TWO_FILES). Update BandWith to change one of them'''),
  ('336', 'bw_song_pages_unused', 'RAISE EXCEPTION ''Only band admins can tidy the pages'' USING ERRCODE = ''42501'';'),
  ('337', 'bw_trg_song_news', 'WHERE u IS DISTINCT FROM auth.uid() AND u IS DISTINCT FROM NEW.added_by'),
  ('337', 'bw_trg_song_added_once', 'NEW.data := NEW.data - ''kind'' - ''server'';'),
  ('337', 'bw_song_updated_write', 'AND g.status IN (''accepted'', ''accepted_edited'') AND g.reviewed_at > p_since - interval ''1 minute'')'),
  ('337', 'bw_song_news_text', 'L’ha suggerito {who} e ora è nel repertorio.'),
  ('337', 'bw_song_notice_flush', 'HAVING max(w.queued_at) <= now() - interval ''2 minutes'' OR min(w.first_at) <= now() - interval ''10 minutes'''),
  ('338', 'bw_trg_event_paid_amount', 'greatest(NEW.deposit_amount, (SELECT max(l.deposit_received_amount) FROM public.quote_links l'),
  ('339', 'bw_event_night_from', 'p_rule -> ''skip_dates'' ? to_char(p_first, ''YYYY-MM-DD'') THEN p_first + 1 ELSE p_from END'),
  ('339', 'bw_event_nights', 'WHILE v_night <= p_to AND cardinality(v_nights) < 400 LOOP'),
  ('339', 'bw_live_pack_night_passed', '(s.downloaded_at AT TIME ZONE z.zone)::date) < w.event_date'),
  ('339', 'bw_live_pack_downloaded', 'AND NEW.downloaded_at > o.created_at - interval ''1 hour'''),
  ('339', 'bw_nights_day', 'CASE WHEN p_created > x.at - interval ''1 day'' THEN NULL'),
  ('339', 'bw_nights_zone', 'PERFORM now() AT TIME ZONE v_zone;'),
  ('339', 'bw_my_kept_nights', 'FROM public.event_member_nights k WHERE k.user_id = auth.uid()'),
  ('339', 'bw_nights_rule', 'THEN p_rule - ''skip_dates'' ELSE p_rule END'),
  ('339', 'bw_keep_nights', 'v_from := greatest(v_from, p_day - 2800);'),
  ('339', 'bw_trg_event_member_nights', 'ELSIF ''declined'' IN (v_old, v_new) THEN'),
  ('339', 'bw_trg_event_nights', 'PERFORM public.bw_keep_nights(OLD, v_users, v_joined, NULL, v_day,'),
  ('339', 'bw_trg_band_member_nights', 'CASE WHEN TG_OP = ''DELETE'' THEN v_day ELSE ''infinity''::date END);'),
  ('341', 'bw_event_notice_day', 'IF v_skip ? to_char(v_cur, ''YYYY-MM-DD'') THEN v_out := v_cur; ELSE v_last := v_cur; END IF;'),
  ('341', 'bw_trg_app_notice_next_night', 'IF v_day = v_first THEN RETURN NEW; END IF;'),
  ('341', 'bw_trg_notice_whose_event', 'NEW.data := NEW.data - k;'),
  ('341', 'bw_trg_notice_whose_event', 'FROM public.rehearsal_polls p WHERE p.id = v_id AND NOT coalesce(public.bw_is_band_member(p.band_id), false)'),
  ('342', 'bw_quote_tell_apart', 'DO UPDATE SET state = excluded.state, told_at = now() WHERE t.state <> excluded.state;'),
  ('342', 'bw_quote_apart_text', '"de":"{name} möchte annehmen"'),
  ('342', 'bw_quote_save_current', 'IF FOUND AND v_at IS DISTINCT FROM p_read_at THEN'),
  ('342', 'bw_quote_apart_state', 'concat_ws(''|'', e.id, coalesce(e.event_date, e.date)'),
  ('342', 'bw_trg_quote_apart_forget', 'AND public.bw_quote_apart_state(q.id) IS NULL;'),
  ('342', 'bw_quote_no_again', 'AND n.type::text = ''quote_declined'' AND n.created_at >= l.responded_at'),
  ('343', 'bw_trg_quote_sent_kept', 'NEW.sent_at := OLD.sent_at;'),
  ('344', 'bw_344_lines', '''called_off'', coalesce(v_gig_status = ''cancelled'', false)'),
  -- 345 (2.0.1): the owners' own bands
  ('345', 'bw_owner_band_give', 'm.user_id = ANY (public.bw_owner_ids())'),
  ('345', 'bw_trg_owner_bands', 'AND (TG_OP = ''INSERT'' OR OLD.role IS DISTINCT FROM ''admin'')'),
  -- 346 (2.0.x): a digital score keeps what its song was when its file arrived
  ('346', 'bw_trg_score_anchor', 'pg_column_size(NEW.form -> ''anchor'') < 262144 THEN'),
  -- 347: plans and payments
  ('347', 'bw_347_lines', 'public.bw_checkout_hold(p_band_id, v_uid, p_plan), CASE WHEN v_reason = ''already_paid'' THEN ''payment_arriving'' END)'),
  ('347', 'bw_checkout_hold', 'THEN ''payment_failed_other'''),
  ('347', 'bw_billing_alerts', 'created_at < now() - interval ''15 minutes'''),
  ('347', 'bw_refused_until', 'CASE WHEN a.grace_until IS NOT NULL AND a.cancel_at IS NULL THEN a.grace_until'),
  ('347', 'bw_billing_note_account', 'refunded_until = CASE WHEN p_status IN (''active'', ''trialing'', ''canceled'') THEN NULL ELSE a.refunded_until END'),
  ('347', 'bw_billing_alerts', 'public.bw_billing_problem(o.provider, o.event_id, o.payload, o.error)'),
  ('347', 'bw_payment_account', 'a.last_event_at < w.created_at + interval ''1 day'''),
  ('347', 'bw_payment_proved', 'w.proved_at IS NULL AND w.settled_at IS NOT NULL'),
  ('347', 'bw_two_payers_notices', 'a.two_told IS DISTINCT FROM a.current_period_end'),
  ('347', 'bw_two_payers_text', 'Bitte um die Kündigung unter Tarif'),
  -- 348: what became of an invite, and a no taken back
  ('348', 'bw_invitation_state', 'AND NOT v_over AND v_inv.declines_undone < 3'),
  ('348', 'bw_undecline_invitation', 'declines_undone = bi.declines_undone + 1'),
  -- 350: who hasn't answered is reminded, and what each one said about a possible date is kept
  ('350', 'bw_remind_unanswered', 'WHERE r.sent_at <= now() - interval ''24 hours'''),
  ('350', 'bw_trg_event_hold_said', 'said_free = v_free, said_busy = v_busy'),
  ('350', 'bw_lineup_waiting', 'SELECT u, coalesce(btrim(p.full_name), ''''), r.sent_at,'),
  ('350', 'bw_trg_events_skip_notice', 'CONTINUE WHEN cardinality(v_changes) = 0; -- 350'),
  ('350', 'bw_quote_tell_date_confirmed', 'AND public.bw_hold_hears_confirmed(v_gig, u) -- 350'),
  ('350', 'bw_deputy_reask', 'yes_before = jsonb_build_object(''status'', r.status,'),
  ('350', 'bw_350_lines', 'OR (r.status = ''pending'' AND r.yes_before ->> ''status'' = ''available'')) -- 350'),
  ('350', 'bw_350_lines', 'AND NOT (v.kind = ''rehearsal'' AND EXISTS ( -- 350'),
  ('350', 'bw_trg_event_answers_for', 'DELETE FROM event_answers_for WHERE event_id = NEW.id RETURNING day, start, moved_at INTO r;'),
  ('350', 'bw_trg_event_answers_for', '''kept'', v_kept || v_subs, ''subs'', v_subs,'),
  -- 351: notices that reach, one way to write a day and a time (the changed lines: redefined_functions.sql)
  ('351', 'bw_notice_clock', 'WHERE m[1] IS NOT NULL OR m[2] IS NOT NULL),'),
  ('351', 'bw_confirmed_push_wanted', '-- now() is the transaction''s: what this same save wrote.'),
  ('351', 'bw_mail_lang', 'WHEN p_asked_by IS NULL THEN ''en'''),
  ('351', 'bw_member_note_words', 'WHERE w.lang = p_lang AND x.status IS NOT NULL;'),
  -- 352: the change of an accepted quote (the changed lines: redefined_functions.sql)
  ('352', 'bw_quote_change_apply', 'ELSE (to_jsonb(v_old) -> w.k) IS DISTINCT FROM w.v END)'),
  ('352', 'bw_quote_change_ask', 'EXCEPTION WHEN SQLSTATE ''BWQ30'' THEN NULL;'),
  -- What was paid besides the deposit stays when the price changes.
  ('352', 'bw_quote_change_close', 'balance_sent_at = CASE WHEN NOT v_price THEN l.balance_sent_at END'),
  -- The balance's day follows the gig (the 352 of before 4-V left the old one).
  ('352', 'bw_quote_balance_day', 'WHERE l.id = m.id AND (l.balance, l.balance_sent, l.balance_send_pending) IS DISTINCT FROM (m.draft, m.sent, m.pending)'),
  ('352', 'bw_trg_event_balance_day', 'WHERE l.quote_id = v_quote FOR UPDATE SKIP LOCKED;'),
  ('352', 'bw_quote_change_shown', '''gig_date'', (SELECT e.event_date'),
  ('352', 'bw_quote_change_close', 'PERFORM public.bw_quote_balance_day(p_quote_id,'),
  ('352', 'bw_quote_change_told', 'bm.user_id IS DISTINCT FROM p_actor'),
  ('352', 'bw_quote_change_apply', 'title = CASE WHEN v_new.event_name IS DISTINCT FROM v_old.event_name AND btrim(e.title) = ANY ('),
  ('352', 'bw_quote_replace', '''fee_paid_on_copy'''),
  ('352', 'bw_quote_replace', 'v_title := coalesce(nullif(btrim(public.bw_352_title(v_first.event_name'),
  ('352', 'bw_quote_replace', 'v_same := v_link.balance_sent_at IS NOT NULL'),
  ('352', 'bw_quote_other_on', 'a.kind IN (''balance_requested'', ''balance_updated'')'),
  ('352', 'bw_quote_gig_carry', 'UPDATE public.deputy_requests q SET event_id = p_to WHERE q.event_id = p_from;'),
  ('352', 'bw_quote_replace', 'PERFORM public.bw_answers_mark_set(v_gig,'),
  ('352', 'bw_contract_message', 'count(DISTINCT n.data ->> ''message_id'')'),
  ('352', 'bw_contract_message', 'v_c.view_token_email <> lower(btrim(coalesce(v_c.client_email'),
  -- 353 (walk 12-27): leaving a band (the patched line and the two trigger functions)
  ('353', 'bw_member_statement', '-- 353: their own rows'),
  ('353', 'bw_trg_member_left_notices', '''left_self'''),
  ('353', 'bw_trg_member_left_owed', '''left_owed'''),
  -- 354: a date not answered yet says so in the phone's calendar
  ('354', 'bw_354_lines', '''answer_needed'', (e.band_id IS NOT NULL AND em.id IS NOT NULL'),
  -- 355: a member can't make one date of a repeating rehearsal
  ('355', 'bw_answer_night', '''kind'', ''one_night'''),
  ('355', 'bw_trg_event_one_night', 'AND em.user_id = a.user_id AND a.answer = ''declined'''),
  ('355', 'bw_355_lines', 'AND NOT public.bw_cant_on(p_event, em.user_id, p_day)'),
  -- 356: one past night of a repeating rehearsal, changed on its own
  ('356', 'bw_356_lines', 'IF p_new_date < v_today AND p_new_date <> p_date THEN -- 356'),
  ('356', 'bw_356_lines', 'IF p_new_date = p_date THEN PERFORM public.bw_night_goes(p_event_id, v_id, p_date); END IF; -- 356'),
  ('356', 'bw_356_lines', 'CONTINUE WHEN v_new_ev.event_date < public.bw_sub_email_today(NEW.band_id); -- 356'),
  ('356', 'bw_356_lines', 'CONTINUE WHEN NOT v_restoring AND v_to ->> ''day'' = v_day AND NOT (v_to ? ''place'')'),
  ('356', 'bw_356_lines', 'IF to_char(v_to_day, ''YYYY-MM-DD'') = ALL (v_days)'),
  ('356', 'bw_night_lineup', 'WHERE k.event_id = p_series AND p_night = ANY (k.nights)'),
  ('356', 'bw_night_goes', 'AND t.is_completed AND t.due_date <= p_night'),
  -- 357: a moved night knows the date it took the place of
  ('357', 'bw_357_lines', 'jsonb_build_object(''moved_from'', p_date); -- 357'),
  ('357', 'bw_357_lines', 'AND moved_from = p_date; -- 357'),
  ('357', 'bw_357_lines', 'IF v_shift <> 0 OR v_monthly THEN -- 357'),
  ('357', 'bw_trg_event_moved_from_kept', 'THEN OLD.moved_from END'),
  -- 369: a club or pub gig is a gig in the invite; who runs playback is told when a draft is confirmed
  ('369', 'bw_369_lines', '''public.bw_trg_stage_manager_notify()'''),
  -- 370: a song asked for from its own page
  ('370', 'bw_trg_practice_asked', 'WHERE w.song_id = n.song_id AND w.user_id = NEW.user_id AND w.kind = ''new'''),
  ('370', 'bw_trg_note_kind_stays', 'NEW.created_at := NEW.created_at - make_interval(secs => coalesce(NEW.asked_ago, 0));'),
  -- 371: a member keeps a song to practice, or suggests it to the band
  ('371', 'bw_practice_name_gone', 'coalesce(CASE WHEN r.created_by IS DISTINCT FROM p_uid'),
  ('371', 'bw_report_content', 'AND (NOT n.only_me OR n.created_by = v_me);'),
  ('371', 'bw_account_deletion_notifications', 'PERFORM public.bw_practice_name_gone(p_uid); -- 371'),
  ('371', 'bw_trg_practice_asked', 'AND o.only_me = n.only_me AND a.user_id = NEW.user_id'),
  ('371', 'bw_trg_note_kind_stays', 'NEW.idea_by := '),
  ('371', 'bw_trg_song_suggestion_fill', 'PERFORM public.bw_practice_ideas_off(NEW.song_id, NEW.created_by, NEW.id);'),
  ('371', 'bw_trg_song_suggestion_close', 'PERFORM public.bw_practice_ideas_off(OLD.id); -- 371'),
  ('371', 'bw_trg_song_suggestion_notify', '''{"skip_push": true}'''),
  ('371', 'bw_notify_song_suggestion_outcome', '''practice_no'''),
  ('371', 'bw_review_song_suggestion', 'g.kind = ''practice'' AND p_decision = ''accept'''),
  -- 372: a deleted account leaves no name in a join request; my past bands
  ('372', 'bw_account_deletion_notifications', 'PERFORM public.bw_join_request_name_gone(p_uid); -- 372'),
  ('372', 'bw_join_request_names_out', '- ''invited_email'' - ''instrument'' - ''request_id'')'),
  ('372', 'bw_my_past_bands', 'WHERE p.user_id = auth.uid()'),
  -- 368: one link for the whole band
  ('368', 'bw_band_link_new', 'IF FOUND AND l.expires_at > now() AND l.token IS DISTINCT FROM p_old THEN'),
  ('368', 'bw_band_link_off', 'WHERE band_id = p_band_id AND ended_at IS NULL;'),
  ('368', 'bw_band_link_look', '''band_id'', CASE WHEN v_me = ''member'' THEN l.band_id END'),
  ('368', 'bw_band_link_ask', 'AND n.data ->> ''full_link'' = l.id::text'),
  ('368', 'bw_band_link_decide', 'RETURN jsonb_build_object(''status'', r.status, ''band_id'', r.band_id, ''by_itself'', r.decided_by IS NULL);'),
  ('368', 'bw_join_request_people', 'AND public.bw_is_band_admin(r.band_id, auth.uid());'),
  ('368', 'bw_trg_band_link_members', 'VALUES (v_band, v_user, coalesce(auth.uid() <> v_user, false))'),
  ('368', 'bw_my_join_requests', 'WHERE r.user_id = auth.uid()'),
  ('368', 'bw_368_lines', 'RETURN public.bw_band_link_decide(p_request_id, p_approve); END IF; -- 368'),
  ('367', 'bw_trg_quote_recipient_changed', 'OR (v_renamed AND NOT v_no_name AND v_sent AND NOT v_accepted);'),
  -- 358: the playback notice says so, in the six languages
  ('358', 'bw_358_lines', 'ELSE ''You run playback for '' || v_title END;'),
  ('358', 'bw_358_lines', '''You play the audio and move everyone''''s screen.'''),
  ('358', 'bw_358_lines', '''Du hast die Regie: '' || v_title'),
  ('358', 'bw_358_lines', '-- 358: called off, played or a draft: nothing to run.'),
  -- hooked on a line of code: the version at f81aa76d held on to a comment production doesn't have
  ('358', 'bw_358_lines', 'IF v_date IS NOT NULL AND v_date < (now() AT TIME ZONE'),
  -- 359: For the band, on a sub's link and Sub gigs
  ('359', 'bw_359_lines', 'v_out := v_out || jsonb_build_object(''for_band'', ('),
  -- 359: a residency's nights are made with what New gig said for the band.
  ('359', 'bw_359_lines', 'nullif(p_series -> ''for_band'', ''null''::jsonb)'),
  ('359', 'bw_359_lines', 'THEN nullif(ARRAY(SELECT jsonb_array_elements_text(s.for_band -> ''on_site'')), ''{}'') END'),
  -- 359: a change for the band is told, quietly, to the lineup and the subs.
  ('359', 'bw_trg_event_band_notice', '-- 359: a change of name, notes or anything for the band is one quiet inbox line.'),
  ('359', 'bw_359_notice_words', '''{title}: new details for the band'''),
  -- an earlier 359 had two writers of a sub's quiet line, and one took away what the other said
  ('359', 'bw_359_lines', '-- 359: a new name or new notes are told by bw_trg_event_band_notice, to the subs too.'),
  -- 361: how everyone plugs in; the notice goes with the answer
  ('361', 'bw_set_plug_in', 'IF coalesce(p_done, true) THEN'),
  ('361', 'bw_ask_plug_in', 'Answer in the updated BandWith app.'),
  -- an earlier 361 left out who asks: the final notice carries it
  ('361', 'bw_ask_plug_in', '''by_name'', v_who'),
  -- and it took any number of instruments
  ('361', 'bw_set_plug_in', 'RAISE EXCEPTION ''Twelve instruments at most'''),
  -- and an admin couldn't put on the list the channels of who had chosen their own
  ('361', 'bw_set_plug_in', 'IF v_theirs IS NOT NULL THEN RETURN ''ok''; END IF; -- 361: their answer stays theirs'),
  -- 362 (2.1): one rule for a band's stage units; its line in the venue's two pages.
  ('362', 'bw_362_lines', '''public.bw_stage_units_of(b.id) /* 362 */''::text'),
  -- 366: set names and Spares. The helper (the lines in the live bodies are read in redefined_functions.sql).
  ('366', 'bw_setlist_set_marks', 'The same block: every other one')
),
-- Where each proof comes from: the PR that owns the migration
-- (supabase/checks/release-sources.txt; its branch head is what the markers
-- were taken from).
source(m, pr) AS (VALUES
  ('173', '#273'),
  ('170', '#273'),
  ('198', '#273'),
  ('171', '#272'),
  ('174', '#277'),
  ('175', '#281'),
  ('176', '#281'),
  ('178', '#294'),
  ('180', '#282'),
  ('194', '#284'),
  ('192', '#291'),
  ('193', '#291'),
  ('181', '#289'),
  ('182', '#285'),
  ('183', '#286'),
  ('184', '#287'),
  ('185', '#293'),
  ('186', '#293'),
  ('187', '#293'),
  ('188', '#292'),
  ('189', '#292'),
  ('190', '#288'),
  ('191', '#283'),
  ('195', '#297'),
  ('196', '#296'),
  ('197', '#295'),
  ('199', '#340'),
  ('200', '#341'),
  ('201', '#355'),
  ('202', '#365'),
  ('203', '#367'),
  ('204', '#417'),
  ('205', '#418'),
  ('206', '#424'),
  ('207', '#422'),
  ('208', '#430'),
  ('209', '#436'),
  ('210', '#431'),
  ('211', '#432'),
  ('212', '#435'),
  ('213', '#437'),
  ('215', '#455'),
  ('221', '#475'),
  ('217', '#476'),
  ('218', '#476'),
  ('219', '#474'),
  ('223', '#482'),
  ('229', '#508'),
  ('240', '#554'),
  ('242', '#559'),
  ('231', '#556'),
  ('232', '#562'),
  ('233', '#564'),
  ('235', '#572'),
  ('241', '#567'),
  ('243', '#568'),
  ('244', '#569'),
  ('245', '#606'),
  ('246', '#600'),
  ('247', '#623'),
  ('248', '#644'),
  ('250', '#615'),
  ('253', '#643'),
  ('254', '#637'),
  ('255', '#647'),
  ('257', '#641'),
  ('258', '#671'),
  ('252', '#634'),
  ('256', '#639'),
  ('262', '#691'),
  ('273', '#718'),
  ('288', '#768'),
  ('293', '#756'),
  ('291', '#770'),
  ('259', '#682'),
  ('260', '#684'),
  ('261', '#683'),
  ('263', '#701'),
  ('264', '#704'),
  ('265', '#703'),
  ('266', '#709'),
  ('267', '#709'),
  ('268', '#709'),
  ('269', '#710'),
  ('270', '#718'),
  ('271', '#718'),
  ('289', '#734'),
  ('280', '#720'),
  ('281', '#720'),
  ('299', '#726'),
  ('300', '#767'),
  ('303', '#767'),
  ('294', '#754'),
  ('295', '#754'),
  ('297', '#770'),
  ('282', '#769'),
  ('292', '#736'),
  ('284', '#765'),
  ('285', '#725'),
  ('304', '#765'),
  ('298', '#770'),
  ('301', '#767'),
  ('290', '#768'),
  ('302', '#762'),
  ('305', '#770'),
  ('306', '#770'),
  ('307', '#779'),
  ('308', '#781'),
  ('309', '#781'),
  ('310', '#781'),
  ('311', '#784'),
  ('312', '#786'),
  ('313', '#788'),
  ('313 rules', '#788'),
  ('314', '#787'),
  ('315', '#791'),
  ('320', '#800'),
  ('323', '#814'),
  ('325', '#814'),
  ('326', '#814'),
  ('327', '#814'),
  ('330', '#814'),
  ('331', '#814'),
  ('332', '#814'),
  ('333', '#814'),
  ('334', '#814'),
  ('335', '#814'),
  ('336', '#814'),
  ('337', '#814'),
  ('338', '#814'),
  ('339', '#814'),
  ('340', '#814'),
  ('341', '#814'),
  ('342', '#814'),
  ('343', '#814'),
  ('344', '#814'),
  ('345', '#820'),
  ('346', '#825'),
  ('347', '#825'),
  ('348', '#825'),
  ('350', '#825'),
  ('351', '#825'),
  ('352', '#825'),
  ('353', '#825'),
  ('354', '#825'),
  ('355', '#825'),
  ('356', '#825'),
  ('357', '#825'),
  ('358', '#825'),
  ('359', '#825'),
  ('360', '#825'),
  ('361', '#825'),
  ('362', '#825'),
  ('363', '#825'),
  ('364', '#825'),
  ('365', '#833'),
  ('366', '#833'),
  ('367', '#833'),
  ('368', '#833'),
  ('369', '#833'),
  ('370', '#833'),
  ('371', '#833'),
  ('372', '#833')
),
marked(m, ok, fns) AS (
  SELECT k.m,
         bool_and(EXISTS (SELECT 1 FROM body b WHERE b.n = k.f AND strpos(b.src, k.txt) > 0)),
         string_agg(DISTINCT k.f, ', ')
  FROM marker k GROUP BY k.m
)
SELECT v.m AS migration,
       coalesce(v.applied, false) AND coalesce(mk.ok, true) AS applied,
       v.proof || coalesce('; final body of ' || mk.fns, '') AS proof,
       src.pr AS source
FROM (VALUES
  -- 170 is frozen: main's file, one version (squash-merged, #269).
  ('170', to_regclass('public.live_pack_status') IS NOT NULL AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_live_pack_queue'),
          'table live_pack_status, function bw_live_pack_queue'),
  ('171', EXISTS (SELECT 1 FROM col WHERE t = 'songs' AND c = 'time_signature')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_live_pack_song' AND tg.tgrelid = to_regclass('public.songs')
                      AND strpos(pg_get_triggerdef(tg.oid), 'line_timing') > 0),
          'songs.time_signature, trigger bw_live_pack_song follows line_timing (final)'),
  ('172', EXISTS (SELECT 1 FROM col WHERE t = 'songs' AND c = 'vocal_parts')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'setlist_songs' AND c = 'vocal_parts'),
          'songs.vocal_parts, setlist_songs.vocal_parts'),
  ('173', to_regclass('public.app_flags') IS NOT NULL, 'table app_flags'),
  ('198', EXISTS (SELECT 1 FROM col WHERE t = 'live_pack_status' AND c = 'partial')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_live_pack_status_newer_only')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_live_pack_keep'),
          'live_pack_status.partial, functions bw_live_pack_status_newer_only, bw_live_pack_keep'),
  ('174', to_regclass('public.client_errors') IS NOT NULL AND to_regclass('public.client_error_counters') IS NOT NULL,
          'tables client_errors, client_error_counters'),
  ('175', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_chats_immutable_keys')
          AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'band_invitations'
                          AND policyname = 'Users can accept own invitations')
          -- an earlier 175 differs only here: no delete guard on messages
          AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'messages'
                       AND policyname = 'messages_delete_guard'),
          'function bw_chats_immutable_keys, invitation self-update policy gone, policy messages_delete_guard'),
  ('176', EXISTS (SELECT 1 FROM col WHERE t = 'quote_links' AND c = 'pdf_key'), 'quote_links.pdf_key'),
  ('177', EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'quotes' AND NOT public), 'bucket quotes is private'),
  ('178', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_event_quote_hidden'), 'function bw_event_quote_hidden'),
  -- An earlier 180 had prepared_at; the final one renames it committed_at.
  ('180', EXISTS (SELECT 1 FROM col WHERE t = 'account_deletions_pending' AND c = 'committed_at'), 'account_deletions_pending.committed_at'),
  ('181', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_trg_event_member_left_chat'), 'function bw_trg_event_member_left_chat'),
  ('182', EXISTS (SELECT 1 FROM col WHERE t = 'deputy_requests' AND c = 'calendar_token')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'deputy_requests' AND c = 'was_available'),
          'deputy_requests.calendar_token, deputy_requests.was_available'),
  ('183', EXISTS (SELECT 1 FROM col WHERE t = 'quote_links' AND c = 'recipient_changed_at'), 'quote_links.recipient_changed_at'),
  -- No signature (bw_revoke_push_token's changed on its branch, #287 ee0f5467):
  -- the column (an earlier 184 had none) and the function, by name.
  ('184', EXISTS (SELECT 1 FROM col WHERE t = 'push_tokens' AND c = 'uid_gated')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_register_push_token_stamped'),
          'push_tokens.uid_gated, function bw_register_push_token_stamped'),
  ('185', EXISTS (SELECT 1 FROM col WHERE t = 'quote_links' AND c = 'balance_sent'), 'quote_links.balance_sent'),
  ('186', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_mark_event_paid'), 'function bw_mark_event_paid'),
  ('187', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_quote_link_view'), 'function bw_quote_link_view'),
  ('188', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_save_setlist_songs'), 'function bw_save_setlist_songs'),
  ('189', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_save_song_lyrics'), 'function bw_save_song_lyrics'),
  ('190', EXISTS (SELECT 1 FROM col WHERE t = 'stage_keys' AND c = 'sign_public'), 'stage_keys.sign_public'),
  -- With 178 in (it is, in this release), 191's DO block adds 178's quote
  -- guard to the clock topic; an earlier 191 had no DO block.
  ('191', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_stage_clock_topic_allowed')
          AND (NOT EXISTS (SELECT 1 FROM fn WHERE n = 'bw_event_quote_hidden')
               OR EXISTS (SELECT 1 FROM body WHERE n = 'bw_stage_clock_topic_allowed'
                           AND strpos(src, 'AND NOT public.bw_event_quote_hidden(ev::uuid)') > 0)),
          'function bw_stage_clock_topic_allowed (with 178: its quote guard)'),
  ('192', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_purge_chat_notices'), 'function bw_purge_chat_notices'),
  ('193', to_regclass('public.chats_one_per_event') IS NOT NULL, 'index chats_one_per_event'),
  ('194', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_write_chat_notices'), 'function bw_write_chat_notices'),
  ('195', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_publish_rehearsal_proposal')
          -- an earlier 195 differs only here: its policy was TO public
          AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'rehearsal_polls'
                       AND policyname = 'rehearsal_polls_select' AND roles = '{authenticated}'::name[]),
          'function bw_publish_rehearsal_proposal, policy rehearsal_polls_select TO authenticated'),
  ('196', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_trg_rehearsal_session_guard'), 'function bw_trg_rehearsal_session_guard'),
  ('197', to_regclass('public.song_file_adoptions') IS NOT NULL AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_song_file_adopt_begin'),
          'table song_file_adoptions, function bw_song_file_adopt_begin'),
  -- 199 adds no function: the column and the check that keeps its three values.
  ('199', EXISTS (SELECT 1 FROM col WHERE t = 'songs' AND c = 'source')
          AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'songs_source_check' AND conrelid = to_regclass('public.songs')),
          'column songs.source, check songs_source_check'),
  -- 200 adds no function (its policies use 042/073's helpers): its table and
  -- the insert policy that limits a hide to the note's band.
  ('200', to_regclass('public.rehearsal_note_hidden') IS NOT NULL
          AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'rehearsal_note_hidden'
                       AND policyname = 'rehearsal_note_hidden_insert' AND strpos(with_check, 'bw_rehearsal_note_band') > 0),
          'table rehearsal_note_hidden, policy rehearsal_note_hidden_insert (band members only)'),
  -- 201 adds no function: its columns, the gig cue's check, and 171's trigger
  -- re-created to follow the cue and the voice parts (earlier versions of the
  -- file had no trigger, or one without vocal_parts).
  ('201', EXISTS (SELECT 1 FROM col WHERE t = 'songs' AND c = 'first_downbeat_ms')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'songs' AND c = 'start_cue')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'setlist_songs' AND c = 'start_cue')
          AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'setlist_songs_start_cue_shape' AND conrelid = to_regclass('public.setlist_songs'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_live_pack_song' AND tg.tgrelid = to_regclass('public.songs')
                      AND strpos(pg_get_triggerdef(tg.oid), 'start_cue') > 0 AND strpos(pg_get_triggerdef(tg.oid), 'vocal_parts') > 0),
          'columns songs.first_downbeat_ms, songs.start_cue, setlist_songs.start_cue; trigger bw_live_pack_song follows start_cue and vocal_parts (final)'),
  -- 202 adds no function: the two arrangement columns, their shape checks, and
  -- the live pack trigger re-created to follow songs.arrangement.
  ('202', EXISTS (SELECT 1 FROM col WHERE t = 'songs' AND c = 'arrangement')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'setlist_songs' AND c = 'arrangement')
          AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'songs_arrangement_shape' AND conrelid = to_regclass('public.songs'))
          AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'setlist_songs_arrangement_shape' AND conrelid = to_regclass('public.setlist_songs'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_live_pack_song' AND tg.tgrelid = to_regclass('public.songs')
                      AND strpos(pg_get_triggerdef(tg.oid), 'arrangement') > 0),
          'columns songs.arrangement, setlist_songs.arrangement, checks songs_arrangement_shape, setlist_songs_arrangement_shape; trigger bw_live_pack_song follows arrangement'),
  -- 203 adds no function: songs.tempo_map, the check that keeps it an object
  -- of at most 32 KB, and the live pack trigger re-created to follow it.
  ('203', EXISTS (SELECT 1 FROM col WHERE t = 'songs' AND c = 'tempo_map')
          AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'songs_tempo_map_shape' AND conrelid = to_regclass('public.songs'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_live_pack_song' AND tg.tgrelid = to_regclass('public.songs')
                      AND strpos(pg_get_triggerdef(tg.oid), 'tempo_map') > 0),
          'column songs.tempo_map, check songs_tempo_map_shape; trigger bw_live_pack_song follows tempo_map'),
  -- 215 (live-ready songs, part 4, D4) adds no function: songs.track_arrangement,
  -- the check that keeps it an object of at most 8 KB, and the live pack trigger
  -- re-created to follow it (and still tempo_map, 203).
  ('215', EXISTS (SELECT 1 FROM col WHERE t = 'songs' AND c = 'track_arrangement')
          AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'songs_track_arrangement_shape' AND conrelid = to_regclass('public.songs'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_live_pack_song' AND tg.tgrelid = to_regclass('public.songs')
                      AND strpos(pg_get_triggerdef(tg.oid), 'track_arrangement') > 0 AND strpos(pg_get_triggerdef(tg.oid), 'tempo_map') > 0),
          'column songs.track_arrangement, check songs_track_arrangement_shape; trigger bw_live_pack_song follows track_arrangement and tempo_map (final)'),
  -- 204 (F2): gig mileage on transactions, no function.
  ('204', EXISTS (SELECT 1 FROM col WHERE t = 'transactions' AND c = 'distance')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'transactions' AND c = 'distance_unit')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'transactions' AND c = 'distance_rate')
          AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transactions_distance_shape' AND conrelid = to_regclass('public.transactions')),
          'columns transactions.distance, distance_unit, distance_rate, check transactions_distance_shape'),
  -- 205 (R2): input details. Its bw_rider_view is redefined by 206 (redefined_functions.sql).
  ('205', EXISTS (SELECT 1 FROM col WHERE t = 'event_stage' AND c = 'input_details')
          AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_stage_input_details_shape' AND conrelid = to_regclass('public.event_stage')),
          'column event_stage.input_details, check event_stage_input_details_shape'),
  -- 206 (R4/R3): plot extras and show info; bw_rider_view's final body is checked in redefined_functions.sql.
  ('206', EXISTS (SELECT 1 FROM col WHERE t = 'event_stage' AND c = 'plot_extras')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'event_stage' AND c = 'show_info')
          AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_stage_plot_extras_shape' AND conrelid = to_regclass('public.event_stage'))
          AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_stage_show_info_shape' AND conrelid = to_regclass('public.event_stage')),
          'columns event_stage.plot_extras, show_info, checks event_stage_plot_extras_shape, event_stage_show_info_shape'),
  -- 207 (F3): how and when a musician was paid. Its functions are new (no
  -- earlier body to tell apart), so its objects are the proof.
  ('207', EXISTS (SELECT 1 FROM col WHERE t = 'event_members' AND c = 'paid_method')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'event_members' AND c = 'paid_on')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'event_members' AND c = 'paid_note')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_event_member_payouts')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_member_statement')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_set_member_payout')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_mark_event_payouts')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_paid_details_follow_paid_at' AND tg.tgrelid = to_regclass('public.event_members')),
          'columns event_members.paid_method, paid_on, paid_note; functions bw_event_member_payouts, bw_member_statement, bw_set_member_payout, bw_mark_event_payouts; trigger bw_paid_details_follow_paid_at'),
  -- 208 (R6): the band rider. Its functions are new (no earlier body to tell
  -- apart), so its objects are the proof: the table, the admin-only write
  -- policy and the trigger that copies it into a new gig.
  ('208', to_regclass('public.band_stage') IS NOT NULL
          -- the hospitality text is admin-only: its own table, never a column members can read
          AND NOT EXISTS (SELECT 1 FROM col WHERE t = 'band_stage' AND c = 'terms')
          AND to_regclass('public.band_stage_terms') IS NOT NULL
          AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'band_stage_terms' AND policyname = 'band_stage_terms_select')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_trg_event_copy_band_stage')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'events_copy_band_stage' AND tg.tgrelid = to_regclass('public.events'))
          AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'band_stage' AND policyname = 'band_stage_update'),
          'tables band_stage (no terms column) and band_stage_terms; function bw_trg_event_copy_band_stage; trigger events_copy_band_stage on events; policies band_stage_update, band_stage_terms_select'),
  -- 209 (R7): monitor mixes on a gig and on the band rider, and the venue view
  -- that returns them with the band's units (its markers above).
  ('209', EXISTS (SELECT 1 FROM col WHERE t = 'event_stage' AND c = 'monitor_mixes')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'band_stage' AND c = 'monitor_mixes')
          AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_stage_monitor_mixes_shape' AND conrelid = to_regclass('public.event_stage'))
          AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'band_stage_monitor_mixes_shape' AND conrelid = to_regclass('public.band_stage')),
          'columns event_stage.monitor_mixes, band_stage.monitor_mixes, checks event_stage_monitor_mixes_shape, band_stage_monitor_mixes_shape'),
  -- 210 (R8): the venue answers the rider on its page. Its functions are new
  -- (no earlier body to tell apart), so its objects are the proof.
  ('210', to_regclass('public.rider_answers') IS NOT NULL
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_rider_answer')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_rider_answer_view')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_event_rider_answer')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_contracts_rider_version_reset' AND tg.tgrelid = to_regclass('public.contracts')),
          'table rider_answers; functions bw_rider_answer, bw_rider_answer_view, bw_event_rider_answer; trigger bw_contracts_rider_version_reset'),
  -- 211 (F5): numbered invoice and receipt. Its functions are new, so its objects are the proof.
  ('211', to_regclass('public.band_invoice_counters') IS NOT NULL
          AND EXISTS (SELECT 1 FROM col WHERE t = 'quote_links' AND c = 'invoice_seq')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'quote_links' AND c = 'invoice_issued_on')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_quote_invoice_assign')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_money_day')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_quote_balance_stamp_invoice' AND tg.tgrelid = to_regclass('public.quote_links')),
          'table band_invoice_counters; columns quote_links.invoice_year, invoice_seq, invoice_issued_on; functions bw_quote_invoice_assign, bw_money_day; trigger bw_quote_balance_stamp_invoice'),
  -- 212 (F6): money overview. Its functions are new, so its objects are the proof.
  ('212', EXISTS (SELECT 1 FROM col WHERE t = 'events' AND c = 'paid_on')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'events' AND c = 'deposit_paid_on')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_money_overview')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_payment_days' AND tg.tgrelid = to_regclass('public.events')),
          'columns events.deposit_paid_on, paid_on; function bw_money_overview; trigger bw_event_payment_days'),
  -- 213 (F7): "W-9 on file" per musician. Its function is new, so its objects are the proof.
  ('213', to_regclass('public.band_payee_tax') IS NOT NULL
          AND EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'band_payee_tax' AND p.policyname = 'band_payee_tax_admin_select')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_set_w9_on_file'),
          'table band_payee_tax with policy band_payee_tax_admin_select; function bw_set_w9_on_file'),
  -- 221 (M1): payouts paid and confirmed by who receives them. Its functions
  -- are new (no earlier body to tell apart), so its objects are the proof.
  ('221', to_regclass('public.payout_receipts') IS NOT NULL
          AND to_regclass('public.member_payout_prefs') IS NOT NULL
          AND EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'member_payout_prefs' AND p.policyname = 'member_payout_prefs_select_own')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_payout_receipts')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_confirm_payout_received')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_close_unconfirmed_payout')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_pay_member')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_pay_event_members')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_set_my_payout_pref')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_event_payout_prefs')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_payout_receipt_follows_payout' AND tg.tgrelid = to_regclass('public.event_members')),
          'tables payout_receipts, member_payout_prefs with policy member_payout_prefs_select_own; functions bw_payout_receipts, bw_confirm_payout_received, bw_close_unconfirmed_payout, bw_pay_member, bw_pay_event_members, bw_set_my_payout_pref, bw_event_payout_prefs; trigger bw_payout_receipt_follows_payout'),
  -- 217 (paid plans L2): a gig counts once, at its first send to the client.
  ('217', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_client_engagement_of_quote')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_client_sends')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_client_engagement_sent'),
          'functions bw_client_engagement_of_quote, bw_client_sends, bw_client_engagement_sent'),
  -- 218 (paid plans L3): deputies, band gear and templates have no limit (their guards dropped).
  ('218', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_band_plan_usage')
          AND NOT EXISTS (SELECT 1 FROM fn WHERE n IN ('bw_trg_plan_deputies', 'bw_trg_plan_gear', 'bw_trg_plan_templates')),
          'function bw_band_plan_usage; functions bw_trg_plan_deputies, bw_trg_plan_gear, bw_trg_plan_templates gone'),
  -- 219 (paid plans L4): an admin names a member as the stage manager of one event.
  -- 180's guard counts only where 180 is in (219 leaves the trigger alone without it).
  ('219', EXISTS (SELECT 1 FROM col WHERE t = 'events' AND c = 'stage_manager_user_id')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_is_stage_manager')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_stage_manager_member' AND tg.tgrelid = to_regclass('public.events'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_stage_manager_changed' AND tg.tgrelid = to_regclass('public.events'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_stage_manager_left' AND tg.tgrelid = to_regclass('public.band_members'))
          AND NOT EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_deleting_account_writes' AND tg.tgrelid = to_regclass('public.events')
                          AND strpos(pg_get_triggerdef(tg.oid), 'stage_manager_user_id') = 0),
          'column events.stage_manager_user_id; function bw_is_stage_manager; triggers bw_stage_manager_member and bw_stage_manager_changed on events, bw_stage_manager_left on band_members; bw_deleting_account_writes on events reads the new column'),
  -- 223 (M1 follow-up): bw_member_stats counts only closed payouts as paid and returns
  -- money sent and not confirmed apart (178's version has no "sent" column).
  ('223', EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'bw_member_stats' AND 'sent' = ANY (p.proargnames)),
          'function bw_member_stats with output column sent'),
  -- 229 (store banner): two switches in 173's app_flags and the function that reads them.
  -- (the rows are not read here: on a database without 173 the table isn't there.)
  ('229', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_store_banner'),
          'function bw_store_banner'),
  -- 240 (payments F1 + F2): Paddle's price id names the plan.
  ('240', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_billing_sku_for_price'),
          'function bw_billing_sku_for_price'),
  -- 242 (payments F11 + F16 + R8): the contract's check before its first send, the first send date kept.
  ('242', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_contract_send_check')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_trg_contract_first_sent'),
          'functions bw_contract_send_check, bw_trg_contract_first_sent'),
  -- 231 (privacy P3/P6): band gigs take only band members; payout handles and profiles need real membership.
  ('231', EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'event_members' AND p.policyname = 'event_members_insert'
                   AND strpos(p.with_check, 'bw_is_band_member') > 0)
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_lineup_names'),
          'policy event_members_insert checks bw_is_band_member; function bw_lineup_names'),
  -- 232 (privacy P13/P1): no self-join by invitation; the Invited list says when an address is masked.
  ('232', NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'band_members' AND p.policyname = 'Users can join via invitation')
          AND EXISTS (SELECT 1 FROM pg_proc pp WHERE pp.pronamespace = 'public'::regnamespace AND pp.proname = 'bw_band_invitations'
                       AND 'email_hidden' = ANY (pp.proargnames)),
          'policy "Users can join via invitation" gone; bw_band_invitations returns email_hidden'),
  -- 233 (privacy lows): only a gig's managers remove lineup rows; the membership helpers are not anon's.
  ('233', EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'event_members' AND p.policyname = 'event_members_delete'
                   AND strpos(p.qual, 'bw_can_manage_event') > 0)
          AND NOT has_function_privilege('anon', 'public.bw_is_band_member(uuid, uuid)', 'EXECUTE'),
          'policy event_members_delete checks bw_can_manage_event; bw_is_band_member not executable by anon'),
  -- 235 (offline A9): the copies of a changed setlist no longer count as ready.
  ('235', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_live_pack_mark_stale'),
          'function bw_live_pack_mark_stale'),
  -- 241 (payments R7 + F7 + F10 + R6): the period-end backstop and its daily job.
  ('241', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_billing_reconcile')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_billing_account_over'),
          'functions bw_billing_reconcile, bw_billing_account_over'),
  -- 243 (payments F3 + F4 + F13 + F8/F9): no new function; bw_billing_apply reads a TRANSFER's transfer_from.
  ('243', EXISTS (SELECT 1 FROM body WHERE n = 'bw_billing_apply' AND strpos(src, 'transfer_from') > 0),
          'bw_billing_apply reads transfer_from'),
  -- 244 (payments F5 + F6 + F14 + F15 + F12): a waiting subscription takes its band.
  ('244', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_billing_attach_waiting'),
          'function bw_billing_attach_waiting'),
  -- 245 (point 8): the client chooses an option; the respond function takes it.
  ('245', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_quote_snapshot_choosable'),
          'function bw_quote_snapshot_choosable'),
  -- 246 (quote list 12-15, point 2): the members' cards and the RPC Home reads.
  ('246', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_my_quote_reminders')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'quote_date_reminders' AND c = 'acked_at'),
          'function bw_my_quote_reminders, table quote_date_reminders'),
  -- 247 (ux-gigs 12-15): a gig's estimated guests and performance duration.
  ('247', EXISTS (SELECT 1 FROM col WHERE t = 'events' AND c = 'estimated_guests')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'events' AND c = 'performance_minutes'),
          'columns events.estimated_guests, events.performance_minutes'),
  -- 248 (owner L2): the busy days and the free counts that read them.
  ('248', EXISTS (SELECT 1 FROM col WHERE t = 'member_busy_days' AND c = 'day'),
          'table member_busy_days'),
  -- 250 (gig residencies 12-15): the series, the nights' link and the create RPC.
  ('250', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_create_gig_series')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'events' AND c = 'series_id')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'gig_series_members' AND c = 'fee'),
          'function bw_create_gig_series, column events.series_id, table gig_series_members'),
  -- 253 (audit 12-15 D-13 D-16 D-17): the spot's covered requests and who covers whom.
  ('253', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_event_booked_subs')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'deputy_requests' AND c = 'closed_reason'),
          'function bw_event_booked_subs, column deputy_requests.closed_reason'),
  -- 254 (UX audit 12-15, D-3 D-4 D-9 E-1): payout notes, the flag and the admin hand-over.
  ('254', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_hand_over_admin')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'payout_notes' AND c = 'flagged_at')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'band_admin_handover_marks' AND c = 'txid'),
          'function bw_hand_over_admin, tables payout_notes and band_admin_handover_marks'),
  -- 255 (audit 12-15 D-20): the band's shared files.
  ('255', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_trg_touch_band_file')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'band_files' AND c = 'ref'),
          'function bw_trg_touch_band_file, table band_files'),
  -- 257 (audit 12-15 C-5): the member named stage manager is told.
  ('257', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_trg_stage_manager_notify')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_stage_manager_notify' AND tg.tgrelid = to_regclass('public.events')),
          'function bw_trg_stage_manager_notify (trigger bw_stage_manager_notify on events)'),
  -- 258 (owner 12-16): a new date or start time asks the lineup again.
  ('258', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_trg_event_reask')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_reask_text')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_00_reask' AND tg.tgrelid = to_regclass('public.events'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_00_reask_moved' AND tg.tgrelid = to_regclass('public.events')),
          'functions bw_trg_event_reask (triggers bw_event_00_reask, bw_event_00_reask_moved on events), bw_reask_lineup, bw_reask_text'),
  -- 252 (UX audit B-2): an old build's "Delete chat" only takes the chat off the caller's list.
  ('252', EXISTS (SELECT 1 FROM body WHERE n = 'bw_delete_chat_history' AND strpos(src, '252: remove from my list only') > 0)
          AND NOT EXISTS (SELECT 1 FROM body WHERE n = 'bw_delete_chat_history' AND strpos(src, 'DELETE FROM messages') > 0),
          'bw_delete_chat_history sets cleared_at and deletes no message'),
  -- 256 (UX audit E-14 + E-19 + B-13): join requests for another email, open sign-up, calm decline title.
  ('256', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_request_join_with_invite')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_decide_join_request')
          AND to_regclass('public.band_join_requests') IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_beta_gate' AND tg.tgrelid = to_regclass('auth.users')),
          'table band_join_requests, functions bw_request_join_with_invite + bw_decide_join_request, trigger bw_beta_gate gone'),
  -- 262 (Codex audit 12-17, 01 #7): 254's payout notices keep their own words.
  ('262', EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_server_text' AND tg.tgrelid = to_regclass('public.notifications')
                      AND strpos(pg_get_triggerdef(tg.oid), 'payout_received') > 0),
          'trigger bw_notifications_server_text leaves out payout_sent / payout_received'),
  -- 259 (audit 12-17): the band's today in 257 / 258's triggers; a residency's nights only for who is still in the band.
  ('259', EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_event_reask_moved' AND strpos(src, 'bw_band_time_zone(v_one.band_id)') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_series_invite' AND strpos(src, 'AND public.bw_is_band_member(s.band_id, gm.user_id) LOOP') > 0),
          'bw_trg_event_reask, bw_trg_event_reask_moved, bw_trg_stage_manager_notify read the band''s today; bw_series_add_nights, bw_series_invite skip former members'),
  -- 260 (audit 12-17): a residency is created, or extended, once per request id; the old signatures are gone.
  ('260', to_regclass('public.gig_series_requests') IS NOT NULL
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_gig_series_request_done')
          AND (SELECT count(*) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
                AND p.proname IN ('bw_create_gig_series', 'bw_extend_gig_series')) = 2
          AND (SELECT count(*) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
                AND p.proname IN ('bw_create_gig_series', 'bw_extend_gig_series') AND 'p_request_id' = ANY (p.proargnames)) = 2,
          'table gig_series_requests, function bw_gig_series_request_done; bw_create_gig_series and bw_extend_gig_series take p_request_id, one signature each'),
  -- 261 (Codex audit 12-17): four function bodies (the proof is their lines, markers above) and
  -- the trigger that gives a band event its band's currency.
  ('261', EXISTS (SELECT 1 FROM body WHERE n = 'bw_close_unconfirmed_payout' AND strpos(src, 'BW223') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_link_respond' AND strpos(src, '{src,grossFee}') > 0)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_band_currency' AND tg.tgrelid = to_regclass('public.events')),
          'bw_close_unconfirmed_payout refuses a flagged payout (BW223), bw_quote_link_respond checks the stored option, trigger bw_event_band_currency on events'),
  -- 263 (Codex delta 12-17): residency bodies (the proof is their lines, markers above), the invite
  -- answer, the series-band trigger, and events.currency without a default.
  ('263', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_answer_gig_series_invite')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_end_gig_series_preview')
          AND to_regprocedure('public.bw_end_gig_series(uuid, date, text)') IS NOT NULL
          AND (SELECT count(*) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'bw_end_gig_series') = 1
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_series_band' AND tg.tgrelid = to_regclass('public.events'))
          AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'events'
                        AND c.column_name = 'currency' AND c.column_default IS NULL),
          'functions bw_answer_gig_series_invite and bw_end_gig_series_preview, bw_end_gig_series(uuid, date, text) as its only signature, trigger bw_event_series_band on events, events.currency has no default'),
  -- 264 (Codex delta 12-17): five bodies (markers above), the admins' notices for current admins only, residency summaries untranslated.
  ('264', EXISTS (SELECT 1 FROM pg_policy pl WHERE pl.polname = 'notifications_select_own' AND pl.polrelid = to_regclass('public.notifications')
                      AND strpos(pg_get_expr(pl.polqual, pl.polrelid), 'join_request') > 0)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_server_text' AND tg.tgrelid = to_regclass('public.notifications')
                      AND strpos(pg_get_triggerdef(tg.oid), 'series_summary') > 0)
          AND EXISTS (SELECT 1 FROM pg_policy pl WHERE pl.polname = 'bw_band_files_member_select' AND pl.polrelid = to_regclass('storage.objects')
                      AND strpos(pg_get_expr(pl.polqual, pl.polrelid), 'band_files') > 0)
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_payout_note_money')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_event_confirm_as_gig')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'band_invitations_join_requests_follow' AND tg.tgrelid = to_regclass('public.band_invitations'))
          AND NOT has_column_privilege('authenticated', 'public.notifications', 'data', 'UPDATE')
          AND has_column_privilege('authenticated', 'public.notifications', 'read', 'UPDATE')
          AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'quotes'
                      AND c.column_name = 'vat_rate' AND c.numeric_scale = 3)
          AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'quotes'
                      AND c.column_name = 'deposit_percentage' AND c.numeric_scale >= 2)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_event_confirm_as_gig' AND strpos(src, 'BWQ10') > 0)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'band_invitations_join_requests_gone' AND tg.tgrelid = to_regclass('public.band_invitations'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'band_invitations_join_requests_follow' AND tg.tgrelid = to_regclass('public.band_invitations')
                      AND strpos(pg_get_triggerdef(tg.oid), 'expiry_notified_at') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_link_respond' AND strpos(src, 'This date is already booked at other terms') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_link_respond' AND strpos(src, 'round(q.deposit_percentage, 2)') > 0)
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_event_unconfirm_gig')
          -- by oid: an earlier 264 (unconfirm with one argument) reads false, not an error
          AND coalesce(NOT has_function_privilege('anon', to_regprocedure('public.bw_event_unconfirm_gig(uuid,jsonb)'), 'EXECUTE'), false)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_link_respond' AND strpos(src, 'round(public.bw_quote_num(v_link.snapshot ->> ''net''), 2)') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_event_confirm_as_gig' AND strpos(src, '''undo''') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_event_unconfirm_gig' AND strpos(src, 'Codex r8 #4') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_link_respond' AND strpos(src, 'Codex r8 #5') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_link_respond' AND strpos(src, 'v_link.snapshot ->> ''vatRate''') > 0)
          AND to_regprocedure('public.bw_quote_balance_publish_checked(uuid,jsonb,jsonb,jsonb)') IS NOT NULL
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_balance_publish_checked' AND strpos(src, 'public.bw_quote_balance_mark_sent(') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_balance_publish_checked' AND strpos(src, 'p_expect ->> ''basis''') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_link_respond' AND strpos(src, 'Codex r9 #2') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_link_respond' AND strpos(src, 'Codex r10 #2') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_link_respond' AND strpos(src, 'Codex r10 #3') > 0)
          AND coalesce(NOT has_function_privilege('anon', to_regprocedure('public.bw_quote_balance_publish_checked(uuid,jsonb,jsonb,jsonb)'), 'EXECUTE'), false),
          'policy notifications_select_own keeps payout_flagged / payout_received / join_request to current admins, policy bw_band_files_member_select needs a band_files row (members), trigger bw_notifications_server_text leaves out series_summary, function bw_payout_note_money; rev 2: function bw_event_confirm_as_gig, trigger band_invitations_join_requests_follow, notifications UPDATE only read / read_at, quotes.vat_rate numeric(6,3); r3: quotes.deposit_percentage two decimals, bw_event_confirm_as_gig waits for an open choice (BWQ10), trigger band_invitations_join_requests_gone, bw_decide_join_request locks the invitation first; r4: the respond refuses a choice that would reprice a booked gig, the follow trigger watches role and expiry_notified_at; loop r3: bw_email_invite_sweep re-created; run-4: the respond refuses an option at other rates than the quote and a page without choices off the quote, function bw_event_unconfirm_gig (no anon); r7: the respond compares a page without choices in full and refuses it on a booked date, the confirm returns its undo record, bw_quote_balance_publish_checked (no anon); r8: it works the balance out again and records the send in the same transaction; r9: the gig fee only on the basis picked, every one-offer acceptance against the quote; r10: a page with no total or (taxed) no rate is behind'),
  -- 265 (Codex delta 12-17 H12, M5, rev2 of #703): the answer for what the member saw; open invitations follow a new date.
  ('265', to_regclass('public.event_answer_requests') IS NOT NULL
          AND to_regclass('public.notifications_answer_request_once') IS NOT NULL
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_answer_own_invite')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_invite_refresh_text')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_000_invite_refresh' AND tg.tgrelid = to_regclass('public.events')),
          'table event_answer_requests, index notifications_answer_request_once, functions bw_answer_own_invite, bw_trg_event_invite_refresh (trigger bw_event_000_invite_refresh on events), bw_invite_refresh_text'),
  -- 266 (final audit 12-18 #1): the respond's date check (markers above).
  ('266', EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_link_respond' AND strpos(src, 'final audit #1') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_link_respond' AND strpos(src, 'coalesce(e.event_date, e.date) <> q.event_date') > 0),
          'bw_quote_link_respond: a page for another date, start or end time than the quote, or a gig that disagrees with it, answers stale'),
  -- 267 (Codex final audit 12-18, songs #8): the review handles a details suggestion without writing the notes.
  ('267', EXISTS (SELECT 1 FROM body WHERE n = 'bw_review_song_suggestion' AND strpos(src, 'IF p_applied = ''{}''::jsonb THEN') > 0),
          'bw_review_song_suggestion handles p_applied ''{}'' without writing the notes'),
  -- 273 (urgent 12-20 #73): an invite with no start time is not announced at 20:00 (the proof is its line, markers above).
  ('273', EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_app_notification_text' AND strpos(src, 'urgent 12-20 #73') > 0),
          'bw_trg_app_notification_text: no start time gives the day only, not 20:00'),
  -- 288 (Dec 20 feedback 72, 104): the no-time invite says "(time TBD)" (its line is a marker above), and a poll keeps
  -- what New rehearsal set that it has no column for.
  ('288', EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_app_notification_text' AND strpos(src, 'v_tbd := CASE v_lang') > 0)
          AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'rehearsal_polls'
                        AND c.column_name = 'carry' AND c.data_type = 'jsonb')
          AND has_column_privilege('authenticated', 'public.rehearsal_polls', 'carry', 'SELECT'),
          'bw_trg_app_notification_text: no start time says "(time TBD)" in the reader''s language, a repeating rehearsal locked in says so and asks; column rehearsal_polls.carry, readable by authenticated'),
  -- 293 (Dec 20 feedback, block 5 H3): a declined invite tells who sent it, a role change tells the
  -- person, the invite's name and instrument are kept (the proof is its triggers and columns, markers above).
  ('293', EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_invite_declined_notify' AND tg.tgrelid = to_regclass('public.band_invitations'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_invite_accepted_details' AND tg.tgrelid = to_regclass('public.band_invitations'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_member_role_notify' AND tg.tgrelid = to_regclass('public.band_members'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_member_removed_push' AND tg.tgrelid = to_regclass('public.notifications'))
          AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'band_invitations'
                        AND c.column_name = 'invitee_instrument'),
          'triggers bw_invite_declined_notify and bw_invite_accepted_details on band_invitations, bw_member_role_notify on band_members, bw_notifications_member_removed_push on notifications; column band_invitations.invitee_instrument'),
  -- 268 (final audit 12-18 #10): the reminder body (the proof is its line, markers above), the
  -- column and the trigger that marks a quote whose gig was deleted.
  ('268', EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_quote_gig_retired' AND tg.tgrelid = to_regclass('public.events'))
          AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'quotes'
                        AND c.column_name = 'gig_retired_at')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_quote_new_not_retired' AND tg.tgrelid = to_regclass('public.quotes')),
          'trigger bw_quote_gig_retired on events, column quotes.gig_retired_at, trigger bw_quote_new_not_retired on quotes'),
  -- 269 (final total audit 12-18 #9): a cancelled event takes no answer (the proof is its line, markers above).
  ('269', EXISTS (SELECT 1 FROM body WHERE n = 'bw_answer_own_invite' AND strpos(src, 'final total audit 12-18 #9') > 0),
          'bw_answer_own_invite: a cancelled event answers cancelled and writes nothing'),
  -- 270 (urgent 12-20 #296): a sub deleted from Subs frees their spots; a spot is held only by a sub
  -- who still exists (the proof is the trigger, markers above).
  ('270', EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_band_deputy_delete_free_spots' AND tg.tgrelid = to_regclass('public.band_deputies'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_deputy_text_removed' AND tg.tgrelid = to_regclass('public.notifications'))
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_deputy_request_reply' AND strpos(src, 'urgent 12-20 #296') > 0),
          'triggers bw_band_deputy_delete_free_spots on band_deputies and bw_notifications_deputy_text_removed on notifications; bw_deputy_request_reply: only a sub who exists holds a spot'),
  -- 271 (urgent 12-20 #294): a band member stored once in a quote's lineup (the proof is its line, markers above).
  ('271', EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_save_musicians' AND strpos(src, 'urgent 12-20 #294') > 0),
          'bw_quote_save_musicians: a band member sent twice is stored once'),
  -- 289 (Dec 20 feedback #103): a residency answer only for the nights as the member saw them (the proof is its line, markers above).
  ('289', EXISTS (SELECT 1 FROM body WHERE n = 'bw_answer_gig_series_seen' AND strpos(src, 'Dec 20 feedback #103') > 0)
          AND coalesce(NOT has_function_privilege('anon', to_regprocedure('public.bw_answer_gig_series_seen(uuid,uuid[],uuid[],date,jsonb)'), 'EXECUTE'), false),
          'bw_answer_gig_series_seen (no anon): a night on another day than the one shown writes nothing'),
  -- 280 (12-20 #174): the founding months can be paid for (the proof is its helpers and a line, markers above).
  ('280', EXISTS (SELECT 1 FROM fn WHERE n = 'bw_founding_window_open') AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_founding_grant_open')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_founding_sole_admin')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_checkout_offer' AND strpos(src, '280 (12-20 #174)') > 0)
          -- The three helpers are SECURITY DEFINER: callable by no signed-in or anonymous user.
          AND NOT EXISTS (
            SELECT 1 FROM (VALUES ('public.bw_founding_window_open(uuid,timestamptz)'), ('public.bw_founding_grant_open(text,uuid,timestamptz)'),
                                  ('public.bw_founding_sole_admin(uuid,uuid)')) AS h(sig), (VALUES ('anon'), ('authenticated')) AS r(role)
             WHERE coalesce(has_function_privilege(r.role, to_regprocedure(h.sig), 'EXECUTE'), true)),
          'bw_founding_window_open, bw_founding_grant_open, bw_founding_sole_admin (no one signed in can call them); bw_checkout_offer offers Pro and Bandleader over a founding band''s free months'),
  -- 281 (12-20 #176): a member undoes their own "Received" right after the tap (the proof is its line, markers above).
  ('281', EXISTS (SELECT 1 FROM body WHERE n = 'bw_undo_payout_received' AND strpos(src, '12-20 #176') > 0)
          AND NOT has_function_privilege('anon', to_regprocedure('public.bw_undo_payout_received(uuid)'), 'EXECUTE'),
          'bw_undo_payout_received: the member''s own "Received", within 10 minutes; signed-in users only'),
  -- 299 (feedback 12-20 #223, #225): files in the chat. The message columns, the trigger that checks a
  -- file against its stored object (the proof is its line, markers above), the private bucket and its policies.
  ('299', (SELECT count(*) FROM col WHERE t = 'messages' AND c IN ('file_path', 'file_name', 'file_size', 'file_mime')) = 4
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_message_file' AND tg.tgrelid = to_regclass('public.messages'))
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_message_file' AND strpos(src, 'Feedback 12-20 #225') > 0)
          AND EXISTS (SELECT 1 FROM storage.buckets b WHERE b.id = 'chat-files' AND NOT b.public AND b.file_size_limit = 26214400)
          AND (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
                 AND p.policyname IN ('bw_chat_files_select', 'bw_chat_files_insert', 'bw_chat_files_delete')) = 3
          AND to_regprocedure('public.bw_chat_file_used(text,boolean)') IS NOT NULL
          AND NOT has_function_privilege('authenticated', to_regprocedure('public.bw_chat_files_orphans(integer,text)'), 'EXECUTE')
          AND has_function_privilege('service_role', to_regprocedure('public.bw_chat_files_orphans(integer,text)'), 'EXECUTE'),
          'columns messages.file_path, file_name, file_size, file_mime; trigger bw_message_file on messages; private bucket chat-files (25 MB); its select, insert and delete policies; bw_chat_file_used; bw_chat_files_orphans (server only). The clean-up job itself: docs/release-checklist.md'),
  -- 300 (block 8, 259 + 260): "venue agreed" holds for that version only, and a save goes through
  -- only over the revision it read (the proof is its columns and triggers, markers above).
  ('300', EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'event_stage'
                    AND c.column_name = 'revision')
          AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'event_stage'
                        AND c.column_name = 'agreed_reset_at')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'event_stage_version' AND tg.tgrelid = to_regclass('public.event_stage'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_contracts_rider_version_unmark' AND tg.tgrelid = to_regclass('public.contracts')),
          'columns event_stage.revision and agreed_reset_at, trigger event_stage_version on event_stage, trigger bw_contracts_rider_version_unmark on contracts, function bw_save_event_stage'),
  -- 303 (audit of block 8, 12-21): the proof is its line (markers above), and 175's grants.
  ('303', EXISTS (SELECT 1 FROM body WHERE n = 'bw_can_add_chat_participant' AND strpos(src, '303: a chat whose creator is gone') > 0)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_can_add_chat_participant(uuid,uuid)'), 'EXECUTE'), false)
          AND coalesce(NOT has_function_privilege('anon', to_regprocedure('public.bw_can_add_chat_participant(uuid,uuid)'), 'EXECUTE'), false),
          'bw_can_add_chat_participant: a chat with no creator is joined only by who is already in it; signed-in users only'),
  -- 294 (12-20 #142 #144 #161): the band's record of an answer in one step with an Undo, the members
  -- told only for a confirmed gig, a revert that says why not (the proof is its lines, markers above).
  ('294', EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_mark_outcome' AND strpos(src, '12-20 #142 #144') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_outcome_undo' AND strpos(src, '12-20 #144') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_event_revert_to_quote' AND strpos(src, '12-20 #144 #161') > 0)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_zz_quote_gig_confirmed_notify' AND tg.tgrelid = to_regclass('public.events'))
          AND NOT has_function_privilege('anon', to_regprocedure('public.bw_quote_mark_outcome(uuid, text, text)'), 'EXECUTE')
          -- review 4: the Undo's before-state table is the server's (RLS on, no grant for the app's roles)
          AND to_regclass('public.quote_outcome_undo') IS NOT NULL
          AND EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.quote_outcome_undo') AND c.relrowsecurity)
          AND NOT has_table_privilege('anon', 'public.quote_outcome_undo', 'SELECT, INSERT, UPDATE, DELETE')
          AND NOT has_table_privilege('authenticated', 'public.quote_outcome_undo', 'SELECT, INSERT, UPDATE, DELETE'),
          'bw_quote_mark_outcome, bw_quote_outcome_undo, bw_event_revert_to_quote (signed-in users only); trigger bw_event_zz_quote_gig_confirmed_notify on events; table quote_outcome_undo (RLS on, closed to anon and signed-in users)'),
  -- 295 (12-20 #139): an email that did not go out takes back its send (the proof is its line, markers above).
  ('295', EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_link_send_failed' AND strpos(src, '12-20 #139') > 0)
          AND NOT has_function_privilege('anon', to_regprocedure('public.bw_quote_link_send_failed(uuid,integer)'), 'EXECUTE'),
          'bw_quote_link_send_failed: the caller''s own email send, its newest event, within 10 minutes; signed-in users only'),
  -- 297 (12-20 review M3 and M1, block 6 #170 #167): "Keep this date" on a contract whose gig moved (its column and grant);
  -- the client's contract link (its two functions, the page for anyone with the token, the link for admins; markers above).
  ('297', EXISTS (SELECT 1 FROM col WHERE t = 'contracts' AND c = 'gig_date_kept')
          AND has_column_privilege('authenticated', 'public.contracts', 'gig_date_kept', 'UPDATE')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'contracts' AND c = 'emailed_at')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_contract_view' AND strpos(src, '12-20 review M1 (297)') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_contract_share_link' AND strpos(src, '12-20 review M1 (297)') > 0)
          AND coalesce(has_function_privilege('anon', to_regprocedure('public.bw_contract_view(text,boolean)'), 'EXECUTE'), false)
          AND coalesce(NOT has_function_privilege('anon', to_regprocedure('public.bw_contract_share_link(uuid)'), 'EXECUTE'), false)
          AND EXISTS (SELECT 1 FROM col WHERE t = 'contracts' AND c = 'view_token_email')
          AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'bw_contract_server_cols' AND tgrelid = to_regclass('public.contracts') AND NOT tgisinternal)
          AND to_regclass('public.contract_email_daily') IS NOT NULL
          AND coalesce(NOT has_table_privilege('authenticated', 'public.contract_email_daily', 'SELECT'), false)
          AND to_regclass('public.contract_email_user_daily') IS NOT NULL
          AND coalesce(NOT has_table_privilege('authenticated', 'public.contract_email_user_daily', 'SELECT'), false)
          AND coalesce(NOT has_function_privilege('authenticated', to_regprocedure('public.bw_plan_guard_core(uuid,text,integer)'), 'EXECUTE'), false)
          AND coalesce(NOT has_function_privilege('anon', to_regprocedure('public.bw_plan_guard_core(uuid,text,integer)'), 'EXECUTE'), false)
          AND coalesce(NOT has_function_privilege('service_role', to_regprocedure('public.bw_plan_guard_core(uuid,text,integer)'), 'EXECUTE'), false)
          AND to_regprocedure('public.bw_contract_email_release(uuid,timestamptz,timestamptz,text,text,text,uuid)') IS NOT NULL
          AND coalesce(has_function_privilege('service_role', to_regprocedure('public.bw_contract_email_begin(uuid,uuid)'), 'EXECUTE'), false)
          AND coalesce(NOT has_function_privilege('authenticated', to_regprocedure('public.bw_contract_email_begin(uuid,uuid)'), 'EXECUTE'), false)
          AND coalesce(NOT has_function_privilege('anon', to_regprocedure('public.bw_contract_email_begin(uuid,uuid)'), 'EXECUTE'), false),
          'column contracts.gig_date_kept, which signed-in users may write (075''s policies: admins only); contracts.emailed_at and view_token_email, written by the server only (trigger bw_contract_server_cols); bw_contract_view for anyone with the token, bw_contract_share_link for signed-in users (admins inside); bw_contract_email_begin, _release and _done for the service role only, with the per-band and per-person daily cap tables contract_email_daily and contract_email_user_daily (no access for signed-in users); bw_plan_guard_core, the plan check without 161''s role test, for nobody (internal)'),
  -- 282 (12-20 #118(b)): fees are saved only over the ones the sheet loaded, a save sent twice writes once (markers above), its table closed to clients.
  ('282', EXISTS (SELECT 1 FROM body WHERE n = 'bw_save_event_fees' AND strpos(src, '12-20 #118(b)') > 0)
          AND coalesce(NOT has_function_privilege('anon', to_regprocedure('public.bw_save_event_fees(uuid,uuid,jsonb)'), 'EXECUTE'), false)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_save_event_fees(uuid,uuid,jsonb)'), 'EXECUTE'), false)
          AND to_regclass('public.event_fee_saves') IS NOT NULL
          AND coalesce(NOT has_table_privilege('authenticated', to_regclass('public.event_fee_saves'), 'SELECT, INSERT, UPDATE, DELETE'), false)
          AND coalesce(NOT has_table_privilege('anon', to_regclass('public.event_fee_saves'), 'SELECT, INSERT, UPDATE, DELETE'), false),
          'bw_save_event_fees: the gig''s and the musicians'' fees in one save, only over the ones the sheet loaded, once per request id (event_fee_saves, no access for clients); signed-in users only'),
  -- 292 (block 5 H2): who leaves the band frees their gigs to come and the admins are told; a sub's
  -- yes keeps its fee; a move is one step; a sub with no account is emailed (the proof is the objects
  -- and 178's request open with its line, markers above).
  ('292', EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_band_member_left_spots' AND tg.tgrelid = to_regclass('public.band_members'))
          AND EXISTS (SELECT 1 FROM pg_policy pl WHERE pl.polname = 'notifications_select_own' AND pl.polrelid = to_regclass('public.notifications')
                      AND strpos(pg_get_expr(pl.polqual, pl.polrelid), 'sub_not_emailed') > 0)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_deputy_withdrawn_email' AND tg.tgrelid = to_regclass('public.deputy_requests'))
          -- 298 takes these two over and drops them.
          AND (EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_0_merge' AND tg.tgrelid = to_regclass('public.notifications'))
               OR (EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_deleted_sub_email' AND tg.tgrelid = to_regclass('public.events'))
                   AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_called_off_sub_email' AND tg.tgrelid = to_regclass('public.events'))))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_deputy_answer_guard' AND tg.tgrelid = to_regclass('public.deputy_requests'))
          AND to_regclass('public.sub_email_outbox') IS NOT NULL
          AND to_regclass('public.sub_email_stops') IS NOT NULL
          AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'deputy_requests' AND c.column_name = 'answered_email')
          AND (SELECT count(DISTINCT n) FROM fn WHERE n IN ('bw_sub_email_reserve', 'bw_sub_email_update', 'bw_sub_email_drop', 'bw_sub_email_flush', 'bw_sub_email_claim',
                 'bw_sub_email_sent', 'bw_sub_email_release', 'bw_sub_email_results', 'bw_sub_email_stop', 'bw_sub_email_stop_state', 'bw_sub_email_text', 'bw_sub_email_unsent',
                 'bw_sub_email_gate', 'bw_sub_email_reserve_gig', 'bw_sub_email_waiting', 'bw_sub_email_drop_gig', 'bw_sub_email_last_day')) = 17
          AND EXISTS (SELECT 1 FROM cron.job j WHERE j.jobname = 'bw-sub-email-flush')
          AND EXISTS (SELECT 1 FROM fn WHERE n = 'bw_deputy_request_move')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_deputy_request_open' AND strpos(src, '292 (case 197)') > 0),
          'triggers bw_band_member_left_spots on band_members, bw_deputy_withdrawn_email on deputy_requests, bw_event_deleted_sub_email and bw_event_called_off_sub_email on events (until 298 drops them), bw_deputy_answer_guard on deputy_requests; tables sub_email_outbox and sub_email_stops; column deputy_requests.answered_email; the bw_sub_email_ functions; cron job bw-sub-email-flush; bw_deputy_request_move; bw_deputy_request_open: a yes keeps its fee'),
  -- 284 (Dec 20 feedback case 55): Copy to my bands, an admin of both bands (the proof is its line, markers above,
  -- and its grant to authenticated).
  ('284', EXISTS (SELECT 1 FROM body WHERE n = 'bw_copy_song_to_band' AND strpos(src, 'Copy to my bands (case 55)') > 0)
          AND CASE WHEN to_regprocedure('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)') IS NULL THEN false
                   ELSE has_function_privilege('authenticated', 'public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)', 'EXECUTE') END,
          'bw_copy_song_to_band: copies a song to another band of an admin of both, granted to authenticated'),
  -- 285 (12-20 feedback #251): who saved a song last (the proof is its line, markers above).
  ('285', EXISTS (SELECT 1 FROM col WHERE t = 'songs' AND c = 'updated_by')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_song_updated_by' AND tg.tgrelid = to_regclass('public.songs'))
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_song_updated_by' AND strpos(src, '12-20 #251') > 0),
          'column songs.updated_by, trigger bw_song_updated_by on songs; bw_trg_song_updated_by writes the caller'),
  -- 304 (audit of #725, M5): a suggestion is never accepted over changes the admin hasn't seen.
  ('304', EXISTS (SELECT 1 FROM body WHERE n = 'bw_review_song_suggestion_seen' AND strpos(src, 'audit #725 M5') > 0)
          AND CASE WHEN to_regprocedure('public.bw_review_song_suggestion_seen(uuid, text, text, jsonb, boolean, jsonb)') IS NULL THEN false
                   ELSE has_function_privilege('authenticated', 'public.bw_review_song_suggestion_seen(uuid, text, text, jsonb, boolean, jsonb)', 'EXECUTE') END,
          'bw_review_song_suggestion_seen: refuses when the song changed since the admin opened the suggestion, granted to authenticated'),
  -- 298 (b8 12-20): every change told once (the proof is its triggers, and 292's two emails taken over, markers above).
  ('298', EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_0_merge' AND tg.tgrelid = to_regclass('public.notifications'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_zz_b8_text' AND tg.tgrelid = to_regclass('public.notifications'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_details_notice' AND tg.tgrelid = to_regclass('public.events'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_dates_sub_email' AND tg.tgrelid = to_regclass('public.events'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_01_b8_put_back' AND tg.tgrelid = to_regclass('public.events'))
          AND NOT EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname IN ('bw_event_deleted_sub_email', 'bw_event_called_off_sub_email')),
          'triggers bw_notifications_0_merge and bw_notifications_zz_b8_text on notifications, bw_event_details_notice, bw_event_dates_sub_email and bw_event_01_b8_put_back on events; 292''s bw_event_deleted_sub_email and bw_event_called_off_sub_email gone from events'),
  -- 301 (b8 12-20): the day before, a poll's end, new band files (the proof is its triggers and table, markers above).
  ('301', EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_band_files_added_notify' AND tg.tgrelid = to_regclass('public.band_files'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_rehearsal_poll_gone_delete' AND tg.tgrelid = to_regclass('public.rehearsal_polls'))
          AND to_regclass('public.bw_event_reminders_sent') IS NOT NULL
          AND EXISTS (SELECT 1 FROM cron.job j WHERE j.jobname = 'bw-event-reminders'),
          'triggers bw_band_files_added_notify on band_files and bw_rehearsal_poll_gone_delete on rehearsal_polls; table bw_event_reminders_sent; cron job bw-event-reminders'),
  -- 302 (follow-up of 12-20 #118): a deposit given back comes off a cancelled gig; same grants as 183.
  ('302', EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_deposit_received' AND strpos(src, '12-20 #118 (302)') > 0)
          AND coalesce(NOT has_function_privilege('anon', to_regprocedure('public.bw_quote_deposit_received(uuid,text,numeric,boolean)'), 'EXECUTE'), false)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_quote_deposit_received(uuid,text,numeric,boolean)'), 'EXECUTE'), false),
          'bw_quote_deposit_received: on a cancelled gig a deposit can be marked as not received, none recorded; signed-in users only'),
  -- 305 (final audit A1): an older app's edit never puts a cancelled gig back on (the proof is its line, marker above, and its trigger).
  ('305', EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_0000_stays_cancelled' AND tg.tgrelid = to_regclass('public.events'))
          AND EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure('public.bw_trg_event_stays_cancelled()') AND NOT p.prosecdef),
          'trigger bw_event_0000_stays_cancelled on events; bw_trg_event_stays_cancelled runs as the caller'),
  -- 306 (final audit S1): the proof is its line in 071's guard, whose trigger stays.
  ('306', EXISTS (SELECT 1 FROM body WHERE n = 'bw_guard_rehearsal_task_update' AND strpos(src, '306: a task comes into an event only by who runs that event.') > 0)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_guard_rehearsal_task_update' AND tg.tgrelid = to_regclass('public.rehearsal_tasks'))
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.send_push_notification(uuid, text, text, jsonb)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.send_push_notification(uuid, text, text, jsonb)'), 'EXECUTE'), false),
          'bw_guard_rehearsal_task_update: a task is moved into an event only by who runs it; its trigger on rehearsal_tasks; send_push_notification, if there, not callable by anon or signed-in users'),
  -- 307 (owner, Dec 22): what a gig doesn't need; no function, its column, its check and its SELECT.
  ('309', to_regclass('public.icon_numbers') IS NOT NULL AND to_regclass('public.icon_number_changes') IS NOT NULL
          AND to_regprocedure('public.bw_icon_number(uuid)') IS NOT NULL
          AND to_regprocedure('public.bw_icon_numbers(uuid[])') IS NOT NULL
          AND to_regprocedure('public.bw_icon_number_put(jsonb)') IS NOT NULL
          AND to_regprocedure('public.bw_my_icon_number(text, integer, integer)') IS NOT NULL
          AND to_regprocedure('public.bw_icon_number_due(uuid)') IS NOT NULL
          AND to_regprocedure('public.bw_icon_number_flush()') IS NOT NULL
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_icon_gone' AND tg.tgrelid = to_regclass('public.notifications'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_chat_participants_icon_gone' AND tg.tgrelid = to_regclass('public.chat_participants'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_messages_icon_gone' AND tg.tgrelid = to_regclass('public.messages'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_icon_seen' AND tg.tgrelid = to_regclass('public.notifications'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_chat_participants_icon_seen' AND tg.tgrelid = to_regclass('public.chat_participants')),
          'tables icon_numbers and icon_number_changes; bw_icon_number, bw_icon_numbers, bw_icon_number_put, bw_my_icon_number, bw_icon_number_due, bw_icon_number_flush; triggers on notifications, chat_participants and messages'),
  ('307', EXISTS (SELECT 1 FROM col WHERE t = 'events' AND c = 'not_needed')
          AND EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conname = 'events_not_needed_check' AND c.conrelid = to_regclass('public.events'))
          AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = to_regclass('public.events') AND a.attname = 'not_needed'
                      AND has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT')
                      AND NOT has_column_privilege('anon', a.attrelid, a.attnum, 'SELECT')),
          'column events.not_needed, its check, readable by signed-in users only'),
  -- 308 (Dec 22): one notice for the to-dos given to someone (the proof is its lines, markers above, and its table and trigger).
  ('308', EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.task_notice_queue') AND c.relrowsecurity)
          AND NOT coalesce(has_table_privilege('anon', to_regclass('public.task_notice_queue'), 'SELECT, INSERT, UPDATE, DELETE'), false)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.task_notice_queue'), 'SELECT, INSERT, UPDATE, DELETE'), false)
          AND EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.task_notice_known') AND c.relrowsecurity)
          AND NOT coalesce(has_table_privilege('anon', to_regclass('public.task_notice_known'), 'SELECT, INSERT, UPDATE, DELETE'), false)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.task_notice_known'), 'SELECT, INSERT, UPDATE, DELETE'), false)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_rehearsal_tasks_removed_known' AND tg.tgrelid = to_regclass('public.rehearsal_tasks'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_rehearsal_tasks_assignees_notify' AND tg.tgrelid = to_regclass('public.rehearsal_tasks')
                      AND strpos(pg_get_triggerdef(tg.oid), 'assigned_to') > 0),
          'tables task_notice_queue and task_notice_known, RLS on and closed to anon and signed-in users; trigger bw_rehearsal_tasks_removed_known; trigger bw_rehearsal_tasks_assignees_notify follows assigned_to too'),
  -- 310 (owner, Dec 22): what is packed for a gig; read by its lineup and the admins, written by its function only.
  ('310', to_regprocedure('public.bw_gear_packed(uuid)') IS NOT NULL
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_pack_gear(uuid,uuid,boolean,bigint,bigint)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_pack_gear(uuid,uuid,boolean,bigint,bigint)'), 'EXECUTE'), false)
          AND EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.event_gear_packed') AND c.relrowsecurity)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.event_gear_packed'), 'INSERT, UPDATE, DELETE'), false)
          AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = to_regclass('public.gear_kits') AND a.attname = 'id'
                      AND has_column_privilege('authenticated', a.attrelid, a.attnum, 'INSERT')),
          'table event_gear_packed with RLS, no direct writes; bw_gear_packed and bw_pack_gear, signed-in users only; a new gear kit may bring its id'),
  -- 311 (Dec 23): the App Store review window; its five helpers are callable by no signed-in or anonymous user.
  ('311', NOT EXISTS (
            SELECT 1 FROM (VALUES ('public.bw_ios_review_window()'), ('public.bw_ios_app_request()'), ('public.bw_ios_review_band(uuid)'),
                                  ('public.bw_ios_review_payer(uuid)'), ('public.bw_billing_sandbox_bands(uuid)')) AS h(sig),
                          (VALUES ('anon'), ('authenticated')) AS r(role)
             WHERE coalesce(has_function_privilege(r.role, to_regprocedure(h.sig), 'EXECUTE'), true)),
          'bw_ios_review_window, bw_ios_app_request, bw_ios_review_band, bw_ios_review_payer, bw_billing_sandbox_bands (no one signed in can call them)'),
  -- 312 (Dec 23): a hidden Apple address is never a name (the proof is its line, marker above).
  ('312', NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_display_name(uuid)'), 'EXECUTE'), false),
          'bw_display_name: no name and a Hide My Email address reads "A member"; not callable by users'),
  -- 313 (Dec 23): Pro free for early accounts; its helpers are callable by no signed-in or anonymous user.
  ('313', EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = to_regclass('public.bands') AND t.tgname = 'bw_early_months_new_band' AND t.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = to_regclass('public.band_plans') AND k.conname = 'band_plans_grant_reason_check'
                        AND strpos(pg_get_constraintdef(k.oid), 'early_account') > 0)
          AND NOT EXISTS (
            SELECT 1 FROM (VALUES ('public.bw_founding_months_end()'), ('public.bw_early_months_until()'), ('public.bw_plans_start_on()'), ('public.bw_founding_upcoming(uuid)'),
                                  ('public.bw_early_months_grant()'), ('public.bw_trg_early_months_new_band()'), ('public.bw_founding_grant()')) AS h(sig),
                          (VALUES ('anon'), ('authenticated')) AS r(role)
             WHERE coalesce(has_function_privilege(r.role, to_regprocedure(h.sig), 'EXECUTE'), true)),
          'trigger bw_early_months_new_band on bands, reason early_account in band_plans, bw_early_months_until, bw_plans_start_on, bw_founding_upcoming, bw_early_months_grant (no one signed in can call them)'),
  -- 313's rules, written by hand right after it (release checklist, step 5): the dates of the Terms, and the
  -- lists of bands (kept only in the database). Without them 313 is in and nobody reads a date or gets a month.
  ('313 rules', EXISTS (SELECT 1 FROM public.plan_settings s WHERE s.key = 'founding_rules'
                         AND s.value ->> 'launch_date' = '2027-01-01' AND s.value ->> 'window_months' = '3' AND s.value ->> 'free_months' = 'all'
                         AND jsonb_typeof(s.value -> 'exclude_band_ids') = 'array' AND s.value -> 'exclude_band_ids' <> '[]'
                         AND jsonb_typeof(s.value -> 'partner_band_ids') = 'array' AND s.value -> 'partner_band_ids' <> '[]'),
          'plan_settings.founding_rules: launch_date, window_months, free_months and both lists of bands (written by hand after 313)'),
  -- 314 (Dec 23): report, block and the words a chat refuses. Reports and blocks are closed to
  -- signed-in users (RPCs only), a blocked person's messages are held back by the policy.
  ('314', to_regprocedure('public.bw_my_blocks()') IS NOT NULL
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_report_content(uuid,text,uuid,text,text,boolean)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_report_content(uuid,text,uuid,text,text,boolean)'), 'EXECUTE'), true)
          AND EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.content_reports') AND c.relrowsecurity)
          AND EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.user_blocks') AND c.relrowsecurity)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.content_reports'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.user_blocks'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polname = 'messages_not_from_blocked' AND p.polrelid = to_regclass('public.messages') AND NOT p.polpermissive)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_message_words' AND tg.tgrelid = to_regclass('public.messages'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_00_blocked' AND tg.tgrelid = to_regclass('public.notifications'))
          AND (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
                 AND p.policyname IN ('bw_chat_files_select', 'bw_chat_files_delete') AND strpos(p.qual, 'bw_chat_file_unsent') > 0) = 2,
          'tables user_blocks and content_reports, RLS on and closed to signed-in users; policy messages_not_from_blocked; triggers bw_message_words and bw_notifications_00_blocked; the select and delete policies on chat-files with bw_chat_file_unsent; report and block RPCs, signed-in users only'),
  -- 315 (Dec 23): an App Store subscription bought again after it ended (the proof is its line, marker above).
  ('315', NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_billing_apply(text,jsonb,boolean)'), 'EXECUTE'), true),
          'bw_billing_apply, closed to signed-in users'),
  -- 320 (Dec 24, applied Dec 24): digital scores, a part for each player.
  ('320', EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.song_scores') AND c.relrowsecurity)
          AND EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.song_score_players') AND c.relrowsecurity)
          AND coalesce(has_table_privilege('authenticated', to_regclass('public.song_scores'), 'SELECT'), false)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.song_scores'), 'INSERT, UPDATE, DELETE'), true)
          AND NOT coalesce(has_table_privilege('anon', to_regclass('public.song_scores'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND coalesce(has_table_privilege('authenticated', to_regclass('public.song_score_players'), 'SELECT'), false)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.song_score_players'), 'INSERT, UPDATE, DELETE'), true)
          AND NOT coalesce(has_table_privilege('anon', to_regclass('public.song_score_players'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_save_score(uuid,text,text,jsonb,jsonb,text,jsonb)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_save_score(uuid,text,text,jsonb,jsonb,text,jsonb)'), 'EXECUTE'), true)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_assign_score_parts(uuid,jsonb)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_assign_score_parts(uuid,jsonb)'), 'EXECUTE'), true)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_remove_score(uuid)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_remove_score(uuid)'), 'EXECUTE'), true)
          AND EXISTS (SELECT 1 FROM storage.buckets b WHERE b.id = 'song-scores' AND NOT b.public)
          AND (SELECT count(*) = 3 FROM pg_policies p WHERE p.schemaname = 'storage' AND p.tablename = 'objects' AND p.policyname IN ('bw_song_scores_select', 'bw_song_scores_insert', 'bw_song_scores_delete')),
          'tables song_scores and song_score_players, read by signed-in users, written by three functions only; private bucket song-scores with its three policies'),
  -- 323 (2.0): notices that said the wrong thing. Ten live bodies change; redefined_functions.sql has the ones the release shares.
  ('323', EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_joined_name' AND tg.tgrelid = to_regclass('public.profiles') AND tg.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_app_text' AND strpos(src, '" Il tuo compenso: {fee}."') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_i18n_short_date' AND strpos(src, '323: as the app writes it') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_member_fee_changed' AND strpos(src, 'Dy, Mon FMDD') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_deputy_notify' AND strpos(src, 'Dy, Mon FMDD') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_plan_ending_text' AND strpos(src, 'Mon FMDD, YYYY') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_band_member_changed' AND strpos(src, 'nullif(btrim(bi.invitee_name), '''')') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_event_changed' AND strpos(src, '''FMHH12:MI AM''') > 0),
          'trigger bw_joined_name on profiles; the days and hours as the app writes them; the name on the invite'),
  -- 325 (2.0): My songs, each person's own place. The column no app reads (nor writes: a grant on the whole table would let it, the two triggers don't), the guard on every other table with a band_id, the four questions.
  ('325', EXISTS (SELECT 1 FROM col WHERE t = 'bands' AND c = 'personal_owner')
          AND NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = to_regclass('public.bands') AND a.attname = 'personal_owner'
                         AND (has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT') OR has_column_privilege('anon', a.attrelid, a.attnum, 'SELECT')))
          AND (SELECT count(*) = 4 FROM body WHERE n IN ('bw_is_band_member', 'bw_is_band_admin', 'bw_my_band_ids', 'bw_my_admin_band_ids') AND strpos(src, 'personal_owner') > 0)
          AND (SELECT count(*) = 3 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.bands') AND tg.tgname IN ('on_band_created', 'bw_plan_bands', 'bw_early_months_new_band')
                 AND strpos(pg_get_triggerdef(tg.oid), 'personal_owner IS NULL') > 0)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'aa_bw_personal_band' AND tg.tgrelid = to_regclass('public.events') AND tg.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'aa_bw_personal_owner' AND tg.tgrelid = to_regclass('public.bands') AND tg.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'aa_bw_personal_owner_new' AND tg.tgrelid = to_regclass('public.bands') AND tg.tgenabled <> 'D')
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_my_space(boolean)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_my_space(boolean)'), 'EXECUTE'), true)
          AND (SELECT count(*) = 2 FROM pg_policies p WHERE p.schemaname = 'storage' AND p.tablename = 'objects' AND p.permissive = 'RESTRICTIVE' AND p.policyname IN ('bw_place_uploads_insert', 'bw_place_uploads_update')),
          'column bands.personal_owner, closed to the apps; the four questions of membership know it; a new band''s three triggers skip it; every other table with a band_id refuses it (supabase/checks/325_my_songs.sql names one that doesn''t); bw_my_space'),
  -- 326 (2.0): a song of mine and the same one in a band.
  ('326', EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.song_links') AND c.relrowsecurity)
          AND coalesce(has_table_privilege('authenticated', to_regclass('public.song_links'), 'SELECT'), false)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.song_links'), 'INSERT, UPDATE, DELETE'), true)
          AND NOT coalesce(has_table_privilege('anon', to_regclass('public.song_links'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'aa_bw_personal_band' AND tg.tgrelid = to_regclass('public.song_links') AND tg.tgenabled <> 'D')
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_bring_songs(uuid,uuid[],uuid)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_bring_songs(uuid,uuid[],uuid)'), 'EXECUTE'), true)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_my_song_links(uuid)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_my_song_links(uuid)'), 'EXECUTE'), true)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_take_band_song(uuid,uuid,text[],jsonb)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_take_band_song(uuid,uuid,text[],jsonb)'), 'EXECUTE'), true)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_copy_song_row(public.songs,uuid,uuid,text,boolean)'), 'EXECUTE'), true)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_write_song_parts(uuid,jsonb,text[])'), 'EXECUTE'), true)
          AND (SELECT count(*) = 1 FROM pg_policies p WHERE p.schemaname = 'storage' AND p.tablename = 'objects' AND p.policyname IN ('bw_personal_files_own_delete')),
          'table song_links, read by its owner, written by no app; bw_bring_songs, bw_my_song_links, bw_take_band_song, signed-in users only'),
  -- 327 (2.0): a song or a version proposed to a band.
  ('327', EXISTS (SELECT 1 FROM col WHERE t = 'song_suggestions' AND c = 'from_my_songs')
          AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conname = 'song_suggestions_kind_check' AND k.conrelid = to_regclass('public.song_suggestions') AND strpos(pg_get_constraintdef(k.oid), 'version') > 0)
          AND EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'song_suggestions' AND p.policyname = 'song_suggestions_not_by_hand' AND p.permissive = 'RESTRICTIVE')
          AND EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'songs' AND p.policyname = 'songs_proposed_admins_only' AND p.permissive = 'RESTRICTIVE')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_song_suggestion_fill' AND strpos(src, 'PERFORM public.bw_song_proposal_fits(NEW.proposed);') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_song_suggestion_text' AND strpos(src, 'WHEN ''version.title'' THEN') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_song_suggested' AND strpos(src, 'current_setting(''bw.from_my_songs'', true)') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_review_song_suggestion' AND strpos(src, 'IF g.kind = ''version'' THEN') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_notify_song_updated' AND strpos(src, 'IF public.bw_song_proposed_quietly(p_song_id) THEN RETURN 0; END IF;') > 0
                      AND strpos(src, 'g.created_by = u AND g.reviewed_by = v_uid') > 0)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_my_songs_again' AND tg.tgrelid = to_regclass('public.notifications') AND tg.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_my_songs_left_band' AND tg.tgrelid = to_regclass('public.band_members') AND tg.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_my_songs_link_gone' AND tg.tgrelid = to_regclass('public.song_links') AND tg.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_my_songs_going' AND tg.tgrelid = to_regclass('public.bands') AND tg.tgenabled <> 'D')
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_propose_song(uuid,uuid,text,jsonb)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_propose_song(uuid,uuid,text,jsonb)'), 'EXECUTE'), true)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_review_song_version(uuid,text,text[],text,jsonb)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_review_song_version(uuid,text,text[],text,jsonb)'), 'EXECUTE'), true)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_accept_song_parts(uuid,jsonb,text[])'), 'EXECUTE'), true),
          'column song_suggestions.from_my_songs, the kind version, two restrictive policies, four triggers, a line in five live functions; bw_propose_song and bw_review_song_version, signed-in users only'),
  -- 330 (2.0): the key a song is played in, in one setlist.
  ('330', (SELECT count(*) = 1 FROM pg_attribute a WHERE a.attrelid = to_regclass('public.setlist_songs') AND a.attname IN ('key') AND NOT a.attisdropped
                 AND has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT') AND has_column_privilege('authenticated', a.attrelid, a.attnum, 'INSERT') AND has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE'))
          AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conname = 'setlist_songs_key_shape' AND k.conrelid = to_regclass('public.setlist_songs') AND k.convalidated)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_live_pack_stale_setlist_songs_upd' AND tg.tgrelid = to_regclass('public.setlist_songs') AND strpos(pg_get_triggerdef(tg.oid), 'old.key IS DISTINCT FROM new.key') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_deputy_request_extras' AND strpos(src, '''key'', coalesce(ss.key,') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_deputy_request_rehearsal' AND strpos(src, '''key'', coalesce(ss.key,') > 0),
          'column setlist_songs.key with its grants and its check; 235''s trigger watches it; a sub reads it'),
  -- 331 (2.0): how each person reads their songs (no function: its table and its one policy).
  ('331', EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.song_page_prefs') AND c.relrowsecurity)
          AND coalesce(has_table_privilege('authenticated', to_regclass('public.song_page_prefs'), 'SELECT') AND has_table_privilege('authenticated', to_regclass('public.song_page_prefs'), 'INSERT') AND has_table_privilege('authenticated', to_regclass('public.song_page_prefs'), 'DELETE'), false)
          AND NOT coalesce(has_table_privilege('anon', to_regclass('public.song_page_prefs'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND (SELECT count(*) = 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'song_page_prefs' AND strpos(p.qual, 'auth.uid()') > 0 AND strpos(p.with_check, 'auth.uid()') > 0),
          'table song_page_prefs, its owner only'),
  -- 332 (2.0): the two switches (no function: its rows; on or off, they are there).
  ('332', (SELECT keys @> ARRAY['song_page_v2', 'my_songs'] FROM flag),
          'app_flags rows song_page_v2 and my_songs'),
  -- 333 (2.0): what a band writes on a song. The live bodies it changes: redefined_functions.sql.
  ('333', (SELECT count(*) = 1 FROM pg_attribute a WHERE a.attrelid = to_regclass('public.songs') AND a.attname IN ('band_marks') AND NOT a.attisdropped
                 AND has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT') AND has_column_privilege('authenticated', a.attrelid, a.attnum, 'INSERT') AND has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE'))
          AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conname = 'songs_band_marks_shape' AND k.conrelid = to_regclass('public.songs') AND k.convalidated)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_live_pack_song' AND tg.tgrelid = to_regclass('public.songs') AND strpos(pg_get_triggerdef(tg.oid), 'old.band_marks IS DISTINCT FROM new.band_marks') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_take_band_song' AND strpos(src, 'public.bw_take_band_marks(') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_bring_songs' AND strpos(src, 'public.bw_link_base(src, v_mine)') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_propose_song' AND strpos(src, 'public.bw_link_base(s, m.id)') > 0)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_take_band_marks(uuid,jsonb,jsonb,text[])'), 'EXECUTE'), true),
          'column songs.band_marks with its grants and its check; 215''s trigger watches it; the copies and My songs carry it'),
  -- 334 (2.0): what a person writes on a song with the pencil.
  ('334', EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.song_personal_marks') AND c.relrowsecurity)
          AND coalesce(has_table_privilege('authenticated', to_regclass('public.song_personal_marks'), 'SELECT') AND has_table_privilege('authenticated', to_regclass('public.song_personal_marks'), 'INSERT') AND has_table_privilege('authenticated', to_regclass('public.song_personal_marks'), 'DELETE'), false)
          AND NOT coalesce(has_table_privilege('anon', to_regclass('public.song_personal_marks'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND (SELECT count(*) = 4 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'song_personal_marks' AND strpos(coalesce(p.qual, p.with_check), 'auth.uid()') > 0)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'song_personal_marks_keep' AND tg.tgrelid = to_regclass('public.song_personal_marks') AND tg.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_bring_songs' AND strpos(src, 'INSERT INTO song_personal_marks (song_id, user_id, mark, created_at)') > 0),
          'table song_personal_marks, its author only, four policies; bw_bring_songs brings them'),
  -- 335 (2.0): a song's recording and its backing track. The live bodies it changes: redefined_functions.sql.
  ('335', (SELECT count(*) = 2 FROM pg_attribute a WHERE a.attrelid = to_regclass('public.songs') AND a.attname IN ('other_audio_url', 'other_audio_timing') AND NOT a.attisdropped
                 AND has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT') AND has_column_privilege('authenticated', a.attrelid, a.attnum, 'INSERT') AND has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE'))
          AND (SELECT count(*) = 4 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.songs') AND tg.tgenabled <> 'D' AND tg.tgname IN ('a_bw_song_files_named', 'aa_bw_song_two_files', 'ab_bw_song_files_kept', 'ac_bw_song_timing_file'))
          AND (SELECT count(*) = 2 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.songs') AND tg.tgname IN ('songs_file_not_removed', 'songs_file_left') AND strpos(pg_get_triggerdef(tg.oid), 'other_audio_url') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_copy_song_row' AND strpos(src, 'other_audio_timing') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_my_song_links' AND strpos(src, 'other_audio_url') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_song_file_used_by_song' AND strpos(src, 'other_audio_url') > 0)
          AND to_regclass('public.songs_other_audio_ref_idx') IS NOT NULL,
          'columns songs.other_audio_url and other_audio_timing with their grants; four triggers in their order; 197''s clean-up looks at the second file too'),
  -- 336 (2.0): a song's pages, photos and PDFs beyond its first file.
  ('336', EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.song_pages') AND c.relrowsecurity)
          AND coalesce(has_table_privilege('authenticated', to_regclass('public.song_pages'), 'SELECT'), false)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.song_pages'), 'INSERT, UPDATE, DELETE'), true)
          AND NOT coalesce(has_table_privilege('anon', to_regclass('public.song_pages'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.song_page_files_left') AND c.relrowsecurity)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.song_page_files_left'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_save_song_pages(uuid,text,jsonb,jsonb,jsonb,timestamptz)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_save_song_pages(uuid,text,jsonb,jsonb,jsonb,timestamptz)'), 'EXECUTE'), true)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_song_pages_unused(uuid)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_song_pages_unused(uuid)'), 'EXECUTE'), true)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'songs_pages_left' AND tg.tgrelid = to_regclass('public.songs') AND tg.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'song_pages_files_left' AND tg.tgrelid = to_regclass('public.song_pages') AND tg.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM storage.buckets b WHERE b.id = 'song-pages' AND NOT b.public)
          AND (SELECT count(*) = 3 FROM pg_policies p WHERE p.schemaname = 'storage' AND p.tablename = 'objects' AND p.policyname IN ('bw_song_pages_select', 'bw_song_pages_insert', 'bw_song_pages_delete'))
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_plan_storage_bytes' AND strpos(src, 'o.bucket_id IN (''song-files'', ''song-pages'')') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_plan_storage_ok' AND strpos(src, '''song-files'', ''song-pages'',') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_place_upload_ok' AND strpos(src, '''song-pages''') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_personal_band_tables' AND strpos(src, '''song_pages''') > 0)
          AND (SELECT keys @> ARRAY['song_pages'] FROM flag),
          'tables song_pages (read by signed-in users, written by its function) and song_page_files_left (closed); private bucket song-pages with its three policies, counted in the band''s storage; app_flags row song_pages'),
  -- 337 (2.0): new songs in the band told once, grouped; the author of a correction told once; a sub reads the song's own key.
  ('337', EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.song_notice_queue') AND c.relrowsecurity)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.song_notice_queue'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND NOT coalesce(has_table_privilege('anon', to_regclass('public.song_notice_queue'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_song_notice_flush()'), 'EXECUTE'), true)
          AND (SELECT count(*) = 2 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.songs') AND tg.tgenabled <> 'D' AND tg.tgname IN ('songs_news_insert', 'songs_news_update'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.notifications') AND tg.tgenabled <> 'D' AND tg.tgname = 'bw_notifications_song_added_once')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_dispatch_push' AND strpos(src, '''song_updated'', ''song_added'')') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_notify_song_updated' AND strpos(src, 'song_notice_queue') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_notify_song_suggestion_outcome' AND strpos(src, 'still_mine') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_deputy_request_extras' AND strpos(src, '''own_key''') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_deputy_request_rehearsal' AND strpos(src, '''own_key''') > 0),
          'table song_notice_queue (closed), emptied every minute by bw_song_notice_flush; two triggers on songs, one on notifications; one line more in five live bodies'),
  -- 338 (2.0): what the client had paid, kept when the price changes or the gig is cancelled, read by admins only; a fee paid on a cancelled gig is on the statement.
  ('338', (SELECT count(*) = 4 AND NOT bool_or(has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT') OR has_column_privilege('anon', a.attrelid, a.attnum, 'SELECT'))
             FROM pg_attribute a WHERE a.attrelid = to_regclass('public.events') AND NOT a.attisdropped AND a.attname IN ('paid_amount', 'paid_later_amount', 'paid_later_on', 'kept_amount'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.events') AND tg.tgenabled <> 'D' AND tg.tgname = 'bw_event_paid_amount')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_event_private' AND strpos(src, '''paid_amount'', e.paid_amount') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_money_overview' AND strpos(src, 'g.paid_later_on BETWEEN') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_member_statement' AND strpos(src, 'AND em.paid_at IS NOT NULL') > 0),
          'columns paid_amount, paid_later_amount, paid_later_on, kept_amount on events (no grant to read them), kept by a trigger of its own; a line more in three live bodies'),
  -- 339 (2.0): a repeating rehearsal after its first night: the offline copies look at its next night, the member numbers count each one.
  ('339', to_regprocedure('public.bw_event_nights(date, boolean, jsonb, date, date)') IS NOT NULL
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_event_night_from(date, boolean, jsonb, date)'), 'EXECUTE'), true)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_live_pack_window_events' AND strpos(src, 'bw_event_night_from') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_live_pack_queue' AND strpos(src, 'bw_event_night_from') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_live_pack_mark_stale' AND strpos(src, 'bw_event_night_from') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_live_pack_invite_row' AND strpos(src, '''night''') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_live_pack_invite_sweep' AND strpos(src, 'r.first_night') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_live_pack_downloaded' AND strpos(src, 'EXCEPTION WHEN others') > 0)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.live_pack_status') AND tg.tgenabled <> 'D' AND tg.tgname = 'bw_live_pack_status_told')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_live_pack_remind' AND strpos(src, 'bw_live_pack_night_passed') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_member_stats' AND strpos(src, 'bw_event_nights') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_member_stats' AND strpos(src, 'event_member_nights') > 0)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_my_kept_nights()'), 'EXECUTE') AND NOT has_function_privilege('anon', to_regprocedure('public.bw_my_kept_nights()'), 'EXECUTE'), false)
          AND to_regclass('public.event_member_nights') IS NOT NULL
          AND coalesce(NOT has_table_privilege('authenticated', to_regclass('public.event_member_nights'), 'SELECT, INSERT, UPDATE, DELETE'), false)
          AND coalesce(NOT has_table_privilege('anon', to_regclass('public.event_member_nights'), 'SELECT, INSERT, UPDATE, DELETE'), false)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_member_nights' AND tg.tgrelid = to_regclass('public.event_members'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_0000_nights' AND tg.tgrelid = to_regclass('public.events'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_band_member_00_nights' AND tg.tgrelid = to_regclass('public.band_members')),
          'functions bw_event_night_from, bw_event_nights, bw_live_pack_night_passed and bw_live_pack_downloaded (its trigger on live_pack_status), table event_member_nights (no app can touch it; bw_my_kept_nights gives a person their own) kept by triggers on event_members, events and band_members, not callable by users; a line or two more in six live-pack bodies and in bw_member_stats'),
  -- 340 (2.0): a setlist's keys saved with its songs, in one transaction.
  ('340', EXISTS (SELECT 1 FROM body WHERE n = 'bw_save_setlist_songs' AND strpos(src, 'key = CASE WHEN k.has_key THEN k.key ELSE ss.key END') > 0
                    AND strpos(src, '(setlist_id, song_id, position, set_number, notes, key)') > 0 AND strpos(src, 'jsonb_build_object(''key'', ss.key)') > 0)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_save_setlist_songs(uuid,jsonb,text,jsonb)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_save_setlist_songs(uuid,jsonb,text,jsonb)'), 'EXECUTE'), true),
          'bw_save_setlist_songs reads and gives back each song''s key, signed-in users only'),
  -- 341 (2.0): a notice of a repeating rehearsal says its next night, or the last it had (the lines: redefined_functions.sql).
  ('341', to_regprocedure('public.bw_event_notice_day(date, boolean, jsonb, uuid)') IS NOT NULL
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_event_notice_day(date, boolean, jsonb, uuid)'), 'EXECUTE'), true)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.notifications') AND tg.tgenabled <> 'D' AND tg.tgname = 'bw_notifications_0_next_night')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.notifications') AND tg.tgenabled <> 'D' AND tg.tgname = 'bw_notifications_00_whose_event')
          AND NOT EXISTS (SELECT 1 FROM body WHERE n IN ('bw_trg_stage_manager_notify', 'bw_deputy_covered_notify', 'bw_deputy_booked_notify') AND strpos(src, 'Dy, Mon DD') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_i18n_short_date' AND strpos(src, 'WHEN ''pt'' THEN '' de''') > 0)
          AND (SELECT count(*) = 11 FROM body WHERE strpos(src, 'public.bw_event_notice_day(') > 0
                AND n IN ('bw_trg_event_changed', 'bw_trg_server_notification_text', 'bw_trg_app_notification_text', 'bw_trg_event_b8_mark', 'bw_trg_event_details_notice', 'bw_trg_deputy_gig_changed',
                          'bw_trg_deputy_notification_text', 'bw_deputy_request_reply', 'bw_deputy_notify', 'bw_deputy_covered_notify', 'bw_deputy_booked_notify'))
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_event_b8_put_back' AND strpos(src, 'm ->> ''next_day''') > 0),
          'functions bw_event_notice_day, bw_trg_app_notice_next_night and bw_trg_notice_whose_event (their triggers on notifications), not callable by users; a line or two in thirteen live bodies that write notices, and the day written as the app writes it in bw_i18n_short_date'),
  -- 342 (2.0): a client's yes refused because the gig has another date or time than its quote tells the band's admins, once.
  ('342', EXISTS (SELECT 1 FROM body WHERE n = 'bw_quote_link_respond' AND strpos(src, 'PERFORM public.bw_quote_tell_apart(v_link.quote_id); -- 342') > 0 AND strpos(src, 'PERFORM public.bw_quote_no_again(v_link.id, v_reason); -- 342') > 0)
          AND (SELECT count(*) = 2 FROM body WHERE strpos(src, CASE n WHEN 'bw_quote_balance_publish_checked' THEN 'v_dep := least(v_dep, (SELECT round(e.kept_amount, 2)' WHEN 'bw_quote_link_view' THEN 'CASE WHEN e.kept_amount IS NOT NULL OR e.paid_later_amount IS NOT NULL THEN round(e.paid_amount' END) > 0)
          AND (SELECT count(*) = 2 FROM pg_trigger t WHERE t.tgname = 'bw_quote_apart_forget' AND t.tgrelid IN (to_regclass('public.events'), to_regclass('public.quotes')))
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_quote_tell_apart(uuid)'), 'EXECUTE'), true)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_quote_tell_apart(uuid)'), 'EXECUTE'), true)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_quote_save_current(uuid,timestamptz,jsonb,jsonb,jsonb)'), 'EXECUTE') AND NOT has_function_privilege('anon', to_regprocedure('public.bw_quote_save_current(uuid,timestamptz,jsonb,jsonb,jsonb)'), 'EXECUTE'), false)
          AND (SELECT count(*) = 2 FROM body WHERE n IN ('bw_sub_email_gate', 'bw_sub_email_withdrawn') AND strpos(src, 'public.bw_event_notice_day(') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_band_member_left_spots' AND strpos(src, '(f.day IS NOT NULL OR f.first IS NULL)') > 0)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_accept_invitation(uuid,uuid)'), 'EXECUTE')
                           OR has_function_privilege('anon', to_regprocedure('public.bw_decline_invitation(uuid)'), 'EXECUTE')
                           OR has_function_privilege('anon', to_regprocedure('public.bw_my_pending_invitations()'), 'EXECUTE')
                           OR has_function_privilege('anon', to_regprocedure('public.bw_trg_song_updated_by()'), 'EXECUTE')
                           OR has_function_privilege('authenticated', to_regprocedure('public.bw_trg_song_updated_by()'), 'EXECUTE'), true)
          AND EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.quote_apart_told') AND c.relrowsecurity)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.quote_apart_told'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND NOT coalesce(has_table_privilege('anon', to_regclass('public.quote_apart_told'), 'SELECT, INSERT, UPDATE, DELETE'), true),
          'a line in bw_quote_link_respond, functions bw_quote_tell_apart and bw_quote_apart_text (no app calls them), table quote_apart_told (closed); bw_quote_save_current, signed-in users only; anon can’t call the invitation functions (044) nor 285’s trigger one'),
  -- 343 (2.0): "sent" written by the app over a quote that isn't a draft keeps the status and send date there.
  ('343', EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.quotes') AND tg.tgname = 'bw_quote_sent_kept' AND tg.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure('public.bw_trg_quote_sent_kept()') AND NOT p.prosecdef)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_trg_quote_sent_kept()'), 'EXECUTE'), true),
          'a trigger on quotes and its function (it runs as whoever writes; no app can call it)'),
  -- 344 (2.0): the client's quote page, the rider and the contract say that the gig was called off (three lines, above).
  ('344', (SELECT count(*) = 3 FROM body WHERE n IN ('bw_quote_link_view', 'bw_rider_view', 'bw_contract_view') AND strpos(src, '''called_off'', ') > 0)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_344_lines()'), 'EXECUTE'), true)
          AND coalesce(has_function_privilege('anon', to_regprocedure('public.bw_quote_link_view(text)'), 'EXECUTE'), false),
          'a line in bw_quote_link_view, bw_rider_view and bw_contract_view; the list of them, which no app can call'),
  -- 345 (2.0.1): Bandleader for good in the owners' own bands, from a list written by hand.
  ('345', EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.band_members') AND tg.tgname = 'bw_owner_bands' AND tg.tgenabled <> 'D')
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_owner_bands_grant(uuid[])'), 'EXECUTE'), true)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_owner_band_give(uuid)'), 'EXECUTE'), true)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_owner_ids()'), 'EXECUTE'), true),
          'a trigger on band_members and four functions no app can call; nothing is given until the list is written'),
  -- 346: song_scores.anchor, written by one trigger.
  ('346', EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = to_regclass('public.song_scores') AND a.attname = 'anchor' AND NOT a.attisdropped)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.song_scores') AND tg.tgname = 'bw_score_anchor' AND tg.tgenabled <> 'D')
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_score_anchor(uuid)'), 'EXECUTE'), true)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_score_anchor(uuid)'), 'EXECUTE'), true),
          'song_scores.anchor, the trigger that writes it and two functions no app can call'),
  -- 347: the payer's own subscription, no second one by accident, and an email about what went wrong.
  ('347', EXISTS (SELECT 1 FROM body WHERE n = 'bw_band_entitlements' AND strpos(src, '''billing'', public.bw_payer_billing(p_band_id, auth.uid())') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_checkout_offer' AND strpos(src, 'public.bw_checkout_hold(p_band_id, v_uid, p_plan)') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_plan_ending_notices' AND strpos(src, 'THEN ''founding'' ELSE r.kind END') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_plan_ending_text' AND strpos(src, '''body.founding''') > 0)
          AND to_regclass('public.payment_waits') IS NOT NULL AND to_regclass('public.billing_alerts') IS NOT NULL
          AND EXISTS (SELECT 1 FROM col WHERE t = 'billing_events' AND c = 'alerted_at')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'billing_events' AND c = 'settled_at')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'billing_accounts' AND c = 'past_due_since')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'billing_accounts' AND c = 'grace_until')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'billing_accounts' AND c = 'refunded_until')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'billing_accounts' AND c = 'two_told')
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_two_payers_notices()'), 'EXECUTE'), true)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_billing_apply' AND strpos(src, 'PERFORM public.bw_billing_note_account(v_acct, v_status, v_at, v_keep, p_event)') > 0)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_payment_proved(uuid, uuid, text, text, text)'), 'EXECUTE'), true)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.payment_waits'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.billing_alerts'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_my_subscriptions()'), 'EXECUTE'), false)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_payment_sent(uuid, text)'), 'EXECUTE'), false)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_send_counts(uuid, uuid, uuid)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_billing_states(uuid, uuid)'), 'EXECUTE'), true),
          'three tables no app can read, three columns on billing_events and four on billing_accounts, lines in nine functions (above); three functions for the app'),
  -- 348: what became of an invite, and a no taken back.
  ('348', coalesce(has_function_privilege('anon', to_regprocedure('public.bw_invitation_state(uuid)'), 'EXECUTE'), false)
          AND coalesce(has_function_privilege('anon', to_regprocedure('public.bw_undecline_invitation(uuid)'), 'EXECUTE'), false)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.band_invitations'), 'SELECT'), true),
          'two functions the invite''s link can call; the table of the invites still closed to the apps'),
  -- 350: Remind, and what each one said about a possible date.
  ('350', EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.events') AND tg.tgname = 'bw_event_00_a_hold_said' AND tg.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_rehearsal_subs_changed' AND strpos(src, 'PERFORM public.bw_deputy_reask(v_moved::uuid, (') > 0)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.notifications') AND tg.tgname = 'bw_notifications_0_said_free' AND tg.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'event_date_holds' AND c = 'said_free')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'event_date_holds' AND c = 'said_busy')
          AND EXISTS (SELECT 1 FROM col WHERE t = 'deputy_requests' AND c = 'yes_before')
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.answer_reminders'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_remind_unanswered(text, uuid)'), 'EXECUTE'), false)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_lineup_waiting(text, uuid)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_unanswered(text, uuid)'), 'EXECUTE'), true),
          'a table no app can read, two columns on event_date_holds, one on deputy_requests, two triggers, two functions for admins'),
  -- 351 (walk, journey I): "Gig confirmed" is pushed; days and hours in notices written one way.
  ('351', EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.notifications') AND tg.tgenabled <> 'D' AND tg.tgname = 'bw_notifications_confirmed_push')
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_confirmed_push_wanted(uuid, uuid, jsonb)'), 'EXECUTE'), true)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_notice_clock(text, text)'), 'EXECUTE'), true)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_dispatch_push' AND strpos(src, 'bw_confirmed_push_wanted') > 0
                       AND strpos(src, 'CASE WHEN length(NEW.body) > 300 THEN') > 0) -- a long message rings too: not in the first 351
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_flag_payout' AND strpos(src, 'bw_i18n_short_date(v_date, l.lang)') > 0)
          -- 2-I: not in the 351 of before.
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_member_note_words(text, jsonb, text)'), 'EXECUTE'), true)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_deputy_request_cancelled' AND strpos(src, '<> ''covered''') > 0),
          'a deferred trigger on notifications, four functions no app can call, a line or two in fourteen live bodies that write notices and emails'),
  -- 352 (walk, journey F): an accepted quote is changed with the client's yes; a quote with money recorded isn't deleted.
  ('352', EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'quote_links' AND c.column_name = 'change')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.quotes') AND tg.tgname = 'bw_quote_money_kept' AND tg.tgenabled <> 'D'
                        AND pg_get_triggerdef(tg.oid) ~* 'WHEN .*current_user' AND (SELECT p.prosecdef FROM pg_proc p WHERE p.oid = tg.tgfoid))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.events') AND tg.tgname = 'bw_event_balance_day' AND tg.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.quote_links') AND tg.tgname = 'bw_link_balance_day' AND tg.tgenabled <> 'D')
          AND coalesce(has_function_privilege('anon', to_regprocedure('public.bw_quote_change_respond(text, text, text, integer, text)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_quote_change_settle(uuid, text, integer)'), 'EXECUTE'), true)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_quote_change_close(uuid, text, text, text, uuid)'), 'EXECUTE'), true)
          AND (SELECT count(*) = 1 FROM body WHERE n = 'bw_quote_link_view' AND strpos(src, 'bw_quote_change_shown(v_link)') > 0),
          'a column of quote_links, a trigger on quotes that reads the money as the owner, one on events and one on quote_links for the day of a balance, the answer by link, and what no app can call'),
  -- 353 (walk 12-27): a member who leaves keeps their own pay readable; the band's questions close; the admins are told.
  ('353', (SELECT count(*) = 2 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.band_members') AND tg.tgname IN ('bw_band_member_zz_left_notices', 'bw_band_member_zz_left_owed') AND tg.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_member_statement' AND strpos(src, '-- 353: their own rows') > 0)
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_my_former_band_money()'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_my_former_band_money()'), 'EXECUTE'), true),
          'two triggers on band_members, one line of bw_member_statement, and bw_my_former_band_money for signed-in people'),
  -- 354 (walk, a member's): Calendar sync says which dates wait for an answer.
  ('354', EXISTS (SELECT 1 FROM body WHERE n = 'bw_member_calendar_feed' AND strpos(src, '''answer_needed''') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_member_calendar_event' AND strpos(src, '''answer_needed''') > 0)
          AND coalesce(has_function_privilege('anon', to_regprocedure('public.bw_member_calendar_feed(text)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_member_calendar_event(uuid, uuid)'), 'EXECUTE'), true),
          'one line in the two live bodies behind Calendar sync'),
  -- 355 (walk, a member's): "I can't" on one date of a repeating rehearsal.
  ('355', coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_answer_night(uuid, date, text, text, boolean, timestamptz, jsonb, uuid, uuid)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_answer_night(uuid, date, text, text, boolean, timestamptz, jsonb, uuid, uuid)'), 'EXECUTE'), true)
          AND coalesce(has_table_privilege('authenticated', to_regclass('public.event_night_answers'), 'SELECT'), false)
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.event_night_answers'), 'INSERT, UPDATE, DELETE'), true)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_event_remind' AND strpos(src, 'bw_cant_on') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_member_calendar_feed' AND strpos(src, 'bw_rule_without_cant') > 0),
          'a table the band reads and no app writes, one function to answer for oneself, a line in thirteen live bodies'),
  -- 356 (walk): a past night leaves its series on its own day, and what was of it goes with it (the proof is its lines, markers above).
  ('356', (SELECT count(*) = 2 FROM body WHERE n IN ('bw_night_lineup', 'bw_night_goes'))
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_move_rehearsal_date' AND strpos(src, 'AND p_new_date <> p_date THEN -- 356') > 0 AND strpos(src, 'bw_night_lineup(') > 0 AND strpos(src, 'bw_night_goes(') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_events_skip_notice' AND strpos(src, 'CONTINUE WHEN v_new_ev.event_date < public.bw_sub_email_today(NEW.band_id); -- 356') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_rehearsal_subs_changed' AND strpos(src, 'AND NOT (v_to ? ''place'')') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_event_dates_sub_email' AND strpos(src, 'IF to_char(v_to_day, ''YYYY-MM-DD'') = ALL (v_days)') > 0)
          AND (SELECT count(*) = 2 FROM body WHERE n IN ('bw_trg_rehearsal_session_guard', 'bw_trg_rehearsal_note_guard') AND strpos(src, 'current_setting(''bw.night_goes_to'', true)') > 0)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_night_goes(uuid, uuid, date)'), 'EXECUTE'), true)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_night_lineup(uuid, uuid, date)'), 'EXECUTE'), true),
          'two functions no app can call, and their lines in six live bodies'),
  -- 357 (walk): the date a moved night took the place of: members read it, no app writes it.
  ('357', EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'events' AND c.column_name = 'moved_from')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_move_rehearsal_date' AND strpos(src, 'jsonb_build_object(''moved_from'', p_date); -- 357') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_restore_rehearsal_date' AND strpos(src, 'AND moved_from = p_date; -- 357') > 0)
          AND EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure('public.bw_trg_events_keep_skip_dates()') AND p.prosecdef AND strpos(p.prosrc, 'IF v_shift <> 0 OR v_monthly THEN -- 357') > 0)
          AND EXISTS (SELECT 1 FROM information_schema.column_privileges g WHERE g.table_schema = 'public' AND g.table_name = 'events' AND g.column_name = 'moved_from' AND g.grantee = 'authenticated' AND g.privilege_type = 'SELECT')
          AND NOT EXISTS (SELECT 1 FROM information_schema.column_privileges g WHERE g.table_schema = 'public' AND g.table_name = 'events' AND g.column_name = 'moved_from' AND g.grantee = 'anon' AND g.privilege_type = 'SELECT')
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_moved_from_kept' AND tg.tgrelid = to_regclass('public.events') AND tg.tgenabled = 'O'),
          'events.moved_from, read by members and held by a trigger; lines in three live bodies'),
  -- 358: the notice to who runs playback says so.
  ('358', EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_stage_manager_notify' AND strpos(src, 'ELSE ''You run playback for '' || v_title END; -- 358') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_stage_manager_notify' AND strpos(src, '''La regia è tua: '' || v_title') > 0),
          'one notice, in six languages, and none for a gig called off, played or a draft'),
  -- 359: For the band: sets, meal, parking, what is already there.
  ('359', (SELECT count(*) = 6 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'events'
             AND c.column_name IN ('set_count', 'meal_included', 'meal_time', 'meal_place', 'arrival_notes', 'on_site'))
          AND EXISTS (SELECT 1 FROM information_schema.column_privileges g WHERE g.table_schema = 'public' AND g.table_name = 'events' AND g.column_name = 'arrival_notes' AND g.grantee = 'authenticated' AND g.privilege_type = 'SELECT')
          AND NOT EXISTS (SELECT 1 FROM information_schema.column_privileges g WHERE g.table_schema = 'public' AND g.table_name = 'events' AND g.column_name = 'arrival_notes' AND g.grantee = 'anon' AND g.privilege_type = 'SELECT')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_deputy_request_extras' AND strpos(src, 'jsonb_build_object(''for_band'', (') > 0)
          AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'gig_series' AND c.column_name = 'for_band')
          AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = to_regclass('public.gig_series') AND k.conname = 'gig_series_for_band_check')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_deputy_gig_changed' AND strpos(src, '-- 359: a new name or new notes are told by bw_trg_event_band_notice') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_series_add_nights' AND strpos(src, 's.for_band ->> ''dress_code''') > 0)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_details_notice' AND tg.tgrelid = to_regclass('public.events')
                        AND tg.tgfoid = to_regprocedure('public.bw_trg_event_band_notice()')),
          'six columns on events, read by members; one key more for a sub who said yes; a residency keeps them and makes its nights with them; a change is one quiet inbox line'),
  -- 360: Track, a song on its bars.
  ('360', EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'songs' AND c.column_name = 'track_plan')
          AND EXISTS (SELECT 1 FROM information_schema.column_privileges g WHERE g.table_schema = 'public' AND g.table_name = 'songs' AND g.column_name = 'track_plan' AND g.grantee = 'authenticated' AND g.privilege_type = 'UPDATE')
          AND NOT EXISTS (SELECT 1 FROM information_schema.column_privileges g WHERE g.table_schema = 'public' AND g.table_name = 'songs' AND g.column_name = 'track_plan' AND g.grantee = 'anon' AND g.privilege_type = 'SELECT')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_copy_song_to_band' AND strpos(src, 'END IF; -- 360') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_copy_song_to_band' AND strpos(src, 'band_marks, track_plan') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_copy_song_row' AND strpos(src, 'band_marks, track_plan') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_live_pack_stale_song' AND strpos(src, '''band_marks'', ''track_plan''') > 0),
          'songs.track_plan, read and written by signed-in users; the two copies of a song and the offline refresh name it'),
  -- 361: the plug-in answers and the notice that asks for them.
  ('361', to_regclass('public.band_plug_ins') IS NOT NULL AND to_regclass('public.band_plug_asks') IS NOT NULL
          AND to_regprocedure('public.bw_set_plug_in(uuid, uuid, text, text[], timestamptz, jsonb, jsonb, boolean)') IS NOT NULL
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.band_members') AND tg.tgname = 'bw_band_member_zz_left_plug' AND tg.tgenabled <> 'D')
          AND (SELECT count(*) = 2 FROM pg_trigger tg WHERE tg.tgname = 'aa_bw_personal_band' AND tg.tgrelid IN (to_regclass('public.band_plug_ins'), to_regclass('public.band_plug_asks'))),
          'two tables, closed to a personal place, set and ask, and who leaves takes their answers'),
  -- 362 (2.1): feet or meters, the same for members and for the venue.
  ('362', coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_my_stage_units()'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_my_stage_units()'), 'EXECUTE'), true)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_stage_units_of(uuid)'), 'EXECUTE'), true)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_rider_view' AND strpos(src, 'public.bw_stage_units_of(b.id) /* 362 */') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_contract_view' AND strpos(src, 'public.bw_stage_units_of(b.id) /* 362 */') > 0),
          'bw_my_stage_units for signed-in users; a line in bw_rider_view and bw_contract_view'),
  -- 363: who counts the band in.
  ('363', EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'bands' AND c.column_name = 'count_in_by' AND c.is_nullable = 'NO' AND c.column_default LIKE '''app''%')
          AND EXISTS (SELECT 1 FROM information_schema.column_privileges g WHERE g.table_schema = 'public' AND g.table_name = 'bands' AND g.column_name = 'count_in_by' AND g.grantee = 'authenticated' AND g.privilege_type = 'SELECT')
          AND EXISTS (SELECT 1 FROM information_schema.column_privileges g WHERE g.table_schema = 'public' AND g.table_name = 'bands' AND g.column_name = 'count_in_by' AND g.grantee = 'authenticated' AND g.privilege_type = 'UPDATE')
          AND NOT EXISTS (SELECT 1 FROM information_schema.column_privileges g WHERE g.table_schema = 'public' AND g.table_name = 'bands' AND g.column_name = 'count_in_by' AND g.grantee = 'anon'),
          'bands.count_in_by, the app unless changed; read and written by signed-in users (the admins, by RLS)'),
  -- 364: what a new gig needs, by kind of gig, kept for the band.
  ('364', EXISTS (SELECT 1 FROM information_schema.column_privileges g WHERE g.table_schema = 'public' AND g.table_name = 'bands' AND g.column_name = 'gig_not_needed' AND g.grantee = 'authenticated' AND g.privilege_type = 'SELECT')
          AND EXISTS (SELECT 1 FROM information_schema.column_privileges g WHERE g.table_schema = 'public' AND g.table_name = 'bands' AND g.column_name = 'gig_not_needed' AND g.grantee = 'authenticated' AND g.privilege_type = 'UPDATE')
          AND NOT EXISTS (SELECT 1 FROM information_schema.column_privileges g WHERE g.table_schema = 'public' AND g.table_name = 'bands' AND g.column_name = 'gig_not_needed' AND g.grantee = 'anon'),
          'bands.gig_not_needed, read and written by signed-in users (the admins, by RLS)'),
  -- 365: what a band's admins write on a song with the pencil, for everyone who reads it.
  ('365', EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = to_regclass('public.song_band_pencil_marks') AND c.relrowsecurity)
          AND coalesce(has_table_privilege('authenticated', to_regclass('public.song_band_pencil_marks'), 'SELECT') AND has_table_privilege('authenticated', to_regclass('public.song_band_pencil_marks'), 'INSERT') AND has_table_privilege('authenticated', to_regclass('public.song_band_pencil_marks'), 'DELETE'), false)
          AND NOT coalesce(has_table_privilege('anon', to_regclass('public.song_band_pencil_marks'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND (SELECT count(*) = 3 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'song_band_pencil_marks' AND p.cmd <> 'SELECT' AND strpos(coalesce(p.qual, p.with_check), 'bw_is_band_admin(') > 0)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'song_band_pencil_marks_keep' AND tg.tgrelid = to_regclass('public.song_band_pencil_marks') AND tg.tgenabled <> 'D')
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_bring_songs' AND strpos(src, 'FROM song_band_pencil_marks b WHERE b.song_id = v_id') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_copy_song_to_band' AND strpos(src, 'INSERT INTO public.song_band_pencil_marks') > 0),
          'table song_band_pencil_marks, read with the song, written by admins; the copies carry it'),
  -- 366: a set's own name, and the Spares.
  ('366', (SELECT count(*) FROM information_schema.column_privileges g WHERE g.table_schema = 'public' AND g.table_name = 'setlist_songs' AND g.column_name IN ('set_name', 'spare') AND g.grantee = 'authenticated' AND g.privilege_type IN ('SELECT', 'INSERT', 'UPDATE')) = 6,
          'setlist_songs.set_name and spare, read and written by signed-in users (the admins, by RLS); the save writes and keeps them'),
  -- 367: another client name on a sent quote makes a new link.
  ('367', EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_quote_recipient_changed' AND strpos(src, 'OR (v_renamed AND NOT v_no_name AND v_sent AND NOT v_accepted);') > 0),
          'bw_trg_quote_recipient_changed: a new client name on a quote already sent, a new link'),
  -- 368: the band's link, closed to every app but through its functions; one line in one live body (above).
  ('368', (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = to_regclass('public.band_invite_links'))
          AND NOT coalesce(has_table_privilege('authenticated', to_regclass('public.band_invite_links'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND to_regclass('public.band_link_asks') IS NOT NULL
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_band_member_zz_link' AND tg.tgrelid = to_regclass('public.band_members') AND tg.tgenabled <> 'D')
          AND NOT coalesce(has_table_privilege('anon', to_regclass('public.band_invite_links'), 'SELECT, INSERT, UPDATE, DELETE'), true)
          AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conname = 'band_join_requests_one_door')
          AND coalesce(has_function_privilege('anon', to_regprocedure('public.bw_band_link_look(uuid)'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_band_link_ask(uuid)'), 'EXECUTE'), true)
          AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_band_link_decide(uuid, boolean)'), 'EXECUTE'), true),
          'band_invite_links, closed; a request comes from an invitation or a link; the link''s page opens before signing in, asking does not'),
  -- 369: the two lines (their helper is in the markers) and the second trigger.
  ('369', EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_app_notification_text' AND strpos(src, 'IF v_type IN (''club'', ''pub'') THEN v_type := ''gig''; END IF;') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_stage_manager_notify' AND strpos(src, '<> ''draft'') THEN RETURN NEW; END IF; -- 369') > 0)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_stage_manager_notify_confirmed' AND tg.tgrelid = to_regclass('public.events')),
          'bw_trg_app_notification_text: club and pub read as a gig; bw_trg_stage_manager_notify: a draft confirmed tells who runs playback'),
  -- 370: a note with no rehearsal, by an admin only, and who is asked is told.
  ('370', EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = to_regclass('public.rehearsal_notes') AND a.attname = 'event_id' AND NOT a.attnotnull)
          AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conname = 'rehearsal_notes_ask_to_people')
          AND (SELECT count(*) = 2 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'rehearsal_notes' AND p.policyname IN ('rehearsal_notes_insert', 'rehearsal_notes_update') AND strpos(p.with_check, 'event_id IS NULL') > 0)
          AND (SELECT count(*) = 3 FROM pg_trigger tg WHERE tg.tgenabled <> 'D' AND tg.tgname IN ('rehearsal_note_assignees_asked', 'rehearsal_notes_kind_stays', 'rehearsal_notes_song_gone')),
          'rehearsal_notes.event_id can be empty, only for people and only by an admin; who is asked is told; a rehearsal''s note keeps its rehearsal'),
  -- 371: what a member keeps for themselves is theirs alone; an idea for the band is a kind of suggestion.
  ('371', (SELECT count(*) = 2 FROM pg_policies p WHERE p.schemaname = 'public' AND p.permissive = 'RESTRICTIVE' AND p.cmd = 'ALL' AND p.policyname IN ('rehearsal_notes_only_mine', 'rehearsal_note_assignees_only_mine'))
          AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conname = 'song_suggestions_kind_check' AND strpos(pg_get_constraintdef(k.oid), 'practice') > 0)
          AND (SELECT count(*) = 2 FROM pg_trigger tg WHERE tg.tgenabled <> 'D' AND tg.tgname IN ('rehearsal_note_assignees_idea_taken', 'rehearsal_note_assignees_mine_gone')),
          'a note only_me is read by its author only; song_suggestions takes practice; the ask answers the ideas it says'),
  -- 372: who practiced a song asked for is for the admins and the person; a rehearsal's note stays as it was.
  ('372', EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.policyname = 'rehearsal_note_assignees_select' AND strpos(p.qual, 'bw_is_band_admin') > 0 AND strpos(p.qual, 'event_id IS NOT NULL') > 0)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgenabled <> 'D' AND tg.tgname = 'bw_join_request_name_gone' AND tg.tgrelid = to_regclass('public.band_join_requests'))
          AND coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_my_past_bands()'), 'EXECUTE'), false)
          AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_my_past_bands()'), 'EXECUTE'), true),
          'an ask''s people are read by the admins and by each for themselves; a deleted account leaves no name in its request''s notice; bw_my_past_bands, signed in only'),
  -- 290 (Dec 20 feedback #74, #75): a past gig removed from the archive tells nobody; a cancelled
  -- gig put back tells its lineup and subs (the proof is its lines, markers above).
  ('290', EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_event_changed' AND strpos(src, 'Dec 20 feedback #74') > 0)
          AND EXISTS (SELECT 1 FROM body WHERE n = 'bw_trg_deputy_gig_changed' AND strpos(src, 'Dec 20 feedback #74') > 0)
          AND to_regprocedure('public.bw_event_over(uuid, date, time without time zone, time without time zone)') IS NOT NULL
          AND NOT has_function_privilege('authenticated', to_regprocedure('public.bw_event_over(uuid, date, time without time zone, time without time zone)'), 'EXECUTE')
          AND to_regclass('public.event_off_dates') IS NOT NULL
          AND coalesce(NOT has_table_privilege('authenticated', to_regclass('public.event_off_dates'), 'SELECT, INSERT, UPDATE, DELETE'), false)
          AND coalesce(NOT has_table_privilege('anon', to_regclass('public.event_off_dates'), 'SELECT, INSERT, UPDATE, DELETE'), false)
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_00_back_on' AND tg.tgrelid = to_regclass('public.events'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_00_reask' AND tg.tgrelid = to_regclass('public.events')
                       AND strpos(pg_get_triggerdef(tg.oid), 'bw_event_status_cancelled') > 0),
          'bw_trg_event_changed: a past event deleted tells nobody, a cancelled gig back on is announced; bw_trg_deputy_gig_changed: nor its subs, by the show''s own end; bw_event_over, not callable by users; back on another day, the lineup is asked again (event_off_dates, private)'),
  -- 291 (block 4-5 H1): rehearsals with subs and tasks with people (the proof is its lines, markers
  -- above, and its columns, tables and triggers).
  ('291', EXISTS (SELECT 1 FROM body WHERE n = 'bw_rehearsal_invite_subs' AND strpos(src, 'bw_sub_rehearsal_notify') > 0)
          AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'events' AND c.column_name = 'for_event_id')
          AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'rehearsal_tasks' AND c.column_name = 'assignee_ids')
          AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'rehearsal_tasks' AND c.column_name = 'required')
          AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'rehearsal_polls' AND c.column_name = 'for_event_id')
          AND has_column_privilege('authenticated', 'public.events', 'for_event_id', 'SELECT')
          AND has_column_privilege('authenticated', 'public.rehearsal_tasks', 'assignee_ids', 'UPDATE')
          AND to_regclass('public.rehearsal_poll_sub_answers') IS NOT NULL
          AND to_regprocedure('public.bw_sub_email_reserve(uuid, text, text, date, timestamptz, jsonb)') IS NOT NULL
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_rehearsal_subs_notify' AND tg.tgrelid = to_regclass('public.events'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_deputy_text_rehearsal' AND tg.tgrelid = to_regclass('public.notifications'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_rehearsal_tasks_assignees_notify' AND tg.tgrelid = to_regclass('public.rehearsal_tasks'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_rehearsal_poll_ask_subs' AND tg.tgrelid = to_regclass('public.rehearsal_polls'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_setlist_songs_rehearsal_subs' AND tg.tgrelid = to_regclass('public.setlist_songs'))
          AND to_regprocedure('public.bw_poll_subs_to_tell(uuid)') IS NOT NULL
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_deputy_closes_rehearsals' AND tg.tgrelid = to_regclass('public.deputy_requests'))
          AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_deputy_text_zz_rehearsals' AND tg.tgrelid = to_regclass('public.notifications')),
          'columns events.for_event_id, rehearsal_tasks.assignee_ids / required, rehearsal_polls.for_event_id (granted); table rehearsal_poll_sub_answers; 292''s bw_sub_email_reserve; triggers on events, notifications, rehearsal_tasks, rehearsal_polls; bw_rehearsal_invite_subs tells each sub once; trigger on setlist_songs; bw_poll_subs_to_tell; the gig''s message says its rehearsals are off (triggers on deputy_requests and notifications)')
) AS v(m, applied, proof)
LEFT JOIN marked mk ON mk.m = v.m
LEFT JOIN source src ON src.m = v.m
ORDER BY v.m;
