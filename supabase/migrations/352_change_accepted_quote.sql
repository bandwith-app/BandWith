-- ============================================================================
-- 352: an accepted quote can be changed, and its money can't be lost or misread (2.0.x)
-- ----------------------------------------------------------------------------
-- The walk of December 27 (F1, F3, F4, F8, F9, F11). A client who has accepted and paid the deposit asks for an extra
-- hour: the only way was a copy, a second accepted quote with a gig of its own, so the night was booked twice, the
-- deposit was asked again, and the first page stayed on.
--
--   1. quote_links.change               the change the client is asked about, beside the yes they gave. The quote, its
--      gig, its money and accepted_snapshot stay as they are until somebody answers. One at a time: asking again
--      replaces it. bw_quote_change_ask (admins) tries it first, in the same transaction: a change the page doesn't
--      say to the cent is refused before the client sees it. bw_quote_change_respond is the client's answer, by token,
--      bw_quote_change_settle the band's record of one given by phone, or the change taken back.
--      Yes: the quote takes the change, its gig the price, day, hours, place and name that changed (a name the band gave
--      the gig stays), the page the new version;
--      what was paid stays paid (the deposit, the 338 columns, and what was typed as "Other payments", which is written
--      only on the balance sent: at a new price that balance stays, not asked any more: balance_sent_at is taken away, and
--      the page doesn't show it). The PDF that asked for the yes isn't kept. No, or taken back: nothing was ever changed.
--      A balance to pay on the gig's day (or 7 or 14 days after, the sheet's other two) goes with the gig to its new day;
--      a day picked by hand stays, or is the gig's when it would now fall after it. Moved to a past day: due today, unless
--      it was late already. The gig put back: the day it was. Paid: as it is, and it follows if the payment is undone. The
--      same when the gig is moved from its own page, by any app: bw_event_balance_day on events.
--   2. bw_quote_replace                 the copy already made and accepted for the same client and day takes the place
--      of the first: it goes on with the first one's gig (its money, lineup and set list), the gig of its own goes
--      without a word to the band (the night is still on), and who was on it, the subs asked, the tasks and the expenses
--      go to the gig that stays. The first quote is archived and its page turned off. Refused, each with its reason:
--      another client or day, money on both gigs or only on the copy's, a fee paid or a chat written on the copy's.
--      Who had answered on the copy's gig, for its hours, isn't asked or told about them again (350: bw_answers_mark_set).
--      The first one's gig deleted: the deposit it had goes to the copy's. A title that still ends in "(copy)" becomes
--      the first one's, on the quote, its gig, the client's page and a contract not signed yet.
--   3. Also that day                    the admins' "accepted" notice names another gig of the same day.
--   4. accepted_by_band                 in what the client's page reads: who in the band recorded the yes, when it was
--      the band. The yes the client gave: null. And gig_paid: the gig marked paid with no balance asked, so the page
--      stops asking for the deposit. A yes given by phone before the page went out: the page goes out accepted
--      (242's send), with nothing to accept; an email that didn't leave makes it a draft again (295).
--   5. A deposit far over the quote     refused: over twice the total, and over the total by more than 500. Tips and
--      extra hours fit; a zero too many doesn't.
--   6. A quote with money recorded      isn't deleted by a signed-in user; a band or an account going takes its quotes
--      along as before (the cascade runs as the owner). Who deletes is asked by the trigger's WHEN, as them; the money,
--      which apps can't read (081, 338), is read by its function, as the owner.
--   7. bw_contract_message              "Write to the band" on the contract's page: in the conversation of its quote when
--      the contract is that client's, else a notice to the admins.
--
-- Apps from before: they don't read the new keys. A change waiting is not seen by them, and the quote says what was
-- accepted, which is true. A page still open from before shows the version accepted, true too.
--
-- Additive: one column, one check with one kind more, new functions, three triggers, lines put into live bodies. No row changed, no
-- grant taken. Idempotent. Needs 183, 187, 212, 242, 258, 265, 294, 295, 297, 302, 338, 342, 344 and 350.
-- Run 168's check, 099, 105, 168, 187, 212, 242, 246, 258, 259, 265, 294, 295, 297, 302 or 338 again: run 352 again.
-- 344's undo puts back the client page's body of before it: undo 352 first, then 344.
--
-- To take it off (a change waiting for an answer is lost, the quotes stay as they are; the history rows of a change
-- refused stay too, so the old check comes back NOT VALID). A balance to ask again (balance_sent with no
-- balance_sent_at) would be on 187's page as if it had been asked: its amount goes to 0, and the page shows a balance
-- only over 0. What was paid besides the deposit (its "other") stays there, where the app's next request starts from.
-- A balance's dueRule stays in it too, read by nobody:
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   IF to_regprocedure('public.bw_352_lines()') IS NULL THEN RETURN; END IF;
--   FOR r IN SELECT * FROM public.bw_352_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 352: % is not as 352 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- UPDATE public.quote_links l SET balance_sent = l.balance_sent || '{"amount": 0, "amountLabel": ""}'
--  WHERE jsonb_typeof(l.balance_sent) = 'object' AND l.balance_sent_at IS NULL;
-- DROP TRIGGER IF EXISTS bw_event_balance_day ON public.events;
-- DROP FUNCTION IF EXISTS public.bw_trg_event_balance_day();
-- DROP TRIGGER IF EXISTS bw_link_balance_day ON public.quote_links;
-- DROP FUNCTION IF EXISTS public.bw_trg_link_balance_day();
-- DROP TRIGGER IF EXISTS bw_quote_money_kept ON public.quotes;
-- DROP FUNCTION IF EXISTS public.bw_trg_quote_money_kept();
-- DROP FUNCTION IF EXISTS public.bw_contract_message(text, text);
-- DROP FUNCTION IF EXISTS public.bw_quote_replace(uuid, uuid);
-- DROP FUNCTION IF EXISTS public.bw_quote_gig_carry(uuid, uuid);
-- DROP FUNCTION IF EXISTS public.bw_352_title(text);
-- DROP FUNCTION IF EXISTS public.bw_quote_money_in(uuid, uuid);
-- DROP FUNCTION IF EXISTS public.bw_quote_change_respond(text, text, text, integer, text);
-- DROP FUNCTION IF EXISTS public.bw_quote_change_settle(uuid, text, integer);
-- DROP FUNCTION IF EXISTS public.bw_quote_change_ask(uuid, jsonb, jsonb, jsonb, text, jsonb, boolean, timestamptz);
-- DROP FUNCTION IF EXISTS public.bw_quote_change_close(uuid, text, text, text, uuid);
-- DROP FUNCTION IF EXISTS public.bw_quote_change_told(uuid, text, jsonb, text, uuid);
-- DROP FUNCTION IF EXISTS public.bw_352_client_moves(text);
-- DROP FUNCTION IF EXISTS public.bw_quote_change_apply(uuid, jsonb, jsonb, jsonb, jsonb);
-- DROP FUNCTION IF EXISTS public.bw_quote_balance_day(uuid, date, date);
-- DROP FUNCTION IF EXISTS public.bw_balance_day_moved(jsonb, date, date, date, boolean);
-- DROP FUNCTION IF EXISTS public.bw_quote_balance_again(jsonb, numeric, numeric);
-- DROP FUNCTION IF EXISTS public.bw_quote_deposit_in(uuid, uuid);
-- DROP FUNCTION IF EXISTS public.bw_quote_other_on(uuid);
-- DROP FUNCTION IF EXISTS public.bw_quote_other_received(jsonb);
-- DROP FUNCTION IF EXISTS public.bw_quote_terms_of(jsonb);
-- DROP FUNCTION IF EXISTS public.bw_quote_change_shown(public.quote_links);
-- DROP FUNCTION IF EXISTS public.bw_quote_accepted_by_band(uuid);
-- DROP FUNCTION IF EXISTS public.bw_also_that_day(uuid, text);
-- DROP FUNCTION IF EXISTS public.bw_352_text(text, text, jsonb);
-- DROP FUNCTION IF EXISTS public.bw_352_lines();
-- ALTER TABLE public.quote_activity DROP CONSTRAINT IF EXISTS quote_activity_kind_check;
-- ALTER TABLE public.quote_activity ADD CONSTRAINT quote_activity_kind_check CHECK (kind IN (
--   'sent', 'resent', 'reminded', 'viewed', 'updated', 'client_message', 'band_reply',
--   'accepted', 'declined', 'link_rotated', 'link_revoked',
--   'balance_requested', 'balance_updated', 'balance_reminded', 'balance_paid', 'balance_reopened',
--   'deposit_received', 'deposit_reopened'
-- )) NOT VALID;
-- ALTER TABLE public.quote_links DROP COLUMN IF EXISTS change;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $need$
BEGIN
  IF to_regclass('public.event_answers_for') IS NULL THEN RAISE EXCEPTION '352 needs 350 first: no event_answers_for'; END IF;
END
$need$;

ALTER TABLE public.quote_links ADD COLUMN IF NOT EXISTS change jsonb;
COMMENT ON COLUMN public.quote_links.change IS
  '352: the change of an accepted quote the client is asked about, or the last one answered: status (asked, accepted, declined, withdrawn), version, snapshot, patch, was, lineup.';

ALTER TABLE public.quote_activity DROP CONSTRAINT IF EXISTS quote_activity_kind_check;
ALTER TABLE public.quote_activity ADD CONSTRAINT quote_activity_kind_check CHECK (kind IN (
  'sent', 'resent', 'reminded', 'viewed', 'updated', 'client_message', 'band_reply',
  'accepted', 'declined', 'link_rotated', 'link_revoked',
  'balance_requested', 'balance_updated', 'balance_reminded', 'balance_paid', 'balance_reopened',
  'deposit_received', 'deposit_reopened',
  'change_declined', 'change_withdrawn'
));

-- --------------------------------------------------------------------
-- Words, in the reader's language
-- --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_352_text(p_key text, p_lang text, p_vars jsonb DEFAULT '{}'::jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $function$
DECLARE
  v text;
  k text;
  j jsonb;
BEGIN
  j := (CASE p_key
    WHEN 'also' THEN '{"en":"Also that day: {what}","it":"Quel giorno hai anche: {what}","es":"Ese día también: {what}","fr":"Ce jour-là aussi : {what}","de":"An dem Tag auch: {what}","pt":"Nesse dia também: {what}"}'
    WHEN 'event' THEN '{"en":"Event","it":"Evento","es":"Evento","fr":"Événement","de":"Termin","pt":"Evento"}'
    WHEN 'change_accepted' THEN '{"en":"{name} accepted the change","it":"{name} ha accettato la modifica","es":"{name} ha aceptado el cambio","fr":"{name} a accepté la modification","de":"{name} hat die Änderung angenommen","pt":"{name} aceitou a mudança"}'
    WHEN 'change_declined' THEN '{"en":"{name} said no to the change","it":"{name} ha detto no alla modifica","es":"{name} ha dicho que no al cambio","fr":"{name} a refusé la modification","de":"{name} hat die Änderung abgelehnt","pt":"{name} disse não à mudança"}'
    WHEN 'recorded_by' THEN '{"en":"recorded by {who}","it":"registrato da {who}","es":"registrado por {who}","fr":"enregistré par {who}","de":"eingetragen von {who}","pt":"registrado por {who}"}'
    WHEN 'client' THEN '{"en":"The client","it":"Il cliente","es":"El cliente","fr":"Le client","de":"Der Kunde","pt":"O cliente"}'
    WHEN 'contract_message' THEN '{"en":"{name} wrote about the contract","it":"{name} ha scritto sul contratto","es":"{name} ha escrito sobre el contrato","fr":"{name} a écrit à propos du contrat","de":"{name} hat zum Vertrag geschrieben","pt":"{name} escreveu sobre o contrato"}'
    WHEN 'too_much' THEN '{"en":"That’s far more than the quote’s total. Check the amount.","it":"È molto più del totale del preventivo. Controlla l’importo.","es":"Es mucho más que el total del presupuesto. Revisa el importe.","fr":"C’est bien plus que le total du devis. Vérifie le montant.","de":"Das ist weit mehr als die Summe des Angebots. Prüf den Betrag.","pt":"É muito mais do que o total do orçamento. Confira o valor."}'
    WHEN 'has_money' THEN '{"en":"This quote has money recorded, so it can’t be deleted. Take back the payment first, or cancel the gig.","it":"Questo preventivo ha dei soldi registrati, quindi non si può eliminare. Prima annulla il pagamento, oppure annulla il gig.","es":"Este presupuesto tiene dinero registrado, así que no se puede eliminar. Deshaz antes el pago o cancela el concierto.","fr":"De l’argent est enregistré sur ce devis : impossible de le supprimer. Annule d’abord le paiement, ou annule le concert.","de":"Für dieses Angebot ist Geld erfasst, deshalb lässt es sich nicht löschen. Nimm zuerst die Zahlung zurück oder sag den Gig ab.","pt":"Este orçamento tem dinheiro registrado, por isso não pode ser excluído. Desfaça antes o pagamento ou cancele o show."}'
  END)::jsonb;
  IF j IS NULL THEN RETURN NULL; END IF;
  v := coalesce(j ->> lower(coalesce(p_lang, 'en')), j ->> 'en');
  FOR k IN SELECT jsonb_object_keys(coalesce(p_vars, '{}'::jsonb)) LOOP
    v := replace(v, '{' || k || '}', coalesce(p_vars ->> k, ''));
  END LOOP;
  RETURN v;
END;
$function$;

-- --------------------------------------------------------------------
-- 3. Another gig the band has on the quote's day ("Also that day: Hudson Valley Wedding · 8:30 PM"); null when none
-- --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_also_that_day(p_quote_id uuid, p_lang text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT public.bw_352_text('also', p_lang, jsonb_build_object('what', concat_ws(' · ', coalesce(nullif(btrim(e.title), ''), public.bw_352_text('event', p_lang)),
           CASE WHEN coalesce(p_lang, 'en') = 'en' THEN replace(to_char(coalesce(e.start_time, e."time"), 'FMHH12:MI AM'), ':00 ', ' ')
                ELSE to_char(coalesce(e.start_time, e."time"), 'HH24:MI') END)))
    FROM public.quotes q
    LEFT JOIN public.events g ON g.id = public.bw_quote_gig_id(q.id)
    JOIN public.events e ON e.band_id = q.band_id
                        AND coalesce(e.event_date, e.date) = coalesce(g.event_date, g.date, q.event_date)
                        AND e.id IS DISTINCT FROM g.id
                        AND lower(coalesce(e.event_type::text, '')) <> 'rehearsal'
                        AND lower(coalesce(e.status::text, '')) IN ('confirmed', 'completed')
   WHERE q.id = p_quote_id
   ORDER BY coalesce(e.start_time, e."time") NULLS LAST, e.created_at
   LIMIT 1;
$function$;

-- --------------------------------------------------------------------
-- 4. Who in the band recorded the yes; null when the client gave it
-- --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_quote_accepted_by_band(p_quote_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT nullif(btrim(coalesce(p.full_name, '')), '')
    FROM (SELECT a.actor_id FROM public.quote_activity a
           WHERE a.quote_id = p_quote_id AND a.kind = 'accepted'
           ORDER BY a.created_at DESC, a.version DESC NULLS LAST LIMIT 1) y
    JOIN public.profiles p ON p.id = y.actor_id;
$function$;

-- --------------------------------------------------------------------
-- 1. The change of an accepted quote
-- --------------------------------------------------------------------

-- What the client's page reads of it: never the columns, only the page's own version. Internal.
CREATE OR REPLACE FUNCTION public.bw_quote_change_shown(p_link public.quote_links)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN p_link.status = 'accepted' AND p_link.change ->> 'status' = 'asked' THEN jsonb_build_object(
      'status', 'asked', 'version', (p_link.change ->> 'version')::int, 'at', p_link.change ->> 'at',
      'quote', (p_link.change -> 'snapshot') - 'pay',
      -- Where the gig is now: it may have been moved from its own page since they accepted. The day to pay by starts from it.
      'gig_date', (SELECT e.event_date FROM public.events e WHERE e.id = public.bw_quote_gig_id(p_link.quote_id)))
    WHEN p_link.status = 'accepted' AND p_link.change ->> 'status' = 'declined' AND p_link.change ->> 'by' = 'client' THEN jsonb_build_object(
      'status', 'declined', 'version', (p_link.change ->> 'version')::int, 'at', p_link.change ->> 'answered_at')
  END;
$function$;

-- What a quote's presentation says, without the marks of an earlier yes (acceptedAs). Internal.
CREATE OR REPLACE FUNCTION public.bw_quote_terms_of(p jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN jsonb_typeof(p) = 'object' THEN nullif(p - 'acceptedAs', '{}'::jsonb) END;
$function$;

-- Who moved the gig, for the notices of its new date (258, 265): the client, while their yes goes in. Null otherwise.
CREATE OR REPLACE FUNCTION public.bw_352_client_moves(p_lang text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN current_setting('bw.client_moves', true) = '1' THEN public.bw_352_text('client', p_lang) END;
$function$;

-- What the client paid besides the deposit, as the admin typed it when asking for the balance: it is written only on the
-- balance they were sent (185). Before 185 it was the line that isn't the deposit, in the page's language (as the app's
-- previousOtherReceived). Internal.
CREATE OR REPLACE FUNCTION public.bw_quote_other_received(p_sent jsonb)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN jsonb_typeof(p_sent) IS DISTINCT FROM 'object' THEN 0
    WHEN jsonb_typeof(p_sent -> 'other') = 'number' THEN greatest(0, (p_sent ->> 'other')::numeric)
    WHEN jsonb_typeof(p_sent -> 'received') IS DISTINCT FROM 'array' THEN 0
    ELSE coalesce((
      SELECT greatest(0, public.bw_quote_num(r ->> 'amount'))
        FROM jsonb_array_elements(p_sent -> 'received') WITH ORDINALITY AS t(r, n)
       WHERE r ->> 'label' = ANY (ARRAY['Already paid', 'Già pagato', 'Ya pagado', 'Déjà payé', 'Bereits bezahlt', 'Já pago'])
          OR (jsonb_array_length(p_sent -> 'received') = 2 AND n = 2)
          OR (jsonb_array_length(p_sent -> 'received') = 1
              AND coalesce(r ->> 'label', '') <> ALL (ARRAY['Deposit received', 'Acconto ricevuto', 'Anticipo recibido', 'Acompte reçu', 'Anzahlung erhalten', 'Sinal recebido']))
       ORDER BY r ->> 'label' = ANY (ARRAY['Already paid', 'Già pagato', 'Ya pagado', 'Déjà payé', 'Bereits bezahlt', 'Já pago']) DESC, n LIMIT 1), 0)
  END;
$function$;

-- The day it was recorded: the last time that balance was asked, or what a copy kept of the first quote's (otherOn). Internal.
CREATE OR REPLACE FUNCTION public.bw_quote_other_on(p_quote_id uuid)
RETURNS date
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  SELECT coalesce((l.balance_sent ->> 'otherOn')::date,
                  public.bw_money_day(coalesce((SELECT max(a.created_at) FROM public.quote_activity a WHERE a.quote_id = l.quote_id AND a.kind IN ('balance_requested', 'balance_updated')), l.balance_sent_at)))
    FROM public.quote_links l WHERE l.quote_id = p_quote_id;
$function$;

-- What came in of the deposit: the sum the quote recorded, else the gig's; less when an admin said so (338, 342). Internal.
CREATE OR REPLACE FUNCTION public.bw_quote_deposit_in(p_quote_id uuid, p_gig uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT least(coalesce((SELECT l.deposit_received_amount FROM public.quote_links l WHERE l.quote_id = p_quote_id AND (p_gig IS NULL OR e.deposit_paid)),
                        CASE WHEN e.deposit_paid THEN e.deposit_amount END, 0), e.kept_amount)
    FROM (SELECT 1) one LEFT JOIN public.events e ON e.id = p_gig;
$function$;

-- The balance sent, at a price it wasn't asked at: what was received stays on it, what is left is the new one. Whoever
-- writes it takes balance_sent_at away: nobody has asked for it yet, so the page doesn't show it (bw_quote_link_view)
-- and the band is told to ask again. An app of before starts its next request from here too. Internal.
CREATE OR REPLACE FUNCTION public.bw_quote_balance_again(p_sent jsonb, p_total numeric, p_deposit numeric)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN jsonb_typeof(p_sent) = 'object' THEN (p_sent - 'pdfUrl') || jsonb_build_object(
    'total', p_total, 'other', public.bw_quote_other_received(p_sent), 'amountLabel', '',
    'amount', greatest(0, round(coalesce(p_total, 0) - coalesce(p_deposit, 0) - public.bw_quote_other_received(p_sent), 2))) END;
$function$;

-- A balance when its gig goes from one day to another: the day to pay by follows (balanceDayMoved in
-- supabase/functions/_shared/quote-money.ts is the same rule). What the day was picked as is kept beside it the first time
-- the gig moves: dueRule, '0', '7' or '14' days after the gig, 'stay' for another day after it, or the day itself when it
-- was before it. From then on the day comes from dueRule and the gig's day alone: moved twice, or put back, it is as if
-- the gig had moved once. A day still to come is due today when its gig goes to a past one; one already past stays late.
-- Paid: only dueRule is written, for a payment undone later. Compared as text: nothing written in it can stop a gig from
-- being moved. Its PDF says the old day: the page itself is the paper. Internal.
CREATE OR REPLACE FUNCTION public.bw_balance_day_moved(p_balance jsonb, p_from date, p_to date, p_today date, p_paid boolean)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN r.rule IS NULL OR p_to IS NULL OR (p_from = p_to AND r.rule IS DISTINCT FROM b.rule) THEN p_balance
              WHEN p_paid OR n.due = b.due THEN p_balance || jsonb_build_object('dueRule', r.rule)
              ELSE (p_balance - 'pdfUrl') || jsonb_build_object('dueRule', r.rule, 'dueDate', CASE WHEN n.due < b.today AND b.due >= b.today THEN b.today ELSE n.due END) END
    FROM (SELECT p_balance ->> 'dueDate' AS due, p_balance ->> 'dueRule' AS rule, to_char(p_today, 'YYYY-MM-DD') AS today) b
   CROSS JOIN LATERAL (SELECT CASE WHEN jsonb_typeof(p_balance) IS DISTINCT FROM 'object' OR b.due IS NULL THEN NULL
                                   WHEN b.rule ~ '^(0|7|14|stay|[0-9]{4}-[0-9]{2}-[0-9]{2})$' THEN b.rule
                                   WHEN p_from IS NULL THEN NULL
                                   WHEN b.due = to_char(p_from, 'YYYY-MM-DD') THEN '0'
                                   WHEN b.due = to_char(p_from + 7, 'YYYY-MM-DD') THEN '7'
                                   WHEN b.due = to_char(p_from + 14, 'YYYY-MM-DD') THEN '14'
                                   WHEN b.due < to_char(p_from, 'YYYY-MM-DD') THEN b.due
                                   ELSE 'stay' END AS rule) r
   CROSS JOIN LATERAL (SELECT CASE WHEN r.rule IN ('0', '7', '14') THEN to_char(p_to + r.rule::int, 'YYYY-MM-DD')
                                   WHEN r.rule = 'stay' THEN b.due
                                   ELSE least(r.rule, to_char(p_to, 'YYYY-MM-DD')) END AS due) n;
$function$;

-- The balance of a quote whose gig moved, or whose payment was undone (p_from = p_to: the day the gig is on): the one being
-- prepared, the one the client has, and the one that comes back if the email on its way doesn't leave. Internal.
CREATE OR REPLACE FUNCTION public.bw_quote_balance_day(p_quote_id uuid, p_from date, p_to date)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  UPDATE public.quote_links l
     SET balance = m.draft, balance_sent = m.sent, balance_send_pending = m.pending, updated_at = now()
    FROM (SELECT x.id, public.bw_balance_day_moved(x.balance, p_from, p_to, y.today, y.paid) AS draft, public.bw_balance_day_moved(x.balance_sent, p_from, p_to, y.today, y.paid) AS sent,
                 CASE WHEN jsonb_typeof(x.balance_send_pending -> 'sent') = 'object'
                      THEN x.balance_send_pending || jsonb_build_object('sent', public.bw_balance_day_moved(x.balance_send_pending -> 'sent', p_from, p_to, y.today, y.paid))
                      ELSE x.balance_send_pending END AS pending
            FROM public.quote_links x
           CROSS JOIN LATERAL (SELECT public.bw_money_today() AS today, x.balance_paid_at IS NOT NULL
                                      OR EXISTS (SELECT 1 FROM public.events e WHERE e.id = public.bw_quote_gig_id(p_quote_id) AND lower(coalesce(e.payment_status::text, '')) = 'paid') AS paid) y
           WHERE x.quote_id = p_quote_id) m
   WHERE l.id = m.id AND (l.balance, l.balance_sent, l.balance_send_pending) IS DISTINCT FROM (m.draft, m.sent, m.pending);
$function$;

-- The gig moved, by any app, or marked paid and then not. The lock order is the quote, its link, its gig (185): this comes
-- with the gig already held, so it never waits for the link, which the client's answer may hold while it waits for this
-- gig. It takes it when it is free, tries again for half a second, then the move is refused with 55P03 (the app: "Try again
-- in a moment"): the answer goes through, and no balance is left on the old day without anybody knowing.
CREATE OR REPLACE FUNCTION public.bw_trg_event_balance_day()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_quote uuid;
BEGIN
  FOR v_quote IN
    SELECT q.id FROM public.quotes q
     WHERE (q.id = NEW.quote_id OR q.converted_to_event_id = NEW.id) AND public.bw_quote_gig_id(q.id) = NEW.id
       AND EXISTS (SELECT 1 FROM public.quote_links l WHERE l.quote_id = q.id AND (l.balance IS NOT NULL OR l.balance_sent IS NOT NULL OR l.balance_send_pending IS NOT NULL))
     ORDER BY q.id
  LOOP
    FOR i IN 1..25 LOOP
      PERFORM 1 FROM public.quote_links l WHERE l.quote_id = v_quote FOR UPDATE SKIP LOCKED;
      EXIT WHEN FOUND;
      IF i = 25 THEN RAISE EXCEPTION 'The client''s page is being answered right now: try again' USING ERRCODE = '55P03'; END IF;
      PERFORM pg_sleep(0.02);
    END LOOP;
    PERFORM public.bw_quote_balance_day(v_quote, OLD.event_date, NEW.event_date);
  END LOOP;
  RETURN NULL;
END;
$function$;
DROP TRIGGER IF EXISTS bw_event_balance_day ON public.events;
CREATE TRIGGER bw_event_balance_day
  AFTER UPDATE OF event_date, payment_status ON public.events
  FOR EACH ROW
  WHEN (OLD.event_date IS DISTINCT FROM NEW.event_date OR (lower(OLD.payment_status::text) = 'paid' AND lower(coalesce(NEW.payment_status::text, '')) <> 'paid'))
  EXECUTE FUNCTION public.bw_trg_event_balance_day();

-- The balance marked paid, and then not: its gig may have moved meanwhile. The link is this statement's own.
CREATE OR REPLACE FUNCTION public.bw_trg_link_balance_day()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_day date := coalesce((SELECT e.event_date FROM public.events e WHERE e.id = public.bw_quote_gig_id(NEW.quote_id)), (SELECT q.event_date FROM public.quotes q WHERE q.id = NEW.quote_id));
BEGIN
  PERFORM public.bw_quote_balance_day(NEW.quote_id, v_day, v_day);
  RETURN NULL;
END;
$function$;
DROP TRIGGER IF EXISTS bw_link_balance_day ON public.quote_links;
CREATE TRIGGER bw_link_balance_day
  AFTER UPDATE OF balance_paid_at ON public.quote_links
  FOR EACH ROW
  WHEN (OLD.balance_paid_at IS NOT NULL AND NEW.balance_paid_at IS NULL)
  EXECUTE FUNCTION public.bw_trg_link_balance_day();

-- The change written: the quote's columns, who plays, the gig. BWQ09: the quote isn't what the change was made on, or
-- wouldn't be what the page says; BWQ37: it would cost less than what the client has paid. The caller's block takes
-- everything back. Internal; the caller holds the locks.
CREATE OR REPLACE FUNCTION public.bw_quote_change_apply(p_quote_id uuid, p_patch jsonb, p_was jsonb, p_lineup jsonb, p_snapshot jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_old public.quotes;
  v_new public.quotes;
  v_cols text;
  v_vals text;
  v_gig uuid := public.bw_quote_gig_id(p_quote_id);
  v_in numeric;
BEGIN
  SELECT * INTO v_old FROM public.quotes q WHERE q.id = p_quote_id;
  IF EXISTS (SELECT 1 FROM jsonb_each(p_was) AS w(k, v) WHERE CASE WHEN w.k = 'presentation' THEN public.bw_quote_terms_of(to_jsonb(v_old) -> w.k) IS DISTINCT FROM public.bw_quote_terms_of(w.v)
                         ELSE (to_jsonb(v_old) -> w.k) IS DISTINCT FROM w.v END) THEN
    RAISE EXCEPTION 'The quote changed since' USING ERRCODE = 'BWQ09';
  END IF;
  SELECT string_agg(format('%I', k), ', ' ORDER BY k), string_agg(format('r.%I', k), ', ' ORDER BY k)
    INTO v_cols, v_vals FROM jsonb_object_keys(p_patch) k WHERE k <> 'presentation';
  -- The marks of the yes go with the yes: what the quote says now is what is accepted.
  UPDATE public.quotes q
     SET presentation = public.bw_quote_terms_of(CASE WHEN p_patch ? 'presentation' THEN p_patch -> 'presentation' ELSE q.presentation END)
   WHERE q.id = p_quote_id;
  IF v_cols IS NOT NULL THEN
    EXECUTE format('UPDATE public.quotes q SET (%s) = (SELECT %s FROM jsonb_populate_record(NULL::public.quotes, $1) r) WHERE q.id = $2', v_cols, v_vals)
      USING p_patch, p_quote_id;
  END IF;
  SELECT * INTO v_new FROM public.quotes q WHERE q.id = p_quote_id;
  IF round(coalesce(v_new.total, 0), 2) IS DISTINCT FROM round(public.bw_quote_num(p_snapshot ->> 'total'), 2)
     OR (p_snapshot ? 'subtotal' AND round(coalesce(v_new.subtotal, 0), 2) <> round(public.bw_quote_num(p_snapshot ->> 'subtotal'), 2))
     OR (p_snapshot ? 'discount' AND round(coalesce(v_new.discount_amount, 0), 2) <> round(public.bw_quote_num(p_snapshot ->> 'discount'), 2))
     OR (p_snapshot ? 'net' AND round(coalesce(v_new.net_amount, 0), 2) <> round(public.bw_quote_num(p_snapshot ->> 'net'), 2))
     OR (p_snapshot ? 'vat' AND round(coalesce(v_new.vat_amount, 0), 2) <> round(public.bw_quote_num(p_snapshot ->> 'vat'), 2))
     OR (CASE WHEN NOT coalesce(v_new.deposit_required, true) THEN 0 ELSE round(coalesce(v_new.deposit_amount, 0), 2) END)
        <> round(public.bw_quote_num(p_snapshot #>> '{deposit,amount}'), 2)
     OR upper(coalesce(nullif(trim(v_new.currency), ''), 'EUR')) <> upper(coalesce(nullif(trim(p_snapshot ->> 'currency'), ''), nullif(trim(v_new.currency), ''), 'EUR'))
     OR nullif(btrim(p_snapshot ->> 'date'), '') IS DISTINCT FROM to_char(v_new.event_date, 'YYYY-MM-DD')
     OR left(nullif(btrim(p_snapshot ->> 'start'), ''), 5) IS DISTINCT FROM to_char(v_new.event_time_start, 'HH24:MI')
     OR left(nullif(btrim(p_snapshot ->> 'end'), ''), 5) IS DISTINCT FROM to_char(v_new.event_time_end, 'HH24:MI') THEN
    RAISE EXCEPTION 'The page doesn''t say what the quote would' USING ERRCODE = 'BWQ09',
      DETAIL = jsonb_build_object('total', v_new.total, 'deposit', v_new.deposit_amount, 'date', v_new.event_date, 'start', v_new.event_time_start, 'end', v_new.event_time_end)::text;
  END IF;

  IF v_new.total IS DISTINCT FROM v_old.total
     AND (EXISTS (SELECT 1 FROM public.events e WHERE e.id = v_gig AND lower(coalesce(e.payment_status::text, '')) = 'paid')
          OR EXISTS (SELECT 1 FROM public.quote_links l WHERE l.quote_id = p_quote_id AND l.balance_paid_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'The gig is paid in full' USING ERRCODE = 'BWQ09';
  END IF;
  IF v_new.total IS DISTINCT FROM v_old.total THEN
    v_in := public.bw_quote_deposit_in(p_quote_id, v_gig)
            + coalesce((SELECT public.bw_quote_other_received(l.balance_sent) FROM public.quote_links l WHERE l.quote_id = p_quote_id), 0);
    IF v_new.total < v_in THEN
      RAISE EXCEPTION 'Less than what the client has paid' USING ERRCODE = 'BWQ37', DETAIL = jsonb_build_object('received', v_in, 'total', v_new.total)::text;
    END IF;
  END IF;

  IF jsonb_typeof(p_lineup) = 'array' THEN
    DELETE FROM public.quote_musicians qm WHERE qm.quote_id = p_quote_id;
    INSERT INTO public.quote_musicians (quote_id, user_id, name, instrument, fee, is_external, is_available)
    SELECT p_quote_id,
           CASE WHEN (m ->> 'user_id') ~ '^[0-9a-fA-F-]{36}$'
                 AND EXISTS (SELECT 1 FROM public.band_members bm WHERE bm.band_id = v_old.band_id AND bm.user_id = (m ->> 'user_id')::uuid)
                THEN (m ->> 'user_id')::uuid END,
           left(btrim(m ->> 'name'), 255), nullif(left(btrim(coalesce(m ->> 'instrument', '')), 100), ''),
           coalesce((m ->> 'fee')::numeric, 0), coalesce((m ->> 'is_external')::boolean, false), coalesce((m ->> 'is_available')::boolean, true)
      FROM jsonb_array_elements(p_lineup) WITH ORDINALITY AS t(m, ord)
     ORDER BY t.ord;
  END IF;

  -- The same gig, only where the quote changed; who plays it and what was paid stay as they are (338 keeps the sums).
  UPDATE public.events e
     SET fee = CASE WHEN v_new.total IS DISTINCT FROM v_old.total THEN v_new.total ELSE e.fee END,
         currency = CASE WHEN v_new.currency IS DISTINCT FROM v_old.currency AND v_new.currency ~ '^[A-Za-z]{3}$' THEN upper(v_new.currency) ELSE e.currency END,
         deposit_amount = CASE WHEN v_new.deposit_amount IS DISTINCT FROM v_old.deposit_amount AND NOT coalesce(e.deposit_paid, false)
                               THEN v_new.deposit_amount ELSE e.deposit_amount END,
         event_date = CASE WHEN v_new.event_date IS DISTINCT FROM v_old.event_date AND v_new.event_date IS NOT NULL THEN v_new.event_date ELSE e.event_date END,
         start_time = CASE WHEN v_new.event_time_start IS DISTINCT FROM v_old.event_time_start THEN v_new.event_time_start ELSE e.start_time END,
         end_time = CASE WHEN v_new.event_time_end IS DISTINCT FROM v_old.event_time_end THEN v_new.event_time_end ELSE e.end_time END,
         venue_name = CASE WHEN v_new.venue_name IS DISTINCT FROM v_old.venue_name THEN v_new.venue_name ELSE e.venue_name END,
         venue_address = CASE WHEN v_new.venue_address IS DISTINCT FROM v_old.venue_address THEN v_new.venue_address ELSE e.venue_address END,
         venue_city = CASE WHEN v_new.venue_city IS DISTINCT FROM v_old.venue_city THEN v_new.venue_city ELSE e.venue_city END,
         -- The quote's name, or the one the app gives the gig of a quote with none. Any other the band wrote: it stays.
         title = CASE WHEN v_new.event_name IS DISTINCT FROM v_old.event_name AND btrim(e.title) = ANY (
                             CASE WHEN btrim(v_old.event_name) <> '' THEN ARRAY[btrim(v_old.event_name)]
                                  ELSE ARRAY['Quote Event', 'Evento da preventivo', 'Evento de presupuesto', 'Événement du devis', 'Event aus Angebot', 'Evento do orçamento', btrim(v_old.client_name)]
                                       || ARRAY(SELECT w || btrim(v_old.client_name) FROM unnest(ARRAY['Gig for ', 'Gig per ', 'Concierto para ', 'Concert pour ', 'Gig für ', 'Show para ']) w) END)
                      THEN coalesce(nullif(btrim(v_new.event_name), ''), nullif(btrim(v_new.client_name), ''), e.title) ELSE e.title END
   WHERE e.id = v_gig
     AND (v_new.event_name, v_new.total, v_new.currency, v_new.deposit_amount, v_new.event_date, v_new.event_time_start, v_new.event_time_end, v_new.venue_name, v_new.venue_address, v_new.venue_city)
         IS DISTINCT FROM
         (v_old.event_name, v_old.total, v_old.currency, v_old.deposit_amount, v_old.event_date, v_old.event_time_start, v_old.event_time_end, v_old.venue_name, v_old.venue_address, v_old.venue_city);
END;
$function$;

-- The admins are told how the client answered: all of them when the client did, on the page; when one of them recorded
-- it, the others, with who. 168's trigger writes it in each one's language. Internal.
CREATE OR REPLACE FUNCTION public.bw_quote_change_told(p_quote_id uuid, p_action text, p_page jsonb, p_reason text, p_actor uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  INSERT INTO public.notifications (user_id, band_id, type, title, body, data)
  SELECT bm.user_id, q.band_id, CASE p_action WHEN 'accept' THEN 'quote_accepted' ELSE 'quote_declined' END,
         left(public.bw_352_text(k.kind, 'en', jsonb_build_object('name', coalesce(nullif(btrim(q.client_name), ''), public.bw_352_text('client', 'en')))), 255),
         concat_ws(' · ', coalesce(p_page ->> 'title', 'Quote'), CASE WHEN p_action = 'accept' THEN nullif(p_page ->> 'totalLabel', '') END, '"' || left(p_reason, 140) || '"',
                   CASE WHEN w.who IS NOT NULL THEN public.bw_352_text('recorded_by', 'en', jsonb_build_object('who', w.who)) END,
                   CASE WHEN p_action = 'accept' THEN public.bw_also_that_day(q.id, 'en') END),
         jsonb_build_object('kind', k.kind, 'eventTitle', p_page ->> 'title', 'ref', p_page ->> 'ref', 'total', p_page ->> 'totalLabel', 'reason', left(p_reason, 140),
                            'recorded_by', w.who, 'quote_id', q.id, 'source', 'quote_link')
    FROM public.quotes q
    JOIN public.band_members bm ON bm.band_id = q.band_id AND bm.role::text = 'admin' AND coalesce(bm.is_active, true) AND bm.user_id IS NOT NULL
    CROSS JOIN LATERAL (SELECT CASE p_action WHEN 'accept' THEN 'change_accepted' ELSE 'change_declined' END AS kind) k
    CROSS JOIN LATERAL (SELECT CASE WHEN p_actor IS NOT NULL THEN (SELECT nullif(btrim(p.full_name), '') FROM public.profiles p WHERE p.id = p_actor) END AS who) w
   WHERE q.id = p_quote_id AND bm.user_id IS DISTINCT FROM p_actor;
$function$;

-- The answer to the change, whoever gives it. Returns false when the change no longer fits the quote (nothing written).
-- Internal; the caller has checked who asks and holds the quote and the link.
CREATE OR REPLACE FUNCTION public.bw_quote_change_close(p_quote_id uuid, p_action text, p_name text, p_reason text, p_actor uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_link public.quote_links;
  c jsonb;
  v_version int;
  v_client text;
  v_price boolean;
BEGIN
  SELECT * INTO v_link FROM public.quote_links l WHERE l.quote_id = p_quote_id;
  c := v_link.change;
  v_version := (c ->> 'version')::int;
  c := c || jsonb_build_object('answered_at', now(), 'by', CASE WHEN p_actor IS NULL THEN 'client' ELSE p_actor::text END);
  SELECT nullif(btrim(q.client_name), '') INTO v_client FROM public.quotes q WHERE q.id = p_quote_id;

  IF p_action <> 'accept' THEN
    UPDATE public.quote_links l
       SET change = (c - 'patch' - 'was' - 'lineup') || jsonb_build_object('status', CASE p_action WHEN 'decline' THEN 'declined' ELSE 'withdrawn' END, 'reason', p_reason),
           -- What goes out from now on (an email, a reminder) is what they accepted.
           snapshot = l.accepted_snapshot, pdf_url = l.accepted_pdf_url,
           pdf_version = CASE WHEN l.accepted_pdf_url IS NOT NULL THEN l.version END, updated_at = now()
     WHERE l.id = v_link.id;
    INSERT INTO public.quote_activity (quote_id, band_id, kind, body, version, actor_id, link_id)
    VALUES (p_quote_id, v_link.band_id, CASE p_action WHEN 'decline' THEN 'change_declined' ELSE 'change_withdrawn' END, p_reason, v_version, p_actor, v_link.id);
  ELSE
    BEGIN
      PERFORM set_config('bw.client_moves', CASE WHEN p_actor IS NULL THEN '1' ELSE '' END, true);
      PERFORM public.bw_quote_change_apply(p_quote_id, c -> 'patch', c -> 'was', c -> 'lineup', c -> 'snapshot');
      PERFORM set_config('bw.client_moves', '', true);
    EXCEPTION WHEN SQLSTATE 'BWQ09' OR SQLSTATE 'BWQ37' THEN
      RETURN false;
    END;
    UPDATE public.quotes q SET accepted_at = now(), responded_at = now(), updated_at = now() WHERE q.id = p_quote_id;
    -- With a gig, its new day has already moved the balance's (bw_event_balance_day).
    IF public.bw_quote_gig_id(p_quote_id) IS NULL THEN
      PERFORM public.bw_quote_balance_day(p_quote_id, nullif(c #>> '{was,event_date}', '')::date, nullif(c #>> '{patch,event_date}', '')::date);
    END IF;
    v_price := public.bw_quote_num(c -> 'snapshot' ->> 'total') IS DISTINCT FROM public.bw_quote_num(v_link.accepted_snapshot ->> 'total');
    UPDATE public.quote_links l
       SET accepted_snapshot = c -> 'snapshot', accepted_version = v_version, snapshot = c -> 'snapshot',
           -- The PDF made to ask for this yes says "Accept, by": from now on the page itself is the paper (as 245).
           accepted_pdf_url = NULL, pdf_url = NULL, pdf_version = NULL,
           accepted_name = coalesce(p_name, l.accepted_name), responded_at = now(),
           -- A balance asked at the old price is asked again at the new one: never two totals on one page. What was paid
           -- besides the deposit is written only there: it stays. A send still waiting for its email doesn't put the old one back.
           balance_sent = CASE WHEN v_price THEN public.bw_quote_balance_again(l.balance_sent, public.bw_quote_num(c -> 'snapshot' ->> 'total'), public.bw_quote_deposit_in(p_quote_id, public.bw_quote_gig_id(p_quote_id)))
                               ELSE l.balance_sent END,
           balance_sent_at = CASE WHEN NOT v_price THEN l.balance_sent_at END,
           balance_send_pending = CASE WHEN NOT v_price THEN l.balance_send_pending END,
           change = (c - 'patch' - 'lineup' - 'snapshot') || jsonb_build_object('status', 'accepted'), updated_at = now()
     WHERE l.id = v_link.id;
    INSERT INTO public.quote_activity (quote_id, band_id, kind, body, version, actor_id, link_id)
    VALUES (p_quote_id, v_link.band_id, 'accepted', coalesce(p_name, v_client), v_version, p_actor, v_link.id);
  END IF;

  -- Taken back by the band: nobody answered, nothing to tell.
  IF p_action <> 'withdraw' THEN PERFORM public.bw_quote_change_told(p_quote_id, p_action, c -> 'snapshot', p_reason, p_actor); END IF;
  RETURN true;
END;
$function$;

-- An admin asks. p_patch: the quote's columns that change, as the app saves them; p_lineup: who plays, when that
-- changes; p_snapshot: the page with the change; p_current: the page as accepted, for a yes given with no page;
-- p_said: the client said yes already, by phone: asked and answered at once; p_read_at: when the screen read the quote.
CREATE OR REPLACE FUNCTION public.bw_quote_change_ask(p_quote_id uuid, p_patch jsonb, p_lineup jsonb, p_snapshot jsonb, p_lang text DEFAULT NULL, p_current jsonb DEFAULT NULL, p_said boolean DEFAULT false, p_read_at timestamptz DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_band uuid := public.bw_quote_admin_band(p_quote_id);
  v_q public.quotes;
  v_link public.quote_links;
  v_was jsonb;
  v_bad text;
  v_pub record;
  -- Not a term of the agreement: who it is for is put right on the quote itself, the rest is the server's.
  c_never constant text[] := ARRAY['id', 'band_id', 'quote_number', 'status', 'client_name', 'client_email', 'client_phone', 'sent_at', 'viewed_at',
    'responded_at', 'response_type', 'rejection_reason', 'converted_to_event_id', 'event_id', 'created_by', 'created_at', 'updated_at', 'edit_base_at',
    'gig_retired_at', 'subtotal', 'discount_amount', 'net_amount', 'vat_amount', 'total', 'deposit_amount', 'deposit_paid', 'pdf_url', 'accepted_at',
    'iva_percentage', 'iva_amount'];
BEGIN
  IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR jsonb_typeof(p_snapshot) IS DISTINCT FROM 'object'
     OR (p_lineup IS NOT NULL AND jsonb_typeof(p_lineup) NOT IN ('array', 'null')) OR octet_length(p_patch::text) > 48000 OR octet_length(coalesce(p_lineup, 'null')::text) > 48000 THEN
    RAISE EXCEPTION 'Invalid change' USING ERRCODE = '22023';
  END IF;
  SELECT k INTO v_bad FROM jsonb_object_keys(p_patch) k
   WHERE k = ANY (c_never) OR NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.quotes'::regclass AND a.attname = k AND a.attnum > 0 AND NOT a.attisdropped)
   LIMIT 1;
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'A change can''t have %', v_bad USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(p_lineup) = 'array' AND (jsonb_array_length(p_lineup) > 100 OR EXISTS (
       SELECT 1 FROM jsonb_array_elements(p_lineup) m
        WHERE nullif(btrim(coalesce(m ->> 'name', '')), '') IS NULL OR ((m ->> 'fee') IS NOT NULL AND (m ->> 'fee') !~ '^\d{1,8}(\.\d{1,2})?$'))) THEN
    RAISE EXCEPTION 'Every musician needs a name and a valid fee' USING ERRCODE = '22023';
  END IF;
  -- One offer: what the client is asked is a yes or a no.
  IF public.bw_quote_snapshot_choosable(p_snapshot) THEN RAISE EXCEPTION 'A change is one offer' USING ERRCODE = '22023'; END IF;

  -- 187's order: the quote, its page, then its date.
  SELECT * INTO v_q FROM public.quotes q WHERE q.id = p_quote_id FOR UPDATE;
  SELECT * INTO v_link FROM public.quote_links l WHERE l.quote_id = p_quote_id FOR UPDATE;
  PERFORM 1 FROM public.events e WHERE e.id = public.bw_quote_gig_id(p_quote_id) FOR NO KEY UPDATE;
  IF lower(coalesce(v_q.status::text, '')) <> 'accepted' THEN
    RAISE EXCEPTION 'The quote is not accepted' USING ERRCODE = 'BWQ31';
  END IF;
  IF p_read_at IS NOT NULL AND v_q.updated_at IS DISTINCT FROM p_read_at THEN
    RAISE EXCEPTION 'The quote was changed meanwhile' USING ERRCODE = 'BWQ36';
  END IF;
  IF v_link.revoked_at IS NOT NULL AND NOT coalesce(p_said, false) THEN RAISE EXCEPTION 'The link is turned off' USING ERRCODE = 'BWQ33'; END IF;
  IF EXISTS (SELECT 1 FROM public.events e WHERE e.id = public.bw_quote_gig_id(p_quote_id) AND lower(coalesce(e.status::text, '')) IN ('cancelled', 'canceled')) THEN
    RAISE EXCEPTION 'The gig is cancelled' USING ERRCODE = 'BWQ32';
  END IF;
  -- Paid in full at a price: another price would make "paid" say a sum nobody gave.
  IF round(public.bw_quote_num(p_snapshot ->> 'total'), 2) IS DISTINCT FROM round(v_q.total, 2)
     AND (v_link.balance_paid_at IS NOT NULL
          OR EXISTS (SELECT 1 FROM public.events e WHERE e.id = public.bw_quote_gig_id(p_quote_id) AND lower(coalesce(e.payment_status::text, '')) = 'paid')) THEN
    RAISE EXCEPTION 'The gig is paid in full' USING ERRCODE = 'BWQ35';
  END IF;

  SELECT coalesce(jsonb_object_agg(k, to_jsonb(v_q) -> k), '{}'::jsonb) INTO v_was FROM jsonb_object_keys(p_patch) k;
  -- Tried first and taken back: the client is never shown a change that couldn't go in.
  BEGIN
    PERFORM public.bw_quote_change_apply(p_quote_id, p_patch, v_was, p_lineup, p_snapshot);
    RAISE EXCEPTION 'tried' USING ERRCODE = 'BWQ30';
  EXCEPTION WHEN SQLSTATE 'BWQ30' THEN NULL;
  END;

  -- Both by phone, with no page: the quote and its gig take the change, and who recorded it is kept.
  IF p_said AND (v_link.id IS NULL OR v_link.status <> 'accepted') THEN
    PERFORM public.bw_quote_change_apply(p_quote_id, p_patch, v_was, p_lineup, p_snapshot);
    UPDATE public.quotes q SET accepted_at = now(), responded_at = now(), updated_at = now() WHERE q.id = p_quote_id;
    INSERT INTO public.quote_activity (quote_id, band_id, kind, body, version, actor_id, link_id)
    VALUES (p_quote_id, v_band, 'accepted', nullif(btrim(v_q.client_name), ''), coalesce(v_link.version, 1), auth.uid(), v_link.id);
    PERFORM public.bw_quote_change_told(p_quote_id, 'accept', p_snapshot, NULL, auth.uid());
    RETURN jsonb_build_object('done', true);
  END IF;

  -- Accepted by phone, on no page yet: the page is what was accepted first, then the change.
  IF v_link.id IS NULL OR v_link.status <> 'accepted' OR v_link.accepted_snapshot IS NULL THEN
    IF jsonb_typeof(p_current) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'The accepted page is needed' USING ERRCODE = '22023'; END IF;
    IF NOT public.bw_client_engagement_sent(v_band, public.bw_client_engagement_of_quote(p_quote_id)) THEN
      PERFORM public.bw_client_send_lock(v_band);
      PERFORM public.bw_plan_guard(v_band, 'client_events_month', 1);
    END IF;
    PERFORM public.bw_quote_link_publish(p_quote_id, p_current, p_lang, NULL);
    UPDATE public.quote_links l
       SET status = 'accepted', sent_at = coalesce(l.sent_at, now()), responded_at = coalesce(v_q.responded_at, now()), accepted_name = nullif(btrim(v_q.client_name), ''),
           accepted_version = l.version, accepted_snapshot = l.snapshot, decline_reason = NULL, updated_at = now()
     WHERE l.quote_id = p_quote_id;
  END IF;

  -- What the client reads is the same: nothing to ask them (the app saves it as it is).
  IF (SELECT l.accepted_snapshot = p_snapshot - 'client' OR l.accepted_snapshot ->> 'contentKey' = p_snapshot ->> 'contentKey'
        FROM public.quote_links l WHERE l.quote_id = p_quote_id) THEN
    RAISE EXCEPTION 'Nothing the client sees changes' USING ERRCODE = 'BWQ34';
  END IF;
  SELECT * INTO v_pub FROM public.bw_quote_link_publish(p_quote_id, p_snapshot, p_lang, NULL);
  UPDATE public.quote_links l
     SET change = jsonb_build_object('status', 'asked', 'version', l.version, 'snapshot', l.snapshot, 'patch', p_patch, 'was', v_was,
                                     'lineup', CASE WHEN jsonb_typeof(p_lineup) = 'array' THEN p_lineup END, 'at', now(), 'asked_by', auth.uid()),
         updated_at = now()
   WHERE l.quote_id = p_quote_id;
  IF p_said THEN PERFORM public.bw_quote_change_close(p_quote_id, 'accept', NULL, NULL, auth.uid()); END IF;
  RETURN jsonb_build_object('token', v_pub.token, 'version', v_pub.version, 'done', coalesce(p_said, false));
END;
$function$;

-- The band: the client said yes or no by phone, or the change is taken back.
CREATE OR REPLACE FUNCTION public.bw_quote_change_settle(p_quote_id uuid, p_action text, p_version integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_band uuid := public.bw_quote_admin_band(p_quote_id);
  v_link public.quote_links;
  v_done boolean;
BEGIN
  IF p_action NOT IN ('accept', 'decline', 'withdraw') THEN RAISE EXCEPTION 'Action must be accept, decline or withdraw' USING ERRCODE = '22023'; END IF;
  PERFORM 1 FROM public.quotes q WHERE q.id = p_quote_id FOR UPDATE;
  SELECT * INTO v_link FROM public.quote_links l WHERE l.quote_id = p_quote_id FOR UPDATE;
  PERFORM 1 FROM public.events e WHERE e.id = public.bw_quote_gig_id(p_quote_id) FOR NO KEY UPDATE;
  -- Answered, or asked again, meanwhile.
  IF v_link.change ->> 'status' IS DISTINCT FROM 'asked' OR (v_link.change ->> 'version')::int IS DISTINCT FROM p_version THEN
    RETURN jsonb_build_object('done', false, 'reason', 'changed');
  END IF;
  v_done := public.bw_quote_change_close(p_quote_id, p_action, NULL, NULL, auth.uid());
  RETURN jsonb_build_object('done', v_done, 'reason', CASE WHEN NOT v_done THEN 'stale' END);
END;
$function$;

-- The client, on their page.
CREATE OR REPLACE FUNCTION public.bw_quote_change_respond(p_token text, p_action text, p_name text, p_version integer, p_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_link public.quote_links;
  v_name text := nullif(left(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), 120), '');
  v_reason text := nullif(left(btrim(coalesce(p_reason, '')), 1000), '');
BEGIN
  IF p_action NOT IN ('accept', 'decline') THEN RAISE EXCEPTION 'Action must be accept or decline' USING ERRCODE = '22023'; END IF;
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  PERFORM public.bw_quote_lock_for_token(p_token);
  SELECT * INTO v_link FROM public.quote_links l WHERE l.token = p_token FOR UPDATE;
  IF v_link.id IS NULL OR v_link.revoked_at IS NOT NULL OR public.bw_quote_link_view(p_token) IS NULL THEN RETURN NULL; END IF;
  -- Answered already (a second tap), taken back, or another change since: the page as it is now.
  IF v_link.status <> 'accepted' OR v_link.change ->> 'status' IS DISTINCT FROM 'asked' OR (v_link.change ->> 'version')::int IS DISTINCT FROM p_version THEN
    RETURN public.bw_quote_link_view(p_token) || CASE WHEN (v_link.change ->> 'version')::int IS DISTINCT FROM p_version THEN '{"stale": true}'::jsonb ELSE '{}'::jsonb END;
  END IF;
  IF p_action = 'accept' AND (v_name IS NULL OR length(v_name) < 2) THEN RAISE EXCEPTION 'Type your name to accept' USING ERRCODE = '22023'; END IF;
  PERFORM 1 FROM public.events e WHERE e.id = public.bw_quote_gig_id(v_link.quote_id) FOR NO KEY UPDATE;
  IF EXISTS (SELECT 1 FROM public.events e WHERE e.id = public.bw_quote_gig_id(v_link.quote_id) AND lower(coalesce(e.status::text, '')) IN ('cancelled', 'canceled')) THEN
    RETURN public.bw_quote_link_view(p_token);
  END IF;
  IF NOT public.bw_quote_change_close(v_link.quote_id, p_action, v_name, v_reason, NULL) THEN
    RETURN public.bw_quote_link_view(p_token) || '{"stale": true}'::jsonb;
  END IF;
  RETURN public.bw_quote_link_view(p_token);
END;
$function$;

-- --------------------------------------------------------------------
-- 2. A second quote accepted for the same client and day takes the first one's place
-- --------------------------------------------------------------------
-- Money recorded for a quote: on its gig, on its page, or, with neither saying a sum, the last word of its history.
CREATE OR REPLACE FUNCTION public.bw_quote_money_in(p_quote_id uuid, p_gig uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.events e WHERE e.id = p_gig
                    AND (coalesce(e.deposit_paid, false) OR lower(coalesce(e.payment_status::text, '')) IN ('paid', 'partial') OR e.paid_amount > 0))
      OR EXISTS (SELECT 1 FROM public.quote_links l WHERE l.quote_id = p_quote_id AND (l.deposit_received_amount > 0 OR l.balance_paid_at IS NOT NULL OR public.bw_quote_other_received(l.balance_sent) > 0))
      OR (p_gig IS NULL AND coalesce((SELECT a.kind = 'deposit_received' FROM public.quote_activity a
                                       WHERE a.quote_id = p_quote_id AND a.kind IN ('deposit_received', 'deposit_reopened')
                                       ORDER BY a.created_at DESC LIMIT 1), false));
$function$;

-- What the band has put on a gig that goes, to the one that stays: who plays, the subs asked, the tasks, the expenses,
-- the rehearsals for it. Nobody is told: it is the same night. Internal; the caller holds both gigs.
CREATE OR REPLACE FUNCTION public.bw_quote_gig_carry(p_from uuid, p_to uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_deleting text := current_setting('bw.deputy_deleting', true);
  v_moving text := current_setting('bw.deputy_moving', true);
BEGIN
  -- Called off already: the people on it were told so. They aren't put on the other by this.
  IF EXISTS (SELECT 1 FROM public.events e WHERE e.id = p_from AND lower(coalesce(e.status::text, '')) NOT IN ('cancelled', 'canceled')) THEN
    -- On both: the last answer given counts; the fee, the part and the notes of the gig that stays, where it has them.
    UPDATE public.event_members g
       SET status = CASE WHEN n.newer THEN m.status ELSE g.status END,
           responded_at = CASE WHEN n.newer THEN m.responded_at ELSE g.responded_at END,
           decline_reason = CASE WHEN n.newer THEN m.decline_reason ELSE g.decline_reason END,
           fee = CASE WHEN coalesce(g.fee, 0) = 0 AND m.fee > 0 AND g.paid_at IS NULL THEN m.fee ELSE g.fee END,
           role = coalesce(nullif(btrim(g.role), ''), m.role), notes = coalesce(nullif(btrim(g.notes), ''), m.notes)
      FROM public.event_members m
     CROSS JOIN LATERAL (SELECT m.responded_at IS NOT NULL AND lower(coalesce(m.status::text, 'pending')) NOT IN ('pending', 'invited', '') AS answered) y
     CROSS JOIN LATERAL (SELECT y.answered AND NOT EXISTS (SELECT 1 FROM public.event_members h
                                WHERE h.event_id = p_to AND h.user_id = m.user_id AND h.responded_at >= m.responded_at) AS newer) n
     WHERE g.event_id = p_to AND m.event_id = p_from AND m.user_id = g.user_id;
    INSERT INTO public.event_members (event_id, user_id, status, fee, role, notes, responded_at, decline_reason, created_at)
    SELECT p_to, m.user_id, m.status, m.fee, m.role, m.notes, m.responded_at, m.decline_reason, m.created_at
      FROM public.event_members m WHERE m.event_id = p_from
    ON CONFLICT (event_id, user_id) DO NOTHING;

    -- A sub has one request a gig (bw_deputy_request_open): asked on both, the one answered last goes on, or the first.
    -- The other is closed as when a request moves (bw_deputy_request_move): nothing is sent.
    PERFORM set_config('bw.deputy_deleting', '1', true);
    PERFORM set_config('bw.deputy_moving', '1', true);
    UPDATE public.deputy_requests d SET status = 'cancelled', updated_at = now()
      FROM (SELECT q.id, row_number() OVER (PARTITION BY q.deputy_id ORDER BY q.responded_at DESC NULLS LAST, (q.event_id = p_to) DESC, q.created_at) AS n
              FROM public.deputy_requests q WHERE q.event_id IN (p_from, p_to) AND q.deputy_id IS NOT NULL AND q.status <> 'cancelled') o
     WHERE d.id = o.id AND o.n > 1;
    PERFORM set_config('bw.deputy_deleting', coalesce(v_deleting, ''), true);
    PERFORM set_config('bw.deputy_moving', coalesce(v_moving, ''), true);
    UPDATE public.deputy_requests q SET event_id = p_to WHERE q.event_id = p_from;
    UPDATE public.sub_email_outbox o SET event_id = p_to WHERE o.event_id = p_from AND o.sent_at IS NULL;
  END IF;

  UPDATE public.contracts c SET event_id = p_to WHERE c.event_id = p_from;
  UPDATE public.rider_answers a SET event_id = p_to WHERE a.event_id = p_from;
  UPDATE public.transactions x SET event_id = p_to WHERE x.event_id = p_from;
  UPDATE public.rehearsal_tasks x SET event_id = p_to WHERE x.event_id = p_from;
  UPDATE public.tasks x SET event_id = p_to WHERE x.event_id = p_from;
  UPDATE public.song_proposals x SET event_id = p_to WHERE x.event_id = p_from;
  UPDATE public.events r SET for_event_id = p_to WHERE r.for_event_id = p_from AND r.id <> p_to;
  UPDATE public.event_gear_kits k SET event_id = p_to
   WHERE k.event_id = p_from AND NOT EXISTS (SELECT 1 FROM public.event_gear_kits h WHERE h.event_id = p_to AND h.kit_id = k.kit_id);
  -- "Add to calendar" already tapped: the entry goes on with the gig that stays.
  UPDATE public.calendar_event_links k SET event_id = p_to
   WHERE k.event_id = p_from AND NOT EXISTS (SELECT 1 FROM public.calendar_event_links h WHERE h.event_id = p_to AND h.user_id = k.user_id AND h.occurrence IS NOT DISTINCT FROM k.occurrence);
  -- A notice already in the inbox opens the gig that stays.
  UPDATE public.notifications n
     SET data = CASE WHEN n.data ->> 'event_id' = p_from::text THEN n.data || jsonb_build_object('event_id', p_to) ELSE n.data END,
         reference_id = CASE WHEN n.reference_id = p_from THEN p_to ELSE n.reference_id END
   WHERE n.band_id = (SELECT e.band_id FROM public.events e WHERE e.id = p_from) AND (n.reference_id = p_from OR n.data ->> 'event_id' = p_from::text);
END;
$function$;

-- A copy's title without "(copy)", as the app writes it in its six languages. Internal.
CREATE OR REPLACE FUNCTION public.bw_352_title(p_title text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $function$
  SELECT regexp_replace(p_title, '(\s*\((copy|copia|copie|kopie|cópia)\))+\s*$', '', 'i')
$function$;

CREATE OR REPLACE FUNCTION public.bw_quote_replace(p_quote_id uuid, p_first_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_band uuid := public.bw_quote_admin_band(p_quote_id);
  v_new public.quotes;
  v_first public.quotes;
  v_link public.quote_links;
  v_gig uuid;
  v_own uuid;
  v_g public.events;
  v_o public.events;
  v_in boolean;
  v_own_in boolean;
  v_why text;
  v_was text;
  v_title text;
  v_same boolean;
BEGIN
  IF p_quote_id = p_first_id THEN RAISE EXCEPTION 'Two quotes are needed' USING ERRCODE = '22023'; END IF;
  PERFORM 1 FROM public.quotes q WHERE q.id IN (p_quote_id, p_first_id) AND q.band_id = v_band ORDER BY q.id FOR UPDATE;
  PERFORM 1 FROM public.quote_links l WHERE l.quote_id IN (p_quote_id, p_first_id) ORDER BY l.quote_id FOR UPDATE;
  SELECT * INTO v_new FROM public.quotes q WHERE q.id = p_quote_id AND q.band_id = v_band;
  SELECT * INTO v_first FROM public.quotes q WHERE q.id = p_first_id AND q.band_id = v_band;
  IF v_first.id IS NULL OR lower(v_new.status::text) <> 'accepted' OR lower(v_first.status::text) <> 'accepted' THEN
    RETURN jsonb_build_object('done', false, 'reason', 'changed');
  END IF;
  -- The same client and day, as the app asks it (findFirstQuote): the same email, else, with none on one of them, the name.
  IF v_new.event_date IS NULL OR v_new.event_date IS DISTINCT FROM v_first.event_date OR NOT (
       SELECT CASE WHEN a.email <> '' AND b.email <> '' THEN a.email = b.email ELSE a.name <> '' AND a.name <> 'client' AND a.name = b.name END
         FROM (SELECT lower(btrim(regexp_replace(coalesce(v_new.client_email, ''), '\s+', ' ', 'g'))) AS email, lower(btrim(regexp_replace(coalesce(v_new.client_name, ''), '\s+', ' ', 'g'))) AS name) a,
              (SELECT lower(btrim(regexp_replace(coalesce(v_first.client_email, ''), '\s+', ' ', 'g'))) AS email, lower(btrim(regexp_replace(coalesce(v_first.client_name, ''), '\s+', ' ', 'g'))) AS name) b) THEN
    RETURN jsonb_build_object('done', false, 'reason', 'not_same');
  END IF;
  v_gig := public.bw_quote_gig_id(p_first_id);
  v_own := nullif(public.bw_quote_gig_id(p_quote_id), v_gig);
  PERFORM 1 FROM public.events e WHERE e.id IN (v_own, v_gig) ORDER BY e.id FOR UPDATE;
  SELECT * INTO v_g FROM public.events e WHERE e.id = v_gig;
  SELECT * INTO v_o FROM public.events e WHERE e.id = v_own;
  SELECT * INTO v_link FROM public.quote_links l WHERE l.quote_id = p_first_id;
  IF lower(coalesce(v_g.status::text, '')) IN ('cancelled', 'canceled') THEN RETURN jsonb_build_object('done', false, 'reason', 'changed'); END IF;

  v_in := public.bw_quote_money_in(p_first_id, v_gig);
  -- One gig for both already: its money is one.
  v_own_in := v_gig IS DISTINCT FROM public.bw_quote_gig_id(p_quote_id) AND public.bw_quote_money_in(p_quote_id, v_own);
  v_why := CASE
    -- Two payments for two gigs are never put together by a guess, nor is one moved to a gig it wasn't recorded on.
    WHEN v_own_in AND v_in THEN 'money_on_both'
    WHEN v_own_in AND v_gig IS NOT NULL THEN 'money_on_copy'
    WHEN lower(coalesce(v_g.payment_status::text, '')) = 'paid' AND v_new.total IS DISTINCT FROM v_first.total THEN 'paid_in_full'
    WHEN v_gig IS NULL AND v_link.balance_paid_at IS NOT NULL AND (v_own IS NULL OR v_new.total IS DISTINCT FROM v_first.total) THEN 'paid_in_full'
    -- $1,050 isn't €1,050.
    WHEN v_in AND upper(btrim(v_new.currency)) <> upper(btrim(coalesce(v_link.deposit_received_currency, v_first.currency))) THEN 'other_currency'
    -- What goes with the copy's gig and has no place on the other.
    WHEN v_gig IS NOT NULL AND (EXISTS (SELECT 1 FROM public.event_members m WHERE m.event_id = v_own AND m.paid_at IS NOT NULL)
                                OR EXISTS (SELECT 1 FROM public.payout_receipts r WHERE r.event_id = v_own)) THEN 'fee_paid_on_copy'
    WHEN v_gig IS NOT NULL AND EXISTS (SELECT 1 FROM public.messages m JOIN public.chats c ON c.id = m.chat_id
                                        WHERE c.event_id = v_own AND m.sender_id IS NOT NULL AND NOT coalesce(m.deleted, false)) THEN 'chat_on_copy'
  END;
  IF v_why IS NOT NULL THEN RETURN jsonb_build_object('done', false, 'reason', v_why); END IF;

  -- The copy has the first one's place, and its name: "(copy)" was for the band's list. A title the band wrote stays.
  v_was := v_new.event_name;
  IF public.bw_352_title(v_was) IS DISTINCT FROM v_was THEN
    v_title := coalesce(nullif(btrim(public.bw_352_title(v_first.event_name)), ''), nullif(btrim(public.bw_352_title(v_was)), ''));
    v_new.event_name := v_title;
    UPDATE public.quotes q SET event_name = v_title, updated_at = now() WHERE q.id = p_quote_id;
    -- The page they accepted, and the one they may be asked about: only the name. The PDFs drawn with "(copy)" go; the page can be saved as one.
    UPDATE public.quote_links l
       SET snapshot = CASE WHEN l.snapshot ? 'title' THEN jsonb_set(l.snapshot, '{title}', to_jsonb(coalesce(v_title, public.bw_352_title(l.snapshot ->> 'title')))) ELSE l.snapshot END,
           accepted_snapshot = CASE WHEN l.accepted_snapshot ? 'title' THEN jsonb_set(l.accepted_snapshot, '{title}', to_jsonb(coalesce(v_title, public.bw_352_title(l.accepted_snapshot ->> 'title')))) ELSE l.accepted_snapshot END,
           change = CASE WHEN l.change #>> '{snapshot,title}' IS NOT NULL THEN jsonb_set(l.change, '{snapshot,title}', to_jsonb(public.bw_352_title(l.change #>> '{snapshot,title}'))) ELSE l.change END,
           pdf_url = NULL, pdf_version = NULL, accepted_pdf_url = NULL, updated_at = now()
     WHERE l.quote_id = p_quote_id;
    UPDATE public.contracts c
       SET title = replace(c.title, v_was, v_title), event_name = CASE WHEN c.event_name = v_was THEN v_title ELSE c.event_name END
     WHERE c.event_id = v_own AND c.status <> 'signed' AND v_title IS NOT NULL;
  END IF;

  -- The first one lets go: archived, its page off.
  UPDATE public.quotes q SET status = 'archived', converted_to_event_id = NULL, event_id = NULL, updated_at = now() WHERE q.id = p_first_id;
  UPDATE public.quote_links l SET revoked_at = coalesce(l.revoked_at, now()), updated_at = now() WHERE l.quote_id = p_first_id;
  INSERT INTO public.quote_activity (quote_id, band_id, kind, version, actor_id)
  VALUES (p_first_id, v_band, 'link_revoked', coalesce(v_link.version, 1), auth.uid());

  IF v_gig IS NOT NULL THEN
    UPDATE public.quotes q SET converted_to_event_id = v_gig, updated_at = now() WHERE q.id = p_quote_id;
    -- Who answered last on the copy's gig answered for its hours: that answer goes on (bw_quote_gig_carry, below), so the
    -- new hours are neither asked nor told to them (350: bw_answer_kept).
    IF v_own IS NOT NULL AND lower(coalesce(v_o.status::text, '')) NOT IN ('cancelled', 'canceled')
       AND coalesce(v_new.event_time_end, v_g.end_time) IS NOT DISTINCT FROM v_o.end_time THEN
      PERFORM public.bw_answers_mark_set(v_gig, jsonb_build_object('day', coalesce(v_o.event_date, v_o.date), 'start', coalesce(v_o.start_time, v_o."time"), 'kept', (
        SELECT coalesce(jsonb_agg(k.id), '[]'::jsonb) FROM (
          SELECT m.user_id AS id FROM public.event_members m
           WHERE m.event_id = v_own AND m.responded_at IS NOT NULL AND lower(coalesce(m.status::text, 'pending')) NOT IN ('pending', 'invited', '')
             AND NOT EXISTS (SELECT 1 FROM public.event_members g WHERE g.event_id = v_gig AND g.user_id = m.user_id
                              AND g.responded_at >= m.responded_at AND g.status::text IS DISTINCT FROM m.status::text)
          UNION ALL
          SELECT g.id FROM public.deputy_requests g JOIN public.deputy_requests c ON c.deputy_id = g.deputy_id AND c.event_id = v_own
           WHERE g.event_id = v_gig AND c.status IN ('available', 'maybe') AND c.responded_at IS NOT NULL
             AND NOT (g.responded_at >= c.responded_at AND g.status IS DISTINCT FROM c.status)) k)));
    END IF;
    UPDATE public.events e
       SET quote_id = p_quote_id, status = CASE WHEN lower(coalesce(e.status::text, '')) IN ('tentative', 'quoted', 'quote') THEN 'confirmed' ELSE e.status END,
           fee = coalesce(v_new.total, e.fee), currency = CASE WHEN v_new.currency ~ '^[A-Za-z]{3}$' THEN upper(v_new.currency) ELSE e.currency END,
           deposit_amount = CASE WHEN coalesce(e.deposit_paid, false) THEN e.deposit_amount ELSE v_new.deposit_amount END,
           title = public.bw_352_title(CASE WHEN e.title IS NOT DISTINCT FROM v_first.event_name THEN coalesce(v_new.event_name, e.title) ELSE e.title END),
           event_date = coalesce(v_new.event_date, e.event_date), start_time = coalesce(v_new.event_time_start, e.start_time), end_time = coalesce(v_new.event_time_end, e.end_time),
           venue_name = coalesce(nullif(btrim(v_new.venue_name), ''), e.venue_name),
           venue_address = CASE WHEN nullif(btrim(v_new.venue_name), '') IS NULL THEN e.venue_address ELSE v_new.venue_address END,
           venue_city = CASE WHEN nullif(btrim(v_new.venue_name), '') IS NULL THEN e.venue_city ELSE v_new.venue_city END,
           -- Written only on the copy's gig: kept.
           setlist_id = coalesce(e.setlist_id, v_o.setlist_id), load_in_time = coalesce(e.load_in_time, v_o.load_in_time), soundcheck_time = coalesce(e.soundcheck_time, v_o.soundcheck_time),
           dress_code = coalesce(nullif(btrim(e.dress_code), ''), v_o.dress_code), notes = coalesce(nullif(btrim(e.notes), ''), v_o.notes),
           internal_notes = coalesce(nullif(btrim(e.internal_notes), ''), v_o.internal_notes)
     WHERE e.id = v_gig;
    IF v_own IS NOT NULL THEN
      PERFORM public.bw_quote_gig_carry(v_own, v_gig);
      -- The night is still on: a draft goes without "Gig cancelled" to anybody, by any way (notice, push, email).
      UPDATE public.events e SET status = 'draft', quote_id = NULL WHERE e.id = v_own AND lower(coalesce(e.status::text, '')) NOT IN ('cancelled', 'canceled');
      DELETE FROM public.events e WHERE e.id = v_own AND e.band_id = v_band;
    END IF;
  ELSIF v_in THEN
    -- The first one's gig was deleted, its money wasn't: it goes on the gig there is.
    UPDATE public.events e
       SET deposit_paid = true, deposit_amount = coalesce(v_link.deposit_received_amount, v_first.deposit_amount, e.deposit_amount),
           payment_status = CASE WHEN v_link.balance_paid_at IS NOT NULL THEN 'paid' ELSE 'partial' END
     WHERE e.id = v_own;
  END IF;
  -- The first one's gig is gone: the copy's stays, under the same name.
  IF v_gig IS NULL AND v_title IS NOT NULL THEN UPDATE public.events e SET title = v_title WHERE e.id = v_own AND e.title = v_was; END IF;

  IF v_in THEN
    -- What was paid besides the deposit is written on the page's balance: it goes on the copy's, with its day. At the same
    -- price the balance the client was asked goes on as asked; at another it is to be asked again.
    -- Marked as accepted by phone, the copy has no page yet: it gets its row, with nothing published.
    IF public.bw_quote_other_received(v_link.balance_sent) > 0 THEN
      INSERT INTO public.quote_links (quote_id, band_id, lang) VALUES (p_quote_id, v_band, v_link.lang) ON CONFLICT (quote_id) DO NOTHING;
      v_same := v_link.balance_sent_at IS NOT NULL AND v_new.total IS NOT DISTINCT FROM v_first.total;
      UPDATE public.quote_links l
         SET balance_sent = CASE WHEN v_same THEN v_link.balance_sent
                                 ELSE public.bw_quote_balance_again(v_link.balance_sent, v_new.total, public.bw_quote_deposit_in(p_first_id, coalesce(v_gig, v_own))) END
                            || jsonb_strip_nulls(jsonb_build_object('otherOn', public.bw_quote_other_on(p_first_id))),
             balance_sent_at = CASE WHEN v_same THEN v_link.balance_sent_at END, balance_paid_at = CASE WHEN v_same THEN v_link.balance_paid_at END,
             balance_send_pending = NULL, updated_at = now()
       WHERE l.quote_id = p_quote_id;
    END IF;
    -- What the client's receipt says of the deposit goes with the gig it was paid on.
    UPDATE public.quote_links l
       SET deposit_received_amount = v_link.deposit_received_amount, deposit_received_currency = v_link.deposit_received_currency, updated_at = now()
     WHERE l.quote_id = p_quote_id AND v_link.deposit_received_amount > 0;
    IF v_gig IS NULL OR coalesce(v_g.deposit_paid, false) THEN
      INSERT INTO public.quote_activity (quote_id, band_id, kind, body, version, actor_id)
      SELECT p_quote_id, v_band, 'deposit_received',
             (SELECT a.body FROM public.quote_activity a WHERE a.quote_id = p_first_id AND a.kind = 'deposit_received' ORDER BY a.created_at DESC LIMIT 1),
             coalesce((SELECT l.version FROM public.quote_links l WHERE l.quote_id = p_quote_id), 1), auth.uid();
    END IF;
  END IF;
  RETURN jsonb_build_object('done', true, 'event_id', coalesce(v_gig, v_own));
END;
$function$;

-- --------------------------------------------------------------------
-- 6. A quote with money recorded isn't deleted
-- --------------------------------------------------------------------
-- 'authenticated' is the app deleting the row itself; a band or an account that goes isn't. The WHEN is asked as who
-- deletes; the function runs as the owner, because apps can't read a gig's money (081, 338). Nobody calls it.
CREATE OR REPLACE FUNCTION public.bw_trg_quote_money_kept()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.quote_links l WHERE l.quote_id = OLD.id AND (l.deposit_received_amount > 0 OR l.balance_paid_at IS NOT NULL OR public.bw_quote_other_received(l.balance_sent) > 0))
     OR EXISTS (SELECT 1 FROM public.events e
                 WHERE e.band_id = OLD.band_id AND (e.id = OLD.converted_to_event_id OR e.quote_id = OLD.id)
                   AND coalesce(e.kept_amount, 1) > 0
                   AND (coalesce(e.deposit_paid, false) OR lower(coalesce(e.payment_status::text, '')) = 'paid')) THEN
    RAISE EXCEPTION '%', public.bw_352_text('has_money', public.bw_invite_role_lang(auth.uid()))
      USING ERRCODE = 'P0001', HINT = 'BW_QUOTE_HAS_MONEY';
  END IF;
  RETURN OLD;
END;
$function$;
CREATE OR REPLACE TRIGGER bw_quote_money_kept BEFORE DELETE ON public.quotes FOR EACH ROW
  WHEN (current_user = 'authenticated') EXECUTE FUNCTION public.bw_trg_quote_money_kept();

-- --------------------------------------------------------------------
-- 7. "Write to the band" on the contract's page
-- --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_contract_message(p_token text, p_body text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_c public.contracts;
  v_body text := nullif(left(btrim(coalesce(p_body, '')), 2000), '');
  v_token text;
  v_message uuid := gen_random_uuid();
BEGIN
  IF v_body IS NULL THEN RAISE EXCEPTION 'Empty message' USING ERRCODE = '22023'; END IF;
  -- The same door as the contract itself (297): the link, still for the address it was sent to.
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  SELECT * INTO v_c FROM public.contracts c WHERE c.view_token = p_token AND c.type <> 'rider' FOR UPDATE;
  IF v_c.id IS NULL OR v_c.view_token_email <> lower(btrim(coalesce(v_c.client_email, ''))) THEN RETURN NULL; END IF;

  -- Its quote's conversation, when that quote is on and is this client's: the band answers there, by email too.
  SELECT l.token INTO v_token
    FROM public.quote_links l JOIN public.quotes q ON q.id = l.quote_id
   WHERE q.band_id = v_c.band_id AND l.revoked_at IS NULL AND l.snapshot IS NOT NULL AND l.status <> 'draft'
     AND v_c.event_id IS NOT NULL AND public.bw_quote_gig_id(q.id) = v_c.event_id
     AND nullif(lower(btrim(coalesce(v_c.client_email, ''))), '') = lower(btrim(coalesce(q.client_email, '')))
   ORDER BY (q.status::text = 'accepted') DESC, q.created_at DESC
   LIMIT 1;
  IF v_token IS NOT NULL THEN
    IF public.bw_quote_link_message(v_token, v_body) IS NOT NULL THEN RETURN jsonb_build_object('sent', true); END IF;
  END IF;

  -- One message is a notice for each admin, all with its id.
  IF (SELECT count(DISTINCT n.data ->> 'message_id') FROM public.notifications n
       WHERE n.band_id = v_c.band_id AND n.type::text = 'quote_message' AND n.data ->> 'contract_id' = v_c.id::text AND n.created_at > now() - interval '1 hour') >= 10 THEN
    RAISE EXCEPTION 'Too many messages, try again later' USING ERRCODE = '54000';
  END IF;
  INSERT INTO public.notifications (user_id, band_id, type, title, body, data)
  SELECT m.user_id, v_c.band_id, 'quote_message', -- the type every app knows, and pushes
         left(public.bw_352_text('contract_message', m.lang, jsonb_build_object('name', coalesce(nullif(btrim(v_c.client_name), ''), nullif(btrim(v_c.client_email), ''), public.bw_quote_apart_text('client', m.lang)))), 255),
         '"' || v_body || '"',
         jsonb_strip_nulls(jsonb_build_object('kind', 'contract_message', 'message_id', v_message, 'contract_id', v_c.id, 'event_id', v_c.event_id, 'client_email', v_c.client_email, 'source', 'contract_link'))
    FROM (SELECT DISTINCT bm.user_id, public.bw_invite_role_lang(bm.user_id) AS lang
            FROM public.band_members bm
           WHERE bm.band_id = v_c.band_id AND bm.role::text = 'admin' AND coalesce(bm.is_active, true) AND bm.user_id IS NOT NULL) m;
  RETURN jsonb_build_object('sent', true);
END;
$function$;

-- --------------------------------------------------------------------
-- The lines that go into live bodies, once: the block below puts them in, the undo above takes them out
-- --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_352_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $l$
VALUES
  -- 1, 4: what the client's page reads
  ('public.bw_quote_link_view(text)',
   $w$    'called_off', coalesce(v_gig_status = 'cancelled', false) -- 344: read only for an accepted link
$w$,
   $n$    'change', CASE WHEN coalesce(v_gig_status, '') <> 'cancelled' THEN public.bw_quote_change_shown(v_link) END, -- 352
    'accepted_by_band', CASE WHEN v_link.status = 'accepted' THEN public.bw_quote_accepted_by_band(v_link.quote_id) END, -- 352
    -- 352: the gig marked paid, with no balance asked: all that they accepted ('full'), or less ('part'). The page asks for nothing.
    'gig_paid', CASE WHEN v_gig_paid = 'paid' AND v_gig_status <> 'cancelled' THEN (
      SELECT CASE WHEN coalesce(e.kept_amount, e.paid_amount, e.fee, 0) >= greatest(coalesce(e.fee, 0), CASE WHEN jsonb_typeof(v_snap -> 'total') = 'number' THEN (v_snap ->> 'total')::numeric ELSE 0 END)
                  THEN 'full' ELSE 'part' END FROM public.events e WHERE e.id = public.bw_quote_gig_id(v_link.quote_id)) END,
    -- 352: what they paid besides the deposit, while no balance on the page says it.
    'other_paid', CASE WHEN v_link.status = 'accepted' AND NOT v_show_balance AND coalesce(v_gig_status, '') <> 'cancelled' THEN nullif(public.bw_quote_other_received(v_link.balance_sent), 0) END,
    'called_off', coalesce(v_gig_status = 'cancelled', false) -- 344: read only for an accepted link
$n$),
  -- 1: a balance to ask again (its price changed) isn't on the page; what it says was paid is.
  ('public.bw_quote_link_view(text)',
   $w$  v_show_balance := v_link.status = 'accepted' AND v_link.balance_sent IS NOT NULL AND coalesce(v_gig_status, '') <> 'cancelled';
$w$,
   $n$  v_show_balance := v_link.status = 'accepted' AND v_link.balance_sent IS NOT NULL AND v_link.balance_sent_at IS NOT NULL AND coalesce(v_gig_status, '') <> 'cancelled'; -- 352
$n$),
  ('public.bw_money_overview(uuid, date, date)',
   $w$             'sent_at', l.balance_sent_at,
$w$,
   $n$             'sent_at', l.balance_sent_at, 'other', public.bw_quote_other_received(l.balance_sent), 'currency', l.balance_sent -> 'currency', -- 352
             -- 352: the day it was recorded: of the last balance asked, or the one a copy brought with it.
             'other_on', CASE WHEN public.bw_quote_other_received(l.balance_sent) > 0 THEN public.bw_quote_other_on(q.id) END,
$n$),
  ('public.bw_money_overview(uuid, date, date)',
   $w$        OR g.paid_on BETWEEN p_from AND p_to
$w$,
   $n$        OR g.paid_on BETWEEN p_from AND p_to
        OR (g.balance ->> 'other_on')::date BETWEEN p_from AND p_to -- 352
$n$),
  -- 1: accepted by phone before the page went out: it goes out accepted, as the quote is. Who and when are in the history.
  ('public.bw_quote_link_mark_sent(uuid,text,text,text,integer)',
   $w$  UPDATE public.quotes q SET status = 'sent', sent_at = coalesce(q.sent_at, now()), updated_at = now()
   WHERE q.id = p_quote_id AND coalesce(q.status, 'draft') = 'draft';
$w$,
   $n$  -- 352: a yes the band recorded has nothing to ask the client.
  IF v_link.status <> 'accepted' AND EXISTS (SELECT 1 FROM public.quotes q WHERE q.id = p_quote_id AND lower(q.status::text) = 'accepted') THEN
    UPDATE public.quote_links l
       SET status = 'accepted', responded_at = coalesce(q.accepted_at, q.responded_at, now()),
           accepted_name = CASE WHEN public.bw_quote_accepted_by_band(p_quote_id) IS NOT NULL THEN nullif(left(btrim(q.client_name), 120), '') END,
           accepted_version = l.version, accepted_snapshot = l.snapshot, accepted_pdf_url = CASE WHEN l.pdf_version = l.version THEN l.pdf_url END,
           decline_reason = NULL, updated_at = now()
      FROM public.quotes q WHERE l.id = v_link.id AND q.id = l.quote_id;
    v_link.status := 'accepted';
  END IF;
  UPDATE public.quotes q SET status = 'sent', sent_at = coalesce(q.sent_at, now()), updated_at = now()
   WHERE q.id = p_quote_id AND coalesce(q.status, 'draft') = 'draft';
$n$),
  ('public.bw_quote_link_send_failed(uuid,integer)',
   $w$     WHERE q.id = p_quote_id AND q.status = 'sent' AND q.sent_at = v_act.created_at;
  END IF;
$w$,
   $n$     WHERE q.id = p_quote_id AND q.status = 'sent' AND q.sent_at = v_act.created_at;
  END IF;
  -- 352: a first send of a yes given by phone made the page accepted: a draft again, the quote stays accepted.
  IF v_act.kind = 'sent' AND v_link.status = 'accepted' AND v_link.sent_at = v_act.created_at AND v_link.responded_at <= v_link.sent_at THEN
    UPDATE public.quote_links l
       SET status = 'draft', sent_at = NULL, responded_at = NULL, accepted_name = NULL, accepted_version = NULL, accepted_snapshot = NULL, accepted_pdf_url = NULL, updated_at = now()
     WHERE l.id = v_link.id;
  END IF;
$n$),
  -- 3: the client's yes, told to the admins
  ('public.bw_quote_notify(uuid,text,text,text,jsonb)',
   $w$  SELECT bm.user_id, v_band, p_type, left(p_title, 255), p_body,
         coalesce(p_data, '{}'::jsonb) || jsonb_build_object('quote_id', p_quote_id, 'source', 'quote_link')$w$,
   $n$  SELECT bm.user_id, v_band, p_type, left(p_title, 255), concat_ws(' · ', p_body, CASE WHEN p_type = 'quote_accepted' THEN public.bw_also_that_day(p_quote_id, 'en') END), -- 352
         coalesce(p_data, '{}'::jsonb) || jsonb_build_object('quote_id', p_quote_id, 'source', 'quote_link')$n$),
  ('public.bw_trg_quote_notification_text()',
   $w$    WHEN 'message' THEN v_title || ': "' || coalesce(d ->> 'excerpt', '') || '"'
  END;
$w$,
   $n$    WHEN 'message' THEN v_title || ': "' || coalesce(d ->> 'excerpt', '') || '"'
    WHEN 'change_accepted' THEN v_title || coalesce(' · ' || nullif(d ->> 'total', ''), '') -- 352
    WHEN 'change_declined' THEN v_title || coalesce(' · "' || nullif(d ->> 'reason', '') || '"', '')
  END;
  IF nullif(d ->> 'recorded_by', '') IS NOT NULL AND v_kind LIKE 'change\_%' THEN v_body := v_body || ' · ' || public.bw_352_text('recorded_by', v_lang, jsonb_build_object('who', d ->> 'recorded_by')); END IF;
  IF v_kind LIKE 'change\_%' THEN v_head := public.bw_352_text(v_kind, v_lang, jsonb_build_object('name', v_name)); END IF;
  IF v_kind IN ('accepted', 'change_accepted') THEN
    v_body := concat_ws(' · ', v_body, public.bw_also_that_day(nullif(d ->> 'quote_id', '')::uuid, v_lang));
  END IF;
$n$),
  -- 3: the yes recorded by an admin, told to the others
  ('public.bw_trg_quote_accepted_notify()',
   $w$                                 nullif(public.bw_date_hold_details(v_date, v_start, v_end, v_venue, v_city, l.lang), '')) AS details) d;$w$,
   $n$                                 nullif(public.bw_date_hold_details(v_date, v_start, v_end, v_venue, v_city, l.lang), ''),
                                 public.bw_also_that_day(NEW.id, l.lang)) AS details) d; -- 352$n$),
  -- 5: a zero too many
  ('public.bw_quote_deposit_received(uuid,text,numeric,boolean)',
   $w$  v_gig := public.bw_quote_gig_id(p_quote_id);
  IF v_gig IS NULL THEN
    IF NOT v_received THEN$w$,
   $n$  -- 352: twice the total covers a tip and extra hours; a zero too many doesn't fit.
  IF v_received AND EXISTS (SELECT 1 FROM public.quotes q WHERE q.id = p_quote_id AND q.total > 0 AND v_amount > greatest(q.total * 2, q.total + 500)) THEN
    RAISE EXCEPTION '%', public.bw_352_text('too_much', public.bw_invite_role_lang(auth.uid())) USING ERRCODE = 'P0001', HINT = 'BW_PAYMENT_TOO_HIGH';
  END IF;
  v_gig := public.bw_quote_gig_id(p_quote_id);
  IF v_gig IS NULL THEN
    IF NOT v_received THEN$n$),
  -- 1: the client's yes to a new date: it is the client who moved it, not "a bandmate"
  ('public.bw_reask_lineup(uuid,uuid,text,text,date,time without time zone,date,time without time zone)',
   $w$    FOREACH u IN ARRAY v_ids LOOP
      v_lang := public.bw_series_lang(u);
$w$,
   $n$    FOREACH u IN ARRAY v_ids LOOP
      v_lang := public.bw_series_lang(u);
      v_creator := coalesce(public.bw_352_client_moves(v_lang), v_creator); -- 352
$n$),
  ('public.bw_reask_lineup(uuid,uuid,text,text,date,time without time zone,date,time without time zone)',
   $w$    FOREACH u IN ARRAY v_declined LOOP
      v_lang := public.bw_series_lang(u);
$w$,
   $n$    FOREACH u IN ARRAY v_declined LOOP
      v_lang := public.bw_series_lang(u);
      v_creator := coalesce(public.bw_352_client_moves(v_lang), v_creator); -- 352: the ones who had said no
$n$),
  ('public.bw_trg_event_invite_refresh()',
   $w$               'creator', coalesce(v_creator, public.bw_invite_refresh_text('someone', r.lang)),$w$,
   $n$               'creator', coalesce(public.bw_352_client_moves(r.lang), v_creator, public.bw_invite_refresh_text('someone', r.lang)), -- 352$n$)
$l$;

DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_352_lines() LOOP
    IF to_regprocedure(r.fn) IS NULL THEN RAISE EXCEPTION '352 needs 183, 212, 242, 258, 265, 294, 295, 302 and 344 first: no %', r.fn; END IF;
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '352: % is not as 183, 187, 212, 242, 258, 265, 294, 295, 302, 338 or 344 left it', r.fn;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

REVOKE ALL ON FUNCTION public.bw_352_lines() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_also_that_day(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_accepted_by_band(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_change_shown(public.quote_links) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_terms_of(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_change_apply(uuid, jsonb, jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_change_close(uuid, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_change_told(uuid, text, jsonb, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_other_received(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_other_on(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_deposit_in(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_balance_again(jsonb, numeric, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_balance_day_moved(jsonb, date, date, date, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_balance_day(uuid, date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_trg_event_balance_day() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_trg_link_balance_day() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_352_client_moves(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_gig_carry(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_352_title(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_money_in(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_change_ask(uuid, jsonb, jsonb, jsonb, text, jsonb, boolean, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_quote_change_ask(uuid, jsonb, jsonb, jsonb, text, jsonb, boolean, timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_change_settle(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_quote_change_settle(uuid, text, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_change_respond(text, text, text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_quote_change_respond(text, text, text, integer, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_quote_replace(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_quote_replace(uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.bw_trg_quote_money_kept() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_contract_message(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_contract_message(text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_352_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
