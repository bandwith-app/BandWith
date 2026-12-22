/**
 * Dec 22: contracts in fewer steps. A new one starts from its gig, already filled in (the accepted
 * quote's money when there is one); only what the app doesn't know is asked; Send saves it and opens the
 * ways to send it. The list and the document say where it stands in words, with one next thing to do.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

const h = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  gigs: vi.fn(),
  terms: vi.fn(),
  create: vi.fn(),
  gig: vi.fn(),
}));

vi.mock('@/lib/services/contracts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/contracts')>()),
  listContracts: vi.fn(async () => ({ data: h.rows, error: null })),
  listLinkableEvents: h.gigs,
  linkedGigDates: vi.fn(async () => ({})),
  linkedGig: h.gig,
  createContract: h.create,
  fetchBandName: vi.fn(async () => 'Velvet Static'),
}));
vi.mock('@/lib/services/contractStart', () => ({ quoteTermsByGig: h.terms }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'me' } }) }));
const twoPane = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/deviceRegions', async (orig) => {
  const real = await orig<typeof import('@/lib/deviceRegions')>();
  return { ...real, useRailLayout: () => ({ ...real.useRailLayout(), ...(twoPane.on ? { twoPane: true } : {}) }) };
});
const toasts = vi.hoisted(() => [] as { message: string; action?: { label: string; onClick: () => void } }[]);
vi.mock('@/lib/appToast', () => ({ showAppToast: (message: string, _tone?: string, action?: { label: string; onClick: () => void }) => toasts.push({ message, action }) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
vi.setConfig({ testTimeout: 20000 });

import { ContractsView } from '../ContractsView';
import { standardTerms } from '@/lib/services/contracts';

const gig = (id: string, title: string, over: Record<string, unknown> = {}) => ({ id, title, event_date: '2027-01-16', client_name: 'Emma Parker', client_email: 'emma@example.com', venue_name: null, ...over });
const doc = (over: Record<string, unknown> = {}) => ({
  id: 'c-1', band_id: 'b-1', event_id: 'g-has', title: 'Wedding agreement', type: 'contract', status: 'sent', client_name: 'Emma Parker', content: 'Two sets.', event_date: '2027-02-20',
  sent_at: '2026-11-10T15:00:00Z', version: 1, created_at: '2026-11-01T10:00:00Z', ...over,
});
const TERMS = { fee: '$3,600', deposit: '30% · $1,080', whenWhere: 'Jan 16 · Glenwood Manor', cancellation: 'As in the quote', notes: 'Fee & payment: the fee is $3,600.' };

beforeEach(() => {
  localStorage.clear();
  twoPane.on = false;
  h.rows = [doc()];
  h.gigs.mockReset().mockResolvedValue([gig('g-quoted', 'Hudson Valley Wedding'), gig('g-plain', 'Rooftop Session', { client_name: null, client_email: null }), gig('g-has', 'Year-end Gala')]);
  h.terms.mockReset().mockResolvedValue({ 'g-quoted': TERMS });
  h.gig.mockReset().mockResolvedValue(null);
  h.create.mockReset().mockImplementation(async (f: Record<string, unknown>) => ({ data: doc({ id: 'c-new', event_id: f.eventId, title: f.title, client_name: f.clientName, client_email: f.clientEmail, content: f.content, status: 'draft', sent_at: null }), error: null }));
});
afterEach(cleanup);

const show = (props: Record<string, unknown> = {}) => render(<ContractsView onBack={() => {}} bandId="b-1" {...props} />);
const openPicker = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'New contract' }));
  return screen.findByTestId('contract-gig-picker');
};

describe('A new contract starts from its gig', () => {
  it('a gig with an accepted quote: pick it, read it, Send. It is saved with the quote’s money and the ways to send open', async () => {
    show();
    const picker = await openPicker();
    fireEvent.click(await within(picker).findByRole('button', { name: /Hudson Valley Wedding.*From the quote/ }));
    const form = await screen.findByTestId('contract-form');
    // Nothing is asked: the app knows it all.
    expect(within(form).queryByRole('textbox')).toBeNull();
    expect(within(form).getByTestId('contract-paper').textContent).toContain('the fee is $3,600');
    fireEvent.click(within(form).getByRole('button', { name: 'Send' }));
    expect(await screen.findByTestId('contract-send')).toBeTruthy();
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(h.create.mock.calls[0][0]).toMatchObject({ eventId: 'g-quoted', type: 'contract', title: 'Performance agreement · Hudson Valley Wedding', clientName: 'Emma Parker', clientEmail: 'emma@example.com', eventDate: '2027-01-16', content: TERMS.notes });
  });

  it('a gig without a quote: the standard terms, said as such, and only the client is asked', async () => {
    show();
    const picker = await openPicker();
    fireEvent.click(await within(picker).findByRole('button', { name: /Rooftop Session/ }));
    const form = await screen.findByTestId('contract-form');
    expect(within(form).getAllByRole('textbox').map((x) => (x as HTMLInputElement).labels?.[0]?.textContent)).toEqual(['Client / venue *', 'Client email']);
    expect(within(form).getByTestId('standard-terms')).toBeTruthy();
    // Send with no client: said by the field, which takes the focus; nothing is saved.
    fireEvent.click(within(form).getByRole('button', { name: 'Send' }));
    expect(await within(form).findByText('Add the client’s name.')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Client / venue *')));
    expect(h.create).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Client / venue *'), { target: { value: 'Pier 17' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save for later' }));
    await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
    expect(h.create.mock.calls[0][0]).toMatchObject({ clientName: 'Pier 17', content: standardTerms('contract', 'en', 'metric') });
    // Saved, not sent.
    await waitFor(() => expect(screen.queryByTestId('contract-form')).toBeNull(), { timeout: 4000 });
    expect(screen.queryByTestId('contract-send')).toBeNull();
  });

  it('a gig that has its contract opens it, not a second one', async () => {
    show();
    const picker = await openPicker();
    fireEvent.click(await within(picker).findByRole('button', { name: /Year-end Gala.*Has a contract/ }));
    expect(await screen.findByTestId('doc-actions')).toBeTruthy();
    expect(screen.queryByTestId('contract-gig-picker')).toBeNull();
    expect(screen.queryByTestId('contract-form')).toBeNull();
  });

  it('the quotes not read: no gig can be picked, so none gets standard terms by mistake; No gig still works', async () => {
    h.terms.mockRejectedValueOnce(new Error('offline'));
    show();
    const picker = await openPicker();
    expect(await within(picker).findByText('Couldn’t load your gigs')).toBeTruthy();
    expect(within(picker).queryByRole('button', { name: /Hudson Valley/ })).toBeNull();
    fireEvent.click(within(picker).getByRole('button', { name: 'No gig' }));
    expect(await screen.findByLabelText('Event name')).toBeTruthy();
    expect(screen.getByLabelText('Event date')).toBeTruthy();
  });

  it('typed and left: Back returns to the gigs, on the same row, which says it isn’t finished; opened again, it is all there', async () => {
    show();
    const picker = await openPicker();
    fireEvent.click(await within(picker).findByRole('button', { name: /Rooftop Session/ }));
    fireEvent.change(await screen.findByLabelText('Client / venue *'), { target: { value: 'Pier 17' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save draft' }));
    const row = await screen.findByRole('button', { name: /Rooftop Session.*Not finished/ });
    await waitFor(() => expect(document.activeElement).toBe(row));
    fireEvent.click(row);
    expect(((await screen.findByLabelText('Client / venue *')) as HTMLInputElement).value).toBe('Pier 17');
  });

  it('a contract with no gig left unfinished waits at the top of the list', async () => {
    show();
    await openPicker();
    fireEvent.click(await screen.findByRole('button', { name: 'No gig' }));
    fireEvent.change(await screen.findByLabelText('Client / venue *'), { target: { value: 'Pier 17' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save draft' }));
    const region = await screen.findByRole('region', { name: 'Not finished' });
    fireEvent.click(within(region).getByRole('button', { name: /Performance agreement/ }));
    expect(((await screen.findByLabelText('Client / venue *')) as HTMLInputElement).value).toBe('Pier 17');
  });

  it('a draft kept by the version before (one for every new document) is not lost', async () => {
    localStorage.setItem('bw:form-draft:v1:contract:me:b-1:new', JSON.stringify({ savedAt: new Date().toISOString(), value: { type: 'contract', title: 'Festival agreement', eventName: '', clientName: 'Brooklyn Steel', clientEmail: '', eventDate: '', validUntil: '', notes: 'Our own text.', eventId: null } }));
    show();
    await openPicker();
    fireEvent.click(await screen.findByRole('button', { name: /Festival agreement/ }));
    expect((await screen.findByTestId('contract-paper')).textContent).toContain('Our own text.');
    expect((screen.getByLabelText('Client / venue *') as HTMLInputElement).value).toBe('Brooklyn Steel');
  });

  it('from the gig: straight to the document, with its quote’s money; not read, the text waits empty', async () => {
    const prefill = { eventId: 'g-quoted', eventName: 'Hudson Valley Wedding', clientName: 'Emma Parker', clientEmail: 'emma@example.com', eventDate: '2027-01-16' };
    const { unmount } = show({ prefill });
    expect((await screen.findByTestId('contract-paper')).textContent).toContain('the fee is $3,600');
    unmount();
    h.terms.mockRejectedValueOnce(new Error('offline'));
    show({ prefill: { ...prefill } });
    expect(((await screen.findByLabelText('Notes & terms')) as HTMLTextAreaElement).value).toBe('');
    expect(screen.getByRole('button', { name: 'Use standard terms' })).toBeTruthy();
  });

  it('a quote’s "Prepare contract" on a gig that has one says so, and opens it', async () => {
    show({ prefill: { eventId: 'g-has', eventName: 'Year-end Gala', clientName: 'Emma Parker', clientEmail: '', eventDate: '2027-02-20', fromQuote: TERMS } });
    const note = await screen.findByTestId('already-has-contract');
    fireEvent.click(within(note).getByRole('button', { name: 'Open it' }));
    expect(await screen.findByTestId('doc-actions')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('contract-form')).toBeNull(), { timeout: 4000 });
  });

  it('the text is edited in place: Edit the text puts the cursor in it, Done shows the document again', async () => {
    show();
    const picker = await openPicker();
    fireEvent.click(await within(picker).findByRole('button', { name: /Hudson Valley/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit the text' }));
    const text = (await screen.findByLabelText('Notes & terms')) as HTMLTextAreaElement;
    await waitFor(() => expect(document.activeElement).toBe(text));
    fireEvent.change(text, { target: { value: 'The fee is $4,000.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect((await screen.findByTestId('contract-paper')).textContent).toContain('The fee is $4,000.');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Edit the text' })));
  });

  it('a save that fails keeps the page and says it; Send again saves and opens the ways to send', async () => {
    h.create.mockResolvedValueOnce({ data: null, error: new Error('offline') });
    show();
    const picker = await openPicker();
    fireEvent.click(await within(picker).findByRole('button', { name: /Hudson Valley/ }));
    const form = await screen.findByTestId('contract-form');
    fireEvent.click(within(form).getByRole('button', { name: 'Send' }));
    expect(await within(form).findByRole('alert')).toBeTruthy();
    expect(screen.queryByTestId('contract-send')).toBeNull();
    fireEvent.click(within(form).getByRole('button', { name: 'Send' }));
    expect(await screen.findByTestId('contract-send')).toBeTruthy();
  });

  it('nine gigs or more: a search finds one', async () => {
    h.gigs.mockResolvedValue(Array.from({ length: 12 }, (_, i) => gig(`g-${i}`, `Gig ${i + 1}`, i === 7 ? { venue_name: 'Bowery Ballroom', client_name: null } : {})));
    show();
    const picker = await openPicker();
    fireEvent.change(await within(picker).findByRole('searchbox', { name: 'Search gigs' }), { target: { value: 'bowery' } });
    expect(within(picker).getAllByRole('listitem')).toHaveLength(1);
    fireEvent.change(within(picker).getByRole('searchbox', { name: 'Search gigs' }), { target: { value: 'zzz' } });
    expect(within(picker).getAllByText('No gig matches').length).toBeGreaterThan(0);
  });
});

describe('Where a contract stands, in words, and one thing to do next', () => {
  const cases: [string, Record<string, unknown>, string, string | null][] = [
    ['draft', { status: 'draft', sent_at: null }, 'Not sent yet', 'Send'],
    ['sent', {}, 'Sent Nov 10 · not opened yet', 'Mark as signed'],
    ['viewed', { status: 'viewed', viewed_at: '2026-11-14T15:00:00Z' }, 'Viewed Nov 14 · not signed yet', 'Mark as signed'],
    ['signed', { status: 'signed', signed_at: '2026-11-20T15:00:00Z' }, 'Marked as signed Nov 20 · no signed copy yet', 'Attach the signed copy'],
    ['signed with its copy', { status: 'signed', signed_at: '2026-11-20T15:00:00Z', file_url: 'sb://x' }, 'Marked as signed Nov 20 · signed copy saved', null],
    ['changed', { status: 'draft' }, 'Changed since you sent it', 'Send again'],
    ['expired', { expires_at: '2026-01-02' }, 'Expired · never signed', 'Edit'],
  ];
  it.each(cases)('%s', async (_name, over, words, next) => {
    h.rows = [doc(over)];
    show();
    expect((await screen.findByTestId('doc-status')).textContent).toBe(words);
    fireEvent.click(screen.getByText('Wedding agreement'));
    const actions = await screen.findByTestId('doc-actions');
    expect(actions.querySelectorAll('[data-variant="primary"]').length).toBe(0);
    expect([...(screen.queryByTestId('doc-next')?.querySelectorAll('[data-variant="primary"]') ?? [])].map((b) => b.textContent)).toEqual(next ? [next] : []);
  });

  it('the text shows character by character as it was written', async () => {
    const content = 'Fee & payment: the fee is $3,600.\n\n  1. Two sets\n  2. "Encore"';
    h.rows = [doc({ content })];
    show();
    fireEvent.click(await screen.findByText('Wedding agreement'));
    const paper = await screen.findByTestId('contract-paper');
    expect([...paper.querySelectorAll('p')].some((p) => p.textContent === content)).toBe(true);
  });
});

describe('After the review', () => {
  const draftKey = (slot: string, older = false) => `bw:form-draft:v1:contract:me:b-1:${slot}${older ? ':older' : ''}`;
  const typed = (over: Record<string, unknown>) => ({ type: 'contract', title: 'Festival agreement', eventName: 'Red Hook Block Party', clientName: 'Red Hook Council', clientEmail: '', eventDate: '', validUntil: '', notes: 'Our own text.', eventId: null, ...over });
  const keep = (slot: string, value: Record<string, unknown>, older = false) => localStorage.setItem(draftKey(slot, older), JSON.stringify({ savedAt: '2026-12-20T15:00:00.000Z', value }));

  it('two pages: with a document being edited, New contract asks to leave it, then reads the quotes for the gigs', async () => {
    twoPane.on = true;
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Wedding agreement' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }));
    await screen.findByTestId('contract-form');
    await waitFor(() => expect(h.gigs).toHaveBeenCalled());
    fireEvent.click(screen.getAllByRole('button', { name: 'New contract' })[0]);
    const picker = await screen.findByTestId('contract-gig-picker');
    fireEvent.click(await within(picker).findByRole('button', { name: /Hudson Valley Wedding.*From the quote/ }));
    await waitFor(() => expect(screen.getByTestId('contract-form').textContent).toContain('the fee is $3,600'));
    expect(screen.queryByTestId('standard-terms')).toBeNull();
  });

  it('two pages: the focus goes into the gigs, then the document, and back to New contract', async () => {
    twoPane.on = true;
    show();
    const opener = await screen.findByRole('button', { name: 'New contract' });
    opener.focus();
    fireEvent.click(opener);
    const picker = await screen.findByTestId('contract-gig-picker');
    await waitFor(() => expect(document.activeElement).toBe(picker));
    const row = await within(picker).findByRole('button', { name: /Hudson Valley/ });
    row.focus();
    fireEvent.click(row);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('contract-form')));
    fireEvent.click(within(screen.getByTestId('contract-form')).getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: /Hudson Valley/ })));
    fireEvent.click(within(screen.getByTestId('contract-gig-picker')).getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('a draft that was put aside opens from Not finished', async () => {
    keep('nogig', typed({ base: { ...typed({}), clientName: '', notes: '' } }), true);
    show();
    await openPicker();
    fireEvent.click(await screen.findByRole('button', { name: /Festival agreement/ }));
    expect((await screen.findByTestId('contract-paper')).textContent).toContain('Our own text.');
    expect(localStorage.getItem(draftKey('nogig'))).not.toBeNull();
  });

  it('a draft started from a quote keeps what the quote agreed', async () => {
    keep('quote-none', typed({ base: { ...typed({}), clientName: '' }, terms: TERMS }));
    show();
    await openPicker();
    fireEvent.click(await screen.findByRole('button', { name: /Festival agreement/ }));
    expect((await screen.findByTestId('from-quote')).textContent).toContain('$3,600');
  });

  it('typed for a gig that got its contract since: still under Not finished', async () => {
    keep('quote-g-has', typed({ title: 'Gala agreement', eventId: 'g-has', base: { ...typed({}), eventId: 'g-has' } }));
    show();
    await openPicker();
    await screen.findByRole('button', { name: /Year-end Gala.*Has a contract/ });
    expect(within(screen.getByRole('region', { name: 'Not finished' })).getByRole('button', { name: /Gala agreement/ })).toBeTruthy();
  });

  it('from a gig, its quote not read: said, and Try again brings its money in', async () => {
    h.terms.mockRejectedValueOnce(new Error('offline'));
    show({ prefill: { eventId: 'g-quoted', eventName: 'Hudson Valley Wedding', clientName: 'Emma Parker', clientEmail: '', eventDate: '2027-01-16' } });
    const form = await screen.findByTestId('contract-form');
    expect(await within(form).findByText('Couldn’t load the quote')).toBeTruthy();
    fireEvent.click(within(form).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(within(form).getByTestId('contract-paper').textContent).toContain('the fee is $3,600'));
    expect(within(form).queryByText('Couldn’t load the quote')).toBeNull();
    expect(within(form).getByTestId('from-quote')).toBeTruthy();
  });

  it('a rider says when it was sent', async () => {
    h.rows = [doc({ type: 'rider', title: 'Stage rider' })];
    show();
    fireEvent.click(await screen.findByText('Stage rider'));
    expect((await screen.findByTestId('contract-next')).textContent).toBe('Sent Nov 10');
  });

  const unread = async () => {
    h.terms.mockRejectedValueOnce(new Error('offline'));
    show({ prefill: { eventId: 'g-quoted', eventName: 'Hudson Valley Wedding', clientName: 'Emma Parker', clientEmail: '', eventDate: '2027-01-16' } });
    const form = await screen.findByTestId('contract-form');
    await within(form).findByText('Couldn’t load the quote');
    return form;
  };
  it('its quote read later: the standard terms put in meanwhile give way to it', async () => {
    const form = await unread();
    fireEvent.click(within(form).getByRole('button', { name: 'Use standard terms' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(within(form).getByTestId('contract-paper').textContent).toContain('the fee is $3,600'));
    expect(within(form).queryByTestId('terms-apart')).toBeNull();
  });
  it('its quote read later: words typed meanwhile stay, and the page says the terms are not in them', async () => {
    const form = await unread();
    fireEvent.change(within(form).getByLabelText('Notes & terms'), { target: { value: 'Our own words.' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Try again' }));
    expect(await within(form).findByTestId('terms-apart')).toBeTruthy();
    expect((within(form).getByLabelText('Notes & terms') as HTMLTextAreaElement).value).toBe('Our own words.');
  });

  it('the quote changed since the draft: opened, the page says its text doesn’t have these terms', async () => {
    const base = { type: 'contract', title: 'Performance agreement · Hudson Valley Wedding', eventName: 'Hudson Valley Wedding', clientName: 'Emma Parker', clientEmail: 'emma@example.com', eventDate: '2027-01-16', validUntil: '', eventId: 'g-quoted' };
    keep('quote-g-quoted', { ...base, notes: 'The fee is $3,000. Ours.', base: { ...base, notes: 'The fee is $3,000.' }, terms: { ...TERMS, notes: 'The fee is $3,000.' } });
    show();
    const picker = await openPicker();
    fireEvent.click(await within(picker).findByRole('button', { name: /Hudson Valley/ }));
    fireEvent.click(within(await screen.findByTestId('contract-draft-offered')).getByRole('button', { name: 'Open it' }));
    expect((await screen.findByTestId('contract-paper')).textContent).toContain('$3,000. Ours.');
    expect(screen.getByTestId('terms-apart')).toBeTruthy();
  });

  it('...and says it again when that draft is kept and comes back', async () => {
    const base = { type: 'contract', title: 'Performance agreement · Hudson Valley Wedding', eventName: 'Hudson Valley Wedding', clientName: 'Emma Parker', clientEmail: 'emma@example.com', eventDate: '2027-01-16', validUntil: '', eventId: 'g-quoted' };
    keep('quote-g-quoted', { ...base, notes: 'The fee is $3,000. Ours.', base: { ...base, notes: 'The fee is $3,000.' }, terms: { ...TERMS, notes: 'The fee is $3,000.' } });
    show();
    fireEvent.click(await within(await openPicker()).findByRole('button', { name: /Hudson Valley/ }));
    fireEvent.click(within(await screen.findByTestId('contract-draft-offered')).getByRole('button', { name: 'Open it' }));
    fireEvent.click(within(screen.getByTestId('contract-form')).getAllByRole('button', { name: 'Back' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(screen.queryByTestId('contract-form')).toBeNull(), { timeout: 4000 });
    fireEvent.click(await within(await screen.findByTestId('contract-gig-picker')).findByRole('button', { name: /Hudson Valley/ }));
    expect((await screen.findByTestId('contract-paper')).textContent).toContain('$3,000. Ours.');
    expect(screen.getByTestId('terms-apart')).toBeTruthy();
  });
  it('its quote read later over our own words, kept as a draft: said again when it comes back', async () => {
    const form = await unread();
    fireEvent.change(within(form).getByLabelText('Notes & terms'), { target: { value: 'Our own words.' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Try again' }));
    await within(form).findByTestId('terms-apart');
    fireEvent.click(within(form).getAllByRole('button', { name: 'Back' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(screen.queryByTestId('contract-form')).toBeNull(), { timeout: 4000 });
    cleanup();
    show();
    fireEvent.click(await within(await openPicker()).findByRole('button', { name: /Hudson Valley/ }));
    const offered = screen.queryByTestId('contract-draft-offered');
    if (offered) fireEvent.click(within(offered).getByRole('button', { name: 'Open it' }));
    expect((await screen.findByTestId('contract-paper')).textContent).toContain('Our own words.');
    expect(screen.getByTestId('terms-apart')).toBeTruthy();
  });

  it('unfolded while typing: the focus stays in the field', async () => {
    const view = show();
    (await screen.findByRole('button', { name: 'New contract' })).focus();
    await openPicker();
    fireEvent.click(await screen.findByRole('button', { name: 'No gig' }));
    const client = await screen.findByLabelText('Client / venue *');
    await new Promise((r) => setTimeout(r, 50));
    client.focus();
    twoPane.on = true;
    view.rerender(<ContractsView onBack={() => {}} bandId="b-1" />);
    await new Promise((r) => setTimeout(r, 50));
    expect(document.activeElement).toBe(client);
  });

  it('unfolded, folded again and closed: the focus goes back to New contract', async () => {
    const view = show();
    const open = await screen.findByRole('button', { name: 'New contract' });
    open.focus();
    const picker = await openPicker();
    const row = await within(picker).findByRole('button', { name: /Rooftop/ });
    await new Promise((r) => setTimeout(r, 50));
    row.focus();
    for (const on of [true, false]) {
      twoPane.on = on;
      view.rerender(<ContractsView onBack={() => {}} bandId="b-1" />);
      await new Promise((r) => setTimeout(r, 50));
      expect(document.activeElement).toBe(row);
    }
    fireEvent.click(within(picker).getAllByRole('button', { name: 'Back' })[0]);
    await waitFor(() => expect(screen.queryByTestId('contract-gig-picker')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'New contract' })));
  });
  it('Edit from a card’s menu, then Back: the focus goes back to that card’s menu button', async () => {
    show();
    const more = await screen.findByRole('button', { name: 'Actions for Wedding agreement' });
    fireEvent.click(more);
    const edit = await screen.findByRole('menuitem', { name: 'Edit' });
    edit.focus();
    fireEvent.click(edit);
    const form = await screen.findByTestId('contract-form');
    await waitFor(() => expect(form.contains(document.activeElement)).toBe(true));
    fireEvent.click(within(form).getAllByRole('button', { name: 'Back' })[0]);
    await waitFor(() => expect(document.activeElement).toBe(more), { timeout: 3000 });
  });

  it('two pages: a document tapped in the list while one is being written asks first', async () => {
    twoPane.on = true;
    show();
    await openPicker();
    fireEvent.click(await screen.findByRole('button', { name: 'No gig' }));
    fireEvent.change(await screen.findByLabelText('Client / venue *'), { target: { value: 'Pier 17' } });
    fireEvent.click(screen.getByText('Wedding agreement'));
    expect(screen.queryByTestId('doc-actions')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Save draft' }));
    expect(await screen.findByTestId('doc-actions')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('contract-form')).toBeNull(), { timeout: 4000 });
    expect(screen.queryByTestId('contract-gig-picker')).toBeNull();
  });
});

describe('Another contract for the same gig', () => {
  it('from the contract’s menu: a new one, numbered, with the first left as it is', async () => {
    h.gig.mockResolvedValue({ title: 'Year-end Gala', event_date: '2027-01-16', client_name: 'Emma Parker', client_email: 'emma@example.com', venue_name: 'Glenwood Manor' });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Wedding agreement' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Another contract for this gig' }));
    const form = await screen.findByTestId('contract-form');
    expect(within(form).getByTestId('another-contract')).toBeTruthy();
    expect(within(form).queryByTestId('already-has-contract')).toBeNull();
    fireEvent.click(within(form).getByRole('button', { name: 'Save for later' }));
    await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
    expect(h.create.mock.calls[0][0]).toMatchObject({ eventId: 'g-has', title: 'Performance agreement · Year-end Gala · 2', clientEmail: 'emma@example.com' });
  });
  it('not offered for a document with no gig, nor for a rider', async () => {
    h.rows = [doc({ event_id: null }), doc({ id: 'r-1', type: 'rider', title: 'Stage rider' })];
    show();
    for (const name of ['Actions for Wedding agreement', 'Actions for Stage rider']) {
      fireEvent.click(await screen.findByRole('button', { name }));
      await screen.findByRole('menuitem', { name: 'Delete' });
      expect(screen.queryByRole('menuitem', { name: 'Another contract for this gig' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name }));
    }
  });
});

describe('What the client gets, before Send', () => {
  const live = (over: Record<string, unknown> = {}) => ({ title: 'Hudson Valley Wedding', event_date: '2027-01-16', client_name: 'Emma Parker', client_email: 'emma@example.com', venue_name: 'Glenwood Manor', ...over });
  const NOTES = 'When and where: Jan 16 · Glenwood Manor.\n\nFee & payment: the fee is $3,600.';
  const draft = (over: Record<string, unknown> = {}) => doc({ id: 'c-d', event_id: 'g-quoted', title: 'Hudson agreement', status: 'draft', sent_at: null, event_date: '2027-01-16', client_email: 'emma@example.com', content: `${NOTES}\n\nOur own words.`, ...over });

  it('fee, date, venue and email in view with Details closed; what the text doesn’t say is said', async () => {
    h.gigs.mockResolvedValue([gig('g-plain', 'Rooftop Session', { venue_name: 'Pier 17' })]);
    show();
    fireEvent.click(await within(await openPicker()).findByRole('button', { name: /Rooftop/ }));
    const card = await screen.findByTestId('client-gets');
    expect(screen.getByRole('button', { name: /^Details/ }).getAttribute('aria-expanded')).toBe('false');
    expect(card.textContent).toContain('emma@example.com');
    expect(card.textContent).toContain('Jan 16, 2027');
    expect(card.textContent).toContain('FeeNot in the text');
    expect(card.textContent).toContain('Pier 17, not in the text');
    fireEvent.click(within(card).getByRole('button', { name: 'Add the venue to the text' }));
    expect(screen.getByTestId('contract-paper').textContent).toContain('When and where: Jan 16 · Pier 17.');
    expect(card.textContent).not.toContain('not in the text');
  });
  it('the send screen says them too, over the ways to send it', async () => {
    h.rows = [draft()];
    h.gig.mockResolvedValue(live());
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Hudson agreement' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Send to client' }));
    const line = await screen.findByTestId('send-gets');
    await waitFor(() => expect(line.textContent).toContain('$3,600 · Jan 16, 2027 · Glenwood Manor'));
    expect(line.textContent).toContain('Email goes to emma@example.com');
    expect(screen.queryByTestId('gig-changed')).toBeNull();
  });
  it('the gig moved to another place: a draft says so, and updates only that; own words stay, and Undo puts it back', async () => {
    h.rows = [draft()];
    h.gig.mockResolvedValue(live({ venue_name: 'Pier 17 Loft', client_email: 'emma.new@example.com' }));
    show();
    fireEvent.click(await screen.findByText('Hudson agreement'));
    const said = await screen.findByTestId('gig-changed');
    expect(said.textContent).toContain('Venue: Pier 17 Loft (was Glenwood Manor)');
    expect(said.textContent).toContain('Email: emma.new@example.com (was emma@example.com)');
    fireEvent.click(within(said).getByRole('button', { name: 'Review and update' }));
    const form = await screen.findByTestId('contract-form');
    fireEvent.click(await within(form).findByRole('button', { name: 'Update the draft' }));
    const text = within(form).getByLabelText('Notes & terms') as HTMLTextAreaElement;
    expect(text.value).toBe('When and where: Jan 16 · Pier 17 Loft.\n\nFee & payment: the fee is $3,600.\n\nOur own words.');
    expect((within(form).getByLabelText('Client email') as HTMLInputElement).value).toBe('emma.new@example.com');
    expect(within(form).queryByTestId('gig-changed')).toBeNull();
    act(() => toasts[toasts.length - 1].action!.onClick());
    expect(text.value).toContain('Glenwood Manor');
    expect(within(form).getByTestId('gig-changed')).toBeTruthy();
  });
  it('the quote asks another fee: the text is replaced only after a yes', async () => {
    h.rows = [draft()];
    h.gig.mockResolvedValue(live());
    h.terms.mockResolvedValue({ 'g-quoted': { ...TERMS, fee: '$4,000', notes: 'Fee & payment: the fee is $4,000.' } });
    show();
    fireEvent.click(await screen.findByText('Hudson agreement'));
    fireEvent.click(within(await screen.findByTestId('gig-changed')).getByRole('button', { name: 'Review and update' }));
    const form = await screen.findByTestId('contract-form');
    await within(form).findByTestId('terms-apart');
    const text = within(form).getByLabelText('Notes & terms') as HTMLTextAreaElement;
    fireEvent.click(within(form).getByRole('button', { name: 'Update the draft' }));
    expect(text.value).toContain('Our own words.');
    fireEvent.click(await screen.findByRole('button', { name: 'Replace it' }));
    await waitFor(() => expect(text.value).toContain('the fee is $4,000'));
    expect(text.value).not.toContain('Our own words.');
  });
  it('sent: the change is said, and nothing offers to rewrite it', async () => {
    h.rows = [draft({ status: 'sent', sent_at: '2026-11-10T15:00:00Z' })];
    h.gig.mockResolvedValue(live({ venue_name: 'Pier 17 Loft' }));
    show();
    fireEvent.click(await screen.findByText('Hudson agreement'));
    const said = await screen.findByTestId('gig-changed');
    expect(said.textContent).toContain('The client still has it as you sent it.');
    expect(within(said).queryByRole('button')).toBeNull();
  });
  it('Keep it as it is: not said again, until the gig changes again', async () => {
    h.rows = [draft()];
    h.gig.mockResolvedValue(live({ venue_name: 'Pier 17 Loft' }));
    show();
    fireEvent.click(await screen.findByText('Hudson agreement'));
    fireEvent.click(within(await screen.findByTestId('gig-changed')).getByRole('button', { name: 'Keep it as it is' }));
    await waitFor(() => expect(screen.queryByTestId('gig-changed')).toBeNull());
    cleanup();
    h.gig.mockResolvedValue(live({ venue_name: 'Bell House' }));
    show();
    fireEvent.click(await screen.findByText('Hudson agreement'));
    expect((await screen.findByTestId('gig-changed')).textContent).toContain('Bell House');
  });
  it('the gig not read: nothing is claimed', async () => {
    h.rows = [draft()];
    show();
    fireEvent.click(await screen.findByText('Hudson agreement'));
    await screen.findByTestId('doc-actions');
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId('gig-changed')).toBeNull();
  });
});

describe('Marked as signed by the band', () => {
  it('says who marked it and when, never that the client signed here', async () => {
    h.rows = [doc({ status: 'signed', signed_at: '2026-11-20T15:00:00Z' })];
    show();
    fireEvent.click(await screen.findByText('Wedding agreement'));
    expect((await screen.findByTestId('contract-next')).textContent).toBe('Marked as signed by the band on Nov 20. Attach the copy the client signed, to keep it here.');
  });
});
