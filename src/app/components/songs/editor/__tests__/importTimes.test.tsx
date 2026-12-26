// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChordImportSheet } from '@/app/components/rehearsal/ChordImportSheet';
import { ImportSheet } from '../ImportSheet';

afterEach(cleanup);

const LRC = '[00:02.00]Harbor lanterns on the water\n[00:05.00]Counting every passing train';

const open = async (words: string) => {
  const onTake = vi.fn();
  render(
    <ImportSheet open what="all" onClose={() => {}} title="Harbor" artist="" words={words} chart={null} hasScore={false} hasRecording={false} timesFor={{ bpm: '120', lyrics: words }} onTake={onTake} />,
  );
  const file = new File([LRC], 'harbor.lrc');
  // jsdom's File has no arrayBuffer().
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode(LRC).buffer });
  fireEvent.change(document.querySelector('[data-import-file]')!, { target: { files: [file] } });
  await waitFor(() => screen.getByRole('button', { name: 'Add to the song' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to the song' }));
  return onTake.mock.calls[0][0].song as { lyrics?: string; times?: unknown };
};

describe('a .lrc over a song that has these words already', () => {
  it('adds only the times: the words and chords of the band stay', async () => {
    const got = await open('# Verse\n[Am]Harbor lanterns on the [G]water\nCounting every passing train');
    expect(got.lyrics).toBeUndefined();
    expect(got.times).toBeTruthy();
  });

  it('a song with no words takes both', async () => {
    const got = await open('');
    expect(got.lyrics).toContain('Harbor lanterns');
    expect(got.times).toBeTruthy();
  });
});

describe('a lead sheet for a trumpet', () => {
  const NOTE = 'Written for an instrument in B♭: its key and chords come in as they sound.';
  const score = (transpose: string) => `<score-partwise><work><work-title>Harbor</work-title></work><part-list/><part id="P1"><measure number="1"><attributes><key><fifths>2</fifths></key>${transpose}</attributes><harmony><root><root-step>D</root-step></root><kind>major</kind></harmony><note><duration>4</duration><lyric><text>lanterns</text></lyric></note></measure></part></score-partwise>`;
  const choose = (sheet: React.ReactElement, input: string, transpose: string) => {
    render(sheet);
    const text = score(transpose), file = new File([text], 'harbor.musicxml');
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode(text).buffer });
    fireEvent.change(document.querySelector(input)!, { target: { files: [file] } });
  };
  const BB = '<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>';
  const sheets = (onTake = vi.fn()) => [
    [<ImportSheet open what="all" onClose={() => {}} title="Harbor" artist="" words="" chart={null} hasScore={false} hasRecording={false} timesFor={{ bpm: '120', lyrics: '' }} onTake={onTake} />, '[data-import-file]', 'Add to the song'],
    [<ChordImportSheet open onClose={() => {}} onPick={onTake} title="" initialTab="file" />, 'input[type="file"]', 'Preview'],
  ] as const;
  it('says in one line that it comes in as it sounds, and brings that in', async () => {
    const onTake = vi.fn();
    for (const [sheet, input] of sheets(onTake)) {
      choose(sheet, input, BB);
      await screen.findByText(NOTE);
      cleanup();
    }
    choose(sheets(onTake)[0][0], '[data-import-file]', BB);
    fireEvent.click(await screen.findByRole('button', { name: 'Add to the song' }));
    const { chart, lyrics } = onTake.mock.calls[0][0].song;
    expect([chart.key, chart.sections[0].bars[0].chords, lyrics]).toEqual(['C', ['C'], '[C]lanterns']);
  });
  it('says nothing for one in C', async () => {
    for (const [sheet, input, ready] of sheets()) {
      choose(sheet, input, '');
      await screen.findByText(ready);
      expect(document.querySelector('[data-written-for]')).toBeNull();
      cleanup();
    }
  });
});
