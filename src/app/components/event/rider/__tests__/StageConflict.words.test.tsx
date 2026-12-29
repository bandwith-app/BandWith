// @vitest-environment jsdom
/**
 * Two admins, one stage: "Full band (8)" on both sides told nobody which to
 * keep. Each side says what really differs, and never the same words twice.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StageConflictSheet } from '../StageConflict';
import type { PlotItem, StageData } from '@/lib/stagePlot';

afterEach(cleanup);

const player = (id: string, label: string, x = 0.5, y = 0.5): PlotItem => ({ id, kind: 'player', label, x, y });
const stage = (items: PlotItem[], more: Partial<StageData> = {}): StageData => ({
  plots: [{ id: 'p', name: 'Full band', items }],
  inputs: [],
  mixer: '',
  bandBrings: [],
  venueProvides: [],
  venueAgreed: false,
  ...more,
});
const BASE = [player('d', 'Drums', 0.5, 0.1), player('b', 'Bass', 0.2, 0.5)];

/** The sheet, open on "See both": the text of the one block it shows. */
const sides = (from: StageData | null, theirs: StageData, mine: StageData) => {
  const conflict = { by: 'toni', byName: 'Toni Russo', byMe: false, at: new Date(Date.now() - 5 * 60_000).toISOString(), from, theirs, mine };
  render(<StageConflictSheet conflict={conflict as never} busy={false} onClose={vi.fn()} onUseMine={vi.fn()} onUseTheirs={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'See both' }));
  return within(screen.getByRole('list', { name: 'What differs' })).getAllByRole('listitem').map((li) => li.textContent ?? '');
};
const said = (text: string) => {
  const m = /TONI · 5m ago(.*)YOURS(.*?)(You didn't change this: theirs stays\.)?$/.exec(text);
  return { theirs: m?.[1] ?? '', mine: m?.[2] ?? '' };
};

describe('the stage conflict says what differs', () => {
  it('who was added or is gone, by name', () => {
    const [plot] = sides(stage(BASE), stage([BASE[0], player('k', 'Keys')]), stage([...BASE, { id: 'r', kind: 'power', x: 0.9, y: 0.9, count: 2 }]));
    expect(said(plot)).toEqual({ theirs: 'Added: Keys · Without Bass', mine: 'Added: Power drop (2)' });
  });

  it('the gig’s first save: what each added to the suggestion, nothing said to be gone', () => {
    const riser: PlotItem = { id: 'z', kind: 'riser', x: 0.5, y: 0.2, widthM: 2, depthM: 2 };
    const [plot] = sides(stage(BASE), stage([...BASE, riser]), stage([...BASE, player('k', 'Keys')]));
    expect(said(plot)).toEqual({ theirs: 'Added: Riser (2 × 2 m)', mine: 'Added: Keys' });
  });

  it('only positions differ: how many things moved, and which', () => {
    const [plot] = sides(stage(BASE), stage([player('d', 'Drums', 0.8, 0.1), BASE[1]]), stage([BASE[0], player('b', 'Bass', 0.6, 0.7)]));
    expect(said(plot)).toEqual({ theirs: '1 thing moved: Drums', mine: '1 thing moved: Bass' });
  });

  it('the same thing moved to two places: where each one has it', () => {
    const [plot] = sides(stage(BASE), stage([player('d', 'Drums', 0.8, 0.1), BASE[1]]), stage([player('d', 'Drums', 0.3, 0.4), BASE[1]]));
    const s = said(plot);
    expect(s.theirs).toContain('80% from the left');
    expect(s.mine).toContain('30% from the left');
  });

  it('input list and its notes: the channels that differ, not two equal counts', () => {
    const ch = (mic: string) => [{ id: 'c1', source: 'Lead vocal', mic, kind: 'mic' as const, who: 'Ann' }];
    const [inputs, details] = sides(
      stage(BASE, { inputs: ch('SM58') }),
      stage(BASE, { inputs: ch('Beta 58'), inputDetails: { c1: { notes: 'long cable' } } }),
      stage(BASE, { inputs: ch('e935'), inputDetails: { c1: { notes: 'her own mic' } } }),
    );
    expect(said(inputs).theirs).toContain('Beta 58');
    expect(said(inputs).mine).toContain('e935');
    expect(said(details).theirs).toContain('long cable');
    expect(said(details).mine).toContain('her own mic');
  });

  it('a section that differs where nothing shows is still decided by the choice: it is named, never hidden', () => {
    const ch = (auto?: string) => [{ id: 'c1', source: 'Lead vocal', mic: 'SM58', kind: 'mic' as const, who: 'Ann', ...(auto ? { auto } : {}) }];
    const [inputs] = sides(stage(BASE, { inputs: ch('k:0/1') }), stage(BASE, { inputs: ch() }), stage(BASE, { inputs: ch('k:-') }));
    expect(inputs).toContain('INPUT LIST');
    expect(inputs).toContain('They differ in ways not shown here. Toni saved theirs 5m ago.');
    expect(inputs).not.toMatch(/look the same|either one/i);
  });

  it('saved on my own other screen: the note names the column it stands under', () => {
    const ch = (auto?: string) => [{ id: 'c1', source: 'Lead vocal', mic: 'SM58', kind: 'mic' as const, who: 'Ann', ...(auto ? { auto } : {}) }];
    const conflict = { by: 'me', byName: 'Ann', byMe: true, at: new Date(Date.now() - 5 * 60_000).toISOString(), from: stage(BASE, { inputs: ch('k:0/1') }), theirs: stage(BASE, { inputs: ch() }), mine: stage(BASE, { inputs: ch('k:-') }) };
    render(<StageConflictSheet conflict={conflict as never} busy={false} onClose={vi.fn()} onUseMine={vi.fn()} onUseTheirs={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'See both' }));
    const text = screen.getByRole('list', { name: 'What differs' }).textContent;
    expect(text).toContain('They differ in ways not shown here. The other screen saved it 5m ago.');
    expect(text).not.toMatch(/theirs was saved/i);
  });
});
