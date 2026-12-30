/** To-dos (2.0): done with one tap, with Undo; a tap that isn't saved says so; a member reads who writes them. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { APP_TOAST_EVENT } from '@/lib/appToast';

const laptop = vi.hoisted(() => ({ on: false }));
const wide = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/deviceRegions', async (orig) => {
  const real = await orig<typeof import('@/lib/deviceRegions')>();
  return { ...real, useRailLayout: () => (wide.on ? { ...real.useRailLayout(), wide: true, rail: false, twoPane: true, navDock: 'left' as const } : real.useRailLayout()) };
});
vi.mock('@/app/components/duo/FoldSplit', () => ({ useLaptopPose: () => laptop.on }));
const h = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/services/bandTodos', () => ({ useBandTodos: () => h.state }));
vi.mock('@/lib/services/gigTodos', () => ({ useGigTodos: () => ({ tasks: [] }), reloadGigTodos: vi.fn() }));
vi.mock('@/app/components/tasks/useBandLists', () => ({ useBandLists: () => [[], () => {}] }));
vi.mock('@/lib/haptics', () => ({ haptic: { confirm: vi.fn(), tap: vi.fn(), selection: vi.fn() } }));
vi.mock('@/app/components/event/GigTodos', () => ({ GigTodos: () => null }));

import { BandTodosView } from '../BandTodosView';

const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const todo = (id: string, title: string, over = {}) => ({
  id, event_id: 'g1', title, is_completed: false, due_date: null, assignee_ids: [] as string[], required: false,
  event: { title: 'Rooftop Session', date: day(3), type: 'gig', status: 'confirmed', repeats: false, rule: null }, ...over,
});
const setDone = vi.fn(async (): Promise<Error | null> => null);
const onOpenEvent = vi.fn();
const show = (over: Partial<React.ComponentProps<typeof BandTodosView>> = {}, state = {}) => {
  h.state = { todos: [todo('t2', 'Book the van', { assignee_ids: ['marta'] }), todo('t1', 'Bring the in-ear mixer', { assignee_ids: ['me'], due_date: day(1) })], savedAt: null, failed: false, reload: vi.fn(async () => {}), setDone, ...state };
  render(
    <BandTodosView
      onBack={() => {}} bandId="b1" userId="me" canEdit askWho="Ask Leo M." onOpenEvent={onOpenEvent} onOpenLists={() => {}}
      people={[{ id: 'me', name: 'Leo M.' }, { id: 'marta', name: 'Marta C.' }] as never}
      targets={[{ id: 'g1', title: 'Rooftop Session', date: day(3) }] as never}
      {...over}
    />,
  );
};
const toasts: Array<{ message: string; type?: string; action?: { label: string; onClick: () => void } }> = [];
const onToast = (e: Event) => toasts.push((e as CustomEvent).detail);

beforeEach(() => { toasts.length = 0; setDone.mockClear(); setDone.mockResolvedValue(null); onOpenEvent.mockClear(); window.addEventListener(APP_TOAST_EVENT, onToast); });
afterEach(() => { cleanup(); window.removeEventListener(APP_TOAST_EVENT, onToast); });

describe('To-dos', () => {
  it('mine first, then the band’s: each says whose, by when and for which gig', () => {
    show();
    const mine = screen.getByRole('region', { name: 'Yours' });
    expect(within(mine).getByText('Bring the in-ear mixer')).toBeTruthy();
    expect(mine).toHaveTextContent('Due tomorrow');
    expect(mine).toHaveTextContent('Rooftop Session');
    const rest = screen.getByRole('region', { name: 'The rest of the band' });
    expect(rest).toHaveTextContent('Marta');
    expect(mine.compareDocumentPosition(rest) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('one tap does it, and Undo opens it again', async () => {
    show();
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: 'Bring the in-ear mixer' })); });
    expect(setDone).toHaveBeenLastCalledWith(expect.objectContaining({ id: 't1' }), true);
    expect(toasts[0].action?.label).toBe('Undo');
    await act(async () => { toasts[0].action?.onClick(); });
    expect(setDone).toHaveBeenLastCalledWith(expect.objectContaining({ id: 't1' }), false);
  });

  it('not saved: it says so, with Try again', async () => {
    setDone.mockResolvedValue(new Error('Not saved'));
    show();
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: 'Bring the in-ear mixer' })); });
    expect(toasts[toasts.length - 1]?.action?.label).toBe('Try again');
  });

  it('refused: no Try again, it could never work', async () => {
    setDone.mockResolvedValue(Object.assign(new Error('refused'), { code: '42501' }) as never);
    show();
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: 'Bring the in-ear mixer' })); });
    expect(toasts[toasts.length - 1]?.type).toBe('error');
    expect(toasts[toasts.length - 1]?.action).toBeUndefined();
    // Members tick too: never "Only band admins can do this".
    expect(JSON.stringify(toasts[toasts.length - 1])).not.toMatch(/Only band admins/);
  });

  it('a row opens the to-do: for what, who and by when; from there its gig, at that to-do', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /^Book the van\./ }));
    expect(onOpenEvent).not.toHaveBeenCalled();
    const page = screen.getByTestId('todo-pane');
    expect(page).toHaveTextContent('Marta');
    expect(page).toHaveTextContent('No date');
    fireEvent.click(within(page).getByRole('button', { name: /^For/ }));
    expect(onOpenEvent).toHaveBeenCalledWith('g1', day(3), 't2');
  });

  it('its page does it with the one tap too', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /^Bring the in-ear mixer\./ }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Mark as done' })); });
    expect(setDone).toHaveBeenLastCalledWith(expect.objectContaining({ id: 't1' }), true);
  });

  it('who and when are facts for a member, buttons for who writes the to-dos', () => {
    show({ canEdit: false });
    fireEvent.click(screen.getByRole('button', { name: /^Book the van\./ }));
    const page = screen.getByTestId('todo-pane');
    expect(within(page).queryByRole('button', { name: /^(Who|Due)/ })).toBeNull();
    expect(within(page).queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(within(page).getByRole('button', { name: /^For/ })).toBeTruthy();
  });

  it('a member ticks them, and reads who writes them; no button that refuses', () => {
    show({ canEdit: false });
    expect(screen.queryByRole('button', { name: 'Add to-do' })).toBeNull();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(screen.getByText(/Admins write the to-dos: ask Leo M\./)).toBeTruthy();
  });

  it('not loaded: it says so instead of "nothing to do"', () => {
    show({}, { todos: null, failed: true });
    expect(screen.getByText('Couldn’t load the to-dos')).toBeTruthy();
    expect(screen.queryByText('Nothing to do yet')).toBeNull();
  });

  it('a gig to add a to-do to: a long name gives way, its date never', async () => {
    Element.prototype.scrollIntoView = vi.fn(); // not in jsdom
    show({ targets: [{ id: 'g1', title: 'Hudson Valley Winter Wedding', date: '2099-01-06', kind: 'gig' }] as never });
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: /Add to-do/ })[0]); });
    const chip = screen.getByRole('button', { name: /Hudson Valley Winter Wedding · Tue, Jan 6/ });
    const date = within(chip).getByText(/Jan 6/);
    expect(date).toHaveClass('shrink-0');
    expect(date.closest('.truncate')).toBeNull();
    expect(within(chip).getByText('Hudson Valley Winter Wedding')).toHaveClass('truncate');
  });
});

describe('To-dos on the iPhone Duo as a laptop', () => {
  it('the first to-do is large on the Display, and its row stays the only one to tick', () => {
    laptop.on = true;
    show();
    laptop.on = false;
    expect(screen.getByTestId('first-todo')).toHaveTextContent('Bring the in-ear mixer');
    expect(screen.getByTestId('first-todo').getAttribute('aria-hidden')).toBe('true');
    expect(screen.getAllByRole('checkbox', { name: 'Bring the in-ear mixer' })).toHaveLength(1);
  });
  it('elsewhere there is no second copy of it', () => {
    show();
    expect(screen.queryByTestId('first-todo')).toBeNull();
  });
});

describe('To-dos on two columns', () => {
  it('my first one is already open beside the list, lit, and nothing is done by showing it', () => {
    wide.on = true;
    show();
    expect(screen.getByTestId('todo-pane')).toHaveTextContent('Bring the in-ear mixer');
    expect(document.querySelectorAll('[data-hub-row][aria-current="true"]')).toHaveLength(1);
    expect(setDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Book the van\./ }));
    expect(screen.getByTestId('todo-pane')).toHaveTextContent('Book the van');
    expect(document.querySelectorAll('[data-hub-row][aria-current="true"]')).toHaveLength(1);
    wide.on = false;
  });
});
