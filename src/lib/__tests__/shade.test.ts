/** Which notices leave the phone: a number on the icon with nothing to find is the worst case. */
import { describe, expect, it } from 'vitest';
import { noticeVerdict, type Shown } from '../shade';

const app: Shown = {
  bell: [{ id: 'new', read: false }, { id: 'read', read: true }, { id: 'opened', read: false, read_at: '2026-12-27T15:00:00Z' }, { id: 'kept', read: false, duplicate_ids: ['copy'] }],
  bellAt: 100,
  chats: [{ id: 'busy', unread: 2 }, { id: 'quiet', unread: 0 }],
  chatsAt: 200,
};
const says = (n: { notice?: string; chat?: string; since?: number }, a = app) => noticeVerdict({ id: 1, since: 50, ...n }, a);

describe('noticeVerdict', () => {
  it('a row of the bell: new stays, read or opened goes, whenever it came', () => {
    expect(says({ notice: 'new' })).toBe('stays');
    expect(says({ notice: 'copy' })).toBe('stays');
    expect(says({ notice: 'read', since: 999 })).toBe('goes');
    expect(says({ notice: 'opened', since: 999 })).toBe('goes');
  });
  it('a row that is not in the bell (deleted, withdrawn, a band one has left): goes, unless it came after the list was asked', () => {
    expect(says({ notice: 'gone' })).toBe('goes');
    expect(says({ notice: 'gone', since: 101 })).toBe('newer');
    expect(says({ notice: 'gone' }, { ...app, bellAt: 0 })).toBe('newer');
  });
  it('a message: with its chat', () => {
    expect(says({ chat: 'busy', since: 1 })).toBe('stays');
    expect(says({ chat: 'quiet' })).toBe('goes');
    expect(says({ chat: 'left the band' })).toBe('goes');
    expect(says({ chat: 'quiet', since: 201 })).toBe('newer');
    // Its row is never in the bell: the chat decides.
    expect(says({ chat: 'busy', notice: 'gone' })).toBe('stays');
  });
  it('about nothing the app counts: goes once both lists are read', () => {
    expect(says({})).toBe('goes');
    expect(says({ since: 101 })).toBe('stays');
    expect(says({}, { ...app, chatsAt: 0 })).toBe('stays');
  });
});
