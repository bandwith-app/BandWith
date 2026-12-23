/**
 * Chat files go when their account or band does (feedback 12-20 #223, hub
 * decision 12-21: deleting means deleted). bw_chat_files_orphans (299) says
 * which; delete-account removes them through the Storage API, after it has
 * answered an account deletion and in the sweep its server job calls.
 */
import { describe, expect, it, vi } from 'vitest';
import * as deletion from '../../../supabase/functions/_shared/account-deletion';
import fn from '../../../supabase/functions/delete-account/index.ts?raw';

const removeChatFileLeftovers = (deletion as unknown as {
  removeChatFileLeftovers: (s: deletion.ObjectServer) => Promise<{ removed: number; done: boolean }>;
}).removeChatFileLeftovers;

/** Chat files nobody's message carries, in memory; `keep` names stay though Storage says yes, a call with a `bad` one is refused. */
const server = (names: string[], opts: { listError?: unknown; removeError?: unknown; keep?: string[]; bad?: string[] } = {}) => {
  const left = new Set(names);
  const calls: string[] = [];
  const removedAt: string[] = [];
  const s: deletion.DeletionServer = {
    rpc: async (fn, args) => {
      calls.push(fn);
      if (fn === 'bw_chat_files_orphans') {
        if (opts.listError) return { data: null, error: opts.listError };
        return { data: [...left].sort().filter((n) => !args.p_after || n > String(args.p_after)).slice(0, Number(args.p_limit)), error: null };
      }
      if (fn === 'bw_account_storage_names') return { data: [], error: null };
      if (fn === 'bw_account_storage_release') return { data: { released: 0, personal_left: 0 }, error: null };
      return { data: null, error: null };
    },
    store: (bucket) => ({
      remove: async (paths) => {
        if (bucket !== 'chat-files') return { error: null };
        calls.push(`remove:${paths.length}`);
        if (opts.removeError) return { error: opts.removeError };
        if (paths.some((p) => opts.bad?.includes(p))) return { error: { message: 'one of them' } };
        for (const p of paths) if (!opts.keep?.includes(p)) { left.delete(p); removedAt.push(p); }
        return { error: null };
      },
    }),
    pendingBandIds: async () => ({ data: { band_ids: [] }, error: null }),
    bandsStillThere: async () => ({ data: [], error: null }),
    deleteUser: async () => { calls.push('deleteUser'); return { error: null }; },
  };
  return { s, calls, left };
};

describe('chat files with no message left', () => {
  it('removes every one, in calls of at most 100', async () => {
    const { s, calls, left } = server(Array.from({ length: 1250 }, (_, i) => `c/u/${String(i).padStart(5, '0')}.pdf`));
    expect(await removeChatFileLeftovers(s)).toEqual({ removed: 1250, done: true });
    expect(left.size).toBe(0);
    expect(calls.filter((c) => c.startsWith('remove:')).every((c) => Number(c.slice(7)) <= 100)).toBe(true);
  });

  it('a file Storage keeps never loops: it stops, and the job tries again later', async () => {
    const { s, calls } = server(['c/u/stuck.pdf'], { keep: ['c/u/stuck.pdf'] });
    expect((await removeChatFileLeftovers(s)).done).toBe(false);
    expect(calls.length).toBeLessThan(6);
  });

  it('files that can’t be removed never hold back the ones after them, and are logged', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const names = Array.from({ length: 1500 }, (_, i) => `c/u/${String(i).padStart(5, '0')}.pdf`);
    // One Storage refuses: the rest of its call goes one by one, and the run goes on.
    const one = server(names, { bad: [names[3]] });
    expect(await removeChatFileLeftovers(one.s)).toEqual({ removed: 1499, done: false });
    expect([...one.left]).toEqual([names[3]]);
    // A whole page Storage keeps while saying yes: the next page still goes.
    warn.mockClear();
    const page = server(names, { keep: names.slice(0, 1000) });
    expect((await removeChatFileLeftovers(page.s)).done).toBe(false);
    expect(page.left.size).toBe(1000);
    expect(warn.mock.calls.flat().join(' ')).toMatch(/1000/);
    warn.mockRestore();
  });

  it('Storage down: it gives up early instead of asking file by file', async () => {
    const { s, calls } = server(Array.from({ length: 5000 }, (_, i) => `c/u/${String(i).padStart(5, '0')}.pdf`), { removeError: { message: 'down' } });
    expect((await removeChatFileLeftovers(s)).done).toBe(false);
    expect(calls.length).toBeLessThan(250);
  });

  it('a failed list or removal is not done, and never throws', async () => {
    expect(await removeChatFileLeftovers(server([], { listError: { code: 'PGRST202' } }).s)).toEqual({ removed: 0, done: false });
    expect(await removeChatFileLeftovers(server(['a/b/c.pdf'], { removeError: { message: 'down' } }).s)).toEqual({ removed: 0, done: false });
    const throwing = { rpc: async () => { throw new Error('network'); }, store: () => ({ remove: async () => ({ error: null }) }) };
    expect(await removeChatFileLeftovers(throwing)).toEqual({ removed: 0, done: false });
  });

  it('an account deletion answers without waiting for them: they go after it, in the background', async () => {
    const { s, calls } = server(['dm/u1/take.m4a']);
    expect(await deletion.finishCommitted(s, 'u1')).toEqual({ kind: 'done' });
    expect(calls).toContain('deleteUser');
    expect(calls).not.toContain('bw_chat_files_orphans');
    const main = fn.slice(fn.indexOf('serve(async'));
    expect(main).toMatch(/inBackground\(removeChatFileLeftovers\(deletionServer\(admin\)\)\);\s+return json\(\{ success: true, \.\.\.apple \}\)/);
    expect(main).not.toMatch(/await removeChatFileLeftovers/);
  });

  it('the server job’s sweep removes them too, also when no account deletion is due', () => {
    const sweep = fn.slice(fn.indexOf('async function sweep('), fn.indexOf('serve(async'));
    expect(sweep).toMatch(/await removeChatFileLeftovers\(deletionServer\(admin\)\)/);
    expect(sweep.slice(0, sweep.indexOf('removeChatFileLeftovers('))).not.toMatch(/if \([^)]*ids\.length/);
  });
});
