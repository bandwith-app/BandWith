/**
 * Audit 12-15 C-17: an offline gig edit the server kept refusing was thrown
 * away with a toast ("Couldn't save 1 offline change") that named nothing.
 * Now it's kept in the "Not saved" list, by gig and fields, to do again.
 * Made-up New York area gigs.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { t } from '@/lib/i18n';
import { refusedEventChange, eventChangeText } from '../droppedEventChange';
import { keepRefused, readRefusedLiveOps } from '@/lib/liveOutbox';
import { refusedText } from '@/app/components/settings/RefusedLiveChanges';
import type { DroppedMutation } from '../syncQueue';

const dropped = (type: 'create_event' | 'update_event' | 'delete_event', payload: Record<string, unknown>): DroppedMutation => ({
  mutation: { id: 'm1', type, timestamp: 1, retryCount: 5, payload },
  error: 'permission denied',
  reason: 'max_retries',
});

beforeEach(() => localStorage.clear());

describe('a refused offline gig change, kept (C-17)', () => {
  it('names the gig from the loaded list and says what changed', () => {
    const op = refusedEventChange(dropped('update_event', { eventId: 'e1', updates: { start_time: '21:00', venue_name: 'The Loft' } }), t, (id) =>
      id === 'e1' ? 'Friday at The Loft' : undefined,
    );
    expect(op).toMatchObject({ kind: 'eventChange', action: 'update', eventId: 'e1', title: 'Friday at The Loft' });
    expect(eventChangeText(op, t)).toBe('Friday at The Loft · start time: 9 PM · venue: The Loft');
  });

  it('a new gig, a deleted one, and a lineup-only change', () => {
    expect(eventChangeText(refusedEventChange(dropped('create_event', { eventData: { title: 'Hoboken wedding', event_date: '2027-06-12' } }), t, () => undefined), t)).toBe(
      'New: Hoboken wedding · date: 2027-06-12',
    );
    expect(eventChangeText(refusedEventChange(dropped('delete_event', { eventId: 'e9' }), t, () => 'Brooklyn bar night'), t)).toBe('Deleting Brooklyn bar night');
    expect(
      eventChangeText(refusedEventChange(dropped('update_event', { eventId: 'e3', updates: {}, extrasOnly: true, extras: { members: [] } }), t, () => undefined), t),
    ).toBe('A gig or rehearsal · lineup, setlist or to-dos');
  });

  it('goes in the same "Not saved" list as Live, with its words to copy', () => {
    const op = refusedEventChange(dropped('update_event', { eventId: 'e1', updates: { title: 'Friday at The Loft', fee: 1200 } }), t, () => undefined);
    expect(keepRefused('u1', op, 'refused')).toBe(true);
    const [kept] = readRefusedLiveOps('u1');
    expect(kept.kind).toBe('eventChange');
    expect(refusedText(kept, t)).toBe('Friday at The Loft · title: Friday at The Loft · fee: 1200');
  });
});

describe('only gig and rehearsal changes go to "Not saved"', () => {
  it('an invite answer in the same queue is not an event change', async () => {
    const { isEventMutation } = await import('../droppedEventChange');
    expect(['create_event', 'update_event', 'delete_event'].every(isEventMutation)).toBe(true);
    expect(isEventMutation('rsvp')).toBe(false);
  });
});
