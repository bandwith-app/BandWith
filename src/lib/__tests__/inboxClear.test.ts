/**
 * 12-20 #229: "Clear all" in the inbox removed unanswered gig invitations and
 * polls too. It now keeps what still waits for my answer.
 */
import { describe, it, expect } from 'vitest';
import { needsYourAnswer, clearAllSplit } from '../inboxClear';

const n = (id: string, type: string, read = false, data: Record<string, unknown> = {}) => ({ id, type, read, data });

describe('what still needs my answer (#229)', () => {
  it('an unread gig invitation, poll or proposal', () => {
    expect(needsYourAnswer(n('a', 'event_invite'))).toBe(true);
    expect(needsYourAnswer(n('b', 'rehearsal_poll'))).toBe(true);
    expect(needsYourAnswer(n('c', 'rehearsal_proposal'))).toBe(true);
  });

  it('anything unread that asks for an RSVP', () => {
    expect(needsYourAnswer(n('d', 'event_update', false, { requires_rsvp: true }))).toBe(true);
  });

  it('answered (read) ones, and news, do not', () => {
    expect(needsYourAnswer(n('e', 'event_invite', true))).toBe(false);
    expect(needsYourAnswer(n('f', 'rehearsal_poll', true))).toBe(false);
    expect(needsYourAnswer(n('g', 'event_update'))).toBe(false);
    expect(needsYourAnswer(n('h', 'chat_message'))).toBe(false);
    expect(needsYourAnswer(n('i', 'event_update', false, { requires_rsvp: false }))).toBe(false);
  });

  it('Clear all removes the rest and keeps those', () => {
    const list = [n('1', 'event_update'), n('2', 'event_invite'), n('3', 'chat_message', true), n('4', 'rehearsal_poll'), n('5', 'event_invite', true)];
    const { clear, keep } = clearAllSplit(list);
    expect(clear).toEqual(['1', '3', '5']);
    expect(keep.map((x) => x.id)).toEqual(['2', '4']);
  });
});
