// Migration 330 (Repertoire 2.0, block 6): a song's key in one setlist only.
// On top of 188 (the setlist saved in one transaction) and 235's stale trigger,
// with stand-ins for the tables the subs' pages read.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node setlist_song_key.pglite.mjs <repo> [330-file]
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const file = (f) => readFileSync(`${REPO}/supabase/migrations/${f}`, 'utf8');
const MIG = process.argv[3] ? readFileSync(process.argv[3], 'utf8') : file('330_setlist_song_key.sql');
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MEMBER, STRANGER] = [1, 3, 4, 5].map(id);
const [SL, SL2] = [10, 11].map(id);
const [S1, S2, S3] = [21, 22, 23].map(id);
const [R1, R2, R3, R4] = [31, 32, 33, 34].map(id);
const [GIG, REH] = [41, 42].map(id);
const TOKEN = 'a'.repeat(64);
const TOKEN2 = 'b'.repeat(64);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth; CREATE SCHEMA storage;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.songs (id uuid PRIMARY KEY, band_id uuid, title text, artist text, key text, bpm int);
CREATE TABLE public.setlists (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid NOT NULL, name varchar(255) NOT NULL,
  song_count int DEFAULT 0, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE public.setlist_songs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  setlist_id uuid NOT NULL REFERENCES public.setlists(id) ON DELETE CASCADE,
  song_id uuid NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  position int NOT NULL, set_number int DEFAULT 1, notes text, created_at timestamptz DEFAULT now(), vocal_parts jsonb, start_cue jsonb);
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $f$
  SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin'); $f$;
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $f$
  SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p_band_id AND user_id = p_user_id); $f$;
ALTER TABLE public.setlists ENABLE ROW LEVEL SECURITY;
CREATE POLICY setlists_select ON public.setlists FOR SELECT TO authenticated USING (public.bw_is_band_member(band_id));
-- 074's rules, as they are.
${(() => { const s = file('074_setlists_templates_admin_only.sql'); return `ALTER TABLE public.setlist_songs ENABLE ROW LEVEL SECURITY;\n${[...s.matchAll(/CREATE POLICY setlist_songs_\w+ ON public\.setlist_songs[\s\S]*?;\n/g)].map((m) => m[0]).join('\n')}`; })()}
GRANT SELECT, INSERT, UPDATE, DELETE ON public.setlists, public.setlist_songs TO authenticated;
GRANT SELECT ON public.songs, public.band_members TO authenticated;

-- What the subs' pages read.
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, event_type text, status text, title text, notes text, event_date date, date date,
  setlist_id uuid, for_event_id uuid, is_recurring boolean, recurrence_rule jsonb);
