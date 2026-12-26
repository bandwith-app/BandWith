// Migration 333 and My songs (326): "Take their changes" brings what the band wrote on the song.
// On the whole real schema. Checks:
//   1. the band's signs, names and colors come with its words; mine written since stay;
//   2. the same sign changed by both: the band's; one the band took off goes, one I took off stays off;
//   3. my own words kept: no sign of the band on them, and they still come the day I take its words;
//   4. "Keep mine": nothing of mine moves;
//   5. the copy of a chart's signs goes with the chart, whoever's it is;
//   6. more than a song can hold: mine as they are, and the song is taken;
//   7. a proposal doesn't carry them, and they are not a change to propose;
//   8. 333's own undo on the real schema: what it was, the links still there.
// Failing first: with 333 as it was in 7c7b6d05f (the column alone) the signs don't come (FAILs).
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node song_band_marks_take.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/333_song_band_marks.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '332' });
await db.exec('GRANT USAGE ON SCHEMA auth, public TO authenticated; GRANT SELECT, INSERT, UPDATE, DELETE ON songs, song_suggestions TO authenticated');
const before = await schemaOf(db);
for (let i = 0; i < 2; i++) await db.exec(readFileSync(MIG, 'utf8')); // twice: same result

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [LEO, PRIYA, VELVET, HARBOR] = [1, 2, 11, 21].map(id);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
const as = async (uid, sql, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: uid, role: 'authenticated' })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return r.rows[0]?.r ?? r.rows;
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message };
  }
};
const flat = (v) => JSON.stringify(v ?? null, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const is = (a, b, msg) => ok(flat(a) === flat(b), `${msg}${flat(a) === flat(b) ? '' : ` (${flat(a)})`}`);
await q(`INSERT INTO auth.users (id, email) VALUES ($1, 'leo@example.com'), ($2, 'priya@example.com')`, [LEO, PRIYA]);
await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, 'Leo', 'leo@example.com'), ($2, 'Priya', 'priya@example.com') ON CONFLICT (id) DO NOTHING`, [LEO, PRIYA]);
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [VELVET, PRIYA]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'member')`, [VELVET, LEO]);

