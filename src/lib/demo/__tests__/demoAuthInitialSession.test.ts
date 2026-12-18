// #703 (WebKit e2e): the demo client never told a new auth listener the session there already was,
// as supabase-js does (INITIAL_SESSION). The offline queue learns its account from it; without it
// the account stayed unknown and every invite answer from the demo was refused as another account's.
import { describe, expect, it, vi } from 'vitest';
import { createDemoClient } from '../demoClient';
import { DEMO_USER } from '../seed';

describe('demo auth: a new listener is told the session', () => {
  it('signed in: INITIAL_SESSION with the demo user, once', async () => {
    const c = createDemoClient() as any;
    await c.auth.signInWithPassword({ email: 'a@b.c', password: 'x' });
    await new Promise((r) => setTimeout(r, 0));
    const cb = vi.fn();
    c.auth.onAuthStateChange(cb);
    await vi.waitFor(() => expect(cb).toHaveBeenCalledWith('INITIAL_SESSION', expect.objectContaining({ user: expect.objectContaining({ id: DEMO_USER.id }) })));
    expect(cb.mock.calls.filter(([e]) => e === 'INITIAL_SESSION')).toHaveLength(1);
  });

  it('unsubscribed before it came: not told', async () => {
    const c = createDemoClient() as any;
    const cb = vi.fn();
    c.auth.onAuthStateChange(cb).data.subscription.unsubscribe();
    await new Promise((r) => setTimeout(r, 5));
    expect(cb).not.toHaveBeenCalled();
  });
});
