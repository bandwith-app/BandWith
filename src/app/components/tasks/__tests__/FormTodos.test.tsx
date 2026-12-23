/** To-dos in New gig and New rehearsal: the gig page's block, saved with the form. Made-up band (New York). */
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const srv = vi.hoisted(() => ({ gone: [] as string[], toasts: [] as any[] }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({}) } }));
vi.mock('@/lib/haptics', () => ({ haptic: new Proxy({}, { get: () => vi.fn() }) }));
vi.mock('@/lib/appToast', () => ({ dismissAppToast: (id: string) => { srv.gone.push(id); }, showAppToast: (message: string, _type: string, action?: unknown) => { srv.toasts.push({ message, action }); return `t${srv.toasts.length}`; } }));
vi.mock('@/lib/services/taskTemplates', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/taskTemplates')>()),
  listTemplates: async () => ({ data: [{ id: 'club', name: 'Club gig', tasks: [{ id: '1', title: 'Pack the truck', dueOffset: -1, required: true, who: ['jonah'] }, { id: '2', title: 'Soundcheck' }] }], error: null }),
}));

import { FormTodos, useFormUndo } from '../FormTodos';
import type { FormTodo } from '@/lib/todos';

const people = [{ id: 'marta', name: 'Marta C.' }, { id: 'jonah', name: 'Jonah R.' }];
let now: FormTodo[] = [];
const Form: React.FC<{ first?: FormTodo[]; date?: string; quick?: string[]; sheet?: boolean }> = ({ first = [], date = '2099-06-20', quick, sheet = true }) => {
  const undo = useFormUndo();
  const [todos, set] = React.useState(first);
  const [text, setText] = React.useState('');
  now = todos;
  if (!sheet) return null;
  return <FormTodos undo={undo} todos={todos} onTodos={set} people={people} eventDate={date} bandId="b" text={text} onText={setText} quick={quick} />;
};
const show = async (props = {}) => {
  const r = render(<Form {...props} />);
  await act(async () => {});
  return r;
};
const write = (title: string) => {
  const field = screen.getByRole('textbox', { name: 'Add a to-do' });
  fireEvent.change(field, { target: { value: title } });
  fireEvent.keyDown(field, { key: 'Enter' });
};
beforeEach(() => { srv.toasts = []; srv.gone = []; });
afterEach(cleanup);

it('typed, given and dated without leaving the field; the day follows the form’s date', async () => {
  const { rerender } = await show();
  write('Rent PA');
  fireEvent.click(within(screen.getByRole('group', { name: 'Who' })).getByRole('button', { name: 'Marta C.' }));
  fireEvent.click(screen.getByRole('button', { name: 'The day before' }));
  expect(now).toMatchObject([{ title: 'Rent PA', who: ['marta'], offset: -1 }]);
  expect(screen.getByRole('list', { name: 'To-dos' }).textContent).toContain('Due Fri, Jun 19');
  rerender(<Form date="2099-06-27" />);
  expect(screen.getByRole('list', { name: 'To-dos' }).textContent).toContain('Due Fri, Jun 26');
});

it('a saved one keeps its date when the form moves the gig: the date is on the row, and no chip says “The day before” any more', async () => {
  const first = [{ key: 'pa', title: 'Rent PA', who: [], due: '2099-06-19' }];
  const { rerender } = await show({ first });
  fireEvent.click(screen.getByRole('button', { name: 'Who and when: Rent PA' }));
  expect(screen.getByRole('button', { name: 'The day before' }).getAttribute('aria-pressed')).toBe('true');
  rerender(<Form date="2099-06-27" />);
  expect(screen.getByRole('list', { name: 'To-dos' }).textContent).toContain('Due Fri, Jun 19');
  expect(screen.getByRole('button', { name: 'The day before' }).getAttribute('aria-pressed')).toBe('false');
  expect(now[0]).toMatchObject({ due: '2099-06-19' });
});

it('words changed in the row are in the form at every key', async () => {
  await show({ first: [{ key: 'pa', title: 'Rent PA', who: [] }] });
  fireEvent.click(screen.getByRole('button', { name: 'Who and when: Rent PA' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'To-do' }), { target: { value: 'Rent the PA' } });
  expect(now[0].title).toBe('Rent the PA');
});

it('taken out: Undo puts it back where it was', async () => {
  await show({ first: ['A', 'B', 'C'].map((title) => ({ key: title, title, who: [] })) });
  fireEvent.click(screen.getByRole('button', { name: 'Who and when: B' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove B' }));
  expect(now.map((x) => x.title)).toEqual(['A', 'C']);
  act(() => srv.toasts[0].action.onClick());
  expect(now.map((x) => x.title)).toEqual(['A', 'B', 'C']);
});

it('a list goes in whole, beside what is there, and Undo takes only it out', async () => {
  await show({ first: [{ key: 'a', title: 'Call Joe', who: [] }] });
  fireEvent.click(screen.getByRole('button', { name: 'Use a list' }));
  fireEvent.click(screen.getByRole('button', { name: /Club gig/ }));
  expect(now.slice(1)).toMatchObject([{ title: 'Pack the truck', who: ['jonah'], offset: -1, required: true }, { title: 'Soundcheck', who: [], offset: null }]);
  act(() => srv.toasts[0].action.onClick());
  expect(now.map((x) => x.title)).toEqual(['Call Joe']);
});

it('emptied letter by letter: the words it had, not its first letter', async () => {
  await show({ first: [{ key: 'pa', title: 'PA', who: [] }] });
  fireEvent.click(screen.getByRole('button', { name: 'Who and when: PA' }));
  const words = screen.getByRole('textbox', { name: 'To-do' });
  fireEvent.change(words, { target: { value: 'P' } });
  fireEvent.change(words, { target: { value: '' } });
  expect(now[0].title).toBe('PA');
  fireEvent.blur(words);
  expect((words as HTMLInputElement).value).toBe('PA');
});

it('a suggestion goes in like one typed: said, who and when under it, what is half typed stays', async () => {
  await show({ quick: ['Tune the drums'] });
  const field = screen.getByRole('textbox', { name: 'Add a to-do' }) as HTMLInputElement;
  fireEvent.change(field, { target: { value: 'Bring the' } });
  const chip = screen.getByRole('button', { name: 'Tune the drums' });
  fireEvent.click(chip, { detail: 1 }); // a finger: no keyboard comes up
  expect(document.activeElement).not.toBe(field);
  expect(now.map((x) => x.title)).toEqual(['Tune the drums']);
  expect(field.value).toBe('Bring the');
  expect(screen.getByRole('group', { name: 'Who' })).toBeTruthy();
  expect(screen.getAllByRole('status').some((x) => x.textContent?.includes('Tune the drums'))).toBe(true);
  fireEvent.click(chip, { detail: 0 }); // Enter on the chip
  expect(document.activeElement).toBe(field);
});

it('the sheet with the to-dos closed, the form still open: Undo is still there; it goes with the form', async () => {
  const first = [{ key: 'pa', title: 'Rent PA', who: [] }];
  const { rerender, unmount } = await show({ first });
  fireEvent.click(screen.getByRole('button', { name: 'Who and when: Rent PA' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove Rent PA' }));
  rerender(<Form first={first} sheet={false} />);
  expect(srv.gone).toEqual([]);
  act(() => srv.toasts[0].action.onClick());
  expect(now.map((x) => x.title)).toEqual(['Rent PA']);
  unmount();
  expect(srv.gone).toEqual(['t1']);
});
