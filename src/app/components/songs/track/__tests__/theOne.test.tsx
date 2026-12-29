/**
 * A musician could not move the 1: “Not in time” opened the tempo's card above, out of sight, and what he saw under it
 * was Pickup, which only says how early the band comes in. Where Pickup was, the 1 is moved.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { songMeter, type Meter } from '@/lib/meter';
import { onBars } from '@/lib/track/grid';
import { firstBarBpm } from '@/lib/tempoMap';
import { changesIn, placeText, planColumns, temposOf, withTempos, type TrackPlan } from '@/lib/track/plan';
import { TrackTempo } from '../TrackTempo';
import { TrackTimeline } from '../TrackTimeline';
import type { Track } from '../useTrack';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn() } }));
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

/** The Track page's plan as useTrack keeps it: every put is one Undo step. The grid's functions are the real ones. */
const live = (plan: Partial<TrackPlan> = {}, { ms = 60_000, m = meter }: { ms?: number; m?: Meter } = {}) => {
  const base = track(plan, ms);
  const past: TrackPlan[] = [];
  const cur = base.cur;
  const bar1Ref = base.bar1Ref;
  let redraw: (p: TrackPlan) => void = () => {};
  const put = vi.fn((part: Partial<TrackPlan>) => {
    past.push(cur.current);
    cur.current = { ...cur.current, ...part };
    redraw(cur.current);
  });
  // A file of silence: real functions may listen to it.
  const sound = { ms, click: null, stereo: false, buffer: { sampleRate: 8000, numberOfChannels: 1, getChannelData: () => new Float32Array(8 * ms) } };
  const Host = () => {
    const [p, setP] = React.useState(cur.current);
    redraw = setP;
    return <TrackTempo track={{ ...base, plan: p, meter: m, num: m.num, sound, put, cur, bar1Ref } as unknown as Track} />;
  };
  render(<Host />);
  return {
    put,
    get plan() {
      return cur.current;
    },
    press: (name: string, times = 1) => {
      for (let i = 0; i < times; i++) fireEvent.click(button(name));
    },
    drag: (to: number) => act(() => bar1Ref.current!(to)),
    undo: () =>
      act(() => {
        cur.current = past.pop()!;
        redraw(cur.current);
      }),
  };
};
const starts = (p: TrackPlan, m: Meter = meter) => temposOf(p, m).map((x) => Math.round(x.ms));
const speeds = (p: TrackPlan, m: Meter = meter) => temposOf(p, m).map((x) => Math.round(x.bpm));
const touchEarlier = 'A touch earlier';
const touchLater = 'A touch later';
const startsHere = 'The file starts here: the 1 can’t go any earlier.';
const endsThere = 'The 1 can’t go any later.';
const at = (...list: [number, number][]) => list.map(([a, bpm]) => ({ at: a, bpm }));

const SHAPES: [string, Partial<TrackPlan>][] = [
  ['one tempo', {}],
  ['a change at bar 2', { segments: at([300, 120], [2300, 100]) }],
  ['two changes with marks', { segments: at([300, 120], [2300, 100], [4300, 140]), marks: [300, 2300, 4300] }],
  ['three changes', { segments: at([300, 120], [1800, 140], [3467, 100], [8267, 120]) }],
  ['a song played by hand', { segments: at([300, 120], [4300, 121.4], [8300, 118.8], [12_300, 120.6], [16_300, 119.2]) }],
];

