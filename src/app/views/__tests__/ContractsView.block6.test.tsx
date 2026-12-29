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

const h = vi.hoisted(() => ({
  rows: [] as any[],
  updates: [] as { id: string; patch: any }[],
  gigDates: {} as Record<string, string | null>,
  saved: [] as { id: string; name: string; replaced: string | null }[],
  removed: [] as string[],
  deleted: [] as { id: string; copy: string | null }[],
  bandFiles: 0,
  // Review M1: the contract's client link and its email.
  calls: [] as string[],
  emailResult: { ok: true, marked: true } as { ok: boolean; code?: string; marked?: boolean },
  external: [] as string[],
  shared: 0,
  /** Updates that fail (the next N), to see the rider's "Mark as sent". */
  failUpdates: 0,
}));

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
    if (h.failUpdates > 0) {
      h.failUpdates--;
      return { data: null, error: new Error('offline') };
    }
    return { data: { ...h.rows.find((r) => r.id === id), ...patch }, error: null };
  }),
  markRiderSent: vi.fn(async (id: string) => {
    const patch = { status: 'sent', sent_at: '2026-12-20T10:00:00Z' };
    h.updates.push({ id, patch });
    if (h.failUpdates > 0) {
      h.failUpdates--;
      return { data: null, error: new Error('offline') };
    }
    return { data: { ...h.rows.find((r) => r.id === id), ...patch }, error: null };
  }),
  // Review B1: the signed copy is kept by the contracts service (no band_files row).
  saveSignedCopy: vi.fn(async (c: any, _file: File, name: string) => {
    h.saved.push({ id: c.id, name, replaced: c.file_url ?? null });
    return { data: { ...c, file_url: `sb://band-files/${c.band_id}/signed-contracts/${c.id}-x-copy.pdf` }, error: null };
  }),
  removeSignedCopy: vi.fn(async (_c: any, ref: string) => {
    h.removed.push(ref);
    return true;
  }),
  deleteContract: vi.fn(async (id: string, copy?: any) => {
    h.deleted.push({ id, copy: copy?.file_url ?? null });
    return { error: null };
  }),
  checkContractSend: vi.fn(async () => {
    h.calls.push('check');
    return { error: null };
  }),
  contractShareLink: vi.fn(async (id: string, lang?: string) => {
    h.calls.push(`link:${id}:${lang}`);
    return { data: `https://app.bandwith.fun/contract.html?t=${'e'.repeat(64)}`, error: null };
  }),
  sendContractEmail: vi.fn(async (id: string, lang: string) => {
    h.calls.push(`email:${id}:${lang}`);
    return h.emailResult;
  }),
  // Review 2 M3: after the email the app only reloads the contract (the server marked it Sent).
  fetchContract: vi.fn(async (id: string) => {
    h.calls.push(`reload:${id}`);
    // With what the app saved on it (the address), as the server has it.
    return { data: Object.assign({}, h.rows.find((r) => r.id === id), ...h.updates.filter((u) => u.id === id).map((u) => u.patch), { status: 'sent', sent_at: '2026-12-21T15:00:00Z' }), error: null };
  }),
  markContractSent: vi.fn(async (id: string, email?: string | null) => {
    h.calls.push(`sent:${email ?? ''}`);
    return { data: { ...h.rows.find((r) => r.id === id), status: 'sent', sent_at: '2026-12-21T15:00:00Z', ...(email ? { client_email: email } : {}) }, error: null };
  }),
}));
vi.mock('@/lib/services/contractStart', () => ({ quoteTermsByGig: vi.fn(async () => ({})) }));
vi.mock('@/lib/services/eventStage', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/eventStage')>()),
  riderShareLink: vi.fn(async () => ({ data: `https://app.bandwith.fun/rider.html?t=${'a'.repeat(64)}`, error: null })),
}));
vi.mock('@/lib/nativeFiles', async (orig) => ({
  ...(await orig<typeof import('@/lib/nativeFiles')>()),
  openExternal: vi.fn(async (url: string) => {
    h.external.push(url);
  }),
  shareFile: vi.fn(async () => {
    h.shared++;
    return 'shared';
  }),
}));
vi.mock('@/lib/services/bandFiles', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/bandFiles')>()),
  uploadBandFile: vi.fn(async () => {
    h.bandFiles++;
    return { file: { id: 'f-1', ref: 'sb://band-files/b-1/f-1-copy.pdf' }, error: null };
  }),
}));
vi.mock('@/lib/supabase', async (orig) => ({
  ...(await orig<typeof import('@/lib/supabase')>()),
  getSafeUser: vi.fn(async () => ({ data: { user: { id: 'u-1' } }, error: null })),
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
  // Before their gigs: once a gig is over, its contract isn't sent.
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true, now: new Date(2026, 10, 14, 12) });
  h.rows = [wedding, rider];
  h.updates = [];
  h.gigDates = {};
  h.saved = [];
  h.removed = [];
  h.deleted = [];
  h.bandFiles = 0;
  h.calls = [];
  h.emailResult = { ok: true, marked: true };
  h.external = [];
  h.shared = 0;
  h.failUpdates = 0;
  toasts.length = 0;
  window.addEventListener('bw:toast', onToast);
});
afterEach(() => {
  window.removeEventListener('bw:toast', onToast);
  vi.useRealTimers();
  cleanup();
});

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

