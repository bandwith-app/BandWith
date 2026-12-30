/** Two columns: the to-do beside the list is never swapped for another, with the same button, by itself. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { BandTodosView } from '../BandTodosView';

vi.mock('@/lib/deviceRegions', async (orig) => {
  const real = await orig<typeof import('@/lib/deviceRegions')>();
  return { ...real, useRailLayout: () => ({ ...real.useRailLayout(), wide: true, rail: false, twoPane: true, navDock: 'left' as const }) };
});
vi.mock('@/app/components/duo/FoldSplit', () => ({ useLaptopPose: () => false }));
const h = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/services/bandTodos', () => ({ useBandTodos: () => h.state }));
vi.mock('@/lib/services/gigTodos', () => ({ useGigTodos: () => ({ tasks: [] }), reloadGigTodos: vi.fn() }));
vi.mock('@/app/components/tasks/useBandLists', () => ({ useBandLists: () => [[], () => {}] }));
vi.mock('@/lib/haptics', () => ({ haptic: { confirm: vi.fn(), tap: vi.fn(), selection: vi.fn() } }));
vi.mock('@/app/components/event/GigTodos', () => ({ GigTodos: () => null }));

const todo = (id: string, title: string, over = {}) => ({
  id, event_id: 'g1', title, is_completed: false, due_date: null, assignee_ids: ['me'], required: false,
  event: { title: 'Rooftop Session', date: '2099-01-05', type: 'gig', status: 'confirmed', repeats: false, rule: null }, ...over,
});
const first = todo('t1', 'Bring the in-ear mixer');
const second = todo('t2', 'Book the van');
const setDone = vi.fn(async () => null);
const state = (todos: unknown[]) => ({ todos, savedAt: null, failed: false, reload: vi.fn(async () => {}), setDone });

const view = () => (
  <BandTodosView onBack={() => {}} bandId="b1" userId="me" canEdit askWho="Ask Leo M." onOpenEvent={() => {}} onOpenLists={() => {}} people={[]} targets={[]} />
);
const show = () => {
  h.state = state([first, second]);
  const r = render(view());
  return (todos: unknown[]) => {
    h.state = state(todos);
    r.rerender(view());
  };
};
const pane = () => screen.getByTestId('todo-pane');
const button = (name: string) => within(pane()).queryByRole('button', { name });

afterEach(() => {
  cleanup();
  setDone.mockClear();
});

describe('To-dos on two columns', () => {
  it('the one just done stays, with “Open again”; a second tap at once does nothing', async () => {
    const read = show();
    fireEvent.pointerDown(button('Mark as done')!);
    await act(async () => void fireEvent.click(button('Mark as done')!));
    read([{ ...first, is_completed: true }, second]);
    expect(pane()).toHaveTextContent('Bring the in-ear mixer');
    await act(async () => void fireEvent.click(button('Open again')!));
    expect(setDone).toHaveBeenCalledTimes(1);
  });

  it('done by somebody else meanwhile, it stays', () => {
    const read = show();
    read([{ ...first, is_completed: true }, second]);
    expect(pane()).toHaveTextContent('Bring the in-ear mixer');
    expect(button('Mark as done')).toBeNull();
  });

  it('removed meanwhile, it stays and says so, with nothing to press', () => {
    const read = show();
    read([second]);
    expect(pane()).toHaveTextContent('Bring the in-ear mixer');
    expect(pane()).toHaveTextContent('This to-do was removed.');
    expect(within(pane()).queryByRole('button', { name: /Mark as done|Open again|Edit/ })).toBeNull();
    // Another row takes its place when it is picked.
    fireEvent.click(screen.getByRole('button', { name: /^Book the van\./ }));
    expect(pane()).toHaveTextContent('Book the van');
    expect(button('Mark as done')).toBeTruthy();
  });

  it('the guard against a double tap is each to-do’s own', async () => {
    show();
    await act(async () => void fireEvent.click(button('Mark as done')!));
    fireEvent.click(screen.getByRole('button', { name: /^Book the van\./ }));
    await act(async () => void fireEvent.click(button('Mark as done')!));
    expect(setDone).toHaveBeenCalledTimes(2);
  });

  it('its gig called off meanwhile, it says that, not that it was removed', () => {
    const read = show();
    read([{ ...first, event: { ...first.event, status: 'cancelled' } }, second]);
    expect(pane()).toHaveTextContent('Bring the in-ear mixer');
    expect(pane()).not.toHaveTextContent('removed');
    expect(pane()).toHaveTextContent('Canceled');
    expect(button('Mark as done')).toBeNull();
  });

  it('its gig’s date passed meanwhile, it is not said removed', () => {
    const read = show();
    read([{ ...first, event: { ...first.event, date: '2020-01-05' } }, second]);
    expect(pane()).toHaveTextContent('Bring the in-ear mixer');
    expect(pane()).not.toHaveTextContent('removed');
  });
});
