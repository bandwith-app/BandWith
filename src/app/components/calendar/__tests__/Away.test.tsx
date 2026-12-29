/**
 * Walk C2 and C7: a day I can't make asks about each date I had said yes to on it and says who hears
 * what; a time away is two days to pick, and can be taken back.
 */
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ days: [] as string[], fail: false }));
vi.mock('@/lib/services/busyDays', async (orig) => {
  const real = await orig<typeof import('@/lib/services/busyDays')>();
  return {
    ...real,
    listBusyDays: vi.fn(async (from: string, to: string) => store.days.filter((d) => d >= from && d <= to).map((day) => ({ userId: 'me', day }))),
    setMyBusyDays: vi.fn(async (_u: string, days: string[], busy: boolean) => {
      if (store.fail) return { error: new Error('x') };
      store.days = busy ? [...store.days, ...days] : store.days.filter((d) => !days.includes(d));
      return { error: null };
    }),
    useMyBusyDays: () => ({ days: new Set(store.days), toggle: vi.fn() }),
  };
});
vi.mock('@/lib/dates', async (orig) => ({ ...(await orig<typeof import('@/lib/dates')>()), todayLocal: () => '2027-01-01' }));
vi.mock('@/app/components/ui/DatePicker', () => ({ DatePicker: ({ id, value, onChange }: { id: string; value: string; onChange: (d: string) => void }) => <input id={id} value={value} onChange={(e) => onChange(e.target.value)} /> }));

import { AwayHost, type AwayAsk } from '../Away';
import { giveAnswer, resetRowAnswers, undoAnswer } from '@/lib/rowAnswer';
import { flushDeletes } from '@/lib/deferredDelete';
import type { SaidYes } from '@/lib/dropOut';
import type { SaveToast } from '@/app/hooks/useSaveToast';

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
beforeEach(() => { store.days = []; store.fail = false; });
afterEach(async () => { cleanup(); await flushDeletes(); resetRowAnswers(); });

const row = (id: string, title: string, over: Partial<SaidYes> = {}): SaidYes => ({ id, kind: 'event', date: '2027-01-02', title, bandId: 'b1', bandName: 'Velvet Static', time: '20:00', ...over });
const setup = (ask: AwayAsk, rows: SaidYes[] = []) => {
  const h = { say: vi.fn<(t: SaveToast) => void>(), onNote: vi.fn(), send: vi.fn(async () => {}), yesOn: vi.fn((_d: readonly string[]) => rows) };
  const Page = () => {
    const [a, setA] = useState<AwayAsk | null>(ask);
    return <AwayHost ask={a} setAsk={setA} userId="me" yesOn={h.yesOn} onNo={(r) => giveAnswer(r.id, 'no', h.send)} onUndo={undoAnswer} onNote={h.onNote} isTold={() => true} say={h.say} />;
  };
  render(<Page />);
  return h;
};
const pick = (label: string, day: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: day } });

it('a marked day with two dates I said yes to: each is asked, with Undo and a note, and the words after say who hears what', async () => {
  const h = setup({ marked: ['2027-01-02'] }, [row('a', 'Hudson Valley Wedding'), row('b', 'Winter Ball', { bandName: 'Copper Line' })]);
  expect(await screen.findByText('Drop out too?')).toBeTruthy();
  expect(h.say).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Drop out: Hudson Valley Wedding' }));
  const first = document.querySelector<HTMLElement>('[data-drop-out="a"]')!;
  fireEvent.click(within(first).getByRole('button', { name: 'Add a note' }));
  expect(h.onNote).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
  // Taken back, then said again: nobody was told meanwhile.
  fireEvent.click(within(first).getByRole('button', { name: /^Undo/ }));
  expect(h.send).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Drop out: Hudson Valley Wedding' }));
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(h.say.mock.calls[0][0].message).toBe('Marked busy. The admins of Velvet Static will be told you can’t make Hudson Valley Wedding. You’re still on for Winter Ball.');
  expect(h.say.mock.calls[0][0].action).toBeUndefined();
});

it('a repeating rehearsal inside a time away: each date is skipped on its own, the others stay mine', async () => {
  const night = (d: string) => row(`e@${d}`, 'Weekly rehearsal', { date: d, time: '19:00', night: true });
  const h = setup({ marked: ['2027-01-05', '2027-01-12'] }, [night('2027-01-05'), night('2027-01-12')]);
  expect(await screen.findAllByText('Only this date: you’re in for the others.')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Skip the rehearsal on Jan 5: Weekly rehearsal' }));
  expect(within(document.querySelector<HTMLElement>('[data-drop-out="e@2027-01-05"]')!).getByText("You can't make Jan 5")).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(h.say.mock.calls[0][0].message).toBe('You’re away from Tue, Jan 5 to Tue, Jan 12. The admins of Velvet Static will be told you can’t make Weekly rehearsal on Tue, Jan 5. You’re still on for Weekly rehearsal on Tue, Jan 12.');
});

it('a marked day with nothing accepted asks nothing, and can be undone', async () => {
  store.days = ['2027-01-02'];
  const h = setup({ marked: ['2027-01-02'] });
  await waitFor(() => expect(h.say).toHaveBeenCalled());
  expect(screen.queryByText('Drop out too?')).toBeNull();
  await h.say.mock.calls[0][0].action!.onClick();
  expect(store.days).toEqual([]);
});

it('away from a day to another: only the days not marked yet are written, and Undo leaves the others', async () => {
  store.days = ['2027-01-11'];
  const h = setup({ away: '2027-01-10' });
  expect((screen.getByLabelText('First day') as HTMLInputElement).value).toBe('2027-01-10');
  expect(screen.getByRole('button', { name: 'Mark as away' })).toBeDisabled();
  pick('Last day', '2027-01-12');
  fireEvent.click(screen.getByRole('button', { name: 'Mark as away' }));
  await waitFor(() => expect(h.say).toHaveBeenCalled());
  expect(store.days.sort()).toEqual(['2027-01-10', '2027-01-11', '2027-01-12']);
  expect(h.yesOn).toHaveBeenCalledWith(['2027-01-10', '2027-01-11', '2027-01-12']);
  expect(h.say.mock.calls[0][0].message).toBe('You’re away from Sun, Jan 10 to Tue, Jan 12. No one is notified: your bands see it in “Who’s free”.');
  await h.say.mock.calls[0][0].action!.onClick();
  expect(store.days).toEqual(['2027-01-11']);
});

it('the wrong way round, or in the past: said, and nothing to press', () => {
  setup({ away: '2027-01-10' });
  pick('Last day', '2027-01-08');
  expect(screen.getByRole('alert').textContent).toBe('The last day is before the first.');
  pick('Last day', '');
  pick('First day', '2026-12-30');
  expect(screen.getByRole('alert').textContent).toBe('Pick days from today to a year from now.');
  expect(screen.getByRole('button', { name: 'Mark as away' })).toBeDisabled();
});

it('not saved: the sheet stays and says so; a stretch marked before can be removed', async () => {
  store.days = ['2027-02-01', '2027-02-02'];
  const h = setup({ away: '2027-01-10' });
  store.fail = true;
  pick('Last day', '2027-01-10');
  fireEvent.click(screen.getByRole('button', { name: 'Mark as away' }));
  expect((await screen.findByRole('alert')).textContent).toBe("Couldn't save. Try again.");
  expect(h.say).not.toHaveBeenCalled();
  store.fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Remove: Mon, Feb 1 – Tue, Feb 2' }));
  await waitFor(() => expect(store.days).toEqual([]));
});
