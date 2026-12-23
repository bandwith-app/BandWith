// The person's card: Report and Block, or Unblock (312, App Store 1.2).
import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/services/memberStats', () => ({ getMemberStats: async () => ({ data: [], error: null }) }));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: [], error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: { from: () => chain, rpc: vi.fn() } };
});
vi.mock('@/app/components/money/MyMoneySheet', () => ({ MyMoneySheet: () => null }));
import { MemberDetail } from '../MemberDetail';

const jonah = { id: 'bm-1', band_id: 'b1', user_id: 'u1', role: 'member', instrument: 'Bass', profile: { id: 'u1', full_name: 'Jonah P.', email: null } } as any;
const base = { bandId: 'b1', bandName: 'Velvet Static', initials: 'JP', onClose: () => {}, canBeAdmin: true, viewerId: 'me', viewerIsAdmin: false, member: jonah };
afterEach(cleanup);

describe('the person’s card', () => {
  it('has Report and Block', async () => {
    const onReport = vi.fn();
    const onBlock = vi.fn();
    render(<MemberDetail {...base} onReport={onReport} onBlock={onBlock} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Report Jonah P.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Block Jonah P.' }));
    expect(onReport).toHaveBeenCalledTimes(1);
    expect(onBlock).toHaveBeenCalledTimes(1);
  });

  it('blocked: says so and offers Unblock', async () => {
    const onUnblock = vi.fn();
    render(<MemberDetail {...base} onReport={() => {}} onUnblock={onUnblock} />);
    expect(await screen.findByText('You blocked Jonah P. Their chat messages don’t reach you.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Unblock Jonah P.' }));
    expect(onUnblock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Block Jonah P.' })).toBeNull();
  });
});