describe('Contracts & docs · block 6', () => {
  it('#162 picking another gig replaces the previous client\'s email and the title', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'New contract' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Blank document' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Details/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Rooftop Session/ }));
    expect(field('Client email').value).toBe('events@aurora.example');
    fireEvent.click(screen.getByRole('button', { name: /Tech Summit Afterparty/ }));
    expect(field('Client email').value).toBe('');
    expect(field('Document title *').value).toBe('Performance agreement · Tech Summit Afterparty');
    expect(field('Client / venue *').value).toBe('Northwind');
    expect(screen.getByText('Only to send it by email.')).toBeTruthy();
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
    const paper = await screen.findByTestId('contract-paper');
    expect(paper.textContent).toContain('$3,600');
    expect(paper.textContent).toContain('$1,080');
    expect(paper.textContent).not.toContain('non-refundable');
    const card = screen.getByTestId('from-quote');
    expect(within(card).getByText('$3,600')).toBeTruthy();
    expect(within(card).getByText('30% · $1,080')).toBeTruthy();
    expect(within(card).getByText('Nov 21, 2026')).toBeTruthy();
    expect(within(card).getByText('Glenwood Manor')).toBeTruthy();
  });

  it('a price changed after the client’s yes: said on the new contract, with the way to ask them and none taken away', async () => {
    const { quoteContractTerms } = await import('@/lib/contractForm');
    const ask = vi.fn();
    const fromQuote = { ...quoteContractTerms({ currency: 'USD', total: 2300, depositRequired: false, eventDate: '2026-11-21' }), apart: { quoteId: 'q-1', lines: [{ fact: 'price' as const, client: '$2,000', quote: '$2,300' }] } };
    render(<ContractsView onBack={() => {}} bandId="b-1" onAskClient={ask} prefill={{ eventId: null, eventName: 'Hudson Valley Wedding', clientName: 'Emma Parker', clientEmail: 'emma@example.com', eventDate: '2026-11-21', fromQuote }} />);
    expect(await screen.findByText('The client accepted $2,000. This contract says $2,300.')).toBeTruthy();
    // The paper keeps the quote's price: nothing is put back by itself.
    expect(screen.getByTestId('contract-paper').textContent).toContain('$2,300');
    fireEvent.click(screen.getByRole('button', { name: 'Ask the client about the change' }));
    await waitFor(() => expect(ask).toHaveBeenCalledWith('q-1'));
  });

  it('#166 Mark as signed: a toast with Undo, then Attach the signed copy', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByText('Wedding agreement'));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as signed' }));
    await waitFor(() => expect(toasts.some((x) => x.message === 'Marked as signed' && x.action?.label === 'Undo')).toBe(true));
    expect(await screen.findByRole('button', { name: 'Attach the signed copy' })).toBeTruthy();
    await toasts.find((x) => x.action)!.action!.onClick();
    // Review L2: Undo puts the signed copy back as it was too (none).
    expect(h.updates[h.updates.length - 1]).toEqual({ id: 'c-1', patch: { status: 'sent', signed_at: null, file_url: null } });
  });

  it('#167 the send screen opens on Email, Copy link, WhatsApp and the PDF preview; no email is needed for WhatsApp', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByText('Wedding agreement'));
    fireEvent.click(await screen.findByRole('button', { name: 'Resend' }));
    const sheet = (await screen.findByTestId('contract-send')).closest('[role="dialog"]') as HTMLElement;
    expect(screen.getByText('Send to Emma Parker')).toBeTruthy();
    const ways = within(sheet).getByRole('group', { name: 'How to send it' });
    const buttons = within(ways).getAllByRole('button').map((b) => b.textContent);
    expect(buttons).toEqual(['Copy link', 'WhatsApp']);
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
    expect(await screen.findByText('Changed since you sent it')).toBeTruthy();
    fireEvent.click(screen.getByText('Wedding agreement'));
    expect(await screen.findByTestId('changed-after-sending')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send again' })).toBeTruthy();
  });

  it('#169 opened from a gig, its contract opens', async () => {
    h.rows = [{ ...wedding, status: 'signed', signed_at: '2026-11-10T10:00:00Z' }, rider];
    render(<ContractsView onBack={() => {}} bandId="b-1" openForEvent="e-9" />);
    // The document's own screen, with what only it shows.
    expect(await screen.findByTestId('contract-paper')).toBeTruthy();
    expect(screen.getAllByText('Wedding agreement').length).toBeGreaterThan(1);
  });

  it('#170 the gig moved: the contract says so and offers Update and send again', async () => {
    h.gigDates = { 'e-9': '2026-11-28' };
    h.rows = [{ ...wedding, content: 'Two sets.' }];
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    // Its gig's date is read after the list, and moves it under Your turn.
    await screen.findByText(/^The gig moved to/);
    fireEvent.click(screen.getByText('Wedding agreement'));
    const moved = await screen.findByTestId('gig-moved');
    expect(moved.textContent).toContain('The gig moved to Nov 28, 2026.');
    fireEvent.click(within(moved).getByRole('button', { name: 'Update and send again' }));
    await waitFor(() => expect(h.updates[h.updates.length - 1]?.patch).toMatchObject({ event_date: '2026-11-28', status: 'draft' }));
    expect(await screen.findByTestId('contract-send')).toBeTruthy();
  });

  it('#171 a document created with the Riders tab on opens at once in its tab, with a message', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /^Riders/ }));
    // From the Riders tab a rider is made, for a gig.
    fireEvent.click(screen.getByRole('button', { name: 'New rider' }));
    fireEvent.click(await screen.findByRole('button', { name: /Rooftop Session/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save for later' }));
    await waitFor(() => expect(toasts.some((x) => x.message === 'Rider created')).toBe(true));
    expect(await screen.findByTestId('contract-paper')).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Documents (2)' })).toBeTruthy();
  });
});

