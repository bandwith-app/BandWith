/** scripts/app-db-contract.mjs: what the release dry run checks half way and at the end. */
import { describe, expect, it } from 'vitest';
import { contractOf, selectColumns } from './app-db-contract.mjs';

const of = (...texts: string[]) => contractOf(texts.map((text, i) => ({ path: `src/f${i}.ts`, text })));
const rpc = (c: ReturnType<typeof of>, name: string) => c.rpcs.find((r: { name: string }) => r.name === name)?.calls;

describe('what the app asks the database for', () => {
  it('reads an RPC with its arguments; one not written out is marked, not guessed', () => {
    const c = of(`supabase.rpc('bw_a', { p_x: 1, p_y: 2 }); supabase.rpc('bw_b', { ...rest, p_z: 1 }); supabase.rpc('bw_c');`);
    expect(rpc(c, 'bw_a')).toEqual(['p_x,p_y']);
    expect(rpc(c, 'bw_b')).toEqual(['+,p_z']);
    expect(rpc(c, 'bw_c')).toEqual(['']);
  });

  it('one of two functions, with an argument only one takes: both are read, the argument is on neither', () => {
    const c = of(`supabase.rpc(seen ? 'bw_seen' : 'bw_plain', { p_id: 1, ...(seen ? { p_seen: seen } : {}) }); supabase.rpc('bw_one', { p_id: 1, ...(x ? { p_x: x } : {}) });`);
    expect(rpc(c, 'bw_seen')).toEqual(['p_id']);
    expect(rpc(c, 'bw_plain')).toEqual(['p_id']);
    expect(rpc(c, 'bw_one')).toEqual(['p_id,p_x']);
  });

  it('a public page calls with a plain fetch: its RPCs are read apart; arguments chosen by a condition are two calls', () => {
    const page = "async function rpc(fn, body) { return fetch(`${URL}/rest/v1/rpc/${fn}`, { body: JSON.stringify(body) }); }";
    const c = of(`${page} rpc('bw_view', preview ? { p_token: t, p_preview: true } : { p_token: t });`,
      "fetch(`${URL}/rest/v1/rpc/bw_stop`, { method: 'POST', body: JSON.stringify({ p_user: u, p_sig: s }) });", `rpc('not_ours');`);
    expect(c.publicRpcs).toEqual([{ name: 'bw_stop', calls: ['p_sig,p_user'] }, { name: 'bw_view', calls: ['p_preview,p_token', 'p_token'] }]);
    expect(c.rpcs).toEqual([]);
  });

  it('reads selects, writes and filters, embedded tables included; a storage bucket is not a table', () => {
    const c = of(`supabase.from('gigs').select('id, when:event_date, songs!fk(title), count').eq('band_id', b);
      supabase.from('gigs').update({ notes: n }).eq('id', i); supabase.storage.from('files').list();`);
    expect(c.columns).toEqual(['gigs.', 'gigs.band_id', 'gigs.event_date', 'gigs.id', 'gigs.notes', '~songs.title']);
    expect(c.writes).toEqual(['gigs.notes']);
    expect(c.reads).not.toContain('gigs.notes');
    expect(selectColumns('t', 'meta->>a, n::text')).toEqual([['t', 'meta'], ['t', 'n']]);
  });

  it('a list of columns comes from the file it is imported from, not from another with the same name', () => {
    const c = contractOf([
      { path: 'src/a.ts', text: `export const COLS = 'one, two';` },
      { path: 'src/b.ts', text: `const COLS = 'three'; supabase.from('b').select(COLS);` },
      { path: 'src/c.ts', text: `import { COLS } from './a'; supabase.from('c').select(COLS);` },
      { path: 'src/d.ts', text: `supabase.from('d').select(COLS);` },
    ]);
    expect(c.columns).toEqual(['b.', 'b.three', 'c.', 'c.one', 'c.two']);
    expect(c.unread).toEqual(['src/d.ts: supabase.from(\'d\').select(COLS)']);
  });
});
