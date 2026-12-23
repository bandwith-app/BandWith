// Migration 261, part 5 (hub 12-17, found by fix-comms): a band event is in
// its band's currency. events.currency defaults to EUR and the app named a
// currency only for a quote's gig, so a USD band's gigs and rehearsals were
// stored as EUR and their fee notices read "250,00 €".
//
// PGlite with bands and events as they are live (the two columns that
// matter), then 261's trigger function and trigger.
// Failing first: with /dev/null as the migration a USD band's gig is EUR.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node event_band_currency.pglite.mjs <repo> [261-file]
//   node event_band_currency.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/261_audit_1217_logic.sql`;

const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [NY, ROME, NONE, ODD, QUOTE] = [1, 2, 3, 4, 5].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, pricing_currency text DEFAULT 'EUR');
CREATE TABLE public.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, created_by uuid, title text,
  event_type text DEFAULT 'gig', fee numeric DEFAULT 0, currency varchar(3) DEFAULT 'EUR', quote_id uuid);
GRANT SELECT, INSERT, UPDATE ON public.events, public.bands TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated;
INSERT INTO public.bands VALUES ('${NY}', 'The Night Shift', 'USD'), ('${ROME}', 'Gli Amici', 'EUR'), ('${NONE}', 'No currency', NULL), ('${ODD}', 'Odd', ' usd ');
-- A gig a USD band made before the fix: stored in the default.
INSERT INTO public.events (band_id, title, fee) VALUES ('${NY}', 'Old gig', 850);
`);

// 261's part 5: from its header comment to the end of the trigger.
const src = readFileSync(MIG, 'utf8');
const at = src.indexOf('CREATE OR REPLACE FUNCTION public.bw_trg_event_band_currency()');
const part = at >= 0 ? src.slice(at, src.indexOf("NOTIFY pgrst, 'reload schema';", at)) : '';
await db.exec(part);
await db.exec(part);
ok(true, 'the trigger part runs twice');

const made = async (cols, values) =>
  (await db.query(`INSERT INTO public.events (${cols}) VALUES (${values}) RETURNING currency`)).rows[0].currency;

ok((await made('band_id, title, fee', `'${NY}', 'Club night', 250`)) === 'USD', "a USD band's gig with no currency named is in USD");
ok((await made('band_id, title, event_type', `'${NY}', 'Rehearsal', 'rehearsal'`)) === 'USD', 'its rehearsal too');
ok((await made('band_id, title, currency', `'${NY}', 'Old build', 'EUR'`)) === 'USD', "an old build that sends the default by name: the band's");
ok((await made('band_id, title, currency', `'${NY}', 'London date', 'GBP'`)) === 'GBP', 'a currency the app names, other than the default, is kept');
ok((await made('band_id, title, currency, quote_id', `'${NY}', 'Quoted in euro', 'EUR', '${QUOTE}'`)) === 'EUR', "an event made with its quote keeps the quote's");
ok((await made('band_id, title', `'${ROME}', 'Serata'`)) === 'EUR', "a EUR band's gig stays in EUR");
ok((await made('band_id, title', `'${NONE}', 'Gig'`)) === 'EUR', 'a band with no currency on record: the default, as before');
ok((await made('band_id, title', `'${ODD}', 'Gig'`)) === 'USD', "the band's code is read trimmed, in capitals");
ok((await made('created_by, title', `'${id(9)}', 'Personal gig'`)) === 'EUR', 'a personal event (no band) is left alone');

const old = (await db.query(`SELECT currency FROM public.events WHERE title = 'Old gig'`)).rows[0].currency;
ok(old === 'EUR', `no existing row is changed (${old})`);
await db.exec(`UPDATE public.events SET fee = 900 WHERE title = 'Old gig'`);
ok((await db.query(`SELECT currency FROM public.events WHERE title = 'Old gig'`)).rows[0].currency === 'EUR', 'nor on an update: insert only');
const def = (await db.query(`SELECT column_default d FROM information_schema.columns WHERE table_name = 'events' AND column_name = 'currency'`)).rows[0].d;
ok(/EUR/.test(def), `the column's default is untouched (${def})`);
const call = (await db.query(`SELECT has_function_privilege('authenticated', p.oid, 'EXECUTE') a, has_function_privilege('anon', p.oid, 'EXECUTE') n
                                FROM pg_proc p WHERE p.proname = 'bw_trg_event_band_currency'`).catch(() => ({ rows: [] }))).rows[0];
ok(!!call && call.a === false && call.n === false, `the trigger function is not callable by the API roles (${JSON.stringify(call ?? null)})`);
// As a member: the insert passes through the trigger without a grant on bands' other rows.
await db.exec(`SET ROLE authenticated;`);
const asMember = await made('band_id, title', `'${NY}', 'By a member'`).catch((e) => e.message);
await db.exec(`RESET ROLE;`);
ok(asMember === 'USD', `it works for the API role that inserts (${asMember})`);

// A new band (Dec 22): the app writes only its currency in pricing_settings; 077's trigger,
// already live, puts it on the band as it is made, and its first gig has it.
await db.exec(`ALTER TABLE public.bands ADD COLUMN pricing_settings jsonb;`);
const m077 = readFileSync(`${REPO}/supabase/migrations/077_band_private_rpc.sql`, 'utf8');
await db.exec(m077.slice(m077.indexOf('CREATE OR REPLACE FUNCTION public.bw_sync_band_currency()'), m077.indexOf('UPDATE public.bands')));
const [NEW, OLD_APP] = [6, 7].map(id);
const born = async (cols, values) => (await db.query(`INSERT INTO public.bands (${cols}) VALUES (${values}) RETURNING pricing_currency c`)).rows[0].c;
ok((await born('id, name, pricing_settings', `'${NEW}', 'Nina Ortiz Live', '{"currency":"USD"}'`)) === 'USD', 'a band made in dollars is in dollars from its first moment');
ok((await made('band_id, title', `'${NEW}', 'First gig'`)) === 'USD', 'and so is its first gig');
ok((await born('id, name', `'${OLD_APP}', 'Made by an older app'`)) === 'EUR', "an older app that names no currency: the column's default, as before");

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
