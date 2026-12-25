/** "Next for Marta" says the time on the app's own clock (2.0 review, 12-25: "Mon, Nov 16 · 21:00" in English). */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('@/lib/services/memberStats', () => ({ getMemberStats: async () => ({ data: [], error: null }) }));
vi.mock('@/lib/memberNext', () => ({
  memberNext: () => [{ eventId: 'e1', title: 'Rooftop Session', eventType: 'gig', eventStatus: 'confirmed', day: '2027-01-09', start: '21:00', part: null, answer: 'in' }],
}));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: [{ event_id: 'e1' }], error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: { from: () => chain, rpc: vi.fn() } };
});

import { MemberDetail } from '../MemberDetail';

afterEach(cleanup);

it('9 PM in English, not 21:00', async () => {
  render(
    <MemberDetail bandId="b1" bandName="Velvet Static" initials="MC" onClose={() => {}} canBeAdmin={false} viewerId="me" viewerIsAdmin={false}
      member={{ id: 'bm-u2', band_id: 'b1', user_id: 'u2', role: 'member', instrument: 'Vocals', profile: { id: 'u2', full_name: 'Marta C.', email: null } } as any} />,
  );
  const line = (await screen.findByText('Rooftop Session')).nextElementSibling!;
  expect(line.textContent).toMatch(/· 9 PM$/);
});
