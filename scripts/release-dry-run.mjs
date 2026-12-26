// Builds the release dry run (docs/release-checklist.md, step 0): every
// migration of the release, in the order of supabase/checks/release-sources.txt,
// in ONE transaction that is taken back at the end.
//   node scripts/release-dry-run.mjs <commit> <folder> <app commit still in use> [<another> …]
// It also stops half way, where the database stays while the stores review the
// builds: there and at the end, everything the old app and the new one ask the
// database for (scripts/app-db-contract.mjs) must be there.
// Writes release-dry-run.sql (nothing of the release is in yet),
// release-dry-run-second-half.sql (the whole first half is in already) and
// release-dry-run-fingerprint.sql. Each one stops if the database is anywhere
// else. Never edit them by hand: run this again when the commit changes.
// A release with an empty second half goes in all at once: "half way" is then
// the end, and release-dry-run-second-half.sql applies nothing. It only proves,
// once the first half is in, that everything both apps ask for is there.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { contractAt } from './app-db-contract.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));
const [ref, out, ...oldApps] = process.argv.slice(2);
if (!oldApps.length) { console.error('usage: node scripts/release-dry-run.mjs <commit> <folder> <app commit still in use> [<another> …]'); process.exit(1); }
const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
const sha = git('rev-parse', `${ref}^{commit}`).trim();
const show = (p) => git('show', `${sha}:${p}`);

/** Top-level statements as [start, end) with their bare text (no comments). */
export function statements(sql) {
  const list = []; let i = 0, start = 0, bare = '';
  const push = (end) => { if (bare.trim()) list.push({ start, end, bare: bare.replace(/\s+/g, ' ').trim() }); start = end; bare = ''; };
  while (i < sql.length) {
    const two = sql.slice(i, i + 2);
    if (two === '--') { const e = sql.slice(i).search(/[\r\n]/); i = e < 0 ? sql.length : i + e; continue; } // a lone \r ends it too, for Postgres
    if (two === '/*') { let d = 1; i += 2; while (d && i < sql.length) { if (sql.startsWith('/*', i)) { d++; i += 2; } else if (sql.startsWith('*/', i)) { d--; i += 2; } else i++; } bare += ' '; continue; }
    const c = sql[i];
    if (c === "'" || c === '"') {
      const esc = c === "'" && /(^|[^\w])[eE]$/.test(sql.slice(Math.max(0, i - 2), i)); let j = i + 1;
      for (;;) { if (j >= sql.length) throw new Error('open quote'); if (esc && sql[j] === '\\') { j += 2; continue; } if (sql[j] === c) { if (sql[j + 1] === c) { j += 2; continue; } break; } j++; }
      bare += c === '"' ? sql.slice(i, j + 1) : "'…'"; i = j + 1; continue;
    }
    const tag = c === '$' && !/[\w$]/.test(sql[i - 1] ?? ' ') ? sql.slice(i).match(/^\$([A-Za-z_]\w*)?\$/)?.[0] : null;
    if (tag) { const e = sql.indexOf(tag, i + tag.length); if (e < 0) throw new Error(`open ${tag}`); bare += '$…$'; i = e + tag.length; continue; }
    if (c === ';') { i++; push(i); continue; }
    bare += c; i++;
  }
  if (bare.trim()) throw new Error(`no ; after: ${bare.trim().slice(0, 80)}`);
  return list;
}
const REFUSE = /^(BEGIN|START|COMMIT|END|ROLLBACK|ABORT|SAVEPOINT|RELEASE|PREPARE|VACUUM|CLUSTER|CHECKPOINT|LISTEN|DISCARD|RESET|COPY|CALL|ALTER SYSTEM|CREATE DATABASE|DROP DATABASE|SET SESSION|REINDEX)\b|\bCONCURRENTLY\b|^ALTER TYPE .* ADD VALUE/i;

