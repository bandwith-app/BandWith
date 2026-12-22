import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// Audit of #743, M2: a sub who said no to the old date can be asked about the
// new one. Without a change of date they are not offered again.

const invite = vi.fn();
const newDate = vi.fn();
const asked = vi.fn();
vi.mock('@/lib/services/rehearsalSubs', () => ({
  readRehearsalGig: async () => ({ data: 'gig', error: null }),
  listGigSubsForRehearsal: async () => ({ data: [{ deputy_id: 'd1', name: 'Sam Okafor', role: 'Bass', account: true }], error: null }),
  inviteRehearsalSubs: (...a: unknown[]) => invite(...a),
  listNewDateSubs: (...a: unknown[]) => newDate(...a),
}));
vi.mock('@/lib/services/deputies', () => ({ listDeputyRequests: (...a: unknown[]) => asked(...a) }));
vi.mock('@/lib/rehearsalTell', () => ({ openRehearsalTell: vi.fn(), rehearsalWhen: () => '' }));

import { RehearsalSubsSection } from '../RehearsalSubsSection';

beforeEach(() => {
  asked.mockReset().mockResolvedValue({ data: [{ deputy_id: 'd1', status: 'unavailable' }], error: null });
  newDate.mockReset();
  invite.mockReset().mockResolvedValue({ data: [], error: null });
});

describe('a sub who said no', () => {
  it('has Ask again once the date changed, saying it is a new date', async () => {
    newDate.mockResolvedValue({ data: ['d1'], error: null });
    render(<RehearsalSubsSection eventId="reh" bandId="b1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ask Sam Okafor' }));
    expect(screen.getByText('Said no to the old date')).toBeTruthy();
    await waitFor(() => expect(invite).toHaveBeenCalledWith('reh', ['d1']));
  });

  it('is not offered while the date is the same', async () => {
    newDate.mockResolvedValue({ data: [], error: null });
    render(<RehearsalSubsSection eventId="reh" bandId="b1" />);
    await waitFor(() => expect(newDate).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Ask Sam Okafor' })).toBeNull();
  });
});
