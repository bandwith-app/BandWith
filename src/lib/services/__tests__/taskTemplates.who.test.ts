import { expect, it, vi } from 'vitest';
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
import { listFromTodos, listTodos, mergeList, normalizeTemplate, starterLists } from '../taskTemplates';

/** Who does it each time, in a to-do list. Made-up band (New York). */
it('kept in the list; on a gig, only whoever is still in the band', () => {
  const list = normalizeTemplate({ id: 'l', band_id: 'b', name: 'Club gig', tasks: [{ title: 'Pack the truck', who: ['jonah', 'gone', 7] }, { title: ' ' }, { title: 'Soundcheck', due_offset: 0, required: true }] });
  expect(list.tasks[0].who).toEqual(['jonah', 'gone']);
  expect(list.tasks[2]).not.toHaveProperty('who');
  expect(listTodos(list, [{ id: 'jonah' }])).toEqual([
    { title: 'Pack the truck', dueOffset: undefined, required: false, assigneeIds: ['jonah'] },
    { title: 'Soundcheck', dueOffset: 0, required: true, assigneeIds: [] },
  ]);
});

it('a gig’s to-dos as a list: days counted from the gig; no day, no offset', () => {
  const [a, b] = listFromTodos([{ title: 'A', due_date: '2099-06-13', required: true, assignee_ids: ['jonah'] }, { title: 'B', due_date: null, required: false, assignee_ids: [] }], '2099-06-20');
  expect(a).toMatchObject({ title: 'A', dueOffset: -7, required: true, who: ['jonah'] });
  expect(b).not.toHaveProperty('dueOffset');
  expect(b).not.toHaveProperty('who');
});

it('a band with no lists has the ready-made ones, never as rows of its own', () => {
  const lists = starterLists('b');
  expect(lists.length).toBeGreaterThan(2);
  expect(lists.every((l) => l.id.startsWith('starter-') && l.tasks.length > 0)).toBe(true);
});

/** Two admins on one list (review Dec 22, H2): an old draft was written over the newer list. */
const inList = (id: string, title: string, over = {}) => ({ id, title, required: false, ...over });
it('my changes on the list as it is now: theirs stay', () => {
  const base = { name: 'Wedding', description: '', category: 'other' as const, tasks: [inList('1', 'Suits'), inList('2', 'Van'), inList('3', 'Lights')] };
  const mine = { ...base, tasks: [inList('1', 'Suits (black)'), inList('3', 'Lights'), inList('4', 'Flowers')] };
  const theirs = { ...base, name: 'Wedding day', tasks: [inList('1', 'Suits', { who: ['leo'] }), inList('2', 'Van'), inList('3', 'Lights'), inList('5', 'Rings')] };
  const out = mergeList(base, mine, theirs);
  expect(out.name).toBe('Wedding day');
  expect(out.tasks.map((x) => x.title)).toEqual(['Suits (black)', 'Lights', 'Rings', 'Flowers']);
  expect(out.tasks[0].who).toEqual(['leo']);
});

it('taken out by one and changed by the other: it stays; my new order stays', () => {
  const base = { name: 'Club', description: '', category: 'other' as const, tasks: [inList('1', 'Van'), inList('2', 'PA'), inList('3', 'Mics')] };
  const names = (mine: typeof base.tasks, theirs: typeof base.tasks) => mergeList(base, { ...base, tasks: mine }, { ...base, tasks: theirs }).tasks.map((x) => x.title);
  const [van, pa, mics] = base.tasks;
  expect(names([pa, mics], [inList('1', 'Big van'), pa, mics])).toEqual(['Big van', 'PA', 'Mics']);
  expect(names([inList('1', 'Big van'), pa, mics], [pa])).toEqual(['PA', 'Big van']);
  expect(names([mics, van, pa], base.tasks)).toEqual(['Mics', 'Van', 'PA']);
});
