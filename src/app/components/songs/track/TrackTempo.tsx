/** Track, first step: is the click in time? Tempo, bar 1, the changes along the way. */
import React from 'react';
import { ChevronDown, Pause, Play, Plus, Trash2 } from '@/app/components/icons';
import { PillButton, Selector } from '@/app/components/bw';
import { IconButton } from '@/app/components/bw/Screen';
import { cn } from '@/app/components/ui/utils';
import { clockFileText, clockFromClick, clockFromMidi } from '@/lib/clockFiles';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { scaledTime } from '@/lib/songClock';
import { accentClash, findGrid, heardOf, sameTempo, type FoundGrid } from '@/lib/track/grid';
import { bar1Step, barsIn, beatNote, bpmNumber, changesIn, marksBefore, placeText, temposOf, tempoLabel, withTempos, type Tempo, type TrackPlan } from '@/lib/track/plan';
import { sectionsFrom } from '@/lib/track/sections';
import { CARD, Head, Label, Small, Steps } from './parts';
import { TimeField } from './TimeField';
import type { Track } from './useTrack';
import { pickerAccept } from '@/lib/filePick';

const MIN = 30;
const MAX = 240;
const inRange = (v: number) => Math.min(MAX, Math.max(MIN, Math.round(v * 100) / 100));
/** A tap this long after the last one starts again. */
const TAP_GAP_MS = 2500;
/** Heard from a little before. */
const LEAD_MS = 1500;
/** m:ss, small beside the bar. */
const clockText = (ms: number) => `${Math.floor(Math.max(0, ms) / 60000)}:${String(Math.floor((Math.max(0, ms) / 1000) % 60)).padStart(2, '0')}`;

/** Typed whole or with a decimal; the buttons go by one. */
const Bpm: React.FC<{ value: number; onChange: (v: number) => void }> = ({ value, onChange }) => {
  const [text, setText] = React.useState<string | null>(null);
  const done = () => {
    const v = Number((text ?? '').replace(',', '.'));
    if (text != null && v >= MIN && v <= MAX && text !== bpmNumber(value)) onChange(v);
    setText(null);
  };
  return (
    <input
      aria-label="BPM"
      inputMode="decimal"
      value={text ?? bpmNumber(value)}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      className="w-14 h-11 text-center bg-transparent rounded-[8px] tabular-nums"
    />
  );
};

