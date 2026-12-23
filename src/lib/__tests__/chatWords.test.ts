// The word filter of the chat (312): the app and the server refuse the same
// words, and nothing a band may well write (App Store guideline 1.2).
import { describe, expect, it } from 'vitest';
import { BLOCKED_WORDS, hasBlockedWord } from '@/lib/chatWords';
import sql from '../../../supabase/migrations/312_report_block_words.sql?raw';
import cases from '../../../supabase/tests/chat_words.fixture.json';

describe('words that can’t be sent in a chat', () => {
  it('the app has the server’s list, word for word', () => {
    const body = sql.slice(sql.indexOf('FUNCTION public.bw_blocked_words()'));
    const list = body.slice(body.indexOf('ARRAY['), body.indexOf(']', body.indexOf('ARRAY[')));
    const server = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(server.length).toBeGreaterThan(50);
    expect([...BLOCKED_WORDS].sort()).toEqual([...server].sort());
  });
  it.each(cases.refused)('refuses %j', (text) => expect(hasBlockedWord(text)).toBe(true));
  it.each(cases.fine)('lets %j through', (text) => expect(hasBlockedWord(text)).toBe(false));
  it('nothing written, nothing refused', () => {
    expect(hasBlockedWord('')).toBe(false);
    expect(hasBlockedWord(null)).toBe(false);
  });
});
