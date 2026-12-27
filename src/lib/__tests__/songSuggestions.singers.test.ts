import { describe, expect, it } from 'vitest';
import { chartChangedSince, songChangedSince, wordsWithBandSingers } from '../songSuggestions';

const WAS = '# Verse\n{v2}[G]Last train out{/v2}\nWindows {bv}full of rain{/bv}\nHold my coat';
const SENT = WAS.replace('Hold my coat', 'Hold my old coat');

describe('the words suggested, sung by who sings them in the band now', () => {
  it('the band changed nothing: exactly as sent, a part on a few words of a changed line too', () => {
    expect(wordsWithBandSingers(WAS, WAS, SENT)).toBe(SENT);
    const partial = WAS.replace('Windows', 'Window');
    expect(wordsWithBandSingers(WAS, WAS, partial)).toBe(partial);
  });

  it('a line moved to another singer since: the band’s now, on the same words and on new ones', () => {
    const now = WAS.replace('{v2}', '{bv}').replace('{/v2}', '{/bv}');
    expect(wordsWithBandSingers(now, WAS, SENT)).toBe(now.replace('Hold my coat', 'Hold my old coat'));
    expect(wordsWithBandSingers(now, WAS, WAS.replace('train', 'bus'))).toBe(now.replace('train', 'bus'));
  });

  it('back to the lead since: no old singer returns', () => {
    const now = WAS.replace('{v2}', '').replace('{/v2}', '');
    expect(wordsWithBandSingers(now, WAS, SENT)).not.toContain('{v2}');
    expect(wordsWithBandSingers(now.replace('{bv}', '').replace('{/bv}', ''), WAS, SENT)).not.toMatch(/\{/);
  });

  it('one of two equal lines moved: that one only', () => {
    const two = '{v2}Home again{/v2}\nBy the river\n{v2}Home again{/v2}';
    const now = '{v2}Home again{/v2}\nBy the river\nHome again';
    expect(wordsWithBandSingers(now, two, two.replace('river', 'bridge'))).toBe(now.replace('river', 'bridge'));
  });

  it('a part marked since the suggestion left is kept', () => {
    expect(wordsWithBandSingers('{bv}One{/bv}\nTwo', 'One\nTwo', 'One\nTwo more')).toBe('{bv}One{/bv}\nTwo more');
  });
});

describe('the band’s chart changed since', () => {
  const chart = (b: string) => ({ v: 1, sections: [{ label: 'A', bars: [{ chords: ['G'] }, { chords: [b] }] }] });
  const s = { kind: 'chords', original: { lyrics: 'x', chord_chart: chart('D') }, proposed: { chord_chart: chart('Em') } } as never;
  it('said, whatever order the keys come in; not when only the words are suggested', () => {
    expect(songChangedSince(s, { lyrics: 'x', chord_chart: chart('C') })).toBe(true);
    expect(chartChangedSince(s, { chord_chart: { sections: chart('D').sections, v: 1 } })).toBe(false);
    // The band has it already.
    expect(chartChangedSince(s, { chord_chart: chart('Em') })).toBe(false);
    expect(songChangedSince({ kind: 'lyrics', original: { lyrics: 'x', chord_chart: chart('D') }, proposed: { lyrics: 'y' } } as never, { lyrics: 'x', chord_chart: chart('C') })).toBe(false);
  });
});
