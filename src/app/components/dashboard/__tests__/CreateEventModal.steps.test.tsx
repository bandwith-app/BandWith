import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const band = vi.hoisted(() => ({ isAdmin: true }));
import { NO_FOR_BAND } from '@/lib/forBand';
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Testcento' }, bands: [], isAdmin: band.isAdmin }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/supabase', () => {
  const result = Promise.resolve({ data: null, error: null });
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? result.then.bind(result) : chain),
    apply: () => chain,
  });
  return { supabase: chain };
});
vi.mock('@/lib/services/songs', async (orig) => ({
  setlistOrder: (await orig<typeof import('@/lib/services/songs')>()).setlistOrder,
  getSongs: vi.fn(async () => ({ data: [], error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock('@/lib/services/eventTasks', () => ({ listEventTasks: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(() => new Promise(() => {})),
}));

// The shared setup mocks ResizeObserver with an arrow function, which
// vitest 4 cannot call with `new`.
// Overwritten per test: the server's count of a day, and the days marked busy.
const free = vi.hoisted(() => ({ day: null as null | { free: number; total: number }, busy: [] as { userId: string; day: string }[], today: new Date().toLocaleDateString('en-CA') }));
vi.mock('@/lib/bandAvailability', async (orig) => ({
  ...(await orig<typeof import('@/lib/bandAvailability')>()),
  useBandFreeDays: () => (free.day ? new Map([['2099-12-01', free.day], [free.today, free.day]]) : null),
}));
vi.mock('@/lib/services/busyDays', () => ({ listBusyDays: async () => free.busy }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const drafts = vi.hoisted(() => ({ save: vi.fn(), del: vi.fn() }));
vi.mock('@/lib/wizardDrafts', async (orig) => ({
  ...(await orig<typeof import('@/lib/wizardDrafts')>()),
  saveEventDraft: drafts.save,
  deleteEventDraft: drafts.del,
}));

import { CreateEventModal } from '../CreateEventModal';

// Owner, Dec 15: the phone wizard keeps steps, fewer and shorter; the rest
// optional, folded. Dec 20 feedback 96: the same natural order as a new
// rehearsal: what, when and where, who and fees, then check and create.
const roster = [
  { id: 'bm-me', user_id: 'me', name: 'Leo M.', role: 'admin', fee: '300', initials: 'LM', instrument: 'Vocals' },
  { id: 'bm-2', user_id: 'u2', name: 'Marta C.', role: 'member', fee: '250', initials: 'MC', instrument: 'Drums' },
];
const draftAt = (step: number, wizard?: number) => ({
  id: 'draft-1',
  userId: 'me',
  bandId: 'band-1',
  title: '',
  savedAt: '2099-01-01T00:00:00.000Z',
  state: {
    step,
    ...(wizard ? { wizard } : {}),
    eventType: 'club',
    details: { title: '', clientName: '', date: '2099-12-01', startTime: '20:00', endTime: '23:30', venue: 'Blue Lantern' },
    selectedMembers: ['bm-me', 'bm-2'],
    memberFees: { 'bm-me': '300', 'bm-2': '250' },
  },
});
afterEach(() => cleanup());
const open = (draft?: ReturnType<typeof draftAt>) =>
  render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} draft={draft as any} currentUserId="me" bandMembers={roster} />);

const bar = () => screen.getByRole('button', { name: 'Create gig' });

describe('the phone’s new gig: one page (2.0)', () => {
  it('asks for a day, a time, a place, a name and who plays, with Create in sight and no steps', () => {
    open();
    expect(screen.queryByText(/^Step \d of/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    const page = screen.getByTestId('gig-one-page').textContent || '';
    const order = ['Date', 'Starts', 'Ends', 'Place', 'Name', 'Who plays', 'Add only if you need it'].map((w) => page.indexOf(w));
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(bar()).toBeTruthy();
  });

  it('with no day, Create says one is needed and saves nothing', () => {
    const onCreate = vi.fn();
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} currentUserId="me" bandMembers={roster} />);
    expect(screen.getByTestId('gig-date-needed').getAttribute('role')).toBeNull();
    fireEvent.click(bar());
    expect(screen.getByRole('alert').textContent).toBe('Pick the day to create the gig. The rest can wait.');
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('with the phone’s text enlarged the hint scrolls with the form; said after the tap, it is beside Create', () => {
    document.body.classList.add('bw-large-text');
    try {
      open();
      const inForm = () => !!screen.getByTestId('gig-date-needed').closest('.overflow-y-auto');
      expect(inForm()).toBe(true);
      fireEvent.click(bar());
      expect(screen.getByRole('alert').textContent).toBe('Pick the day to create the gig. The rest can wait.');
      expect(inForm()).toBe(false);
    } finally {
      document.body.classList.remove('bw-large-text');
    }
  });

  it('Create with no day scrolls to the date once the line is beside the button (it makes the bar taller), at every tap', () => {
    document.body.classList.add('bw-large-text');
    const seen: unknown[] = [];
    const real = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      const line = document.querySelector('[data-testid="gig-date-needed"]')!;
      seen.push([this.getAttribute('data-testid'), line.getAttribute('role'), !!line.closest('.overflow-y-auto')]);
    };
    try {
      open();
      fireEvent.click(bar());
      expect(seen).toEqual([['gig-row-date', 'alert', false]]);
      fireEvent.click(bar());
      expect(seen).toHaveLength(2);
    } finally {
      Element.prototype.scrollIntoView = real;
      document.body.classList.remove('bw-large-text');
    }
  });

  it('at the normal size the page moves only as much as it must; with large text the date is centered, or shown from its top', () => {
    const blocks: unknown[] = [];
    const real = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element, o) { blocks.push((o as ScrollIntoViewOptions).block); };
    try {
      open();
      fireEvent.click(bar());
      cleanup();
      document.body.classList.add('bw-large-text');
      open();
      fireEvent.click(bar());
      expect(blocks).toEqual(['nearest', 'center']);
    } finally {
      Element.prototype.scrollIntoView = real;
      document.body.classList.remove('bw-large-text');
    }
  });

  it('with the day, what is missing is said and never blocks', () => {
    const d = draftAt(0, 4);
    d.state.details.venue = '';
    open(d);
    expect(screen.queryByTestId('gig-date-needed')).toBeNull();
    expect(screen.getByTestId('gig-still-missing').textContent).toBe('Still missing: the place. You can add it later.');
    expect((bar() as HTMLButtonElement).disabled).toBe(false);
  });

  it('everything else is there, closed, saying what it holds', () => {
    open(draftAt(0, 4));
    for (const [name, holds] of [[/^For the band/, 'Sets, dress code, meal, parking'], [/^Client/, 'None'], [/^Kind of gig/, 'Club'], [/^Load-in and soundcheck/, 'Not set'], [/^Setlist/, 'None'], [/^To-dos/, 'None']] as const) {
      const row = within(screen.getByTestId('gig-extras')).getByRole('button', { name });
      expect(row.getAttribute('aria-expanded')).toBe('false');
      expect(row.textContent).toContain(holds);
    }
    expect(screen.queryByPlaceholderText('e.g. Sarah Miller or Brooklyn Bowl')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Client/ }));
    fireEvent.change(screen.getByPlaceholderText('e.g. Sarah Miller or Brooklyn Bowl'), { target: { value: 'Maya Chen' } });
    // Folded again: what was typed stays, and its row says it.
    fireEvent.click(screen.getByRole('button', { name: /^Client/ }));
    expect(screen.getByRole('button', { name: /^Client/ }).textContent).toContain('Maya Chen');
  });

  // Two-day walk, Dec 25: a new gig was a "Club" gig though nobody had said it.
  it('a new gig has no kind until somebody picks one', () => {
    open();
    expect(within(screen.getByTestId('gig-extras')).getByRole('button', { name: /^Kind of gig/ }).textContent).toContain('Not set');
  });

  it('who plays is folded with its count and its fees; a tap opens musicians and fees', () => {
    open(draftAt(0, 4));
    const row = screen.getByRole('button', { name: /^Who plays/ });
    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(row.textContent).toContain('2 musicians');
    expect(row.textContent).toContain('550');
    fireEvent.click(row);
    expect(screen.getByRole('spinbutton', { name: 'Fee for Marta C.' })).toBeTruthy();
    expect(screen.getByRole('spinbutton', { name: 'Extra band fee / services' })).toBeTruthy();
  });

  it('a draft from any of the older wizards opens on the page with what it had', () => {
    for (const d of [draftAt(0), draftAt(2), draftAt(1, 4), draftAt(3, 4)]) {
      open(d);
      expect((screen.getByLabelText('Name') as HTMLInputElement).placeholder).toBe('Gig at Blue Lantern');
      expect(bar()).toBeTruthy();
      cleanup();
    }
  });
});

describe('a day not everybody is free', () => {
  afterEach(() => { free.day = null; free.busy = []; });

  it('says who, right there', async () => {
    free.day = { free: 1, total: 2 };
    free.busy = [{ userId: 'u2', day: '2099-12-01' }];
    open(draftAt(0, 4));
    expect(await screen.findByText('1 of 2 free · Busy: Marta')).toBeTruthy();
  });

  it('a date in another calendar is counted, never named', async () => {
    free.day = { free: 1, total: 2 };
    open(draftAt(0, 4));
    expect(await screen.findByText('1 of 2 free · 1 busy in another calendar')).toBeTruthy();
  });
});

describe('the open calendar helps choose the day', () => {
  afterEach(() => { free.day = null; });

  it('before a day is picked, each day says how many are free, and the colors are explained', () => {
    free.day = { free: 1, total: 2 };
    open();
    expect(screen.getByRole('button', { name: /, 1 of 2 free$/ }).getAttribute('aria-current')).toBe('date');
    expect(screen.getByText('Free in band calendars · 2 members')).toBeTruthy();
  });

  it('a day with something on it says what, and the next free day is one tap away', () => {
    const gig = { id: 'evt-9', type: 'gig', title: 'Pier 40 Party', date: '2099-12-01', band_id: 'band-1' };
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} draft={draftAt(0, 4) as any} currentUserId="me" bandMembers={roster} existingEvents={[gig] as any} />);
    const row = screen.getByTestId('gig-row-date');
    expect(row.textContent).toContain('Dec 1 has a gig — Dec 2 is free.');
    fireEvent.click(within(row).getByRole('button', { name: 'Dec 2' }));
    expect(row.textContent).toContain('Dec 2');
    expect(row.textContent).not.toContain('has a gig');
  });
});

describe('only a possible date', () => {
  it('starts a quote with what is typed, and leaves no draft of the gig behind', () => {
    drafts.del.mockClear();
    const onPossibleDate = vi.fn();
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} onPossibleDate={onPossibleDate} draft={draftAt(0, 4) as any} currentUserId="me" bandMembers={roster} />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Rooftop party' } });
    fireEvent.click(screen.getByTestId('gig-possible-date'));
    expect(onPossibleDate).toHaveBeenCalledWith(expect.objectContaining({ eventDate: '2099-12-01', eventTimeStart: '20:00', eventTimeEnd: '23:30', venueName: 'Blue Lantern', eventName: 'Rooftop party' }));
    expect(drafts.del).toHaveBeenCalledWith('draft-1');
  });

  it('sends "For the band" along, for the held date; nothing typed, nothing sent', () => {
    const onPossibleDate = vi.fn();
    const typed = draftAt(0, 4);
    (typed.state as Record<string, unknown>).forBand = { ...NO_FOR_BAND, sets: 2, minutes: '45', dress: 'Suits', notes: 'Ask for Nora.' };
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} onPossibleDate={onPossibleDate} draft={typed as any} currentUserId="me" bandMembers={roster} />);
    fireEvent.click(screen.getByTestId('gig-possible-date'));
    expect(onPossibleDate.mock.calls[0][0].gigForBand).toMatchObject({ set_count: 2, performance_minutes: 90, dress_code: 'Suits', notes: 'Ask for Nora.' });
    cleanup();
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} onPossibleDate={onPossibleDate} draft={draftAt(0, 4) as any} currentUserId="me" bandMembers={roster} />);
    fireEvent.click(screen.getByTestId('gig-possible-date'));
    expect(onPossibleDate.mock.calls[1][0]).not.toHaveProperty('gigForBand');
  });

  it('keeps the gig as a draft when it holds what a quote has no place for', () => {
    drafts.del.mockClear();
    drafts.save.mockClear();
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} onPossibleDate={vi.fn()} currentUserId="me" bandMembers={roster} />);
    fireEvent.click(screen.getByRole('button', { name: /^For the band/ }));
    fireEvent.change(screen.getByLabelText('Notes for the band'), { target: { value: 'Bring the small PA' } });
    fireEvent.click(screen.getByTestId('gig-possible-date'));
    expect(drafts.save).toHaveBeenCalled();
    expect(drafts.del).not.toHaveBeenCalled();
  });

  it('is not offered to who cannot make a quote', () => {
    open(draftAt(0, 4));
    expect(screen.queryByTestId('gig-possible-date')).toBeNull();
  });
});
