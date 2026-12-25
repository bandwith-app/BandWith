import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor, within } from '@testing-library/react';

// Block 7 wizard, fourth review (2911f89f0): "Start over" deletes nothing, a draft keeps
// its to-do list, and waiting drafts are named and capped. Made-up New York band.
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
import { APP_TOAST_EVENT } from '@/lib/appToast';
import { newQuoteEditorProps, type QuoteTemplateTask } from '../newQuoteHost';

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
  const utils = render(<QuoteCreationWizard onClose={vi.fn()} onCreate={vi.fn()} {...(props as object)} />);
  await screen.findByRole('heading', { name: 'New quote' });
  await settle();
  return utils;
}
// By placeholder, or by label (the event title's placeholder follows what is typed).
const field = (name: string) => {
  // 2.0: the title is in its row, open on a tap.
  if (name === EVENT && !screen.queryByLabelText(name)) fireEvent.click(within(screen.getByTestId('quote-event')).getAllByRole('button')[0]);
  return (name === EVENT || name === EMAIL ? screen.getByLabelText(name) : screen.getByPlaceholderText(name)) as HTMLInputElement;
};
const type = (placeholder: string, value: string) => fireEvent.change(field(placeholder), { target: { value } });
const CLIENT = 'Client full name';
const clientValue = () => field(CLIENT).value;
const EVENT = 'Event title';
const EMAIL = 'Client email';
const drafts = () =>
  Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) || '')
    .filter((k) => k.includes('quote-new'))
    .sort()
    .map((k) => JSON.parse(localStorage.getItem(k) || '{}'));
const slot = (suffix = '') => `bw:form-draft:v1:quote-new:u-me:b1${suffix}`;
async function typeAndLeave(values: Record<string, string>, props: Record<string, unknown> = {}) {
  const view = await openNew(props);
  for (const [placeholder, value] of Object.entries(values)) type(placeholder, value);
  await writeDelay();
  view.unmount();
}
const click = async (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await settle(100);
};
const offers = () => screen.queryAllByTestId('quote-draft-saved-elsewhere');

describe('Medium 1: "Start over" deletes nothing', () => {
  const TYPED = { [CLIENT]: 'Maya Chen', [EMAIL]: 'maya@example.com', [EVENT]: 'Spring gala' };

  it('the draft left is offered, and "Open it" brings back every typed field', async () => {
    await typeAndLeave(TYPED);
    await openNew();
    await click('Start over');
    for (const placeholder of Object.keys(TYPED)) expect(field(placeholder).value).toBe('');
    expect(offers()).toHaveLength(1);
    await click('Open it');
    for (const [placeholder, value] of Object.entries(TYPED)) expect(field(placeholder).value).toBe(value);
  });

  it('the quote typed after Start over is the one "New quote" opens next, the draft left is offered', async () => {
    await typeAndLeave(TYPED);
    await openNew();
    await click('Start over');
    type(CLIENT, 'Rachel Kim');
    await writeDelay();
    cleanup();
    await openNew();
    expect(field(CLIENT).value).toBe('Rachel Kim');
    expect(offers()).toHaveLength(1);
    expect(offers()[0]).toHaveTextContent('Spring gala');
    expect(drafts()).toHaveLength(2);
  });

  it('Start over on a draft opened with "Open it": the quote typed next is the one "New quote" opens, nothing is lost', async () => {
    await typeAndLeave({ [CLIENT]: 'Maya Chen' });
    await typeAndLeave({ [CLIENT]: 'Rachel Kim' }, { initialData: { eventDate: '2027-05-08' } });
    // From a day of the calendar: nothing typed, so "Open it" asks nothing.
    await openNew({ initialData: { eventDate: '2027-05-09' } });
    await click('Open it');
    expect(clientValue()).toBe('Rachel Kim');
    await click('Start over');
    type(CLIENT, 'Sam Ortiz');
    await writeDelay();
    cleanup();
    await openNew();
    expect(clientValue()).toBe('Sam Ortiz');
    expect(drafts().map((d) => d.value.quote.clientName).sort()).toEqual(['Maya Chen', 'Rachel Kim', 'Sam Ortiz']);
  });

  it('Start over twice piles up no empty drafts', async () => {
    await typeAndLeave(TYPED);
    await openNew();
    await click('Start over');
    await writeDelay();
    await click('Open it');
    await click('Start over');
    await writeDelay();
    cleanup();
    expect(drafts()).toHaveLength(1);
    expect(drafts()[0].value.quote.clientName).toBe('Maya Chen');
  });
});