export const TrackTempo: React.FC<{ track: Track }> = ({ track }) => {
  const t = useT();
  const { plan, meter, num, sound, draft, edit, hasFile } = track;
  const tempos = temposOf(plan, meter);
  const real = tempos[0].bpm;
  const moves = changesIn(plan) > 0;
  const [open, setOpen] = React.useState<number | null>(plan.from === 'none' ? 0 : null);
  const [taps, setTaps] = React.useState<number[]>([]);
  const [offer, setOffer] = React.useState(false);

  /** By hand: what was read in the file is not what it says any more. */
  const byHand = (p: Partial<TrackPlan>) => track.put({ from: 'hand', ...p });
  /** An edit keeps what is before the 1. */
  const written = (list: Tempo[]) => withTempos(list, track.cur.current.bar1, meter, marksBefore(track.cur.current));
  const setTempos = (list: Tempo[]) => byHand(written(list));
  const setBpm = (i: number, value: number) => {
    const bpm = inRange(value);
    const passed = marksBefore(track.cur.current);
    setTempos(
      temposOf(track.cur.current, meter).map((x, k) => {
        if (k !== i) return x;
        // With the 1 past a change, the tempo from bar 1 is that change's: it is the one set, and what came before stays.
        const from = !i && passed.length ? Math.max(...passed) : x.ms;
        return { ...x, bpm, segs: [...(from < x.ms ? x.segs.filter((s) => s.at < from - 0.5) : []), { at: from, bpm }] };
      }),
    );
    if (!hasFile) edit.setDraft((d) => ({ ...d, bpm: String(Math.round(bpm)) }));
  };
  /** The 1 can be anywhere in the first half of the file. */
  const top = sound.ms / 2;
  /** Only the 1 moves, the bars and the lines with it: the file's tempos and their changes stay where they are heard. */
  const moveBar1 = (ms: number) => {
    const was = track.cur.current;
    // A 1 found past the middle stays there, or comes back.
    const bar1 = Math.max(0, Math.min(Math.max(top, was.bar1), ms));
    if (Math.abs(bar1 - was.bar1) < 0.001) return;
    const tempos = temposOf(was, meter);
    const marks = [bar1, ...(was.marks?.length ? was.marks : tempos.map((x) => x.ms)).slice(1)];
    const now = temposOf({ ...was, bar1, marks }, meter);
    // A tempo only being listened to has its own click: the one heard must be the one being moved.
    track.setPreview(null);
    track.put({
      bar1,
      marks,
      // The 1 past a change, or back before it: the tempo from bar 1 is another one.
      ...(now.length !== tempos.length ? { bpm: now[0].bpm } : {}),
      // Moving the 1 confirms nothing: a tempo found in the file is still to be checked.
      ...(was.from === 'audio' ? {} : { from: 'hand' as const }),
    });
  };
  track.bar1Ref.current = hasFile && !offer ? moveBar1 : null;
  /** A beat earlier (-1) or later (1). Null: no room for a whole one. */
  const beatTo = (way: -1 | 1) => {
    const to = bar1Step(plan, meter, way);
    return to > -0.001 && to <= (way < 0 ? Math.max(top, plan.bar1) : top) + 0.001 ? Math.max(0, to) : null;
  };
  const [early, late] = [beatTo(-1), beatTo(1)];
  const stuck =
    early == null ? t('The file starts here: the 1 can’t go any earlier.') : late == null ? t('The 1 can’t go any later.') : null;

  // ── Not in time ──
  /** The 1 or the BPM: both brought into sight, the moving of the 1 first and in hand. */
  const oneRef = React.useRef<HTMLDivElement>(null);
  const first = React.useRef<HTMLLIElement>(null);
  const [wrong, setWrong] = React.useState(false);
  const [asks, setAsks] = React.useState(0);
  const notInTime = () => {
    setOpen(0);
    setWrong(true);
    setTaps([]);
    if (!track.playing) track.seek(Math.max(0, tempos[0].ms));
    setAsks((n) => n + 1);
  };
  React.useEffect(() => {
    // With no file there is no 1 to move: the tempo itself.
    const to = oneRef.current ?? first.current;
    if (!asks || !to) return;
    const calm = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    to.scrollIntoView?.({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
    (oneRef.current ?? to.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
  }, [asks]);

  // ── Changes along the way ──
  /** The whole bars around a change; one heard in the middle of a bar goes to either side first. */
  const before = (x: Tempo) => Math.ceil(x.tick / num - 0.01) - 1;
  const after = (x: Tempo) => Math.floor(x.tick / num + 0.01) + 1;
  const moveChange = (i: number, bar: number) => setTempos(tempos.map((x, k) => (k === i ? { ...x, bar, tick: bar * num } : x)));
  const hereBar = Math.max(1, Math.round(track.tick / num));
  const canAdd = hereBar < track.len - 1 && tempos.every((x) => x.bar !== hereBar);
  const addChange = () => {
    const k = tempos.filter((x) => x.bar < hereBar).length;
    const p = tempos[k - 1];
    const at = track.msAt(hereBar * num);
    const bpm = [...p.segs].reverse().find((x) => x.at <= at)?.bpm ?? p.bpm;
    const rest = p.segs.filter((x, i) => i > 0 && x.at > at);
    setTempos([
      ...tempos.slice(0, k - 1),
      { ...p, segs: p.segs.filter((x, i) => !i || x.at < at) },
      { bar: hereBar, tick: hereBar * num, bpm, ms: at, segs: [{ at, bpm }, ...rest] },
      ...tempos.slice(k),
    ]);
    setOpen(k);
  };
  const removeChange = (i: number) => {
    setOpen(null);
    setTempos(tempos.filter((_, k) => k !== i));
  };
  /** From two bars before a change, or a moment before bar 1. */
  const hear = (i: number) => {
    track.setPreview(null);
    track.setClickOn(true);
    track.go(Math.max(0, track.msAt((tempos[i].bar - (i ? 2 : 0)) * num) - (i ? 0 : LEAD_MS)));
  };
  /** Counted double or half: the changes along the way stay. */
  const scale = (by: number) => {
    const bpm = Math.round(real * by * 10) / 10;
    if (bpm < MIN || bpm > MAX) return;
    if (!hasFile) return setBpm(0, bpm);
    const next = scaledTime({ segments: plan.segments, bar1: plan.bar1, source: 'audio' }, by);
    if (next) byHand({ bpm: next.segments.length === 1 ? next.segments[0].bpm : bpm, segments: next.segments });
  };
  const tap = (i: number) => {
    const at = performance.now();
    const list = [...taps.filter((x) => at - x < 9000), at].filter((x, k, all) => k === 0 || x - all[k - 1] < TAP_GAP_MS);
    haptic.tap();
    setTaps(list);
    if (list.length > 3) setBpm(i, Math.round((600000 * (list.length - 1)) / (list[list.length - 1] - list[0])) / 10);
  };

  // ── Which one is it: each can be heard before it is chosen ──
  const heard = hasFile ? heardOf(plan.file) : null;
  const [ways, setWays] = React.useState<number[]>(() => (!plan.ok.grid && heard && !heard.sure ? heard.tempos.filter((b) => !sameTempo(b, real)) : []));
  const made = React.useRef(new Map<number, FoundGrid>());
  /** What is being listened for: a tempo, or 0 for the whole file. */
  const [asked, setAsked] = React.useState<{ bpm: number; part: number } | null>(null);
  const [said, setSaid] = React.useState<string | null>(null);
  const listening = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => listening.current?.abort(), []);
  const cancel = () => {
    listening.current?.abort();
    listening.current = null;
    setAsked(null);
  };
  /** Null: stopped. */
  const listen = async (as?: number): Promise<FoundGrid | null> => {
    const known = as ? made.current.get(as) : null;
    if (known) return known;
    cancel();
    const run = (listening.current = new AbortController());
    setAsked({ bpm: as ?? 0, part: 0 });
    try {
      const got = await findGrid(sound, plan.file, as ? null : Number(draft.bpm) || null, meter, {
        as,
        signal: run.signal,
        onPart: (part) => listening.current === run && setAsked({ bpm: as ?? 0, part }),
      });
      if (as) made.current.set(as, got);
      return listening.current === run ? got : null;
    } catch {
      return null;
    } finally {
      if (listening.current === run) cancel();
    }
  };
  const hearWay = async (bpm: number) => {
    track.stop();
    const got = await listen(bpm);
    if (!got) return;
    track.setPreview(got);
    track.go(Math.max(0, got.bar1 - LEAD_MS));
  };
  const use = async (bpm: number) => {
    const got = await listen(bpm);
    if (!got) return;
    track.stop();
    setWays([]);
    track.put({ marks: undefined, ...got, ok: { ...track.cur.current.ok, grid: false } });
  };
  const again = async () => {
    setSaid(null);
    track.stop();
    const got = await listen();
    if (!got) return;
    if (got.from === 'none' || got.from === 'song') return setSaid(t('No clear beat in this file. Tap the tempo while it plays.'));
    const same = Math.abs(got.bpm - real) < 1 && Math.abs(got.bar1 - plan.bar1) < 40 && changesIn(got) === changesIn(plan);
    if (same) return setSaid(t('It is the same as now.'));
    const key = Math.round(got.bpm);
    made.current.set(key, got);
    setWays([key]);
  };

  // ── From the DAW ──
  const [dawOpen, setDawOpen] = React.useState(false);
  const [reading, setReading] = React.useState(false);
  const picker = React.useRef<HTMLInputElement>(null);
  const kind = React.useRef<'click' | 'midi'>('click');
  const pickFile = (k: 'click' | 'midi') => {
    kind.current = k;
    if (!picker.current) return;
    picker.current.accept = pickerAccept(k === 'click' ? 'audio/*' : '.mid,.midi,audio/midi,audio/x-midi') ?? '';
    picker.current.click();
  };
  const readFile = async (f: File) => {
    setSaid(null);
    setReading(true);
    const got = await (kind.current === 'click' ? clockFromClick(f, Number(draft.bpm) || null) : clockFromMidi(f, meter));
    setReading(false);
    if ('problem' in got) return setSaid(clockFileText(got.problem, t));
    const { segments, bar1 } = got.time;
    if (!segments.length) return;
    haptic.confirm();
    setWays([]);
    track.put({ bpm: segments[0].bpm, segments, marks: undefined, bar1: bar1 ?? plan.bar1, from: 'file', ok: { ...track.cur.current.ok, grid: false } });
    setSaid(t('Read from your file. Hear bar 1: if the file starts somewhere else, move the 1.'));
  };

  // ── Confirmed ──
  /** The sections as the app made them for a tempo: nobody touched them, so another tempo makes them again. */
  const sectionsAt = (p: Pick<TrackPlan, 'bpm' | 'bar1' | 'segments'>) => sectionsFrom(draft, meter, p.bpm, hasFile ? barsIn(p, sound.ms, meter) : null);
  const ownSections = React.useRef<string | null>(null);
  if (ownSections.current == null) ownSections.current = !plan.ok.sections && JSON.stringify(sectionsAt(plan)) === JSON.stringify(plan.sections) ? JSON.stringify(plan.sections) : '';
  const songBpm = Number(draft.bpm) || null;
  /** The song says another tempo: which one is right is asked, not decided here. */
  const [clash, setClash] = React.useState(false);
  const confirm = (writeBpm: boolean) => {
    const list = temposOf(track.cur.current, meter);
    // A change to the same tempo is no change.
    const kept = list.filter((x, i) => !i || x.segs.length > 1 || Math.abs(x.bpm - list[i - 1].bpm) >= 0.3);
    track.put({ ...(kept.length < list.length ? written(kept) : {}), ok: { ...track.cur.current.ok, grid: true } });
    if (JSON.stringify(track.cur.current.sections) === ownSections.current) track.put({ sections: sectionsAt(track.cur.current) });
    if (writeBpm) edit.setDraft((d) => ({ ...d, bpm: String(Math.round(real)) }));
    track.setPreview(null);
    setOpen(null);
    setClash(false);
    setWays([]);
    track.done();
    if (hasFile && sound.stereo && !sound.click && track.out === 'stereo' && !track.asked) setOffer(true);
    else track.setTab('sections');
  };
  const yes = () => {
    if (hasFile && songBpm && !sameTempo(songBpm, real)) setClash(true);
    else confirm(true);
  };

  if (offer)
    return (
      <>
        <Head title={t('Add a click track?')}>{t('The tempo is set, so the app can play a click in time with this track.')}</Head>
        <Sides song={draft.title} />
        <div className="flex flex-col gap-2">
          <PillButton
            onClick={() => {
              if (!track.chooseOutput('split')) return;
              setOffer(false);
              track.setTab('sections');
            }}
          >
            {t('Add click')}
          </PillButton>
          <PillButton
            variant="outline"
            onClick={() => {
              track.chooseOutput('stereo');
              setOffer(false);
              track.setTab('sections');
            }}
          >
            {t('Keep stereo')}
          </PillButton>
        </div>
        <Small>{track.paid ? t('Only for you, on this device. Change it any time in Sound.') : t('The click comes with Pro. Without it, the track plays in stereo.')}</Small>
      </>
    );

  const from = (() => {
    if (!hasFile) return t('With no file, the bars go at the song’s tempo.');
    if (plan.from === 'none') return t('No clear beat in this file. Tap the tempo while it plays.');
    if (plan.from === 'click') return sound.click?.side === 'left' ? t('Read from the click on the left.') : t('Read from the click on the right.');
    if (plan.from === 'file') return t('Read from your file.');
    // What can be wrong about it is said once, beside “In time”.
    if (plan.from === 'audio') return t('Found in the file.');
    if (plan.from === 'song') return t('The song’s own tempo, placed on the file.');
    return t('Set by hand.');
  })();
  /** A tempo read by ear, not confirmed yet: said beside the answer. */
  const canBeWrong = plan.from === 'audio' && !plan.ok.grid ? (
    <p className="bw-body-md" data-can-be-wrong>
      {t('The app can get the tempo wrong. Press Play: the high click should fall on the first beat of each bar.')}
    </p>
  ) : null;
  const accents = hasFile && sound.click ? accentClash(sound.click.levels, meter.time) : null;
  const whole = (x: Tempo) => Math.abs(x.tick - x.bar * num) < 0.5;
  const placeOfChange = (x: Tempo) => (whole(x) ? t('Bar {n}', { n: x.bar + 1 }) : placeText(x.tick, meter, t));
  const unit = beatNote(meter);
  const wayRow = (bpm: number | null) => {
    const on = track.playing && (bpm == null ? !track.preview : track.preview === made.current.get(bpm));
    const busy = bpm != null && asked?.bpm === bpm;
    const name = tempoLabel(bpm ?? real, meter);
    // The BPM written on the song, kept as a choice: it isn't what the file says.
    const written = Number(draft.bpm);
    const songs = bpm != null && written > 0 && sameTempo(bpm, written);
    return (
      <div key={bpm ?? 'now'} data-way={bpm ?? 'now'} className="flex items-center gap-3 min-h-14">
        <IconButton label={on ? t('Pause') : t('Listen to {name}', { name })} icon={on ? <Pause /> : <Play />} disabled={busy} onClick={() => (on ? track.stop() : bpm == null ? hear(0) : void hearWay(bpm))} />
        <span className="flex-1 min-w-0 flex flex-col">
          <span className="bw-body-lg font-medium tabular-nums">{name}</span>
          <span className="bw-body-sm text-muted-foreground" aria-live="polite">
            {busy ? t('Listening, {n}%', { n: Math.round((asked?.part ?? 0) * 100) }) : bpm == null ? t('As it is now') : songs ? t('The song’s tempo') : t('Heard in the file')}
          </span>
        </span>
        <PillButton
          size="md"
          variant={bpm == null || songs ? 'outline' : 'primary'}
          fullWidth={false}
          onClick={() => {
            if (bpm != null) return void use(bpm);
            track.stop();
            setWays([]);
          }}
        >
          {bpm == null ? t('Keep') : t('Use')}
        </PillButton>
      </div>
    );
  };

  /** Where the 1 is in the file: tenths, a hundredth only where a touch leaves one, so every tap changes it. */
  const cs = Math.round(plan.bar1 / 10);
  const oneAt = `${Math.floor(cs / 6000)}:${((cs % 6000) / 100).toFixed(2).padStart(5, '0')}`.replace(/0$/, '');
  const moveOne = hasFile && (
    <div ref={oneRef} data-move-one role="group" aria-label={t('Move the 1')} tabIndex={-1} className={cn(CARD, 'px-4 py-1 scroll-mt-3 divide-y divide-border')}>
      <Steps what={t('Move the 1')} hint={t('Bar 1 starts at {time}', { time: oneAt })} less={t('One beat earlier')} more={t('One beat later')} atMin={early == null} atMax={late == null} onLess={() => moveBar1(early!)} onMore={() => moveBar1(late!)} />
      <Steps what={t('By a touch')} less={t('A touch earlier')} more={t('A touch later')} atMin={plan.bar1 <= 0} atMax={plan.bar1 >= top} onLess={() => moveBar1(plan.bar1 - 10)} onMore={() => moveBar1(plan.bar1 + 10)} />
      {stuck && <p role="status" className="bw-body-md py-2">{stuck}</p>}
      <div className="flex flex-col items-start gap-2 py-3">
        <PillButton size="md" variant="outline" fullWidth={false} icon={<Play className="w-4 h-4" />} onClick={() => hear(0)}>{t('Hear bar 1')}</PillButton>
        <Small>{t('You can also drag the 1 on the track to the first beat.')}</Small>
      </div>
    </div>
  );
  /** After “Not in time”: the 1 first, the BPM right under it. */
  const fixing = wrong && !plan.ok.grid;

  return (
    <>
      <Head title={plan.ok.grid ? t('The tempo is set') : t('Is the click in time?')}>
        {`${moves ? t('{n} tempos', { n: tempos.length }) : tempoLabel(real, meter)}, ${meter.time}. ${from}`}
      </Head>
      {accents && (
        <p role="status" data-accents className="bw-body-md">
          {t('The click in this file is accented every {n} clicks, and Time says {time}. Check Time below.', { n: accents, time: meter.time })}
        </p>
      )}

      {ways.length > 0 && (
        <div role="group" aria-label={t('Which one is it?')} data-which className={cn(CARD, 'px-4 py-3 flex flex-col gap-1')}>
          <span className="bw-body-lg font-medium">{t('Which one is it?')}</span>
          <Small>{t('Nothing is changed yet. Listen, then choose.')}</Small>
          {canBeWrong}
          {wayRow(null)}
          {ways.map((b) => wayRow(b))}
        </div>
      )}

      {fixing && moveOne}

      <div className="flex flex-col gap-2">
        <ol className="flex flex-col gap-2" aria-label={t('Tempo')}>
          {tempos.map((x, i) => {
            const on = open === i;
            return (
              <li key={i} ref={i ? undefined : first} data-tempo={i} className={cn(CARD, 'border-2 scroll-mt-3', on ? 'border-foreground' : 'border-transparent')}>
                <button
                  type="button"
                  aria-expanded={on}
                  onClick={() => {
                    setOpen(on ? null : i);
                    setTaps([]);
                    if (!track.playing) track.seek(Math.max(0, x.ms));
                  }}
                  className="w-full min-h-14 px-4 flex items-center gap-3 text-left"
                >
                  <span className="flex-1 min-w-0 flex items-baseline gap-2">
                    <span className="bw-body-lg font-medium tabular-nums">{placeOfChange(x)}</span>
                    {hasFile && <span className="bw-label-xs text-muted-foreground tabular-nums">{clockText(x.ms)}</span>}
                  </span>
                  <span className="bw-body-lg font-medium tabular-nums">{tempoLabel(x.bpm, meter)}</span>
                  <ChevronDown aria-hidden className={cn('w-4 h-4 shrink-0 transition-transform', on && 'rotate-180')} />
                </button>
                {on && (
                  <div className="px-4 pb-3 divide-y divide-border border-t border-border">
                    {i > 0 && (
                      <Steps
                        what={t('From bar')}
                        value={whole(x) ? x.bar + 1 : '–'}
                        less={t('One bar earlier')}
                        more={t('One bar later')}
                        atMin={before(x) <= tempos[i - 1].tick / num}
                        atMax={after(x) >= (tempos[i + 1] ? tempos[i + 1].tick / num : track.len)}
                        onLess={() => moveChange(i, before(x))}
                        onMore={() => moveChange(i, after(x))}
                      />
                    )}
                    <Steps what={unit ? `${unit} =` : 'BPM'} value={<Bpm value={x.bpm} onChange={(v) => setBpm(i, v)} />} less={t('Slower by 1')} more={t('Faster by 1')} onLess={() => setBpm(i, x.bpm - 1)} onMore={() => setBpm(i, x.bpm + 1)} />
                    <div className="flex flex-wrap gap-2 py-3">
                      <Selector size="md" selected={false} action ariaLabel={t('Tap the tempo')} onClick={() => tap(i)}>{taps.length > 1 ? `${t('Tap')} · ${taps.length}` : t('Tap')}</Selector>
                      {!i && (
                        <>
                          <Selector size="md" selected={false} action onClick={() => scale(0.5)}>{t('Half')}</Selector>
                          <Selector size="md" selected={false} action onClick={() => scale(2)}>{t('Double')}</Selector>
                        </>
                      )}
                    </div>
                    {/* With a file, bar 1 is heard where the 1 is moved. */}
                    {(i > 0 || !hasFile) && (
                      <div className="flex flex-wrap items-center gap-2 pt-3">
                        <PillButton size="md" variant="outline" fullWidth={false} icon={<Play className="w-4 h-4" />} onClick={() => hear(i)}>{i ? t('Hear the change') : t('Hear bar 1')}</PillButton>
                        {i > 0 && <PillButton size="md" variant="ghost" fullWidth={false} icon={<Trash2 className="w-4 h-4" />} onClick={() => removeChange(i)}>{t('Remove')}</PillButton>}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        {hasFile && (
          <PillButton size="md" variant="outline" fullWidth={false} className="self-start max-w-full h-auto min-h-11 py-2 !whitespace-normal" icon={<Plus className="w-4 h-4" />} disabled={!canAdd} onClick={addChange}>
            {t('Tempo change at bar {n}', { n: hereBar + 1 })}
          </PillButton>
        )}
      </div>

      {clash ? (
        <div role="group" data-clash aria-label={t('Which one is it?')} className={cn(CARD, 'px-4 py-4 flex flex-col gap-3')}>
          <p className="bw-body-lg">{t('The song says {now}, this file goes at {bpm}.', { now: tempoLabel(songBpm!, meter), bpm: tempoLabel(real, meter) })}</p>
          <PillButton onClick={() => confirm(true)}>{t('Track tempo')}</PillButton>
          <PillButton variant="outline" onClick={() => confirm(false)}>{t('Song tempo')}</PillButton>
        </div>
      ) : (
        !plan.ok.grid && !ways.length && (
          <div className="flex flex-col gap-2">
            {canBeWrong ?? <Small>{t('Press Play. The high click should fall on the first beat of each bar.')}</Small>}
            <PillButton variant={track.playing || track.now ? 'primary' : 'outline'} onClick={yes}>{t('In time')}</PillButton>
            <PillButton size="md" variant="ghost" onClick={notInTime}>{t('Not in time')}</PillButton>
            {draft.timeSignature ? null : <Small>{t('Counting 3 or 6 to the bar? Change Time below.')}</Small>}
          </div>
        )
      )}

      {!fixing && moveOne}

      {/* Its own line where the two do not fit side by side. */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-28"><TimeField edit={edit} /></div>
        {hasFile && (
          <span className="ml-auto max-w-full flex flex-wrap items-center justify-end gap-1">
            {asked && !asked.bpm && <span className="bw-body-sm text-muted-foreground tabular-nums" role="status">{t('Listening, {n}%', { n: Math.round(asked.part * 100) })}</span>}
            <PillButton size="md" variant="ghost" fullWidth={false} onClick={() => (asked ? cancel() : void again())}>{asked ? t('Cancel') : t('Find it again')}</PillButton>
          </span>
        )}
      </div>
      {said && <p role="status" className="bw-body-sm">{said}</p>}

      {hasFile && (
        <div className="border-t border-border">
          <button type="button" aria-expanded={dawOpen} onClick={() => setDawOpen(!dawOpen)} className="w-full min-h-14 flex items-center gap-3 text-left">
            <span className="flex-1 min-w-0 bw-body-lg">{t('Exact tempo from your DAW')}</span>
            <ChevronDown aria-hidden className={cn('w-4 h-4 shrink-0 transition-transform', dawOpen && 'rotate-180')} />
          </button>
          {dawOpen && (
            <div data-daw className="flex flex-col gap-3 pb-2">
              <Small>{t('Export the click on its own, or the MIDI file, from the same project as the track. It stays on this device.')}</Small>
              <div className="flex flex-wrap gap-2">
                <PillButton size="md" variant="outline" fullWidth={false} disabled={reading} onClick={() => pickFile('click')}>{t('Click track')}</PillButton>
                <PillButton size="md" variant="outline" fullWidth={false} disabled={reading} onClick={() => pickFile('midi')}>{t('MIDI file')}</PillButton>
              </div>
              {reading && <Small>{t('Reading the file…')}</Small>}
              <input
                ref={picker}
                type="file"
                hidden
                data-clock-file
                aria-label={t('Exact tempo from your DAW')}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void readFile(f);
                }}
              />
            </div>
          )}
        </div>
      )}
    </>
  );
};

/** What comes out on each side. `off`: the click waits for the tempo. */
export const Sides: React.FC<{ song: string; off?: boolean }> = ({ song, off }) => {
  const t = useT();
  const side = (name: string, what: string, how: string, dim?: boolean) => (
    <div className={cn(CARD, 'px-4 py-3 flex flex-col gap-1', dim && 'opacity-70')}>
      <Label>{name}</Label>
      <span className="bw-body-lg font-medium break-words">{what}</span>
      <span className="bw-body-sm text-muted-foreground">{how}</span>
    </div>
  );
  return (
    <div className="grid grid-cols-2 gap-2" data-sides>
      {side(t('Left', { context: 'channel' }), song || t('The track'), t('In mono'))}
      {side(t('Right', { context: 'channel' }), off ? t('No sound') : t('Click'), off ? t('Confirm the tempo first') : t('Made by the app'), off)}
    </div>
  );
};