const files = git('ls-tree', '--name-only', sha, 'supabase/migrations/').split('\n');
const halves = show('supabase/checks/release-sources.txt').split(/^# == (?:first|second) half.*$/m);
if (halves.length !== 3) throw new Error('release-sources.txt: expected one "# == first half" and one "# == second half" line');
const numbers = (text) => text.split('\n').map((l) => l.match(/^(\d{3})\s+#/)?.[1]).filter(Boolean);
const [earlier, early, late] = halves.map(numbers);
const set = [...early, ...late];
// What the new app may not find (it copes): "# until then: rpc x, col a.b". Under the second half's line:
// half way. Under the first half's: before any of it (with no such line there, nobody looks).
const untilThen = (text) => [...text.matchAll(/^# until then: (.+)$/gm)].flatMap((m) => m[1].split(',').map((x) => x.trim()));
const known = untilThen(halves[2]), knownBefore = untilThen(halves[1]);
const newest = Math.max(...earlier.map(Number));
const onDisk = files.map((f) => f.match(/\/(\d{3})_/)?.[1]).filter((n) => n && Number(n) > newest);
const missing = onDisk.filter((n) => !set.includes(n));
if (missing.length) throw new Error(`not in release-sources.txt: ${missing.join(' ')}`);
const part = Object.fromEntries(set.map((n) => {
  const path = files.filter((f) => f.startsWith(`supabase/migrations/${n}_`));
  if (path.length !== 1) throw new Error(`${n}: ${path.length} files`);
  const sql = show(path[0]); const st = statements(sql);
  const b = st.filter((s) => /^BEGIN ?;?$/i.test(s.bare)), c = st.filter((s) => /^COMMIT ?;?$/i.test(s.bare));
  if (b.length !== 1 || c.length !== 1 || st[0] !== b[0] || st.at(-1) !== c[0]) throw new Error(`${n}: expected one BEGIN first and one COMMIT last`);
  for (const s of st.slice(1, -1)) if (REFUSE.test(s.bare)) throw new Error(`${n}: ${s.bare.slice(0, 100)}`);
  return [n, `-- ===== ${path[0]}\n${sql.slice(b[0].end, c[0].start).trim()}\n`];
}));
// A check file is one SELECT: its text without the final ;
const query = (p) => { const s = show(p); const st = statements(s); if (st.length !== 1) throw new Error(`${p}: ${st.length} statements`); return s.slice(0, s.lastIndexOf(';', st[0].end)); };
const REL = query('supabase/checks/release_migrations.sql'), RED = query('supabase/checks/redefined_functions.sql');
const lit = (x) => `'${x.replace(/'/g, "''")}'`;
const apps = [...oldApps.map((c) => ['old', contractAt(repo, c)]), ['new', contractAt(repo, sha)]];
const asks = [...new Set(apps.flatMap(([app, c]) => [
  ...[['authenticated', c.rpcs], ['anon', c.publicRpcs]].flatMap(([role, list]) => list.flatMap((r) => r.calls.map((call) => `(${[app, `rpc ${r.name}`, role, r.name, call].map(lit).join(', ')}, NULL::text, NULL::text)`))),
  ...[['read', c.reads], ['write', c.writes]].flatMap(([act, list]) => list.map((k) => { const [t, col] = k.split('.'); return `(${lit(app)}, ${lit(`col ${k}`)}, ${lit(act)}, NULL, NULL, ${lit(t)}, ${lit(col)})`; })),
]))];
// A call fits a function that has every argument it names and gets every one without a default. Two that
// fit: the API refuses the call. A new column needs its grant, a new function too.
// An embedded table (~name) can be a foreign key's column or the table itself: only a real table is checked.
const MISSING = `SELECT * FROM (SELECT a.app, a.what, a.who, a.args, CASE
    WHEN a.fn IS NOT NULL THEN (SELECT CASE WHEN count(*) = 0 THEN 'not there' WHEN count(*) FILTER (WHERE has_function_privilege(a.who, f.oid, 'EXECUTE')) = 0 THEN a.who || ' can''t run it'
        WHEN count(*) > 1 AND a.args NOT LIKE '+%' THEN 'more than one fits' END
      FROM (SELECT p.oid, p.pronargs - p.pronargdefaults AS needed, array(SELECT u.n FROM unnest(p.proargnames, p.proargmodes) WITH ORDINALITY u(n, m, i) WHERE coalesce(u.m, 'i') IN ('i', 'b', 'v') ORDER BY u.i) AS names
              FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = a.fn) f
      WHERE array_remove(string_to_array(a.args, ','), '+') <@ f.names AND (a.args LIKE '+%' OR f.names[1:f.needed] <@ string_to_array(a.args, ',')))
    WHEN t.oid IS NULL THEN CASE WHEN a.tbl NOT LIKE '~%' THEN 'not there' END
    WHEN a.col = '' THEN NULL
    WHEN c.attname IS NULL THEN 'not there'
    WHEN a.who = 'read' AND NOT has_column_privilege('authenticated', t.oid, c.attnum, 'SELECT') THEN 'can''t be read'
    WHEN a.who = 'write' AND NOT (has_column_privilege('authenticated', t.oid, c.attnum, 'INSERT') OR has_column_privilege('authenticated', t.oid, c.attnum, 'UPDATE')) THEN 'can''t be written'
    END AS problem
  FROM pg_temp.dry_asks a LEFT JOIN LATERAL (SELECT to_regclass('public.' || quote_ident(ltrim(a.tbl, '~')))::oid AS oid) t ON true
  LEFT JOIN pg_attribute c ON c.attrelid = t.oid AND c.attname = a.col AND c.attnum > 0 AND NOT c.attisdropped) x WHERE x.problem IS NOT NULL`;
const appCheck = (when, allowed) => `  -- What each app asks for. Not counted: what was already so before for an old app (code nobody calls any more), a column's grant that was already missing, and what the new app may not find yet.
  SELECT string_agg(DISTINCT m.app || ' app: ' || m.what || ' (' || m.problem || ')', ', ') INTO v FROM (${MISSING}) m
    WHERE NOT EXISTS (SELECT 1 FROM pg_temp.dry_missing b WHERE b.what = m.what AND b.who = m.who AND b.args IS NOT DISTINCT FROM m.args AND b.problem = m.problem AND (b.app = 'old' OR m.problem LIKE 'can''t be %'))
      AND NOT (m.app = 'new' AND m.problem = 'not there' AND m.what = ANY (${arr(allowed)}));
  IF v IS NOT NULL THEN RAISE EXCEPTION 'DRY RUN FAILED ${when}, nothing saved: missing for the %', v; END IF;`;
const arr = (a) => `ARRAY[${a.map((n) => `'${n}'`).join(', ')}]::text[]`;
/** The file for a database with `before` in and none of `first` and `late`. */
const file = (before, first) => { const set = [...first, ...late]; const sql = `-- Release dry run: ${first.join(' ') || '(the first half is in already)'} | ${late.join(' ') || '(no second half)'}
-- Built from ${sha} by scripts/release-dry-run.mjs, old apps ${oldApps.join(' ')}. Do not edit by hand.
-- One transaction, ROLLED BACK at the end: nothing is saved. It holds locks on
-- live tables while it runs, so run it at a quiet hour. A lock it can't get in
-- 5 seconds (each migration's own limit, for one lock) stops it (nothing saved): run it again.
-- Good only if it answers DRY RUN OK: every check below raises an error when it fails.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';
SET LOCAL idle_in_transaction_session_timeout = '60s';

-- Before: the earlier migrations are in, none of these is.
CREATE TEMP TABLE dry_before ON COMMIT DROP AS
${REL};
DO $dry$
DECLARE v text;
BEGIN
  SELECT string_agg(migration, ' ' ORDER BY migration) INTO v FROM pg_temp.dry_before WHERE migration = ANY (${arr(before)}) AND applied IS NOT TRUE;
  IF v IS NOT NULL THEN RAISE EXCEPTION 'DRY RUN STOPPED, nothing saved: earlier migrations not in: %', v; END IF;
${first.length && late.length ? `  IF (SELECT bool_and(applied IS TRUE) FROM pg_temp.dry_before WHERE migration = ANY (${arr(first)})) AND NOT EXISTS (SELECT 1 FROM pg_temp.dry_before WHERE migration = ANY (${arr(late)}) AND applied) THEN
    RAISE EXCEPTION 'DRY RUN STOPPED, nothing saved: the first half is in already: run release-dry-run-second-half.sql'; END IF;
` : ''}  SELECT string_agg(migration, ' ' ORDER BY migration) INTO v FROM pg_temp.dry_before WHERE migration = ANY (${arr(set)}) AND applied;
  IF v IS NOT NULL THEN RAISE EXCEPTION 'DRY RUN STOPPED, nothing saved: already in: %', v; END IF;
END $dry$;

CREATE TEMP TABLE dry_asks (app, what, who, fn, args, tbl, col) ON COMMIT DROP AS VALUES
${asks.join(',\n')};
CREATE TEMP TABLE dry_missing ON COMMIT DROP AS ${MISSING};
${first.length && knownBefore.length ? `DO $dry$
DECLARE v text;
BEGIN
  -- The new app on the database of today: only what the list says may be missing, and what the old apps don't find either (code nobody calls any more).
  SELECT string_agg(DISTINCT m.what || ' (' || m.problem || ')', ', ') INTO v FROM pg_temp.dry_missing m WHERE m.app = 'new' AND m.problem = 'not there' AND m.what <> ALL (${arr(knownBefore)})
    AND NOT EXISTS (SELECT 1 FROM pg_temp.dry_missing b WHERE b.app = 'old' AND b.problem = m.problem AND b.what = m.what);
  IF v IS NOT NULL THEN RAISE EXCEPTION 'DRY RUN FAILED before the first migration, nothing saved: missing for the new app and not on the "until then" list: %', v; END IF;
END $dry$;
` : ''}
${first.map((n) => part[n]).join('\n')}
-- Half way: the first half is in, none of the second is.
CREATE TEMP TABLE dry_half ON COMMIT DROP AS
${REL};
CREATE TEMP TABLE dry_half_bodies ON COMMIT DROP AS
${RED};
DO $dry$
DECLARE v text;
BEGIN
  SELECT string_agg(migration, ' ' ORDER BY migration) INTO v FROM pg_temp.dry_half WHERE applied IS DISTINCT FROM (migration = ANY (${arr([...before, ...first])})) AND migration = ANY (${arr([...before, ...set])});
  IF v IS NOT NULL THEN RAISE EXCEPTION 'DRY RUN FAILED half way, nothing saved: not as expected: %', v; END IF;
  SELECT string_agg(function, ', ') INTO v FROM pg_temp.dry_half_bodies WHERE ok IS NOT TRUE AND final_migration <> ALL (${arr(late)});
  IF v IS NOT NULL THEN RAISE EXCEPTION 'DRY RUN FAILED half way, nothing saved: an earlier body is live: %', v; END IF;
${appCheck('half way', known)}
END $dry$;

${late.map((n) => part[n]).join('\n')}
-- After: every one is in, and the last body of each shared function is live.
CREATE TEMP TABLE dry_after ON COMMIT DROP AS
${REL};
CREATE TEMP TABLE dry_bodies ON COMMIT DROP AS
${RED};
DO $dry$
DECLARE v text; n integer;
BEGIN
  SELECT count(*) INTO n FROM pg_temp.dry_after WHERE migration = ANY (${arr(set)}) AND applied;
  SELECT string_agg(migration, ' ' ORDER BY migration) INTO v FROM pg_temp.dry_after WHERE migration = ANY (${arr([...before, ...set])}) AND applied IS NOT TRUE;
  IF v IS NOT NULL OR n <> ${set.length} THEN RAISE EXCEPTION 'DRY RUN FAILED, nothing saved: % of ${set.length} in; not proven: %', n, v; END IF;
  SELECT string_agg(function, ', ') INTO v FROM pg_temp.dry_bodies WHERE ok IS NOT TRUE;
  IF v IS NOT NULL THEN RAISE EXCEPTION 'DRY RUN FAILED, nothing saved: an earlier body is live: %', v; END IF;
${appCheck('at the end', [])}
END $dry$;
SELECT 'DRY RUN OK, nothing saved: ${set.join(' ') || 'every migration is in, and so is everything the apps ask for'}' AS result;
ROLLBACK;
`;
// The whole file: one BEGIN first, one ROLLBACK last, nothing that ends it early.
const all = statements(sql);
if (!/^BEGIN/.test(all[0].bare) || !/^ROLLBACK/.test(all.at(-1).bare)) throw new Error('not wrapped');
for (const s of all.slice(1, -1)) if (REFUSE.test(s.bare)) throw new Error(`in the file: ${s.bare.slice(0, 100)}`);
return sql; };
const whole = file(earlier, early);
writeFileSync(`${out}/release-dry-run.sql`, whole);
writeFileSync(`${out}/release-dry-run-second-half.sql`, file([...earlier, ...early], []));
writeFileSync(`${out}/release-dry-run-fingerprint.sql`, `-- Saves nothing. Run it before and after release-dry-run.sql: the two rows must be the same.
-- First it proves that this file reaches the database in one piece, as the dry run must: sent statement by
-- statement, each on its own, it stops here ("one_session" does not exist). Then don't run the dry run.
BEGIN;
CREATE TEMP TABLE one_session ON COMMIT DROP AS SELECT 1 AS one;
SELECT (SELECT count(*) FROM pg_temp.one_session) AS one_session, count(*) AS objects, md5(string_agg(x, E'\\n' ORDER BY x COLLATE "C")) AS fingerprint FROM (
  SELECT 'f ' || p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '') || p.prosecdef::text || coalesce(p.proconfig::text, '') AS x FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
  UNION ALL SELECT 'c ' || c.relname || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || a.attnotnull::text || coalesce(a.attacl::text, '')
    FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid WHERE c.relnamespace = 'public'::regnamespace AND a.attnum > 0 AND NOT a.attisdropped
  UNION ALL SELECT 'r ' || c.relname || c.relkind::text || c.relrowsecurity::text || coalesce(c.relacl::text, '') FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace
  UNION ALL SELECT 'k ' || conrelid::regclass::text || conname || pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace = 'public'::regnamespace
  UNION ALL SELECT 'p ' || schemaname || tablename || policyname || cmd || permissive || roles::text || coalesce(qual, '') || coalesce(with_check, '') FROM pg_policies
  UNION ALL SELECT 't ' || pg_get_triggerdef(oid) || tgenabled::text FROM pg_trigger WHERE NOT tgisinternal
  UNION ALL SELECT 'j ' || jobname || schedule || command FROM cron.job
  UNION ALL SELECT 'b ' || id || public::text || coalesce(file_size_limit::text, '') FROM storage.buckets
) s;
ROLLBACK;
`);
console.log(`${set.length} migrations from ${sha.slice(0, 9)}: ${early.join(' ')} | ${late.join(' ') || '(no second half)'}\n${whole.split('\n').length} lines, ${statements(whole).length} statements; earlier ones required: ${earlier.length}`);
// Not checked by the dry run: read these by hand.
const seen = new Set(apps.slice(0, -1).flatMap(([, c]) => c.unread));
const fresh = apps.at(-1)[1].unread.filter((x) => !seen.has(x));
console.log(`Calls built at run time, new since the old apps, not checked (${fresh.length}):${fresh.map((x) => `\n  ${x}`).join('')}`);
