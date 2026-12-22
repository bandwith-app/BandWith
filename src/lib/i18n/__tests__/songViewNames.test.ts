import { describe, expect, it } from 'vitest';

// The song page, Practice and Live show these side by side: two views can't have one name.
// (Merging #723 into #725 gave Chart and Score the same word in all five languages.)
describe('the names of a song’s views', () => {
  it.each(['de', 'es', 'fr', 'it', 'pt'])('%s: Lyrics, Chords, Chart and Score are four different words', async (locale) => {
    const mod = (await import(`../locales/${locale}.ts`)) as Record<string, unknown>;
    const dict = (mod.default ?? mod[locale]) as Record<string, string>;
    const names = ['Lyrics', 'Chords', 'Chart', 'Score'].map((k) => dict[k]);
    expect(names.every(Boolean)).toBe(true);
    expect(new Set(names).size).toBe(4);
    expect(dict['Score · {title}']).toBe(`${dict.Score} · {title}`);
  });
});
