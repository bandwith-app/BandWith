/**
 * Dec 20 feedback 271, 272, 316: Publish's error stays by the Publish button
 * (not at the top of the form, out of sight), in words, with Try again; a
 * poll saved whose notices failed says the band was not told, with Send it again.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup, within } from '@testing-library/react';

const bandA = {
  id: 'bA',
  name: 'Band A',
  members: [{ user_id: 'ann', profile: { full_name: 'Ann Alto' } }, { user_id: 'admin', profile: { full_name: 'Alex Admin' } }],
};
const rosterCalls = vi.hoisted(() => [] as string[]);
const pickerBands = vi.hoisted(() => [] as (string | undefined)[]);
const roster = vi.hoisted(() => ({ pending: false, fail: false }));

vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: bandA, refreshMembers: () => {} }),
}));
vi.mock('@/lib/services/bands', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/bands')>()),
  getBandRoster: async (bandId: string) => {
    rosterCalls.push(bandId);
    if (roster.pending) return new Promise(() => {});
    if (roster.fail) return { data: null, error: new Error('network') };
    return {
      data: bandId === 'bB'
        ? [{ user_id: 'bob', profile: { full_name: 'Bob Bass' } }, { user_id: 'admin', profile: { full_name: 'Alex Admin' } }]
        : [],
      error: null,
    };
  },
}));
vi.mock('@/app/components/ui/SongPicker', () => ({
  SongPicker: (p: { bandId?: string }) => {
    pickerBands.push(p.bandId);
    return <div data-testid="song-picker">{p.bandId}</div>;
  },
}));
vi.mock('@/lib/bandAvailability', async (orig) => ({
  ...(await orig<typeof import('@/lib/bandAvailability')>()),
  useBandFreeDays: () => null,
  useCandidateFreeCounts: () => new Map(),
}));
vi.mock('./../useFocusSuggestions', () => ({ useFocusSuggestions: () => ({ ready: true, songs: [] }) }));
const publish = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => ({ data: null as unknown, error: null as unknown })));
vi.mock('@/lib/services/rehearsalPolls', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalPolls')>()),
  createOrPublishAdminPoll: (...a: unknown[]) => publish(...a),
}));

import { RehearsalPollModal } from '../RehearsalPollModal';
import { reportNetworkStatus } from '@/lib/offline/networkState';

const fillAndPublish = async () => {
  render(<RehearsalPollModal isOpen onClose={() => {}} bandId="bA" adminId="admin" onShowToast={toast} />);
  await act(async () => {});
  fireEvent.click(screen.getByRole('button', { name: /^Name and notes/ }));
  for (const f of screen.getAllByLabelText('Poll title') as HTMLInputElement[]) fireEvent.change(f, { target: { value: 'Extra rehearsal' } });
  const btn = (screen.getAllByRole('button', { name: /Publish poll/ }) as HTMLButtonElement[]).find((b) => !b.disabled)!;
  await act(async () => { fireEvent.click(btn); });
  return btn;
};
const toast = vi.fn();

afterEach(() => {
  cleanup();
  toast.mockClear();
});

describe('publish poll: errors by the button', () => {
  it('a refused publish is said in words next to Publish, with Ask an admin (a permission refusal)', async () => {
    publish.mockReset();
    publish.mockResolvedValueOnce({ data: null, error: { message: 'new row violates row-level security policy for table "rehearsal_polls"', code: '42501' } });
    const btn = await fillAndPublish();
    const alert = screen.getAllByRole('alert').find((a) => /Failed to publish poll/.test(a.textContent ?? ''))!;
    expect(alert).toBeTruthy();
    expect(alert.textContent).toContain('Failed to publish poll. Only band admins can do this.');
    expect(screen.queryByText(/row-level/)).toBeNull();
    // Right above the button, in the same bar.
    expect(alert.parentElement?.parentElement?.contains(btn) || alert.parentElement?.contains(btn)).toBe(true);
    // Hub review of 316: retrying a permission refusal never helps.
    expect(within(alert).getByRole('button', { name: 'Ask an admin' })).toBeTruthy();
  });

  it('saved but nobody told: no "published to band!", the band wasn’t told, Send it again', async () => {
    const saved = { id: '0b9a1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d', band_id: 'bA', title: 'Extra rehearsal' };
    publish.mockReset();
    publish.mockResolvedValueOnce({ data: saved, error: Object.assign(new Error('x'), { code: 'poll_notify_failed' }) });
    publish.mockResolvedValueOnce({ data: saved, error: null });
    await fillAndPublish();
    expect(toast).not.toHaveBeenCalled();
    const alert = screen.getAllByRole('alert').find((a) => /wasn’t told/.test(a.textContent ?? ''))!;
    expect(alert.textContent).toContain('Poll saved. The band wasn’t told.');
    await act(async () => { fireEvent.click(within(alert).getByRole('button', { name: 'Send it again' })); });
    expect(publish).toHaveBeenCalledTimes(2);
    expect(toast).toHaveBeenCalledWith('Rehearsal availability poll published to band!', 'success');
  });
});

describe('publish poll: the error follows the form (Dec 21 review)', () => {
  it('changing the slots clears a refused publish', async () => {
    publish.mockReset();
    publish.mockResolvedValueOnce({ data: null, error: { message: 'x', code: '42501' } });
    await fillAndPublish();
    expect(screen.getAllByRole('alert').some((a) => /Failed to publish poll/.test(a.textContent ?? ''))).toBe(true);
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Remove slot' })[0]); });
    expect(screen.queryAllByRole('alert').some((a) => /Failed to publish poll/.test(a.textContent ?? ''))).toBe(false);
  });

  it('re-review: "The band wasn’t told" stays when a slot changes (Send it again is the only way)', async () => {
    const saved = { id: '0b9a1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d', band_id: 'bA', title: 'Extra rehearsal' };
    publish.mockReset();
    publish.mockResolvedValueOnce({ data: saved, error: Object.assign(new Error('x'), { code: 'poll_notify_failed' }) });
    await fillAndPublish();
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Remove slot' })[0]); });
    expect(screen.getAllByRole('alert').some((a) => /wasn’t told/.test(a.textContent ?? ''))).toBe(true);
  });
});

describe('publish poll with the phone’s text enlarged', () => {
  it('with signal who is told scrolls with the page; with none, "Keep this page open" stays by the button', async () => {
    document.body.classList.add('bw-large-text');
    try {
      render(<RehearsalPollModal isOpen onClose={() => {}} bandId="bA" adminId="admin" onShowToast={toast} />);
      await act(async () => {});
      const inPage = (line: HTMLElement) => !!line.closest('[data-above-button-slot]');
      expect(screen.getAllByText(/gets? a notification to vote/).some(inPage)).toBe(true);
      await act(async () => reportNetworkStatus(false));
      const off = screen.getAllByText(/Keep this page open/);
      expect(off.map(inPage)).not.toContain(true);
      expect(off.some((line) => !!line.closest('.bw-poll-cta'))).toBe(true);
    } finally {
      reportNetworkStatus(true);
      document.body.classList.remove('bw-large-text');
    }
  });
});

describe('publish poll: no way back to "New rehearsal" with the same poll', () => {
  const back = () => act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  const open = async (onScheduleDirectly: () => void, onClose: () => void) => {
    render(<RehearsalPollModal isOpen onClose={onClose} bandId="bA" adminId="admin" onShowToast={toast} onScheduleDirectly={onScheduleDirectly} />);
    await act(async () => {});
  };
  const send = async () => {
    const btn = (screen.getAllByRole('button', { name: /Publish poll/ }) as HTMLButtonElement[]).find((b) => !b.disabled)!;
    await act(async () => { fireEvent.click(btn); });
  };

  it('while it is publishing, Back waits', async () => {
    publish.mockReset();
    publish.mockReturnValueOnce(new Promise(() => {}) as never);
    const direct = vi.fn(), close = vi.fn();
    await open(direct, close);
    await send();
    await back();
    expect(direct).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    for (const b of screen.queryAllByRole('button', { name: 'Schedule directly' })) expect((b as HTMLButtonElement).disabled).toBe(true);
  });

  it('saved already (nobody told): Back closes, nothing to schedule over it', async () => {
    publish.mockReset();
    publish.mockResolvedValueOnce({ data: { id: '0b9a1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d', band_id: 'bA' }, error: Object.assign(new Error('x'), { code: 'poll_notify_failed' }) });
    const direct = vi.fn(), close = vi.fn();
    await open(direct, close);
    await send();
    expect(screen.queryByRole('button', { name: 'Schedule directly' })).toBeNull();
    await back();
    expect(direct).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });
});
