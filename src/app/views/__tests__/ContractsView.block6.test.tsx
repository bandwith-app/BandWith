/**
 * 12-20 feedback, block 6 (Contracts & docs), on the screen:
 * #162 another gig empties the previous client's email and title;
 * #165 "Prepare contract" from a quote starts from the quote's terms;
 * #166 Mark as signed has Undo and a place for the signed copy;
 * #167 the send screen opens on the ways to send, the email only for Email;
 * #168 a contract changed after sending says so and offers Send again;
 * #169 opened from a gig, its contract opens;
 * #170 the gig moved: the contract says so and offers to update it;
 * #171 a new document opens at once, in the right tab, with a message.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

const h = vi.hoisted(() => ({ rows: [] as any[], updates: [] as { id: string; patch: any }[], gigDates: {} as Record<string, string | null> }));

vi.mock('@/lib/services/contracts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/contracts')>()),
  listContracts: vi.fn(async () => ({ data: h.rows, error: null })),
  listLinkableEvents: vi.fn(async () => [
    { id: 'e-1', title: 'Rooftop Session', event_date: '2026-11-16', client_name: 'Aurora Events', client_email: 'events@aurora.example', venue_name: null },
    { id: 'e-2', title: 'Tech Summit Afterparty', event_date: '2026-12-04', client_name: 'Northwind', client_email: null, venue_name: null },
  ]),
  linkedGigDates: vi.fn(async () => h.gigDates),
  fetchBandName: vi.fn(async () => 'Velvet Static'),
  createContract: vi.fn(async (input: any) => ({
    data: { id: 'new-1', band_id: 'b-1', type: input.type, title: input.title, status: 'draft', client_name: input.clientName, created_at: '2026-12-20T10:00:00Z' },
    error: null,
  })),
  markContractSigned: vi.fn(async (id: string) => ({ data: { ...h.rows.find((r) => r.id === id), status: 'signed', signed_at: '2026-12-20T10:00:00Z' }, error: null })),
  updateContract: vi.fn(async (id: string, patch: any) => {
    h.updates.push({ id, patch });
    return { data: { ...h.rows.find((r) => r.id === id), ...patch }, error: null };
  }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { ContractsView } from '../ContractsView';

// A form full of fields on a busy machine: the first render can take a few seconds.
vi.setConfig({ testTimeout: 30000 });

const wedding = {
  id: 'c-1',
  band_id: 'b-1',
  event_id: 'e-9',
  title: 'Wedding agreement',
  type: 'contract',
  status: 'sent',
  event_name: 'Hudson Valley Wedding',
  event_date: '2026-11-21',
  client_name: 'Emma Parker',
  client_email: null,
  sent_at: '2026-11-01T10:00:00Z',
  created_at: '2026-11-01T10:00:00Z',
};
const rider = { id: 'r-1', band_id: 'b-1', event_id: null, title: 'Stage rider', type: 'rider', status: 'draft', client_name: 'Glenwood Manor', created_at: '2026-10-01T10:00:00Z' };

const toasts: { message: string; type: string; action?: { label: string; onClick: () => unknown } }[] = [];
const onToast = (e: Event) => toasts.push((e as CustomEvent).detail);

beforeEach(() => {
  h.rows = [wedding, rider];
  h.updates = [];
  h.gigDates = {};
  toasts.length = 0;
  window.addEventListener('bw:toast', onToast);
});
afterEach(() => {
  window.removeEventListener('bw:toast', onToast);
  cleanup();
});

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

describe('Contracts & docs · block 6', () => {
  it('#162 picking another gig replaces the previous client\'s email and the title', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create document' }));
    fireEvent.click(await screen.findByRole('button', { name: /Rooftop Session/ }));
    expect(field('Client email').value).toBe('events@aurora.example');
    fireEvent.click(screen.getByRole('button', { name: /Tech Summit Afterparty/ }));
    expect(field('Client email').value).toBe('');
    expect(field('Document title *').value).toBe('Performance agreement · Tech Summit Afterparty');
    expect(field('Client / venue *').value).toBe('Northwind');
    expect(screen.getByText('Not in the gig, add it')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'None' }));
    expect(field('Event name').value).toBe('');
  });

  it('#165 Prepare contract from a quote starts from the quote\'s fee, deposit, place and cancellation', async () => {
    const { quoteContractTerms } = await import('@/lib/contractForm');
    const fromQuote = quoteContractTerms({
      currency: 'USD', total: 3600, depositRequired: true, depositPercentage: 30, eventDate: '2026-11-21', venueName: 'Glenwood Manor', cancellationPolicy: 'flexible',
    });
    render(
      <ContractsView
        onBack={() => {}}
        bandId="b-1"
        prefill={{ eventId: null, eventName: 'Hudson Valley Wedding', clientName: 'Emma Parker', clientEmail: 'emma@example.com', eventDate: '2026-11-21', fromQuote }}
      />,
    );
    const notes = (await screen.findByLabelText('Notes & terms')) as HTMLTextAreaElement;
    expect(notes.value).toContain('$3,600');
    expect(notes.value).toContain('$1,080');
    expect(notes.value).not.toContain('non-refundable');
    const card = screen.getByTestId('from-quote');
    expect(within(card).getByText('$3,600')).toBeTruthy();
    expect(within(card).getByText('30% · $1,080')).toBeTruthy();
    expect(within(card).getByText('Nov 21 · Glenwood Manor')).toBeTruthy();
  });

  it('#166 Mark as signed: a toast with Undo, then Attach the signed copy', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByText('Wedding agreement'));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as signed' }));
    await waitFor(() => expect(toasts.some((x) => x.message === 'Marked as signed' && x.action?.label === 'Undo')).toBe(true));
    expect(await screen.findByRole('button', { name: 'Attach the signed copy' })).toBeTruthy();
    await toasts.find((x) => x.action)!.action!.onClick();
    expect(h.updates.at(-1)).toEqual({ id: 'c-1', patch: { status: 'sent', signed_at: null } });
  });

  it('#167 the send screen opens on Email, WhatsApp and the PDF preview; no email is needed for WhatsApp', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByText('Wedding agreement'));
    fireEvent.click(await screen.findByRole('button', { name: 'Resend' }));
    const sheet = await screen.findByTestId('contract-send');
    expect(screen.getByText('Send to Emma Parker')).toBeTruthy();
    const ways = within(sheet).getByRole('group', { name: 'How to send it' });
    const buttons = within(ways).getAllByRole('button').map((b) => b.textContent);
    expect(buttons).toEqual(['Email', 'WhatsApp']);
    expect((within(ways).getByRole('button', { name: 'WhatsApp' }) as HTMLButtonElement).disabled).toBe(false);
    expect(within(sheet).getByRole('button', { name: 'Preview the PDF' })).toBeTruthy();
    // The ways to send come before the address and the message.
    const order = sheet.textContent ?? '';
    expect(order.indexOf('WhatsApp')).toBeLessThan(order.indexOf('Client email'));
    expect(screen.queryByRole('button', { name: 'Share PDF' })).toBeNull();
  });

  it('#168 a contract changed after sending says so and offers Send again', async () => {
    h.rows = [{ ...wedding, status: 'draft' }];
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    expect(await screen.findByText('Changed')).toBeTruthy();
    fireEvent.click(screen.getByText('Wedding agreement'));
    expect(await screen.findByTestId('changed-after-sending')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send again' })).toBeTruthy();
  });

  it('#169 opened from a gig, its contract opens', async () => {
    h.rows = [{ ...wedding, status: 'signed', signed_at: '2026-11-10T10:00:00Z' }, rider];
    render(<ContractsView onBack={() => {}} bandId="b-1" openForEvent="e-9" />);
    // The document's own screen, with what only it shows.
    expect(await screen.findByText('Document type')).toBeTruthy();
    expect(screen.getAllByText('Wedding agreement').length).toBeGreaterThan(1);
  });

  it('#170 the gig moved: the contract says so and offers Update and send again', async () => {
    h.gigDates = { 'e-9': '2026-11-28' };
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByText('Wedding agreement'));
    const moved = await screen.findByTestId('gig-moved');
    expect(moved.textContent).toContain('The gig moved to Nov 28, 2026.');
    fireEvent.click(within(moved).getByRole('button', { name: 'Update and send again' }));
    await waitFor(() => expect(h.updates.at(-1)?.patch).toMatchObject({ event_date: '2026-11-28', status: 'draft' }));
    expect(await screen.findByTestId('contract-send')).toBeTruthy();
  });

  it('#171 a document created with the Riders tab on opens at once in its tab, with a message', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /^Riders/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Create document' }));
    fireEvent.change(field('Document title *'), { target: { value: 'Gala agreement' } });
    fireEvent.change(field('Client / venue *'), { target: { value: 'Emma Parker' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create contract' }));
    await waitFor(() => expect(toasts.some((x) => x.message === 'Contract created')).toBe(true));
    expect(await screen.findByText('Document type')).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Documents (2)' })).toBeTruthy();
  });
});
