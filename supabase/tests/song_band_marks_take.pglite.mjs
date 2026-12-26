// Migration 333 and My songs (326): "Take their changes" and what the band wrote on the song.
// On the whole real schema. Checks:
//   0. the rule, case by case, as the app's (fixtures/marks-take.json); a second take changes nothing;
//   1. never touched: the band's signs, names and colors come with its words, whole;
//   2. touched: all of mine stay, nothing is added, nothing comes back;
//   3. my own words kept: no sign of the band on them, and they still come the day I take its words;
//   4. "Keep mine": nothing of mine moves;
//   5. the copy of a chart's signs goes with the chart, whoever's it is;
//   6. more than a song can hold: mine as they are, and the song is taken;
//   7. a song of mine linked by its name (brought, proposed) gets them at the first take;
//   8. a column written by hand, not as the app writes it: never a failed take;
//   9. a proposal doesn't carry them, and they are not a change to propose;
//  10. 326 and 327 again, then 333, 334, 335: every check true;
//  11. 333's own undo on the real schema: what it was, the links still there.
// Failing first: with 333 as it was in d80703d51 parts 0, 2, 7 and 8 FAIL, in 33adedeb7 parts 0 and 2.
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
const MINE = (await as(LEO, 'SELECT bw_my_song_links() AS r'))[0].song_id;
const link = async () => (await as(LEO, 'SELECT bw_my_song_links($1) AS r', [MINE]))[0];
const marks = async (s) => (await one('SELECT band_marks FROM songs WHERE id = $1', [s])).band_marks;
const set = (s, to) => q(`UPDATE songs SET ${Object.keys(to).map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [s, ...Object.values(to).map((v) => (v && typeof v === 'object' ? JSON.stringify(v) : v))]);
const take = async (parts) => { const l = await link(); return as(LEO, 'SELECT bw_take_band_song($1, $2, $3, $4) AS r', [MINE, VELVET, parts, { ...l.base, ...l.song }]); };

// ── 0. The rule ─────────────────────────────────────────────────────────────
const CASES = JSON.parse(readFileSync(`${REPO}/supabase/tests/fixtures/marks-take.json`, 'utf8'));
const start = await marks(MINE);
for (const c of CASES) {
  await set(MINE, { lyrics: WORDS, band_marks: c.mine });
  await set(HARBOR, { lyrics: `${WORDS}\nOne more line`, band_marks: c.band });
  await q('UPDATE song_links SET base = base || $1 WHERE song_id = $2', [JSON.stringify({ band_marks: c.base, lyrics: c.sameWords ? WORDS : 'What it was before' }), MINE]);
  await take(['words']);
  is(await marks(MINE), c.out, c.name);
  await take(['words']);
  is(await marks(MINE), c.out, '   and taken again: the same');
}
for (const s of [MINE, HARBOR]) await set(s, { lyrics: WORDS, band_marks: start });
await q('UPDATE song_links SET base = base || $1 WHERE song_id = $2', [JSON.stringify({ band_marks: start, lyrics: WORDS }), MINE]);

// ── 1. With its words ───────────────────────────────────────────────────────
is(await marks(MINE), { signs: [HORN, FERRY], names: { bv: 'Theo' } }, 'brought: the song comes with them');
is((await link()).base.band_marks, { signs: [HORN, FERRY], names: { bv: 'Theo' } }, 'and the link knows what they were');
const WATER = sign(4, 'Soft');
const LIGHTS = sign(0, 'Bass only');
const NEW = `${WORDS}\nLast one out`;
const LAST = sign(0, 'Drums out', 'last one out', 2);
const THEIRS = { signs: [LIGHTS, HORN, LAST], names: { bv: 'Theo', sp: 'Spoken' } };
await set(HARBOR, { lyrics: NEW, band_marks: THEIRS });
const r1 = await take(['words']);
ok(r1.status === 'taken' && r1.song.lyrics === NEW, 'the words are taken');
is(await marks(MINE), THEIRS, 'I never touched the signs: the band’s, whole');
is(r1.song.band_marks, await marks(MINE), 'the answer has them: the page shows them at once');

// ── 2. I touched them ───────────────────────────────────────────────────────
// The reviewer's (a) and (b): mine changed one and took one off; the band writes a line above, then a word more in the line.
const OWN = { signs: [{ ...HORN, t: 'My own' }, WATER], names: { bv: 'Theo' } };
await set(MINE, { band_marks: OWN });
const down = (x) => ({ ...x, l: x.l + 1 });
await set(HARBOR, { lyrics: `Before it all\n${NEW}`, band_marks: { ...THEIRS, signs: THEIRS.signs.map(down) } });
await take(['words']);
is(await marks(MINE), OWN, 'a line above in the band’s words: mine as I left them, nothing comes back');
await take(['words']);
is(await marks(MINE), OWN, 'taken twice: the same');
const MORE = 'harbor lights shine on the water';
await set(HARBOR, { lyrics: `Before it all\n${NEW.replace('lights on', 'lights shine on')}`, band_marks: { ...THEIRS, signs: [sign(0, 'Bass only', MORE, 1), sign(1, 'Stop', MORE, 1), down(LAST), sign(3, 'Build', MORE, 1)] } });
await take(['words']);
is(await marks(MINE), OWN, 'a word more in that line and a new sign: mine only');
// The reviewer's third: a sign moved to the same word further on, a take of the tempo alone in between.
await set(HARBOR, { lyrics: 'Row row row', band_marks: { signs: [sign(0, 'Stop', 'row row row')] } });
await set(MINE, { band_marks: null });
await q(`UPDATE song_links SET base = base || '{"band_marks": null}'`);
await take(['words']);
const MOVED = { signs: [sign(1, 'Stop', 'row row row')] };
await set(MINE, { band_marks: MOVED });
await set(HARBOR, { bpm: 70, lyrics: 'Row row row\nSoftly' });
await take(['tempo']);
await set(HARBOR, { lyrics: 'Row row row\nSoftly now' });
await take(['words']);
is(await marks(MINE), MOVED, 'moved to a word that reads the same, the tempo taken in between: still where I put it');

// ── 3. My own words ─────────────────────────────────────────────────────────
const same = async (m) => { await set(MINE, { lyrics: NEW, band_marks: m }); await set(HARBOR, { lyrics: NEW, band_marks: m }); await take(['words', 'tempo']); await q('UPDATE song_links SET base = base || $1 WHERE song_id = $2', [JSON.stringify({ band_marks: m }), MINE]); };
await same(THEIRS);
await set(MINE, { lyrics: 'My own words now' });
await set(HARBOR, { bpm: 90, lyrics: `${NEW}\nOnce more`, band_marks: { signs: [sign(0, 'Stop', 'once more', 3)] } });
await take(['tempo']);
is(await marks(MINE), THEIRS, 'my words kept: no sign of the band on them');
const TONIGHT = { signs: [sign(0, 'Stop', 'once more tonight', 3)] };
await set(HARBOR, { bpm: 91, lyrics: `${NEW}\nOnce more tonight`, band_marks: TONIGHT });
await take(['words', 'tempo']);
is(await marks(MINE), TONIGHT, 'the band’s words taken later: its signs as they are now');

// ── 4. Keep mine ────────────────────────────────────────────────────────────
await set(HARBOR, { bpm: 92, band_marks: { signs: [LIGHTS] } });
await take([]);
is(await marks(MINE), TONIGHT, 'kept mine: nothing moves');
await set(HARBOR, { bpm: 93 });
await take(['tempo']);
is(await marks(MINE), { signs: [LIGHTS] }, 'taken the next time: what the band wrote meanwhile comes too');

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

// ── 7. Linked by its name ───────────────────────────────────────────────────
const named = async (n, title, how) => {
  const [theirs, mine] = [id(n), id(n + 1)];
  await q(`INSERT INTO songs (id, band_id, title, status, lyrics, band_marks) VALUES ($1, $2, $3, 'ready', $4, $5)`, [theirs, VELVET, title, WORDS, JSON.stringify({ signs: [HORN, FERRY], names: { bv: 'Theo' } })]);
  await q(`INSERT INTO songs (id, band_id, title, status, lyrics) SELECT $1, band_id, $2, 'ready', 'Other words of mine' FROM songs WHERE id = $3`, [mine, title, MINE]);
  const r = how === 'bring' ? await as(LEO, 'SELECT bw_bring_songs($1, $2, NULL) AS r', [VELVET, [theirs]]) : await as(LEO, 'SELECT bw_propose_song($1, $2, NULL, NULL) AS r', [mine, VELVET]);
  ok(how === 'bring' ? r.there === 1 && r.added === 0 : r.status === 'linked', `${how}: linked to the one I had (${JSON.stringify(r)})`);
  const l = (await as(LEO, 'SELECT bw_my_song_links($1) AS r', [mine]))[0];
  ok(l.base.band_marks === null && l.song.band_marks?.signs.length === 2, '   the link knows mine never had them, and what the band has');
  ok((await as(LEO, 'SELECT bw_take_band_song($1, $2, $3, $4) AS r', [mine, VELVET, ['words'], { ...l.base, ...l.song }])).status === 'taken', '   its words are taken');
  is(await marks(mine), { signs: [HORN, FERRY], names: { bv: 'Theo' } }, '   and the band’s signs come');
};
await named(30, 'Ferry Lights', 'bring');
await named(40, 'Porch Song', 'propose');

// ── 8. Written by hand ──────────────────────────────────────────────────────
let beat = 140;
for (const odd of [{ names: null }, { names: 'x', inks: [1], shapes: 3, signs: { a: 1 }, tints: null }, { signs: [null, 4, 'x', { t: 'Stop' }, [1]], bars: 'x' }]) {
  for (const who of [HARBOR, MINE]) {
    const keep = await marks(who);
    await set(who, { band_marks: odd });
    await set(HARBOR, { bpm: ++beat });
    const r = await take(['tempo', 'words']);
    ok(r.status === 'taken', `${who === MINE ? 'mine' : 'the band’s'} is ${JSON.stringify(odd)}: taken (${r.error ?? 'ok'})`);
    await set(who, { band_marks: keep });
  }
}
await q(`UPDATE song_links SET base = jsonb_set(base, '{band_marks}', '{"names": null, "signs": 3}')`);
ok((await take(['tempo'])).status === 'taken', 'and what the link remembers');

// ── 9. Proposing ────────────────────────────────────────────────────────────
await set(MINE, { band_marks: { signs: [WATER] } });
await set(HARBOR, { band_marks: null });
await take(['words', 'chart', 'key', 'tempo']);
await set(MINE, { band_marks: { signs: [WATER, LIGHTS] } });
const l7 = await link();
const none = await as(LEO, 'SELECT bw_propose_song($1, $2, NULL, $3) AS r', [MINE, VELVET, { ...l7.base, ...l7.song }]);
ok(/Nothing to propose/.test(none.error ?? ''), `only my signs changed: nothing to propose (${JSON.stringify(none)})`);
await set(MINE, { bpm: 120 });
const sent = await as(LEO, 'SELECT bw_propose_song($1, $2, NULL, $3) AS r', [MINE, VELVET, { ...l7.base, ...l7.song }]);
ok(sent.status === 'pending', `a tempo is (${JSON.stringify(sent)})`);
const { proposed, original } = await one('SELECT proposed, original FROM song_suggestions WHERE song_id = $1', [HARBOR]);
ok(!('band_marks' in proposed) && !('band_marks' in original), 'the proposal has no signs in it');

// ── 10. Run again ───────────────────────────────────────────────────────────
for (const f of ['326_my_songs_links', '327_my_songs_proposals', '333_song_band_marks', '334_song_personal_marks', '335_song_two_files']) await db.exec(readFileSync(`${REPO}/supabase/migrations/${f}.sql`, 'utf8'));
const bad = (await q(readFileSync(`${REPO}/supabase/checks/333_song_band_marks.sql`, 'utf8'))).filter((x) => x.ok !== true).map((x) => x.what);
ok(!bad.length, `326, 327, 333, 334, 335 in a row: every check of 333 is true (${bad.join('; ') || 'all'})`);
ok((await take(['tempo'])).status === 'taken', 'and taking still works');
for (const f of ['335_song_two_files', '334_song_personal_marks']) await db.exec(undoOf(`${REPO}/supabase/migrations/${f}.sql`));

// ── 11. Taken off ───────────────────────────────────────────────────────────
const n = (await one('SELECT count(*)::int n FROM song_links')).n;
await db.exec(undoOf(`${REPO}/supabase/migrations/333_song_band_marks.sql`));
const diff = schemaDiff(before, await schemaOf(db));
ok(!diff.length, `undone: the schema is what it was (${diff.slice(0, 8).join('; ') || 'same'})`);
ok((await one(`SELECT count(*)::int n FROM song_links WHERE NOT base ? 'band_marks'`)).n === n && n === 3, 'the links are there, as 326 wrote them');
const l8 = (await as(LEO, 'SELECT bw_my_song_links($1) AS r', [MINE]))[0];
ok((await as(LEO, 'SELECT bw_take_band_song($1, $2, $3, $4) AS r', [MINE, VELVET, ['tempo'], { ...l8.base, ...l8.song }])).status === 'taken', 'and 326 takes as before');

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
