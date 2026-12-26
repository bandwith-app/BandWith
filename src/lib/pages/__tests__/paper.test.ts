import { describe, expect, it } from 'vitest';
import { layOut } from '@/app/components/pages/PagesView';
import { draftOfPaper, firstPicked, pagesOf, pagesToKeep, toSend, withPages, withPicked } from '../draft';
import { follows, keyOf, missing, ownPages, paperFromRow, partName, pointIn, runOf, startOf, stripsOf, turnedPage, type Page, type Start } from '../paper';

const song = { lyrics: '[Verse]\nFerry lights on the water\nSlow down\n\n[Chorus]\nOh Staten Island\n\n[Verse]\nMorning again\n\n[Chorus]\nOh Staten Island' };
const run = runOf(song);
const pages: Page[] = [
  { id: 'a', n: 1, w: 100, h: 140 },
  { id: 'b', n: 2, w: 100, h: 140 },
];
const starts: Start[] = [
  { s: 'verse|0', p: 'a', y: 0.1 },
  { s: 'chorus|0', p: 'a', y: 0.8 },
  { s: 'verse|1', p: 'b', y: 0.3 },
];

describe('the parts of a song on its pages', () => {
  it('has the names Follow gives to its lines, and to its bars when there is a chart', () => {
    expect(run.kind).toBe('lines');
    expect(run.cells[0]).toEqual(['0:0', '0:1']);
    const bars = runOf({ ...song, chart: { sections: [{ label: 'A', bars: [{}, {}] }] } as never });
    expect(bars).toEqual({ kind: 'bars', names: ['A'], cells: [['0:0', '0:1']] });
  });
  it('a chorus written once is read there every time', () => {
    expect(missing(run, starts)).toEqual([]);
    expect(startOf(run, starts, 3)).toEqual(starts[1]);
    expect(follows(run, { pages, starts })).toBe(true);
    // Without it, both are still to show.
    expect(missing(run, starts.filter((s) => s.s !== 'chorus|0'))).toEqual([1, 3]);
    expect([keyOf(run, 3), partName(run, 3)]).toEqual(['chorus|1', { name: 'Chorus', n: 2 }]);
  });
  it('a second verse has its own place, and keeps it when a chart without numbers is added', () => {
    expect(missing(run, starts.filter((s) => s.s !== 'verse|1'))).toEqual([2]);
    const bars = [{}];
    const chart = runOf({ ...song, chart: { sections: [{ label: 'Verse', bars }, { label: 'Chorus', bars }, { label: 'Verse', bars }] } as never });
    expect([0, 1, 2].map((s) => keyOf(chart, s))).toEqual(['verse|0', 'chorus|0', 'verse|1']);
    expect([0, 1, 2].map((s) => keyOf(run, s))).toEqual(['verse|0', 'chorus|0', 'verse|1']);
    expect(partName(run, 2)).toEqual({ name: 'Verse 2', n: null });
  });
  it('a part goes on over the page until the next thing written', () => {
    expect(stripsOf(pages, starts, run, 1)).toEqual([
      { p: 0, from: 0.8, to: 1 },
      { p: 1, from: 0, to: 0.3 },
    ]);
    // Two fifths of it are on the first page.
    expect(pointIn(pages, stripsOf(pages, starts, run, 1), 0.2)).toEqual({ p: 0, y: expect.closeTo(0.9, 5) });
    expect(pointIn(pages, stripsOf(pages, starts, run, 1), 0.7)).toEqual({ p: 1, y: expect.closeTo(0.15, 5) });
  });
  it('what starts at the top of a page ends the part before with its own page', () => {
    expect(stripsOf(pages, starts.map((x) => (x.p === 'b' ? { ...x, y: 0.02 } : x)), run, 1)).toEqual([{ p: 0, from: 0.8, to: 1 }]);
  });
  it('a turned page keeps its margins where they are on the paper', () => {
    const p = turnedPage({ id: 'a', n: 1, w: 100, h: 200, box: [0.1, 0.2, 0.5, 0.6] });
    expect(p).toMatchObject({ turn: 1, w: 200, h: 100 });
    expect(p.box!.map((x) => Math.round(x * 100) / 100)).toEqual([0.2, 0.1, 0.6, 0.5]);
    expect(p.id).not.toBe('a');
    expect(turnedPage(turnedPage(turnedPage(p))).turn).toBeUndefined();
  });
  it('whiter paper stays with its page: read back from the row, and turned', () => {
    const [p] = paperFromRow({ song_id: 's', band_id: 'b', chart_ref: 'c', pages: [{ id: 'a', n: 1, w: 100, h: 140, white: true }] }).pages!;
    expect(p.white).toBe(true);
    expect(turnedPage(p).white).toBe(true);
    expect(paperFromRow({ song_id: 's', band_id: 'b', chart_ref: 'c', pages: [{ id: 'a', n: 1, w: 100, h: 140, white: 'x' }] }).pages![0].white).toBeUndefined();
  });
  it('what can’t be read in a row is left out, never thrown', () => {
    const p = paperFromRow({ song_id: 's', band_id: 'b', chart_ref: 'r', files: null, pages: [{ id: 'x' }, null, 3], starts: [{ s: 'a|0', p: 'x', y: 4 }], updated_at: 't' });
    expect(p).toMatchObject({ files: [], pages: null, starts: [] });
  });
});

