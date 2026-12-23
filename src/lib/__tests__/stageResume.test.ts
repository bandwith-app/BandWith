import { beforeEach, describe, expect, it } from 'vitest';
import { EARLY_RESUME_MS, RESUME_KEY, RESUME_MS, findPlace, readPlace, startOf, writePlace, type StagePlace } from '../stageResume';

// Made-up night in Hoboken: show at 9 PM.
const NOW = new Date(2026, 11, 22, 21, 30).getTime();
const SHOW = new Date(2026, 11, 22, 21, 0).getTime();
const order: [string, string][] = [['r1', 's1'], ['r2', 's2'], ['r3', 's3'], ['r4', 's4']];
const place = (over: Partial<StagePlace> = {}): StagePlace => ({ setlistId: 'list', row: 'r3', order, seq: 5, at: NOW - 60_000, ...over });
const ref = { id: 'gig:2026-12-22' };
const rows = (...ids: string[]) => ids.map((id) => ({ id, songId: `s${id.slice(1)}` }));
const none = new Set<string>();

beforeEach(() => localStorage.clear());

describe('the place kept', () => {
  it('comes back for the same event and setlist, tonight only', () => {
    writePlace(ref, place(), NOW);
    expect(readPlace(ref, 'list', NOW)?.row).toBe('r3');
    expect(readPlace(ref, 'other', NOW)).toBeNull();
    expect(readPlace({ id: 'gig:2026-12-29' }, 'list', NOW)).toBeNull();
    expect(readPlace(ref, 'list', NOW - 60_000 + RESUME_MS)).toBeNull();
    // The phone's clock set back since: not tonight's.
    expect(readPlace(ref, 'list', NOW - 120_000)).toBeNull();
  });

  it('the soundcheck does not decide where the show starts', () => {
    writePlace(ref, place({ at: SHOW - EARLY_RESUME_MS }), NOW);
    expect(readPlace({ ...ref, start: SHOW }, 'list', NOW)).toBeNull();
    // Its hour would end after the show has begun: not then either.
    const soundcheck = SHOW - 15 * 60_000 - 1;
    writePlace(ref, place({ at: soundcheck }), SHOW - 60_000);
    expect(readPlace({ ...ref, start: SHOW }, 'list', SHOW - 1)?.row).toBe('r3');
    expect(readPlace({ ...ref, start: SHOW }, 'list', SHOW)).toBeNull();
    // Kept since the show began: the 6 hours.
    writePlace(ref, place({ at: SHOW }), SHOW);
    expect(readPlace({ ...ref, start: SHOW }, 'list', SHOW + RESUME_MS - 1)?.row).toBe('r3');
  });

  it('the show began early: the last 15 minutes before the start are the show', () => {
    const early = SHOW - 15 * 60_000;
    writePlace(ref, place({ at: early }), SHOW);
    expect(readPlace({ ...ref, start: SHOW }, 'list', SHOW)?.row).toBe('r3');
    expect(readPlace({ ...ref, start: SHOW }, 'list', early + RESUME_MS - 1)?.row).toBe('r3');
    expect(readPlace({ ...ref, start: SHOW }, 'list', early + RESUME_MS)).toBeNull();
  });

  it('a gig that crosses midnight: the same night', () => {
    const late = { ...ref, start: startOf('2026-12-22', '23:00') };
    const song = new Date(2026, 11, 23, 0, 40).getTime();
    writePlace(late, place({ at: song }), song);
    expect(readPlace(late, 'list', song + 20 * 60_000)?.row).toBe('r3');
    // Begun at 11:50 PM for a midnight start: the show too.
    const midnight = { id: 'gig:2026-12-23', start: startOf('2026-12-23', '00:00') };
    writePlace(midnight, place({ at: new Date(2026, 11, 22, 23, 50).getTime() }), song);
    expect(readPlace(midnight, 'list', song)?.row).toBe('r3');
  });

  it('no start time: the 6 hours', () => {
    writePlace(ref, place(), NOW);
    expect(readPlace({ ...ref, start: null }, 'list', NOW - 60_000 + RESUME_MS - 1)?.row).toBe('r3');
  });

  it('old places are dropped, broken storage is no place', () => {
    writePlace({ id: 'old:1' }, place({ at: NOW - RESUME_MS + 1 }), NOW);
    writePlace(ref, place({ at: NOW }), NOW + 10);
    expect(Object.keys(JSON.parse(localStorage.getItem(RESUME_KEY)!))).toEqual([ref.id]);
    writePlace(ref, null, NOW + 10);
    expect(localStorage.getItem(RESUME_KEY)).toBeNull();
    localStorage.setItem(RESUME_KEY, '{"gig:2026-12-22":{"row":3}}');
    expect(readPlace(ref, 'list', NOW)).toBeNull();
    localStorage.setItem(RESUME_KEY, 'nope');
    expect(readPlace(ref, 'list', NOW)).toBeNull();
  });
});

describe('the song it opens on', () => {
  it('the song, not its number', () => expect(findPlace(rows('r3', 'r1', 'r2', 'r4'), place(), none)).toBe('r3'));
  it('taken out and put back: its new row', () => expect(findPlace([...rows('r1', 'r2'), { id: 'n9', songId: 's3' }, ...rows('r4')], place(), none)).toBe('n9'));
  it('removed: the next one still there and not struck off', () => {
    expect(findPlace(rows('r1', 'r2', 'r4'), place(), none)).toBe('r4');
    expect(findPlace(rows('r1', 'r2', 'r4'), place({ row: 'r2' }), none)).toBe('r2');
    expect(findPlace(rows('r1', 'r3', 'r4'), place({ row: 'r2' }), new Set(['r3']))).toBe('r4');
  });
  it('removed, the last of the night: the one before', () => expect(findPlace(rows('r1', 'r2', 'r3'), place({ row: 'r4' }), none)).toBe('r3'));
  it('the same song twice, one removed: not the other one', () => {
    const twice = place({ order: [['r1', 's1'], ['r2', 's2'], ['r3', 's3'], ['r5', 's1'], ['r6', 's6']], row: 'r5' });
    expect(findPlace([...rows('r1', 'r2', 'r3', 'r6')], twice, none)).toBe('r6');
  });
  it('nothing left of that setlist', () => expect(findPlace(rows('x1', 'x2'), place(), none)).toBeNull());
});

it('the start as a moment here', () => {
  expect(startOf('2026-12-22', '21:00:00')).toBe(SHOW);
  expect(startOf('2026-12-22', '')).toBeNull();
  expect(startOf(undefined, '21:00')).toBeNull();
});
