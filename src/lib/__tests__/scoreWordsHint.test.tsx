import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { ScorePane } from '@/app/components/score/ScorePane';
import { ScoreWordsContext } from '@/app/components/score/ScoreJump';

vi.mock('@/lib/score/store', () => ({ scoreText: () => new Promise(() => {}) }));

afterEach(cleanup);

const digital = { songId: 's1', path: 'p', fileName: 'a.musicxml', players: {}, parts: [{ id: 'P1', name: 'Trumpet', bars: 8 }], form: { chart: { sections: [] }, measures: [] } };
const pane = (lyrics: string | null, open: (() => void) | null) =>
  render(
    <ScoreWordsContext.Provider value={open}>
      <ScorePane song={{ lyrics, chart: null, score: null, digital: digital as never }} size={18} muted="" />
    </ScoreWordsContext.Provider>,
  );
const line = 'The score doesn’t follow on this song. The words do.';

describe('a score that can’t follow in Live', () => {
  it('says so, with the words one tap away', () => {
    const open = vi.fn();
    pane('Here are the words', open);
    expect(screen.getByText(line)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open the words' }));
    expect(open).toHaveBeenCalled();
  });

  it('says nothing when the score follows (no words) or outside Live', () => {
    pane(null, vi.fn());
    expect(screen.queryByText(line)).toBeNull();
    cleanup();
    pane('Here are the words', null);
    expect(screen.queryByText(line)).toBeNull();
  });
});
