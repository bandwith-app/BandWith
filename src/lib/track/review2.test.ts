// The second review (feat/track-review): each of these failed before its fix.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  decoding: 0,
  most: 0,
  seconds: 60,
  decoded: 0,
  url: null as string | null,
  cleared: vi.fn(async () => {}),
}));
vi.mock('./sound', () => ({
  forgetTrack: () => {},
  musicSide: () => undefined,
  decodeTrack: async () => {
    m.decoded++;
    m.most = Math.max(m.most, ++m.decoding);
    await new Promise((r) => setTimeout(r, 5));
    m.decoding--;
    const side = new Float32Array(10);
    return { ms: m.seconds * 1000, click: null, buffer: { sampleRate: 44100, numberOfChannels: 1, length: 10, getChannelData: () => side } };
  },
}));
vi.mock('@/lib/audioLength', () => ({ secondsOf: async () => m.seconds, LONG_S: 900 }));
vi.mock('@/lib/keyChange', () => ({ KeyChangeError: class extends Error {}, pitched: async () => [new Float32Array(10)] }));
vi.mock('./store', () => ({ keepFile: async () => {}, keptFile: async () => null, clearMadeFiles: m.cleared }));

import { lyricsHash } from '@/lib/lineTiming';
import { songMeter } from '@/lib/meter';
import { liveReadiness } from '@/lib/liveReadiness';
import type { Song } from '@/lib/services/songs';
import { bar1Set, planFor } from '@/app/components/songs/track/BackingTrackBox';
import { mixed, whyNot } from './mix';
import { planColumns, planStale, type TrackPlan } from './plan';
import { preparer } from './prepare';
import type { Playing } from './playing';

const meter = songMeter({ timeSignature: '4/4', chart: null });
const how: Playing = { plan: null, shift: -2, meter, split: false };
const bytes = async () => new ArrayBuffer(4);

beforeEach(() => {
  m.most = 0;
  m.seconds = 60;
  m.decoded = 0;
});

describe('memory', () => {
  it('makes one file at a time, also when Play asks while the setlist’s next one is being made', async () => {
    const both = await Promise.all([mixed('one', bytes, how), mixed('two', bytes, how)]);
    expect(both.every(Boolean)).toBe(true);
    expect(m.most).toBe(1);
  });
  it('a file over 7 minutes is refused before it is decoded', async () => {
    m.seconds = 500;
    expect(await mixed('long', bytes, how)).toBeNull();
    expect(whyNot('long', how)).toBe('long');
    expect(m.decoded).toBe(0);
  });
});

describe('the 7 minutes are said before the stage', () => {
  const FILE = 'sb://song-files/long.wav';
  const plan = { v: 1, file: FILE, bpm: 120, segments: [], bar1: 0, from: 'audio', ok: { grid: false, sections: false, lyrics: false }, sections: [{ name: 'Verse', bars: 4, lines: [] }], key: 'C', track: 1, click: 1 };
  const length = (key: string, durationSeconds: number) => liveReadiness({ audio: FILE, trackPlan: plan, key, durationSeconds, bpm: 120 }).checks.find((c) => c.key === 'length');
  it('names it when the song is played in another key', () => {
    expect(length('D', 500)).toEqual({ key: 'length', status: 'fix', detail: 'longKey' });
    expect(length('D', 300)?.status).toBe('ok');
    expect(length('C', 500)?.status).toBe('ok');
  });
});

describe('lines alone don’t confirm a tempo', () => {
  const draft = { audio: { ref: 'f', file: null, link: '' }, track: { ref: null, file: null, link: '' }, backingTrack: false, plan: null, lyrics: 'north wall', bpm: '120', timeSignature: '4/4', chart: null } as never;
  const timing = { v: 1, hash: lyricsHash('north wall'), at: [0], mode: 'tap' };
  const clock = (bar1: number | null) => ({ timing, parts: null, row: {}, time: { bar1, segments: [], source: 'tap' } }) as never;
  it('bar 1 nobody set stays to be checked: no click, nothing written', () => {
    expect(bar1Set(clock(null))).toBe(false);
    expect(bar1Set(clock(1200))).toBe(true);
    const p = planFor(draft, { bpm: 120, segments: [{ at: 0, bpm: 120 }], bar1: 0, from: 'hand' }, false, clock(null), null);
    expect(p.ok).toMatchObject({ grid: false, lyrics: false });
    // With bar 1 set by somebody, the same lines come in as checked.
    expect(planFor(draft, { bpm: 120, segments: [{ at: 0, bpm: 120 }], bar1: 0, from: 'hand' }, true, clock(0), null).ok).toMatchObject({ grid: true, lyrics: true });
  });
});

describe('a plan the song has moved on from', () => {
  it('writes none of the times, even when it says it is all confirmed', () => {
    const stale = { v: 1, file: 'a', ok: { grid: true, sections: true, lyrics: true }, made: { bar1: 1000, lines: '', tempo: '[]' }, sections: [] } as unknown as TrackPlan;
    const base = { audio_url: 'a', first_downbeat_ms: 1500 } as unknown as Song;
    expect(planStale(stale, base)).toBe(true);
    expect(Object.keys(planColumns(base, {}, stale))).toEqual(['track_plan']);
  });
});

describe('the internet back', () => {
  it('makes again what failed', async () => {
    let asked = 0;
    const its = preparer(() => {}, async () => (++asked === 1 ? 'failed' : 'ready'));
    const job = { ref: 'a', songId: 'a', how };
    its.want([job]);
    await new Promise((r) => setTimeout(r));
    expect(its.state(job)).toBe('failed');
    its.again();
    await new Promise((r) => setTimeout(r));
    expect(its.state(job)).toBe('ready');
  });
});

describe('a tempo change starts at a bar, not at a time of day', () => {
  it('has words of its own', async () => {
    const raw = import.meta.glob(['/src/app/components/songs/track/TrackTempo.tsx', '/src/lib/i18n/locales/{it,es,de,fr,pt}.ts'], { query: '?raw', import: 'default' });
    const all = await Promise.all(Object.entries(raw).map(async ([file, read]) => [file, (await read()) as string]));
    expect(all).toHaveLength(6);
    for (const [file, text] of all) {
      if (!file.endsWith('.tsx')) expect(text).toContain('"From bar": ');
      else {
        expect(text).toContain("t('From bar')");
        expect(text).not.toContain("t('Starts at')");
      }
    }
  });
});

describe('made files leave with the recordings', () => {
  it('sign-out and “remove all” clear them', async () => {
    const { clearDownloadedAudio, removeAllSavedAudio } = await import('@/lib/regiaAudio');
    await clearDownloadedAudio().catch(() => {});
    await removeAllSavedAudio().catch(() => {});
    await vi.waitFor(() => expect(m.cleared).toHaveBeenCalledTimes(2));
  });
});
