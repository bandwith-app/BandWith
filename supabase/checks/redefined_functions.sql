-- After the release's migrations are in: every function that more than one
-- of them defines has the body that must be live (docs/release-checklist.md,
-- section 2). Read only. Run as the database owner after the last migration:
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/redefined_functions.sql
-- Every row must be ok = true. A false row means another migration's body is
-- live (applied out of order, or applied again after the later one): stop and
-- re-apply that function's definition from the final migration's file.
--
-- Each row: the function, the migration whose body must be live, the
-- migrations it replaces, and a line of the final body that none of the
-- replaced bodies has. Matched as plain text (strpos) in pg_get_functiondef,
-- by NAME: every overload of that name must have it (an old signature left
-- next to a new one is false), and no signature is written here, so a
-- signature change on a branch can't make the check go stale. A missing
-- function is false.
--
-- The list: scripts/fn-redefinitions.mjs over the branch heads (11-22),
-- counting also definitions built in EXECUTE / EXECUTE format and DO blocks
-- that rewrite a live body (scripts/sql-functions.mjs). The final body is the
-- last definition in the apply order, except where that later definition can
-- be skipped: 178 keeps 175's bw_chat_scope_ok when it is live (its DO block
-- returns on a body that has the lineup and status rules), so 175's is the
-- one that must be live. scripts/release-checklist.test.ts fails when a
-- release migration on main defines a function another one defines too and
-- it has no row here.
--
-- Orders these rows depend on (docs/release-checklist.md, "Constraints").
-- Hard (the later migration raises without the earlier one): 170 → 198, 170 → 171,
-- 178 → 182, 175 → 193, 175 → 181, 193 → 181, 183 → 187, 185 → 187,
-- 175 → 192, 194 → 192, 205 → 206, 208 → 209, 183 → 217, 178 → 223, 221 → 231, 178 → 233,
-- 187 → 245, 175 → 252, 250 → 259, 257 → 259, 258 → 259, 250 → 260, 221 → 261, 245 → 261, 248 → 261, 254 → 261,
-- 216 → 263, 221 → 263, 250 → 263, 254 → 263, 260 → 263, 261 → 263,
-- 253 → 264, 254 → 264, 255 → 264, 261 → 264, 262 → 264,
-- 264 → 266, 197 → 267, 246 → 268, 265 → 269, 253 → 270, 185 → 271, 210 → 300, 246 → 294, 268 → 294, 178 → 292, 270 → 292, 292 → 298,
-- 250 → 298, 253 → 298, 182 → 298, 258 → 298, 298 → 301, 182 → 301, 255 → 301, 178 → 290, 298 → 290, 183 → 302, 182 → 291, 253 → 291, 291 → 308, 298 → 308, 301 → 308,
-- 280 → 311, 227 → 311, 311 → 313, 311 → 315,
-- 309 → 314, 299 → 314, 194 → 314,
-- 288 → 323, 290 → 323, 326 → 327, 298 → 330, 291 → 330, 267 → 333, 284 → 333, 326 → 333, 327 → 333, 326 → 334, 197 → 335, 326 → 335, 320 → 336, 325 → 336,
-- 107 → 337, 108 → 337, 308 → 337, 325 → 337, 327 → 337, 330 → 337,
-- 078 → 338, 207 → 338, 212 → 338,
-- 170 → 339, 178 → 339, 198 → 339, 223 → 339, 235 → 339,
-- 188 → 340, 330 → 340,
-- 188 → 366, 340 → 366, 291 → 366, 298 → 366, 326 → 366,
-- 086 → 341, 088 → 341, 182 → 341, 195 → 341, 253 → 341, 259 → 341, 288 → 341, 290 → 341, 292 → 341, 298 → 341, 323 → 341,
-- 185 → 342, 187 → 342, 264 → 342, 266 → 342, 292 → 342, 338 → 342, 293 → 342, 339 → 342, 341 → 342,
-- 187 → 344, 209 → 344, 297 → 344.
-- 178 → 350, 182 → 350, 195 → 350, 258 → 350, 290 → 350, 291 → 350, 292 → 350, 294 → 350, 298 → 350, 323 → 350, 259 → 350.
-- 178 → 351, 250 → 351, 258 → 351, 264 → 351, 265 → 351, 291 → 351, 292 → 351, 298 → 351, 308 → 351, 323 → 351,
-- 088 → 351, 089 → 351, 270 → 351, 273 → 351, 288 → 351, 341 → 351.
-- 183 → 352, 246 → 352, 258 → 352, 265 → 352, 294 → 352, 302 → 352, 344 → 352, 350 → 352, 351 → 352.
-- 233 → 354.
-- 256 → 368, 264 → 368 (one line each in four live bodies).
-- 183 → 367 (367 re-creates 183's recipient trigger with a new client name in it; its guard raises without 183).
-- 195 → 355, 261 → 355, 269 → 355, 288 → 355, 301 → 355, 339 → 355, 350 → 355, 354 → 355.
-- 131 → 356, 132 → 356, 195 → 356, 291 → 356, 298 → 356, 339 → 356, 350 → 356.
-- 195 → 357 (355 and 356 change other lines of bw_move_rehearsal_date: any order).
-- 259 → 358 (341 changes other lines of bw_trg_stage_manager_notify: any order). Run 257 or 259 again: the whole order is in docs/release-checklist.md, step 1.
-- 288 → 369, 358 → 369 (one line each in two live bodies; its guard raises without them).
-- 298 → 359 (bw_trg_deputy_gig_changed; 341 and 350 change other lines of it: any order).
-- Soft (no raise; a wrong order leaves a wrong body, which a row here
-- catches): 180 → 197 (bw_withdraw_song_suggestion starts from 180's body),
-- 178 → 191 (without 178, 191's DO block does nothing), 217 → 218 (218 re-creates
-- 217's plan counts without the three unlimited keys), 190 → 219 and 191 → 219
-- (219 re-creates their Live functions for the gig's stage manager), 217 → 242 (242
-- re-creates 217's two send guards with the band's lock), 182 → 233 and
-- 210 → 233 (233 re-creates 182's bw_member_calendar_event and 210's bw_event_rider_answer), 240 → 241 → 243 → 244 (241
-- re-creates 240's bw_billing_apply and calls its bw_billing_sku_for_price; 243 re-creates
-- 241's, 244 re-creates 243's and 241's bw_billing_reconcile), 233 → 253 (253 re-creates
-- 233's bw_deputy_request_reply with the first yes booked, keeping 233's lines), 244 → 280 and
-- 241 → 280 (280 re-creates 244's billing functions and 241's Bandleader sync, keeping their lines;
-- and 222's Bandleader offer, live already).
SELECT v.fn AS function,
       v.final AS final_migration,
       v.replaces,
       coalesce((SELECT bool_and(strpos(pg_get_functiondef(p.oid), v.mark) > 0)
                   FROM pg_proc p
                  WHERE p.pronamespace = 'public'::regnamespace AND p.proname = v.fn), false) AS ok
FROM (VALUES
  -- 366: set names and Spares, a line in each. False: run 366 again.
  ('bw_save_setlist_songs', '366', '188, 340', 'its song in its own set'),
  -- 369: a line each in two live bodies (a club or pub gig reads as a gig; a draft confirmed tells who runs playback). False: run 369 again.
  ('bw_trg_app_notification_text', '369', '288', 'IF v_type IN (''club'', ''pub'') THEN v_type := ''gig''; END IF; -- 369'),
  ('bw_trg_stage_manager_notify', '369', '358', '<> ''draft'') THEN RETURN NEW; END IF; -- 369'),
  ('bw_save_setlist_songs', '366', '188, 340', 'PERFORM public.bw_setlist_set_marks(p_setlist_id, v_plan, v_prev);'),
  ('bw_deputy_request_extras', '366', '298, 359', '''set_name'', ss.set_name, ''spare'', ss.spare'),
  ('bw_deputy_request_rehearsal', '366', '291', '''set_name'', ss.set_name, ''spare'', ss.spare'),
  ('bw_bring_songs', '366', '326, 333, 334', '''key'', ''set_name'', ''spare'''),
  -- 355: "I can't" on one date of a repeating rehearsal, wherever the next night is counted. One of these false: run 355 again.
  ('bw_event_remind', '355', '301, 341', 'AND NOT public.bw_cant_on(p_event, em.user_id, p_day)'),
  ('bw_unanswered', '355', '350', 'AND NOT public.bw_cant_on(p_id, em.user_id, public.bw_remind_day(p_id))'),
  ('bw_live_pack_invite_sweep', '355', '170, 198, 339', 'AND NOT public.bw_cant_on(w.event_id, m.u, w.event_date)'),
  ('bw_live_pack_refresh_targets', '355', '170, 198', 'AND NOT public.bw_cant_on(e.id, m.u, public.bw_remind_day(e.id))'),
  ('bw_live_pack_remind', '355', '170, 198, 339', 'IF public.bw_cant_on(p_event_id, p_user_id, w.event_date) THEN RETURN false; END IF;'),
  ('bw_band_free_slots', '355', '178, 195, 248, 261', 'AND NOT public.bw_cant_on(e.id, m.user_id, coalesce(e.event_date, e.date)::date)'),
  ('bw_member_calendar_feed', '355', '165, 178, 233, 354', 'public.bw_rule_without_cant(e.recurrence_rule, e.id, v_uid)'),
  ('bw_member_calendar_event', '355', '182, 233, 354', 'public.bw_rule_without_cant(e.recurrence_rule, e.id, p_uid)'),
  ('bw_member_stats', '355', '178, 223, 339', 'JOIN ev all_ev ON all_ev.id = em.event_id'),
  ('bw_keep_nights', '355', '339', 'a.night = n.night AND a.answer = ''declined'')'),
  ('bw_trg_app_notification_text', '355', '090, 273, 288, 323, 341', 'public.bw_night_text(''all_dates'', v_lang)'),
  ('bw_trg_server_notification_text', '355', '089, 195, 341', 'OR d ->> ''kind'' = ''one_night'' THEN'),
  -- 2.0 (323-344): most of these change a line or two in the live bodies, and leave the rest as it was:
  -- the marker is that line, and the rows further down of the same functions say that the earlier lines stay.
  -- 326 creates the functions of My songs; 333, 334 and 335 change some: 326 or 327 run again alone would
  -- bring their first bodies back. One of these false: run 333, 334, 335, 336 and 337 again, in this order.
  ('bw_accept_song_parts', '333', '327', 'THEN PERFORM public.bw_keep_bar_marks(p_song_id, true); END IF;'),
  -- 365: the band's pencil marks go with a copy. One of these false: run 365 again.
  ('bw_bring_songs', '365', '326, 333, 334', 'FROM song_band_pencil_marks b WHERE b.song_id = v_id'),
  ('bw_copy_song_to_band', '365', '284, 333, 360', 'FROM public.song_band_pencil_marks b WHERE b.song_id = p_song_id'),
  ('bw_bring_songs', '334', '326, 333', 'FROM song_personal_marks n WHERE n.song_id = v_id AND n.user_id = v_uid'),
  ('bw_bring_songs', '333', '326', 'v_id, public.bw_link_base(src, v_mine), src.'),
  ('bw_copy_song_row', '360', '326, 333, 335', 'track_arrangement, band_marks, track_plan'),
  ('bw_copy_song_row', '335', '326, 333', '''other_audio_timing'', CASE WHEN p_track THEN p_src.other_audio_timing END,'),
  ('bw_copy_song_row', '333', '326', 'tempo_map, track_arrangement, band_marks'),
  -- 360: Track's plan goes with a copy. One of these false: run 360 again.
  ('bw_copy_song_to_band', '360', '284, 333', 'tempo_map, track_arrangement, band_marks, track_plan'),
  ('bw_copy_song_to_band', '360', '284', 'END IF; -- 360'),
  ('bw_copy_song_to_band', '333', '284', 'tempo_map, track_arrangement, band_marks'),
  ('bw_my_song_links', '335', '326', '''other_audio_url'', s.other_audio_url, ''backing_track'', s.backing_track, ''chart_url'''),
  ('bw_personal_band_tables', '336', '325', '''song_scores'', ''song_pages'','),
  ('bw_place_upload_ok', '336', '325', '(''song-files'', ''song-scores'', ''song-pages'')'),
  ('bw_propose_song', '333', '327', 's.id, public.bw_link_base(s, m.id))'),
  ('bw_report_content', '371', '314', 'AND (NOT n.only_me OR n.created_by = v_me);'),
  -- 372: a deleted account leaves no name in the notice of its request to join. False: run 372 again.
  ('bw_account_deletion_notifications', '372', '180', 'PERFORM public.bw_join_request_name_gone(p_uid); -- 372'),
  ('bw_account_deletion_notifications', '371', '180', 'PERFORM public.bw_practice_name_gone(p_uid); -- 371'),
  ('bw_trg_practice_asked', '371', '370', 'AND o.only_me = n.only_me AND a.user_id = NEW.user_id'),
  ('bw_trg_note_kind_stays', '371', '370', 'NEW.idea_by := '),
  ('bw_trg_song_suggestion_fill', '371', '108, 327', 'PERFORM public.bw_practice_ideas_off(NEW.song_id, NEW.created_by, NEW.id);'),
  ('bw_trg_song_suggestion_close', '371', '108, 180', 'PERFORM public.bw_practice_ideas_off(OLD.id); -- 371'),
  ('bw_trg_song_suggestion_notify', '371', '108, 180', '''{"skip_push": true}'''),
  ('bw_song_suggestion_text', '371', '108', 'WHEN ''practice_no.title'''),
  ('bw_notify_song_suggestion_outcome', '371', '108, 337', '''practice_no'''),
  ('bw_review_song_suggestion', '371', '197, 267, 327, 333', 'g.kind = ''practice'' AND p_decision = ''accept'''),
  ('bw_review_song_suggestion', '333', '267, 327', 'THEN PERFORM public.bw_keep_bar_marks(s.id, false); END IF;'),
  ('bw_review_song_suggestion', '327', '197, 267', 'IF g.kind = ''version'' THEN'),
  ('bw_song_fields', '333', '326', '''notes'', s.notes, ''band_marks'', s.band_marks)'),
  ('bw_song_file_adopted', '335', '197', 'OR s.other_audio_url = ''sb://song-files/'' || p_name'),
  ('bw_song_file_used_by_song', '335', '197', 'AND s.other_audio_url = public.bw_song_file_ref(p_path))'),
  ('bw_take_band_song', '333', '326', 'v_now := public.bw_take_band_marks(p_song_id, k.base, v_now, p_parts);'),
  ('bw_trg_live_pack_stale_song', '360', '235, 333', '''band_marks'', ''track_plan'''),
  ('bw_trg_live_pack_stale_song', '333', '235', '''tempo_map'', ''track_arrangement'', ''band_marks'''),
  ('bw_trg_song_file_left', '335', '197', 'ARRAY[OLD.audio_url, OLD.other_audio_url, OLD.chart_url]'),
  ('bw_trg_song_file_not_removed', '335', '197', 'ARRAY[NEW.audio_url, NEW.other_audio_url, NEW.chart_url]'),
  ('bw_live_pack_invite_row', '339', '170, 198', '''night'', to_char(p_date, ''YYYY-MM-DD''),'),
  ('bw_live_pack_invite_sweep', '339', '170, 198', 'IF r.sent = 0 OR (r.repeats AND NOT r.told AND r.downloaded) THEN'),
  ('bw_live_pack_mark_stale', '339', '235', 'e.is_recurring, e.recurrence_rule, current_date - 1) IS NOT NULL'),
  ('bw_live_pack_queue', '339', '170', 'AND n.night <= greatest(d.today, current_date) + 7'),
  ('bw_live_pack_remind', '339', '170, 198', 'PERFORM public.bw_live_pack_night_passed(p_event_id);'),
  ('bw_live_pack_window_events', '339', '170, 178', 'AND n.night <= greatest(d.today, current_date) + 7'),
  ('bw_member_stats', '339', '178, 223', 'SELECT kept.nights FROM kept WHERE kept.user_id = bm.user_id'),
  -- 354: the two functions behind Calendar sync say when an answer is needed. One of these false: run 354 again.
  ('bw_member_calendar_feed', '354', '165, 178, 233', '''updated_at'', greatest(e.updated_at, em.responded_at)'),
  ('bw_member_calendar_event', '354', '182, 233', '''updated_at'', greatest(e.updated_at, em.responded_at)'),
  -- 358: the playback notice. False: run 358 again (341's line in this function is checked below).
  ('bw_trg_stage_manager_notify', '358', '257, 259', 'ELSE ''You run playback for '' || v_title END; -- 358'),
  ('bw_trg_stage_manager_notify', '358', '257, 259', '''La regia è tua: '' || v_title'),
  ('bw_trg_stage_manager_notify', '358', '257, 259', '-- 358: called off, played or a draft: nothing to run.'),
  -- 357: a moved night knows the date it took the place of. One of these false: run 357 again. 356's lines stay in the first
  -- (release_migrations.sql has them).
  ('bw_move_rehearsal_date', '357', '195, 355, 356', 'jsonb_build_object(''moved_from'', p_date); -- 357'),
  ('bw_move_rehearsal_date', '355', '195', 'AND public.bw_cant_on(p_event_id, em.user_id, p_date) THEN ''declined'' ELSE em.status END'),
  ('bw_restore_rehearsal_date', '357', '195', 'AND moved_from = p_date; -- 357'),
  ('bw_trg_events_keep_skip_dates', '357', '195', 'IF v_shift <> 0 OR v_monthly THEN -- 357'),
  -- 356: a past night on its own. One of these false: run 356 again.
  ('bw_trg_rehearsal_session_guard', '356', '131, 196', 'current_setting(''bw.night_goes_to'', true)'),
  ('bw_trg_rehearsal_note_guard', '356', '132', 'current_setting(''bw.night_goes_to'', true)'),
  -- 352: a change of an accepted quote, who recorded the yes, another gig that day, a zero too many, the client who moved the date. One of these false: run 352 again.
  ('bw_quote_link_view', '352', '187, 344', '''accepted_by_band'', CASE WHEN v_link.status = ''accepted'' THEN'),
  ('bw_quote_link_view', '352', '187, 344', '''gig_paid'', CASE WHEN v_gig_paid = ''paid'''),
  ('bw_quote_link_view', '352', '187, 344', 'v_link.balance_sent IS NOT NULL AND v_link.balance_sent_at IS NOT NULL'),
  ('bw_quote_link_view', '352', '187, 344', '''other_paid'', CASE WHEN v_link.status = ''accepted'' AND NOT v_show_balance'),
  ('bw_money_overview', '352', '212, 338', '''other'', public.bw_quote_other_received(l.balance_sent)'),
  ('bw_money_overview', '352', '212, 338', 'OR (g.balance ->> ''other_on'')::date BETWEEN p_from AND p_to'),
  ('bw_quote_link_mark_sent', '352', '242', 'v_link.status <> ''accepted'' AND EXISTS (SELECT 1 FROM public.quotes q'),
  ('bw_quote_link_send_failed', '352', '295', 'v_link.status = ''accepted'' AND v_link.sent_at = v_act.created_at'),
  ('bw_quote_notify', '352', '168', 'CASE WHEN p_type = ''quote_accepted'' THEN public.bw_also_that_day(p_quote_id, ''en'') END'),
  ('bw_trg_quote_notification_text', '352', '168', 'v_kind LIKE ''change\_%'''),
  ('bw_trg_quote_accepted_notify', '352', '246, 294', 'public.bw_also_that_day(NEW.id, l.lang)'),
  ('bw_quote_deposit_received', '352', '302', 'v_amount > greatest(q.total * 2, q.total + 500)'),
  ('bw_reask_lineup', '352', '258, 350, 351', 'v_creator := coalesce(public.bw_352_client_moves(v_lang), v_creator);'),
  ('bw_trg_event_invite_refresh', '352', '265, 351', 'coalesce(public.bw_352_client_moves(r.lang), v_creator,'),
  -- 351: the push of "Gig confirmed", and one way to write a day and a time. One of these false: run 351 again.
  ('bw_trg_dispatch_push', '351', '301, 308, 337', 'public.bw_confirmed_push_wanted(NEW.id, NEW.user_id, NEW.data)'),
  ('bw_series_notify', '351', '250, 263', 'public.bw_notice_clock(substr(x, 12), v_lang)'),
  ('bw_trg_notification_merge', '351', '298', '''time'', public.bw_b8_time(v_start, v_lang)'),
  ('bw_trg_event_invite_refresh', '351', '265', '''time'', public.bw_b8_time(v_start, r.lang)'),
  ('bw_reask_lineup', '351', '258, 350', '''time'', public.bw_b8_time(p_start, v_lang)'),
  ('bw_trg_deputy_rehearsal_text', '351', '291', 'public.bw_notice_clock(v_start, v_lang)'),
  ('bw_trg_band_member_left_spots', '351', '292, 342', 'to_char((g ->> ''date'')::date, ''Dy, Mon FMDD'')'),
  ('bw_flag_payout', '351', '254, 264', 'public.bw_i18n_short_date(v_date, l.lang)'),
  ('bw_trg_deputy_request_cancelled', '351', '270', 'coalesce(NEW.closed_reason, '''') <> ''covered'''),
  ('bw_deputy_text', '351', '088, 089', 'WHEN ''reply.booked'' THEN'),
  ('bw_trg_deputy_notification_text', '351', '088, 341', 'THEN ''reply.booked'''),
  ('bw_trg_app_notification_text', '351', '288, 341', 'NOT IN (''schedule_conflict'', ''answer_note'')'),
  ('bw_trg_app_notification_text', '351', '288, 341', 'v_body := v_body || E''\n“'' || btrim(d ->> ''note'') || ''”'';'),
  ('bw_sub_rehearsal_notify', '351', '291, 350', '''lang'', public.bw_mail_lang(v_req.created_by)'),
  ('bw_sub_rehearsal_notify', '350', '291', 'OR (r.status = ''pending'' AND r.yes_before ->> ''status'' = ''available'')) -- 350'),
  ('bw_sub_email_withdrawn', '351', '292, 342', '''lang'', public.bw_mail_lang(v_req.created_by)'),
  -- 341: a repeating rehearsal's next night. One of these false: run 341 again.
  ('bw_sub_email_gate', '350', '292, 342', 'coalesce(q.responded_at, (q.yes_before ->> ''at'')::timestamptz) AS responded_at, q.answered_email INTO v_q'),
  ('bw_sub_email_gate', '342', '292', 'public.bw_event_notice_day('),
  ('bw_sub_email_withdrawn', '342', '292', 'public.bw_event_notice_day('),
  ('bw_quote_balance_publish_checked', '342', '264', 'v_dep := least(v_dep, (SELECT round(e.kept_amount, 2)'),
  -- 344: the gig was called off, on the pages outside the app. One of these false: run 344 again.
  ('bw_quote_link_view', '344', '187', '''called_off'', coalesce(v_gig_status = ''cancelled'', false)'),
  -- 362: the stage units by one rule. False: run 362 again (if 209 or 297 went in again, the whole order in docs/release-checklist.md, step 1).
  ('bw_rider_view', '362', '209', 'public.bw_stage_units_of(b.id) /* 362 */'),
  ('bw_contract_view', '362', '297', 'public.bw_stage_units_of(b.id) /* 362 */'),
  ('bw_rider_view', '344', '209', '''called_off'', lower(coalesce(e.status::text, '''')) IN (''cancelled'', ''canceled'')'),
  ('bw_contract_view', '344', '297', '''called_off'', EXISTS (SELECT 1 FROM public.events e WHERE e.id = v_c.event_id'),
  -- 347: plans and payments. One of these false: run 347 again.
  ('bw_band_entitlements', '347', '311, 313', '''billing'', public.bw_payer_billing(p_band_id, auth.uid())'),
  ('bw_band_entitlements', '347', '311, 313', '''refused_until'', CASE WHEN v_admin THEN'),
  ('bw_checkout_offer', '347', '311, 325', 'public.bw_checkout_hold(p_band_id, v_uid, p_plan), CASE WHEN v_reason = ''already_paid'' THEN ''payment_arriving'' END)'),
  ('bw_checkout_offer', '347', '311, 325', 'NOT public.bw_band_plan_gives_way(p_band_id, v_uid)'),
  ('bw_checkout_offer', '347', '311, 325', '''other_running'', public.bw_other_plan_running(p_band_id, v_uid, p_plan)'),
  ('bw_billing_apply', '347', '244, 280, 311, 315', 'PERFORM public.bw_billing_note_account(v_acct, v_status, v_at, v_keep, p_event)'),
  ('bw_billing_apply', '347', '244, 280, 311, 315', 'v_status := public.bw_refunded_status(a.id, v_status, p_event)'),
  ('bw_billing_attach_waiting', '347', '244, 280', 'COALESCE(public.bw_refused_until(a.id), ''infinity'') > now()'),
  ('bw_billing_attach_waiting', '347', '244, 280', 'NOT (a.sandbox AND public.bw_band_paid_for_real(p_band_id))'),
  ('bw_billing_reconcile', '347', '241, 244, 280', 'GREATEST(a.current_period_end, a.grace_until)'),
  ('bw_bandleader_sync', '347', '241, 280, 311', 'COALESCE(bp.past_due_since, a.past_due_since, now())'),
  ('bw_band_effective_plan', '347', '241', 'WHEN bp.status = ''past_due'' AND a.grace_until IS NOT NULL AND a.cancel_at IS NULL'),
  ('bw_plan_ending_notices', '347', '216, 313', 'THEN ''founding'' ELSE r.kind END'),
  ('bw_plan_ending_text', '347', '164', 'WHEN ''body.founding'' THEN'),
  ('bw_quote_link_view', '342', '187', 'least(v_link.deposit_received_amount, (SELECT least(round(e.kept_amount, 2),'),
  ('bw_sub_email_moot', '350', '292', 'WHERE q.id = v.request_id AND q.closed_reason IS NULL AND q.status = ''pending'' AND q.yes_before IS NOT NULL)) AND NOT EXISTS ('),
  -- 359 changes this one last: its row goes before the lines of 350.
  ('bw_trg_deputy_gig_changed', '359', '086, 290, 298, 341, 350', '-- 359: a new name or new notes are told by bw_trg_event_band_notice, to the subs too.'),
  ('bw_trg_deputy_gig_changed', '350', '086, 290, 298, 341', 'PERFORM public.bw_deputy_reask(NEW.id, coalesce(OLD.event_date, OLD.date), coalesce(OLD.start_time, OLD.time));'),
  ('bw_trg_deputy_gig_changed', '350', '086, 290, 298, 341', 'IF public.bw_answer_kept(NEW.id, r.id) THEN -- 350'),
  ('bw_trg_deputy_gig_changed', '350', '086, 290, 298, 341', 'OLD.start_time := (public.bw_answers_mark(NEW.id) #>> ''{was,start}'')::time;'),
  ('bw_reask_lineup', '350', '258', 'AND em.user_id IS DISTINCT FROM v_actor AND NOT public.bw_answer_kept(p_event, em.user_id) -- 350'),
  ('bw_trg_event_reask', '350', '258, 259', 'IF public.bw_answers_mark(NEW.id) ? ''was'' AND public.bw_reask_skips(OLD.band_id'),
  ('bw_trg_notification_reask_quiet', '350', '258', 'AND public.bw_answer_kept(NEW.reference_id, NEW.user_id) THEN RETURN NULL; END IF; -- 350'),
  ('bw_trg_rehearsal_subs_changed', '356', '291, 350', 'AND NOT (v_to ? ''place'')'),
  ('bw_trg_event_dates_sub_email', '356', '298', 'IF to_char(v_to_day, ''YYYY-MM-DD'') = ALL (v_days)'),
  ('bw_deputy_request_view', '350', '178, 182, 291', 'v := v - ''repeats'' - ''new_date'' - ''new_time''; -- 350'),
  ('bw_trg_band_member_left_spots', '342', '292', '(f.day IS NOT NULL OR f.first IS NULL)'),
  ('bw_trg_event_changed', '341', '178, 290, 323', 'v_day := public.bw_event_notice_day(ev.event_date, ev.is_recurring, ev.recurrence_rule, ev.band_id);'),
  ('bw_trg_server_notification_text', '341', '089, 195', 'public.bw_event_notice_day(coalesce(e.event_date, e.date)::date, e.is_recurring, e.recurrence_rule, e.band_id)'),
  ('bw_trg_app_notification_text', '341', '090, 273, 288, 323', 'public.bw_event_notice_day(coalesce(e.event_date, e.date)::date, e.is_recurring, e.recurrence_rule, e.band_id)'),
  ('bw_trg_stage_manager_notify', '341', '257, 259', 'v_date := public.bw_event_notice_day(coalesce(NEW.event_date, NEW.date), NEW.is_recurring, NEW.recurrence_rule, NEW.band_id);'),
  ('bw_trg_event_b8_mark', '341', '298', 'v_next := public.bw_event_notice_day(v_next, true, NEW.recurrence_rule, NEW.band_id);'),
  ('bw_trg_event_b8_put_back', '341', '298', '''event_date'', coalesce(m ->> ''next_day'', m ->> ''new_day''), ''subtitle'''),
  ('bw_trg_event_details_notice', '341', '298', '''event_date'', public.bw_event_notice_day(coalesce(NEW.event_date, NEW.date), NEW.is_recurring, NEW.recurrence_rule, NEW.band_id), ''details'''),
  ('bw_trg_deputy_gig_changed', '341', '086, 290, 298', '''event_date'', public.bw_event_notice_day(coalesce(NEW.event_date, NEW.date), NEW.is_recurring, NEW.recurrence_rule, NEW.band_id), ''details'''),
  ('bw_trg_deputy_notification_text', '341', '088', 'public.bw_event_notice_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, e.band_id)'),
  ('bw_deputy_request_reply', '341', '084, 233, 253, 270, 292, 323', 'public.bw_event_notice_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, e.band_id)'),
  ('bw_deputy_notify', '341', '086, 323', 'public.bw_event_notice_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, e.band_id)'),
  ('bw_deputy_covered_notify', '341', '253', 'public.bw_event_notice_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, e.band_id)'),
  ('bw_deputy_booked_notify', '341', '253', 'public.bw_event_notice_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, e.band_id)'),
  ('bw_i18n_short_date', '341', '088, 323', 'CASE p_lang WHEN ''de'' THEN ''.'' WHEN ''pt'' THEN '' de'' ELSE '''' END'),
  ('bw_save_setlist_songs', '340', '188', 'key = CASE WHEN k.has_key THEN k.key ELSE ss.key END'),
  ('bw_member_statement', '353', '207, 338', '-- 353: their own rows'),
  ('bw_event_private', '338', '078', '''paid_amount'', e.paid_amount,'),
  ('bw_money_overview', '338', '212', '-- 338: what had been paid then; null: the price.'),
  -- 359: For the band on a sub's link; and a sub's quiet line has one writer. False: run 359 again.
  ('bw_deputy_request_extras', '359', '253, 298', 'jsonb_build_object(''for_band'', ('),
  ('bw_create_gig_series', '359', '250, 260', 'nullif(p_series -> ''for_band'', ''null''::jsonb)'),
  ('bw_series_add_nights', '359', '250, 259', 'THEN nullif(ARRAY(SELECT jsonb_array_elements_text(s.for_band -> ''on_site'')), ''{}'') END'),
  ('bw_deputy_request_extras', '337', '253, 298, 330', '''own_key'', CASE WHEN ss.key IS NOT NULL THEN'),
  ('bw_deputy_request_rehearsal', '337', '291, 330', '''own_key'', CASE WHEN ss.key IS NOT NULL THEN'),
  ('bw_notify_song_suggestion_outcome', '337', '108', 'public.bw_song_news_text(''still_mine'', v_lang)'),
  ('bw_notify_song_updated', '337', '107, 327', 'WHERE w.song_id = p_song_id AND w.user_id = u)'),
  ('bw_trg_dispatch_push', '337', '107, 301, 308', '(''setlist_updated'', ''song_updated'', ''song_added'') AND'),
  ('bw_deputy_request_extras', '330', '253, 298', '''key'', coalesce(ss.key, nullif(btrim(coalesce(s.key, '''')), ''''))'),
  ('bw_deputy_request_rehearsal', '330', '291', '''key'', coalesce(ss.key, s.key)'),
  ('bw_account_deletion_begin', '325', '180', 'v_solo := v_solo || ARRAY(SELECT b.id FROM public.bands b WHERE b.personal_owner = p_uid);'),
  ('bw_prepare_account_deletion', '325', '180', 'WHERE b.personal_owner = p_uid OR EXISTS (SELECT 1 FROM band_members me WHERE'),
  ('bw_checkout_offer', '325', '244, 280, 311', 'IF NOT public.is_user_band_admin(v_uid, p_band_id) THEN'),
  ('bw_date_hold_details', '323', '178', 'FMHH12:MI AM'),
  ('bw_deputy_request_reply', '323', '233, 253, 270, 292', 'Dy, Mon FMDD'),
  ('bw_trg_app_notification_text', '323', '273, 288', 'nullif(rtrim(d ->> ''venue'', '' .''), '''') || ''.'''),
  ('bw_trg_band_member_changed', '323', '180', 'SELECT nullif(btrim(bi.invitee_name), '''') FROM public.band_invitations bi'),
  ('bw_trg_event_changed', '323', '178, 290', '''FMHH12:MI AM''), '':00 '', '' '')'),
  -- 350's lines stay in it (release_migrations.sql has them).
  ('bw_trg_events_skip_notice', '356', '195, 323, 350', 'CONTINUE WHEN v_new_ev.event_date < public.bw_sub_email_today(NEW.band_id); -- 356'),
  ('bw_quote_tell_date_confirmed', '350', '294', 'AND public.bw_hold_hears_confirmed(v_gig, u) -- 350'),
  -- 253 re-creates 233's sub reply: the first yes takes the spot, the others are covered
  -- (233 → 253, soft: 233's lock-then-read lines stay). 270 re-creates 253's: only a sub who
  -- still exists holds a spot (253 → 270, hard: its guard raises without 253); 253's lines stay,
  -- so the marker is 270's own.
  -- 292 re-creates 270's reply with one more line: the only writer of an answer (responded_at),
  -- guarded by bw_trg_deputy_answer_guard (270 → 292, hard: 270's lines stay, so the marker is 292's own).
  ('bw_deputy_request_reply', '292', '084, 233, 253, 270', 'PERFORM set_config(''bw.deputy_reply'', ''1'', true);'),
  -- 292 re-creates 270's delete trigger with one line changed (270 → 292, hard).
  ('bw_trg_deputy_deleted_free_spots', '292', '270', '292 (re-review M2): a gig that repeats counts by its next date.'),
  -- 270 re-creates 086's cancel push trigger: quiet while a sub is being deleted (one notice
  -- instead). 086 is on main: applied again after 270 it would send one push per request.
  ('bw_trg_deputy_request_cancelled', '270', '086', 'IF coalesce(current_setting(''bw.deputy_deleting'', true), '''') = ''1'' THEN RETURN NEW; END IF;'),
  -- 233 re-creates 178's and 182's calendar readers (dropped out and removed are off the gig, like
  -- declined: privacy Q3) and 210's rider answer reader (hidden while the quote is private: Q4).
  -- 178 → 233 hard (its policy calls 178's bw_event_quote_hidden); 182 → 233 and 210 → 233 soft.
  ('bw_member_calendar_feed', '233', '178', 'OR (bm.id IS NOT NULL AND em.id IS NOT NULL AND lower(btrim(coalesce(em.status::text, ''''))) NOT IN (''declined'', ''dropped_out'', ''removed''))'),
  ('bw_member_calendar_event', '233', '182', 'OR (bm.id IS NOT NULL AND em.id IS NOT NULL AND lower(btrim(coalesce(em.status::text, ''''))) NOT IN (''declined'', ''dropped_out'', ''removed''))'),
  ('bw_event_rider_answer', '233', '210', 'IF public.bw_event_quote_hidden(p_event_id) THEN RETURN NULL; END IF;'),
  -- 231 re-creates 221's payout handles reader: a lineup row counts only for an active member
  -- of the gig's band (privacy P3; 221 → 231, hard: plain SQL over 221's member_payout_prefs).
  ('bw_event_payout_prefs', '231', '221', 'AND public.bw_is_band_member(e.band_id, em.user_id)'),
  -- 223 re-creates 178's member stats: paid = payouts closed by a receipt (221), sent apart
  -- (178 → 223 and 221 → 223, hard: plain SQL over 178's bw_event_quote_private and 221's table).
  ('bw_member_stats', '223', '178', 'EXISTS (SELECT 1 FROM payout_receipts pr WHERE pr.event_id = em.event_id AND pr.user_id = em.user_id) AS closed,'),
  -- 217 re-creates 183's send guard for client events (183 → 217, hard); 218 re-creates
  -- 217's counts without deputies, custom_templates and gear_items (217 → 218).
  -- 242 re-creates 217's send guards with the band's lock around them (217 → 242, soft):
  -- the 217 lines stay, so the marker is the lock.
  ('bw_quote_link_mark_sent', '242', '183, 217', 'PERFORM public.bw_client_send_lock(v_band);'),
  ('bw_trg_plan_contracts', '242', '161, 217', 'PERFORM public.bw_client_send_lock(NEW.band_id);'),
  -- 254 re-creates 161's admins guard with the hand-over (161 → 254: 161 is live, the
  -- 161 lines stay, so the marker is the hand-over).
  ('bw_trg_plan_admins', '254', '161', 'FROM band_admin_handover_marks h'),
  -- 259 re-creates 258's and 257's triggers' functions with the band's today, and 250's two
  -- residency helpers for active members only (250 → 259, 257 → 259, 258 → 259, hard: plain
  -- CREATE OR REPLACE over their tables; the earlier lines stay, so the marker is 259's own).
  ('bw_trg_event_reask', '259', '258', 'v_today date := (now() AT TIME ZONE public.bw_band_time_zone(NEW.band_id))::date;'),
  ('bw_trg_event_reask_moved', '259', '258', 'v_one.day < (now() AT TIME ZONE public.bw_band_time_zone(v_one.band_id))::date THEN RETURN NULL; END IF;'),
  ('bw_trg_stage_manager_notify', '259', '257', 'v_date < (now() AT TIME ZONE public.bw_band_time_zone(NEW.band_id))::date THEN RETURN NEW; END IF;'),
  ('bw_series_add_nights', '259', '250', 'WHERE m.series_id = p_series AND public.bw_is_band_member(s.band_id, m.user_id);'),
  ('bw_series_invite', '259', '250', 'AND public.bw_is_band_member(s.band_id, gm.user_id) LOOP'),
  -- 260 drops 250's two residency RPCs and creates them again with a request id (250 → 260,
  -- hard: 260's guard raises without 250). Every overload must have the line: 250 applied
  -- again would add its three-argument ones back next to 260's, and these rows read false.
  ('bw_create_gig_series', '260', '250', 'v_done := public.bw_gig_series_request_done(p_request_id);'),
  -- 263 re-creates 260's extend reading only the band's nights (260 → 263, hard: its guard
  -- raises without 260); 260's lines stay, so the marker is 263's own.
  ('bw_extend_gig_series', '263', '250, 260', 'IF nullif(current_setting(''bw.extend_first'', true), '''') IS NOT NULL THEN'),
  -- 263 re-creates 250's residency RPCs and notice helper (250 → 263, hard): settled and past
  -- nights, the band's own nights, former members, and the whole-series answer through 263's body.
  ('bw_series_notify', '263', '250', 'IF v_args ? ''removed_list'' THEN'),
  ('bw_update_gig_series', '263', '250', 'CASE WHEN v_fee THEN to_jsonb(v_night_fee) END,'),
  ('bw_answer_gig_series', '263', '250', 'RETURN public.bw_series_answer(p_series_id, NULL, p_cant, p_today);'),
  ('bw_end_gig_series', '263', '250', 'PERFORM 1 FROM events e WHERE e.series_id = s.id ORDER BY e.id'),
  -- 268 re-creates 246's Home cards without a cancelled or deleted gig (246 → 268, hard: its
  -- guard raises without 246); 294 re-creates 268's with the members' "Date confirmed" only for a
  -- confirmed gig (246 → 294, 268 → 294, hard: its guard raises without them); 246's and 268's
  -- lines stay, so the marker is 294's own.
  ('bw_my_quote_reminders', '294', '246, 268', 'OR coalesce(p.gstatus, '''') IN (''confirmed'', ''completed''))'),
  -- 294 re-creates 246's acceptance trigger: the members' part moves to bw_quote_tell_date_confirmed,
  -- told only once the quote's gig is confirmed (246 → 294, hard).
  ('bw_trg_quote_accepted_notify', '294', '246', 'PERFORM public.bw_quote_tell_date_confirmed(NEW.id, v_actor);'),
  -- 273 re-creates 090's text trigger: an invite with no start time gives the day only; 288 re-creates it again
  -- with "(time TBD)" in the reader's language (090 is live, no order to keep: 273 → 288 soft); the marker is 288's own.
  ('bw_trg_app_notification_text', '288', '090, 273', 'v_body := replace(regexp_replace(v_body, '' (alle|a las|à|um|às) '' || chr(1), '' ('' || v_tbd || '')''), chr(1), '''');'),
  -- 269 re-creates 265's answer RPC: a cancelled event takes no answer (265 → 269, hard: its
  -- guard raises without 265); 265's lines stay, so the marker is 269's own.
  ('bw_answer_own_invite', '269', '265', 'RETURN jsonb_build_object(''result'', ''cancelled'', ''member'', public.bw_own_answer_row(m.id));'),
  -- 271 re-creates 185's lineup save: a band member stored once (185 → 271, hard: its guard
  -- raises without 185); 185's checks stay, so the marker is 271's own.
  ('bw_quote_save_musicians', '271', '185', 'WHERE e.ord < x.ord'),
  -- 300 re-creates 210's venue answer: the same answer again counts after the stage changed
  -- (210 → 300, hard: its guard raises without 210).
  ('bw_rider_answer', '300', '210', 'WHERE s.event_id = v_c.event_id AND s.agreed_reset_at > v_last.created_at) THEN'),
  -- and 210's answer view, with the key of what the page shows (audit 12-21).
  ('bw_rider_answer_view', '300', '210', '|| jsonb_build_object(''seen'', public.bw_rider_seen_key(v_id));'),
  -- 303 re-creates 104's test of who may join a chat: with no creator left, only who is in it
  -- (104 is live, no order to keep).
  ('bw_can_add_chat_participant', '303', '104', 'coalesce(c.created_by = actor, false)'),
  -- 306 re-creates 071's guard on a task's changes: moved into an event only by who runs that one (071 is live, no order to keep).
  ('bw_guard_rehearsal_task_update', '306', '071', 'AND NOT coalesce(public.bw_can_manage_event(NEW.event_id), false) THEN'),
  -- 290 re-creates 178's event trigger function (178 → 290, hard: its guard raises without 178's
  -- bw_event_quote_private) and the subs trigger function (086 → 298 → 290: 290 goes after 298):
  -- a past gig removed from the archive tells nobody, a cancelled gig put back is announced
  -- (on another day: asked again, by its own bw_trg_event_back_on).
  ('bw_trg_event_changed', '290', '178', 'v_over := NOT coalesce(OLD.is_recurring, false) AND public.bw_event_over(OLD.band_id, coalesce(OLD.event_date, OLD.date),'),
  -- 292 re-creates 178's request open: a sub's yes keeps its fee, part and spot (178 → 292, hard:
  -- its guard raises without 178's bw_event_deputy_hidden); 178's lines stay, so the marker is 292's own.
  ('bw_deputy_request_open', '292', '084, 086, 178', '292 (case 197): the sub said yes to this fee, part and spot: they stay.'),
  -- 263 re-creates 261's currency trigger function: only a missing currency is filled (261 → 263, hard).
  ('bw_trg_event_band_currency', '263', '261', 'NEW.currency := CASE WHEN v_cur ~ ''^[A-Z]{3}$'' THEN v_cur ELSE ''EUR'' END;'),
  -- 267 re-creates 197's suggestion review: a details suggestion handled with '{}' writes no notes
  -- (197 → 267, hard: its guard raises without 197's bw_song_files_claim_for).
  ('bw_review_song_suggestion', '267', '197', 'IF p_applied = ''{}''::jsonb THEN'),
  -- 241 re-creates 240's billing writer with the period-end, payer and sandbox rules,
  -- 243 re-creates 241's with the store events, 244 re-creates 243's with one payment,
  -- one plan (240 → 241 → 243 → 244, soft: each keeps the earlier lines, so the marker
  -- is 244's own). 244 also re-creates 241's daily job (241 → 244).
  -- 280 (12-20 #174) re-creates 244's writer, daily job, offer and attach helper, 241's
  -- Bandleader sync and 222's Bandleader offer, for a founding band's free months
  -- (244 → 280 and 241 → 280, soft; 222 is live: each
  -- keeps the earlier lines, so the marker is 280's own).
  -- 311 (the App Store review window) re-creates 280's writer, offer, Bandleader sync and
  -- Bandleader offer, and 227's entitlements (280 → 311 and 227 → 311, hard: its guard
  -- raises without them): each keeps the earlier lines, so the marker is 311's own.
  -- 315 re-creates 311's writer (311 → 315, hard) with the band of a subscription bought again.
  ('bw_billing_apply', '315', '240, 241, 243, 244, 280, 311', 'AND e.type <> ''TRANSFER'' AND COALESCE(e.payload ->> ''keep_status'', '''') <> ''true'''),
  ('bw_billing_reconcile', '280', '241, 244', 'PERFORM public.bw_billing_attach_waiting(x.band_id) FROM band_plans x WHERE x.billing_account_id = r.id;'),
  ('bw_checkout_offer', '311', '244, 280', 'OR (public.bw_ios_app_request() AND public.bw_ios_review_payer(v_uid));'),
  -- 313 (Pro free for early accounts; the start date in Settings > Plan) re-creates 311's
  -- entitlements (311 → 313, hard) and 220's founding grant and status, keeping their lines.
  ('bw_band_entitlements', '313', '160, 227, 311', 'public.bw_plans_start_on() END'),
  -- and 216's daily ending notices: an offer's last day is the New York one.
  ('bw_plan_ending_notices', '313', '164, 216', '(p.grant_until AT TIME ZONE ''America/New_York'')::date'),
  ('bw_billing_attach_waiting', '280', '244', 'WHERE pf.band_id = p_band_id AND public.bw_founding_window_open(p_band_id, now())'),
  ('bw_bandleader_sync', '311', '241, 280', 'v_listed := public.bw_billing_sandbox_bands(a.id);'),
  ('bw_bandleader_offer', '311', '222, 280', 'v_listed := public.bw_billing_sandbox_bands(v_acct.id);'),
  ('bw_plan_count', '218', '183, 217', 'GROUP BY s.engagement HAVING min(s.sent_at) >= v_month) x)
    WHEN ''admins'' THEN'),
  ('bw_band_plan_usage', '218', '217', 'FROM unnest(ARRAY[''client_events_month'', ''admins'', ''storage_mb'']) AS k;'),
  -- 206 re-creates 205's venue view with plot extras and show info (205 → 206, hard);
  -- 209 re-creates 206's body with the monitor mixes and the band's stage units (206 → 209).
  ('bw_rider_view', '209', '205, 206', '''monitor_mixes'', s.monitor_mixes,'),
  -- 209 re-creates 208's copy-on-create trigger function with the mixes in it (208 → 209, hard).
  ('bw_trg_event_copy_band_stage', '209', '208', 'OR jsonb_array_length(b.monitor_mixes) > 0)'),
  -- 182 rewrites 178's deputy views (178 → 182 is a hard order).
  -- 192 rewrites 194's notice writer and push claim: it rechecks who may still read (194 → 192, hard).
  ('bw_claim_chat_push_only', '192', '194', 'AND coalesce(public.bw_chat_scope_ok_for((SELECT m3.chat_id FROM messages m3 WHERE m3.id = p_message_id), u), false)'),
  ('bw_write_chat_notices', '192', '194', 'AND coalesce(public.bw_chat_scope_ok_for(v_chat, r.user_id), false)'),
  -- 261's free slots (248's: 178's hold rule plus the days members marked busy,
  -- and the night before a marked day) is the final one. 195 redefines it from
  -- 095 only when the live body doesn't read skip_dates yet, so after 178 it is
  -- skipped; 248 starts from 178's body and 261 from 248's: 178 before 195, 248
  -- and 261, else an older body (no holds, no busy days) would be live.
  ('bw_band_free_slots', '261', '178, 195, 248', 'JOIN public.member_busy_days d ON d.user_id = m.user_id AND d.day - 1 BETWEEN p_from AND p_to'),
  -- 261 re-creates 221's close (a flagged payout is refused) and 168's confirm
  -- (the gig takes the accepted quote's price); 168 is live since before the release.
  ('bw_close_unconfirmed_payout', '261', '221', 'USING ERRCODE = ''BW223'';'),
  ('bw_quote_confirm_gig', '261', '168', 'FROM public.quotes q'),
  -- 187 rewrites 105's outcome (on main, live): the quote is locked before its
  -- link, and the gig is found through bw_quote_gig_id.
  ('bw_quote_link_set_outcome', '187', '105', 'WHERE e.id = public.bw_quote_gig_id(p_quote_id)'),
  -- 183 rewrites 099's link rotation (on main, live): the recipient guard.
  ('bw_quote_link_rotate', '183', '099', 'reassign_guard = CASE WHEN l.recipient_changed_at IS NOT NULL AND public.bw_quote_link_current(v_link)'),
  ('bw_deputy_feed', '182', '178', '(SELECT r.deputy_name FROM public.deputy_requests r WHERE r.calendar_token = p_token),'),
  -- 291 (audit of #743) re-creates 182's sub page and calendars and 253's list of a sub's gigs, so a
  -- repeating rehearsal keeps every date (182 → 291 and 253 → 291, hard: 291 last).
  ('bw_deputy_request_view', '291', '178, 182', 'v_series := public.bw_sub_series(v_event);'),
  ('bw_deputy_calendar_feed', '291', '182', '|| CASE WHEN x.series IS NULL THEN ''{}''::jsonb ELSE jsonb_build_object(''recurrence'', e.recurrence_rule) END'),
  ('bw_deputy_gig_calendar', '291', '182', '|| CASE WHEN x.series IS NULL THEN ''{}''::jsonb ELSE jsonb_build_object(''recurrence'', e.recurrence_rule) END'),
  ('bw_my_deputy_gigs', '291', '253', 'ORDER BY coalesce((x.series ->> ''next'')::date, e.event_date, e.date), coalesce(e.start_time, e.time), r.created_at)'),
  -- Re-declared unchanged by a later one (identical bodies on the 11-22 heads):
  -- either being live is right; the marker proves that body is.
  ('bw_chat_preview', '192', '194', '''New message'''),
  ('bw_js_left', '192', '194', 'v_units := v_units + CASE WHEN ascii(substr(p_text, v_i + 1, 1)) > 65535 THEN 2 ELSE 1 END;'),
  -- 170 is frozen on main; 198 (right after it) carries the kill switch.
  ('bw_live_pack_can_hold', '198', '170', 'AND (p_user_id = auth.uid() OR public.bw_is_band_admin(e.band_id))'),
  ('bw_live_pack_invite_row', '198', '170', 'IF NOT public.bw_live_pack_on() THEN RETURN; END IF;'),
  ('bw_live_pack_invite_sweep', '198', '170', 'EXIT WHEN NOT public.bw_live_pack_on();'),
  ('bw_live_pack_refresh_targets', '198', '170', 'AND ((coalesce(p.live_pack_auto, false) AND public.bw_live_pack_on())'),
  ('bw_live_pack_refresh_flush', '198', '170', 'CONTINUE WHEN NOT EXISTS (SELECT 1 FROM public.bw_live_pack_window_events(q.event_id));'),
  ('bw_live_pack_remind', '198', '170', 'IF NOT public.bw_live_pack_on() THEN RETURN false; END IF;'),
  ('bw_live_pack_window_events', '178', '170', 'AND NOT public.bw_event_is_quote(e.status::text, e.event_type::text, e.quote_id)'),
  -- 301 re-creates 178's push dispatch with the two poll notices pushed (178 → 301, soft); 308
  -- 301's with the to-dos (301 → 308, hard). Their lines stay, so the marker is 308's own.
  ('bw_trg_dispatch_push', '308', '170, 178, 301', '308: the to-dos given to someone are pushed, one push for all.'),
  -- 308 re-creates 291's to-do notice: it puts them in line instead of telling (291 → 308, hard).
  ('bw_trg_task_assignees_notify', '308', '291', '308: put in line for one notice (bw_task_notice_flush), not told here.'),
  -- 298 re-creates 046's bw_notify (a change notice merged, not dropped), 175's recipients (the band's
  -- admins too; 175's lines stay) and 086's sub change trigger (every sub asked is told). 046 and 086
  -- are on main; 175 → 298 soft. The markers are 298's own.
  ('bw_notify', '298', '046', 'b8 12-20 #279: a change notice is merged, never dropped by the throttle.'),
  ('bw_event_recipient_ids', '298', '046, 111, 175', 'b8 12-20 #300: the band''s admins are told too.'),
  -- 298 re-creates 253's extras reader with the gig's notes for a sub who said yes or maybe
  -- (253 → 298, hard: its guard raises without 253); 253's lines stay, so the marker is 298's own.
  ('bw_deputy_request_extras', '298', '253', 'b8 12-20 #280: the gig''s notes for a sub who said yes or maybe.'),
  -- Final audit S2: the band's own songs only.
  ('bw_deputy_request_extras', '298', '253', 'JOIN public.songs s ON s.id = ss.song_id AND s.band_id = v_row.band_id'),
  -- 302 re-creates 183's deposit received: on a cancelled gig a deposit can come off (183 → 302, hard:
  -- its guard raises without 183); 183's lines stay, so the marker is 302's own.
  ('bw_quote_deposit_received', '302', '168, 183', 'IF v_gig_status = ''cancelled'' AND v_received THEN'),
  -- 290 re-creates 298's sub change trigger (298 → 290, hard: its guard raises without 298's
  -- bw_sub_email_back_on) with the show's own end for a delete; 298's lines stay, so the marker is 290's own.
  ('bw_trg_deputy_gig_changed', '290', '086, 298', 'OR NOT public.bw_event_over(OLD.band_id, coalesce(OLD.event_date, OLD.date), coalesce(OLD.start_time, OLD.time), OLD.end_time))'),
  -- 178 keeps 175's body (above): the marker 181 also looks for.
  ('bw_chat_scope_ok', '175', '178', 'bw:175-r4'),
  ('bw_chat_scope_ok', '175', '178', 'bw_is_event_participant'),
  ('get_user_chats', '178', '175', 'AND NOT (c.id = ANY ((SELECT public.bw_hidden_quote_chat_ids())::uuid[]));'),
  -- 252 re-creates 175's (175 → 252, hard: its guard raises without 175's bw_chat_scope_ok_for).
  ('bw_delete_chat_history', '252', '175', '252: remove from my list only'),
  ('bw_mark_chat_read', '180', '175', 'to_regprocedure(''public.bw_chat_scope_ok_for(uuid,uuid)'') IS NOT NULL'),
  ('bw_mark_chats_delivered', '180', '175', 'to_regprocedure(''public.bw_chat_scope_ok_for(uuid,uuid)'') IS NOT NULL'),
  -- 368: the band's link, one line. False: run 368 again (after 256: 264 first).
  ('bw_decide_join_request', '368', '256, 264', 'THEN RETURN public.bw_band_link_decide(p_request_id, p_approve); END IF;'),
  ('bw_trg_quote_recipient_changed', '367', '183', 'OR (v_renamed AND NOT v_no_name AND v_sent AND NOT v_accepted);'),
  ('bw_quote_link_view', '187', '183', '''balance'', CASE WHEN v_show_balance THEN v_link.balance_sent END,'),
  -- 245 adds a six-argument respond with p_option from 187's body and keeps 187's five-argument
  -- one as its wrapper (187 → 245, hard: its guard raises without 187). 261 re-creates both from
  -- 245's (245 → 261, hard): the six-argument one checks the stored option, and both say so in a line.
  -- 264 re-creates both from 261's (261 → 264, hard): a price, and the quote's tax and deposit.
  -- 266 re-creates both from 264's (264 → 266, hard): the page's date and times are the quote's.
  -- 342 changes three places in the six-argument one only (266 → 342, hard: it raises when they can't go in): it is read
  -- in 342's row of release_migrations.sql, since this one looks at both.
  ('bw_quote_link_respond', '266', '183, 187, 245, 261, 264', '266: the page''s date and times must still be the quote''s.'),
  -- 264 (Codex delta 12-17) re-creates 253's booked subs (active members only) and 254's three
  -- payout notices (the gig's currency): 253 → 264 and 254 → 264, hard (its guard raises without them).
  ('bw_event_booked_subs', '264', '253', 'OR (public.bw_is_band_member(v_band, auth.uid())'),
  ('bw_trg_payout_sent', '264', '254', 'public.bw_payout_note_money(NEW.fee, v_band, NEW.event_id)'),
  ('bw_trg_payout_received', '264', '254', 'public.bw_payout_note_money(v_fee, v_band, NEW.event_id)'),
  ('bw_flag_payout', '264', '254', 'public.bw_payout_note_money(v_fee, v_band, p_event_id)'),
  -- 264 (Codex r3) re-creates 256's join-request decision: the invitation locked before the request,
  -- an ended invitation answered with its status (256 → 264, hard: 264's guard raises without 256).
  -- 264 (Codex loop r3 #8) re-creates 230's invite sweep (live): run-out invitations keep no join
  -- request waiting, inviter or not (230 → 264, hard: 264's guard raises without the sweep).
  ('bw_email_invite_sweep', '264', '230', 'AND i.status = ''pending'' AND i.expires_at IS NOT NULL AND i.expires_at <= now()'),
  ('bw_decide_join_request', '264', '256', 'SELECT r.invitation_id INTO v_inv_id FROM band_join_requests r WHERE r.id = p_request_id;'),
  ('bw_quote_link_message', '187', '183', 'IF p_token IS NULL OR p_token !~ ''^[0-9a-f]{64}$'' THEN RETURN NULL; END IF;'),
  -- 191's own body; with 178 in, its DO block adds the quote guard after this text.
  ('bw_stage_key', '191', '178', 'OR NOT public.bw_can_view_event(p_event_id)'),
  -- 219 re-creates 191's and 190's for the member an admin names stage manager of one
  -- event (190 → 219, 191 → 219); it keeps the lines release_migrations.sql proves 190 and 191 by.
  ('bw_stage_topic_allowed', '219', '178, 191', 'IF public.bw_is_stage_manager(ev::uuid) THEN'),
  ('bw_stage_admin_band', '219', '190', 'IF band IS NULL OR NOT (public.bw_is_band_admin(band) OR public.bw_is_stage_manager(p_event_id)) THEN'),
  ('bw_stage_set_signer', '219', '190', 'AND (COALESCE(is_admin, false) OR e.stage_manager_user_id = auth.uid())'),
  -- 180 → 197: the same body on the 11-22 heads (197 starts from 180's); the
  -- marker tells it from main's 108.
  -- 314 (report and block) re-creates 309's count with one line: nothing from who they blocked.
  -- 314 also keeps a reported file: 299's list of files to remove with one condition more.
  ('bw_chat_files_orphans', '314', '299', 'WHERE r.kind = ''message'' AND r.file_ref = o.name AND r.handled_at IS NULL)'),
  ('bw_icon_unread', '314', '309', 'AND NOT EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.blocker_id = p_user AND b.blocked_id = m.sender_id)) u'),
  ('bw_withdraw_song_suggestion', '197', '108', 'EXECUTE ''SELECT public.bw_song_files_left_unused($1)'' INTO v_files')
) AS v(fn, final, replaces, mark)
UNION ALL
-- A trigger redefined by a later migration: 171 adds its new columns to 170's.
SELECT 'trigger bw_live_pack_song ON public.songs', '171', '170',
       EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_live_pack_song' AND tg.tgrelid = to_regclass('public.songs')
               AND strpos(pg_get_triggerdef(tg.oid), 'line_timing') > 0)
UNION ALL
-- 264 re-creates 262's translator trigger with residency summaries left out (262 → 264, hard).
SELECT 'trigger bw_notifications_server_text ON public.notifications', '264', '262',
       EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_server_text' AND tg.tgrelid = to_regclass('public.notifications')
               AND strpos(pg_get_triggerdef(tg.oid), 'series_summary') > 0)
UNION ALL
-- 264 re-creates 255's read policy on the band-files bucket: members need the file's row (255 → 264, hard).
SELECT 'policy bw_band_files_member_select ON storage.objects', '264', '255',
       EXISTS (SELECT 1 FROM pg_policy pl WHERE pl.polname = 'bw_band_files_member_select' AND pl.polrelid = to_regclass('storage.objects')
               AND strpos(pg_get_expr(pl.polqual, pl.polrelid), 'band_files') > 0)
UNION ALL
-- 2.0: a trigger re-created with one more column to watch, or one more thing to skip.
SELECT 'trigger ' || v.tg || ' ON ' || v.tbl, v.final, v.replaces,
       EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = v.tg AND tg.tgrelid = to_regclass(v.tbl) AND tg.tgenabled <> 'D'
               AND strpos(pg_get_triggerdef(tg.oid), v.mark) > 0)
  FROM (VALUES
    ('bw_live_pack_song', 'public.songs', '333', '170, 171, 201, 202, 203, 215', 'old.band_marks IS DISTINCT FROM new.band_marks'),
    ('songs_file_not_removed', 'public.songs', '335', '197', 'other_audio_url'),
    ('songs_file_left', 'public.songs', '335', '197', 'other_audio_url'),
    ('bw_live_pack_stale_setlist_songs_upd', 'public.setlist_songs', '330', '235', 'old.key IS DISTINCT FROM new.key'),
    ('on_band_created', 'public.bands', '325', '002', 'personal_owner IS NULL'),
    ('bw_plan_bands', 'public.bands', '325', '161', 'personal_owner IS NULL'),
    ('bw_early_months_new_band', 'public.bands', '325', '313', 'personal_owner IS NULL')
  ) AS v(tg, tbl, final, replaces, mark)
ORDER BY 2, 1;