const TASKS: QuoteTemplateTask[] = [{ title: 'Book the PA', templateId: 'tpl-1', dueOffset: -7 }];
const host = { save: vi.fn(), tasks: undefined as unknown };
/** The app around a new quote (newQuoteHost). */
function Host({ initialTasks }: { initialTasks?: QuoteTemplateTask[] }) {
  const [tasks, setTasks] = React.useState(initialTasks);
  host.tasks = tasks;
  return (
    <QuoteCreationWizard
      {...newQuoteEditorProps({
        date: null,
        tasks,
        setOpen: () => {},
        setDate: () => {},
        setTasks,
        save: async (q: unknown, _opts: { openSavedDraft?: boolean } | undefined, ctx) => host.save(q, ctx.templateTasks),
      })}
    />
  );
}
async function openHost(initialTasks?: QuoteTemplateTask[]) {
  const view = render(<Host initialTasks={initialTasks} />);
  await screen.findByRole('heading', { name: 'New quote' });
  await settle();
  return view;
}
async function draftWithTheList() {
  const view = await openHost(TASKS);
  type(CLIENT, 'Rachel Kim');
  await writeDelay();
  view.unmount();
}
const saveDraft = async () => {
  host.save.mockReset();
  host.save.mockResolvedValue(true);
  await click('Save draft');
  expect(host.save).toHaveBeenCalledTimes(1);
  return host.save.mock.calls[0][1];
};

describe('Low 1: a draft keeps its to-do list', () => {
  it('restored: saving it adds the list, and the draft still has it', async () => {
    await draftWithTheList();
    const view = await openHost();
    expect(clientValue()).toBe('Rachel Kim');
    expect(host.tasks).toEqual(TASKS);
    type(CLIENT, 'Rachel Kim-Ortiz');
    await writeDelay();
    expect(drafts()[0].value.templateTasks).toEqual(TASKS);
    expect(await saveDraft()).toEqual(TASKS);
    view.unmount();
  });

  it('opened with "Open it": the list comes with it', async () => {
    await typeAndLeave({ [CLIENT]: 'Maya Chen' });
    await draftWithTheList();
    await openHost();
    expect(host.tasks).toBeUndefined();
    await click('Open it');
    const sheet = (await screen.findByText('Save this quote as a draft?')).closest('[role="dialog"]') as HTMLElement;
    host.save.mockReset();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Discard' }));
    await settle(100);
    expect(clientValue()).toBe('Rachel Kim');
    expect(await saveDraft()).toEqual(TASKS);
  });

  it('a draft without a list clears the host’s, and so does Start over', async () => {
    await typeAndLeave({ [CLIENT]: 'Maya Chen' });
    await openHost(TASKS);
    await click('Open it');
    expect(clientValue()).toBe('Maya Chen');
    expect(host.tasks).toBeUndefined();
    cleanup();
    localStorage.clear();
    await draftWithTheList();
    await openHost();
    await click('Start over');
    expect(host.tasks).toBeUndefined();
    type(CLIENT, 'Sam Ortiz');
    await writeDelay();
    expect(await saveDraft()).toBeUndefined();
  });
});

describe('Low 2: waiting drafts are named and capped', () => {
  const put = (suffix: string, day: number, quote: Record<string, string>) =>
    localStorage.setItem(slot(suffix), JSON.stringify({ value: { quote, step: 0, packageId: '', feeByHand: false, validityPicked: false }, savedAt: new Date(Date.now() - day * 86_400_000).toISOString() }));

  it('three waiting: the newest one shows, the others behind "Show 2 more", each named', async () => {
    put('', 3, {});
    put(':started', 1, { eventName: 'Spring gala', clientName: 'Maya Chen' });
    put(':started:2', 2, { clientName: 'Rachel Kim' });
    await openNew({ initialData: { eventDate: '2027-06-12' } });
    expect(offers()).toHaveLength(1);
    expect(offers()[0].textContent).toMatch(/^Spring galaYou have an unsaved draft from /);
    await click('Show 2 more');
    expect(offers().map((o) => o.textContent!.split('You have')[0])).toEqual(['Spring gala', 'Rachel Kim', 'New quote']);
    expect(screen.queryByRole('button', { name: /Show \d+ more/ })).toBeNull();
  });
});

describe('Start over when the device can’t store the draft', () => {
  it('nothing is started over: the quote stays with what was typed since, and it says why', async () => {
    await typeAndLeave({ [CLIENT]: 'Maya Chen' });
    await openNew();
    const toasts: string[] = [];
    const seen = (e: Event) => toasts.push((e as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener(APP_TOAST_EVENT, seen);
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    try {
      type(CLIENT, 'Maya Chen and Leo Park');
      await click('Start over');
      expect(clientValue()).toBe('Maya Chen and Leo Park');
      expect(toasts.join()).toMatch(/couldn’t keep the draft/);
    } finally {
      full.mockRestore();
      window.removeEventListener(APP_TOAST_EVENT, seen);
    }
  });
});
