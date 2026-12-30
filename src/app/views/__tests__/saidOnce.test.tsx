/** Two columns, the pages with their own right column: an empty or failed list is said there, once. */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TaskTemplatesView } from '../TaskTemplatesView';
import { EventsView } from '../EventsView';

vi.mock('@/lib/deviceRegions', async (orig) => ({ ...(await orig<typeof import('@/lib/deviceRegions')>()), useRailLayout: () => ({ rail: false, twoPane: true, wide: true, navDock: 'left', railEdge: 'right' }) }));
vi.mock('@/app/components/duo/FoldSplit', async (orig) => ({ ...(await orig<typeof import('@/app/components/duo/FoldSplit')>()), useLaptopPose: () => false }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
const h = vi.hoisted(() => ({ lists: { data: [] as unknown[], error: null as Error | null } }));
vi.mock('@/lib/services/taskTemplates', async (orig) => ({ ...(await orig<typeof import('@/lib/services/taskTemplates')>()), listTemplates: vi.fn(async () => h.lists) }));
vi.mock('@/lib/offline/keptCopy', async (orig) => ({ ...(await orig<typeof import('@/lib/offline/keptCopy')>()), keptRead: (_n: string, _b: string, read: () => unknown) => Promise.resolve(read()) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
afterEach(cleanup);

const list = (i: number) => ({ id: `tt-${i}`, band_id: 'b1', name: `Wedding prep ${i}`, description: '', category: 'wedding', tasks: [], is_default: false });

describe('To-do lists', () => {
  it('not loaded: one message and one Try again, on the right', async () => {
    h.lists = { data: null as never, error: new Error('x') };
    render(<TaskTemplatesView onBack={() => {}} bandId="b1" />);
    const right = within(await screen.findByTestId('templates-start'));
    expect(await right.findByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.getAllByText('Couldn\'t load the to-do lists')).toHaveLength(1);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('a member’s search finds nothing: no list to tap is offered', async () => {
    h.lists = { data: [1, 2, 3, 4, 5, 6, 7].map(list), error: null };
    render(<TaskTemplatesView onBack={() => {}} bandId="b1" canEdit={false} />);
    await screen.findByText('Wedding prep 1');
    fireEvent.change(screen.getByLabelText('Search to-do lists', { selector: 'input' }), { target: { value: 'zzz' } });
    expect(await screen.findByText('No match for “zzz”')).toBeTruthy();
    expect(screen.queryByText('Tap a list to see what is on it.')).toBeNull();
  });
});

describe('Search events', () => {
  const open = (q: string, loadFailed = false) => {
    render(<EventsView eventFilter="ALL" setEventFilter={() => {}} eventSearch={q} setEventSearch={() => {}} eventView="list" groupedEvents={[]} allEvents={[]} rawEvents={[]} onEventClick={() => {}} isAdmin loadFailed={loadFailed} onRetryLoad={() => {}} />);
    act(() => void window.dispatchEvent(new Event('bw:open-event-search')));
  };
  const beside = () => within(screen.getByTestId('search-start'));

  it('no result: no result is promised', () => {
    open('zzz');
    expect(screen.getByText('No match for “zzz”')).toBeTruthy();
    expect(beside().queryByText('Your result opens here.')).toBeNull();
  });

  it('not loaded: said on the right, once, with no result promised', () => {
    open('zzz', true);
    const dialog = within(screen.getByRole('dialog', { name: 'Search events' }));
    expect(dialog.queryByRole('alert')).toBeNull();
    expect(within(beside().getByRole('alert')).getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(beside().queryByText('Your result opens here.')).toBeNull();
  });
});
