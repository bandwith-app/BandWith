import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';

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
const toast = vi.fn();
vi.mock('@/lib/appToast', () => ({ showAppToast: (...a: unknown[]) => toast(...a) }));

import { RehearsalSubsSection } from '../RehearsalSubsSection';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';

beforeEach(() => {
  toast.mockReset();
  __resetDeviceAccount();
  setDeviceAccount('A');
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

// Train 3 review, low 2 and 3.
describe('the answer to Ask', () => {
  const tap = async () => {
    newDate.mockResolvedValue({ data: [], error: null });
    asked.mockResolvedValue({ data: [], error: null });
    let answer!: (v: unknown) => void;
    invite.mockReturnValue(new Promise((r) => { answer = r; }));
    render(<RehearsalSubsSection eventId="reh" bandId="b1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ask Sam Okafor' }));
    return answer;
  };
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });

  it.each([
    ['asked', { data: [], error: null }],
    ['failed', { data: [], error: { code: '57014', message: 'statement timeout' } }],
  ])('says nothing to the next account (%s)', async (_n, answered) => {
    const answer = await tap();
    setDeviceAccount(null);
    setDeviceAccount('B');
    answer(answered);
    await settle();
    expect(toast).not.toHaveBeenCalled();
  });

  it('says why when the gig or the rehearsal is off, and reads the list again', async () => {
    const answer = await tap();
    const reads = asked.mock.calls.length;
    answer({ data: [], error: { code: '22023', message: 'This rehearsal is off or over' } });
    await settle();
    expect(toast).toHaveBeenCalledWith('Sam Okafor wasn’t asked: the gig or the rehearsal is off, over, or still a draft or a quote.', 'error');
    expect(asked.mock.calls.length).toBe(reads + 1);
  });

  it('any other failure can be tried again', async () => {
    const answer = await tap();
    answer({ data: [], error: { code: '57014', message: 'statement timeout' } });
    await settle();
    expect(toast).toHaveBeenCalledWith('Couldn’t ask Sam Okafor. Try again.', 'error');
  });
});
