/**
 * Review of #737 (L5, Dec 20 feedback 216): alone in the band, the button on
 * your own member page deletes the band, so it says "Delete band", with the
 * delete icon, not "Leave band".
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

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

const me = { id: 'bm-me', band_id: 'b1', user_id: 'me', role: 'admin', instrument: 'Vocals', profile: { id: 'me', full_name: 'Leo M.', email: null } } as any;
const base = { bandId: 'b1', bandName: 'Velvet Static', initials: 'LM', onClose: () => {}, canBeAdmin: true, viewerId: 'me', viewerIsAdmin: true, onLeave: () => {} };

describe('own member page, alone in the band (216)', () => {
  it('the button says Delete band', async () => {
    render(<MemberDetail {...base} member={me} leaveDeletesBand />);
    expect(await screen.findByRole('button', { name: 'Delete band' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Leave band' })).toBeNull();
  });

  it('with others in the band it still says Leave band', async () => {
    render(<MemberDetail {...base} member={me} />);
    expect(await screen.findByRole('button', { name: 'Leave band' })).toBeTruthy();
  });
});
