/**
 * To-dos on a gig's page, as people use them: one field, Enter, then a tap for who and one for
 * when. Made-up band (New York): Leo M. (me), Marta C., Jonah R.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const srv = vi.hoisted(() => ({ lists: [] as any[], made: [] as any[], toasts: [] as any[] }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({}) } }));
vi.mock('@/lib/haptics', () => ({ haptic: new Proxy({}, { get: () => vi.fn() }) }));
vi.mock('@/lib/appToast', () => ({ showAppToast: (message: string, _type: string, action?: unknown) => { srv.toasts.push({ message, action }); return ''; } }));
vi.mock('@/lib/services/taskTemplates', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/taskTemplates')>()),
  listTemplates: async () => ({ data: srv.lists, error: null }),
  createTemplate: async (_b: string, input: any) => { srv.made.push(input); return { data: { ...input, id: 'made' }, error: null }; },
}));

import { GigTodos } from '../GigTodos';
import { pastedTodos } from '../TodoEditor';
import { installKeyboardDismissOnTouch } from '@/lib/keyboardDismiss';
import type { GigTodos as Todos } from '@/lib/services/gigTodos';

const people = [{ id: 'marta', name: 'Marta C.' }, { id: 'leo', name: 'Leo M.' }, { id: 'jonah', name: 'Jonah R.' }];
const task = (id: string, title: string, over = {}) => ({ id, event_id: 'g', title, is_completed: false, due_date: null, assigned_to: null, assignee_ids: [] as string[], required: false, notes: null, ...over });
/** A page's to-dos without a server: what is asked is done at once. */
const useFake = (first: any[], log: any[]): Todos => {
  const [tasks, set] = React.useState<any[]>(first);
  return {
    tasks, loading: false, loaded: true, error: null, reload: async () => true,
    add: (list) => {
      const made = list.map((x) => task(`n${log.length}-${x.title}`, x.title, { assignee_ids: x.assigneeIds ?? [], required: !!x.required, due_date: x.dueOffset != null ? `offset ${x.dueOffset}` : null }));
      log.push(['add', list]);
      set((prev) => [...prev, ...made.map((m) => ({ ...m, due_date: null }))]);
      return made.map((m) => m.id);
    },
    change: (id, { due, ...rest }) => {
      log.push(['change', id, { ...rest, ...(due ? { due } : {}) }]);
      set((prev) => prev.map((x) => (x.id === id ? { ...x, ...rest, ...(due ? { due_date: 'date' in due ? due.date : { '-1': '2099-06-19', '0': '2099-06-20' }[String(due.offset)] ?? null } : {}) } : x)));
    },
    toggle: (id) => { log.push(['toggle', id]); set((prev) => prev.map((x) => (x.id === id ? { ...x, is_completed: !x.is_completed } : x))); },
    remove: (id) => { log.push(['remove', id]); set((prev) => prev.filter((x) => x.id !== id)); },
    removeNow: (ids) => { log.push(['removeNow', ids]); set((prev) => prev.filter((x) => !ids.includes(x.id))); },
    retry: (id) => log.push(['retry', id]),
    discard: (id) => { log.push(['discard', id]); set((prev) => prev.map((x) => (x.id === id ? { ...x, failed: undefined, discardable: false } : x))); },
  };
};
let log: any[] = [];
const Page: React.FC<{ first?: any[]; canEdit?: boolean; date?: string; known?: Partial<Todos>; repeats?: boolean }> = ({ first = [], canEdit = true, date = '2099-06-20', known, repeats }) => (
  <GigTodos repeats={repeats} todos={{ ...useFake(first, log), ...known }} people={people} event={{ eventId: 'g', bandId: 'b', date, title: 'Rooftop Session' }} meId="leo" canEdit={canEdit} />
);
const show = async (props = {}) => {
  const r = render(<Page {...props} />);
  await act(async () => {});
  return r;
};
const field = () => screen.getByRole('textbox', { name: 'Add a to-do' });
const write = (text: string) => {
  fireEvent.change(field(), { target: { value: text } });
  fireEvent.keyDown(field(), { key: 'Enter' });
};

beforeEach(() => {
  log = [];
  srv.lists = [{ id: 'club', band_id: 'b', name: 'Club gig', tasks: [{ id: '1', title: 'Pack the truck', dueOffset: -1, required: true, who: ['jonah', 'gone'] }, { id: '2', title: 'Soundcheck', dueOffset: 0 }] }];
  srv.made = [];
  srv.toasts = [];
  localStorage.clear();
});
afterEach(cleanup);

