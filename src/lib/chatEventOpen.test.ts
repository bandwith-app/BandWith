import { describe, expect, it } from 'vitest';
import { eventChatInList } from './chatEventOpen';

const chat = (type: string, eventId?: string, uuid: string | undefined = 'c1') => ({ type, eventId, uuid });

describe('eventChatInList', () => {
  it('finds the event’s own chat', () => {
    const gig = chat('event', 'e1', 'c2');
    expect(eventChatInList([chat('band'), chat('event', 'e2'), gig], 'e1')).toBe(gig);
  });
  it('never another event’s, another kind, or a row with no chat behind it', () => {
    expect(eventChatInList([chat('event', 'e2'), chat('direct', 'e1'), { type: 'event', eventId: 'e1' }], 'e1')).toBeUndefined();
  });
});
