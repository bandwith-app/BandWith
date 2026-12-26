/**
 * Dec 20 feedback 22, 111, 316 (personal gigs): a half-filled personal gig
 * asks before it is lost (X, Cancel, Back) and keeps a draft like band
 * gigs; a save says "Saved"; a refusal is said in words, never the
 * server's text; a venue never filled is not shown as "TBD".
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent, act, screen, waitFor, within } from '@testing-library/react';

const m = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), enqueue: vi.fn() }));
vi.mock('@/lib/services/events', () => ({ createPersonalGig: m.create, updatePersonalGig: m.update }));
vi.mock('@/lib/offline/syncQueue', () => ({ enqueueMutation: m.enqueue, eventChangeWaiting: async () => false, OFFLINE_SAVE_FAILED: 'BW_NOT_STORED_ON_DEVICE' }));
vi.mock('@/lib/offline/useNetworkStatus', () => ({
  isOfflineError: () => false,
  reportNetworkStatus: vi.fn(),
  getIsNetworkOnline: () => true,
}));
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({
  VenueAutocomplete: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Venue" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { PersonalGigModal } from '../PersonalGigModal';
import { handleBackFromStack } from '@/lib/backStack';
import { APP_TOAST_EVENT, type AppToast } from '@/lib/appToast';

const toasts: AppToast[] = [];
const onToast = (e: Event) => toasts.push((e as CustomEvent<AppToast>).detail);
beforeEach(() => {
  localStorage.clear();
  toasts.length = 0;
  window.addEventListener(APP_TOAST_EVENT, onToast);
});
afterEach(() => {
  cleanup();
  window.removeEventListener(APP_TOAST_EVENT, onToast);
  vi.clearAllMocks();
});

const title = () => screen.getByPlaceholderText('e.g. Solo acoustic set @ The Blue Room') as HTMLInputElement;
const open = (onClose = vi.fn(), initialData: any = null) =>
  render(<PersonalGigModal isOpen onClose={onClose} userId="u1" initialData={initialData} />);

describe('personal gig: leaving keeps a draft (22)', () => {
  it('untouched: X closes at once', () => {
    const onClose = vi.fn();
    open(onClose);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('typed: X asks "Save as a draft?"; Save draft closes and the draft comes back on reopening', async () => {
    const onClose = vi.fn();
    open(onClose);
    fireEvent.change(title(), { target: { value: 'Vocal lesson' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    const q = await screen.findByRole('dialog', { name: 'Save as a draft?' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(q).getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    cleanup();
    open();
    expect(title().value).toBe('Vocal lesson');
  });

  it('Cancel and system Back ask too; Discard closes and drops the draft', async () => {
    const onClose = vi.fn();
    open(onClose);
    fireEvent.change(title(), { target: { value: 'Vocal lesson' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    let q = await screen.findByRole('dialog', { name: 'Save as a draft?' });
    fireEvent.click(within(q).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save as a draft?' })).toBeNull());
    act(() => {
      handleBackFromStack();
    });
    q = await screen.findByRole('dialog', { name: 'Save as a draft?' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(q).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    cleanup();
    open();
    expect(title().value).toBe('');
  });
});

describe('personal gig: saving (111, 316)', () => {
  it('creating says "Saved"', async () => {
    m.create.mockResolvedValue({ data: { id: 'g1' }, error: null });
    const onClose = vi.fn();
    open(onClose);
    fireEvent.change(title(), { target: { value: 'Vocal lesson' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create personal gig' }));
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toasts.some((x) => x.message === 'Saved' && x.type === 'success')).toBe(true);
  });

  it('a refused save is said in words, not the server text, and the form stays', async () => {
    m.update.mockResolvedValue({ data: null, error: { message: 'new row violates row-level security policy', code: '42501' } });
    const onClose = vi.fn();
    open(onClose, { id: 'g1', title: 'Vocal lesson', eventDate: '2099-01-10' });
    fireEvent.change(title(), { target: { value: 'Voice lesson' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    });
    expect(await screen.findByText(/Failed to save personal gig/)).toBeTruthy();
    expect(screen.queryByText(/row-level/)).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('a venue never filled ("TBD" on the gig page) opens empty', () => {
    open(vi.fn(), { id: 'g1', title: 'Vocal lesson', eventDate: '2099-01-10', venueName: 'TBD' });
    expect((screen.getByLabelText('Venue') as HTMLInputElement).value).toBe('');
  });
});

describe('personal gig: its own save running (Dec 21 review)', () => {
  it('X opens no question while the create is pending; after it fails the typed text is still there', async () => {
    let fail: (e: Error) => void = () => {};
    m.create.mockReturnValue(new Promise((_, rej) => { fail = rej; }));
    const onClose = vi.fn();
    open(onClose);
    fireEvent.change(title(), { target: { value: 'Vocal lesson' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create personal gig' }));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Save as a draft?' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      fail(new Error('boom'));
    });
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(title().value).toBe('Vocal lesson');
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('personal gig: the device can’t store the draft', () => {
  it('Save draft keeps the form open with the text, and says why', async () => {
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    try {
      const onClose = vi.fn();
      open(onClose);
      fireEvent.change(title(), { target: { value: 'Vocal lesson' } });
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      const q = await screen.findByRole('dialog', { name: 'Save as a draft?' });
      fireEvent.click(within(q).getByRole('button', { name: 'Save draft' }));
      expect(await within(q).findByText(/couldn’t keep the draft/)).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();
      fireEvent.click(within(q).getByRole('button', { name: 'Keep editing' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save as a draft?' })).toBeNull());
      expect(title().value).toBe('Vocal lesson');
    } finally {
      full.mockRestore();
    }
  });
});

// 12-26: a column of bare fields, where New gig has cards.
describe('personal gig: the rows of New gig', () => {
  it('date, times, place and name in one card, fee and notes in "Add only if you need it"', () => {
    open(vi.fn());
    const name = screen.getByLabelText('Name');
    const card = name.closest('.bg-card') as HTMLElement;
    for (const row of ['Date', 'Starts', 'Ends', 'Place']) expect(within(card).getByText(row)).toBeTruthy();
    const extras = screen.getByLabelText('Your fee').closest('.bg-card');
    expect(extras).not.toBe(card);
    expect(screen.getByLabelText('Notes').closest('.bg-card')).toBe(extras);
    expect(screen.getByText('Add only if you need it')).toBeTruthy();
  });

  it('the missing name is said, until it is there', () => {
    open(vi.fn());
    expect(screen.getByText('Required')).toBeTruthy();
    fireEvent.change(title(), { target: { value: 'Vocal lesson' } });
    expect(screen.queryByText('Required')).toBeNull();
  });
});
