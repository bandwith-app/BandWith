import { describe, expect, it } from 'vitest';
import { listTodoDrafts } from '../todos';

// A list used on a new quote kept its words and days only: who does it was lost,
// and Required too when the date was held on "Try again".
describe('a to-do list on a new quote', () => {
  it('keeps who does it, when and Required', () => {
    expect(listTodoDrafts([{ title: 'Send the rider', dueOffset: -7, required: true, who: ['u1', 'u2'] }])).toEqual([
      { title: 'Send the rider', dueOffset: -7, required: true, assigneeIds: ['u1', 'u2'] },
    ]);
  });
  it('is empty with no list', () => expect(listTodoDrafts(undefined)).toEqual([]));
});