describe('what is laid over the pages', () => {
  it('lights the whole part, and a part that fits holds the page still while it plays', () => {
    const laid = layOut(pages, starts, run, 300, 700);
    expect(laid[0].strips.map((x) => x.s)).toEqual([0, 1, 3]);
    expect(laid[1].strips.map((x) => x.s)).toEqual([1, 2, 3]);
    const verse = laid[0].places.filter((x) => x.s === 0);
    expect(verse.map((x) => x.name)).toEqual(['0:0', '0:1']);
    expect(new Set(verse.map((x) => x.y))).toEqual(new Set([0.1]));
    // A solo with no words still has its place.
    expect(laid[0].parts.map((x) => x.s)).toContain(0);
  });
  it('a part taller than the screen moves line by line', () => {
    const verse = layOut(pages, starts, run, 1200, 500)[0].places.filter((x) => x.s === 0);
    expect(verse[0]).toMatchObject({ y: 0.1, lower: 0 });
    expect(verse[1].y).toBeCloseTo(0.45, 2);
  });
});

describe('the pages in the editor', () => {
  const pdf = new File(['%PDF-'], 'Ferry Lights.pdf', { type: 'application/pdf' });
  const photo = new File(['x'], 'page.jpg', { type: 'image/jpeg' });
  const slot = (ref: string | null, file: File | null = null) => ({ ref, file, link: '' });
  it('one file alone needs no pages; with others, they come after it', () => {
    expect(firstPicked([{ file: pdf, count: 3, w: 1, h: 1 }])).toBeNull();
    const d = firstPicked([{ file: pdf, count: 2, w: 1, h: 1 }, { file: photo, count: 1, w: 1, h: 1 }])!;
    expect(d.pages!.map((p) => [p.file?.[0] ?? '', p.n])).toEqual([['', 1], ['', 2], ['+', 1]]);
    expect(toSend(d)).toHaveLength(1);
  });
  it('another first file is another set of pages', () => {
    const d = draftOfPaper(slot('sb://song-files/b/one.pdf'), null, ownPages(2, 1, 1), 's');
    expect(pagesOf({ score: slot('sb://song-files/b/one.pdf'), pages: d })).toBe(d);
    expect(pagesOf({ score: slot('sb://song-files/b/two.pdf'), pages: d })).toBeNull();
    expect(pagesOf({ score: slot('sb://song-files/b/one.pdf', pdf), pages: d })).toBeNull();
  });
  it('a page taken out takes the starts on it; a photo taken out isn’t sent; and files can’t be kept on the device', () => {
    const score = slot('sb://song-files/b/one.pdf');
    const d = withPicked({ ...draftOfPaper(score, null, pages, 's'), starts }, [{ file: photo, count: 1, w: 1, h: 1 }]);
    expect(pagesToKeep({ score, pages: d })).toBeNull();
    const less = withPages(d, [d.pages![1]]);
    expect(less.starts.map((x) => x.s)).toEqual(['verse|1']);
    expect(toSend(less)).toEqual([]);
    expect(pagesToKeep({ score, pages: less })).toMatchObject({ adds: {} });
  });
});
