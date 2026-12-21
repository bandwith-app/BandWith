import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';

// Review of #736, M3: after a gig is deleted, the booked subs our email did
// not reach are listed; the others are not. Made-up band (New York area).

const emailed = vi.fn();
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  emailedRequests: (...a: unknown[]) => emailed(...a),
}));

import { TellAfterDeleteHost, armTellAfterDelete, fireTellAfterDelete } from '../TellAfterDelete';
import type { SubToTell } from '../TellSubsSheet';

const ctx = { bandId: 'b1', bandName: 'The Hudson Line', eventId: 'e1', eventTitle: 'Rooftop Session', dateLabel: 'Sat, Jan 23' };
const sub = (id: string, name: string) =>
  ({ deputy: { id: `d-${id}`, name, email: `${id}@example.com`, phone: null }, request: { id, fee_offered: null, token: null, role: null } }) as unknown as SubToTell;

beforeEach(() => emailed.mockReset());

describe('M3: deleting a gig', () => {
  it('lists only the subs not emailed, after this gig is deleted', async () => {
    emailed.mockResolvedValue(new Set(['r2']));
    render(<TellAfterDeleteHost />);
    armTellAfterDelete({ eventId: 'e1', ctx, subs: [sub('r1', 'Sam Okafor'), sub('r2', 'Nina Alvarez')] });
    await act(() => fireTellAfterDelete('another-gig'));
    expect(emailed).not.toHaveBeenCalled();
    await act(() => fireTellAfterDelete('e1'));
    expect(emailed).toHaveBeenCalledWith(['r1', 'r2']);
    expect(await screen.findByText('We didn’t email Sam Okafor. Tell them the gig is off.')).toBeTruthy();
    expect(screen.queryByText(/Nina Alvarez/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByText(/Sam Okafor/)).toBeNull());
  });

  it('everyone emailed, or nobody to email: no sheet', async () => {
    emailed.mockResolvedValue(new Set(['r1']));
    render(<TellAfterDeleteHost />);
    armTellAfterDelete({ eventId: 'e1', ctx, subs: [sub('r1', 'Sam Okafor')] });
    await act(() => fireTellAfterDelete('e1'));
    armTellAfterDelete({ eventId: 'e1', ctx, subs: [] });
    await act(() => fireTellAfterDelete('e1'));
    expect(emailed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