describe('writing one', () => {
  it('Enter saves it, says so, and the cursor stays for the next', async () => {
    await show();
    field().focus();
    write('Bring the PA');
    expect(log).toEqual([['add', [{ title: 'Bring the PA' }]]]);
    expect((field() as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(field());
    expect(screen.getByRole('status').textContent).toBe('“Bring the PA” added');
  });
  it('who and when are one tap each, right under it, me first', async () => {
    await show();
    write('Bring the PA');
    const who = screen.getByRole('group', { name: 'Who' });
    expect(within(who).getAllByRole('button').map((b) => b.textContent)).toEqual(['You', 'Marta', 'Jonah']);
    fireEvent.click(within(who).getByRole('button', { name: 'Jonah R.' }));
    fireEvent.click(screen.getByRole('button', { name: 'The day before' }));
    expect(log.slice(1)).toEqual([['change', 'n0-Bring the PA', { assignee_ids: ['jonah'] }], ['change', 'n0-Bring the PA', { due: { offset: -1 } }]]);
    expect(screen.getByRole('checkbox', { name: /Bring the PA/ }).textContent).toMatch(/Jonah R\. · Due Fri, Jun 19/);
    // The words, Required and Remove are behind the arrow.
    expect(screen.queryByRole('button', { name: 'Remove Bring the PA' })).toBeNull();
  });
  it('several lines pasted: one to-do each', async () => {
    await show();
    fireEvent.paste(field(), { clipboardData: { getData: () => '- Bring the PA\n2. Print setlists\n\n[ ] Book van' } });
    expect(log).toEqual([['add', [{ title: 'Bring the PA' }, { title: 'Print setlists' }, { title: 'Book van' }]]]);
    expect(pastedTodos('10 cables\n3 mic stands')).toEqual(['10 cables', '3 mic stands']);
  });
  it('half typed, then the page left: still there', async () => {
    const r = await show();
    fireEvent.change(field(), { target: { value: 'Bring the' } });
    r.unmount();
    await show();
    expect((field() as HTMLInputElement).value).toBe('Bring the');
  });
  it('days already gone are not offered', async () => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    const soon = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await show({ date: soon });
    write('Bring the PA');
    expect(within(screen.getByRole('group', { name: 'When' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['The day before', 'On the day', 'The day after', 'Pick a day']);
  });
});

describe('a row', () => {
  const open = () => fireEvent.click(screen.getByRole('button', { name: 'Who and when: Bring the PA' }));
  it('says who, when and Required; required ones first until done', async () => {
    await show({ first: [task('s', 'Soundcheck', { assignee_ids: ['marta', 'leo'] }), task('t', 'Pack the truck', { required: true, assignee_ids: ['jonah'] })] });
    const rows = screen.getAllByRole('checkbox');
    expect(rows[0].textContent).toContain('Required · Jonah R.');
    expect(rows[1].textContent).toContain('Marta C., You');
    fireEvent.click(rows[0]);
    expect(log).toEqual([['toggle', 't']]);
    expect(screen.getAllByRole('checkbox')[0].textContent).toContain('Soundcheck');
  });
  it('late says so in words', async () => {
    await show({ first: [task('p', 'Bring the PA', { due_date: '2020-06-11' })] });
    expect(screen.getByRole('checkbox').textContent).toContain('Was due Thu, Jun 11');
  });
  it('the words are saved on leaving the field, once', async () => {
    await show({ first: [task('p', 'Bring the PA')] });
    open();
    const words = screen.getByRole('textbox', { name: 'To-do' });
    fireEvent.change(words, { target: { value: 'Bring the big PA' } });
    expect(log).toEqual([]);
    fireEvent.blur(words);
    expect(log).toEqual([['change', 'p', { title: 'Bring the big PA' }]]);
  });
  it('emptied words come back: a to-do is taken out with Remove', async () => {
    await show({ first: [task('p', 'Bring the PA')] });
    open();
    const words = screen.getByRole('textbox', { name: 'To-do' }) as HTMLInputElement;
    fireEvent.change(words, { target: { value: ' ' } });
    fireEvent.blur(words);
    expect(log).toEqual([]);
    expect(words.value).toBe('Bring the PA');
  });
  it('Escape closes it and gives the arrow back the focus', async () => {
    await show({ first: [task('p', 'Bring the PA')] });
    open();
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'To-do' }), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Who' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Who and when: Bring the PA' }));
  });
  it('removed: the focus goes to the next one, or to the field', async () => {
    await show({ first: [task('p', 'Bring the PA'), task('s', 'Soundcheck')] });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Bring the PA' }));
    expect(log).toEqual([['remove', 'p']]);
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: /Soundcheck/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Who and when: Soundcheck' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Soundcheck' }));
    expect(document.activeElement).toBe(field());
  });
  it('not saved: why, and Try again, on the row', async () => {
    await show({ first: [task('p', 'Bring the PA', { failed: 'This event was cancelled meanwhile.' })] });
    expect(screen.getByRole('alert').textContent).toBe('This event was cancelled meanwhile.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again: Bring the PA' }));
    expect(log).toEqual([['retry', 'p']]);
  });
});

