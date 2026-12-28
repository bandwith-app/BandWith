import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn() } }));

import { computeReadiness, type ReadinessInput, type ReadinessKey } from '@/lib/readiness';
import { askSpot, clearSpot } from '@/lib/spotlight';
import { ReadinessSection } from '../ReadinessSection';
import type { NeededOn, NeededSaved } from '../edit/useOverviewEdit';

let online = true;
vi.mock('@/lib/offline/useNetworkStatus', async (real) => ({ ...(await real<object>()), getIsNetworkOnline: () => online }));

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

  // The walk: on a club gig they were never there, so nothing is "brought back".
  it('left out by the app for this kind: Add; left out by somebody: Bring back', async () => {
    render(<ReadinessSection readiness={computeReadiness({ ...bar, notNeeded: ['rider', 'contract'] })} startsWithout={['rider']} onNeeded={async () => true} />);
    await tap('Not needed for this gig · 2');
    expect(screen.getByRole('button', { name: 'Add: Rider & stage' }).textContent).toBe('Add');
    expect(screen.getByRole('button', { name: 'Bring back: Contract' })).toBeTruthy();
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

describe('a night of a residency', () => {
  const Night = ({ answer = true, calls = [], start = [] }: { answer?: NeededSaved; calls?: unknown[][]; start?: ReadinessKey[] }) => {
    const [out, setOut] = useState<ReadinessKey[]>(start);
    const onNeeded = async (key: ReadinessKey, needed: boolean, on?: NeededOn) => {
      calls.push([key, needed, on]);
      if (answer) setOut((v) => (needed ? v.filter((k) => k !== key) : [...v, key]));
      return answer;
    };
    return <ReadinessSection residencyNight readiness={computeReadiness({ ...bar, notNeeded: out })} onNeeded={onNeeded} />;
  };

  it('asks which nights, and Undo takes back the same ones without asking', async () => {
    const calls: unknown[][] = [];
    render(<Night calls={calls} />);
    await tap(/^Skip: Rider/);
    expect(calls).toEqual([]);
    expect(screen.getByRole('dialog', { name: 'Skip: Rider & stage' })).toBeTruthy();
    await tap(/^All upcoming nights/);
    expect(calls).toEqual([['rider', false, 'upcoming']]);
    expect(row('rider').textContent).toContain('Not needed on all upcoming nights');
    expect(screen.getByRole('status').textContent).toContain('Not needed on all upcoming nights');
    await tap(/^Undo/);
    expect(calls[1]).toEqual(['rider', true, 'undo']);
    expect(row('rider').dataset.state).toBe('to-do');
  });

  it('this night only: the words and Undo are about this night', async () => {
    const calls: unknown[][] = [];
    render(<Night calls={calls} />);
    await tap(/^Skip: Rider/);
    await tap('This night');
    expect(row('rider').textContent).toContain('Not needed for this gig');
    await tap(/^Undo/);
    expect(calls).toEqual([['rider', false, 'this'], ['rider', true, 'this']]);
  });

  it('some nights were not saved: it never says "all"', async () => {
    render(<Night answer="some" />);
    await tap(/^Skip: Rider/);
    await tap(/^All upcoming nights/);
    expect(row('rider').textContent).toContain('Not needed for this gig');
    expect(row('rider').textContent).not.toContain('all upcoming');
  });

  it('this night was not saved: it is to do again', async () => {
    render(<Night answer={false} />);
    await tap(/^Skip: Rider/);
    await tap(/^All upcoming nights/);
    expect(row('rider').dataset.state).toBe('to-do');
  });

  it('no signal: all nights can’t be picked, and it says why', async () => {
    online = false;
    render(<Night start={['rider']} />);
    await tap('Not needed for this gig · 1');
    await tap('Bring back: Rider & stage');
    const all = screen.getByRole('button', { name: /^All upcoming nights/ }) as HTMLButtonElement;
    expect(all.disabled).toBe(true);
    expect(all.textContent).toContain('Needs an internet connection.');
    online = true;
  });
});

it('Bring back: the focus goes on to the check’s own button, never lost', async () => {
  render(<Gig start={['rider']} />);
  await tap('Not needed for this gig · 1');
  screen.getByRole('button', { name: 'Bring back: Rider & stage' }).focus();
  await tap('Bring back: Rider & stage');
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Skip: Rider & stage. Not needed for this gig');
});

it('an Undo that can’t be saved keeps its row and its button', async () => {
  let ok = true;
  const Flaky = () => {
    const [out, setOut] = useState<ReadinessKey[]>([]);
    return <ReadinessSection readiness={computeReadiness({ ...bar, notNeeded: out })} onNeeded={async (k, n) => (ok ? (setOut(n ? [] : [k]), true) : false)} />;
  };
  render(<Flaky />);
  await tap(/^Skip: Rider/);
  ok = false;
  await tap(/^Undo/);
  expect(row('rider').dataset.state).toBe('not-needed');
  expect(screen.getByRole('button', { name: 'Undo: Rider & stage' })).toBeTruthy();
});

it('the light sits around the section and each row, never through their words', async () => {
  const { container } = render(<Gig start={['rider']} />);
  await tap('Not needed for this gig · 1');
  const marks = [...container.querySelectorAll('[data-spot="readiness"]')];
  expect(marks).toHaveLength(6);
  expect(marks.filter((el) => !el.hasAttribute('data-spot-around'))).toEqual([]);
});

describe('a place nobody plays', () => {
  const lineup = [{ userId: 'a', name: 'Toni Reyes', status: 'confirmed' }, { userId: 'g', name: 'Gian Ferro', status: 'declined' }];
  it('counts as empty, says who can’t, and Find a sub is on the row', async () => {
    const find = vi.fn();
    render(<ReadinessSection readiness={computeReadiness({ ...bar, lineup })} onFindSub={find} />);
    expect(row('lineup').dataset.state).toBe('to-do');
    expect(row('lineup').textContent).toContain('Lineup · 1 of 2 confirmed · Gian Ferro can’t be there');
    await tap('Find a sub');
    expect(find).toHaveBeenCalledTimes(1);
  });

  it('a sub plays: done, and nothing left to find', () => {
    render(<ReadinessSection readiness={computeReadiness({ ...bar, lineup: [lineup[0], { ...lineup[1], coveredBy: { name: 'Sam Oduya', role: null } }] })} onFindSub={vi.fn()} />);
    expect(row('lineup').dataset.state).toBe('done');
    expect(screen.queryByRole('button', { name: 'Find a sub' })).toBeNull();
  });
});
