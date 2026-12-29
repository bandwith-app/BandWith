/**
 * A musician could not move the 1: “Not in time” opened the tempo's card above, out of sight, and what he saw under it
 * was Pickup, which only says how early the band comes in. Where Pickup was, the 1 is moved.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { songMeter } from '@/lib/meter';
import type { TrackPlan } from '@/lib/track/plan';
import { TrackTempo } from '../TrackTempo';
import type { Track } from '../useTrack';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn() } }));
// The changes are not looked for again here: each keeps its bar.
vi.mock('@/lib/track/grid', async (orig) => ({ ...(await orig<typeof import('@/lib/track/grid')>()), onBars: () => null }));
afterEach(cleanup);

const meter = songMeter({ timeSignature: '4/4', chart: null });
/** At 120: a beat is 500 ms, a bar 2000. */
const track = (plan: Partial<TrackPlan> = {}, ms = 60_000) => {
  const p = { from: 'audio', file: '', key: '', bpm: 120, bar1: 300, segments: [{ at: 300, bpm: 120 }], sections: [], ok: { grid: false, sections: false, lyrics: false }, ...plan } as unknown as TrackPlan;
  const draft = { title: 'Paper Boats', bpm: '120', pickupBeats: 0, lyrics: '', timeSignature: '4/4', chart: null };
  const t = {
    plan: p, meter, num: 4, perBeat: 1, tick: 0, now: 0, len: 30, playing: false, preview: null, hasFile: true, paid: true, out: 'stereo',
    draft, edit: { draft, set: vi.fn(), setDraft: vi.fn(), loaded: {} }, sound: { ms, click: null, stereo: false },
    cur: { current: p }, bar1Ref: { current: null }, put: vi.fn(), seek: vi.fn(), setPreview: vi.fn(), msAt: () => 0,
  };
  return t as unknown as Track & { put: ReturnType<typeof vi.fn>; setPreview: ReturnType<typeof vi.fn> };
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const earlier = 'One beat earlier';
const later = 'One beat later';
/** The tempo's card, open by its own row. */
const open = () => fireEvent.click(document.querySelector('[data-tempo="0"] button')!);

Element.prototype.scrollIntoView = () => {};

describe('“Not in time” takes him to the 1', () => {
  const scrolled: { el: Element; behavior?: string }[] = [];
  const run = (calm: boolean, already: boolean) => {
    scrolled.length = 0;
    Element.prototype.scrollIntoView = function (this: Element, o?: boolean | ScrollIntoViewOptions) {
      scrolled.push({ el: this, behavior: typeof o === 'object' ? o.behavior : undefined });
    };
    window.matchMedia = ((q: string) => ({ matches: calm && q.includes('reduced-motion'), addEventListener() {}, removeEventListener() {} })) as never;
    render(<TrackTempo track={track()} />);
    if (already) open();
    fireEvent.click(button('Not in time'));
    const row = screen.getByRole('group', { name: 'Move the 1' });
    expect(scrolled.map((s) => s.el)).toEqual([row]);
    expect(document.activeElement).toBe(row);
    // The BPM's card open right under it.
    expect(row.nextElementSibling!.contains(button('Slower by 1'))).toBe(true);
    // The 1 first, the BPM after it.
    expect(button(earlier).compareDocumentPosition(button('Slower by 1')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  };
  it('the 1 in sight and in hand, the BPM open right after it', () => {
    run(false, false);
    expect(scrolled[0].behavior).toBe('smooth');
  });
  it('the same with the card already open, with no movement if the phone asks', () => {
    run(true, true);
    expect(scrolled[0].behavior).toBe('auto');
  });
});

describe('what can be wrong is said, once', () => {
  it('a tempo found in the file, not confirmed', () => {
    const { container } = render(<TrackTempo track={track()} />);
    expect(container.textContent).toContain('The app can get the tempo wrong. Press Play: the high click should fall on the first beat of each bar.');
    expect(container.textContent).not.toContain('beat off');
    expect(container.textContent!.match(/high click/g)).toHaveLength(1);
  });
  it('also while it asks which one it is', () => {
    const { container } = render(<TrackTempo track={track({ file: 'x' })} />);
    expect(container.textContent!.match(/get the tempo wrong/g)).toHaveLength(1);
  });
  it('not once confirmed, nor for a tempo set by hand', () => {
    const done = render(<TrackTempo track={track({ ok: { grid: true, sections: false, lyrics: false } })} />);
    expect(done.container.textContent).not.toContain('get the tempo wrong');
    cleanup();
    const hand = render(<TrackTempo track={track({ from: 'hand' })} />);
    expect(hand.container.textContent).not.toContain('get the tempo wrong');
  });
});

describe('a step by a beat stays on a beat', () => {
  const put = (t: ReturnType<typeof track>) => t.put.mock.calls[0][0] as TrackPlan;
  const press = (t: ReturnType<typeof track>, name: string) => {
    render(<TrackTempo track={t} />);
    fireEvent.click(button(name));
    return put(t);
  };
  it('one beat earlier before the file starts: the same beat of the bar, one bar on', () => {
    const t = track();
    expect(press(t, earlier).bar1).toBe(1800);
    expect(screen.getByRole('status').textContent).toContain('the same beat of another bar');
    // A tempo only listened to has its own click: it stops being the one heard.
    expect(t.setPreview).toHaveBeenCalledWith(null);
  });
  it('with room, one beat and nothing said', () => {
    expect(press(track({ bar1: 800, segments: [{ at: 800, bpm: 120 }] }), earlier).bar1).toBe(300);
    expect(screen.queryByRole('status')).toBeNull();
  });
  it('the other end: past the middle of the file, one bar back', () => {
    expect(press(track({ bar1: 2300, segments: [{ at: 2300, bpm: 120 }] }, 5000), later).bar1).toBe(800);
  });
  it('a change along the way stays a beat earlier, one bar less counted', () => {
    const got = press(track({ segments: [{ at: 300, bpm: 120 }, { at: 16_300, bpm: 100 }], marks: [300, 16_300] }), earlier);
    expect(got.bar1).toBe(1800);
    expect(got.marks).toEqual([1800, 15_800]);
  });
  it('a touch has nowhere to go before the start', () => {
    render(<TrackTempo track={track({ bar1: 0, segments: [{ at: 0, bpm: 120 }] })} />);
    expect(button('A touch earlier')).toBeDisabled();
  });
});

describe('the row of the 1', () => {
  const where = () => document.querySelector('[data-move-one] [aria-live]')!.textContent;
  it('always there for a song with a file, once, with Hear bar 1 and no Pickup', () => {
    const { container } = render(<TrackTempo track={track()} />);
    expect(screen.getAllByRole('group', { name: 'Move the 1' })).toHaveLength(1);
    expect(container.textContent).not.toContain('Pickup');
    open();
    expect(screen.getAllByRole('button', { name: earlier })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Hear bar 1' })).toHaveLength(1);
    expect(document.querySelector('[data-tempo]')!.contains(button(earlier))).toBe(false);
    // Where Pickup was: after the answer, before Time.
    const row = screen.getByRole('group', { name: 'Move the 1' });
    expect(button('Not in time').compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(row.compareDocumentPosition(screen.getByLabelText('Time signature')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it('says where bar 1 starts, a touch included', () => {
    render(<TrackTempo track={track()} />);
    expect(where()).toBe('Bar 1 starts at 0:00.3');
    cleanup();
    render(<TrackTempo track={track({ bar1: 62_510, segments: [{ at: 62_510, bpm: 120 }] }, 200_000)} />);
    expect(where()).toBe('Bar 1 starts at 1:02.51');
  });
  it('a song with no file has no 1 to move', () => {
    const t = track();
    (t as { hasFile: boolean }).hasFile = false;
    render(<TrackTempo track={t} />);
    expect(screen.queryByRole('group', { name: 'Move the 1' })).toBeNull();
  });
});