describe('the band’s lists', () => {
  it('one tap adds a list: Required, days and people come along, whoever left does not', async () => {
    await show();
    fireEvent.click(screen.getByRole('button', { name: /Club gig/ }));
    expect(log[0][1]).toEqual([
      { title: 'Pack the truck', dueOffset: -1, required: true, assigneeIds: ['jonah'] },
      { title: 'Soundcheck', dueOffset: 0, required: false, assigneeIds: [] },
    ]);
    expect(srv.toasts[0].message).toBe('2 to-dos added');
    act(() => srv.toasts[0].action.onClick());
    expect(log[1][0]).toBe('removeNow');
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
  });
  it('a second time: only what is missing', async () => {
    await show({ first: [task('p', 'pack the truck')] });
    fireEvent.click(screen.getByRole('button', { name: 'Use a list' }));
    fireEvent.click(screen.getByRole('button', { name: /Club gig/ }));
    expect(log[0][1].map((x: any) => x.title)).toEqual(['Soundcheck']);
  });
  it('a band with none is offered the ready-made ones', async () => {
    srv.lists = [];
    await show();
    expect(screen.getByRole('button', { name: /Wedding gig checklist/ })).toBeTruthy();
  });
  it('the gig’s to-dos become a list in one tap, days counted from the gig', async () => {
    await show({ first: [task('p', 'Bring the PA', { due_date: '2099-06-17', assignee_ids: ['jonah'] })] });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save as a list' })); });
    expect(srv.made[0]).toMatchObject({ name: 'Rooftop Session', tasks: [{ title: 'Bring the PA', dueOffset: -3, who: ['jonah'], required: false }] });
    expect(srv.toasts[0].message).toContain('Rooftop Session');
  });
});

it('a member ticks and reads; no field, no arrow, no lists', async () => {
  await show({ canEdit: false, first: [task('p', 'Bring the PA', { assignee_ids: ['leo'] })] });
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.queryAllByRole('button')).toEqual([]);
  fireEvent.click(screen.getByRole('checkbox', { name: /Bring the PA/ }));
  expect(log).toEqual([['toggle', 'p']]);
});

