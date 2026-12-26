// A migration's own undo, as written in its header between "-- @undo" and "-- @end", and a picture of
// the schema to compare before and after with: a suite runs the undo the way the owners would.
import { readFileSync } from 'node:fs';

export const undoOf = (file) => {
  const block = readFileSync(file, 'utf8').match(/^-- @undo\n([\s\S]*?)^-- @end$/m)?.[1];
  if (!block) throw new Error(`no undo written in ${file}`);
  return block.replace(/^-- ?/gm, '');
};

/** Every function, trigger, rule, column, constraint, index and grant, by name. */
export const schemaOf = async (db) => {
  const rows = (await db.query(`
    SELECT 'function ' || p.oid::regprocedure AS k, pg_get_functiondef(p.oid) || coalesce(p.proacl::text, '') AS v FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
    UNION ALL SELECT 'trigger ' || t.tgrelid::regclass || '.' || t.tgname, pg_get_triggerdef(t.oid) FROM pg_trigger t WHERE NOT t.tgisinternal
    UNION ALL SELECT 'rule ' || schemaname || '.' || tablename || '.' || policyname, concat_ws(' | ', permissive, roles::text, cmd, qual, with_check) FROM pg_policies
    UNION ALL SELECT 'column ' || c.oid::regclass || '.' || a.attname, concat_ws(' | ', format_type(a.atttypid, a.atttypmod), a.attnotnull, pg_get_expr(d.adbin, d.adrelid), a.attacl::text)
      FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
     WHERE c.relnamespace IN ('public'::regnamespace, 'storage'::regnamespace) AND c.relkind IN ('r', 'p', 'v')
    UNION ALL SELECT 'table ' || c.oid::regclass, concat_ws(' | ', c.relrowsecurity, c.relacl::text) FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v')
    UNION ALL SELECT 'constraint ' || conrelid::regclass || '.' || conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid <> 0
    UNION ALL SELECT 'index ' || indexname, indexdef FROM pg_indexes WHERE schemaname IN ('public', 'storage')`)).rows;
  return new Map(rows.map((r) => [r.k, r.v]));
};

/** What differs, in words: "changed function x", "left trigger y", "missing rule z". */
export const schemaDiff = (before, after) => [
  ...[...before].filter(([k, v]) => after.get(k) !== v).map(([k]) => `${after.has(k) ? 'changed' : 'missing'} ${k}`),
  ...[...after.keys()].filter((k) => !before.has(k)).map((k) => `left ${k}`),
];