describe('the 1 moves over what is in the file, and nothing else does', () => {
  describe.each(SHAPES)('%s', (_, shape) => {
    it('any mix of steps is undone by the opposite ones: the same bar 1, the same tempos', () => {
      const x = live(shape);
      const was = x.plan;
      const read = temposOf(was, meter).map((t) => [Math.round(t.ms), t.bpm]);
      const mix = [later, later, later, earlier, later, touchLater, later, later, later, later, later, later, later, earlier, later, later];
      const back: Record<string, string> = { [later]: earlier, [earlier]: later, [touchLater]: touchEarlier, [touchEarlier]: touchLater };
      for (const name of mix) x.press(name);
      expect(x.plan.segments).toEqual(was.segments);
      for (const name of [...mix].reverse()) x.press(back[name]);
      expect(x.plan.bar1).toBe(was.bar1);
      expect(x.plan.segments).toEqual(was.segments);
      expect(x.plan.bpm).toBe(was.bpm);
      expect(temposOf(x.plan, meter).map((t) => [Math.round(t.ms), t.bpm])).toEqual(read);
    });
    it('a drag leaves the file’s tempos where they are', () => {
      const x = live(shape);
      x.drag(800);
      expect(x.plan.bar1).toBe(800);
      expect(x.plan.segments).toEqual(shape.segments ?? at([300, 120]));
    });
  });

  /** A file that says it: a hit on every beat, 120 from 0:00.8, 100 from 0:02.8; and the plan the app's own finder makes of it. */
  const found = () => {
    const rate = 8000;
    const data = new Float32Array(rate * 30);
    for (let ms = 800; ms < 30_000; ms += ms < 2800 ? 500 : 600) {
      for (let k = 0; k < 400; k++) data[Math.round((ms / 1000) * rate) + k] = (1 - k / 400) * (k % 2 ? -0.8 : 0.8);
    }
    const sound = { ms: 30_000, stereo: false, click: null, peaks: new Float32Array(0), buffer: { sampleRate: rate, numberOfChannels: 1, length: data.length, getChannelData: () => data } };
    const made = onBars(sound as never, { bpm: 120, bar1: 800, segments: at([800, 120], [2800, 100]), marks: [800, 2800] }, meter)!;
    expect(made.marks).toHaveLength(2);
    expect(Math.abs(made.marks![1] - 2800)).toBeLessThan(5);
    return made;
  };
  it('a change at bar 2 stays where it is heard, a beat either way', () => {
    for (const name of [later, earlier]) {
      const made = found();
      const change = made.marks![1];
      const x = live({ ...made, bar1: 800 });
      x.press(name);
      expect(temposOf(x.plan, meter).map((t) => t.ms)).toEqual([x.plan.bar1, change]);
      expect(speeds(x.plan)).toEqual([120, 100]);
      // Writing the tempos again (any edit of one) leaves it there too.
      expect(withTempos(temposOf(x.plan, meter), x.plan.bar1, meter).marks![1]).toBeCloseTo(change, 6);
      cleanup();
    }
  });
  it('two and three changes, and their marks, the same', () => {
    for (const [segments, marks] of [
      [at([300, 120], [2300, 100], [4300, 140]), [300, 2300, 4300]],
      [at([300, 120], [1800, 140], [3467, 100], [8267, 120]), [300, 1800, 3467, 8267]],
    ] as const) {
      const x = live({ segments: [...segments], marks: [...marks] });
      x.press(later);
      expect(starts(x.plan)).toEqual([800, ...segments.slice(1).map((s) => s.at)]);
      expect(speeds(x.plan)).toEqual(segments.map((s) => s.bpm));
      x.press(earlier);
      expect(starts(x.plan)).toEqual(segments.map((s) => s.at));
      cleanup();
    }
  });
  it('the 1 past a change: one tempo from there, and it is back when the 1 is', () => {
    const x = live({ segments: at([300, 120], [2300, 100]), marks: [300, 2300] });
    x.press(later, 4);
    expect(x.plan.bar1).toBe(2300);
    expect(speeds(x.plan)).toEqual([100]);
    expect(changesIn(x.plan)).toBe(0);
    expect(x.plan.bpm).toBeCloseTo(100, 2);
    x.press(earlier, 4);
    expect(starts(x.plan)).toEqual([300, 2300]);
    expect(speeds(x.plan)).toEqual([120, 100]);
    expect(x.plan.bpm).toBe(120);
  });
  it('a beat of a played song is the beat as played there', () => {
    const x = live({ segments: at([300, 120], [800, 100], [1400, 120]) });
    x.press(later, 2);
    expect(x.plan.bar1).toBeCloseTo(1400, 3);
    x.press(earlier, 2);
    expect(x.plan.bar1).toBe(300);
  });
});

