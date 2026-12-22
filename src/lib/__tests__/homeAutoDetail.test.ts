import { describe, it, expect, vi, afterEach } from 'vitest';
import appSource from '@/app/AuthenticatedApp.tsx?raw';
import { homeAutoDetail, homeCovered, nextAutoDetailEvent, type HomeAutoDetailInput } from '../homeAutoDetail';
import { todayLocal } from '../dates';

const base: HomeAutoDetailInput = { twoPane: true, onHome: true, hasSelected: false, loading: false, hasNext: true };

/** Runs a sequence of renders, as the effect sees them, and records each `open`. */
function run(steps: Partial<HomeAutoDetailInput>[]): boolean[] {
  let done = false;
  return steps.map((s) => {
    const r = homeAutoDetail(done, { ...base, ...s });
    done = r.done;
    return r.open;
  });
}

describe('homeAutoDetail', () => {
  it('opens the next gig once on Home in two panes', () => {
    expect(run([{}, {}])).toEqual([true, false]);
  });

  it('waits for the events and for an upcoming gig', () => {
    expect(run([{ loading: true }, { hasNext: false }, {}])).toEqual([false, false, true]);
  });

  it('never opens the gig behind the inbox; it shows once the inbox closes', () => {
    // The events arrive while the inbox opened from Home is on screen.
    expect(run([{ loading: true }, { covered: true }, { covered: true }, {}])).toEqual([false, false, false, true]);
  });

  it('does not replace a detail that is already open', () => {
    expect(run([{ hasSelected: true }])).toEqual([false]);
  });

  it('keeps a closed detail closed when the app comes back from the background', () => {
    // Opened, closed by the user, then iOS resizes the hidden app (snapshots)
    // and the two-pane layout drops for a moment.
    expect(run([{}, { hasSelected: true }, {}, { twoPane: false }, {}])).toEqual([true, false, false, false, false]);
  });

  it('keeps it closed across a fold and unfold on Home', () => {
    expect(run([{}, { twoPane: false }, { twoPane: true }])).toEqual([true, false, false]);
  });

  it('opens again on the next visit to Home', () => {
    expect(run([{}, { onHome: false }, {}])).toEqual([true, false, true]);
  });

  it('opens when the device unfolds on Home for the first time', () => {
    expect(run([{ twoPane: false }, { twoPane: true }])).toEqual([false, true]);
  });
});

describe('nextAutoDetailEvent', () => {
  afterEach(() => vi.useRealTimers());

  const events = [
    { date: '2026-11-12', time: '21:00', status: 'CONFIRMED', id: 'yesterday' },
    { date: '2026-11-14', time: '20:00', status: 'CONFIRMED', id: 'tomorrow' },
    { date: '2026-11-13', time: '21:00', status: 'CONFIRMED', id: 'tonight' },
    { date: '2026-11-13', time: '18:00', status: 'QUOTE', id: 'quote' },
    { date: '2026-11-13', time: '17:00', status: 'DRAFT', id: 'draft' },
  ];

  it("opens tonight's gig in the evening (local day, not UTC)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 13, 23, 30)); // 23:30 local, already the 14th in UTC west of Greenwich
    expect(todayLocal()).toBe('2026-11-13');
    expect(nextAutoDetailEvent(events, todayLocal())?.id).toBe('tonight');
  });

  it("does not open yesterday's gig just after midnight", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 14, 0, 30));
    expect(nextAutoDetailEvent(events, todayLocal())?.id).toBe('tomorrow');
  });
});

// Flake [duo-book] sheet-focus.spec.ts:130 (hub 11-29): under load the events
// arrived after Create band had opened from the band switcher, the next gig
// opened behind it, and its Back (newer, on the trailing pane) took the rail
// from Create band's Close. A layer opened from Home holds the gig back, like
// the inbox does.
describe('homeCovered: layers opened from Home hold the gig back', () => {
  const none = {
    notifications: false,
    bandSwitcher: false,
    createBand: false,
    createEvent: false,
    personalGig: false,
    proposeRehearsal: false,
    newChat: false,
    toPractise: false,
    bandFiles: false,
  };

  it('nothing open: Home is not covered', () => {
    expect(homeCovered(none)).toBe(false);
  });

  it.each(Object.keys(none))('%s open: Home is covered', (k) => {
    expect(homeCovered({ ...none, [k]: true })).toBe(true);
  });

  it('the gig waits behind Create band, and shows once it closes', () => {
    expect(
      run([
        { loading: true, covered: homeCovered({ ...none, bandSwitcher: true }) },
        { covered: homeCovered({ ...none, bandSwitcher: true, createBand: true }) },
        {},
      ]),
    ).toEqual([false, false, true]);
  });

  it('the gig waits behind the To practice page (See all), and shows once it closes', () => {
    // CI, iPad landscape: the events arrived after "See all"; the gig opened
    // over the page and took the taps meant for its Hidden filter.
    expect(
      run([
        { loading: true, covered: homeCovered({ ...none, toPractise: true }) },
        { covered: homeCovered({ ...none, toPractise: true }) },
        {},
      ]),
    ).toEqual([false, false, true]);
  });

  it('waits behind Band files too: opened from a song by a notification, the gig covered the page', () => {
    expect(run([{ covered: homeCovered({ ...none, bandFiles: true }) }, {}])).toEqual([false, true]);
  });

  it('the app passes every Home layer to it', () => {
    const src = appSource;
    const call = src.slice(src.indexOf('covered: homeCovered({'), src.indexOf('})', src.indexOf('covered: homeCovered({')));
    for (const [key, state] of [
      ['notifications', 'isNotificationsOpen'],
      ['bandSwitcher', 'isBandSwitcherOpen'],
      ['createBand', 'showCreateBand'],
      ['createEvent', 'isCreateEventOpen'],
      ['personalGig', 'showPersonalGigModal'],
      ['proposeRehearsal', 'showProposeRehearsalModal'],
      ['newChat', 'showNewChat'],
      ['toPractise', 'toPractiseOpen'],
      ['bandFiles', '!!bandFiles'],
    ]) {
      expect(call, key).toMatch(new RegExp(`${key}: ${state}\\b`));
    }
  });
});
