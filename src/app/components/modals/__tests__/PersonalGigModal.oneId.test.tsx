import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act, waitFor } from '@testing-library/react';

// Codex review 12-13 A5: the online create carried no id; after the 4.5 s
// race the request was not cancelled and the offline fallback queued a
// create with a fresh id, so a late answer made two gigs. Both attempts
// must carry the same id.
const m = vi.hoisted(() => ({ create: vi.fn(), enqueue: vi.fn(), update: vi.fn(), waiting: false }));
vi.mock('@/lib/services/events', () => ({ createPersonalGig: m.create, updatePersonalGig: m.update }));
vi.mock('@/lib/offline/syncQueue', () => ({ enqueueMutation: m.enqueue, eventChangeWaiting: async () => m.waiting, OFFLINE_SAVE_FAILED: 'BW_NOT_STORED_ON_DEVICE' }));
vi.mock('@/lib/offline/useNetworkStatus', () => ({
  isOfflineError: (e: any) => String(e?.message || e).includes('offline'),
  reportNetworkStatus: vi.fn(),
  getIsNetworkOnline: () => true,
}));
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));

import { PersonalGigModal } from '../PersonalGigModal';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('PersonalGigModal: one id for every attempt at a new gig', () => {
  it('the online try and the offline fallback after a timeout use the same id', async () => {
    vi.useFakeTimers();
    m.create.mockImplementation(() => new Promise(() => {})); // hangs
    m.enqueue.mockResolvedValue('q1');
    const { container } = render(
      <PersonalGigModal isOpen onClose={vi.fn()} userId="u1" initialData={{ title: 'Solo set', eventDate: '2099-01-10' } as any} />,
    );
    const form = container.ownerDocument.querySelector('form')!;
    await act(async () => {
      fireEvent.submit(form);
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(m.create).toHaveBeenCalledTimes(1);
    const id = m.create.mock.calls[0][0].id;
    expect(typeof id).toBe("string");
    expect(id).toBeTruthy();
    expect(m.enqueue).toHaveBeenCalledWith('create_event', expect.objectContaining({ clientId: id }), expect.any(String), { owner: 'u1' });
  });
});

describe('PersonalGigModal: the answer lost, said in the phone’s language (iPhone)', () => {
  it('kept under the id it was sent with: saving it again would make a second gig', async () => {
    m.create.mockReset().mockResolvedValue({ data: null, error: Object.assign(new Error('TypeError: La connessione di rete è stata persa.'), { cause: { message: 'TypeError: La connessione di rete è stata persa.', code: '', details: '', hint: '' } }) });
    m.enqueue.mockReset().mockResolvedValue('q3');
    const onClose = vi.fn();
    const { container } = render(
      <PersonalGigModal isOpen onClose={onClose} userId="u1" initialData={{ title: 'Solo set', eventDate: '2099-01-10' } as any} />,
    );
    await act(async () => {
      fireEvent.submit(container.ownerDocument.querySelector('form')!);
    });
    await waitFor(() => expect(m.enqueue).toHaveBeenCalledWith('create_event', expect.objectContaining({ clientId: m.create.mock.calls[0][0].id }), expect.any(String), { owner: 'u1' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});

describe('PersonalGigModal: an earlier change of the gig still waits', () => {
  it('the new one goes behind it, not straight to the server', async () => {
    m.waiting = true;
    m.enqueue.mockReset().mockResolvedValue('q2');
    const { container } = render(
      <PersonalGigModal isOpen onClose={vi.fn()} userId="u1" initialData={{ id: 'e1', title: 'Solo set', eventDate: '2099-01-10' } as any} />,
    );
    await act(async () => {
      fireEvent.submit(container.ownerDocument.querySelector('form')!);
    });
    await waitFor(() => expect(m.enqueue).toHaveBeenCalledWith('update_event', expect.objectContaining({ eventId: 'e1' }), undefined, { owner: 'u1' }));
    expect(m.update).not.toHaveBeenCalled();
    m.waiting = false;
  });
});
