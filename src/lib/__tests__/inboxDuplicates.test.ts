/**
 * Owner's report (11-29): a notification deleted in the inbox came back after
 * a trip to Home and back. The inbox shows identical rows once (a re-sent
 * invite, "gig updated" twice for one gig), but Delete and Clear all only
 * removed the row it showed: the hidden copies stayed in the database and
 * the next open showed one of them.
 */
import { describe, it, expect } from 'vitest';
import appSource from '@/app/AuthenticatedApp.tsx?raw';
import dataSource from '@/app/hooks/useData.ts?raw';
import { isNew, needsYourAnswer } from '../inboxClear';
import { collapseInbox, rowIds, withInserted, withoutRows, type InboxRow } from '../inboxDuplicates';

const row = (id: string, over: Partial<InboxRow> = {}): InboxRow => ({
  id, type: 'event_updated', title: 'Gig updated', body: 'Rooftop Session · Sat', data: { event_id: 'e1' }, read: false, ...over,
});

/** The database: rows by id. Deleting is what removeNotifications sends. */
const db = (rows: InboxRow[]) => {
  const map = new Map(rows.map((r) => [r.id, r]));
  return {
    open: () => collapseInbox([...map.values()]),
    remove: (shown: InboxRow[], ids: string[]) => rowIds(shown, ids).forEach((id) => map.delete(id)),
    ids: () => [...map.keys()],
  };
};

