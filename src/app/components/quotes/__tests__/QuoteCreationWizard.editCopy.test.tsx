import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor, within } from '@testing-library/react';

// Editing a quote already saved kept nothing on the device: edited with no signal and
// the app closed by the phone, the edit was gone. And a custom request typed and not
// added yet was lost with it, on a new quote too. Made-up client (New York).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u-me' } }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const server = vi.hoisted(() => ({ quote: null as null | Record<string, unknown>, gone: false }));
vi.mock('@/lib/services/quotes', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quotes')>()),
  getQuote: vi.fn(async () => ({ data: server.quote, error: server.quote ? null : server.gone ? { code: 'PGRST116', message: 'no rows' } : new Error('offline') })),
  dbQuoteToAppQuote: (q: unknown) => q,
}));
const client = vi.hoisted(() => ({ can: 'ask' as string | Error, of: [] as Record<string, unknown>[] }));
vi.mock('@/lib/services/acceptedVersion', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/acceptedVersion')>()),
  canAskClient: async (q: Record<string, unknown>) => {
    client.of.push(q);
    if (client.can instanceof Error) throw client.can;
    return client.can;
  },
}));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown> & { DEFAULT_BAND_PRICING: object };
  return { ...real, getBandPricing: vi.fn(async () => ({ ...real.DEFAULT_BAND_PRICING, country: 'US', currency: 'USD' })) };
});
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));
vi.mock('@/lib/recentVenues', async (orig) => ({
  ...(await orig<typeof import('@/lib/recentVenues')>()),
  getRecentVenues: async () => [],
}));
vi.mock('@/app/components/composer/Composer', async (orig) => ({
  ...(await orig<typeof import('@/app/components/composer/Composer')>()),
  useComposerLayout: () => ({ composer: false, landscape: false }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteCreationWizard } from '../QuoteCreationWizard';
import { listFormDraftKeys } from '@/lib/formDraft';
import { takeAsk } from '@/lib/askAboutChange';
import { onlyOurs } from '@/lib/services/acceptedVersion';
import { appQuoteToDbRecord, quoteUpdateRecord } from '@/lib/services/quotes';

afterEach(() => {
  cleanup();
  localStorage.clear();
  server.quote = null;
  server.gone = false;
  client.can = 'ask';
  client.of.length = 0;
});

const saved = {
  id: 'q1',
  quoteNumber: 'Q-2026-0012',
  status: 'SENT' as const,
  clientName: 'Maya Chen',
  clientEmail: 'maya@example.com',
  clientPhone: '',
  eventName: 'Chen wedding',
  eventType: 'wedding' as const,
  eventDate: '2027-06-12',
  eventTimeStart: '19:00',
  venueName: 'The Loft, Brooklyn',
  baseFee: 2400,
  currency: 'USD',
  soundIncluded: true,
  soundFee: 900,
  updatedAt: '2026-11-16T10:00:00Z',
};

const settle = (ms = 60) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

async function edit(quote: Record<string, unknown> = saved, onCreate: (...a: unknown[]) => unknown = vi.fn()) {
  const onClose = vi.fn();
  const onReloaded = vi.fn();
  const utils = render(<QuoteCreationWizard initialData={quote as never} onClose={onClose} onCreate={onCreate as never} onReloaded={onReloaded} />);
  await screen.findByText(/Editing/);
  await settle();
  return { onClose, onCreate: onCreate as ReturnType<typeof vi.fn>, onReloaded, ...utils };
}
const setName = (from: string, to: string) => fireEvent.change(screen.getByDisplayValue(from), { target: { value: to } });
/** The phone closes the app: no question asked, the page is just gone. */
const killApp = async (unmount: () => void) => {
  act(() => void window.dispatchEvent(new Event('pagehide')));
  unmount();
  await settle();
};
const goOn = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Continue your changes' }));
  await screen.findByTestId('quote-draft-restored');
  await settle();
};

/** Save in "Save your changes?", not the form's own. */
const saveInQuestion = async () => {
  const ask = await screen.findByRole('dialog', { name: 'Save your changes?' });
  fireEvent.click(within(ask).getByRole('button', { name: /^Save/ }));
};

describe('editing a saved quote keeps a copy on the device', () => {
  it('app closed: it opens as saved, offers the changes, and they come back and save', async () => {
    const first = await edit();
    setName('Maya Chen', 'Maya Chen-Park');
    await killApp(first.unmount);

    const { onCreate, onClose } = await edit();
    expect(screen.getByDisplayValue('Maya Chen')).toBeTruthy();
    expect(screen.getByText(/You have unsaved changes from/)).toBeTruthy();
    await goOn();
    expect(screen.getByDisplayValue('Maya Chen-Park')).toBeTruthy();
    expect(screen.queryByTestId('quote-changed-since')).toBeNull();

    // X still asks, and Save sends them, with the charges left alone as they were.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await saveInQuestion();
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    expect(onCreate.mock.calls[0][0]).toMatchObject({ id: 'q1', clientName: 'Maya Chen-Park', soundIncluded: true, soundFee: 900 });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(listFormDraftKeys('quote-edit')).toEqual([]);
  });

  it('nothing changed, or discarded: nothing is kept', async () => {
    const first = await edit();
    await killApp(first.unmount);
    expect(listFormDraftKeys('quote-edit')).toEqual([]);

    const second = await edit();
    setName('Maya Chen', 'Maya C');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Discard/ }));
    await waitFor(() => expect(second.onClose).toHaveBeenCalled());
    second.unmount();
    expect(listFormDraftKeys('quote-edit')).toEqual([]);
  });

  it('another quote never offers it, and a new one neither', async () => {
    const first = await edit();
    setName('Maya Chen', 'Maya Chen-Park');
    await killApp(first.unmount);

    const other = await edit({ ...saved, id: 'q2', clientName: 'Theo Brooks' });
    expect(screen.queryByRole('button', { name: 'Continue your changes' })).toBeNull();
    other.unmount();
    render(<QuoteCreationWizard onClose={vi.fn()} onCreate={vi.fn()} />);
    await screen.findByText('New quote');
    await settle();
    expect(screen.queryByText(/unsaved/)).toBeNull();
  });

  it('changed meanwhile on another phone: the saved quote stays, what only you changed comes back, the rest is shown', async () => {
    const first = await edit();
    setName('Maya Chen', 'Maya Chen-Park');
    setName('The Loft, Brooklyn', 'Pier 60');
    await killApp(first.unmount);

    // The list on this phone is still the old one: the server has the newer quote.
    server.quote = { ...saved, venueName: 'Terrace 5, Queens', eventDate: '2027-06-19', updatedAt: '2026-11-16T12:00:00Z' };
    const { onCreate, onReloaded } = await edit();
    await goOn();
    expect(onReloaded).toHaveBeenCalledWith(server.quote);
    expect(screen.getByDisplayValue('Maya Chen-Park')).toBeTruthy();
    expect(screen.getByDisplayValue('Terrace 5, Queens')).toBeTruthy();
    const note = screen.getByTestId('quote-changed-since');
    expect(note.textContent).toMatch(/Date/);
    expect(note.textContent).toMatch(/Place/);
    expect(note.textContent).toMatch(/Pier 60/);

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await saveInQuestion();
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    expect(onCreate.mock.calls[0][0]).toMatchObject({ clientName: 'Maya Chen-Park', venueName: 'Terrace 5, Queens', eventDate: '2027-06-19' });
  });

  it('typed again without opening the copy: the first copy is still there', async () => {
    const first = await edit();
    setName('Maya Chen', 'Maya Chen-Park');
    await killApp(first.unmount);
    const second = await edit();
    setName('Maya Chen', 'Maya B. Chen');
    await killApp(second.unmount);
    expect(listFormDraftKeys('quote-edit')).toHaveLength(2);
  });

  it('back to the saved quote: the changes wait', async () => {
    const first = await edit();
    setName('Maya Chen', 'Maya Chen-Park');
    await killApp(first.unmount);
    await edit();
    await goOn();
    fireEvent.click(screen.getByRole('button', { name: 'See it as saved' }));
    await screen.findByRole('button', { name: 'Continue your changes' });
    expect(screen.getByDisplayValue('Maya Chen')).toBeTruthy();
  });
});