describe('uneven bars step by the eighth', () => {
  const stepped = (time: string, bpm = 120) => {
    const m = songMeter({ timeSignature: time, chart: null });
    const x = live({ bpm, bar1: 3000, segments: at([3000, bpm]) }, { m });
    x.press(later);
    const by = x.plan.bar1 - 3000;
    x.press(earlier);
    expect(x.plan.bar1).toBe(3000);
    cleanup();
    return by;
  };
  it.each(['5/8', '7/8'])('%s', (time) => expect(stepped(time)).toBe(250));
  it.each([['4/4', 500], ['3/4', 500], ['6/8', 500], ['12/8', 500], ['9/8', 500]])('%s by its beat', (time, by) => expect(stepped(time, 120)).toBe(by));
});

describe('the ends', () => {
  it('less than a beat before the 1: no earlier, and it says why until there is room', () => {
    const x = live();
    expect(button(earlier)).toBeDisabled();
    expect(screen.getByRole('status').textContent).toBe(startsHere);
    x.press(later);
    expect(button(earlier)).not.toBeDisabled();
    expect(screen.queryByRole('status')).toBeNull();
    x.press(earlier);
    expect(screen.getByRole('status').textContent).toBe(startsHere);
    // However it is moved.
    x.drag(900);
    expect(screen.queryByRole('status')).toBeNull();
    x.undo();
    expect(screen.getByRole('status').textContent).toBe(startsHere);
  });
  it('the other end: no later', () => {
    const x = live({ bar1: 2300, segments: at([2300, 120]) }, { ms: 5000 });
    expect(button(later)).toBeDisabled();
    expect(screen.getByRole('status').textContent).toBe(endsThere);
    x.press(earlier);
    expect(button(later)).not.toBeDisabled();
    expect(screen.queryByRole('status')).toBeNull();
  });
  it('what can’t move changes nothing: no Undo step, nothing by hand', () => {
    const x = live({ bar1: 0, segments: at([0, 120]) }, { ms: 5000 });
    expect(button(touchEarlier)).toBeDisabled();
    x.drag(-10);
    x.drag(0);
    expect(x.put).not.toHaveBeenCalled();
    x.drag(9000);
    expect(x.plan.bar1).toBe(2500);
    x.put.mockClear();
    x.drag(2510);
    expect(x.put).not.toHaveBeenCalled();
  });
  it('a 1 found past the middle is not thrown back by a touch later', () => {
    const x = live({ bar1: 4000, segments: at([4000, 120]) }, { ms: 5000 });
    x.drag(4010);
    expect(x.plan.bar1).toBe(4000);
    expect(x.put).not.toHaveBeenCalled();
  });
});

describe('moving the 1 confirms nothing', () => {
  it('the tempo found in the file is still to be checked, and the warning stays', () => {
    const x = live();
    x.press(later);
    expect(x.plan.from).toBe('audio');
    expect(x.plan.ok.grid).toBe(false);
    expect(document.querySelector('[data-can-be-wrong]')).not.toBeNull();
  });
  it('a tempo that was a click’s is by hand, as before', () => {
    const x = live({ from: 'click' });
    x.press(later);
    expect(x.plan.from).toBe('hand');
  });
  it('sections and lines confirmed move with the 1, and one Undo puts all back', () => {
    const sections = [{ name: 'Verse', bars: 4, lines: [{ i: 0, t: 0 }] }];
    const x = live({ sections, ok: { grid: true, sections: true, lyrics: true } });
    const was = x.plan;
    x.press(later);
    expect(x.put).toHaveBeenCalledTimes(1);
    expect(x.plan.sections).toBe(was.sections);
    expect(x.plan.ok).toEqual(was.ok);
    x.undo();
    expect(x.plan).toBe(was);
  });
});

