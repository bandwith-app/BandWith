/**
 * Review Dec 22: a list being written another time, and the Undo of a list's form. H2: an old draft
 * was put over the band's newer list, with no word. M5: the Undo of one list put its to-do into the
 * next one opened. Made-up band (New York).
 */
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const srv = vi.hoisted(() => ({ toasts: [] as any[], gone: [] as string[], lists: [] as any[], now: null as any, meanwhile: null as any, sent: [] as any[] }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: async () => ({ data: srv.now ? [srv.now] : [], error: null }) }),
      update: (row: any) => {
        srv.sent.push(row);
        const when: Record<string, unknown> = {};
        const q = {
          eq: (c: string, v: unknown) => { when[c] = v; return q; },
          select: async () => {
            const other = srv.meanwhile;
            srv.meanwhile = null;
            if (other) srv.now = other;
            const hit = !when.updated_at || when.updated_at === srv.now?.updated_at;
            return { data: hit ? [{ id: 'B', band_id: 'b', ...row }] : [], error: null };
          },
        };
        return q;
      },
    }),
  },
}));
vi.mock('@/lib/haptics', () => ({ haptic: new Proxy({}, { get: () => () => {} }) }));
vi.mock('@/lib/appToast', () => ({
  showAppToast: (message: string, _t: string, action: any) => { srv.toasts.push({ message, action }); return `t${srv.toasts.length}`; },
  dismissAppToast: (id?: string) => { if (id) srv.gone.push(id); },
}));
vi.mock('@/lib/services/taskTemplates', async (orig) => ({ ...(await orig<any>()), listTemplates: async () => ({ data: srv.lists, error: null }) }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as any;

import { TaskTemplatesView } from '../TaskTemplatesView';
import { handleBackFromStack } from '@/lib/backStack';

const list = (id: string, name: string, titles: string[]) => ({
  id, band_id: 'b', name, description: '', category: 'other', is_default: false, created_at: '', tasks: titles.map((title, i) => ({ id: id + i, title, required: false })),
});
const rows = () => screen.queryAllByRole('button', { name: /^Who and when/ }).map((b) => b.getAttribute('aria-label')!.replace('Who and when: ', ''));
const open = async (name: string) => {
  fireEvent.click((await screen.findByText(name)).closest('button')!);
  await screen.findByLabelText('List name');
};
const show = () => render(<TaskTemplatesView onBack={() => {}} bandId="b" userId="me" />);
const draftOf = (value: object) =>
  localStorage.setItem('bw:form-draft:v1:todo-list:me:b:B', JSON.stringify({ savedAt: new Date(Date.now() - 9 * 864e5).toISOString(), value }));

beforeEach(() => {
  localStorage.clear();
  Object.assign(srv, { toasts: [], gone: [], sent: [], now: null, meanwhile: null, lists: [list('A', 'Club gig', ['Van', 'PA']), list('B', 'Wedding', ['Suits', 'Rings'])] });
});
afterEach(cleanup);

const mine = { name: 'Wedding', description: '', category: 'other', typed: '', tasks: [{ id: 'B0', title: 'Suits (black)', required: false }], base: { name: 'Wedding', description: '', category: 'other', tasks: [{ id: 'B0', title: 'Suits', required: false }] } };

it('an old draft goes on the list as it is now, says so, and saves both', async () => {
  draftOf(mine);
  srv.now = srv.lists[1];
  show();
  await open('Wedding');
  expect(rows()).toEqual(['Suits (black)', 'Rings']);
  expect(screen.getByText(/^Continuing your draft from/)).toBeTruthy();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save changes' })); });
  expect(srv.sent[0].tasks.map((x: any) => x.title)).toEqual(['Suits (black)', 'Rings']);
});

it('Start over: the list as it is, and Undo brings the draft back', async () => {
  draftOf(mine);
  show();
  await open('Wedding');
  fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
  expect(rows()).toEqual(['Suits', 'Rings']);
  expect(screen.queryByText(/^Continuing your draft from/)).toBeNull();
  act(() => srv.toasts[srv.toasts.length - 1].action.onClick());
  expect(rows()).toEqual(['Suits (black)', 'Rings']);
});

it('Start over with a to-do still being typed, a space at its end: those words stay away', async () => {
  draftOf(mine);
  show();
  await open('Wedding');
  fireEvent.click(screen.getByRole('button', { name: 'Who and when: Suits (black)' }));
  const words = screen.getByRole('textbox', { name: 'To-do' });
  words.focus();
  fireEvent.change(words, { target: { value: 'Suits (navy) ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
  await act(async () => {});
  expect(rows()).toEqual(['Suits', 'Rings']);
});

it('another admin adds one while my form is open: my Save keeps it', async () => {
  show();
  await open('Wedding');
  srv.now = list('B', 'Wedding', ['Suits', 'Rings', 'Flowers']);
  fireEvent.change(screen.getByLabelText('List name'), { target: { value: 'Weddings' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save changes' })); });
  expect(srv.sent[0]).toMatchObject({ name: 'Weddings' });
  expect(srv.sent[0].tasks.map((x: any) => x.title)).toEqual(['Suits', 'Rings', 'Flowers']);
});

it('the Undo of a list’s form goes with the form', async () => {
  show();
  await open('Club gig');
  fireEvent.click(screen.getByRole('button', { name: 'Who and when: Van' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove Van' }));
  expect(srv.gone).toEqual([]);
  act(() => { handleBackFromStack(); });
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /discard/i }));
  await waitFor(() => expect(screen.queryByLabelText('List name')).toBeNull());
  expect(srv.gone).toEqual(['t1']);
});

it('saved by someone else between my read and my write: again, on theirs', async () => {
  show();
  await open('Wedding');
  srv.now = { ...list('B', 'Wedding', ['Suits', 'Rings']), updated_at: '1' };
  srv.meanwhile = { ...list('B', 'Wedding', ['Suits', 'Rings', 'Flowers']), updated_at: '2' };
  fireEvent.change(screen.getByLabelText('List name'), { target: { value: 'Weddings' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save changes' })); });
  expect(srv.sent).toHaveLength(2);
  expect(srv.sent[1].name).toBe('Weddings');
  expect(srv.sent[1].tasks.map((x: any) => x.title)).toEqual(['Suits', 'Rings', 'Flowers']);
});

it('with the keyboard, a day let go keeps the focus among the days', async () => {
  srv.lists = [{ ...list('B', 'Wedding', []), tasks: [{ id: 'B0', title: 'Suits', required: false, dueOffset: -10 }] }];
  show();
  await open('Wedding');
  fireEvent.click(screen.getByRole('button', { name: 'Who and when: Suits' }));
  const chip = screen.getByRole('button', { name: '10 days before' });
  chip.focus();
  fireEvent.click(chip);
  expect(screen.queryByRole('button', { name: '10 days before' })).toBeNull();
  expect(screen.getByRole('group', { name: 'When' }).contains(document.activeElement)).toBe(true);
});
