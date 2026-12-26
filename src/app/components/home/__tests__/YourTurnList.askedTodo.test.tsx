import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { YourTurnList, type YourTurnHandlers } from '../YourTurnList';
import type { TurnItem } from '@/lib/yourTurn';
import { askSpot, clearSpot } from '@/lib/spotlight';
import { notificationTarget } from '@/lib/notificationRouting';

// 12-26: three requests come first, and the to-dos a notification is about were behind "2 more".
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => {};
const handlers = {} as YourTurnHandlers;
const ask = (n: number): TurnItem => ({ kind: 'quote', id: `q${n}`, quoteId: `q${n}`, title: `Wedding ${n}`, client: '', turn: { group: 'turn', state: 'question', step: 'reply' }, date: null, sentAt: null, owed: null, sortKey: String(n) } as unknown as TurnItem);
const todo = (id: string, title: string, ids = [id]): TurnItem => ({
  kind: 'todo', id: `todo-${id}`, event: { id: `e-${id}`, title: 'Rooftop Session', date: '2099-01-15', type: 'gig' }, count: ids.length, ids, first: { id, title, due: null }, late: null, sortKey: id,
});
const items = [ask(1), ask(2), ask(3), todo('t1', 'Bring the spare snare'), todo('t2', 'Print the horn charts'), todo('t3', 'Pack the lights')];
const list = (all = items) => <YourTurnList items={all} isAdmin handlers={handlers} limit={3} strong />;
const lit = () => [...document.querySelectorAll<HTMLElement>('[data-spotlight]')].map((e) => e.textContent);
const focus = notificationTarget('task_assigned', { task_id: 't1', task_ids: ['t1', 't2'], count: 2 })!.focus!;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { act(() => clearSpot()); cleanup(); vi.useRealTimers(); });

describe('Your turn, opened by a notification about to-dos', () => {
  it('nothing asked for: three rows and "3 more"', () => {
    render(list());
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('button', { name: '3 more' })).toBeTruthy();
  });

  it('the to-dos it is about are shown, both lit, and no other', () => {
    render(list());
    act(() => askSpot(focus));
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.queryByRole('button', { name: '3 more' })).toBeNull();
    expect(lit()).toHaveLength(2);
    expect(lit().join()).toMatch(/Bring the spare snare.*Print the horn charts/);
  });

  it('the list comes after the tap, however late: they are shown all the same', () => {
    const { rerender } = render(list(items.slice(0, 3)));
    act(() => askSpot(focus));
    act(() => { vi.advanceTimersByTime(15_000); });
    rerender(list());
    expect(screen.getByText('Bring the spare snare')).toBeTruthy();
    expect(screen.getByText('Print the horn charts')).toBeTruthy();
  });

  it('one of several on the same gig: its row is the one', () => {
    render(list([ask(1), ask(2), ask(3), todo('t9', 'Load the van', ['t9', 't2'])]));
    act(() => askSpot(focus));
    act(() => { vi.advanceTimersByTime(500); });
    expect(lit()).toHaveLength(1);
  });

  it('a push that says only "to-dos": all of them are shown', () => {
    render(list());
    act(() => askSpot({ kind: 'todo' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
  });

  it('a to-do asked for on a gig’s own page leaves Home as it is', () => {
    render(list());
    act(() => askSpot({ kind: 'todo', id: 't1' }, { scope: 'e-t1' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });
});