describe('review Dec 22', () => {
  // Two admins: the words copied when the row was opened were saved over the new ones.
  it('renamed by someone else with my row open: theirs shows, and closing saves nothing', async () => {
    const at = (title: string) => <GigTodos todos={{ ...idle, tasks: [task('pa', title)] as any }} people={people} event={{ eventId: 'g', bandId: 'b', date: '2099-06-20', title: 'R' }} meId="leo" canEdit />;
    const idle: Todos = { tasks: [], loading: false, loaded: true, error: null, reload: async () => true, add: () => [], change: (id, p) => { log.push(['change', id, p]); }, toggle: () => {}, remove: () => {}, removeNow: () => {}, retry: () => {}, discard: () => {} };
    const { rerender, unmount } = render(at('Rent PA'));
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Who and when: Rent PA' }));
    rerender(at('Rent PA and monitors'));
    const words = screen.getByRole('textbox', { name: 'To-do' }) as HTMLInputElement;
    expect(words.value).toBe('Rent PA and monitors');
    fireEvent.blur(words);
    // Typing: mine stays under my fingers, and is saved.
    fireEvent.change(words, { target: { value: 'Rent PA x2' } });
    rerender(at('Rent PA, monitors'));
    expect(words.value).toBe('Rent PA x2');
    fireEvent.blur(words);
    expect(log).toEqual([['change', 'pa', { title: 'Rent PA x2' }]]);
    // Typed and put back while theirs arrives: theirs stays.
    rerender(at('Rent PA x2'));
    fireEvent.change(words, { target: { value: 'Rent PA x23' } });
    fireEvent.change(words, { target: { value: 'Rent PA x2' } });
    rerender(at('Rent PA and lights'));
    fireEvent.blur(words);
    expect(words.value).toBe('Rent PA and lights');
    unmount();
    expect(log).toHaveLength(1);
  });

  // Seen on the iPhone: a tap on a name closed the keyboard, and the next to-do was typed into nothing.
  it('who and when tapped with the keyboard up: it stays up; anywhere else it closes', async () => {
    const hide = vi.fn();
    const stop = installKeyboardDismissOnTouch({ hide, platform: 'ios' });
    const tap = async (el: Element) => {
      el.dispatchEvent(new Event('touchstart', { bubbles: true }));
      el.dispatchEvent(new Event('touchend', { bubbles: true }));
      fireEvent.click(el, { detail: 1 });
      await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    };
    await show();
    field().focus();
    write('Bring the PA');
    await tap(screen.getByRole('button', { name: 'Marta C.' }));
    fireEvent.change(field(), { target: { value: 'Print setlists' } });
    await tap(screen.getByRole('button', { name: 'Add' }));
    expect(hide).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field());
    await tap(screen.getByRole('checkbox', { name: /Bring the PA/ }));
    expect(hide).toHaveBeenCalledTimes(1);
    stop();
  });

  // Seen on Android: inside the scroller but under the page's bar, Chrome's `nearest` moved nothing.
  it('added with the field under the page’s bar, or its head: it is brought clear of it; in the clear nothing moves', async () => {
    const moved = vi.fn();
    const was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = moved;
    const style = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, p) => Object.assign(Object.create(style(el, p)), { scrollMarginTop: '100px', scrollMarginBottom: '100px', overflowY: '' }));
    let top = 0;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top, bottom: top + 60 }) as DOMRect);
    await show();
    top = window.innerHeight - 120;
    write('Bring the PA');
    expect(moved).toHaveBeenLastCalledWith({ block: 'end' });
    top = 40;
    write('Print setlists');
    expect(moved).toHaveBeenLastCalledWith({ block: 'start' });
    moved.mockClear();
    top = 300;
    write('Pack cables');
    expect(moved).not.toHaveBeenCalled();
    Element.prototype.scrollIntoView = was;
    vi.restoreAllMocks();
  });

  it('a refused change can be let go, the focus stays on its row', async () => {
    await show({ first: [task('pa', 'Rent PA', { failed: 'You can’t', discardable: true }), task('n', 'New one', { failed: 'You can’t' })] });
    expect(screen.queryByRole('button', { name: 'Discard: New one' })).toBeNull();
    const go = screen.getByRole('button', { name: 'Discard: Rent PA' });
    go.focus();
    fireEvent.click(go);
    expect(log).toEqual([['discard', 'pa']]);
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: /Rent PA/ }));
  });

  it('their role came after the page: the half-typed one is there', async () => {
    localStorage.setItem('bw:form-draft:v1:todo:leo:g', JSON.stringify({ value: 'Bring the', savedAt: new Date().toISOString() }));
    const { rerender } = await show({ canEdit: false });
    rerender(<Page canEdit />);
    await act(async () => {});
    expect((field() as HTMLInputElement).value).toBe('Bring the');
  });

  it('lists only once what is there is known', async () => {
    await show({ known: { loaded: false, error: 'Could not load the to-dos.' } });
    expect(screen.queryByRole('group', { name: 'Or use a list' })).toBeNull();
  });

  it('Escape in the field closes who and when, the cursor stays', async () => {
    await show();
    field().focus();
    write('Bring the PA');
    expect(screen.getByRole('group', { name: 'Who' })).toBeTruthy();
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Who' })).toBeNull();
    expect(document.activeElement).toBe(field());
  });

  it('with the keyboard the focus never falls off the page; what adds is not said as a toggle', async () => {
    await show({ first: [task('pa', 'Rent PA', { due_date: '2099-06-02' }), task('x', 'Van', { failed: 'No' })] });
    const use = screen.getByRole('button', { name: 'Use a list' });
    expect(use.getAttribute('aria-pressed')).toBeNull();
    use.focus();
    fireEvent.click(use);
    expect(document.activeElement?.textContent).toContain('Club gig');
    fireEvent.click(screen.getByRole('button', { name: 'Who and when: Rent PA' }));
    const none = screen.getByRole('button', { name: 'No date' });
    none.focus();
    fireEvent.click(none);
    expect(screen.getByRole('group', { name: 'When' }).contains(document.activeElement)).toBe(true);
    const again = screen.getByRole('button', { name: 'Try again: Van' });
    again.focus();
    fireEvent.click(again);
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: /Van/ }));
  });

  it('a repeating rehearsal saved as a list: no days, they would be another date’s', async () => {
    await show({ first: [task('pa', 'Rent PA', { due_date: '2098-10-01' })], repeats: true });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save as a list' })); });
    expect(srv.made[0].tasks[0]).not.toHaveProperty('dueOffset');
  });
});
