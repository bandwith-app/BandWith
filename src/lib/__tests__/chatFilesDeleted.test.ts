/**
 * Chat files go when their account or band does (feedback 12-20 #223, hub
 * decision 12-21: deleting means deleted). bw_chat_files_orphans (299) says
 * which; delete-account removes them through the Storage API, right after an
 * account deletion and in the sweep its server job calls.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as deletion from '../../../supabase/functions/_shared/account-deletion';

const removeChatFileLeftovers = (deletion as unknown as {
  removeChatFileLeftovers: (s: deletion.ObjectServer) => Promise<{ removed: number; done: boolean }>;
}).removeChatFileLeftovers;

/** Chat files nobody's message carries, in memory; `keep` names can't be removed. */
const server = (names: string[], opts: { listError?: unknown; removeError?: unknown; keep?: string[]; auth?: () => void } = {}) => {
  const left = new Set(names);
  const calls: string[] = [];
  const removedAt: string[] = [];
  const s: deletion.DeletionServer = {
    rpc: async (fn, args) => {
      calls.push(fn);
      if (fn === 'bw_chat_files_orphans') {
        if (opts.listError) return { data: null, error: opts.listError };
        return { data: [...left].sort().slice(0, Number(args.p_limit)), error: null };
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

  it('a failed list or removal is not done, and never throws', async () => {
    expect(await removeChatFileLeftovers(server([], { listError: { code: 'PGRST202' } }).s)).toEqual({ removed: 0, done: false });
    expect(await removeChatFileLeftovers(server(['a/b/c.pdf'], { removeError: { message: 'down' } }).s)).toEqual({ removed: 0, done: false });
    const throwing = { rpc: async () => { throw new Error('network'); }, store: () => ({ remove: async () => ({ error: null }) }) };
    expect(await removeChatFileLeftovers(throwing)).toEqual({ removed: 0, done: false });
  });

  it('an account deletion removes them once the account is gone', async () => {
    const { s, calls, left } = server(['dm/u1/take.m4a']);
    expect(await deletion.finishCommitted(s, 'u1')).toEqual({ kind: 'done' });
    expect(left.size).toBe(0);
    expect(calls.indexOf('bw_chat_files_orphans')).toBeGreaterThan(calls.indexOf('deleteUser'));
  });

  it('and never fails the deletion when they can’t be removed yet', async () => {
    const { s } = server(['dm/u1/take.m4a'], { removeError: { message: 'down' } });
    expect(await deletion.finishCommitted(s, 'u1')).toEqual({ kind: 'done' });
  });

  it('the server job’s sweep removes them too, also when no account deletion is due', () => {
    const fn = readFileSync(join(process.cwd(), 'supabase/functions/delete-account/index.ts'), 'utf8');
    const sweep = fn.slice(fn.indexOf('async function sweep('), fn.indexOf('serve(async'));
    expect(sweep).toMatch(/await removeChatFileLeftovers\(deletionServer\(admin\)\)/);
    expect(sweep.slice(0, sweep.indexOf('removeChatFileLeftovers('))).not.toMatch(/if \([^)]*ids\.length/);
  });
});
