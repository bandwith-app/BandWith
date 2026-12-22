/**
 * Dec 20 feedback 316 (personal gigs): the Paid switch and "Notify the
 * admin" say what went wrong in words, never the server's own text.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';

const m = vi.hoisted(() => ({ res: { data: null as unknown, error: null as unknown } }));
vi.mock('@/lib/supabase', () => {
  const b: any = new Proxy(function () {}, {
    get: (_t, prop) => {
      if (prop === 'then') {
        const p = Promise.resolve(m.res);
        return p.then.bind(p);
      }
      return b;
    },
    apply: () => b,
  });
  return { supabase: { from: () => b } };
});

import { PaidToggleRow, ScheduleConflictCard } from '../PersonalGigParts';

afterEach(cleanup);
const RAW = 'new row violates row-level security policy for table "events"';

describe('personal gig parts: errors in words (316)', () => {
  it('Paid refused: a translated reason, not the server text', async () => {
    m.res = { data: null, error: { message: RAW, code: '42501' } };
    render(<PaidToggleRow eventId="e1" initial="pending" />);
    fireEvent.click(screen.getByRole('switch', { name: 'Paid' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('This gig could not be updated.');
    expect(alert.textContent).not.toMatch(/row-level/);
  });

  it('Notify the admin refused: a translated reason, not the server text', async () => {
    const onNotify = vi.fn(async () => {
      throw { message: RAW, code: '42501' };
    });
    render(
      <ScheduleConflictCard
        conflict={{ id: 2, eventId: 'e2', band_id: 'b1', band_name: 'Velvet Static', title: 'Rooftop', status: 'CONFIRMED', date: '2099-01-10', time: '20:00', location: '', members: [], color: '' } as any}
        onNotify={onNotify}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /NOTIFY/ }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Could not notify the admin.');
    expect(alert.textContent).not.toMatch(/row-level/);
  });
});
