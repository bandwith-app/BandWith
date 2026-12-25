import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor, within } from '@testing-library/react';

// Dec 20 feedback 124, 157, 121 and the b2 leave guard, on the new quote (phone
// steps). 124: changing only the lineup, sets, fee, deposit, terms or options,
// then X, closed the quote with no question, and nothing was kept on the device.
// 157: Save draft only on the tablet and computer. 121: the date started on today.
// Made-up band and client (New York).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u-me' } }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
// The band's own list: it settles the fee, the deposit (50%) and the validity by itself.
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown> & { DEFAULT_BAND_PRICING: object };
  const list = { ...real.DEFAULT_BAND_PRICING, country: 'US', currency: 'USD', default_deposit_rate: 50, default_validity_days: 21 };
  return { ...real, getBandPricing: vi.fn(async () => list) };
});
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));
vi.mock('@/lib/recentVenues', async (orig) => ({
  ...(await orig<typeof import('@/lib/recentVenues')>()),
  getRecentVenues: async () => [],
}));
// The phone: the three steps, not the tablet composer.
vi.mock('@/app/components/composer/Composer', async (orig) => ({
  ...(await orig<typeof import('@/app/components/composer/Composer')>()),
  useComposerLayout: () => ({ composer: false, landscape: false }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { listFormDraftKeys, readFormDraft } from '@/lib/formDraft';
import { QuoteCreationWizard } from '../QuoteCreationWizard';
import { runGuarded } from '@/lib/unsavedGuard';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

async function openNew(onCreate: (...a: unknown[]) => unknown = vi.fn()) {
  const onClose = vi.fn();
  const utils = render(<QuoteCreationWizard onClose={onClose} onCreate={onCreate as never} />);
  await screen.findByText('New quote');
  await settle();
  return { onClose, onCreate, ...utils };
}
/** 2.0: the sets are in the lineup's row, which opens on a tap. */
const openLineup = async () => {
  fireEvent.click(within(screen.getByTestId('quote-lineup')).getAllByRole('button')[0]);
  await screen.findByText('Number of sets');
};
const closeX = () => fireEvent.click(screen.getAllByRole('button', { name: 'Close quote wizard' })[0]);
const question = () => screen.queryByText('Save this quote as a draft?');

// Hub case 24: the client's name typed in a new quote survives a reload, like the rest.
describe('24: the client name survives a reload', () => {
  it('typed, the app closes, the quote opens again with the name', async () => {
    const first = await openNew();
    fireEvent.change(screen.getByPlaceholderText('Client full name'), { target: { value: 'Maya Chen' } });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 700));
    });
    first.unmount();
    await openNew();
    expect((screen.getByPlaceholderText('Client full name') as HTMLInputElement).value).toBe('Maya Chen');
  });
});

describe('124: every change counts before leaving', () => {
  it('only the number of sets changed: X asks', async () => {
    const { onClose } = await openNew();
    await openLineup();
    fireEvent.click(screen.getByRole('button', { name: 'Increase number of sets' }));
    closeX();
    expect(onClose).not.toHaveBeenCalled();
    expect(await screen.findByText('Save this quote as a draft?')).toBeTruthy();
  });

  it('nothing typed (the band list set fee, deposit and validity by itself): X just closes', async () => {
    const { onClose } = await openNew();
    closeX();
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('what was typed comes back after the app is closed, and X still asks', async () => {
    const first = await openNew();
    await openLineup();
    fireEvent.click(screen.getByRole('button', { name: 'Increase number of sets' }));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 700));
    });
    first.unmount();

    const again = await openNew();
    await openLineup();
    expect(screen.getByLabelText('Number of sets: 3')).toBeTruthy();
    closeX();
    expect(again.onClose).not.toHaveBeenCalled();
    const sheet = (await screen.findByText('Save this quote as a draft?')).closest('[role="dialog"]') as HTMLElement;
    // Discard: nothing comes back next time.
    fireEvent.click(within(sheet).getByRole('button', { name: 'Discard' }));
    expect(again.onClose).toHaveBeenCalledTimes(1);
    again.unmount();
    await openNew();
    await openLineup();
    expect(screen.getByLabelText('Number of sets: 2')).toBeTruthy();
  });
});

