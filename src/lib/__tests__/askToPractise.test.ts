import { describe, expect, it } from 'vitest';
import { fromNoteRow, isAsk, oneAskEach, toNoteRow, type RehearsalNote } from '@/lib/rehearsalNotes';
import { focusSuggestions, fromLastTime, leadNote, openCountBySong, toPractise } from '@/lib/toPractise';
import { notificationTarget } from '@/lib/notificationRouting';

const ask = (id: string, at: string, people: Array<[string, boolean]>, over: Partial<RehearsalNote> = {}): RehearsalNote => ({
  id, bandId: 'b', eventId: '', date: at.slice(0, 10), sessionId: null, songId: 's1', songTitle: 'Paper Boats', preset: null, section: null, body: 'Listen to the ending',
  scope: 'members', status: 'open', markedAtS: null, createdBy: 'admin', okBy: null, okAt: null, createdAt: at, assignees: people.map(([userId, done]) => ({ userId, practisedAt: done ? at : null })), ...over,
});

describe('a song asked for from its own page (370)', () => {
  it('goes out with no rehearsal and comes back as an ask; a rehearsal note keeps its own', () => {
    const row = toNoteRow(ask('a', '2026-12-30T10:00:00Z', [['me', false]]));
    expect(row.event_id).toBeNull();
    // How long ago it was asked, however late it is sent; a rehearsal note has no such time.
    const waited = toNoteRow(ask('w', new Date(Date.now() - 3600_000).toISOString(), [['me', false]])).asked_ago!;
    expect(waited).toBeGreaterThanOrEqual(3600);
    expect(waited).toBeLessThan(3660);
    expect('asked_ago' in toNoteRow(ask('r', '2026-12-30T10:00:00Z', [], { eventId: 'e' }))).toBe(false);
    const back = fromNoteRow({ ...row, created_by: 'admin', created_at: '2026-12-30T10:00:00Z', rehearsal_note_assignees: [{ user_id: 'me', practised_at: null }] });
    expect(back && isAsk(back)).toBe(true);
    // The song deleted: nothing to practice. A row with neither is no note.
    expect(fromNoteRow({ ...row, song_id: null, created_by: 'admin' })).toBeNull();
    expect(isAsk(ask('r', '2026-12-30T10:00:00Z', [], { eventId: 'e' }))).toBe(false);
  });

  it('is in my To practice until I mark it, and in nobody else’s', () => {
    const a = ask('a', '2026-12-30T10:00:00Z', [['me', false], ['sam', true]]);
    expect(toPractise([a], 'me').map((g) => g.title)).toEqual(['Paper Boats']);
    expect(toPractise([a], 'sam')).toEqual([]);
    expect(toPractise([a], 'lena')).toEqual([]);
  });

  it('asked again: only the newest counts for each person, the others keep their answer', () => {
    const was = ask('a', '2026-12-29T10:00:00Z', [['me', true], ['sam', true]]);
    const now = ask('b', '2026-12-30T10:00:00Z', [['me', false]]);
    const rehearsal = ask('r', '2026-12-28T10:00:00Z', [['me', false]], { eventId: 'e' });
    const left = oneAskEach([now, was, rehearsal]);
    expect(left.map((n) => [n.id, n.assignees.map((x) => x.userId)])).toEqual([['b', ['me']], ['a', ['sam']], ['r', ['me']]]);
    // Everybody again: the first one is gone.
    expect(oneAskEach([ask('c', '2026-12-31T10:00:00Z', [['me', false], ['sam', false]]), was]).map((n) => n.id)).toEqual(['c']);
  });

  it('what I keep for myself and what I was asked stay side by side, each the newest of its own (371)', () => {
    const asked = ask('a', '2026-12-29T10:00:00Z', [['me', false], ['sam', false]]);
    const mine = ask('m', '2026-12-30T10:00:00Z', [['me', false]], { createdBy: 'me', onlyMe: true });
    const mineBefore = ask('m0', '2026-12-28T10:00:00Z', [['me', false]], { createdBy: 'me', onlyMe: true });
    expect(oneAskEach([mine, asked, mineBefore]).map((n) => [n.id, n.assignees.length])).toEqual([['m', 1], ['a', 2]]);
    const { notes } = toPractise([mine, asked], 'me')[0];
    expect(notes.map((n) => n.id)).toEqual(['m', 'a']);
    // What an admin asks is what the song says on Home and in To practice, never hidden by mine.
    expect([leadNote(notes).id, leadNote([mine]).id]).toEqual(['a', 'm']);
  });

  it('is written as mine alone, or with the ideas it answers; read back with whose idea it was (371)', () => {
    expect(toNoteRow(ask('m', '2026-12-30T10:00:00Z', [['me', false]], { onlyMe: true }))).toMatchObject({ only_me: true });
    expect(toNoteRow(ask('a', '2026-12-30T10:00:00Z', [['me', false]], { ideas: ['g1'] }))).toMatchObject({ ideas: ['g1'] });
    const plain = toNoteRow(ask('p', '2026-12-30T10:00:00Z', [['me', false]]));
    expect('only_me' in plain || 'ideas' in plain).toBe(false);
    const row = { ...plain, created_by: 'admin', created_at: '2026-12-30T10:00:00Z' };
    expect(fromNoteRow({ ...row, only_me: true })?.onlyMe).toBe(true);
    expect(fromNoteRow({ ...row, only_me: false, idea_by: ['sam'] })).toMatchObject({ ideaBy: ['sam'] });
    expect(fromNoteRow({ ...row, only_me: false, idea_by: null })).not.toHaveProperty('ideaBy');
  });

  it('is no rehearsal’s note: not "From last time", not a badge in Live, not a focus song', () => {
    const a = ask('a', '2026-12-30T10:00:00Z', [['me', false]]);
    expect(fromLastTime([a], ['s1'], '2027-01-07')).toEqual([]);
    expect(openCountBySong([a])).toEqual({});
    expect(focusSuggestions([a])).toEqual([]);
  });

  it('its notice opens the song with what was asked, from the inbox and from a push (all strings)', () => {
    for (const practise of [true, 'true'])
      expect(notificationTarget('song_updated', { kind: 'summary', song_id: 's1', practise })).toEqual({ screen: 'repertoire', focus: { kind: 'song', id: 's1', practise: true } });
  });
});