describe('a save on a quote changed since it was opened', () => {
  // As the parents do: the server refuses an edit that starts from an older version.
  const saving = () => {
    const kept: Record<string, unknown>[] = [];
    const onCreate = vi.fn(async (q: Record<string, unknown>, opts?: { base?: { updatedAt?: string } }) => {
      if (server.quote && (opts?.base?.updatedAt ?? saved.updatedAt) !== server.quote.updatedAt) return 'moved';
      kept.push(q);
      return true;
    });
    return { kept, onCreate: onCreate as unknown as ((...a: unknown[]) => unknown) & typeof onCreate };
  };
  const close = async () => { fireEvent.click(screen.getByRole('button', { name: 'Close' })); await saveInQuestion(); };

  it('the copy opened with no signal, saved once it is back: never over the newer price, and what was typed is shown', async () => {
    const first = await edit();
    fireEvent.click(screen.getByRole('button', { name: /Price/ }));
    fireEvent.change(await screen.findByLabelText('Band fee'), { target: { value: '2600' } });
    setName('The Loft, Brooklyn', 'Pier 60');
    await killApp(first.unmount);

    const { kept, onCreate } = saving();
    const { onReloaded, onClose } = await edit(saved, onCreate);
    await goOn(); // no signal: over the quote this phone has
    server.quote = { ...saved, baseFee: 3000, updatedAt: '2026-11-16T12:00:00Z' };
    await close();
    const note = await screen.findByTestId('quote-changed-since');
    expect(kept).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();
    expect(onReloaded).toHaveBeenCalledWith(server.quote);
    expect(note.textContent).toMatch(/Price and discount/);
    expect(note.textContent).toMatch(/2,600/);
    await settle();
    expect(screen.getByDisplayValue('Pier 60')).toBeTruthy();

    // Seen: the next save goes through, with their price and this place.
    await close();
    await waitFor(() => expect(kept).toHaveLength(1));
    expect(kept[0]).toMatchObject({ baseFee: 3000, venueName: 'Pier 60' });
  });

  it('different parts changed: saved together, nothing asked', async () => {
    const { kept, onCreate } = saving();
    await edit(saved, onCreate);
    setName('The Loft, Brooklyn', 'Pier 60');
    server.quote = { ...saved, baseFee: 3000, status: 'VIEWED', updatedAt: '2026-11-16T12:00:00Z' };
    await close();
    await waitFor(() => expect(kept).toHaveLength(1));
    expect(kept[0]).toMatchObject({ baseFee: 3000, venueName: 'Pier 60', status: 'VIEWED' });
    expect(onCreate.mock.calls[1][1]).toMatchObject({ base: server.quote });
  });

  it('gone to another client meanwhile: seen first, whatever was changed here', async () => {
    const { kept, onCreate } = saving();
    await edit(saved, onCreate);
    setName('The Loft, Brooklyn', 'Pier 60');
    server.quote = { ...saved, clientName: 'Theo Brooks', clientEmail: 'theo@example.com', updatedAt: '2026-11-16T12:00:00Z' };
    await close();
    expect((await screen.findByTestId('quote-changed-since')).textContent).toMatch(/Client/);
    expect(kept).toEqual([]);
  });

  it('can’t be read again: not saved, and it stays open as typed', async () => {
    await edit(saved, vi.fn(async () => 'moved'));
    setName('The Loft, Brooklyn', 'Pier 60');
    await close();
    await settle();
    expect(screen.getByDisplayValue('Pier 60')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Save your changes?' })).toBeTruthy();
  });

  describe('the client answered meanwhile', () => {
    const answered = (status: string) => ({ ...saved, status, total: 2612.5, updatedAt: '2026-11-16T12:00:00Z' });
    const change = async () => {
      const s = saving();
      const page = await edit(saved, s.onCreate);
      setName('The Loft, Brooklyn', 'Pier 60');
      return { ...s, ...page };
    };

    it('accepted: nothing is saved before the choice; keeping it opens the quote as accepted, the change waits', async () => {
      const { kept, onReloaded } = await change();
      server.quote = answered('ACCEPTED');
      await close();
      const ask = await screen.findByRole('dialog', { name: /was accepted while you were editing/ });
      expect(ask.textContent).toMatch(/2,612\.50/);
      expect(kept).toEqual([]);
      fireEvent.click(within(ask).getByRole('button', { name: 'Keep it: Keep what the client accepted' }));
      await waitFor(() => expect(onReloaded).toHaveBeenCalledWith(server.quote));
      await settle();
      expect(kept).toEqual([]);
      expect(screen.getByDisplayValue('The Loft, Brooklyn')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Continue your changes' })).toBeTruthy();
    });

    it('accepted: "Ask the client about the change" saves it once, and the quote opens on the question', async () => {
      const { kept, onCreate, onClose } = await change();
      server.quote = answered('ACCEPTED');
      await close();
      const ask = await screen.findByRole('dialog', { name: /was accepted while you were editing/ });
      fireEvent.click(within(ask).getByRole('button', { name: 'Ask the client about the change' }));
      await waitFor(() => expect(kept).toHaveLength(1));
      expect(kept[0]).toMatchObject({ venueName: 'Pier 60', status: 'ACCEPTED' });
      expect(onCreate.mock.lastCall![1]).toMatchObject({ ask: true });
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(takeAsk('q1')).toBe(true);
    });

    it('accepted, and nothing they accepted changed: saved at once, with no question, and the day of their yes to say', async () => {
      const { kept, onCreate, onClose } = await change();
      server.quote = { ...answered('ACCEPTED'), respondedAt: '2026-11-15T15:00:00Z' };
      client.can = 'same';
      await close();
      await waitFor(() => expect(kept).toHaveLength(1));
      expect(screen.queryByRole('dialog', { name: /was accepted while you were editing/ })).toBeNull();
      expect(onCreate.mock.lastCall![1]).toMatchObject({ share: false, send: false, acceptedOn: '2026-11-15T15:00:00Z' });
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(takeAsk('q1')).toBe(false);
    });

    it('every field of the form is something they may have seen, unless it is on the list of the band’s own', async () => {
      const { dbQuoteToAppQuote } = await vi.importActual<typeof import('@/lib/services/quotes')>('@/lib/services/quotes');
      // A quote as this form saves it, read back from the database.
      const first = await edit(saved, vi.fn(async () => false));
      setName('Maya Chen', 'Maya Chen-Park');
      await close();
      await waitFor(() => expect(first.onCreate).toHaveBeenCalled());
      const typed = first.onCreate.mock.lastCall![0] as Record<string, unknown>;
      const row = { id: 'q1', quote_number: 'Q-2026-0012', updated_at: '2026-11-16T10:00:00Z', ...JSON.parse(JSON.stringify(appQuoteToDbRecord(typed as never, 'b1'))) };
      const now = dbQuoteToAppQuote(row) as unknown as Record<string, unknown>;

      const other: Record<string, unknown> = {
        eventDate: '2027-06-19', eventTimeStart: '18:00', eventTimeEnd: '23:30', validUntil: '2027-05-01', depositDueDate: '2027-03-01', balanceDueDate: '2027-06-01',
        guestCount: 90, breakDuration: 20, travelDistanceKm: 41, musicianCount: 9, accommodationRooms: 7, accommodationNights: 7, validityDays: 9, indoorOutdoor: 'outdoor',
        musicians: [{ id: 'm', name: 'Ann Lee', instrument: 'Bass', fee: 100 }], customItems: [{ id: 'c', label: 'Fog machine', price: 90, quantity: 1 }], genres: ['Jazz'],
        paymentMethods: ['cash'], quoteOptions: [{ id: 'o', name: 'Duo', grossFee: 900, totalWithVat: 900 }], selectedMoments: [{ id: 's', name: 'Ceremony' }],
      };
      const flip = (k: string): unknown => (k in other ? other[k] : typeof now[k] === 'boolean' ? !now[k] : typeof now[k] === 'number' ? (now[k] as number) + 1 : typeof now[k] === 'string' || now[k] == null ? `${now[k] ?? ''}x` : null);
      const quiet = Object.keys(typed).filter((k) => onlyOurs({ ...now, [k]: flip(k) } as never, now as never));
      expect(quiet.sort()).toEqual([
        'internalNotes', 'indoorOutdoor', 'clientPhone', 'clientEmail',
        // How the form counts: what the client reads is the date and the price.
        'validityDays', 'musicianFeesTyped',
        // Not written by an edit: the quote's own marks, and the sums the server works out from the fields above.
        'id', 'quoteNumber', 'status', 'createdAt', 'updatedAt', 'sentAt', 'eventTitle', 'subtotal', 'discount', 'net', 'vat', 'total',
        'discountAmount', 'netAmount', 'vatAmount', 'depositAmount',
      ].filter((k) => k in typed).sort());

      // Opened again and one field changed: the form writes that one, nothing of its own (or it would ask every time).
      first.unmount();
      localStorage.clear();
      const again = await edit(now, vi.fn(async () => false));
      setName('Maya Chen-Park', 'Maya Park');
      await close();
      await waitFor(() => expect(again.onCreate).toHaveBeenCalled());
      expect(Object.keys(quoteUpdateRecord(again.onCreate.mock.lastCall![0], '', now as never)).sort()).toEqual(['client_name', 'edit_base_at']);
    });

    describe('an old quote, with columns the form fills in by itself', () => {
      const old = async (status: string) => {
        const { dbQuoteToAppQuote } = await vi.importActual<typeof import('@/lib/services/quotes')>('@/lib/services/quotes');
        return dbQuoteToAppQuote({ id: 'q1', quote_number: 'Q-2026-0012', band_id: 'b1', status, client_name: 'Maya Chen', client_email: 'maya@example.com', event_name: 'Chen wedding', event_date: '2027-06-12', venue_name: 'The Loft, Brooklyn', currency: 'USD', base_fee: 2400, subtotal: 2400, total: 2400, created_at: '2026-11-01T10:00:00Z', updated_at: status === 'sent' ? saved.updatedAt : '2026-11-16T12:00:00Z', musicians: [] } as never) as unknown as Record<string, unknown>;
      };
      const pressSave = () => fireEvent.click(screen.getAllByRole('button', { name: /^Save$/ })[0]);
      const written = (q: Record<string, unknown>, now: Record<string, unknown>) => Object.keys(quoteUpdateRecord(q, '', now as never)).filter((k) => k !== 'edit_base_at').sort();

      it.each(['sent', 'accepted'])('opened %s, nothing typed, accepted by now: nothing saved, nothing asked, and it closes', async (opened) => {
        const { kept, onCreate } = saving();
        const { onClose } = await edit(await old(opened), onCreate);
        server.quote = await old('accepted');
        pressSave();
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        expect(kept).toEqual([]);
        expect(client.of).toEqual([]);
        expect(screen.queryByRole('dialog', { name: /was accepted while you were editing/ })).toBeNull();
      });

      it.each(['sent', 'accepted'])('opened %s, the place typed: only the place is saved over their yes', async (opened) => {
        const calls: Record<string, unknown>[] = [];
        const onCreate = vi.fn(async (q: Record<string, unknown>, opts?: { base?: unknown }) => {
          if (opened === 'sent' && !opts?.base) return 'moved';
          calls.push(q);
          return true;
        });
        await edit(await old(opened), onCreate as never);
        setName('The Loft, Brooklyn', 'Pier 60');
        const now = await old('accepted');
        server.quote = now;
        client.can = 'same';
        pressSave();
        await waitFor(() => expect(calls).toHaveLength(1));
        expect(written(calls[0], now).filter((k) => !['venue_country', 'venue_address', 'venue_city', 'presentation'].includes(k))).toEqual(['venue_name']);
      });

      it('a sent one keeps what its form shows, as before', async () => {
        const sent = await old('sent');
        const onCreate = vi.fn(async () => true);
        await edit(sent, onCreate as never);
        pressSave();
        await waitFor(() => expect(onCreate).toHaveBeenCalled());
        expect(written((onCreate.mock.calls as unknown[][])[0][0] as never, sent)).toContain('number_of_sets');
      });
    });

    it.each([
      ['linkOff', /link is turned off/],
      ['byBand', /didn’t accept on their page/],
    ])('accepted, and nothing can be asked (%s): "Save anyway", with the reason, and no question waits', async (can, why) => {
      const { kept, onCreate, onClose } = await change();
      server.quote = answered('ACCEPTED');
      client.can = can;
      await close();
      const ask = await screen.findByRole('dialog', { name: /was accepted while you were editing/ });
      expect(client.of[client.of.length - 1]).toMatchObject({ venueName: 'Pier 60', status: 'ACCEPTED' });
      expect(within(ask).queryByRole('button', { name: 'Ask the client about the change' })).toBeNull();
      expect(within(ask).getByTestId('quote-nothing-to-ask').textContent).toMatch(why);
      fireEvent.click(within(ask).getByRole('button', { name: 'Save anyway' }));
      await waitFor(() => expect(kept).toHaveLength(1));
      expect(onCreate.mock.lastCall![1]).toMatchObject({ share: false, send: false });
      expect(onCreate.mock.lastCall![1].ask).toBeUndefined();
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(takeAsk('q1')).toBe(false);
    });

    it('what they accepted can’t be read: nothing is saved and it is said', async () => {
      const { kept } = await change();
      server.quote = answered('ACCEPTED');
      client.can = new Error('offline');
      await close();
      await settle();
      expect(kept).toEqual([]);
      expect(screen.queryByRole('dialog', { name: /was accepted while you were editing/ })).toBeNull();
      expect(screen.getByDisplayValue('Pier 60')).toBeTruthy();
    });

    it('the save didn’t hold (no signal): the next one asks again', async () => {
      const { kept, onCreate } = await change();
      server.quote = answered('ACCEPTED');
      const real = onCreate.getMockImplementation() as (...a: unknown[]) => Promise<unknown>;
      let lost = true;
      onCreate.mockImplementation(async (...a: unknown[]) => {
        const r = await real(...a);
        if (r === 'moved' || !lost) return r;
        lost = false;
        kept.length = 0;
        return false;
      });
      const answerAsk = async () => {
        const ask = await screen.findByRole('dialog', { name: /was accepted while you were editing/ });
        fireEvent.click(within(ask).getByRole('button', { name: 'Ask the client about the change' }));
      };
      await close();
      await answerAsk();
      await waitFor(() => expect(lost).toBe(false));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: /was accepted while you were editing/ })).toBeNull());
      expect(kept).toEqual([]);
      const question = screen.queryByRole('dialog', { name: 'Save your changes?' });
      if (question) fireEvent.click(within(question).getByRole('button', { name: 'Keep editing' }));
      await waitFor(() => expect(screen.queryAllByRole('dialog')).toEqual([]));
      await close();
      await answerAsk();
      await waitFor(() => expect(kept).toHaveLength(1));
    });

    it('closed without a choice: nothing saved, all as typed', async () => {
      const { kept } = await change();
      server.quote = answered('ACCEPTED');
      await close();
      const ask = await screen.findByRole('dialog', { name: /was accepted while you were editing/ });
      fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
      await settle();
      expect(kept).toEqual([]);
      expect(screen.getByDisplayValue('Pier 60')).toBeTruthy();
    });

    it('declined: said, and the next save is the person’s own choice', async () => {
      const { kept } = await change();
      server.quote = answered('DECLINED');
      await close();
      const ask = await screen.findByRole('dialog', { name: /was declined while you were editing/ });
      expect(kept).toEqual([]);
      fireEvent.click(within(ask).getByRole('button', { name: 'Keep editing' }));
      expect(await screen.findByTestId('quote-kept-over-answer')).toBeTruthy();
      expect(kept).toEqual([]);
      const question = screen.queryByRole('dialog', { name: 'Save your changes?' });
      if (question) fireEvent.click(within(question).getByRole('button', { name: 'Keep editing' }));
      await waitFor(() => expect(screen.queryAllByRole('dialog')).toEqual([]));
      await close();
      await waitFor(() => expect(kept).toHaveLength(1));
    });
  });

  it('declined, and the place changed by someone else too: that is shown as well, never written over', async () => {
    const { kept, onCreate } = saving();
    await edit(saved, onCreate);
    setName('The Loft, Brooklyn', 'Pier 60');
    server.quote = { ...saved, status: 'DECLINED', venueName: 'Terrace 5, Queens', updatedAt: '2026-11-16T12:00:00Z' };
    await close();
    fireEvent.click(within(await screen.findByRole('dialog', { name: /was declined/ })).getByRole('button', { name: 'Keep editing' }));
    expect((await screen.findByTestId('quote-changed-since')).textContent).toMatch(/Pier 60/);
    expect(kept).toEqual([]);
  });

  describe('it can’t be saved any more', () => {
    const copied = vi.fn(async (_: string) => undefined);
    const canCopy = () => Object.defineProperty(navigator, 'clipboard', { value: { writeText: copied }, configurable: true });

    it('deleted by another admin: said so, never "try again", and what was typed can be copied', async () => {
      canCopy();
      const { onClose } = await edit(saved, vi.fn(async () => 'moved'));
      setName('The Loft, Brooklyn', 'Pier 60');
      server.gone = true;
      await close();
      const note = await screen.findByTestId('quote-gone');
      expect(note.textContent).toMatch(/was deleted, or you can no longer change it/);
      expect(note.textContent).toMatch(/Pier 60/);
      expect(screen.queryByText(/try again/i)).toBeNull();
      await settle();
      const question = screen.queryByRole('dialog', { name: /changes/ });
      if (question) fireEvent.click(within(question).getByRole('button', { name: 'Keep editing' }));
      await settle();
      expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Copy what you typed' }));
      await waitFor(() => expect(copied).toHaveBeenCalledWith('Place: Pier 60'));
      expect(await screen.findByText('Copied')).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();
    });

    it('still there, but the server refuses the edit though nobody changed it: the same, after one more try', async () => {
      const onCreate = vi.fn(async () => 'moved');
      await edit(saved, onCreate);
      setName('The Loft, Brooklyn', 'Pier 60');
      server.quote = saved;
      await close();
      expect(await screen.findByTestId('quote-gone')).toBeTruthy();
      expect(onCreate).toHaveBeenCalledTimes(2);
    });
  });

  it('an edit brought back and then undone: its copy goes, and nothing is asked', async () => {
    const first = await edit();
    setName('Maya Chen', 'Maya C');
    await killApp(first.unmount);
    const { onClose, unmount } = await edit();
    await goOn();
    setName('Maya C', 'Maya Chen');
    await settle();
    expect(listFormDraftKeys('quote-edit')).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    unmount();
    expect(listFormDraftKeys('quote-edit')).toEqual([]);
  });

  it('a change made and undone isn’t offered later', async () => {
    const first = await edit();
    setName('Maya Chen', 'Maya C');
    await settle(700);
    expect(listFormDraftKeys('quote-edit')).toHaveLength(1);
    setName('Maya C', 'Maya Chen');
    await settle();
    first.unmount();
    expect(listFormDraftKeys('quote-edit')).toEqual([]);
  });
});

