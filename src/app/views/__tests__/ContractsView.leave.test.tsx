/**
 * Dec 20 feedback 164: a contract (or rider) typed and left with Back was
 * lost: no question, empty fields on reopening. Now Back asks "Save as a
 * draft?", the form keeps a draft on the device, Discard clears it and a
 * real save clears it.
 * Dec 20 feedback 172: the gigs not loaded made "For a band event" vanish
 * without a word; now it says so, with Try again.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, act, waitFor, within } from '@testing-library/react';

const svc = vi.hoisted(() => ({
  listLinkableEvents: vi.fn(),
  createContract: vi.fn(),
  saveContractEdits: vi.fn(),
}));

const existing = {
  id: 'c-1',
  band_id: 'b-1',
  event_id: null,
  title: 'Performance agreement',
  type: 'contract',
  status: 'draft',
  client_name: 'Emma Parker',
  content: 'Two sets of 45 minutes.',
  version: 1,
  created_at: '2026-11-01T10:00:00Z',
};

vi.mock('@/lib/services/contracts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/contracts')>()),
  listContracts: vi.fn(async () => ({ data: [existing], error: null })),
  listLinkableEvents: svc.listLinkableEvents,
  createContract: svc.createContract,
  saveContractEdits: svc.saveContractEdits,
  fetchBandName: vi.fn(async () => 'Velvet Static'),
}));
vi.mock('@/lib/services/contractStart', () => ({ quoteTermsByGig: vi.fn(async () => ({})) }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

vi.setConfig({ testTimeout: 20000 });

import { ContractsView } from '../ContractsView';
import { handleBackFromStack } from '@/lib/backStack';
import { RefusedError } from '@/lib/saveAction';
import { ContractChangedError, listContracts } from '@/lib/services/contracts';
import type { Contract } from '@/lib/services/contracts';

const gig = { id: 'e-1', title: 'Rooftop Session', event_date: '2026-11-16', client_name: null, client_email: null, venue_name: null };

beforeEach(() => {
  localStorage.clear();
  svc.listLinkableEvents.mockReset().mockResolvedValue([gig]);
  svc.createContract.mockReset().mockImplementation(async (f: { title: string }) => ({
    data: { ...existing, id: 'c-2', title: f.title },
    error: null,
  }));
  svc.saveContractEdits.mockReset().mockResolvedValue({ data: existing, error: null });
});
afterEach(cleanup);

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const openNew = async () => {
  if (!screen.queryByTestId('contract-gig-picker')) fireEvent.click(await screen.findByRole('button', { name: 'New contract' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Blank document' }));
  await screen.findByLabelText('Document title *');
};
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const formBack = () => fireEvent.click(screen.getByRole('button', { name: 'Back' }));
const question = () => screen.queryByText('Save as a draft?');

describe('Contracts: leaving the form (164)', () => {
  it('an untouched new contract closes at once', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    await openNew();
    formBack();
    expect(question()).toBeNull();
    await waitFor(() => expect(screen.queryByLabelText('Document title *')).toBeNull(), { timeout: 4000 });
  });

  it('Back asks "Save as a draft?"; Save draft keeps it and reopening a new contract restores it', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    await openNew();
    type('Document title *', 'Performance agreement');
    type('Client / venue *', 'Emma Parker');
    formBack();
    expect(question()).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Keep editing' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Discard' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(screen.queryByLabelText('Document title *')).toBeNull(), { timeout: 4000 });
    // Nothing was created: the draft is on this device.
    expect(svc.createContract).not.toHaveBeenCalled();
    await openNew();
    expect(field('Document title *').value).toBe('Performance agreement');
    expect(field('Client / venue *').value).toBe('Emma Parker');
  });

  it('the system Back asks the same question instead of closing the form', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    await openNew();
    type('Document title *', 'Performance agreement');
    let handled = false;
    act(() => {
      handled = handleBackFromStack();
    });
    expect(handled).toBe(true);
    expect(question()).not.toBeNull();
    expect(screen.getByLabelText('Document title *')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(question()).toBeNull(), { timeout: 4000 });
    expect(field('Document title *').value).toBe('Performance agreement');
  });

  it('a new rider asks too; Discard clears the draft', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    const openRider = async () => {
      if (!screen.queryByTestId('contract-gig-picker')) fireEvent.click(await screen.findByRole('button', { name: 'New contract' }));
      const rider = screen.queryByRole('button', { name: 'Rider' });
      if (rider) fireEvent.click(rider);
      fireEvent.click(await screen.findByRole('button', { name: 'Without a gig' }));
      await screen.findByLabelText('Client / venue *');
    };
    await openRider();
    type('Client / venue *', 'Brooklyn Steel');
    // The draft was written meanwhile (a reload would find it).
    await act(async () => {
      await new Promise((r) => setTimeout(r, 600));
    });
    formBack();
    expect(question()).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByLabelText('Client / venue *')).toBeNull(), { timeout: 4000 });
    await openRider();
    expect(field('Client / venue *').value).toBe('');
  });

  it('a real save clears the draft and closes without asking', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    await openNew();
    type('Document title *', 'Performance agreement');
    type('Client / venue *', 'Emma Parker');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 600));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save for later' }));
    await waitFor(() => expect(screen.queryByLabelText('Document title *')).toBeNull(), { timeout: 4000 });
    expect(question()).toBeNull();
    expect(svc.createContract).toHaveBeenCalledTimes(1);
    await openNew();
    expect(field('Document title *').value).toBe('');
  });

  it('changes to an existing contract ask before Back too', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Performance agreement' }));
    fireEvent.click(await within(await screen.findByRole('dialog', { name: 'Options' })).findByRole('button', { name: 'Edit' }));
    expect(field('Document title *').value).toBe('Performance agreement');
    formBack();
    // Unchanged: it closes at once.
    expect(question()).toBeNull();
    await waitFor(() => expect(screen.queryByLabelText('Document title *')).toBeNull(), { timeout: 4000 });
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Performance agreement' }));
    fireEvent.click(await within(await screen.findByRole('dialog', { name: 'Options' })).findByRole('button', { name: 'Edit' }));
    type('Document title *', 'Performance agreement v2');
    formBack();
    expect(question()).not.toBeNull();
  });
});

describe('Contracts: gigs not loaded (172)', () => {
  it('says the gigs could not be loaded, with Try again, where the choice was', async () => {
    svc.listLinkableEvents.mockRejectedValueOnce(new Error('Failed to fetch'));
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'New contract' }));
    expect(await screen.findByText('Couldn’t load your gigs')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Rooftop Session/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /Rooftop Session/ })).toBeTruthy();
    expect(screen.queryByText('Couldn’t load your gigs')).toBeNull();
  });
});

describe('Contracts: a navigation that was asked about (164, Dec 21 review)', () => {
  it('Discard on a navigation question closes the form and lets the move run once', async () => {
    const { runGuarded } = await import('@/lib/unsavedGuard');
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    await openNew();
    type('Document title *', 'Performance agreement');
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(go).not.toHaveBeenCalled();
    expect(question()).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(go).toHaveBeenCalledTimes(1), { timeout: 4000 });
    await waitFor(() => expect(screen.queryByLabelText('Document title *')).toBeNull(), { timeout: 4000 });
    // Nothing dirty is left: the next move runs at once.
    const go2 = vi.fn();
    act(() => runGuarded(go2));
    expect(go2).toHaveBeenCalledTimes(1);
  });
});

describe('a document this person may no longer change (219)', () => {
  const kept = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i)!)).join();
  it('refused: the saved title, read-only, no Save, Ask an admin; Back closes without asking', async () => {
    svc.saveContractEdits.mockResolvedValue({ data: null, error: new RefusedError('This change wasn\'t saved: only band admins can manage contracts and riders.') });
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /^Actions for/ }));
    fireEvent.click(await within(await screen.findByRole('dialog', { name: 'Options' })).findByRole('button', { name: 'Edit' }));
    await screen.findByLabelText('Document title *');
    type('Document title *', 'Festival agreement');
    // The draft is on the device already when Save is refused.
    await waitFor(() => expect(kept()).toContain('Festival agreement'), { timeout: 4000 });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('button', { name: 'Ask an admin' })).toBeTruthy();
    expect(field('Document title *').value).toBe('Performance agreement');
    expect(field('Document title *').matches(':disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    formBack();
    expect(question()).toBeNull();
    await waitFor(() => expect(screen.queryByLabelText('Document title *')).toBeNull(), { timeout: 4000 });
    // Opened again: as saved, no draft of what was refused.
    fireEvent.click(await screen.findByRole('button', { name: /^Actions for/ }));
    fireEvent.click(await within(await screen.findByRole('dialog', { name: 'Options' })).findByRole('button', { name: 'Edit' }));
    expect(field('Document title *').value).toBe('Performance agreement');
    expect(field('Document title *').matches(':disabled')).toBe(false);
  });

  it('changed by someone else, mine sent over it, then refused: their version, read-only', async () => {
    const theirs = { ...existing, title: 'Agreement, revised', content: 'Three sets.' };
    svc.saveContractEdits
      .mockResolvedValueOnce({ data: null, error: new ContractChangedError(theirs as unknown as Contract) })
      .mockResolvedValueOnce({ data: null, error: new RefusedError('This change wasn’t saved.') });
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /^Actions for/ }));
    fireEvent.click(await within(await screen.findByRole('dialog', { name: 'Options' })).findByRole('button', { name: 'Edit' }));
    await screen.findByLabelText('Document title *');
    type('Document title *', 'Festival agreement');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    // Changed meanwhile: still mine to decide, so what I typed stays and can be edited.
    fireEvent.click(await screen.findByRole('button', { name: 'Save mine instead' }));
    expect(field('Document title *').value).toBe('Festival agreement');
    await screen.findByRole('button', { name: 'Ask an admin' });
    expect(field('Document title *').value).toBe('Agreement, revised');
    expect(field('Document title *').matches(':disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save mine instead' })).toBeNull();
    formBack();
    expect(question()).toBeNull();
  });
});

describe('Contracts: the device can’t store the draft', () => {
  it('Save draft keeps the form open with the text, and says why', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    await openNew();
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    try {
      type('Document title *', 'Performance agreement');
      formBack();
      fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
      expect(await screen.findByText(/couldn’t keep the draft/)).toBeTruthy();
      await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
      expect(field('Document title *').value).toBe('Performance agreement');
    } finally {
      full.mockRestore();
    }
  });
});

// Audit Dec 22 (M3): the band switched while its documents were still on their way.
describe('Contracts: the band switched while it is open', () => {
  it('the first band’s documents never land under the other, even late', async () => {
    let late: (v: unknown) => void = () => {};
    vi.mocked(listContracts)
      .mockImplementationOnce(() => new Promise((r) => (late = r)) as never)
      .mockResolvedValueOnce({ data: [{ ...existing, id: 'c-9', band_id: 'b-2', title: 'Rooftop agreement' }], error: null } as never);
    const { rerender } = render(<ContractsView onBack={() => {}} bandId="b-1" />);
    rerender(<ContractsView onBack={() => {}} bandId="b-2" />);
    await screen.findAllByText('Rooftop agreement');
    await act(async () => late({ data: [existing], error: null }));
    expect(screen.queryByText('Performance agreement')).toBeNull();
    expect(screen.getAllByText('Rooftop agreement').length).toBeGreaterThan(0);
  });

  it('what it was opened with (the first band’s quote) is not put in the other band’s form', async () => {
    const prefill = { eventId: 'e-1', eventName: 'Rooftop Session', clientName: 'Emma Parker', clientEmail: '', eventDate: '2026-11-16', notes: '' };
    const { rerender } = render(<ContractsView onBack={() => {}} bandId="b-1" prefill={prefill} />);
    expect((await screen.findByTestId('contract-paper')).textContent).toContain('Rooftop Session');
    rerender(<ContractsView onBack={() => {}} bandId="b-2" prefill={prefill} />);
    await waitFor(() => expect(screen.queryByTestId('contract-form')).toBeNull(), { timeout: 4000 });
  });
});
