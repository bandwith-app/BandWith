// Builds the release dry run (docs/release-checklist.md, step 0): every
// migration of the release, in the order of supabase/checks/release-sources.txt,
// in ONE transaction that is taken back at the end.
//   node scripts/release-dry-run.mjs <commit> <folder> <oldest app commit in use>
// It also stops half way, where the database stays while the stores review the
// builds: there and at the end, everything the old app and the new one ask the
// database for (scripts/app-db-contract.mjs) must be there.
// Writes release-dry-run.sql and release-dry-run-fingerprint.sql. Never edit
// those by hand: run this again when the commit changes.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { contractAt } from './app-db-contract.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));
const [ref, out, oldApp] = process.argv.slice(2);
if (!oldApp) { console.error('usage: node scripts/release-dry-run.mjs <commit> <folder> <oldest app commit in use>'); process.exit(1); }
const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
const sha = git('rev-parse', `${ref}^{commit}`).trim();
const show = (p) => git('show', `${sha}:${p}`);

/** Top-level statements as [start, end) with their bare text (no comments). */
export function statements(sql) {
  const list = []; let i = 0, start = 0, bare = '';
  const push = (end) => { if (bare.trim()) list.push({ start, end, bare: bare.replace(/\s+/g, ' ').trim() }); start = end; bare = ''; };
  while (i < sql.length) {
    const two = sql.slice(i, i + 2);
    if (two === '--') { const e = sql.indexOf('\n', i); i = e < 0 ? sql.length : e; continue; }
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
// What the new app may not find half way (it copes): "# until then: rpc x, col a.b"
const known = [...halves[2].matchAll(/^# until then: (.+)$/gm)].flatMap((m) => m[1].split(',').map((x) => x.trim()));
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
const apps = [['old', contractAt(repo, oldApp)], ['new', contractAt(repo, sha)]];
const asks = apps.flatMap(([app, c]) => [
  ...c.rpcs.flatMap((r) => r.calls.map((call) => `(${lit(app)}, ${lit(`rpc ${r.name}`)}, ${lit(r.name)}, ${lit(call)}, NULL::text, NULL::text)`)),
  ...c.columns.map((k) => { const [t, col] = k.split('.'); return `(${lit(app)}, ${lit(`col ${k}`)}, NULL, NULL, ${lit(t)}, ${lit(col)})`; }),
]);
// An embedded table (~name) can be a foreign key's column or the table itself: only a real table is checked.
const MISSING = `SELECT a.app, a.what FROM pg_temp.dry_asks a WHERE CASE
    WHEN a.fn IS NOT NULL THEN NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = a.fn
      AND (a.args = '' OR array_remove(string_to_array(a.args, ','), '+') <@ p.proargnames)
      AND (a.args LIKE '+%' OR p.pronargs - p.pronargdefaults <= cardinality(array_remove(string_to_array(a.args, ','), '')))
      AND has_function_privilege('authenticated', p.oid, 'EXECUTE'))
    WHEN a.tbl LIKE '~%' AND to_regclass('public.' || quote_ident(substr(a.tbl, 2))) IS NULL THEN false
    WHEN a.col = '' THEN to_regclass('public.' || quote_ident(ltrim(a.tbl, '~'))) IS NULL
    ELSE NOT EXISTS (SELECT 1 FROM pg_attribute c WHERE c.attrelid = to_regclass('public.' || quote_ident(ltrim(a.tbl, '~'))) AND c.attname = a.col AND c.attnum > 0 AND NOT c.attisdropped) END`;
const appCheck = (when, allowed) => `  -- What each app asks for: what the old one had before must still be there (code nobody calls any more is missing from the start); the new one may miss only what is allowed.
  SELECT string_agg(DISTINCT m.app || ' app: ' || m.what, ', ') INTO v FROM (${MISSING}) m
    WHERE NOT EXISTS (SELECT 1 FROM pg_temp.dry_missing b WHERE b.app = 'old' AND b.what = m.what) AND (m.app = 'old' OR m.what <> ALL (${arr(allowed)}));
  IF v IS NOT NULL THEN RAISE EXCEPTION 'DRY RUN FAILED ${when}, nothing saved: missing for the %', v; END IF;`;
const arr = (a) => `ARRAY[${a.map((n) => `'${n}'`).join(', ')}]::text[]`;
const sql = `-- Release dry run: ${early.join(' ')} | ${late.join(' ')}
-- Built from ${sha} by scripts/release-dry-run.mjs, old app ${oldApp}. Do not edit by hand.
-- One transaction, ROLLED BACK at the end: nothing is saved. It holds locks on
-- live tables while it runs, so run it at a quiet hour. A lock it can't get in
-- 3 seconds stops it (nothing saved): run it again.
-- No error = all good: every check below raises an error when it fails.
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
  SELECT string_agg(migration, ' ' ORDER BY migration) INTO v FROM pg_temp.dry_before WHERE migration = ANY (${arr(earlier)}) AND NOT applied;
  IF v IS NOT NULL THEN RAISE EXCEPTION 'DRY RUN STOPPED, nothing saved: earlier migrations not in: %', v; END IF;
  SELECT string_agg(migration, ' ' ORDER BY migration) INTO v FROM pg_temp.dry_before WHERE migration = ANY (${arr(set)}) AND applied;
  IF v IS NOT NULL THEN RAISE EXCEPTION 'DRY RUN STOPPED, nothing saved: already in: %', v; END IF;
END $dry$;

CREATE TEMP TABLE dry_asks (app, what, fn, args, tbl, col) ON COMMIT DROP AS VALUES
${asks.join(',\n')};
CREATE TEMP TABLE dry_missing ON COMMIT DROP AS ${MISSING};

${early.map((n) => part[n]).join('\n')}
-- Half way: the first half is in, none of the second is.
CREATE TEMP TABLE dry_half ON COMMIT DROP AS
${REL};
CREATE TEMP TABLE dry_half_bodies ON COMMIT DROP AS
${RED};
DO $dry$
DECLARE v text;
BEGIN
  SELECT string_agg(migration, ' ' ORDER BY migration) INTO v FROM pg_temp.dry_half WHERE applied <> (migration = ANY (${arr([...earlier, ...early])})) AND migration = ANY (${arr([...earlier, ...set])});
  IF v IS NOT NULL THEN RAISE EXCEPTION 'DRY RUN FAILED half way, nothing saved: not as expected: %', v; END IF;
  SELECT string_agg(function, ', ') INTO v FROM pg_temp.dry_half_bodies WHERE NOT ok AND final_migration <> ALL (${arr(late)});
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
  SELECT string_agg(migration, ' ' ORDER BY migration) INTO v FROM pg_temp.dry_after WHERE migration = ANY (${arr([...earlier, ...set])}) AND NOT applied;
  IF v IS NOT NULL OR n <> ${set.length} THEN RAISE EXCEPTION 'DRY RUN FAILED, nothing saved: % of ${set.length} in; not proven: %', n, v; END IF;
  SELECT string_agg(function, ', ') INTO v FROM pg_temp.dry_bodies WHERE NOT ok;
  IF v IS NOT NULL THEN RAISE EXCEPTION 'DRY RUN FAILED, nothing saved: an earlier body is live: %', v; END IF;
${appCheck('at the end', [])}
END $dry$;
SELECT 'DRY RUN OK, nothing saved: ${early.join(' ')} | ${late.join(' ')}' AS result;
ROLLBACK;
`;
// The whole file: one BEGIN first, one ROLLBACK last, nothing that ends it early.
const all = statements(sql);
if (!/^BEGIN/.test(all[0].bare) || !/^ROLLBACK/.test(all.at(-1).bare)) throw new Error('not wrapped');
for (const s of all.slice(1, -1)) if (REFUSE.test(s.bare)) throw new Error(`in the file: ${s.bare.slice(0, 100)}`);
writeFileSync(`${out}/release-dry-run.sql`, sql);
writeFileSync(`${out}/release-dry-run-fingerprint.sql`, `-- Read only. Run it before and after release-dry-run.sql: the two rows must be the same.
SELECT count(*) AS objects, md5(string_agg(x, E'\\n' ORDER BY x COLLATE "C")) AS fingerprint FROM (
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
`);
console.log(`${set.length} migrations from ${sha.slice(0, 9)}: ${set.join(' ')}\n${sql.split('\n').length} lines, ${all.length} statements; earlier ones required: ${earlier.length}`);
