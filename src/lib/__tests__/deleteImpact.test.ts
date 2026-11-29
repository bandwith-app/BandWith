import { describe, expect, it } from 'vitest';
import {
  gearDeleteText,
  gearUpcomingGigs,
  needsDeleteConfirm,
  setlistDeleteText,
  songDeleteText,
} from '../deleteImpact';

describe('deleteImpact', () => {
  it('says which setlists and upcoming gigs lose a song', () => {
    const text = songDeleteText({ setlists: ['Wedding set', 'Jazz night'], gigs: [{ title: 'Rossi wedding', date: '2026-12-05' }] }, true);
    expect(text).toContain('2 setlists: Wedding set and Jazz night');
    expect(text).toContain('Rossi wedding (Dec 5)');
    expect(text).toContain('recording and chart are deleted for good');
    expect(text).toMatch(/can’t be undone\.$/);
  });

  it('keeps it short when nothing uses the song, and is careful when offline', () => {
    expect(songDeleteText({ setlists: [], gigs: [] }, false)).toBe('This can’t be undone.');
    expect(songDeleteText(null, false)).toContain('every setlist');
    expect(songDeleteText({ setlists: ['A'], gigs: [] }, false)).toContain('the setlist A.');
  });

  it('names the gigs that lose a setlist (at most five)', () => {
    const gigs = Array.from({ length: 7 }, (_, i) => ({ title: `Gig ${i + 1}`, date: '2026-12-0' + (i + 1) }));
    const text = setlistDeleteText(gigs);
    expect(text).toContain('Gig 5 (Dec 5)');
    expect(text).not.toContain('Gig 6');
    expect(text).toContain('2 more');
    expect(setlistDeleteText([])).toBe('The songs stay in your library. This can’t be undone.');
  });

  // U2.5 (hub 11-29): undo by default, a confirm with the impact when an
  // upcoming gig is affected (or it can't be told, offline).
  it('asks first only when an upcoming gig is affected, or it is unknown', () => {
    expect(needsDeleteConfirm([])).toBe(false);
    expect(needsDeleteConfirm([{ title: 'Harbor Lights', date: '2026-12-05' }])).toBe(true);
    expect(needsDeleteConfirm(null)).toBe(true);
  });

  it('gear: the upcoming gigs of the kits it is in', () => {
    const links = [
      { kit_id: 'k1', inventory_id: 'amp', position: 0 },
      { kit_id: 'k2', inventory_id: 'amp', position: 0 },
      { kit_id: 'k3', inventory_id: 'mic', position: 0 },
    ];
    const uses = [
      { event_id: 'g1', kit_id: 'k1' },
      { event_id: 'g2', kit_id: 'k2' },
      { event_id: 'g1', kit_id: 'k2' },
      { event_id: 'g3', kit_id: 'k3' },
      { event_id: 'past', kit_id: 'k1' },
    ];
    const gigs = [
      { id: 'g1', title: 'Harbor Lights', date: '2026-12-05' },
      { id: 'g2', title: 'Hoboken wedding', date: '' },
      { id: 'g3', title: 'Brooklyn Bowl', date: '2026-12-12' },
    ];
    expect(gearUpcomingGigs('amp', links, uses, gigs)).toEqual([
      { title: 'Harbor Lights', date: '2026-12-05' },
      { title: 'Hoboken wedding', date: '' },
    ]);
    expect(gearUpcomingGigs('stand', links, uses, gigs)).toEqual([]);
    // Gigs not loaded (offline): unknown.
    expect(gearUpcomingGigs('amp', links, uses, null)).toBeNull();
  });

  it('gear: names the upcoming gigs that use it', () => {
    const text = gearDeleteText([{ title: 'Harbor Lights', date: '2026-12-05' }]);
    expect(text).toContain('Harbor Lights (Dec 5)');
    expect(text).toContain('every kit');
    expect(text).toMatch(/can't be undone\.$/);
    expect(gearDeleteText(null)).toBe("It leaves the gear list and every kit it's in. This can't be undone.");
  });
});