CREATE TABLE public.deputy_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), token text, status text, closed_reason text, event_id uuid, band_id uuid);
CREATE FUNCTION public.bw_deputy_request_view(t text) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('status', status, 'closed', false) FROM public.deputy_requests WHERE token = t $$;
CREATE FUNCTION public.bw_event_deputy_hidden(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION public.bw_sub_email_today(uuid) RETURNS date LANGUAGE sql STABLE AS $$ SELECT current_date $$;
CREATE FUNCTION public.bw_event_next_day(date, boolean, jsonb, date) RETURNS date LANGUAGE sql AS $$ SELECT $1 $$;

-- 235's function, stood in for by a list of what it was told.
CREATE TABLE public.stale (setlist_id uuid);
CREATE FUNCTION public.bw_trg_live_pack_stale_setlist_songs() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN INSERT INTO public.stale VALUES (NEW.setlist_id); RETURN NULL; END $$;

INSERT INTO band_members VALUES ('${BAND}','${ADMIN}','admin'), ('${BAND}','${MEMBER}','member');
INSERT INTO songs VALUES ('${S1}','${BAND}','Harbor Lights','Nora Whitfield','C',96), ('${S2}','${BAND}','Paper Boats',NULL,'G',104), ('${S3}','${BAND}','Night Ferry',NULL,NULL,NULL);
INSERT INTO setlists (id, band_id, name, song_count) VALUES ('${SL}','${BAND}','Rooftop set',3), ('${SL2}','${BAND}','Weekly rehearsal',1);
INSERT INTO setlist_songs (id, setlist_id, song_id, position, set_number, notes) VALUES
  ('${R1}','${SL}','${S1}',1,1,'segue'), ('${R2}','${SL}','${S2}',2,1,NULL), ('${R3}','${SL}','${S3}',3,1,NULL), ('${R4}','${SL2}','${S1}',1,1,NULL);
INSERT INTO events (id, band_id, event_type, status, title, event_date, setlist_id) VALUES
  ('${GIG}','${BAND}','gig','confirmed','Rooftop Session',current_date + 3,'${SL}'), ('${REH}','${BAND}','rehearsal','confirmed','Weekly rehearsal',current_date + 2,'${SL}');
INSERT INTO deputy_requests (token, status, event_id, band_id) VALUES ('${TOKEN}','available','${GIG}','${BAND}'), ('${TOKEN2}','available','${REH}','${BAND}');
`);
await db.exec(file('188_setlist_save_transaction.sql'));

// Before 202 and the rest: refused, nothing half done.
const early = await db.exec(MIG).then(() => 'ran', (e) => e.message);
await db.exec('ROLLBACK').catch(() => {});
ok(/330 needs/.test(early), `330 before 202, 235 and 291 is refused (${early.slice(0, 60)})`);
await db.exec(`ALTER TABLE public.setlist_songs ADD COLUMN arrangement jsonb;`);
// The live bodies of the subs' two pages: 330 changes their key line only.
const fn = (f, name) => file(f).match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\(p_token text\\)[\\s\\S]*?\\n\\$\\$;`))[0];
await db.exec(fn('291_rehearsal_subs.sql', 'bw_deputy_request_rehearsal'));
const without298 = await db.exec(MIG).then(() => 'ran', (e) => e.message);
await db.exec('ROLLBACK').catch(() => {});
ok(/bw_deputy_request_extras/.test(without298), `and without 298's page too (${without298.slice(0, 60)})`);
await db.exec(fn('298_every_change_told_once.sql', 'bw_deputy_request_extras'));
const before = JSON.stringify((await db.query('SELECT id, song_id, position, notes FROM setlist_songs ORDER BY id')).rows);
// 235's trigger as it is today, for the undo to bring back.
await db.exec(file('235_live_pack_stale.sql').match(/CREATE TRIGGER bw_live_pack_stale_setlist_songs_upd[\s\S]*?;\n/)[0]);
const schemaBefore = await schemaOf(db);
await db.exec(MIG);
await db.exec(MIG); // twice: safe to run again
ok(before === JSON.stringify((await db.query('SELECT id, song_id, position, notes FROM setlist_songs ORDER BY id')).rows), 'no row is changed by it');
ok((await db.query('SELECT count(*)::int n FROM setlist_songs WHERE key IS NOT NULL')).rows[0].n === 0, 'every song starts in its own key');

const as = async (who, sql, p) => {
  await db.exec(`BEGIN; SET LOCAL ROLE ${who ? 'authenticated' : 'anon'}; SELECT set_config('request.jwt.claims', '${who ? JSON.stringify({ sub: who, role: 'authenticated' }) : ''}', true);`);
  try {
    const r = await db.query(sql, p);
    await db.exec('COMMIT');
    return r.rows;
  } catch (e) {
    await db.exec('ROLLBACK');
    return e.code ?? e.message;
  }
};
const key = async (row) => (await db.query('SELECT key FROM setlist_songs WHERE id = $1', [row])).rows[0]?.key;
const setKey = (who, row, k) => as(who, 'UPDATE setlist_songs SET key = $2 WHERE id = $1 RETURNING id', [row, k]);

