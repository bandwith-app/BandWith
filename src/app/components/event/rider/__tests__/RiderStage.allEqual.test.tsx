/**
 * Every section at the same level (Dec 26): a member's empty rider says one line, an admin's Edit is
 * beside each title as on the gig, the layouts are the app's own tabs, and a read that failed can be tried again.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn(), selection: vi.fn() } }));

import { RiderStageContent } from '../RiderStage';
import type { EventStageState } from '../useEventStage';
import type { StageData } from '@/lib/stagePlot';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);

const empty: StageData = { plots: [], inputs: [], mixer: '', bandBrings: [], venueProvides: [], venueAgreed: false };
const plot = (id: string, name: string) => ({ id, name, widthM: 9, depthM: 6, items: [{ id: `${id}-1`, kind: 'player' as const, label: 'VOX', x: 0.5, y: 0.5 }] });
const show = (stage: StageData | null, isAdmin: boolean, over: Record<string, unknown> = {}, layout: 'stack' | 'board' = 'stack') =>
  render(
    <RiderStageContent
      state={{ stage, rider: null, isSuggestion: false, lineup: [], loading: false, error: null, settled: true, stageRead: true, riderRead: true, save: vi.fn(async () => true), createRider: vi.fn(), shareRiderPdf: vi.fn(), shareRiderLink: vi.fn(), ...over } as unknown as EventStageState}
      isAdmin={isAdmin}
      eventTitle="Hoboken Harvest"
      people={[]}
      canEditPlot
      layout={layout}
    />,
  );
const titles = () => screen.queryAllByRole('heading').map((h) => h.textContent);

describe('rider and stage, a member', () => {
  it.each([null, empty])('nothing there: said once, no empty sections', (stage) => {
    show(stage, false);
    expect(screen.getByText('Your admins prepare it here.')).toBeTruthy();
    expect(titles()).toEqual(['No rider yet']);
    expect(screen.queryByText(/No stage plot yet|No channels yet|Nothing listed yet/)).toBeNull();
  });

  it('sees only the sections that have something', () => {
    show({ ...empty, bandBrings: ['PA speakers'] }, false);
    expect(screen.getByText('PA speakers')).toBeTruthy();
    expect(screen.queryByText('VENUE PROVIDES')).toBeNull();
    expect(titles().some((x) => /INPUT LIST|STAGE PLOT|MONITOR/.test(x ?? ''))).toBe(false);
  });

  it('not read is never "no rider": it says so and tries again', () => {
    const reload = vi.fn();
    show(null, false, { riderRead: false, stageRead: false, error: 'Could not load the rider & stage.', reload });
    expect(screen.queryByText(/No rider yet/)).toBeNull();
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('rider and stage, an admin', () => {
  it('on the tablet the suggestion is said on the plot it is about, not above the rider', () => {
    show({ ...empty, plots: [plot('a', 'Full band')] }, true, { isSuggestion: true }, 'board');
    const line = screen.getByText('A suggestion from your lineup, not saved yet.');
    expect(line.closest('section[aria-label]')?.getAttribute('aria-label')).toBe('Stage plot');
  });

  it('no rider: the same words as everywhere, and one next step', () => {
    show(empty, true);
    const card = screen.getByRole('region', { name: 'Technical rider' });
    expect(card.textContent).toMatch(/^Technical riderNo rider yet\. /);
    expect(within(card).getAllByRole('button')).toHaveLength(1);
  });

  it.each(['stack', 'board'] as const)('Edit is beside the title it edits (%s)', (layout) => {
    show({ ...empty, plots: [plot('a', 'Full band')], monitorMixes: [] }, true, {}, layout);
    for (const [name, title] of [['Edit the stage plot', 'STAGE PLOT'], ['EDIT LIST', 'INPUT LIST'], ['Edit who brings what', 'WHO BRINGS WHAT'], ['Edit monitor mixes', 'MONITOR MIXES'], ['Edit day of show', 'DAY OF SHOW']]) {
      const edit = screen.getByRole('button', { name });
      expect(edit.parentElement?.querySelector('h2, h3')?.textContent).toContain(title);
    }
  });

  it('the layouts are the app’s tabs', () => {
    show({ ...empty, plots: [plot('a', 'Full band'), plot('b', 'Trio')] }, true);
    const tabs = screen.getByRole('tablist', { name: 'Stage layouts' });
    fireEvent.click(within(tabs).getByRole('tab', { name: 'Trio' }));
    expect(within(tabs).getByRole('tab', { name: 'Trio' }).getAttribute('aria-selected')).toBe('true');
    // The shared part's own height, 44 px.
    expect(within(tabs).getByRole('tab', { name: 'Full band' }).className).toMatch(/min-h-11|h-11/);
  });

  it.each(['stack', 'board'] as const)('the rider not read: one Try again, never "create" (%s)', (layout) => {
    const reload = vi.fn();
    show({ ...empty, plots: [plot('a', 'Full band')] }, true, { riderRead: false, reload }, layout);
    expect(screen.queryByRole('button', { name: 'CREATE RIDER' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
