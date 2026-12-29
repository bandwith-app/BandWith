/** 355: "Next for Marta" passes over the night of a weekly rehearsal she can't make. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const weekly = { id: 'e1', band_id: 'b1', title: 'Basement Jam', event_type: 'rehearsal', status: 'rehearsal', event_date: '2027-01-05', start_time: '19:00:00', end_time: '21:00:00', is_recurring: true, recurrence_rule: { frequency: 'weekly' } };
const night = (user_id: string, day: string, start_time = '19:00:00') => ({ event_id: 'e1', user_id, night: day, answer: 'declined', start_time });
const rows: Record<string, unknown[]> = {
  event_members: [{ event_id: 'e1', status: 'confirmed', role: null }],
  events: [weekly],
  // Hers on the 5th; on the 12th it was said for another time, and the one on the 19th is somebody else's.
  event_night_answers: [night('u2', '2027-01-05'), night('u2', '2027-01-12', '18:00:00'), night('u3', '2027-01-19')],
};
vi.mock('@/lib/services/memberStats', () => ({ getMemberStats: async () => ({ data: [], error: null }) }));
vi.mock('@/lib/supabase', () => {
  const of = (table: string) => {
    const chain: any = new Proxy(function () {}, {
      get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: rows[table] ?? [], error: null }) : chain),
      apply: () => chain,
    });
    return chain;
  };
  return { supabase: { from: of, rpc: vi.fn() } };
});

import { MemberDetail } from '../MemberDetail';

afterEach(() => { cleanup(); vi.useRealTimers(); });

it('the next one she can', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 0, 4, 12));
  render(
    <MemberDetail bandId="b1" bandName="Velvet Static" initials="MC" onClose={() => {}} canBeAdmin={false} viewerId="me" viewerIsAdmin={false}
      member={{ id: 'bm-u2', band_id: 'b1', user_id: 'u2', role: 'member', instrument: 'Vocals', profile: { id: 'u2', full_name: 'Marta C.', email: null } } as any} />,
  );
  const line = (await screen.findByText('Basement Jam')).nextElementSibling!;
  expect(line.textContent).toContain('Jan 12');
});