/** The coordinator's review of 5804f0dbc (B1, H1, H2, M2, M3, L2). */
describe('Contracts & docs · block 6 review', () => {
  const signedWedding = {
    ...wedding,
    status: 'signed',
    signed_at: '2026-11-10T10:00:00Z',
    content: 'When and where: Nov 21 · Glenwood Manor.',
  };
  const pick = (input: HTMLElement) =>
    fireEvent.change(input, { target: { files: [new File(['%PDF-1.4'], 'scan.pdf', { type: 'application/pdf' })] } });

  it('B1 the signed copy is kept with the contract, never added to Band files; deleting takes it along', async () => {
    h.rows = [signedWedding];
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByText('Wedding agreement'));
    fireEvent.click(await screen.findByRole('button', { name: 'Attach the signed copy' }));
    pick(screen.getByTestId('signed-copy-input'));
    await waitFor(() => expect(toasts.some((x) => x.message === 'Signed copy attached')).toBe(true));
    expect(h.bandFiles).toBe(0);
    expect(h.saved).toEqual([{ id: 'c-1', name: 'Wedding agreement (signed).pdf', replaced: null }]);
    // Replace hands the contract with its current copy, so the old one goes.
    fireEvent.click(await screen.findByRole('button', { name: 'Replace' }));
    pick(screen.getByTestId('signed-copy-input'));
    await waitFor(() => expect(h.saved).toHaveLength(2));
    expect(h.saved[1].replaced).toBe('sb://band-files/b-1/signed-contracts/c-1-x-copy.pdf');
  });

  it('B1 deleting a contract passes its signed copy along', async () => {
    h.rows = [{ ...signedWedding, file_url: 'sb://band-files/b-1/signed-contracts/c-1-x-copy.pdf' }];
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Wedding agreement' }));
    fireEvent.click(await within(await screen.findByRole('dialog', { name: 'Options' })).findByRole('button', { name: 'Delete' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(h.deleted).toEqual([{ id: 'c-1', copy: 'sb://band-files/b-1/signed-contracts/c-1-x-copy.pdf' }]));
  });

  it('H1 a signed contract asks before it goes back to Draft, and Undo signs it again with its copy', async () => {
    h.rows = [{ ...signedWedding, file_url: 'sb://band-files/b-1/signed-contracts/c-1-x-copy.pdf' }];
    h.gigDates = { 'e-9': '2026-11-28' };
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    // Its gig moved: it waits under Your turn, no longer among the done.
    await within(await screen.findByTestId('docs-turn')).findByText('The gig moved to Nov 28, 2026.');
    fireEvent.click(await screen.findByText('Wedding agreement'));
    fireEvent.click(within(await screen.findByTestId('gig-moved')).getByRole('button', { name: 'Update and send again' }));
    const ask = await screen.findByRole('alertdialog');
    expect(ask.textContent).toContain('Update the signed contract?');
    expect(ask.textContent).toContain('The client signed the Nov 21, 2026 version. It goes back to Draft and needs signing again.');
    expect(h.updates).toEqual([]);
    fireEvent.click(within(ask).getByRole('button', { name: 'Update' }));
    await waitFor(() => expect(h.updates[h.updates.length - 1]?.patch).toMatchObject({ event_date: '2026-11-28', status: 'draft', signed_at: null, content: 'When and where: Nov 28 · Glenwood Manor.' }));
    expect(await screen.findByTestId('contract-send')).toBeTruthy();
    // The copy the client signed stays in sight, as the earlier version's.
    expect(screen.getByText('Signed copy of the earlier version')).toBeTruthy();
    const undo = toasts.find((x) => x.message === 'Date updated')?.action;
    expect(undo?.label).toBe('Undo');
    await undo!.onClick();
    expect(h.updates[h.updates.length - 1]?.patch).toEqual({
      event_date: '2026-11-21',
      content: 'When and where: Nov 21 · Glenwood Manor.',
      gig_date_kept: null,
      status: 'signed',
      signed_at: '2026-11-10T10:00:00Z',
      file_url: 'sb://band-files/b-1/signed-contracts/c-1-x-copy.pdf',
    });
  });

  it('review 2 M2: following a gig that moved again clears the date kept before, and Undo puts it back', async () => {
    h.rows = [{ ...wedding, gig_date_kept: '2026-11-28' }];
    h.gigDates = { 'e-9': '2026-12-05' };
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    // Its gig's date is read after the list, and moves it under Your turn.
    await screen.findByText(/^The gig moved to/);
    fireEvent.click(screen.getByText('Wedding agreement'));
    fireEvent.click(within(await screen.findByTestId('gig-moved')).getByRole('button', { name: 'Update and send again' }));
    await waitFor(() => expect(h.updates[h.updates.length - 1]?.patch).toMatchObject({ event_date: '2026-12-05', gig_date_kept: null }));
    const undo = toasts.find((x) => x.message === 'Date updated')?.action;
    await undo!.onClick();
    expect(h.updates[h.updates.length - 1]?.patch).toMatchObject({ event_date: '2026-11-21', gig_date_kept: '2026-11-28' });
  });

  it('H1 Not now leaves the signed contract as it is', async () => {
    h.rows = [signedWedding];
    h.gigDates = { 'e-9': '2026-11-28' };
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    // Its gig moved: it waits under Your turn, no longer among the done.
    await within(await screen.findByTestId('docs-turn')).findByText('The gig moved to Nov 28, 2026.');
    fireEvent.click(await screen.findByText('Wedding agreement'));
    fireEvent.click(within(await screen.findByTestId('gig-moved')).getByRole('button', { name: 'Update and send again' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(h.updates).toEqual([]);
  });

  it('M2 the old date not found in the text: the app asks to check Notes & terms', async () => {
    h.rows = [{ ...wedding, content: 'Two sets of 45 minutes.' }];
    h.gigDates = { 'e-9': '2026-11-28' };
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    // Its gig's date is read after the list, and moves it under Your turn.
    await screen.findByText(/^The gig moved to/);
    fireEvent.click(screen.getByText('Wedding agreement'));
    fireEvent.click(within(await screen.findByTestId('gig-moved')).getByRole('button', { name: 'Update and send again' }));
    await waitFor(() => expect(h.updates[h.updates.length - 1]?.patch).toMatchObject({ event_date: '2026-11-28' }));
    expect(await screen.findByText('Check the date in Notes & terms')).toBeTruthy();
  });

  it('M3 Keep this date: the warning goes, the contract keeps its date', async () => {
    h.gigDates = { 'e-9': '2026-11-28' };
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    // Its gig's date is read after the list, and moves it under Your turn.
    await screen.findByText(/^The gig moved to/);
    fireEvent.click(screen.getByText('Wedding agreement'));
    fireEvent.click(within(await screen.findByTestId('gig-moved')).getByRole('button', { name: 'Keep this date' }));
    await waitFor(() => expect(h.updates[h.updates.length - 1]).toEqual({ id: 'c-1', patch: { gig_date_kept: '2026-11-28' } }));
    await waitFor(() => expect(screen.queryByTestId('gig-moved')).toBeNull());
    expect(toasts.some((x) => x.message === 'The document keeps its date' && x.action?.label === 'Undo')).toBe(true);
  });

  it('H2 at 320 px: Attach the signed copy has a row of its own, and every action label may wrap', async () => {
    h.rows = [signedWedding];
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByText('Wedding agreement'));
    const attach = await screen.findByRole('button', { name: 'Attach the signed copy' });
    const pdf = screen.getByRole('button', { name: 'PDF' });
    expect(attach.parentElement).not.toBe(pdf.parentElement);
    for (const b of [attach, ...within(screen.getByTestId('doc-actions')).getAllByRole('button')]) {
      expect(b.className).toContain('whitespace-normal');
      expect(b.className).not.toContain('whitespace-nowrap');
      expect(b.className).toContain('h-auto');
    }
  });

  it('H2 the gig-moved buttons wrap too', async () => {
    h.gigDates = { 'e-9': '2026-11-28' };
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    // Its gig's date is read after the list, and moves it under Your turn.
    await screen.findByText(/^The gig moved to/);
    fireEvent.click(screen.getByText('Wedding agreement'));
    for (const b of within(await screen.findByTestId('gig-moved')).getAllByRole('button')) {
      expect(b.className).toContain('whitespace-normal');
      expect(b.className).not.toContain('whitespace-nowrap');
    }
  });
});

describe('Contracts & docs · block 6 review M1: the contract goes out as its client link', () => {
  const openSend = async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByText('Wedding agreement'));
    fireEvent.click(await screen.findByRole('button', { name: 'Resend' }));
    const sheet = (await screen.findByTestId('contract-send')).closest('[role="dialog"]') as HTMLElement;
    return { sheet, ways: within(sheet).getByRole('group', { name: 'How to send it' }) };
  };

  it('Email: the address is saved on the contract, BandWith emails the link, then it is Sent; no PDF to attach', async () => {
    const { sheet, ways } = await openSend();
    expect(within(sheet).getByText('BandWith emails the client a link to the contract, with the PDF on its page.')).toBeTruthy();
    fireEvent.change(within(sheet).getByLabelText('Client email'), { target: { value: 'emma.parker@example.com' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    // Review 2 M3: the server marks it Sent after the email; the app only reloads (no 'sent:' write from here).
    await waitFor(() => expect(h.calls).toEqual(['reload:c-1', 'check', 'link:c-1:en', 'reload:c-1', 'email:c-1:en', 'reload:c-1']));
    // The server reads the address on the contract: saved before the email.
    expect(h.updates).toContainEqual({ id: 'c-1', patch: { client_email: 'emma.parker@example.com' } });
    expect(toasts.some((x) => x.message === 'Email sent to emma.parker@example.com')).toBe(true);
    // Nothing saved to attach by hand, no mail app.
    expect(h.shared).toBe(0);
    expect(h.external).toEqual([]);
    await waitFor(() => expect(screen.queryByTestId('contract-send')).toBeNull());
  });

  it('review 2 M3: the email went out but the server could not mark it Sent: "Mark as sent" retries that alone', async () => {
    h.emailResult = { ok: true, marked: false };
    const { sheet, ways } = await openSend();
    fireEvent.change(within(sheet).getByLabelText('Client email'), { target: { value: 'emma.parker@example.com' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    expect(await within(sheet).findByText('Shared, but not marked as sent.')).toBeTruthy();
    expect(h.calls).toEqual(['reload:c-1', 'check', 'link:c-1:en', 'reload:c-1', 'email:c-1:en', 'reload:c-1']);
    // The email is not sent a second time: only the mark is retried.
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as sent' }));
    await waitFor(() => expect(h.calls).toEqual(['reload:c-1', 'check', 'link:c-1:en', 'reload:c-1', 'email:c-1:en', 'reload:c-1', 'sent:']));
    await waitFor(() => expect(screen.queryByTestId('contract-send')).toBeNull());
  });

  it('review 2 H1: the band\'s daily cap and a signed contract each say so', async () => {
    for (const [code, message] of [
      ['daily_limit', 'The band reached today\'s limit of contract emails. Share the link instead, or try again tomorrow.'],
      ['contract_signed', 'This contract is signed, so it isn\'t emailed again.'],
      ['user_daily_limit', 'You reached today\'s limit of contract emails. Share the link instead, or try again tomorrow.'],
    ] as const) {
      h.emailResult = { ok: false, code };
      h.calls.length = 0;
      h.updates.length = 0;
      const { sheet, ways } = await openSend();
      fireEvent.change(within(sheet).getByLabelText('Client email'), { target: { value: 'emma.parker@example.com' } });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
      expect(await within(sheet).findByText(message)).toBeTruthy();
      // Read before the PDF or link and again before the email, not after a refusal; never marked sent.
      expect(h.calls.filter((c) => c.startsWith('sent:') || c.startsWith('reload:'))).toEqual(['reload:c-1', 'reload:c-1']);
      cleanup();
    }
  });

  it('review 3 L2: the plan\'s client allowance opens the plan prompt, not "Share the link instead"', async () => {
    h.emailResult = { ok: false, code: 'plan_limit' };
    const hits: unknown[] = [];
    const onHit = (e: Event) => hits.push((e as CustomEvent).detail);
    window.addEventListener('bw:plan-limit', onHit);
    try {
      const { sheet, ways } = await openSend();
      fireEvent.change(within(sheet).getByLabelText('Client email'), { target: { value: 'emma.parker@example.com' } });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
      await waitFor(() => expect(hits).toEqual([{ key: 'client_events_month' }]));
      expect(within(sheet).queryByText(/Share the link instead/)).toBeNull();
      // Read before the PDF or link and again before the email, not after a refusal; never marked sent.
      expect(h.calls.filter((c) => c.startsWith('sent:') || c.startsWith('reload:'))).toEqual(['reload:c-1', 'reload:c-1']);
    } finally {
      window.removeEventListener('bw:plan-limit', onHit);
    }
  });

  it('review 4 L1: the email went out but the plan ran out before the Sent mark: the plan prompt, and "Mark as sent" stays', async () => {
    h.emailResult = { ok: true, marked: false, code: 'plan_limit' };
    const hits: unknown[] = [];
    const onHit = (e: Event) => hits.push((e as CustomEvent).detail);
    window.addEventListener('bw:plan-limit', onHit);
    try {
      const { sheet, ways } = await openSend();
      fireEvent.change(within(sheet).getByLabelText('Client email'), { target: { value: 'emma.parker@example.com' } });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
      await waitFor(() => expect(hits).toEqual([{ key: 'client_events_month' }]));
      expect(await within(sheet).findByText('Shared, but not marked as sent.')).toBeTruthy();
    } finally {
      window.removeEventListener('bw:plan-limit', onHit);
    }
  });

  it('Email refused (one a minute): it says so and the contract is not marked sent', async () => {
    h.emailResult = { ok: false, code: 'too_soon' };
    const { sheet, ways } = await openSend();
    fireEvent.change(within(sheet).getByLabelText('Client email'), { target: { value: 'emma.parker@example.com' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    expect(await within(sheet).findByText('An email was just sent. Wait a minute and try again.')).toBeTruthy();
    expect(h.calls.some((c) => c.startsWith('sent:'))).toBe(false);
  });

  it('WhatsApp: recorded first, then WhatsApp opens with the message and the contract\'s link', async () => {
    const win = { opener: {}, location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window);
    try {
      const { ways } = await openSend();
      fireEvent.click(within(ways).getByRole('button', { name: 'WhatsApp' }));
      await waitFor(() => expect(win.location.href).toMatch(/^https:\/\/wa\.me\/\?text=/));
      expect(h.calls).toEqual(['reload:c-1', 'check', 'link:c-1:en', 'sent:']);
      const text = decodeURIComponent(win.location.href.split('text=')[1]);
      expect(text).toContain('Here is the contract "Wedding agreement" for Hudson Valley Wedding on');
      expect(text).toContain(`Read it and download the PDF here: https://app.bandwith.fun/contract.html?t=${'e'.repeat(64)}`);
      expect(h.shared).toBe(0);
    } finally {
      open.mockRestore();
    }
  });

  it('Copy link: recorded first, then the message with the link is on the clipboard', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const { ways } = await openSend();
    fireEvent.click(within(ways).getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(h.calls).toEqual(['reload:c-1', 'check', 'link:c-1:en', 'sent:']);
    expect(String((writeText.mock.calls[0] as unknown[])[0])).toContain(`https://app.bandwith.fun/contract.html?t=${'e'.repeat(64)}`);
    await waitFor(() => expect(toasts.some((x) => x.message === 'Link copied')).toBe(true));
  });

  it('a rider keeps its PDF and its venue link', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /^Riders/ }));
    fireEvent.click(await screen.findByText('Stage rider'));
    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
    const sheet = (await screen.findByTestId('contract-send')).closest('[role="dialog"]') as HTMLElement;
    // The hint names a button that is there: no way to send it is called Email any more.
    expect(within(sheet).getByText('Only Send needs an email address.')).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Send by email' }).textContent).toBe('Send');
  });
});

describe('Contracts & docs · block 6 D drawing: a rider shared but not marked as sent', () => {
  it('says so with Mark as sent, which saves Sent without sharing again', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    h.failUpdates = 1;
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /^Riders/ }));
    fireEvent.click(await screen.findByText('Stage rider'));
    fireEvent.click(await screen.findByRole('button', { name: 'Web link' }));
    expect(await screen.findByText('Shared, but not marked as sent.')).toBeTruthy();
    expect(writeText).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Mark as sent' }));
    await waitFor(() => expect(toasts.some((x) => x.message === 'Marked as sent')).toBe(true));
    expect(h.updates).toHaveLength(2);
    expect(h.updates[1]).toMatchObject({ id: 'r-1', patch: { status: 'sent' } });
    expect(typeof h.updates[1].patch.sent_at).toBe('string');
    // Not shared again.
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Shared, but not marked as sent.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mark as sent' })).toBeNull();
  });
});
