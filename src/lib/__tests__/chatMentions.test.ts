import { describe, expect, it } from 'vitest';
import { mentionedUserIds } from '../chatMentions';

const people = [
  { id: 'ana', name: 'Ana' },
  { id: 'anam', name: 'Ana Maria' },
  { id: 'leo', name: 'Leo M.' },
  { id: 'me', name: 'Marco Rossi' },
];

describe('mentionedUserIds', () => {
  it('finds names the composer inserted', () => {
    expect(mentionedUserIds('@Leo M. can you bring the DI?', people)).toEqual(['leo']);
    expect(mentionedUserIds('ok @ana', people)).toEqual(['ana']);
  });

  it('prefers the longer name', () => {
    expect(mentionedUserIds('@Ana Maria see you at 8', people)).toEqual(['anam']);
    expect(mentionedUserIds('@Ana Maria and @Ana, both', people).sort()).toEqual(['ana', 'anam']);
  });

  it('tells both when two people share a name, whatever the order', () => {
    const two = [{ id: 'a', name: 'Member' }, { id: 'b', name: 'Member' }, { id: 'c', name: 'Dana Cole' }];
    expect(mentionedUserIds('@Member load-in at 6', two).sort()).toEqual(['a', 'b']);
    expect(mentionedUserIds('@Member load-in at 6', [...two].reverse()).sort()).toEqual(['a', 'b']);
    expect(mentionedUserIds('@Dana Cole hi', two)).toEqual(['c']);
  });

  it('needs the whole name and skips the sender', () => {
    expect(mentionedUserIds('@Anabel hi', people)).toEqual([]);
    expect(mentionedUserIds('@Marco Rossi note to self', people, 'me')).toEqual([]);
    expect(mentionedUserIds('no mentions here', people)).toEqual([]);
  });
});

// UX audit B-8: bold the names of the people in the chat, nothing more.
import { splitMentions } from '../chatMentions';
import { readersOf } from '@/lib/services/chats';
describe('splitMentions', () => {
  const names = ['Mike', 'José', 'Ana Maria', 'Ana'];
  const bold = (s: string) => splitMentions(s, names).filter((p) => p.mention).map((p) => p.text);
  it('the name only, not the next word', () => {
    expect(bold('@Mike can you bring the PA')).toEqual(['@Mike']);
  });
  it('accented names whole', () => {
    expect(bold('@José sound check at 6')).toEqual(['@José']);
  });
  it('the longer name wins, case aside, punctuation after', () => {
    expect(bold('Thanks @ana maria, and @Ana!')).toEqual(['@ana maria', '@Ana']);
  });
  it('not a name in this chat, or an email: plain text', () => {
    expect(bold('@Sam see mike@example.com')).toEqual([]);
    expect(splitMentions('@Mike hi', names).map((p) => p.text).join('')).toBe('@Mike hi');
  });
});

// UX audit B-6: "Read by" / "Delivered to" lists for one message.
describe('readersOf', () => {
  const p = (id: string, read: string | null, delivered: string | null, joined = '2026-11-01T00:00:00Z') =>
    ({ id, last_read_at: read ?? undefined, last_delivered_at: delivered ?? undefined, joined_at: joined });
  it('sorts each person by their marks; later joiners are left out', () => {
    const r = readersOf('2026-11-02T12:00:00Z', [
      p('a', '2026-11-02T12:05:00Z', null),
      p('b', null, '2026-11-02T12:01:00Z'),
      p('c', '2026-11-02T11:00:00Z', '2026-11-02T11:00:00Z'),
      p('d', null, null, '2026-11-03T00:00:00Z'),
    ]);
    expect(r.read.map((x) => x.id)).toEqual(['a']);
    expect(r.delivered.map((x) => x.id)).toEqual(['b']);
    expect(r.waiting.map((x) => x.id)).toEqual(['c']);
  });
});
