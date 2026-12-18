// Migration 262 (Codex audit 12-17, 01-db-fns #7): 254's payout notices
// ("Mike te ha enviado $200" to the member, "Marta ha recibido $200" to the admin
// who sent it) keep their own words for a reader of another language. Before
// 262, 090's trigger handed them to 195's translator, which reads new_fee /
// old_fee and transaction_id that 254 doesn't send: "Tu caché ha cambiado …
// 0,00 € (antes 0,00 €)" and the lineup's "La banda ha registrado un pago".
//
// PGlite with member_pay_handover's tables and guards, prod's translation stack
// (088 bw_i18n_short_date, 089 texts, 195's trigger function, 090's trigger),
// 254, then 262. The other server notices are still translated.
// Failing first: with /dev/null as the migration the payout notices are rewritten.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node payout_notices_untranslated.pglite.mjs <repo> [262-file]
//   node payout_notices_untranslated.pglite.mjs <repo> /dev/null    # before: FAILs expected
//
// Then 264's trigger (Codex delta 12-17 M2): a residency summary (250's
// bw_series_notify: server 'true', series_summary 'true', already in the
// reader's language) keeps its words; the rest as 262. With /dev/null as the
// 264 file (fourth argument) that check fails.
//
// Then 263 (#701, the residency audit) and 264 in their apply order (hub,
// 12-17: the residency review saw the translator rewrite a Spanish "end
// early" notice): 263's own bw_series_notify and texts (its file from the
// checkout, else from origin/fix/residency-audit-1217, BW_263 for another
// copy; skipped when none is found), 250's helpers, then 264's trigger. The
// notice keeps 263's Spanish words; with /dev/null as the 264 file it fails.
// Hub 12-18: then every notice 263 writes (fee, cancellation, end early, off
// the lineup, time, answer, invite) in Spanish and Italian, each compared with
// the same notice written with the translator off.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/262_payout_notices_untranslated.sql`;
const F264 = process.argv[4] ?? `${REPO}/supabase/migrations/264_quotes_privacy_audit_1217.sql`;
const migration = (n) => readFileSync(`${REPO}/supabase/migrations/${n}`, 'utf8');
/** One function's definition as its migration writes it ($$ or $function$ bodies). */
const fnFrom = (file, name) => {
  const src = migration(file);
  const start = src.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (start < 0) throw new Error(`${name} not in ${file}`);
  const tag = src.slice(start, start + 600).includes('$function$') ? '$function$;' : '\n$$;';
  const end = src.indexOf(tag, start);
  return src.slice(start, end + tag.length);
};

const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, MIKE, MARTA, JONAH, WEDDING, AHEAD, OUTSIDER, OTHER_BAND, STRANGER] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role' $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
GRANT EXECUTE ON FUNCTION auth.role() TO authenticated, anon;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, preferred_language text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, pricing_currency text);
CREATE TABLE public.band_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, user_id uuid, role text DEFAULT 'member',
  is_active boolean DEFAULT true, default_fee numeric, fee_percentage numeric);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, created_by uuid, title text, event_type text, status text,
  event_date date, fee numeric, date date, start_time time, currency text);
CREATE TABLE public.transactions (id uuid PRIMARY KEY, title text);
CREATE TABLE public.event_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE, user_id uuid NOT NULL,
  status text DEFAULT 'pending', fee numeric(10,2), paid_at timestamptz, paid_method text, paid_on date, paid_note text, UNIQUE (event_id, user_id));
CREATE TABLE public.payout_receipts (event_id uuid NOT NULL, user_id uuid NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
  confirmed_by uuid, amount numeric(10,2), PRIMARY KEY (event_id, user_id),
  FOREIGN KEY (event_id, user_id) REFERENCES public.event_members (event_id, user_id) ON DELETE CASCADE);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title varchar(255),
  body text, data jsonb DEFAULT '{}', read boolean DEFAULT false, created_at timestamptz DEFAULT now());
CREATE TABLE public.platform_switches (key text PRIMARY KEY, enabled boolean);
CREATE TABLE public.plan_limits (plan text, key text, value integer);
INSERT INTO public.platform_switches VALUES ('plans_enforced', true);
INSERT INTO public.plan_limits VALUES ('free', 'admins', 1);
CREATE FUNCTION public.bw_band_effective_plan(p_band_id uuid, p_at timestamptz) RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'free' $$;
-- Supabase's default grants.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
-- As on Supabase: what a migration creates is granted to the API roles unless it revokes it.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated;
REVOKE ALL ON public.payout_receipts FROM authenticated;

CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND (
    (e.band_id IS NOT NULL AND public.bw_is_band_admin(e.band_id, p_user_id)) OR (e.band_id IS NULL AND e.created_by = p_user_id))); $f$;
-- A payout marked as the app does it (221's bw_pay_member, trimmed to the update).
CREATE FUNCTION public.bw_pay_member(p_event_id uuid, p_user_id uuid, p_method text DEFAULT NULL) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT public.bw_can_manage_event(p_event_id) THEN RAISE EXCEPTION 'Only band admins can mark payouts' USING ERRCODE = '42501'; END IF;
  UPDATE event_members em SET paid_at = coalesce(em.paid_at, now()), paid_method = p_method WHERE em.event_id = p_event_id AND em.user_id = p_user_id;
END; $f$;
CREATE FUNCTION public.bw_unpay_member(p_event_id uuid, p_user_id uuid) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN UPDATE event_members em SET paid_at = NULL WHERE em.event_id = p_event_id AND em.user_id = p_user_id; END; $f$;
CREATE FUNCTION public.bw_confirm_payout_received(p_event_id uuid) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  INSERT INTO payout_receipts (event_id, user_id, received_at, confirmed_by, amount)
  SELECT em.event_id, em.user_id, now(), auth.uid(), em.fee FROM event_members em
   WHERE em.event_id = p_event_id AND em.user_id = auth.uid() AND em.paid_at IS NOT NULL
  ON CONFLICT DO NOTHING;
END; $f$;
GRANT EXECUTE ON FUNCTION public.bw_pay_member(uuid, uuid, text), public.bw_unpay_member(uuid, uuid), public.bw_confirm_payout_received(uuid) TO authenticated;
`);
// The live guards on band_members: 071 (only admins change roles), 113 (last
// admin, deferred), 161 (plan guard on admins).
await db.exec(fnFrom('071_member_permissions.sql', 'bw_guard_band_member_update'));
await db.exec(`CREATE TRIGGER bw_guard_band_member_update BEFORE UPDATE ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_guard_band_member_update();`);
await db.exec(fnFrom('113_band_members_last_admin_and_instrument.sql', 'bw_guard_last_admin'));
await db.exec(`CREATE CONSTRAINT TRIGGER bw_guard_last_admin AFTER UPDATE OR DELETE ON public.band_members
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.bw_guard_last_admin();`);
await db.exec(fnFrom('161_plan_guards.sql', 'bw_plan_count').replace(/WHEN 'quotes_sent_month'[\s\S]*?WHEN 'admins'/, "WHEN 'admins'").replace(/WHEN 'custom_templates'[\s\S]*?ELSE 0/, 'ELSE 0'));
await db.exec(fnFrom('161_plan_guards.sql', 'bw_plan_guard'));
await db.exec(fnFrom('161_plan_guards.sql', 'bw_trg_plan_admins'));
await db.exec(`CREATE TRIGGER bw_plan_admins BEFORE INSERT OR UPDATE OF role, is_active, band_id ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_plan_admins();`);

await db.exec(`
INSERT INTO auth.users VALUES ('${MIKE}'), ('${MARTA}'), ('${JONAH}'), ('${OUTSIDER}'), ('${STRANGER}');
INSERT INTO public.profiles VALUES ('${MIKE}', 'Mike Rivera', 'en'), ('${MARTA}', 'Marta Lopez', 'es'), ('${JONAH}', 'Jonah Park', 'en'),
  ('${OUTSIDER}', 'Olivia Out', 'en');
INSERT INTO public.bands VALUES ('${BAND}', 'Velvet Static', 'USD'), ('${OTHER_BAND}', 'Other', 'EUR');
INSERT INTO public.band_members (band_id, user_id, role) VALUES
  ('${BAND}', '${MIKE}', 'admin'), ('${BAND}', '${MARTA}', 'member'), ('${BAND}', '${JONAH}', 'member'),
  ('${OTHER_BAND}', '${OUTSIDER}', 'admin');
INSERT INTO public.events VALUES
  ('${WEDDING}', '${BAND}', '${MIKE}', 'Hoboken wedding', 'gig', 'confirmed', '2026-12-06', 2400),
  ('${AHEAD}', '${BAND}', '${MIKE}', 'New Year''s Eve', 'gig', 'confirmed', '2099-12-31', 3000);
INSERT INTO public.event_members (event_id, user_id, status, fee) VALUES
  ('${WEDDING}', '${MIKE}', 'confirmed', 300), ('${WEDDING}', '${MARTA}', 'confirmed', 200), ('${WEDDING}', '${JONAH}', 'confirmed', 250),
  ('${AHEAD}', '${MARTA}', 'confirmed', 200);
`);

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${user}","role":"authenticated"}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('RESET ROLE;'); }
};
const tryAs = async (user, q, params = []) => { try { return await as(user, q, params); } catch (e) { return { rows: [], error: e.message, code: e.code }; } };
const notes = async (user) => (await db.query(`SELECT type, title, body, data FROM public.notifications WHERE user_id = $1 ORDER BY created_at, title`, [user])).rows;




// The translation stack as prod has it: 088's date, 089's texts, 195's trigger function, 090's trigger.
await db.exec(fnFrom('088_deputy_push_i18n.sql', 'bw_i18n_short_date'));
for (const f of ['bw_deputy_text', 'bw_i18n_amount', 'bw_server_text']) await db.exec(fnFrom('089_server_notifications_i18n.sql', f));
await db.exec(fnFrom('195_rehearsal_poll_privacy_publish.sql', 'bw_trg_server_notification_text'));
await db.exec(`CREATE TRIGGER bw_notifications_server_text BEFORE INSERT ON public.notifications FOR EACH ROW
  WHEN ((NEW.type IN ('event_cancelled', 'event_confirmed', 'event_update', 'member_joined', 'member_left',
                      'fee_changed', 'payment_received', 'setlist_updated') AND NEW.data ->> 'server' = 'true')
        OR NEW.type = 'invite_received')
  EXECUTE FUNCTION public.bw_trg_server_notification_text();`);
await db.exec(migration('254_member_pay_and_admin_handover.sql'));
await db.exec(readFileSync(MIG, 'utf8'));
// Both of them read Spanish.
await db.exec(`UPDATE public.profiles SET preferred_language = 'es' WHERE id = '${MIKE}'`);

await tryAs(MIKE, 'SELECT public.bw_pay_member($1, $2, $3)', [WEDDING, MARTA, 'zelle']);
const marta = await notes(MARTA);
ok(marta.length === 1 && marta[0].data?.kind === 'payout_sent', 'the member gets one payout notice');
ok(marta[0]?.title === 'Mike te ha enviado $200', `its title is 254's, not "your fee changed": "${marta[0]?.title}"`);
ok(/Hoboken wedding · Zelle/.test(marta[0]?.body ?? '') && !/0,00/.test(marta[0]?.body ?? ''), `its body names the gig and the method, no 0,00: "${marta[0]?.body}"`);

await tryAs(MARTA, 'SELECT public.bw_confirm_payout_received($1)', [WEDDING]);
const got = (await notes(MIKE)).filter((n) => n.type === 'payment_received');
ok(got.length === 1 && got[0].data?.kind === 'payout_received', 'the admin who sent it gets one "received"');
ok(got[0]?.title === 'Marta ha recibido $200', `its title is 254's: "${got[0]?.title}"`);
ok(!/La banda ha registrado un pago/.test(got[0]?.body ?? ''), `not the lineup's "the band recorded a payment": "${got[0]?.body}"`);

// The rest of the server notices are still translated: a fee change (new_fee / old_fee).
await db.exec(`INSERT INTO public.notifications (user_id, band_id, type, title, body, data) VALUES
  ('${MARTA}', '${BAND}', 'fee_changed', 'Your fee changed', 'x', '{"server": true, "event_id": "${WEDDING}", "new_fee": 250, "old_fee": 200}')`);
const fee = (await notes(MARTA)).find((n) => n.data?.new_fee === 250);
ok(fee?.title === 'Tu caché ha cambiado' && /250/.test(fee?.body ?? '') && /200/.test(fee?.body ?? ''), `a fee change is still translated: "${fee?.title}" / "${fee?.body}"`);
// And the lineup's payment (no kind, no transaction) too.
await db.exec(`INSERT INTO public.notifications (user_id, band_id, type, title, body, data) VALUES
  ('${MARTA}', '${BAND}', 'payment_received', 'The client paid', 'x', '{"server": true, "event_id": "${WEDDING}"}')`);
const lineup = (await notes(MARTA)).find((n) => n.type === 'payment_received');
ok(lineup?.title === 'Pago recibido', `the lineup's payment is still translated: "${lineup?.title}"`);

// ── 264 (M2): a residency summary keeps its own words ──
{
  const src = readFileSync(F264, 'utf8');
  const at = src.indexOf('DROP TRIGGER IF EXISTS bw_notifications_server_text');
  if (at >= 0) await db.exec(src.slice(at, src.indexOf('EXECUTE FUNCTION public.bw_trg_server_notification_text();', at) + 58));
  const series = (type, title) => db.exec(`INSERT INTO public.notifications (user_id, band_id, type, title, body, data) VALUES
    ('${MARTA}', '${BAND}', '${type}', '${title}', 'Del 8 ene. al 12 feb.', '{"server": "true", "series_summary": "true", "series_id": "s-1"}')`);
  await series('fee_changed', 'Tu caché para 6 noches: 150 $');
  await series('event_cancelled', 'La residencia termina antes: 3 noches canceladas');
  const rows = (await notes(MARTA)).filter((n) => n.data?.series_summary === 'true');
  ok(rows.length === 2 && rows.some((n) => n.title === 'Tu caché para 6 noches: 150 $') && rows.some((n) => n.title === 'La residencia termina antes: 3 noches canceladas')
     && rows.every((n) => n.body === 'Del 8 ene. al 12 feb.'),
    `264: residency summaries keep their words (${rows.map((n) => `"${n.title}" / "${n.body}"`).join(', ')})`);
  await db.exec(`INSERT INTO public.notifications (user_id, band_id, type, title, body, data) VALUES
    ('${MARTA}', '${BAND}', 'fee_changed', 'Your fee changed', 'x', '{"server": true, "event_id": "${WEDDING}", "new_fee": 300, "old_fee": 250}')`);
  const fee2 = (await notes(MARTA)).find((n) => n.data?.new_fee === 300);
  ok(fee2?.title === 'Tu caché ha cambiado', `264: a one-gig fee change is still translated: "${fee2?.title}"`);
  const trig = (await db.query(`SELECT pg_get_triggerdef(tg.oid) AS d FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_server_text'`)).rows;
  ok(trig.length === 1 && /payout_received/.test(trig[0].d), '264: one trigger, 262\'s payout kinds still left out');
}

// ── 263 then 264: 263's "end early" notice to a Spanish reader keeps its words ──
{
  const local = `${REPO}/supabase/migrations/263_residency_audit_1217.sql`;
  let src263 = null;
  try {
    src263 = process.env.BW_263 ? readFileSync(process.env.BW_263, 'utf8')
      : existsSync(local) ? readFileSync(local, 'utf8')
      : execFileSync('git', ['-C', REPO, 'show', 'origin/fix/residency-audit-1217:supabase/migrations/263_residency_audit_1217.sql'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch { src263 = null; }
  if (!src263) console.log('SKIP 263 then 264: no 263 file (checkout, origin/fix/residency-audit-1217 or BW_263)');
  else {
    const fnIn = (src, name) => {
      const start = src.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
      if (start < 0) throw new Error(`${name} not found`);
      const end = src.indexOf('\n$f$;', start);
      return src.slice(start, end + 5);
    };
    // The notice columns 263's insert names (prod has them).
    await db.exec(`ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS priority text, ADD COLUMN IF NOT EXISTS primary_action text,
      ADD COLUMN IF NOT EXISTS secondary_action text, ADD COLUMN IF NOT EXISTS reference_id uuid, ADD COLUMN IF NOT EXISTS reference_type text,
      ADD COLUMN IF NOT EXISTS read boolean DEFAULT false`);
    const f250 = migration('250_gig_residency.sql');
    for (const f of ['bw_series_lang', 'bw_series_date', 'bw_series_text']) await db.exec(fnIn(f250, f));
    for (const f of ['bw_series_text_263', 'bw_series_notify']) await db.exec(fnIn(src263, f));
    // 264 after 263 (the apply order): its trigger again.
    const src = readFileSync(F264, 'utf8');
    const at = src.indexOf('DROP TRIGGER IF EXISTS bw_notifications_server_text');
    if (at >= 0) await db.exec(src.slice(at, src.indexOf('EXECUTE FUNCTION public.bw_trg_server_notification_text();', at) + 58));
    await db.exec(`UPDATE public.profiles SET preferred_language = 'es' WHERE id = '${MARTA}'`);
    const args = { title: 'Jueves de jazz', when_date: '2027-01-14', n: 3, date_list: ['2027-01-07', '2027-01-14'] };
    await db.query(`SELECT public.bw_series_notify($1, $2, 'event_cancelled', 'end.title', 'end.body_kept', $3::jsonb, $4::jsonb, NULL)`,
      [MARTA, BAND, JSON.stringify(args), JSON.stringify({ kind: 'residency_end', series_id: 's-2' })]);
    const end = (await notes(MARTA)).find((n) => n.data?.kind === 'residency_end');
    const title = (await db.query(`SELECT public.bw_series_text('end.title', 'es', $1::jsonb) t`, [JSON.stringify(args)])).rows[0].t;
    ok(!!end && end.title === title.slice(0, 250) && /^Las 3 noches después de .+ quedan canceladas\. Siguen en pie: .+\.$/.test(end.body ?? ''),
      `263 then 264: the Spanish "end early" notice keeps 263's words ("${end?.title}" / "${end?.body}")`);

    // Hub 12-18 (#701 Codex finding 3): every notice 263 writes, in Spanish and Italian, is stored exactly as
    // 263's bw_series_notify writes it with the translator off: the fee change ($, not € "antes 0,00"), the
    // cancellation and "end early" (the residency's name kept), off the lineup, the new time, an answer, the invite.
    const S = 'Jueves de jazz';
    const cases = [
      ['fee', 'fee_changed', 'fee.title', 'fee.body', { title: S, n: 6, fee_amount: 225, currency: 'USD' }, { kind: 'residency_fee', new_fee: 225 }, false],
      ['cancel', 'event_cancelled', 'end.title', 'end.body', { title: S, when_date: '2027-01-14', n: 3, date_list: [] }, { kind: 'residency_end' }, false],
      ['end_kept', 'event_cancelled', 'end.title', 'end.body_kept', { title: S, when_date: '2027-01-14', n: 3, date_list: ['2027-01-07'] }, { kind: 'residency_end' }, false],
      ['off', 'event_update', 'off.title', 'off.body_range_kept', { title: S, n: 2, from_date: '2027-01-21', to_date: '2027-01-28',
        date_list: ['2027-02-04 21:00 · Blue Note'], removed_list: ['2027-01-21', '2027-01-28'] }, { kind: 'residency_off' }, false],
      ['time', 'event_update', 'time.title', 'time.body', { title: S, n: 4, time: '21:30' }, { kind: 'residency_update' }, false],
      ['answer', 'event_update', 'answer.title', 'answer.all', { name: 'Mike', title: S, in: 6, n: 6, date_list: [], from_date: '2027-01-07', to_date: '2027-02-11' },
        { kind: 'residency_answer' }, false],
      ['invite', 'event_invite', 'invite.title', 'invite.body', { title: S, creator: 'Mike', n: 6, venue: 'Blue Note', from_date: '2027-01-07', to_date: '2027-02-11',
        fee_line_amount: 150, currency: 'USD' }, { residency: true, nights: 6, member_fee: 150, requires_rsvp: true }, true],
    ];
    const notify = (c, lang, ref) => db.query(`SELECT public.bw_series_notify($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, NULL, $8)`,
      [MARTA, BAND, c[1], c[2], c[3], JSON.stringify(c[4]), JSON.stringify({ ...c[5], series_id: `m2-${c[0]}-${lang}-${ref ? 'ref' : 'live'}` }), c[6]]);
    const stored = async (c, lang, ref) => (await notes(MARTA)).find((x) => x.data?.series_id === `m2-${c[0]}-${lang}-${ref ? 'ref' : 'live'}`);
    for (const lang of ['es', 'it']) {
      await db.exec(`UPDATE public.profiles SET preferred_language = '${lang}' WHERE id = '${MARTA}'`);
      for (const c of cases) await notify(c, lang, false);
      await db.exec(`ALTER TABLE public.notifications DISABLE TRIGGER bw_notifications_server_text`);
      for (const c of cases) await notify(c, lang, true);
      await db.exec(`ALTER TABLE public.notifications ENABLE TRIGGER bw_notifications_server_text`);
      for (const c of cases) {
        const live = await stored(c, lang, false);
        const ref = await stored(c, lang, true);
        const extra = c[0] === 'fee' ? /\$/.test(live?.title + live?.body) && !/€|antes|prima/.test(live?.body ?? '')
          : ['cancel', 'end_kept'].includes(c[0]) ? (live?.title ?? '').includes(S) : true;
        ok(!!live && !!ref && live.title === ref.title && live.body === ref.body && extra,
          `263 then 264 (${lang}, ${c[0]}): stored as 263 wrote it ("${live?.title}" / "${live?.body}")`);
      }
    }
  }
}

console.log(fails ? `${fails} FAIL` : 'ALL OK');
process.exit(fails ? 1 : 0);
