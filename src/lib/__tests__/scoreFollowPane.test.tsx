// The notes are drawn at the reader's own transposition plus what the band has moved the song.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ScorePane } from '@/app/components/score/ScorePane';
import { TransposeProvider } from '@/app/components/ui/Transpose';
import { songOf } from '@/lib/songPage/__tests__/fixtures';
import { demoScore } from '@/lib/songPage/__tests__/scoreFixtures';
import { scoreParts } from '@/lib/score/parts';
import { bandScore } from '@/lib/score/stage';
import { anchorOf } from '@/lib/score/move';
import { musicXmlForm } from '@/lib/musicxml';
import { link } from '@/lib/songPage/score';
import { transposeChart, transposeKey } from '@/lib/transpose';

const tide = songOf('slow-tide');
const xml = demoScore('slow-tide', tide.t, tide.own!)!;
vi.mock('@/lib/score/store', () => ({ scoreText: () => Promise.resolve(xml) }));
vi.mock('@/lib/songPage/score', async (real) => {
  const at = await real<typeof import('@/lib/songPage/score')>();
  return { ...at, link: vi.fn(at.link) };
});
vi.mock('@/app/components/score/ScoreSheet', () => ({
  scoreZoom: () => 1,
  ScoreSheet: ({ semitones }: { semitones?: number }) => <div role="img" data-semitones={semitones} />,
}));
afterEach(() => {
  cleanup();
  vi.mocked(link).mockClear();
});

const score = { songId: 's1', bandId: 'b1', path: 'p', fileName: 'a.musicxml', players: {}, parts: scoreParts(xml), form: musicXmlForm(xml), anchor: anchorOf({ key: tide.own!.key, chart: tide.own, lyrics: tide.lyrics }), source: 'file', updatedAt: '' } as never;

async function drawn(shift: number, mine: number, paged = false) {
  localStorage.setItem('bw-score-part:s1', '*full');
  const [chart, key] = [transposeChart(tide.own!, shift), transposeKey(tide.own!.key!, shift)];
  render(
    <TransposeProvider semitones={mine}>
      <ScorePane {...(paged ? { page: { bars: tide.bars, full: false } } : {})} song={{ chart, lyrics: tide.lyrics, score: null, digital: bandScore(score, { key, chart, lyrics: tide.lyrics })! }} size={24} muted="" />
    </TransposeProvider>,
  );
  return Number((await screen.findByRole('img')).getAttribute('data-semitones'));
}

describe('the digital score in the band’s key', () => {
  it('the band’s moves and the reader’s own add up, folded', async () => {
    expect(await drawn(2, 0)).toBe(2);
    cleanup();
    expect(await drawn(2, 1)).toBe(3);
    cleanup();
    expect(await drawn(5, 3)).toBe(-4);
    cleanup();
    expect(await drawn(0, -2)).toBe(-2);
  });

  it('on the song’s page the chart is written on the file in the file’s key, to move once', async () => {
    await drawn(2, 0, true);
    const calls = vi.mocked(link).mock.calls;
    const own = calls[calls.length - 1][1]!;
    expect(own.sections.map((s) => s.bars.map((b) => b.chords))).toEqual(tide.own!.sections.map((s) => s.bars.map((b) => b.chords)));
  });

  it('says it beside the part when the notes aren’t in the song’s key, and nothing when they are', async () => {
    const show = async (key: string, chords: string, mine = 0) => {
      localStorage.setItem('bw-score-part:s1', '*full');
      const file = { ...(score as object), form: { measures: [0], chart: { key: 'F', sections: [{ name: 'A', bars: [{ chords: ['F'] }, { chords: ['Bb'] }] }] } }, anchor: { key: 'F', chart: ['F', 'Bb'], lyrics: [] } } as never;
      const now = { key, chart: { sections: [{ name: 'A', bars: chords.split(' ').map((c) => ({ chords: [c] })) }] } as never, lyrics: '' };
      render(
        <TransposeProvider semitones={mine}>
          <ScorePane song={{ ...now, score: null, digital: bandScore(file, now)! }} size={24} muted="" />
        </TransposeProvider>,
      );
      await screen.findByRole('img');
      const said = document.querySelector('[data-notes-key]')?.textContent ?? null;
      cleanup();
      return said;
    };
    expect(await show('F', 'F Bb')).toBeNull();
    expect(await show('G', 'G C')).toBeNull();
    expect(await show('G', 'G C', 2)).toBeNull();
    expect(await show('A', 'A E')).toBe('Notes in F, as in the file');
    // My key moves the notes and the chords alike: the name is that of what is on screen.
    expect(await show('A', 'A E', 2)).toBe('Notes in G');
  });

  it('names the concert key as such on a part that transposes', async () => {
    const trumpet = { ...(score as { parts: object[] }).parts[0], id: 'P1', transpose: -2 };
    const said = async (what: string) => {
      localStorage.setItem('bw-score-part:s1', what);
      const file = { ...(score as object), parts: [trumpet], notesIn: 'F' } as never;
      render(<ScorePane song={{ chart: null, lyrics: '', score: null, digital: file }} size={24} muted="" />);
      await screen.findByRole('img');
      const out = document.querySelector('[data-notes-key]')?.textContent ?? null;
      cleanup();
      return out;
    };
    expect(await said('*full')).toBe('Notes in concert F, as in the file');
    expect(await said('P1')).toBe('Notes in concert F, as in the file');
  });

  it('notes left behind are drawn with the file’s chords, not the song’s', async () => {
    localStorage.setItem('bw-score-part:s1', '*full');
    const file = { ...(score as object), ownChords: true } as never;
    const moved = transposeChart(tide.own!, 2);
    render(<ScorePane page={{ bars: tide.bars, full: false }} song={{ chart: moved, lyrics: tide.lyrics, score: null, digital: file }} size={24} muted="" />);
    await screen.findByRole('img');
    const [xmlSeen, own, bars, said, fileOnly] = vi.mocked(link).mock.calls[vi.mocked(link).mock.calls.length - 1]!;
    expect(fileOnly).toBe(true);
    const chordsOf = (c: { sections: { bars: { chords: string[] }[] }[] }) => c.sections.flatMap((s) => s.bars.map((b) => b.chords));
    expect(chordsOf(link(xmlSeen, own, bars, said, true)!.base)).toEqual(chordsOf(musicXmlForm(xml)!.chart));
  });

  it('chords over the words go back to the file in its own spelling: sharps in a sharp key', async () => {
    localStorage.setItem('bw-score-part:s1', '*full');
    // The file is in D; the band plays it in F.
    const sharp = { ...(score as object), form: { measures: [0], chart: { key: 'D', sections: [{ name: 'A', bars: [{ chords: ['D'] }] }] } }, anchor: { key: 'D', chart: ['D'], lyrics: [] } } as never;
    render(<ScorePane page={{ bars: 4, full: false, chords: [['F'], ['Am'], ['Bb'], ['C']] }} song={{ chart: null, lyrics: 'Night ferry', score: null, digital: bandScore(sharp, { key: 'F', lyrics: '[F]Night ferry' })! }} size={24} muted="" />);
    await screen.findByRole('img');
    const calls = vi.mocked(link).mock.calls;
    expect(calls[calls.length - 1][3]).toEqual([['D'], ['F#m'], ['G'], ['A']]);
  });
});
