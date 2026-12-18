/**
 * Codex r3 #11 / r4 #3, #7: an older proposal with a cleared option, agreed by
 * phone (no client link). Final balance asks the balance on the agreed terms:
 * the link it makes shows the quote as recorded, without the package's
 * choices, so it can be sent (the quote can't be edited once accepted). With
 * no link at all (it could not be made), nothing is offered: sends, "Mark as
 * paid" and Undo all work on the link (185 keeps the deposit before "paid" there).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ publish: vi.fn(), publishLink: vi.fn(), email: vi.fn(), open: vi.fn(), state: vi.fn(), paid: vi.fn(), markSent: vi.fn(), undo: vi.fn(), fee: { v: 2000 } }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: mocks.open }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ currency: 'USD', stripe_payment_link: '', bank_account_holder: '', bank_iban: '' })),
}));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: mocks.state,
  getBalanceGig: vi.fn(async () => ({
    data: { id: 'evt-1', status: 'confirmed', currency: 'USD', event_date: '2099-06-12', fee: mocks.fee.v, deposit_amount: null, deposit_paid: false, payment_status: 'pending' },
    error: null,
  })),
  publishQuoteLink: mocks.publishLink,
  publishQuoteBalance: mocks.publish,
  sendQuoteBalanceEmail: mocks.email,
  markQuoteBalancePaid: mocks.paid,
  markQuoteBalanceSent: mocks.markSent,
  undoQuoteBalanceSend: mocks.undo,
}));
vi.setConfig({ testTimeout: 30_000 });

import { BalanceRequestSheet } from '../BalanceRequestSheet';

const option = (id: string, grossFee: number) => ({ id, name: id, lineupLabel: '4 Musicians', grossFee, discountPercent: 0, vatRate: 0, totalWithVat: grossFee, depositPercentage: 0 });
const quote = {
  id: 'q-1', quoteNumber: 'Q-2027-0008', status: 'ACCEPTED', clientName: 'Jordan Lee', clientEmail: 'jordan@brooklynevents.example',
  currency: 'USD', total: 2000, subtotal: 2000, baseFee: 2000, depositRequired: false, eventDate: '2099-06-12', eventName: 'Rooftop wedding',
  musicians: [], customItems: [], includeProposalSummary: true, quoteOptions: [option('opt-a', 2500), option('opt-b', 0)],
} as any;

const link = {
  quote_id: 'q-1', token: 'a'.repeat(64), lang: 'en', status: 'sent', version: 1, version_at: null, pdf_url: null, pdf_version: null,
  sent_at: null, first_viewed_at: null, responded_at: null, accepted_name: null, accepted_version: null,
  decline_reason: null, revoked_at: null, balance: null, balance_version: 0, balance_at: null, balance_sent_at: null, balance_paid_at: null,
};

beforeEach(() => {
  for (const m of Object.values(mocks)) if (typeof m === 'function') m.mockReset();
  mocks.fee.v = 2000;
  mocks.state.mockResolvedValue({ data: { link: null, activity: [] }, error: null });
});
afterEach(() => cleanup());

describe('Final balance for a package with an option that has no price', () => {
  it('makes the link on the agreed terms (no choices) and can be sent', async () => {
    mocks.publishLink.mockImplementation(async () => {
      mocks.state.mockResolvedValue({ data: { link, activity: [] }, error: null });
      return { data: link.token, error: null };
    });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    await waitFor(() => expect(mocks.publishLink).toHaveBeenCalled());
    const snap = mocks.publishLink.mock.calls[0][1];
    expect(snap.options ?? null).toBeNull();
    expect(JSON.stringify(snap)).not.toContain('opt-b');
    const copy = await screen.findByRole('button', { name: /copy link/i });
    await waitFor(() => expect((copy as HTMLButtonElement).disabled).toBe(false));
  });

  // Codex loop r3 #5: only where there is still no link; one made meanwhile is used, never overwritten.
  it('creates the link only if there is none (version 0); one made meanwhile is the one used', async () => {
    mocks.publishLink.mockImplementation(async () => {
      // Another admin shared the proposal meanwhile: the server refuses (40001) and that link stays.
      mocks.state.mockResolvedValue({ data: { link: { ...link, version: 1 }, activity: [] }, error: null });
      return { data: null, error: { code: '40001', message: 'version changed' } };
    });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    await waitFor(() => expect(mocks.publishLink).toHaveBeenCalled());
    expect(mocks.publishLink.mock.calls[0][5]).toBe(0);
    const copy = await screen.findByRole('button', { name: /copy link/i });
    await waitFor(() => expect((copy as HTMLButtonElement).disabled).toBe(false));
  });

  it('no link could be made: it says so, and nothing can be sent or marked paid', async () => {
    mocks.publishLink.mockResolvedValue({ data: null, error: { message: 'offline' } });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    expect((await screen.findByRole('alert')).textContent).toBe('Could not load the balance. Check your connection and try again.');
    const actions = screen.queryAllByRole('button').filter((b) => /email|whatsapp|copy link|mark as paid|undo/i.test(b.textContent || ''));
    expect(actions).toHaveLength(0);
    expect(mocks.paid).not.toHaveBeenCalled();
  });

  // Run-4 #3: the link made meanwhile was already accepted (another admin shared the package, the client chose):
  // its terms may not be the ones this sheet has, so it offers nothing.
  it('a link made meanwhile and already accepted: open the quote again, nothing offered', async () => {
    mocks.publishLink.mockImplementation(async () => {
      mocks.state.mockResolvedValue({ data: { link: { ...link, status: 'accepted', version: 2, accepted_version: 2 }, activity: [] }, error: null });
      return { data: null, error: { code: '40001', message: 'version changed' } };
    });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This quote changed meanwhile (another client, or another admin). Close this and open the quote again.',
    );
    const actions = screen.queryAllByRole('button').filter((b) => /email|whatsapp|copy link|mark as paid|undo/i.test(b.textContent || ''));
    expect(actions).toHaveLength(0);
  });

  // Run-4 #3: the client accepts after the sheet opened: the balance worked out before is not sent.
  it('the link moved on before the send: nothing is published or sent', async () => {
    mocks.state.mockResolvedValue({ data: { link, activity: [] }, error: null });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    const copy = await screen.findByRole('button', { name: /copy link/i });
    await waitFor(() => expect((copy as HTMLButtonElement).disabled).toBe(false));
    mocks.state.mockResolvedValue({ data: { link: { ...link, status: 'accepted', version: 2, accepted_version: 2 }, activity: [] }, error: null });
    Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => {}) } });
    fireEvent.click(copy);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This quote changed meanwhile (another client, or another admin). Close this and open the quote again.',
    );
    expect(mocks.publish).not.toHaveBeenCalled();
    // Codex r7 #4: and nothing reached the clipboard.
    await new Promise((r) => setTimeout(r, 50));
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });

  // Codex r7 #3 #5: the server checks what the sheet read, under its locks (an acceptance or "paid" since): refused, nothing copied.
  it('publishes only on the link the sheet read; refused, nothing reaches the clipboard', async () => {
    mocks.state.mockResolvedValue({ data: { link, activity: [] }, error: null });
    mocks.publish.mockResolvedValue({ data: null, error: new Error('BW_QUOTE_CHANGED: the quote or its balance changed since this sheet read it') });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    const copy = await screen.findByRole('button', { name: /copy link/i });
    await waitFor(() => expect((copy as HTMLButtonElement).disabled).toBe(false));
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    fireEvent.click(copy);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This quote changed meanwhile (another client, or another admin). Close this and open the quote again.',
    );
    expect(mocks.publish).toHaveBeenCalledTimes(1);
    expect(mocks.publish.mock.calls[0][2]).toEqual({ version: 1, accepted_version: null, status: 'sent', token: link.token, balance_version: 0, paid: false, basis: 'quote' });
    await new Promise((r) => setTimeout(r, 50));
    expect(writeText).not.toHaveBeenCalled();
  });
  // Codex r8 #3 #7 #8: one server call publishes and records (pending for Copy); the message carries the
  // token the server returned; the clipboard write confirms the send, a failed one puts it back.
  const sentNow = { token: 'b'.repeat(64), balance_version: 3, changed: true, recorded: true, pending: true, kind: 'balance_requested' };
  /** The server's publish: the link now has the token and balance version it returned (or another, `after`). */
  const published = (after: Partial<Record<keyof typeof link, unknown>> = {}) => async () => {
    mocks.state.mockResolvedValue({ data: { link: { ...link, token: sentNow.token, balance_version: 3, ...after }, activity: [] }, error: null });
    return { data: sentNow, error: null };
  };
  it('Copy: recorded with the publish as pending, confirmed once copied, with the token the server returned', async () => {
    mocks.state.mockResolvedValue({ data: { link, activity: [] }, error: null });
    mocks.publish.mockImplementation(published());
    mocks.markSent.mockResolvedValue({ data: 'balance_requested', error: null, pending: false });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    const copy = await screen.findByRole('button', { name: /copy link/i });
    await waitFor(() => expect((copy as HTMLButtonElement).disabled).toBe(false));
    const writeText = vi.fn(async (_: string) => {});
    Object.assign(navigator, { clipboard: { writeText } });
    fireEvent.click(copy);
    await waitFor(() => expect(mocks.markSent).toHaveBeenCalled());
    expect(mocks.publish.mock.calls[0][3]).toEqual({ kind: 'sent', channel: 'copy', pending: true });
    // Codex r9 #1: the agreed total, on the quote's basis (the server never takes the gig's fee unasked).
    expect(mocks.publish.mock.calls[0][2]).toMatchObject({ token: 'a'.repeat(64), basis: 'quote' });
    expect(writeText.mock.calls[0][0]).toContain('b'.repeat(64));
    expect(writeText.mock.calls[0][0]).not.toContain('a'.repeat(64));
    expect(mocks.markSent.mock.calls).toEqual([['q-1', 'sent', 'copy', 3, false]]);
    expect(mocks.undo).not.toHaveBeenCalled();
  });

  // Codex r9 #1: the gig's fee is asked only when picked, and the server is told so.
  it('Use the gig fee: the publish says the gig is the basis', async () => {
    mocks.fee.v = 1800;
    mocks.state.mockResolvedValue({ data: { link, activity: [] }, error: null });
    mocks.publish.mockImplementation(published());
    mocks.markSent.mockResolvedValue({ data: 'balance_requested', error: null, pending: false });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    fireEvent.click(await screen.findByRole('button', { name: /use the gig fee/i }));
    const copy = await screen.findByRole('button', { name: /copy link/i });
    await waitFor(() => expect((copy as HTMLButtonElement).disabled).toBe(false));
    Object.assign(navigator, { clipboard: { writeText: vi.fn(async (_: string) => {}) } });
    fireEvent.click(copy);
    await waitFor(() => expect(mocks.publish).toHaveBeenCalled());
    expect(mocks.publish.mock.calls[0][2]).toMatchObject({ basis: 'gig' });
    expect(mocks.publish.mock.calls[0][1]).toMatchObject({ total: 1800 });
  });

  // Codex r9 #6: the link moved right after the publish (another admin shared it again): the copy is
  // dropped and the pending send put back; the dead token never reaches the clipboard.
  it('Copy: the link changed right after the publish: nothing copied, the send put back', async () => {
    mocks.state.mockResolvedValue({ data: { link, activity: [] }, error: null });
    mocks.publish.mockImplementation(published({ token: 'c'.repeat(64) }));
    mocks.undo.mockResolvedValue({ data: true, error: null });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    const copy = await screen.findByRole('button', { name: /copy link/i });
    await waitFor(() => expect((copy as HTMLButtonElement).disabled).toBe(false));
    const writeText = vi.fn(async (_: string) => {});
    Object.assign(navigator, { clipboard: { writeText } });
    fireEvent.click(copy);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This quote changed meanwhile (another client, or another admin). Close this and open the quote again.',
    );
    await waitFor(() => expect(mocks.undo.mock.calls).toEqual([['q-1', 3]]));
    expect(writeText).not.toHaveBeenCalled();
    expect(mocks.markSent).not.toHaveBeenCalled();
  });

  // Codex r10 #5: marked paid between the publish and the re-read: no payment request goes out, the send is put back.
  it('Copy: the balance was marked paid right after the publish: nothing copied, the send put back', async () => {
    mocks.state.mockResolvedValue({ data: { link, activity: [] }, error: null });
    mocks.publish.mockImplementation(published({ balance_paid_at: '2099-06-01T10:00:00Z' }));
    mocks.undo.mockResolvedValue({ data: true, error: null });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    const copy = await screen.findByRole('button', { name: /copy link/i });
    await waitFor(() => expect((copy as HTMLButtonElement).disabled).toBe(false));
    const writeText = vi.fn(async (_: string) => {});
    Object.assign(navigator, { clipboard: { writeText } });
    fireEvent.click(copy);
    await waitFor(() => expect(mocks.undo.mock.calls).toEqual([['q-1', 3]]));
    expect(writeText).not.toHaveBeenCalled();
    expect(mocks.markSent).not.toHaveBeenCalled();
  });

  // Codex r9 #7: a second tap while the first copy runs does nothing (one publish, one pending send).
  it('Copy: a second tap while it runs is ignored', async () => {
    mocks.state.mockResolvedValue({ data: { link, activity: [] }, error: null });
    let release: () => void = () => {};
    mocks.publish.mockImplementation(async () => {
      await new Promise<void>((r) => { release = r; });
      return published()();
    });
    mocks.markSent.mockResolvedValue({ data: 'balance_requested', error: null, pending: false });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    const copy = await screen.findByRole('button', { name: /copy link/i });
    await waitFor(() => expect((copy as HTMLButtonElement).disabled).toBe(false));
    Object.assign(navigator, { clipboard: { writeText: vi.fn(async (_: string) => {}) } });
    fireEvent.click(copy);
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: /copy link/i }));
    await new Promise((r) => setTimeout(r, 30));
    expect(mocks.publish).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(mocks.markSent).toHaveBeenCalledTimes(1));
  });

  // Codex r10 #4: WhatsApp's final confirmation refused (another admin's balance meanwhile): WhatsApp never opens
  // with the old message; the window is closed and the sheet says why.
  it('WhatsApp: a refused final confirmation opens nothing', async () => {
    mocks.state.mockResolvedValue({ data: { link, activity: [] }, error: null });
    mocks.publish.mockImplementation(published());
    mocks.markSent.mockResolvedValue({ data: null, error: new Error('BW_BALANCE_CHANGED: another balance was published meanwhile') });
    const win = { close: vi.fn(), opener: {}, location: { href: '' } };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window);
    try {
      render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
      const wa = await screen.findByRole('button', { name: /^whatsapp$/i });
      await waitFor(() => expect((wa as HTMLButtonElement).disabled).toBe(false));
      fireEvent.click(wa);
      expect((await screen.findByRole('alert')).textContent).toBe(
        'Someone changed the balance meanwhile, so this send was not recorded. Check the balance and send it again.',
      );
      expect(mocks.markSent.mock.calls).toEqual([['q-1', 'sent', 'whatsapp', 3, false]]);
      expect(win.close).toHaveBeenCalled();
      expect(win.location.href).toBe('');
      expect(mocks.open).not.toHaveBeenCalled();
    } finally {
      openSpy.mockRestore();
    }
  });

  it('Copy: the clipboard refused it, so the send is put back (not recorded as sent)', async () => {
    mocks.state.mockResolvedValue({ data: { link, activity: [] }, error: null });
    mocks.publish.mockImplementation(published());
    mocks.undo.mockResolvedValue({ data: true, error: null });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    const copy = await screen.findByRole('button', { name: /copy link/i });
    await waitFor(() => expect((copy as HTMLButtonElement).disabled).toBe(false));
    Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => { throw new Error('NotAllowedError'); }) } });
    fireEvent.click(copy);
    expect((await screen.findByRole('alert')).textContent).toBe('Could not copy the link.');
    expect(mocks.undo.mock.calls).toEqual([['q-1', 3]]);
    expect(mocks.markSent).not.toHaveBeenCalled();
  });
});
