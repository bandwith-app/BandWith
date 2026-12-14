// Privacy review 12-13, Q6: the signed-out invite lookup (anyone can type any
// address) says only whether an invite waits, never how many. `count` stays
// 1 or 0 for builds that read count > 0.
import { describe, expect, it } from 'vitest';
import fn from '../../../supabase/functions/setup-invite-rls/index.ts?raw';

describe('setup-invite-rls lookup_invites', () => {
  it('answers yes or no, never the number of invites', () => {
    expect(fn).toMatch(/const found = \(count \?\? 0\) > 0;/);
    expect(fn).toMatch(/json\(\{ success: true, found, count: found \? 1 : 0 \}\)/);
    expect(fn).not.toMatch(/count: count \|\| 0/);
  });
});