// Who.
ok((await setKey(ADMIN, R1, 'D')).length === 1 && (await key(R1)) === 'D', 'an admin changes it');
ok((await setKey(MEMBER, R1, 'E')).length === 0 && (await key(R1)) === 'D', 'a member can’t');
ok((await as(MEMBER, 'SELECT key FROM setlist_songs WHERE id = $1', [R1]))[0]?.key === 'D', 'a member reads it');
ok((await as(STRANGER, 'SELECT key FROM setlist_songs')).length === 0, 'someone outside the band doesn’t');
ok((await db.query('SELECT key FROM songs WHERE id = $1', [S1])).rows[0].key === 'C' && (await key(R4)) === null, 'the song and the other setlist stay as they were');
ok((await db.query('SELECT count(*)::int n FROM stale WHERE setlist_id = $1', [SL])).rows[0].n === 1, 'the copies already on the phones are not ready any more');
for (const k of ['F#m', 'Bb', 'E♭ maj', 'C-']) ok((await setKey(ADMIN, R2, k)).length === 1, `"${k}" is a key`);
for (const k of ['', 'H', 'high', 'C'.repeat(21)]) ok((await setKey(ADMIN, R2, k)) === '23514', `"${k.slice(0, 5)}" isn’t`);
await setKey(ADMIN, R2, null);

// An app that doesn't know it saves the setlist: a new order and name (188), Stage's upsert of its rows.
const save = (songs, name = null) => as(ADMIN, 'SELECT public.bw_save_setlist_songs($1, $2, $3) AS r', [SL, JSON.stringify(songs), name]);
await save([{ song_id: S2 }, { song_id: S3 }, { song_id: S1 }], 'Rooftop set, late');
ok((await key(R1)) === 'D', 'an older app’s new order and name keep it');
await as(ADMIN, `INSERT INTO setlist_songs (id, setlist_id, song_id, position, set_number) VALUES ($1,$2,$3,9,1) ON CONFLICT (id) DO UPDATE SET position = EXCLUDED.position RETURNING id`, [R1, SL, S1]);
ok((await key(R1)) === 'D', 'and an order saved from an older Live');
await db.exec(`UPDATE songs SET key = 'A' WHERE id = '${S1}'`);
ok((await key(R1)) === 'D', 'the song’s own key changes: the setlist stays in D');
await db.exec(`UPDATE songs SET key = 'C' WHERE id = '${S1}'`);

// The subs' pages.
const extras = (await db.query('SELECT public.bw_deputy_request_extras($1) AS r', [TOKEN])).rows[0].r;
const of = (list, title) => list.find((s) => s.title === title)?.key;
ok(of(extras.setlist, 'Harbor Lights') === 'D' && of(extras.setlist, 'Paper Boats') === 'G' && of(extras.setlist, 'Night Ferry') === null, 'a sub’s gig page: tonight’s key, the song’s where it has none of its own');
const reh = (await db.query('SELECT public.bw_deputy_request_rehearsal($1) AS r', [TOKEN2])).rows[0].r;
ok(of(reh.songs, 'Harbor Lights') === 'D' && of(reh.songs, 'Paper Boats') === 'G', 'and a rehearsal’s');

// Taken out and put back: the song's own again.
await save([{ song_id: S2 }]);
await save([{ song_id: S2 }, { song_id: S1 }]);
ok((await db.query('SELECT key FROM setlist_songs WHERE setlist_id = $1 AND song_id = $2', [SL, S1])).rows[0].key === null, 'a song taken out takes its key with it');

// The undo in its header, run as the owners would, with keys chosen: the schema as it was, songs and order untouched.
await setKey(ADMIN, R4, 'E');
const rows = async () => JSON.stringify((await db.query('SELECT id, song_id, position, notes FROM setlist_songs ORDER BY id')).rows);
const kept = await rows();
const undo = undoOf(process.argv[3] ?? `${REPO}/supabase/migrations/330_setlist_song_key.sql`);
for (const time of ['', ', and twice']) {
  const said = await db.exec(undo).then(() => null, (e) => e.message);
  if (said) await db.exec('ROLLBACK');
  ok(!said, `the undo runs${time}${said ? `: ${said}` : ''}`);
}
const left = schemaDiff(schemaBefore, await schemaOf(db));
ok(!left.length, `after it the schema is what it was${left.length ? `: ${left.join('; ')}` : ''}`);
ok((await rows()) === kept, 'the setlists keep their songs and order');
const back = (await db.query('SELECT public.bw_deputy_request_extras($1) AS r', [TOKEN])).rows[0].r;
ok(of(back.setlist, 'Harbor Lights') === 'C', 'a sub reads the song’s own key again');
await db.exec(MIG);
ok((await setKey(ADMIN, R4, 'E')).length === 1, 'and 330 can go on again');

console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
