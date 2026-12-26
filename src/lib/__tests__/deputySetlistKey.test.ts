// 337: the sub without the app reads the same as in it: "D +2", the played key and how far it is from the song's own.
import { describe, expect, it } from 'vitest';
import page from '../../deputy.ts?raw';
import { playedKey } from '../../deputy/playedKey';
import { DEPUTY_STRINGS, type DeputyLang } from '../../deputy/strings';
import { loadAllDictionaries } from '@/test/dictionaries';

const DICTIONARIES = await loadAllDictionaries();
const S = DEPUTY_STRINGS.en;

describe("the key on the sub's page", () => {
  it('the played key, and by how much only when the setlist moved it', () => {
    expect(playedKey({ key: 'D', own_key: 'C' }, S)).toEqual({ key: 'D', by: '+2', spoken: 'D, 2 semitones up from C' });
    expect(playedKey({ key: 'A', own_key: 'Bb' }, S)).toEqual({ key: 'A', by: '−1', spoken: 'A, 1 semitone down from B♭' });
    expect(playedKey({ key: 'Gm', own_key: 'A-' }, S)?.by).toBe('−2');
    expect(playedKey({ key: 'D', own_key: 'Am' }, S)).toEqual({ key: 'Bm', by: '+2', spoken: 'Bm, 2 semitones up from Am' });
    expect(playedKey({ key: 'Ebm' }, S)).toEqual({ key: 'E♭m' });
    expect(playedKey({ key: 'C', own_key: 'C' }, S)).toEqual({ key: 'C' });
    expect(playedKey({ key: null, own_key: 'C' }, S)).toBeNull();
  });

  it("says it in the app's own words, in every language", () => {
    const words = { keyUpOne: '{key}, 1 semitone up from {own}', keyDownOne: '{key}, 1 semitone down from {own}', keyUp: '{key}, {n} semitones up from {own}', keyDown: '{key}, {n} semitones down from {own}' } as const;
    for (const lang of Object.keys(DEPUTY_STRINGS) as DeputyLang[]) {
      for (const [key, en] of Object.entries(words) as [keyof typeof words, string][]) {
        expect(DEPUTY_STRINGS[lang][key], `${lang} ${key}`).toBe(lang === 'en' ? en : DICTIONARIES[lang][en]);
      }
    }
  });

  it('title, artist, then the key with the tempo: each on its line', () => {
    const list = page.slice(page.indexOf('function setlistCard'), page.indexOf('function notesCard'));
    expect(list.indexOf('song.title')).toBeLessThan(list.indexOf('song.artist)'));
    expect(list.indexOf('song.artist)')).toBeLessThan(list.indexOf('key.key'));
    expect(list).not.toContain('[song.artist, song.key');
  });
});
