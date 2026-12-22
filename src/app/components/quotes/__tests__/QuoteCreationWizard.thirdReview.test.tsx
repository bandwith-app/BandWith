import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor, within } from '@testing-library/react';

// Block 7 wizard, third review (2599f8c1d): the drafts of a new quote kept on this device
// (lib/quoteDraftSlots). Every test reads the draft back: nothing typed is lost, written
// over or carried into another quote. Made-up New York band.
const band = vi.hoisted(() => ({ current: { id: 'b1', name: 'Hudson Line', members: [] as unknown[] } }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: band.current, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: band.current }),
}));
const auth = vi.hoisted(() => ({ user: { id: 'u-me' } as { id: string } | null }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: auth.user }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown> & { DEFAULT_BAND_PRICING: object };
  const list = {
    ...real.DEFAULT_BAND_PRICING,
    country: 'US',
    currency: 'USD',
    default_vat_rate: 0,
    default_validity_days: 21,
    seasonal_pricing_enabled: false,
    external_sub_rate: 150,
  };
  return { ...real, getBandPricing: vi.fn(async () => list) };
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
import { newQuoteEditorProps } from '../newQuoteHost';
import { quoteAfterLineupNotSaved } from '@/lib/quoteLineupNotSaved';

afterEach(() => {
  cleanup();
  localStorage.clear();
  auth.user = { id: 'u-me' };
  band.current = { id: 'b1', name: 'Hudson Line', members: [] };
});

const settle = (ms = 50) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const writeDelay = () => settle(700);
async function openNew(props: Record<string, unknown> = {}) {
  const onClose = vi.fn();
  const onCreate = vi.fn();
  const utils = render(<QuoteCreationWizard onClose={onClose} onCreate={onCreate} {...(props as object)} />);
  await screen.findByText('New quote');
  await settle();
  return { onClose, onCreate, ...utils };
}
const draftEntries = () =>
  Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) || '')
    .filter((k) => k.includes('quote-new'))
    .map((k) => [k.replace('bw:form-draft:v1:', ''), JSON.parse(localStorage.getItem(k) || '{}')?.value?.quote?.clientName] as const);
const typeClient = (name: string) => fireEvent.change(screen.getByPlaceholderText('Client full name'), { target: { value: name } });
const clientValue = () => (screen.getByPlaceholderText('Client full name') as HTMLInputElement).value;
const leaveADraft = async () => {
  const first = await openNew();
  typeClient('Maya Chen');
  await writeDelay();
  first.unmount();
};


const slot = (suffix = '') => `quote-new:u-me:b1${suffix}`;
const saved = () => Object.fromEntries(draftEntries()) as Record<string, string | undefined>;
const DAY = { initialData: { eventDate: '2027-06-12' } };
/** Opens a quote, types the client's name, lets it be written and closes the editor under it. */
async function typeAndLeave(name: string, props: Record<string, unknown> = {}) {
  const view = await openNew(props);
  typeClient(name);
  await writeDelay();
  view.unmount();
}
const offers = () => screen.queryAllByTestId('quote-draft-saved-elsewhere');
const openIt = async (i = 0) => {
  fireEvent.click(screen.getAllByRole('button', { name: 'Open it' })[i]);
  await settle();
};

