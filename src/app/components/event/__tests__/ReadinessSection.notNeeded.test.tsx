import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn() } }));

import { computeReadiness, type ReadinessInput, type ReadinessKey } from '@/lib/readiness';
import { askSpot, clearSpot } from '@/lib/spotlight';
import { ReadinessSection } from '../ReadinessSection';

// Owner, Dec 22: "if some items can be skipped on purpose, how can I do it, and how does the app say it?"
const bar: ReadinessInput = { timeSet: true, venueSet: true, lineup: [{ status: 'confirmed' }], setlistSongs: 11, lyricsCovered: 11, rider: null, contract: null, tasks: [] };

function Gig({ start = [], admin = true, saves = true }: { start?: ReadinessKey[]; admin?: boolean; saves?: boolean }) {
  const [out, setOut] = useState<ReadinessKey[]>(start);
  const onNeeded = async (key: ReadinessKey, needed: boolean) => {
    const was = out;
    setOut(needed ? out.filter((k) => k !== key) : [...out, key]);
    await Promise.resolve();
    if (!saves) setOut(was);
    return saves;
  };
  return <ReadinessSection readiness={computeReadiness({ ...bar, notNeeded: out })} onNeeded={admin ? onNeeded : undefined} />;
}
const row = (key: string) => document.querySelector(`[data-readiness="${key}"]`) as HTMLElement;
const tap = async (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const title = () => screen.getByRole('heading').textContent;

afterEach(cleanup);

describe('Skip on a check', () => {
  it('stays in its place, says so in words, and Undo is the same button', async () => {
    render(<Gig />);
    expect(title()).toMatch(/3\/5$/);
    expect(within(row('rider')).getByText('To do')).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Skip: Rider & stage. Not needed for this gig' });
    button.focus();
    await tap(/^Skip: Rider/);
    expect(row('rider').dataset.state).toBe('not-needed');
    expect(row('rider').textContent).toContain('Not needed for this gig');
    expect(row('rider').textContent).toContain('We won’t ask for it or count it.');
    expect([...document.querySelectorAll('[data-readiness]')].map((e) => (e as HTMLElement).dataset.readiness)).toEqual(['setlist', 'lyrics', 'rider', 'contract', 'lineup']);
    expect(title()).toMatch(/3\/4 · 1 not needed$/);
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('aria-label')).toBe('Undo: Rider & stage');
    expect(screen.getByRole('status').textContent).toBe('Rider & stage: Not needed for this gig. We won’t ask for it or count it.');
    await tap(/^Undo/);
    expect(row('rider').dataset.state).toBe('to-do');
    expect(title()).toMatch(/3\/5$/);
  });

  it('not saved: the row is to do again', async () => {
    render(<Gig saves={false} />);
    await tap(/^Skip: Contract/);
    expect(row('contract').dataset.state).toBe('to-do');
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('opened again: under the closed line, with Bring back', async () => {
    render(<Gig start={['rider', 'contract']} />);
    expect(title()).toMatch(/3\/3 · 2 not needed$/);
    expect(row('rider')).toBeNull();
    const line = screen.getByRole('button', { name: 'Not needed for this gig · 2' });
    expect(line.getAttribute('aria-expanded')).toBe('false');
    await tap('Not needed for this gig · 2');
    await tap('Bring back: Contract');
    expect(row('contract').dataset.state).toBe('to-do');
    expect(title()).toMatch(/3\/4 · 1 not needed$/);
  });

  it('members read the same words and get no action', async () => {
    render(<Gig start={['rider']} admin={false} />);
    await tap('Not needed for this gig · 1');
    expect(row('rider').textContent).toBe('Rider & stage');
    expect(screen.queryByRole('button', { name: /Skip|Bring back|Undo/ })).toBeNull();
  });

  it('a notice about one of them opens the line', () => {
    render(<Gig start={['rider']} />);
    expect(row('rider')).toBeNull();
    act(() => void askSpot({ kind: 'readiness', id: 'rider' }));
    expect(row('rider')).toBeTruthy();
    act(() => clearSpot());
  });

  it('only what is not there yet can be skipped: never the lineup or a done row', () => {
    render(<Gig />);
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Skip: Rider & stage. Not needed for this gig', 'Skip: Contract. Not needed for this gig']);
  });
});
