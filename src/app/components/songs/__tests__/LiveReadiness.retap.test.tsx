import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { SongReadinessRow } from '../LiveReadiness';
import { carryLineTiming } from '@/lib/lineTimingCarry';
import { timingFromBars } from '@/lib/lineTiming';
import { liveReadiness } from '@/lib/liveReadiness';
import { rowThenLines } from '@/lib/__fixtures__/liveReadySongs';

afterEach(cleanup);

// Case 40: the lines that changed say which need a new time ("Line 5 · Tap its time again"),
// numbered as the Lyrics timing screen lists them (the lines tapped).
const LYRICS = rowThenLines.lyrics;
const edited = LYRICS.replace('Calling everyone I know', 'Calling everyone I know\nOne more for the road');
const carried = carryLineTiming(LYRICS, edited, timingFromBars(LYRICS, [0, 2, 2, 2, 2, 0, 2, 2], 4))!.timing;

describe('Ready for Live: a line to tap again (case 40)', () => {
  it('the check names the line, one to fix', () => {
    const r = liveReadiness({ bpm: 120, lyrics: edited, lineTiming: carried });
    const lines = r.checks.find((c) => c.key === 'lines')!;
    expect(lines).toMatchObject({ status: 'fix', detail: 'retap', lines: [5] });
  });

  it('the song page row: "Line 5 · Tap its time again"', () => {
    render(<SongReadinessRow song={{ bpm: 120, lyrics: edited, line_timing: carried }} isAdmin />);
    fireEvent.click(screen.getByRole('button', { name: /Ready for Live/ }));
    expect(within(screen.getByRole('dialog', { name: /Ready for Live/ })).getByText('Line 5 · Tap its time again')).toBeTruthy();
  });
});
