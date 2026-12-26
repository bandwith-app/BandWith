/** A score comes from people: broken or crafted, it is read in one pass (CodeQL, Dec 25). */
import { describe, expect, it } from 'vitest';
import { putFor, tagsOf, without, withoutRoad } from '../tags';
import { partXml } from '../parts';
import { addPhraseBar, cutBars, dropPhraseBar } from '../../phrase';

describe('the elements of a score’s text', () => {
  it('by name, in order: with attributes, closed at once, or with others inside', () => {
    const xml = '<part-list/><part id="P1"><measure number="1"><note><rest/></note></measure><measure number="2"/></part>';
    expect(tagsOf(xml, 'part').map((x) => x.open)).toEqual(['<part id="P1">']);
    expect(tagsOf(xml, 'measure').map((x) => [x.open, x.inner])).toEqual([['<measure number="1">', '<note><rest/></note>'], ['<measure number="2"/>', '']]);
    for (const x of tagsOf(xml, 'measure', 'part-list')) expect(xml.slice(x.from, x.to)).toBe(x.text);
    expect(tagsOf('<barline ><note></note >', 'barline', 'note')).toEqual([]);
  });

  it('taken out or changed, the rest as it was', () => {
    expect(without('a<print/>b<print new-system="yes"><x/></print >c', 'print')).toBe('abc');
    expect(putFor('<a>1</a>-<a>2</a>', tagsOf('<a>1</a>-<a>2</a>', 'a'), (x, i) => `${i}${x.inner}`)).toBe('01-12');
    expect(withoutRoad('<direction><words>D.C. al Fine</words></direction><direction><dynamics><f/></dynamics></direction><direction><segno/></direction>')).toBe('<direction><dynamics><f/></dynamics></direction>');
  });
});

describe('a broken or crafted file', () => {
  /** Tags that never close, by the hundred thousand: the old patterns took minutes, or never ended. */
  const N = 100_000;
  const bar = (x: string) => `<score-partwise><part id="P1"><measure number="1">${x}</measure></part></score-partwise>`;
  const files: [string, string][] = [
    ['prints', '<print/>'.repeat(N) + '<print'],
    ['prints open', '<print'.repeat(N)],
    ['prints with a space', '<print '.repeat(N)],
    ['prints that close at once', '/><print'.repeat(N)],
    ['barlines', '<barline\t</barline>'.repeat(N) + '<barline\t'],
    ['barlines open', '<barline>'.repeat(N)],
    ['directions open', '<direction><words '.repeat(N)],
    ['sounds open', '<direction><sound '.repeat(N)],
    ['comments in comments', '<!'.repeat(N) + '<!---->' + '-- -->'.repeat(N)],
    ['attributes open', '<attributes>'.repeat(N)],
    ['one very long name', `<${'a'.repeat(N * 5)}`],
    ['one very long tag', `<print ${' '.repeat(N * 5)}`],
  ];
  it.each(files)('%s: read at once', (_, x) => {
    const ph = { xml: bar(x), bars: 2, name: 'x' };
    const at = performance.now();
    cutBars(ph.xml, 0, 1);
    cutBars('<part '.repeat(N) + x, 0, 1);
    cutBars('<part id="P1">' + '<measure>'.repeat(N) + '</part>', 0, 1);
    without(x, 'harmony', 'barline', 'print');
    withoutRoad(x);
    partXml(bar(x), 'P1');
    // A few milliseconds each; the room is for a busy machine, and minutes are what it stands against.
    expect(performance.now() - at).toBeLessThan(1500);
  });
  it('a phrase’s bars too', () => {
    const ph = { xml: bar('<note/>'.repeat(N)).replace('</measure>', '</measure><measure number="2"><note/></measure>'), bars: 2, name: 'x' };
    expect(tagsOf(dropPhraseBar(ph, 0)!.xml, 'measure')).toHaveLength(1);
    expect(tagsOf(addPhraseBar(ph, 0).xml, 'measure').map((m) => m.open)).toEqual(['<measure number="1">', '<measure number="2">', '<measure number="3">']);
  });
});