describe('inbox duplicates', () => {
  it('shows identical rows once, carrying the hidden copies', () => {
    const shown = collapseInbox([row('a'), row('b'), row('c', { title: 'Other' })]);
    expect(shown.map((n) => n.id)).toEqual(['a', 'c']);
    expect(shown[0].duplicate_ids).toEqual(['b']);
  });

  it('delete: the hidden copy goes too, so reopening shows an empty inbox', () => {
    const d = db([row('a'), row('b')]);
    const shown = d.open();
    expect(shown).toHaveLength(1);
    d.remove(shown, [shown[0].id]);
    expect(d.ids()).toEqual([]);
    expect(d.open()).toEqual([]);
  });

  it('clear all: every hidden copy goes too', () => {
    const d = db([row('a'), row('b'), row('c', { type: 'event_invite', title: 'New gig', data: { event_id: 'e2' } }), row('d', { type: 'event_invite', title: 'New gig', data: { event_id: 'e2' } })]);
    const shown = d.open();
    expect(shown).toHaveLength(2);
    d.remove(shown, shown.map((n) => n.id));
    expect(d.open()).toEqual([]);
  });

  it('copies the service already folded (re-sent invites) go too', () => {
    const invite = row('a', { type: 'event_invite', duplicate_ids: ['b', 'c'] });
    expect(rowIds(collapseInbox([invite]), ['a']).sort()).toEqual(['a', 'b', 'c']);
  });

  it('an id of a hidden copy (a push action) stands for the whole group', () => {
    const shown = collapseInbox([row('a'), row('b')]);
    expect(rowIds(shown, ['b']).sort()).toEqual(['a', 'b']);
  });

  it('other notifications are left alone; unknown ids pass through', () => {
    const shown = collapseInbox([row('a'), row('b'), row('c', { title: 'Other' })]);
    expect(rowIds(shown, ['c'])).toEqual(['c']);
    expect(rowIds(shown, ['zz'])).toEqual(['zz']);
  });

  it('the shown item is unread while any copy is (the bell counts them)', () => {
    const [n] = collapseInbox([row('a', { read: true }), row('b', { read: false })]);
    expect(n.read).toBe(false);
  });

  it('chat rows stay out of the inbox', () => {
    expect(collapseInbox([row('a', { type: 'chat_message' })])).toEqual([]);
  });

  it('withoutRows drops the rows and their ids from the copies', () => {
    const list = [row('a', { type: 'event_invite', duplicate_ids: ['b'] }), row('c', { title: 'Other' })];
    expect(withoutRows(list, ['b']).map((n) => [n.id, n.duplicate_ids ?? []])).toEqual([['a', []], ['c', []]]);
    expect(withoutRows(list, ['a', 'b']).map((n) => n.id)).toEqual(['c']);
  });

  it('a re-sent invite arriving live is kept as a copy, not dropped', () => {
    const list = [row('a', { type: 'event_invite', read: true })];
    const next = withInserted(list, row('b', { type: 'event_invite' }));
    expect(next).toHaveLength(1);
    expect(next[0].duplicate_ids).toEqual(['b']);
    expect(next[0].read).toBe(false);
    expect(withInserted(next, row('b', { type: 'event_invite' }))).toBe(next); // same row twice: no change
    expect(withInserted(list, row('z', { title: 'Other' })).map((n) => n.id)).toEqual(['z', 'a']);
  });

  // Owner, Dec 22: opening takes a row off the number; an invite sent again is news.
  it('an invite sent again after the first was opened brings the number back, live and in the list', () => {
    const first = row('a', { type: 'event_invite', read_at: '2026-12-22T14:00:00Z' });
    const again = row('b', { type: 'event_invite' });
    for (const [n] of [withInserted([first], again), collapseInbox([again, first]), collapseInbox([first, again])]) {
      expect([isNew(n), needsYourAnswer(n)]).toEqual([true, true]);
    }
  });

  it('copies all opened: out of the number, still to answer; one answered, one not: still to answer', () => {
    const at = { type: 'event_invite', read_at: '2026-12-22T14:00:00Z' };
    const [open] = collapseInbox([row('a', at), row('b', at)]);
    expect([isNew(open), needsYourAnswer(open)]).toEqual([false, true]);
    const [half] = collapseInbox([row('a', { ...at, read: true }), row('b', at)]);
    expect([isNew(half), needsYourAnswer(half)]).toEqual([false, true]);
  });

  it('the app uses them everywhere a notification is shown, removed or marked read', () => {
    // One key, in one place: no inline copy of the old dedupe.
    expect(appSource).not.toMatch(/\$\{n\.type\}-\$\{n\.title\}-\$\{n\.body\}/);
    expect(appSource).toMatch(/const nonChatNotifs = collapseInbox\(/);
    // The badge counts what the inbox shows (W-11: admin-only notices left out for members).
    expect(appSource).toMatch(/return collapseInbox\(inboxNotifications\)/);
    // removeNotifications (Delete, Clear all, open actions, push actions) widens every id to its copies.
    expect(appSource).toMatch(/const removeNotifications = useCallback\(\(ids: string\[\]\) => \{\s*const unique = rowIds\(/);
    // Opening or answering one item does it for its copies too.
    expect(appSource).toMatch(/const markRows = useCallback\(\(ids: string\[\], how: Seen\) => \{\s*const unique = rowIds\(/);
    // The hook's live inserts keep re-sent invites as copies.
    expect(dataSource).toMatch(/setNotifications\(prev => withInserted\(prev, notification\)\)/);
  });
});

// b8 12-20 #279 (migrations 298, 301): a notice that replaces older ones
// (a second change to a gig within two minutes, a poll cancelled, more band
// files) takes their place in the list; the server deleted them.
describe('withInserted: replaced rows leave', () => {
  it('drops the rows named in data.replaces, as rows and as hidden copies', () => {
    const list = [row('a', { type: 'event_update', data: { event_id: 'e1' } }), row('b', { duplicate_ids: ['c'] })];
    const next = withInserted(list, row('n', { type: 'event_update', data: { event_id: 'e1', replaces: ['a', 'c'] } }));
    expect(next.map((n) => n.id)).toEqual(['n', 'b']);
    expect(next[1].duplicate_ids).toEqual([]);
  });

  it('ignores a replaces that is not a list of ids', () => {
    const list = [row('a')];
    expect(withInserted(list, row('n', { data: { replaces: 'a' } })).map((n) => n.id)).toEqual(['n', 'a']);
  });

  // Audit of #760, review round 2: night 1 of a residency put back on another day.
  it('a question about one night is not a copy of the residency invitation', () => {
    const residency = row('res', { type: 'event_invite', title: 'New residency: Harbor Nights', data: { residency: true, series_id: 's1', event_id: 'n1', event_ids: ['n1', 'n2'] } });
    const night = row('q', { type: 'event_invite', title: 'Back on, new date: Harbor Nights', data: { event_id: 'n1', back_on: true } });
    const live = collapseInbox(withInserted([residency], night));
    expect(live.map((n) => n.id)).toEqual(['q', 'res']);
    expect(rowIds(live, ['q'])).toEqual(['q']);
    // The same question again is still one row, and so is the invitation.
    expect(withInserted(live, { ...night, id: 'q2' })).toHaveLength(2);
    expect(withInserted(live, { ...residency, id: 'res2' })).toHaveLength(2);
  });
});
