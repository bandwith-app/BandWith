import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act, screen } from '@testing-library/react';

// Codex review 12-13 A2: when the device would not store the gig offline,
// the form said nothing (the error escaped) or showed the raw code. It
// stays open with a plain error.
const m = vi.hoisted(() => ({ create: vi.fn(), enqueue: vi.fn(), online: false }));
vi.mock('@/lib/services/events', () => ({ createPersonalGig: m.create, updatePersonalGig: vi.fn() }));
vi.mock('@/lib/offline/syncQueue', () => ({ enqueueMutation: m.enqueue, eventChangeWaiting: async () => false, OFFLINE_SAVE_FAILED: 'BW_NOT_STORED_ON_DEVICE' }));
vi.mock('@/lib/offline/useNetworkStatus', () => ({
  isOfflineError: (e: any) => String(e?.message || e).includes('Failed to fetch'),
  reportNetworkStatus: vi.fn(),
  getIsNetworkOnline: () => m.online,
}));
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));

import { PersonalGigModal } from '../PersonalGigModal';

afterEach(() => cleanup());

const submit = async (onClose: () => void) => {
  const { container } = render(
    <PersonalGigModal isOpen onClose={onClose} userId="u1" initialData={{ title: 'Solo set', eventDate: '2099-01-10' } as any} />,
  );
  await act(async () => {
    fireEvent.submit(container.ownerDocument.querySelector('form')!);
  });
};

describe('PersonalGigModal: not stored on the device', () => {
  it('offline: the form stays open with an error, not the raw code', async () => {
    m.online = false;
    m.enqueue.mockRejectedValue(new Error('BW_NOT_STORED_ON_DEVICE'));
    const onClose = vi.fn();
    await submit(onClose);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(/Failed to save personal gig/)).toBeTruthy();
    expect(screen.queryByText(/BW_NOT_STORED_ON_DEVICE/)).toBeNull();
  });

  it('walk 9 G3: its error is at the top of the form, and the form goes to it', async () => {
    m.online = false;
    m.enqueue.mockRejectedValue(new Error('BW_NOT_STORED_ON_DEVICE'));
    const seen = vi.fn();
    const had = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) { seen(this.textContent); };
    await submit(vi.fn());
    Element.prototype.scrollIntoView = had;
    expect(seen).toHaveBeenCalledWith(expect.stringContaining('Failed to save personal gig'));
  });

  it('the online try loses the signal, the offline fallback is refused: an error, never an escaped rejection', async () => {
    m.online = true;
    m.create.mockResolvedValue({ data: null, error: new Error('TypeError: Failed to fetch') });
    m.enqueue.mockRejectedValue(new Error('BW_NOT_STORED_ON_DEVICE'));
    const onClose = vi.fn();
    await submit(onClose);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(/Failed to save personal gig/)).toBeTruthy();
  });
});
