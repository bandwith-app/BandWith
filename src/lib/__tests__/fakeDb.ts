/** A small in-memory supabase for the retry and replay tests: rows per table, a few filters. */
type Row = Record<string, any>;

export interface FakeDb {
  tables: Record<string, Row[]>;
  /** The next write to this table answers with this error; `lands`: it is written all the same (a lost answer). */
  fail: Record<string, { error: any; lands?: boolean }[]>;
  /** How many statements inserted into each table. */
  inserts: Record<string, number>;
  from: (table: string) => any;
}

export function fakeDb(tables: Record<string, Row[]> = {}): FakeDb {
  const db: FakeDb = {
    tables,
    fail: {},
    inserts: {},
    from: (table) => {
      let op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
      let values: Row[] = [];
      let opts: { onConflict?: string; ignoreDuplicates?: boolean } = {};
      const filters: ((r: Row) => boolean)[] = [];
      const rows = () => (db.tables[table] ??= []);
      const run = (): { data: any; error: any } => {
        const fault = op === 'select' ? undefined : db.fail[table]?.shift();
        if (fault && !fault.lands) return { data: null, error: fault.error };
        let data: Row[] = [];
        if (op === 'insert') {
          db.inserts[table] = (db.inserts[table] ?? 0) + 1;
          const taken = new Set(rows().map((r) => r.id));
          // One statement: one duplicate and none of them is written.
          if (values.some((v) => v.id && taken.has(v.id))) return { data: null, error: { code: '23505', message: 'duplicate key value' } };
          rows().push(...values.map((v) => ({ ...v })));
          data = values;
        } else if (op === 'upsert') {
          const key = opts.onConflict ?? 'id';
          for (const v of values) {
            const at = rows().find((r) => key.split(',').every((k) => r[k] === v[k]));
            if (!at) {
              rows().push({ ...v });
              data.push(v);
            } else if (!opts.ignoreDuplicates) {
              Object.assign(at, v);
              data.push(at);
            }
          }
        } else {
          data = rows().filter((r) => filters.every((f) => f(r)));
          if (op === 'update') data.forEach((r) => Object.assign(r, values[0]));
          if (op === 'delete') db.tables[table] = rows().filter((r) => !data.includes(r));
        }
        if (fault) return { data: null, error: fault.error };
        return { data: data.map((r) => ({ ...r })), error: null };
      };
      const one = async () => {
        const { data, error } = run();
        return { data: data?.[0] ?? null, error };
      };
      const q: any = {
        select: () => q,
        insert: (v: Row | Row[]) => ((op = 'insert'), (values = ([] as Row[]).concat(v)), q),
        upsert: (v: Row | Row[], o?: typeof opts) => ((op = 'upsert'), (values = ([] as Row[]).concat(v)), (opts = o ?? {}), q),
        update: (v: Row) => ((op = 'update'), (values = [v]), q),
        delete: () => ((op = 'delete'), q),
        eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
        is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q),
        in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
        limit: () => q,
        order: () => q,
        single: one,
        maybeSingle: one,
        then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve().then(run).then(res, rej),
      };
      return q;
    },
  };
  return db;
}
