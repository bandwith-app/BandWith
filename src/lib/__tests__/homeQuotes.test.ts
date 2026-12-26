import { describe, expect, it } from 'vitest';
import { homeQuotes } from '../homeQuotes';

const q = (id: string, status: string, updated: string, created = '2026-11-01T10:00:00Z') => ({ id, status, created_at: created, updated_at: updated });

describe('homeQuotes', () => {
  it('a quote sent since Home was read is not a draft any more', () => {
    expect(homeQuotes([q('a', 'sent', '2026-11-16T10:00:05Z')], [q('a', 'draft', '2026-11-16T10:00:00Z')])[0].status).toBe('sent');
    expect(homeQuotes([q('a', 'sent', '2026-11-16T10:00:00Z')], [q('a', 'accepted', '2026-11-16T10:00:05Z')])[0].status).toBe('accepted');
  });
  it('the whole list, not the last five', () => {
    const all = Array.from({ length: 9 }, (_, i) => q(`q${i}`, 'draft', '2026-11-02T10:00:00Z'));
    expect(homeQuotes(all, all.slice(0, 5))).toHaveLength(9);
  });
  it('one made since the list was read is there; one deleted is not', () => {
    const got = homeQuotes([q('a', 'draft', '2026-11-02T10:00:00Z')], [q('new', 'draft', '2026-11-16T10:00:00Z', '2026-11-16T10:00:00Z'), q('gone', 'draft', '2026-11-02T10:00:00Z')]);
    expect(got.map((x) => x.id)).toEqual(['new', 'a']);
  });
  it('the list not read yet: what Home read', () => {
    expect(homeQuotes(null, [q('a', 'draft', '2026-11-02T10:00:00Z')])).toHaveLength(1);
    expect(homeQuotes(null, undefined)).toEqual([]);
  });
});
