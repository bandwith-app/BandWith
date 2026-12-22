import { describe, it, expect } from 'vitest';
import { pollCarryOf } from '../RehearsalPollModal';

const task = (text: string, assignedTo: string[] = ['all']) => ({ id: text, text, type: 'bring' as const, assignedTo, completed: false });

describe('what the poll keeps for the rehearsal (104)', () => {
  it('the to-dos and the repeat with its end', () => {
    expect(
      pollCarryOf({ tasks: [task('Bring charts', ['u2']), task('Book the room'), task('  ')], recurrence: 'weekly', seriesEnd: { mode: 'after', times: 4 } }),
    ).toEqual({
      tasks: [
        { title: 'Bring charts', dueOffset: undefined, assignedTo: 'u2', assigneeIds: ['u2'], notes: null },
        { title: 'Book the room', dueOffset: undefined, assignedTo: null, notes: null },
      ],
      recurrence: 'weekly',
      seriesEnd: { mode: 'after', times: 4 },
    });
  });
  it('a to-do keeps everyone on it, Required and the day picked', () => {
    expect(pollCarryOf({ tasks: [{ ...task('Rent PA', ['u2', 'u3']), required: true, dueDate: '2099-06-01' }] })?.tasks).toEqual([
      { title: 'Rent PA', dueOffset: undefined, dueDate: '2099-06-01', assignedTo: 'u2', assigneeIds: ['u2', 'u3'], required: true, notes: null },
    ]);
  });
  it('nothing to keep: null', () => {
    expect(pollCarryOf(undefined)).toBeNull();
    expect(pollCarryOf({ title: 'Extra', recurrence: 'once' })).toBeNull();
  });
});
