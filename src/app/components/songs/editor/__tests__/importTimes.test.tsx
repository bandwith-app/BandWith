// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
