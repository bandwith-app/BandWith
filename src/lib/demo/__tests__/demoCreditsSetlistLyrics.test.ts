import { describe, it, expect } from 'vitest';
import { buildSeed } from '../seed';
import { parseLyrics, splitChords } from '../../lyrics';

/**
 * 12-14 follow-ups to the store capture: the made-up songs Paper Boats, Lantern
 * Street and Ferry Lights still said "The Demo Band" as their artist, and no
 * demo setlist held a song with lyrics, so Live and the setlist screens only
 * ever showed covers with an empty Lyrics & chords view. The demo feeds the
 * store screenshots, the Academy and the e2e suite.
 */
describe('demo data: credits and setlists with lyrics', () => {
  const seed = buildSeed();
  const songs = seed.songs as Record<string, unknown>[];
  const byId = new Map(songs.map((s) => [s.id, s]));

  it('no song is credited to "The Demo Band": each made-up song has its own made-up credit', () => {
    for (const s of songs) expect(s.artist, String(s.title)).not.toBe('The Demo Band');
    for (const title of ['Paper Boats', 'Lantern Street', 'Ferry Lights']) {
      const s = songs.find((x) => x.title === title)!;
      // A person ("Nora Whitfield") or a duo ("Marlowe & Pine"), like Harbor Lights' writer.
      expect(String(s.artist), title).toMatch(/^[A-Z][a-z]+ (?:& )?[A-Z][a-z]+$/);
    }
  });

  it('every demo setlist has at least one song with lyrics: sections and chords', () => {
    for (const list of seed.setlists as Record<string, unknown>[]) {
      const rows = (seed.setlist_songs as Record<string, unknown>[]).filter((r) => r.setlist_id === list.id);
      const withLyrics = rows.map((r) => byId.get(r.song_id)).filter((s) => s?.lyrics);
      expect(withLyrics.length, String(list.name)).toBeGreaterThan(0);
      for (const s of withLyrics) {
        const text = String(s!.lyrics);
        expect(text, String(s!.title)).toMatch(/^# Verse/m);
        expect(text, String(s!.title)).toMatch(/^# Chorus/m);
        expect(text, String(s!.title)).toMatch(/\[[A-G][#b]?m?\d?\]/);
      }
      // The list's own counters match its rows.
      expect(list.song_count, String(list.name)).toBe(rows.length);
      const total = rows.reduce((sum, r) => sum + Number(byId.get(r.song_id)?.duration_seconds ?? 0), 0);
      expect(list.total_duration_seconds, String(list.name)).toBe(total);
    }
  });

  it('Last Train to Bay Ridge closes both setlists and reads as sections with chords in the app parser', () => {
    const rowsOf = (setlistId: unknown) => (seed.setlist_songs as Record<string, unknown>[])
      .filter((r) => r.setlist_id === setlistId)
      .sort((a, b) => Number(a.set_number) - Number(b.set_number) || Number(a.position) - Number(b.position));
    for (const list of seed.setlists as Record<string, unknown>[]) {
      const rows = rowsOf(list.id);
      expect(byId.get(rows[rows.length - 1].song_id)?.title, String(list.name)).toBe('Last Train to Bay Ridge');
    }
    const song = songs.find((x) => x.title === 'Last Train to Bay Ridge')!;
    const sections = parseLyrics(String(song.lyrics));
    expect(sections.map((x) => x.name)).toEqual(['Verse 1', 'Chorus', 'Verse 2', 'Bridge', 'Chorus']);
    for (const section of sections) {
      for (const line of section.lines.filter((l) => l.trim())) {
        // Every sung line carries chords the Live chord row understands.
        const parts = splitChords(line);
        expect(parts, line).not.toBeNull();
        expect(parts!.some((p) => p.chord), line).toBe(true);
      }
    }
  });

  it('the setlists still open with the covers the Academy and e2e expect (new songs go last)', () => {
    const first = (setlistId: unknown) => (seed.setlist_songs as Record<string, unknown>[])
      .filter((r) => r.setlist_id === setlistId)
      .sort((a, b) => Number(a.set_number) - Number(b.set_number) || Number(a.position) - Number(b.position))
      .map((r) => byId.get(r.song_id)?.title);
    const [rooftop, wedding] = seed.setlists as Record<string, unknown>[];
    expect(first(rooftop.id).slice(0, 10)).toEqual(['Superstition', 'September', 'Valerie', 'Uptown Funk', 'Signed, Sealed, Delivered', "Ain't No Mountain High Enough", 'Get Lucky', 'Respect', 'Treasure', 'Le Freak']);
    expect(first(wedding.id)[0]).toBe('Signed, Sealed, Delivered');
  });
});
