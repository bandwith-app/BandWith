import { describe, it, expect } from 'vitest';
import { splitHidden, toPractise } from '../toPractise';
import { applyHidden, addOp, type NoteOp } from '../rehearsalNotesOutbox';
import type { RehearsalNote } from '../rehearsalNotes';

const ME = 'me';
let seq = 0;
const note = (over: Partial<RehearsalNote> = {}): RehearsalNote => ({
  id: `h${++seq}`,
  bandId: 'b',
  eventId: 'e',
  date: '2026-11-12',
  sessionId: null,
  songId: 's1',
  songTitle: 'Superstition',
  preset: 'review',
  section: null,
  body: null,
  scope: 'band',
  status: 'open',
  markedAtS: null,
  createdBy: 'other',
  okBy: null,
  okAt: null,
  createdAt: '2026-11-12T20:00:00.000Z',
  assignees: [],
  ...over,
});

describe('To practice: hide from Home (live v2 Q4)', () => {
  const a1 = note({ date: '2026-11-12' });
  const a2 = note({ date: '2026-11-05' });
  const b1 = note({ songId: 's2', songTitle: 'Paper Boats', date: '2026-11-19' });

  it('a hidden song leaves Home and is listed under Hidden, with its notes', () => {
    const groups = toPractise([a1, a2, b1], ME);
    const { home, hidden } = splitHidden(groups, new Set([a1.id, a2.id]));
    expect(home.map((g) => g.title)).toEqual(['Paper Boats']);
    expect(hidden.map((g) => g.title)).toEqual(['Superstition']);
    expect(hidden[0].notes.map((n) => n.id)).toEqual([a1.id, a2.id]);
  });

  it('a new note on a hidden song brings the song back to Home with only that note', () => {
    const later = note({ date: '2026-11-26' });
    const { home, hidden } = splitHidden(toPractise([a1, a2, b1, later], ME), new Set([a1.id, a2.id]));
    expect(home.map((g) => g.title)).toEqual(['Superstition', 'Paper Boats']);
    expect(home[0].notes.map((n) => n.id)).toEqual([later.id]);
    expect(home[0].lastDate).toBe('2026-11-26');
    expect(hidden[0].notes).toHaveLength(2);
    expect(hidden[0].lastDate).toBe('2026-11-12');
  });

  it('nothing hidden: every song is on Home', () => {
    const { home, hidden } = splitHidden(toPractise([a1, b1], ME), new Set());
    expect(home).toHaveLength(2);
    expect(hidden).toHaveLength(0);
  });
});

describe('the outbox carries hides (offline, per person)', () => {
  it('a waiting hide or show changes what this device sees before it is sent', () => {
    let ops: NoteOp[] = [];
    ops = addOp(ops, { kind: 'hide', id: 'n1', userId: ME, value: true });
    expect([...applyHidden(new Set(), ops, ME)]).toEqual(['n1']);
    ops = addOp(ops, { kind: 'hide', id: 'n1', userId: ME, value: false });
    expect(ops).toHaveLength(1);
    expect([...applyHidden(new Set(['n1']), ops, ME)]).toEqual([]);
  });

  it("someone else's waiting hide on a shared device is not mine", () => {
    const ops: NoteOp[] = [{ kind: 'hide', id: 'n1', userId: 'other', value: true }];
    expect(applyHidden(new Set(), ops, ME).size).toBe(0);
  });

  it("a hide never replaces the note's own waiting change, and a delete of the note keeps it", () => {
    let ops: NoteOp[] = [{ kind: 'practised', id: 'n1', userId: ME, value: true }];
    ops = addOp(ops, { kind: 'hide', id: 'n1', userId: ME, value: true });
    expect(ops.map((o) => o.kind)).toEqual(['practised', 'hide']);
    ops = addOp(ops, { kind: 'delete', id: 'n1' });
    expect(ops.map((o) => o.kind)).toEqual(['hide', 'delete']);
  });
});