describe('b2 leave guard: a screen that takes over asks first', () => {
  it('a notification or menu tap (runGuarded) waits for the answer', async () => {
    await openNew();
    await openLineup();
    fireEvent.click(screen.getByRole('button', { name: 'Increase number of sets' }));
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(go).not.toHaveBeenCalled();
    const sheet = (await screen.findByText('Save this quote as a draft?')).closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Discard' }));
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('Save draft in the question waits for the save; not saved, it stays with Try again', async () => {
    let answer: (v: unknown) => void = () => {};
    const onCreate = vi.fn(() => new Promise((r) => (answer = r)));
    const { onClose } = await openNew(onCreate);
    await openLineup();
    fireEvent.click(screen.getByRole('button', { name: 'Increase number of sets' }));
    closeX();
    const sheet = (await screen.findByText('Save this quote as a draft?')).closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect((onCreate.mock.calls[0] as unknown[])[1]).toMatchObject({ share: false });
    await act(async () => answer(false));
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('157: Save draft on the phone', () => {
  it('is on the first step and saves a draft', async () => {
    const { onCreate } = await openNew();
    fireEvent.change(screen.getByPlaceholderText('Client full name'), { target: { value: 'Emma Parker' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const [quote, opts] = (onCreate as ReturnType<typeof vi.fn>).mock.calls[0] as [Record<string, unknown>, Record<string, unknown>];
    expect(quote.clientName).toBe('Emma Parker');
    expect(quote.status).toBe('DRAFT');
    expect(opts).toMatchObject({ share: false });
  });
});

describe('121: a new quote starts without a date', () => {
  it('no day picked: the form says so, and the draft is saved with no date', async () => {
    const { onCreate } = await openNew();
    expect(screen.getByTestId('quote-date-hint').textContent).toBe('The band is told only when you pick a date.');
    expect(screen.getByTestId('quote-date-needed')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(((onCreate as ReturnType<typeof vi.fn>).mock.calls[0] as [Record<string, unknown>])[0].eventDate).toBeUndefined();
  });
});

// Offline study, Dec 24: Save again after a lost answer made a second quote. Every try carries the same id.
describe('a quote keeps its id from one Save to the next', () => {
  const save = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Save draft' }));
    await settle();
  };
  const sent = (onCreate: ReturnType<typeof vi.fn>, n: number) => onCreate.mock.calls[n][0] as { saveId?: string; saveAgain?: boolean };

  it('not saved, saved again, and after the app was closed: the same one, marked as tried', async () => {
    const onCreate = vi.fn(async () => false);
    const first = await openNew(onCreate);
    fireEvent.change(screen.getByPlaceholderText('Client full name'), { target: { value: 'Emma Parker' } });
    await save();
    expect(sent(onCreate, 0)).toMatchObject({ saveId: expect.any(String), saveAgain: false });
    await save();
    expect(sent(onCreate, 1)).toMatchObject({ saveId: sent(onCreate, 0).saveId, saveAgain: true });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 700));
    });
    first.unmount();
    await openNew(onCreate);
    await save();
    expect(sent(onCreate, 2)).toMatchObject({ saveId: sent(onCreate, 0).saveId, saveAgain: true });
  });

  // Review of part 1: the saved quote's draft came back while the editor was closing, and saving it made a second quote.
  it('saved: no draft is left on the device, while the editor closes and after', async () => {
    const drafts = () => listFormDraftKeys('quote-new').filter((k) => readFormDraft(k));
    const onCreate = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 30));
      return true;
    });
    const first = await openNew(onCreate);
    fireEvent.change(screen.getByPlaceholderText('Client full name'), { target: { value: 'Emma Parker' } });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 700));
    });
    expect(drafts()).toHaveLength(1);
    await save();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 700));
    });
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(drafts()).toEqual([]);
    first.unmount();
    expect(drafts()).toEqual([]);
  });
});
