import { describe, it, expect } from 'vitest';
import { buildSeed } from '../seed';

/**
 * 120 (block 4, H1): in the demo band the rehearsals have songs, notes and
 * tasks (before: "No songs" on both, notes on none, tasks on one only).
 * 189/190/191: the demo also shows a rehearsal for a gig, with its sub asked,
 * and the demo user's own Sub gigs list has a rehearsal they were asked to.
 */
describe('demo rehearsals', () => {
  const seed = buildSeed();
  const rehearsals = seed.events.filter((e) => e.event_type === 'rehearsal');
  const songsOf = (setlistId: string | null | undefined) => seed.setlist_songs.filter((r) => r.setlist_id === setlistId);

  it('every rehearsal has a setlist with songs, a note and tasks', () => {
    expect(rehearsals.length).toBeGreaterThanOrEqual(2);
    for (const r of rehearsals) {
      expect(songsOf(r.setlist_id).length, `${r.title}: songs`).toBeGreaterThanOrEqual(3);
      expect(seed.setlists.some((s) => s.id === r.setlist_id), `${r.title}: its setlist row`).toBe(true);
      expect(String(r.notes ?? '').trim(), `${r.title}: notes`).not.toBe('');
      expect(seed.rehearsal_tasks.filter((t) => t.event_id === r.id).length, `${r.title}: tasks`).toBeGreaterThanOrEqual(1);
    }
  });

  it('one rehearsal is for a gig, and the gig’s sub is asked to it', () => {
    const linked = rehearsals.find((r) => r.for_event_id);
    expect(linked).toBeTruthy();
    const gig = seed.events.find((e) => e.id === linked!.for_event_id);
    expect(gig?.event_type).toBe('gig');
    const bookedOnGig = seed.deputy_requests.filter((r) => r.event_id === gig!.id && r.status === 'available');
    expect(bookedOnGig.length).toBeGreaterThanOrEqual(1);
    const askedToRehearsal = seed.deputy_requests.filter((r) => r.event_id === linked!.id);
    expect(askedToRehearsal.map((r) => r.deputy_id)).toContain(bookedOnGig[0].deputy_id);
  });

  it('the demo user, as a sub, was asked to a rehearsal for a gig', () => {
    const r = seed.demo_deputy_gigs.find((g) => g.event_type === 'rehearsal');
    expect(r?.for_title).toBeTruthy();
    expect((r?.setlist ?? []).length).toBeGreaterThan(0);
  });
});
