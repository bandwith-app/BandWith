/**
 * Audit of #754 (12-22), contracts: M3 an email with no clear answer is never "not sent";
 * M4 a write from an out-of-date list never undoes what happened since (sent, edited, signed);
 * M5 an old draft on the device is offered, not put over a document that changed.
 * The real contract services on an in-memory table with the server's updated_at trigger.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within, act } from '@testing-library/react';

type Row = Record<string, any>;
const db = vi.hoisted(() => ({
  rows: [] as any[],
  clock: 0,
  /** What functions.invoke('send-email') does and answers. */
  email: (async () => ({ data: { success: true, marked: true }, error: null })) as () => Promise<any>,
  /** The next update is written but its answer is lost. */
  loseAnswer: false,
  /** The next reads of one contract get no answer. */
  noRead: false,
}));
const stamp = () => new Date(Date.UTC(2026, 11, 20, 10, 0, ++db.clock)).toISOString();
/** Another admin, or the server, writes the row. */
const elsewhere = (id: string, patch: Row) => Object.assign(db.rows.find((r) => r.id === id)!, patch, { updated_at: stamp() });
const row = (id = 'c-1') => db.rows.find((r) => r.id === id)!;

vi.mock('@/lib/supabase', async (orig) => {
  const from = (table: string) => {
    const conds: ((r: Row) => boolean)[] = [];
    let patch: Row | null = null;
    let gone = false;
    const run = () => {
      const hit = (table === 'contracts' ? db.rows : []).filter((r) => conds.every((c) => c(r)));
      if (gone) db.rows = db.rows.filter((r) => !hit.includes(r));
      if (patch) {
        hit.forEach((r) => elsewhere(r.id, patch!));
        if (db.loseAnswer) {
          db.loseAnswer = false;
          return { data: null, error: { message: 'Failed to fetch' } };
        }
      }
      return { data: hit.map((r) => ({ ...r })), error: null };
    };
    const b: any = {
      select: () => b, order: () => b, limit: () => b, gte: () => b, in: () => b,
      delete: () => ((gone = true), b),
      update: (p: Row) => ((patch = p), b),
      eq: (k: string, v: unknown) => (conds.push((r) => r[k] === v), b),
      neq: (k: string, v: unknown) => (conds.push((r) => r[k] !== v), b),
      maybeSingle: async () => {
        if (db.noRead && table === 'contracts') return { data: null, error: { message: 'Failed to fetch' } };
        const { data, error } = run();
        return { data: data?.[0] ?? null, error };
      },
      then: (ok: any, no: any) => Promise.resolve(run()).then(ok, no),
    };
    return b;
  };
  return {
    ...(await orig<typeof import('@/lib/supabase')>()),
    getSafeUser: vi.fn(async () => ({ data: { user: { id: 'u-1' } }, error: null })),
    supabase: {
      from,
      rpc: vi.fn(async (name: string) => ({ data: name === 'bw_contract_share_link' ? 'e'.repeat(64) : true, error: null })),
      functions: { invoke: vi.fn(() => db.email()) },
    },
  };
});
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/usePlan', async (orig) => ({ ...(await orig<object>()), fetchBandPlan: vi.fn(async () => null) }));
vi.mock('@/lib/planNudge', () => ({ notePlanUse: vi.fn() }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
const files = vi.hoisted(() => ({ share: vi.fn(async () => 'downloaded' as string), external: vi.fn(async () => undefined) }));
vi.mock('@/lib/nativeFiles', async (orig) => ({ ...(await orig<object>()), shareFile: files.share, openExternal: files.external }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
vi.setConfig({ testTimeout: 30000 });

import { isRefusal } from '@/lib/saveAction';
import { ContractsView } from '../ContractsView';
import { ContractChangedError, markContractSent, saveContractEdits, updateContract, type Contract } from '@/lib/services/contracts';

const wedding = (over: Row = {}): Row => ({
  id: 'c-1', band_id: 'b-1', event_id: null, title: 'Wedding agreement', type: 'contract', status: 'draft',
  event_name: 'Hudson Valley Wedding', event_date: '2027-05-22', client_name: 'Emma Parker', client_email: 'emma@example.com',
  content: 'Two sets of 45 minutes.', file_url: null, sent_at: null, viewed_at: null, signed_at: null, emailed_at: null, expires_at: null,
  version: 1, gig_date_kept: null, created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', ...over,
});
const toasts: { message: string; type: string; action?: { label: string; onClick: () => unknown } }[] = [];
const onToast = (e: Event) => toasts.push((e as CustomEvent).detail);

beforeEach(() => {
  localStorage.clear();
  db.rows = [wedding()];
  db.clock = 0;
  db.loseAnswer = false;
  db.noRead = false;
  db.email = async () => ({ data: { success: true, marked: true }, error: null });
  toasts.length = 0;
  window.addEventListener('bw:toast', onToast);
});
afterEach(() => {
  window.removeEventListener('bw:toast', onToast);
  cleanup();
});

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const show = async () => {
  render(<ContractsView onBack={() => {}} bandId="b-1" />);
  await screen.findByText('Wedding agreement');
};
const menu = async (item: string) => {
  fireEvent.click(screen.getByRole('button', { name: /Actions for|More|Options/ }));
  fireEvent.click(await within(await screen.findByRole('dialog', { name: 'Options' })).findByRole('button', { name: item }));
};
const openEdit = async () => {
  await menu('Edit');
  await screen.findByLabelText('Notes & terms');
};
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
const formGone = () => waitFor(() => expect(screen.queryByLabelText('Notes & terms')).toBeNull(), { timeout: 5000 });

describe('M4 writes from an older copy (services)', () => {
  const edits = (content: string) => ({
    type: 'contract' as const, title: 'Wedding agreement', clientName: 'Emma Parker', clientEmail: 'emma@example.com',
    eventName: 'Hudson Valley Wedding', eventDate: '2027-05-22', content, eventId: null,
  });
  const loaded = () => ({ ...row() }) as unknown as Contract;

  it('a) emailed meanwhile: the edit is saved and the contract goes back to Draft, as changed after sending', async () => {
    const prev = loaded();
    elsewhere('c-1', { status: 'sent', sent_at: '2026-12-20T09:00:00Z', emailed_at: '2026-12-20T09:00:00Z' });
    const { data, error } = await saveContractEdits('c-1', edits('Three sets.'), prev);
    expect(error).toBeNull();
    expect(data).toMatchObject({ status: 'draft', content: 'Three sets.', sent_at: '2026-12-20T09:00:00Z' });
  });

  it('b) signed meanwhile: the signed text is not touched', async () => {
    const prev = loaded();
    elsewhere('c-1', { status: 'signed', signed_at: '2026-12-20T09:00:00Z' });
    const { data, error } = await saveContractEdits('c-1', edits('Three sets.'), prev);
    expect(data).toBeNull();
    expect(error).toBeInstanceOf(ContractChangedError);
    expect(row()).toMatchObject({ status: 'signed', content: 'Two sets of 45 minutes.' });
  });

  it('c) signed meanwhile: marking it sent leaves it Signed', async () => {
    elsewhere('c-1', { status: 'signed', signed_at: '2026-12-20T09:00:00Z' });
    const { error } = await markContractSent('c-1');
    expect(error).toBeInstanceOf(ContractChangedError);
    expect(row()).toMatchObject({ status: 'signed', sent_at: null });
  });

  it('d) edited meanwhile: the other edit stays, and comes back with the error', async () => {
    const prev = loaded();
    elsewhere('c-1', { content: 'One set.' });
    const { error } = await saveContractEdits('c-1', edits('Three sets.'), prev);
    expect((error as ContractChangedError).fresh.content).toBe('One set.');
    expect(row().content).toBe('One set.');
  });

  it('only opened by the client meanwhile: the write goes through; an Undo after a send does not', async () => {
    elsewhere('c-1', { status: 'sent', sent_at: '2026-12-20T09:00:00Z' });
    const prev = loaded();
    elsewhere('c-1', { status: 'viewed', viewed_at: '2026-12-20T09:30:00Z' });
    expect((await updateContract('c-1', { gig_date_kept: '2027-05-29' }, prev)).error).toBeNull();
    const made = loaded();
    elsewhere('c-1', { emailed_at: '2026-12-20T09:40:00Z' });
    expect((await updateContract('c-1', { gig_date_kept: null }, made, { strict: true })).error).toBeInstanceOf(ContractChangedError);
  });

  it('a first try whose answer was lost: trying again is saved, not "changed"', async () => {
    const prev = loaded();
    db.loseAnswer = true;
    expect((await saveContractEdits('c-1', edits('Three sets.'), prev)).error).not.toBeNull();
    const again = await saveContractEdits('c-1', edits('Three sets.'), prev);
    expect(again.error).toBeNull();
    expect(again.data?.content).toBe('Three sets.');
  });

  it('refused (no longer an admin): still said as a refusal, never as changed', async () => {
    const prev = loaded();
    db.rows = [];
    const { error } = await saveContractEdits('c-1', edits('Three sets.'), prev);
    expect(error).not.toBeInstanceOf(ContractChangedError);
    expect(error?.message).toMatch(/only band admins/);
    // For good (219): the form shows what is saved, read-only.
    expect(isRefusal(error)).toBe(true);
  });
});

describe('M4 on the screen', () => {
  it('another admin edited it: what was typed stays, their version can be loaded, and the typed one put back', async () => {
    await show();
    await openEdit();
    type('Notes & terms', 'Three sets.');
    elsewhere('c-1', { content: 'One set.' });
    save();
    const box = await screen.findByTestId('contract-changed');
    expect(box.textContent).toContain('Someone else changed this document while you were editing.');
    expect(field('Notes & terms').value).toBe('Three sets.');
    expect(row().content).toBe('One set.');
    fireEvent.click(within(box).getByRole('button', { name: 'Load the latest version' }));
    expect(field('Notes & terms').value).toBe('One set.');
    fireEvent.click(within(screen.getByTestId('contract-draft-offered')).getByRole('button', { name: 'Open it' }));
    expect(field('Notes & terms').value).toBe('Three sets.');
    save();
    await formGone();
    expect(row().content).toBe('Three sets.');
  });

  it('"Save mine instead" writes over theirs, only when asked', async () => {
    await show();
    await openEdit();
    type('Notes & terms', 'Three sets.');
    elsewhere('c-1', { content: 'One set.' });
    save();
    fireEvent.click(await screen.findByRole('button', { name: 'Save mine instead' }));
    await formGone();
    expect(row().content).toBe('Three sets.');
  });

  it('signed while editing: nothing to save over, the signed contract opens', async () => {
    await show();
    await openEdit();
    type('Notes & terms', 'Three sets.');
    elsewhere('c-1', { status: 'signed', signed_at: '2026-12-20T09:00:00Z' });
    save();
    const box = await screen.findByTestId('contract-changed');
    expect(box.textContent).toContain('This contract was signed while you were editing');
    expect(within(box).queryByRole('button', { name: 'Save mine instead' })).toBeNull();
    fireEvent.click(within(box).getByRole('button', { name: 'Load the latest version' }));
    await formGone();
    expect(row()).toMatchObject({ status: 'signed', content: 'Two sets of 45 minutes.' });
  });

  it('Undo of "Marked as signed" is not written over what happened since', async () => {
    await show();
    await menu('Mark as signed');
    await waitFor(() => expect(row().status).toBe('signed'));
    await waitFor(() => expect(toasts.some((x) => x.message === 'Marked as signed')).toBe(true));
    elsewhere('c-1', { file_url: 'sb://band-files/b-1/signed-contracts/c-1-x-copy.pdf' });
    await act(async () => { await toasts.find((x) => x.message === 'Marked as signed')!.action!.onClick(); });
    expect(row()).toMatchObject({ status: 'signed', file_url: 'sb://band-files/b-1/signed-contracts/c-1-x-copy.pdf' });
    expect(toasts[toasts.length - 1].message).toBe('Couldn’t undo: the document changed since.');
  });
});

describe('review of the fixes: Undo puts back what the write replaced', () => {
  const tapSigned = async () => {
    await menu('Mark as signed');
    await waitFor(() => expect(toasts.some((x) => x.message === 'Marked as signed')).toBe(true));
    return toasts.find((x) => x.message === 'Marked as signed')!;
  };

  it('signed by another admin, with their signed copy: no Undo that would take it away', async () => {
    await show();
    elsewhere('c-1', { status: 'signed', signed_at: '2026-12-20T09:00:00Z', file_url: 'sb://band-files/b-1/signed-contracts/c-1-x-copy.pdf' });
    expect((await tapSigned()).action).toBeUndefined();
    expect(row()).toMatchObject({ status: 'signed', signed_at: '2026-12-20T09:00:00Z', file_url: 'sb://band-files/b-1/signed-contracts/c-1-x-copy.pdf' });
  });

  it('emailed since the list was read: Undo goes back to Sent, not to Draft', async () => {
    await show();
    elsewhere('c-1', { status: 'sent', sent_at: '2026-12-20T09:00:00Z', emailed_at: '2026-12-20T09:00:00Z' });
    const toast = await tapSigned();
    await act(async () => { await toast.action!.onClick(); });
    expect(row()).toMatchObject({ status: 'sent', sent_at: '2026-12-20T09:00:00Z', signed_at: null });
  });

  it('signed since the list was read: Delete leaves it, and shows it signed', async () => {
    await show();
    elsewhere('c-1', { status: 'signed', signed_at: '2026-12-20T09:00:00Z' });
    await menu('Delete');
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(/This contract was signed meanwhile/)).toBeTruthy();
    expect(db.rows).toHaveLength(1);
  });
});

describe('M5 a draft from before the document changed', () => {
  const keepDraft = async () => {
    await show();
    await openEdit();
    type('Notes & terms', 'Two sets of 45 minutes. Parking for 2 vans.');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save draft' }));
    await formGone();
    cleanup();
  };

  it('opens the saved version and offers the draft', async () => {
    await keepDraft();
    elsewhere('c-1', { event_date: '2027-05-29', content: 'Two sets, May 29.' });
    await show();
    await openEdit();
    expect(field('Notes & terms').value).toBe('Two sets, May 29.');
    const offer = screen.getByTestId('contract-draft-offered');
    expect(offer.textContent).toContain('You have an unsaved draft from');
    expect(offer.textContent).toContain('The document changed since then.');
    fireEvent.click(within(offer).getByRole('button', { name: 'Open it' }));
    expect(field('Notes & terms').value).toBe('Two sets of 45 minutes. Parking for 2 vans.');
  });

  it('typing in the saved version, and saving it, never takes the older draft away; Discard does', async () => {
    await keepDraft();
    elsewhere('c-1', { content: 'Two sets, May 29.' });
    await show();
    await openEdit();
    type('Notes & terms', 'Two sets, May 29. Load-in at 3 PM.');
    save();
    await formGone();
    expect(row().content).toBe('Two sets, May 29. Load-in at 3 PM.');
    cleanup();
    await show();
    await openEdit();
    expect(field('Notes & terms').value).toBe('Two sets, May 29. Load-in at 3 PM.');
    fireEvent.click(within(screen.getByTestId('contract-draft-offered')).getByRole('button', { name: 'Open it' }));
    expect(field('Notes & terms').value).toBe('Two sets of 45 minutes. Parking for 2 vans.');
    // Not typed further, not saved: still there the next time.
    cleanup();
    await show();
    await openEdit();
    expect(field('Notes & terms').value).toBe('Two sets of 45 minutes. Parking for 2 vans.');
  });

  it('a second draft put aside keeps the first one behind it: both come back', async () => {
    await keepDraft();
    elsewhere('c-1', { content: 'Two sets, May 29.' });
    await show();
    await openEdit();
    // The first draft is on offer, untouched, when the document changes again under a new text.
    type('Notes & terms', 'Three sets, load-in at 3 PM.');
    elsewhere('c-1', { content: 'Two sets, June 5.' });
    save();
    fireEvent.click(await screen.findByRole('button', { name: 'Load the latest version' }));
    expect(field('Notes & terms').value).toBe('Two sets, June 5.');
    cleanup();
    await show();
    await openEdit();
    const offer = () => within(screen.getByTestId('contract-draft-offered'));
    fireEvent.click(offer().getByRole('button', { name: 'Open it' }));
    expect(field('Notes & terms').value).toBe('Three sets, load-in at 3 PM.');
    fireEvent.click(offer().getByRole('button', { name: 'Open it' }));
    expect(field('Notes & terms').value).toBe('Two sets of 45 minutes. Parking for 2 vans.');
    // The one typed in between is on offer again, not gone.
    fireEvent.click(offer().getByRole('button', { name: 'Open it' }));
    expect(field('Notes & terms').value).toBe('Three sets, load-in at 3 PM.');
  });

  it('a second draft gone stale: the first one stays behind it, and Discard drops only the one shown', async () => {
    await keepDraft();
    elsewhere('c-1', { content: 'Two sets, May 29.' });
    await show();
    await openEdit();
    type('Notes & terms', 'Three sets, load-in at 3 PM.');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save draft' }));
    await formGone();
    cleanup();
    elsewhere('c-1', { content: 'Two sets, June 5.' });
    await show();
    await openEdit();
    const offer = () => within(screen.getByTestId('contract-draft-offered'));
    fireEvent.click(offer().getByRole('button', { name: 'Discard' }));
    fireEvent.click(offer().getByRole('button', { name: 'Open it' }));
    expect(field('Notes & terms').value).toBe('Two sets of 45 minutes. Parking for 2 vans.');
    expect(screen.queryByTestId('contract-draft-offered')).toBeNull();
  });

  it('storage full with an older draft waiting already: both are kept', async () => {
    await keepDraft();
    elsewhere('c-1', { content: 'Two sets, May 29.' });
    await show();
    await openEdit();
    type('Notes & terms', 'Three sets, load-in at 3 PM.');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save draft' }));
    await formGone();
    cleanup();
    elsewhere('c-1', { content: 'Two sets, June 5.' });
    await show();
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    try {
      await openEdit();
    } finally {
      full.mockRestore();
    }
    const offer = () => within(screen.getByTestId('contract-draft-offered'));
    fireEvent.click(offer().getByRole('button', { name: 'Open it' }));
    expect(field('Notes & terms').value).toBe('Three sets, load-in at 3 PM.');
    fireEvent.click(offer().getByRole('button', { name: 'Open it' }));
    expect(field('Notes & terms').value).toBe('Two sets of 45 minutes. Parking for 2 vans.');
  });

  it('a device with room for one copy: loading the latest version keeps what was typed on it, not just in memory', async () => {
    await show();
    await openEdit();
    type('Notes & terms', 'Three sets, load-in at 3 PM.');
    elsewhere('c-1', { content: 'Two sets, June 5.' });
    save();
    const real = localStorage.setItem.bind(localStorage);
    const held = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter((k) => k.startsWith('bw:form-draft:'));
    const kept = () => held().map((k) => localStorage.getItem(k)).join('');
    const load = await screen.findByRole('button', { name: 'Load the latest version' });
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    expect(kept()).toContain('Three sets, load-in at 3 PM.');
    const oneCopy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (held().some((h) => h !== k)) throw new DOMException('full', 'QuotaExceededError');
      real(k, v);
    });
    try {
      fireEvent.click(load);
    } finally {
      oneCopy.mockRestore();
    }
    expect(kept()).toContain('Three sets, load-in at 3 PM.');
  });

  it('storage full when the form opens: typing and saving the new version still keeps the older draft', async () => {
    await keepDraft();
    elsewhere('c-1', { content: 'Two sets, May 29.' });
    await show();
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    try {
      await openEdit();
      expect(screen.getByTestId('contract-draft-offered')).toBeTruthy();
    } finally {
      full.mockRestore();
    }
    type('Notes & terms', 'Two sets, May 29. Load-in at 3 PM.');
    save();
    await formGone();
    await openEdit();
    expect(field('Notes & terms').value).toBe('Two sets, May 29. Load-in at 3 PM.');
    fireEvent.click(within(screen.getByTestId('contract-draft-offered')).getByRole('button', { name: 'Discard' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await formGone();
    await openEdit();
    expect(screen.queryByTestId('contract-draft-offered')).toBeNull();
  });

  it('Discard drops the older draft for good', async () => {
    await keepDraft();
    elsewhere('c-1', { content: 'Two sets, May 29.' });
    await show();
    await openEdit();
    fireEvent.click(within(screen.getByTestId('contract-draft-offered')).getByRole('button', { name: 'Discard' }));
    expect(screen.queryByTestId('contract-draft-offered')).toBeNull();
    cleanup();
    await show();
    await openEdit();
    expect(screen.queryByTestId('contract-draft-offered')).toBeNull();
    expect(field('Notes & terms').value).toBe('Two sets, May 29.');
  });

  it('the document is the same (the client only opened it): the draft goes on, as before', async () => {
    await keepDraft();
    elsewhere('c-1', { viewed_at: '2026-12-20T09:00:00Z' });
    await show();
    await openEdit();
    expect(field('Notes & terms').value).toBe('Two sets of 45 minutes. Parking for 2 vans.');
    expect(screen.queryByTestId('contract-draft-offered')).toBeNull();
  });
});

describe('M3 an email with no clear answer', () => {
  const sendEmail = async () => {
    await show();
    await menu('Send to client');
    const sheet = (await screen.findByTestId('contract-send')).closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    return sheet;
  };
  const noAnswer = { data: null, error: new Error('Failed to send a request to the Edge Function') };

  it('the answer is lost: it says it could not confirm, never "could not be sent"', async () => {
    db.email = async () => noAnswer;
    const sheet = await sendEmail();
    const box = await within(sheet).findByTestId('contract-email-unconfirmed');
    expect(box.textContent).toContain('emma@example.com may or may not have received it');
    expect(screen.queryByText(/could not be sent/)).toBeNull();
    // The client says it arrived: the contract is marked, no second email, and an address corrected since stays.
    elsewhere('c-1', { client_email: 'new@example.com' });
    fireEvent.click(within(box).getByRole('button', { name: 'Mark as sent' }));
    await waitFor(() => expect(row().status).toBe('sent'));
    expect(row().client_email).toBe('new@example.com');
  });

  it('the server marked it Sent before the answer was lost: it went out', async () => {
    db.email = async () => {
      elsewhere('c-1', { status: 'sent', sent_at: '2026-12-20T09:00:00Z', emailed_at: '2026-12-20T09:00:00Z' });
      return noAnswer;
    };
    await sendEmail();
    await waitFor(() => expect(toasts.some((x) => x.message === 'Email sent to emma@example.com')).toBe(true));
  });

  it('a server failure with no email stamped: nothing went out, said as before', async () => {
    db.email = async () => ({ data: null, error: Object.assign(new Error('non-2xx'), { context: new Response(JSON.stringify({ error: 'x' }), { status: 500 }) }) });
    const sheet = await sendEmail();
    expect(await within(sheet).findByText('The email could not be sent. Share the link instead.')).toBeTruthy();
    expect(within(sheet).queryByTestId('contract-email-unconfirmed')).toBeNull();
  });

  it('a server failure after the email was stamped: could not confirm', async () => {
    db.email = async () => {
      elsewhere('c-1', { emailed_at: '2026-12-20T09:00:00Z' });
      return { data: null, error: Object.assign(new Error('non-2xx'), { context: new Response(JSON.stringify({ error: 'x' }), { status: 500 }) }) };
    };
    const sheet = await sendEmail();
    expect(await within(sheet).findByTestId('contract-email-unconfirmed')).toBeTruthy();
  });

  it('emailed earlier by someone else, and this one got nowhere: never "Email sent"', async () => {
    db.email = async () => ({ data: null, error: Object.assign(new Error('non-2xx'), { context: new Response(JSON.stringify({ error: 'x' }), { status: 500 }) }) });
    await show();
    elsewhere('c-1', { status: 'sent', sent_at: '2026-12-20T09:00:00Z', emailed_at: '2026-12-20T09:00:00Z' });
    await menu('Send to client');
    const sheet = (await screen.findByTestId('contract-send')).closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    expect(await within(sheet).findByText('The email could not be sent. Share the link instead.')).toBeTruthy();
    expect(toasts.some((x) => x.message.startsWith('Email sent'))).toBe(false);
  });

  it('edited meanwhile: not emailed unseen', async () => {
    db.email = vi.fn(async () => ({ data: { success: true, marked: true }, error: null }));
    await show();
    elsewhere('c-1', { content: 'One set.' });
    await menu('Send to client');
    const sheet = (await screen.findByTestId('contract-send')).closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    expect(await within(sheet).findByText(/This document changed meanwhile/)).toBeTruthy();
    expect(db.email).not.toHaveBeenCalled();
  });

  it('closed and opened again, it still says it could not confirm', async () => {
    db.email = async () => noAnswer;
    const sheet = await sendEmail();
    await within(sheet).findByTestId('contract-email-unconfirmed');
    fireEvent.click(within(sheet.closest('[role="dialog"]') as HTMLElement).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByTestId('contract-send')).toBeNull(), { timeout: 5000 });
    await menu('Send to client');
    expect(await screen.findByTestId('contract-email-unconfirmed')).toBeTruthy();
  });

  it('the address corrected by another admin shows in the field: trying again never puts the old one back', async () => {
    await show();
    await menu('Send to client');
    const sheet = (await screen.findByTestId('contract-send')).closest('[role="dialog"]') as HTMLElement;
    elsewhere('c-1', { client_email: 'new@example.com' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    await within(sheet).findByText(/This document changed meanwhile/);
    expect((within(sheet).getByLabelText('Client email') as HTMLInputElement).value).toBe('new@example.com');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    await waitFor(() => expect(toasts.some((x) => x.message === 'Email sent to new@example.com')).toBe(true));
    expect(row().client_email).toBe('new@example.com');
  });

  it('an address typed here stays, and a text changed with that same address is still not emailed unseen', async () => {
    db.email = vi.fn(async () => ({ data: { success: true, marked: true }, error: null }));
    await show();
    await menu('Send to client');
    const sheet = (await screen.findByTestId('contract-send')).closest('[role="dialog"]') as HTMLElement;
    fireEvent.change(within(sheet).getByLabelText('Client email'), { target: { value: 'new@example.com' } });
    elsewhere('c-1', { client_email: 'new@example.com', content: 'One set.' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    await within(sheet).findByText(/This document changed meanwhile/);
    expect((within(sheet).getByLabelText('Client email') as HTMLInputElement).value).toBe('new@example.com');
    expect(db.email).not.toHaveBeenCalled();
  });
});

// Audit of #764 (C1, C3, C4): what goes out is what is on the screen, and only that version is marked as sent.
describe('C1 a send from an older copy', () => {
  const openSend = async () => {
    await menu(row().type === 'rider' ? 'Send rider' : 'Send to client').catch(async () => {
      fireEvent.click(await within(await screen.findByRole('dialog', { name: 'Options' })).findByRole('button', { name: /^(Send|Resend)/ }));
    });
    return (await screen.findByTestId('contract-send')).closest('[role="dialog"]') as HTMLElement;
  };
  const showRider = async () => {
    db.rows = [wedding({ type: 'rider', status: 'draft' })];
    await show();
    return openSend();
  };
  const newVersion = () => elsewhere('c-1', { version: 2, content: 'Three wedges.', client_email: 'new@example.com' });
  beforeEach(() => {
    files.share.mockReset().mockResolvedValue('downloaded');
    files.external.mockClear();
    window.open = vi.fn(() => null) as unknown as typeof window.open;
  });

  it('a rider with a newer version: the old PDF is not made, and the new version stays a Draft', async () => {
    const sheet = await showRider();
    newVersion();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    expect(await within(sheet).findByText(/This document changed meanwhile/)).toBeTruthy();
    expect(files.share).not.toHaveBeenCalled();
    expect(row()).toMatchObject({ status: 'draft', version: 2, client_email: 'new@example.com' });
  });

  it('a new version made while the old PDF was being sent: it is not marked, and marking again does not mark it either', async () => {
    const sheet = await showRider();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    const mark = await screen.findByRole('button', { name: 'Mark as sent' });
    newVersion();
    fireEvent.click(mark);
    expect(await within(sheet).findByText(/Shared, but not marked as sent\. This document changed meanwhile/)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark as sent' })).toBeNull());
    expect(row()).toMatchObject({ status: 'draft', version: 2, client_email: 'new@example.com' });
  });

  it('handed over by the share sheet of a phone: same', async () => {
    const sheet = await showRider();
    Object.assign(navigator, { share: vi.fn(), canShare: () => true });
    try {
      files.share.mockImplementation(async () => (newVersion(), 'shared'));
      fireEvent.click(within(sheet).getByRole('button', { name: 'WhatsApp' }));
      expect(await within(sheet).findByText(/Shared, but not marked as sent/)).toBeTruthy();
      expect(row().status).toBe('draft');
    } finally {
      delete (navigator as unknown as Record<string, unknown>).share;
      delete (navigator as unknown as Record<string, unknown>).canShare;
    }
  });

  it('nothing changed: the rider is marked as sent, with the address typed', async () => {
    const sheet = await showRider();
    fireEvent.change(within(sheet).getByLabelText('Client email'), { target: { value: 'sound@example.com' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as sent' }));
    await waitFor(() => expect(row()).toMatchObject({ status: 'sent', client_email: 'sound@example.com' }));
  });

  it('marking it whose answer was lost: tapping again is saved, not "changed"', async () => {
    const shown = { ...row() } as unknown as Contract;
    db.loseAnswer = true;
    expect((await markContractSent('c-1', 'sound@example.com', undefined, shown)).error).toBeTruthy();
    const again = await markContractSent('c-1', 'sound@example.com', undefined, shown);
    expect(again.error).toBeNull();
    expect(again.data?.status).toBe('sent');
  });

  it('another version was sent by someone else meanwhile: this one is not taken for it', async () => {
    const shown = { ...row() } as unknown as Contract;
    elsewhere('c-1', { version: 2, status: 'sent', sent_at: '2026-12-20T09:00:00Z' });
    expect((await markContractSent('c-1', null, undefined, shown)).error).toBeInstanceOf(ContractChangedError);
  });

  it('C3 WhatsApp and Copy link: a text someone is changing is not marked as sent unseen', async () => {
    db.rows = [wedding({ status: 'sent', sent_at: '2026-12-10T10:00:00Z' })];
    await show();
    const sheet = await openSend();
    elsewhere('c-1', { status: 'draft', content: 'One set.' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'WhatsApp' }));
    expect(await within(sheet).findByText(/This document changed meanwhile/)).toBeTruthy();
    expect(files.external).not.toHaveBeenCalled();
    expect(row().status).toBe('draft');
    // It shows as it is now: sent again, it goes.
    fireEvent.click(within(sheet).getByRole('button', { name: 'WhatsApp' }));
    await waitFor(() => expect(row().status).toBe('sent'));
  });

  it('C4 the document could not be read first: no email goes out', async () => {
    db.email = vi.fn(async () => ({ data: { success: true, marked: true }, error: null }));
    await show();
    const sheet = await openSend();
    db.noRead = true;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    expect(await within(sheet).findByText(/Couldn't share the document/)).toBeTruthy();
    expect(db.email).not.toHaveBeenCalled();
  });

  it.each(['WhatsApp', 'Copy link', 'Send by email'])('signed meanwhile: %s tapped twice leaves it Signed, and nothing goes out', async (way) => {
    db.email = vi.fn(async () => ({ data: { success: true, marked: true }, error: null }));
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    await show();
    const sheet = await openSend();
    fireEvent.change(within(sheet).getByLabelText('Client email'), { target: { value: 'other@example.com' } });
    elsewhere('c-1', { status: 'signed', signed_at: '2026-12-20T09:00:00Z' });
    for (let tap = 0; tap < 2; tap++) {
      fireEvent.click(within(sheet).getByRole('button', { name: way }));
      expect(await within(sheet).findByText(/signed meanwhile/)).toBeTruthy();
      await waitFor(() => expect(within(sheet).getByRole('button', { name: way })).not.toBeDisabled());
    }
    expect(row()).toMatchObject({ status: 'signed', client_email: 'emma@example.com' });
    expect(writeText).not.toHaveBeenCalled();
    expect(files.external).not.toHaveBeenCalled();
    expect(db.email).not.toHaveBeenCalled();
  });

  it('a signed row given as the shown one is not marked either', async () => {
    elsewhere('c-1', { status: 'signed' });
    expect((await markContractSent('c-1', null, undefined, { ...row() } as unknown as Contract)).error).toBeInstanceOf(ContractChangedError);
    expect(row().status).toBe('signed');
  });

  it('a phone: the mark is written but its answer is lost, with an address typed: trying again is not "changed"', async () => {
    const sheet = await showRider();
    Object.assign(navigator, { share: vi.fn(), canShare: () => true });
    try {
      files.share.mockResolvedValue('shared');
      fireEvent.change(within(sheet).getByLabelText('Client email'), { target: { value: 'sound@example.com' } });
      db.loseAnswer = true;
      fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
      expect(await within(sheet).findByText(/status couldn't be updated/)).toBeTruthy();
      fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
      await waitFor(() => expect(toasts.some((x) => x.message === 'Marked as sent')).toBe(true));
      expect(row()).toMatchObject({ status: 'sent', client_email: 'sound@example.com' });
    } finally {
      delete (navigator as unknown as Record<string, unknown>).share;
      delete (navigator as unknown as Record<string, unknown>).canShare;
    }
  });

  it('the answer to saving the address is lost: Email again goes out', async () => {
    await show();
    const sheet = await openSend();
    fireEvent.change(within(sheet).getByLabelText('Client email'), { target: { value: 'new@example.com' } });
    db.loseAnswer = true;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    expect(await within(sheet).findByText(/could not be sent/)).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    await waitFor(() => expect(toasts.some((x) => x.message === 'Email sent to new@example.com')).toBe(true));
  });

  it('Copy link whose mark got no answer: nothing was shared, and it does not say so', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    await show();
    const sheet = await openSend();
    db.loseAnswer = true;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Copy link' }));
    await within(sheet).findByRole('alert');
    expect(within(sheet).queryByText(/was shared/)).toBeNull();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('deleted meanwhile: says it in its own words, not "try again"', async () => {
    const sheet = await showRider();
    db.rows = [];
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send by email' }));
    const said = await within(sheet).findByRole('alert');
    expect(said.textContent).toContain('This document was deleted, or you can’t manage it anymore.');
    expect(files.share).not.toHaveBeenCalled();
  });
});