describe('High: what was typed in a started quote comes back', () => {
  it('with no saved draft: a plain New quote restores it', async () => {
    await typeAndLeave('Rachel Kim', DAY);
    await openNew();
    expect(clientValue()).toBe('Rachel Kim');
    expect(screen.getByTestId('quote-draft-restored')).toBeTruthy();
    expect(offers()).toHaveLength(0);
  });

  it('with a saved draft: a plain New quote restores that one and offers the started one', async () => {
    await typeAndLeave('Maya Chen');
    await typeAndLeave('Rachel Kim', DAY);
    await openNew();
    expect(clientValue()).toBe('Maya Chen');
    expect(offers()).toHaveLength(1);
    await openIt();
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await settle();
    // Discard dropped the draft on screen only.
    expect(clientValue()).toBe('Rachel Kim');
    expect(saved()).toEqual({ [slot(':started')]: 'Rachel Kim' });
  });

  it('two started quotes in a row keep both, and a third one too', async () => {
    await typeAndLeave('Rachel Kim', DAY);
    await typeAndLeave('Sam Ortiz', DAY);
    await typeAndLeave('Jordan Lee', { startedWithTasks: true });
    expect(saved()).toEqual({ [slot()]: 'Rachel Kim', [slot(':started')]: 'Sam Ortiz', [slot(':started:2')]: 'Jordan Lee' });
    await openNew(DAY);
    expect(clientValue()).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Show 2 more' }));
    expect(offers()).toHaveLength(3);
  });

  it('only a started draft left: a plain New quote restores it under the base key', async () => {
    await typeAndLeave('Maya Chen');
    await typeAndLeave('Rachel Kim', DAY);
    localStorage.removeItem(`bw:form-draft:v1:${slot()}`);
    await openNew();
    expect(clientValue()).toBe('Rachel Kim');
    expect(saved()).toEqual({ [slot()]: 'Rachel Kim' });
  });

  it('Start over keeps the draft on screen waiting, and begins from nothing', async () => {
    await typeAndLeave('Maya Chen');
    await typeAndLeave('Rachel Kim', DAY);
    await openNew();
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    await settle();
    expect(clientValue()).toBe('');
    // The one just left comes first, though the other was saved later.
    expect(offers()[0].textContent).toMatch(/^Maya Chen/);
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 more' }));
    expect(offers()).toHaveLength(2);
    // The base key is free for the quote typed next: the one a plain New quote opens again.
    expect(saved()).toEqual({ [slot(':started')]: 'Rachel Kim', [slot(':started:2')]: 'Maya Chen' });
  });

  it('a key that comes late writes over neither waiting draft', async () => {
    await typeAndLeave('Maya Chen');
    await typeAndLeave('Rachel Kim', DAY);
    auth.user = null;
    const view = await openNew();
    typeClient('Sam Ortiz');
    auth.user = { id: 'u-me' };
    view.rerender(<QuoteCreationWizard onClose={vi.fn()} onCreate={vi.fn()} />);
    await writeDelay();
    expect(clientValue()).toBe('Sam Ortiz');
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 more' }));
    expect(offers()).toHaveLength(2);
    expect(saved()).toEqual({ [slot()]: 'Maya Chen', [slot(':started')]: 'Rachel Kim', [slot(':started:2')]: 'Sam Ortiz' });
  });
});

const TASKS = [{ title: 'Book the PA' }];
/** The app around a new quote (newQuoteHost): a save closes the editor unless told to stay. */
const host = { save: vi.fn(), tasks: undefined as unknown, date: null as string | null };
function Host() {
  const [open, setOpen] = React.useState(true);
  const [date, setDate] = React.useState<string | null>('2027-06-12');
  const [tasks, setTasks] = React.useState<typeof TASKS | undefined>(TASKS);
  host.tasks = tasks;
  host.date = date;
  if (!open) return <p>editor closed</p>;
  return (
    <QuoteCreationWizard
      {...newQuoteEditorProps({
        date,
        tasks,
        setOpen,
        setDate,
        setTasks,
        save: async (q: unknown, opts: { openSavedDraft?: boolean } | undefined, ctx) => {
          const ok = await host.save(q, ctx.templateTasks);
          if (ok) ctx.close();
          return ok;
        },
      })}
    />
  );
}
async function hostWithADraftWaiting(type = true) {
  host.save.mockReset();
  host.save.mockResolvedValue(true);
  await typeAndLeave('Maya Chen');
  render(<Host />);
  await screen.findByText('New quote');
  await settle();
  if (type) {
    typeClient('Rachel Kim');
    await writeDelay();
  }
}
const answer = async (button: string) => {
  const sheet = (await screen.findByText('Save this quote as a draft?')).closest('[role="dialog"]') as HTMLElement;
  fireEvent.click(within(sheet).getByRole('button', { name: button }));
  await settle(100);
};

