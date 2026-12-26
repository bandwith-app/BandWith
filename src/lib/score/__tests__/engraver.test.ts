import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ asked: 0, kept: null as unknown }));
vi.mock('opensheetmusicdisplay', () => (h.asked++, {}));
vi.mock('@/lib/offline/repertoire', () => ({ readRepertoire: async () => h.kept, REPERTOIRE_MAX_AGE_MS: 1 }));
vi.mock('../store', () => ({ keepScores: async () => true, scoresKeptSince: () => () => true }));
import { keepRepertoireStaff } from '../ahead';

const song = (bar: object) => ({ id: 's', chord_chart: { v: 1, source: 'ireal', title: 'x', sections: [{ label: null, bars: [{ chords: ['C'] }, bar] }] } });
const phrase = { chords: ['G'], phrase: { name: 'Guitar', xml: '<score-partwise/>', bars: 1 } };
const worker = (controller: object | undefined) => Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { controller } });

beforeEach(() => {
  vi.resetModules();
  Object.assign(h, { asked: 0, kept: null });
});
afterEach(() => { delete (navigator as { serviceWorker?: unknown }).serviceWorker; });

// In order: the module, once loaded, stays loaded.
describe('what draws a phrase, on the device before the signal goes (run 10)', () => {
  it('is not asked for without a phrase, nor in the apps, which carry it inside', async () => {
    worker({});
    h.kept = { songs: [song({ chords: ['G'], rhythm: '4 4' }), { id: 'x', chord_chart: null }], setlists: [] };
    expect(await keepRepertoireStaff('me', 'b')).toBe(true);
    worker(undefined);
    h.kept = { songs: [song(phrase)], setlists: [] };
    expect(await keepRepertoireStaff('me', 'b')).toBe(true);
    expect(h.asked).toBe(0);
  });
  it('comes down with the songs that have one, archived but played too', async () => {
    worker({});
    h.kept = { songs: [], archived: [song(phrase)], setlists: [] };
    expect(await keepRepertoireStaff('me', 'b')).toBe(true);
    expect(h.asked).toBe(1);
  });
});