const WORDS = '[G]Harbor lights on the water\nFerry turning home';
const sign = (w, t, line = 'harbor lights on the water', l = 0) => ({ a: `${line}|0|${w}`, w: line.split(' ')[w], l, t });
const HORN = sign(1, 'Stop');
const FERRY = sign(0, 'Build', 'ferry turning home', 1);
await q(`INSERT INTO songs (id, band_id, title, status, key, bpm, lyrics, band_marks) VALUES ($1, $2, 'Harbor Lights', 'ready', 'G', 88, $3, $4)`, [HARBOR, VELVET, WORDS, JSON.stringify({ signs: [HORN, FERRY], names: { bv: 'Theo' } })]);
await as(LEO, 'SELECT bw_bring_songs($1, $2, NULL) AS r', [VELVET, [HARBOR]]);
const link = async () => (await as(LEO, 'SELECT bw_my_song_links() AS r'))[0];
const MINE = (await link()).song_id;
const marks = async (s) => (await one('SELECT band_marks FROM songs WHERE id = $1', [s])).band_marks;
const set = (s, to) => q(`UPDATE songs SET ${Object.keys(to).map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [s, ...Object.values(to).map((v) => (v && typeof v === 'object' ? JSON.stringify(v) : v))]);
const take = async (parts) => { const l = await link(); return as(LEO, 'SELECT bw_take_band_song($1, $2, $3, $4) AS r', [MINE, VELVET, parts, { ...l.base, ...l.song }]); };

// ── 1. With its words ───────────────────────────────────────────────────────
is(await marks(MINE), { signs: [HORN, FERRY], names: { bv: 'Theo' } }, 'brought: the song comes with them');
is((await link()).base.band_marks, { signs: [HORN, FERRY], names: { bv: 'Theo' } }, 'and the link knows what they were');
const WATER = sign(4, 'Soft');
const LIGHTS = sign(0, 'Bass only');
await set(MINE, { band_marks: { signs: [HORN, FERRY, WATER], names: { bv: 'Theo' }, inks: { chords: 'blue' } } });
const NEW = `${WORDS}\nLast one out`;
const LAST = sign(0, 'Drums out', 'last one out', 2);
await set(HARBOR, { lyrics: NEW, band_marks: { signs: [LIGHTS, HORN, LAST], names: { bv: 'Theo', sp: 'Spoken' } } });
const r1 = await take(['words']);
ok(r1.status === 'taken' && r1.song.lyrics === NEW, 'the words are taken');
is(await marks(MINE), { signs: [LIGHTS, HORN, WATER, LAST].sort((a, b) => a.l - b.l || (a.a < b.a ? -1 : 1)), names: { bv: 'Theo', sp: 'Spoken' }, inks: { chords: 'blue' } }, 'the band’s signs come and go as in the band, mine stay');
is(r1.song.band_marks, await marks(MINE), 'the answer has them: the page shows them at once');

// ── 2. Both changed one ─────────────────────────────────────────────────────
const mine2 = await marks(MINE);
await set(MINE, { band_marks: { ...mine2, signs: mine2.signs.filter((x) => x.t !== 'Bass only').map((x) => (x.a === HORN.a ? { ...x, t: 'Mine' } : x)) } });
await set(HARBOR, { key: 'A', band_marks: { signs: [LIGHTS, { ...HORN, t: 'Hold on' }, LAST], names: { bv: 'Theo', sp: 'Spoken' } } });
await take(['key']);
const said = (await marks(MINE)).signs.map((x) => x.t).sort();
is(said, ['Drums out', 'Hold on', 'Soft'], 'the same words, another part taken: the band’s where both changed it, and one I took off stays off');

// ── 3. My own words ─────────────────────────────────────────────────────────
const was3 = await marks(MINE);
await set(MINE, { lyrics: 'My own words now' });
await set(HARBOR, { bpm: 90, lyrics: `${NEW}\nOnce more`, band_marks: { signs: [sign(0, 'Stop', 'once more', 3)] } });
await take(['tempo']);
is(await marks(MINE), was3, 'my words kept: no sign of the band on them');
await set(HARBOR, { bpm: 91, lyrics: `${NEW}\nOnce more tonight`, band_marks: { signs: [sign(0, 'Stop', 'once more tonight', 3)] } });
await take(['words', 'tempo']);
is((await marks(MINE)).signs.map((x) => x.t).sort(), ['Soft', 'Stop'], 'the band’s words taken later: its signs as they are now');

// ── 4. Keep mine ────────────────────────────────────────────────────────────
const was4 = await marks(MINE);
await set(HARBOR, { bpm: 92, band_marks: { signs: [LIGHTS] } });
await take([]);
is(await marks(MINE), was4, 'kept mine: nothing moves');
await set(HARBOR, { bpm: 93 });
await take(['tempo']);
is((await marks(MINE)).signs.map((x) => x.t).sort(), ['Bass only', 'Soft'], 'taken the next time: what the band changed meanwhile comes too');

// ── 5. The chart's own ──────────────────────────────────────────────────────
const chart = (cue) => ({ v: 1, source: 'ireal', title: 'x', sections: [{ label: 'Verse', bars: [{ chords: ['G'], cue }] }] });
const bar = (cue) => [{ s: 'verse', o: 0, b: 0, cue }];
await set(MINE, { chord_chart: chart('Mine'), band_marks: { bars: bar('Mine') } });
await set(HARBOR, { bpm: 94, chord_chart: chart('Stop'), band_marks: { bars: bar('Stop') } });
await take(['tempo']);
is((await marks(MINE)).bars, bar('Mine'), 'my chart kept: its signs too');
await set(HARBOR, { chord_chart: chart('Build'), band_marks: { bars: bar('Build') } });
await take(['chart']);
is((await marks(MINE)).bars, bar('Build'), 'the band’s chart: its signs');

// ── 6. Too much ─────────────────────────────────────────────────────────────
const many = (n, of) => ({ [of]: Object.fromEntries(Array.from({ length: n }, (_, i) => [`C${i}`, 'x32010'.padEnd(20, '0')])) });
const full = { shapes: many(1300, 'x').x };
await set(MINE, { band_marks: full });
await set(HARBOR, { bpm: 95, band_marks: { shapes: Object.fromEntries(Object.entries(full.shapes).map(([k, v]) => [`D${k}`, v])) } });
ok((await take(['tempo'])).status === 'taken', 'too many for one song: it is taken all the same');
is(await marks(MINE), full, 'with mine as they were');

// ── 7. Proposing ────────────────────────────────────────────────────────────
await set(MINE, { band_marks: { signs: [WATER] } });
await set(HARBOR, { band_marks: null });
await take(['words', 'chart', 'key', 'tempo']);
await set(MINE, { band_marks: { signs: [WATER, LIGHTS] } });
const l7 = await link();
const none = await as(LEO, 'SELECT bw_propose_song($1, $2, NULL, $3) AS r', [MINE, VELVET, { ...l7.base, ...l7.song }]);
ok(/Nothing to propose/.test(none.error ?? ''), `only my signs changed: nothing to propose (${JSON.stringify(none)})`);
await set(MINE, { bpm: 120 });
ok((await as(LEO, 'SELECT bw_propose_song($1, $2, NULL, $3) AS r', [MINE, VELVET, { ...l7.base, ...l7.song }])).status === 'pending', 'a tempo is');
const { proposed, original } = await one('SELECT proposed, original FROM song_suggestions WHERE song_id = $1', [HARBOR]);
ok(!('band_marks' in proposed) && !('band_marks' in original), 'the proposal has no signs in it');

// ── 8. Taken off ────────────────────────────────────────────────────────────
const n = (await one('SELECT count(*)::int n FROM song_links')).n;
await db.exec(undoOf(`${REPO}/supabase/migrations/333_song_band_marks.sql`));
const diff = schemaDiff(before, await schemaOf(db));
ok(!diff.length, `undone: the schema is what it was (${diff.slice(0, 8).join('; ') || 'same'})`);
ok((await one(`SELECT count(*)::int n FROM song_links WHERE NOT base ? 'band_marks'`)).n === n && n === 1, 'the links are there, as 326 wrote them');
const l8 = await link();
ok((await as(LEO, 'SELECT bw_take_band_song($1, $2, $3, $4) AS r', [MINE, VELVET, ['tempo'], { ...l8.base, ...l8.song }])).status === 'taken', 'and 326 takes as before');

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