describe('a custom request still being typed', () => {
  const typeLine = async () => {
    fireEvent.click(within(screen.getByTestId('quote-lineup')).getAllByRole('button')[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Custom request' }));
    fireEvent.change(screen.getByLabelText('Request name'), { target: { value: 'Ceremony string duo' } });
    fireEvent.change(screen.getByLabelText('Price'), { target: { value: '450' } });
  };
  const back = () => {
    expect((screen.getByLabelText('Request name') as HTMLInputElement).value).toBe('Ceremony string duo');
    expect((screen.getByLabelText('Price') as HTMLInputElement).value).toBe('450');
    // On screen, not behind a folded part.
    expect(screen.getByLabelText('Request name').closest('[hidden]')).toBeNull();
  };

  it('new quote: it is there when the app opens again', async () => {
    const first = render(<QuoteCreationWizard onClose={vi.fn()} onCreate={vi.fn()} />);
    await screen.findByText('New quote');
    await settle();
    await typeLine();
    await killApp(first.unmount);
    render(<QuoteCreationWizard onClose={vi.fn()} onCreate={vi.fn()} />);
    await screen.findByText('New quote');
    await settle();
    back();
  });

  it('saved quote: it is there after Continue, and Save waits for Add or Cancel', async () => {
    const first = await edit();
    await typeLine();
    await killApp(first.unmount);
    const { onCreate } = await edit();
    await goOn();
    back();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await saveInQuestion();
    await settle();
    expect(onCreate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await saveInQuestion();
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    expect((onCreate.mock.calls[0][0] as { customItems: { name: string }[] }).customItems.map((i) => i.name)).toEqual(['Ceremony string duo']);
  });
});