describe('an edit keeps what is before the 1', () => {
  const plan = () => ({ segments: at([300, 120], [2300, 100], [16_300, 140]), marks: [300, 2300, 16_300] });
  const row = (i: number) => fireEvent.click(document.querySelector(`[data-tempo="${i}"] button`)!);
  /** The 1 dragged past the change at 0:02.3, one edit, the 1 back. */
  const past = (edit: (x: ReturnType<typeof live>) => void) => {
    const x = live(plan());
    x.drag(2800);
    edit(x);
    const after = speeds(x.plan);
    x.drag(300);
    return { after, x };
  };
  it('a change removed', () => {
    const { after, x } = past((t) => {
      row(1);
      t.press('Remove');
    });
    expect(after).toEqual([100]);
    expect(starts(x.plan)).toEqual([300, 2300]);
    expect(speeds(x.plan)).toEqual([120, 100]);
    expect(x.plan.segments).toEqual(at([300, 120], [2300, 100]));
  });
  it('the BPM from bar 1 nudged: it is the passed change’s own tempo', () => {
    const { after, x } = past((t) => {
      row(0);
      t.press('Faster by 1');
    });
    expect(after).toEqual([101, 140]);
    // The change after keeps its bar, a little earlier in the file now.
    expect(starts(x.plan)).toEqual([300, 2300, 16_166]);
    expect(speeds(x.plan)).toEqual([120, 101, 140]);
    expect(x.plan.segments[0]).toEqual({ at: 300, bpm: 120 });
  });
});

describe('two changes are never one', () => {
  // Changes at 0:02.3 and 0:04.7, the 1 moved three beats later: both fall before the second bar line after it.
  const plan = () => ({ bar1: 1800, segments: at([300, 120], [2300, 100], [4700, 140]), marks: [1800, 2300, 4700] });
  it('a change inside bar 1 is not called bar 2', () => {
    const p = track(plan()).plan;
    const tempos = temposOf(p, meter);
    expect(tempos.map((x) => x.bar)).toEqual([0, 0, 1]);
    expect(placeText(tempos[1].tick, meter, ((k: string, v?: Record<string, unknown>) => k.replace(/\{(\w+)\}/g, (_, n) => String(v![n]))) as never)).toBe('Bar 1, beat 2');
  });
  it('their flags on the drawing have keys of their own', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const base = track({ ...plan(), segments: at([300, 120], [4300, 100], [4700, 140]), marks: [1800, 4300, 4700] });
    const t = {
      ...base, tab: 'tempo', starts: [], all: [], lines: [], sel: 0, ear: null,
      sound: { ms: 60_000, click: null, stereo: false, peaks: new Float32Array(0) },
    } as unknown as Track;
    const { container } = render(<TrackTimeline track={t} />);
    expect(container.querySelectorAll('[data-flag]')).toHaveLength(2);
    expect(errors.mock.calls.flat().join(' ')).not.toContain('same key');
    errors.mockRestore();
  });
});

describe('a 1 a hair before a change', () => {
  it.each([2300, 2300.4])('one tempo in the list and in the count-in (the 1 at %s)', (bar1) => {
    const p = { ...track({ bar1, segments: at([300, 120], [2300.4, 100]), marks: [bar1, 2300.4] }).plan, file: 'https://x.test/a.wav', ok: { grid: true, sections: false, lyrics: false }, track: 1, click: 1, key: '' } as TrackPlan;
    const saved = planColumns({ audio_url: p.file, bpm: 120, time_signature: '4/4' } as never, {}, p);
    const said = firstBarBpm({ bpm: 120, tempoMap: saved.tempo_map, audio: p.file, firstDownbeatMs: saved.first_downbeat_ms as number }, { marks: true });
    expect(said).toBe(temposOf(p, meter)[0].bpm);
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
