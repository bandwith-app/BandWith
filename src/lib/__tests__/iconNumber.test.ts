/**
 * The app's number on the icon, on the rows the server's is checked on
 * (supabase/tests/icon_number.pglite.mjs reads the same file).
 */
import { describe, expect, it } from 'vitest';
import fixture from '../../../supabase/tests/icon_number.fixture.json';
import { iconNumber } from '../iconNumber';
import { collapseInbox } from '../inboxDuplicates';
import { isNew } from '../inboxClear';
import { shownToReader, strictAdminOf } from '../notificationRouting';
import { foldInvites, type Notification } from '../services/notifications';

/** The bands they are in: the one they left is not in the list. */
const isAdmin = strictAdminOf([{ id: '$ADMIN', user_role: 'admin' }, { id: '$MEMBER', user_role: 'member' }], true);

describe('the number on the app icon', () => {
  it.each(fixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const rows = c.notices.map((n, i) => ({ read: false, ...n, id: `n${i}`, band_id: n.band })) as unknown as Notification[];
    const bell = collapseInbox(foldInvites(rows).filter((n) => shownToReader(n, isAdmin as (id?: string) => boolean))).map((n) => ({ read: !isNew(n) }));
    expect(iconNumber(bell, c.chats.reduce((sum, n) => sum + n, 0))).toBe(c.number);
  });
});