describe('Medium 1 and 2: every way through "Open it"', () => {
  it('Save: the new quote is saved with its to-do list, then the waiting draft opens without it', async () => {
    await hostWithADraftWaiting();
    await openIt();
    await answer('Save draft');
    expect(host.save).toHaveBeenCalledTimes(1);
    expect(host.save.mock.calls[0][0].clientName).toBe('Rachel Kim');
    expect(host.save.mock.calls[0][1]).toEqual(TASKS);
    expect(screen.queryByText('editor closed')).toBeNull();
    expect(clientValue()).toBe('Maya Chen');
    expect(host.tasks).toBeUndefined();
    expect(host.date).toBeNull();
    expect(saved()).toEqual({ [slot()]: 'Maya Chen' });
    // Saving the old draft now carries no to-do list, and closes as usual.
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await settle(100);
    expect(host.save.mock.calls[1][1]).toBeUndefined();
    expect(screen.getByText('editor closed')).toBeTruthy();
    expect(saved()).toEqual({});
  });

  it('Save failing: the question stays, nothing moves', async () => {
    await hostWithADraftWaiting();
    host.save.mockResolvedValue(false);
    await openIt();
    await answer('Save draft');
    expect(screen.getByText('Save this quote as a draft?')).toBeTruthy();
    expect(clientValue()).toBe('Rachel Kim');
    expect(host.tasks).toEqual(TASKS);
    expect(saved()).toEqual({ [slot()]: 'Maya Chen', [slot(':started')]: 'Rachel Kim' });
  });

  it('Keep editing: nothing moves, and a later Save closes as usual', async () => {
    await hostWithADraftWaiting();
    await openIt();
    await answer('Keep editing');
    expect(clientValue()).toBe('Rachel Kim');
    expect(host.tasks).toEqual(TASKS);
    expect(saved()).toEqual({ [slot()]: 'Maya Chen', [slot(':started')]: 'Rachel Kim' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Close quote wizard' })[0]);
    await answer('Save draft');
    expect(screen.getByText('editor closed')).toBeTruthy();
    expect(saved()).toEqual({ [slot()]: 'Maya Chen' });
  });

  it('Discard: the old draft opens without the new day and to-do list', async () => {
    await hostWithADraftWaiting();
    await openIt();
    await answer('Discard');
    expect(clientValue()).toBe('Maya Chen');
    expect(host.tasks).toBeUndefined();
    expect(host.date).toBeNull();
    expect(host.save).not.toHaveBeenCalled();
    expect(saved()).toEqual({ [slot()]: 'Maya Chen' });
  });

  it('nothing typed: the old draft opens at once, without the to-do list', async () => {
    await hostWithADraftWaiting(false);
    await openIt();
    expect(clientValue()).toBe('Maya Chen');
    expect(host.tasks).toBeUndefined();
    expect(host.date).toBeNull();
  });
});

describe('Low: a quote saved without its lineup', () => {
  const opened = { eventName: 'Gala', musicians: ['Maya'] };
  it('the baseline moves to the saved row with the stored lineup', () => {
    expect(quoteAfterLineupNotSaved(opened, { eventName: 'Gala 2', musicians: [] }, { lineup: null, error: new Error('x') })).toEqual({ eventName: 'Gala 2', musicians: ['Maya'] });
    expect(quoteAfterLineupNotSaved(opened, {}, { lineup: null, error: null })).toEqual(opened);
    expect(quoteAfterLineupNotSaved(opened, {}, { lineup: {}, error: null })).toBeNull();
  });
});
