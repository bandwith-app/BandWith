import React from 'react';
import { ChevronDown, ChevronUp, Copy, Plus, Trash2 } from '@/app/components/icons';
import { PillButton, PillField } from '@/app/components/bw/Form';
import { IconButton } from '@/app/components/bw/Screen';
import type { ChartPick, ChordChartProps } from '@/app/components/ui/ChordChart';
import { ChordToken, MusicSymbol, useMusicSymbolName } from '@/app/components/ui/MusicSymbol';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { asSongChart, chordLabel, type ChartBar, type SongChart } from '@/lib/ireal';
import { chordTokenSymbol } from '@/lib/musicSymbols';
import { chartChords, sectionLabel, songChords } from '@/lib/songFormat';
import { addBar, asTyped, copySection, dropBar, dropSection, editBar, EMPTY, MAX_CHORDS, moveSection, nameSection, nextBar, setBarChords, typedChords } from '@/lib/songPage/build';
import { signAtTime, timesPlayed, withCue } from '@/lib/songPage/bandSigns';
import { nthTime, signText } from '@/lib/songPage/signWords';
import { PhrasePad, RhythmButton, RhythmPad, type BarMusicProps } from './barMusic';
import { SideRow } from './parts';
import { Segments, SignPad } from './SignPad';
import { barText, toToken } from '@/lib/songPage/charts';
import { counts, JUMPS, marksOf, onBar, orderOf, playOut, roadIssue, sectionPlays, setPlays, setTimes, timesOn, toggleRoad, type RoadKey } from '@/lib/songPage/play';
import { NoteText } from '@/app/components/ui/Accidentals';

/*
 * The chart's bars, corrected by hand (block 8): a tap on a bar or on a
 * section's name opens its tools at the foot of the page. Every change is a
 * step Undo takes back.
 */

type Mode = 'chords' | 'rhythm' | 'signs' | 'phrase' | 'road' | 'bar';
/** Bar -1 is the section itself. */
type At = [section: number, bar: number];

const CHIP = 'h-11 min-w-11 px-3 rounded-full shrink-0 border-[1.5px] border-foreground bw-label-md normal-case inline-flex items-center justify-center gap-2 whitespace-nowrap';
const ON = 'bg-foreground text-background';
/** Many of them at once: quiet, until the bar has one. */
const SIGN = 'px-2.5';
const Row: React.FC<{ label: string; /** Something else ends the row. */ beside?: boolean; children: React.ReactNode }> = ({ label, beside, children, ...rest }) => (
  <SideRow {...rest} role="group" aria-label={label} className={cn('-ml-4 pl-4', beside ? 'flex-1 min-w-0' : '-mr-4 pr-4')}>
    {children}
  </SideRow>
);
const Chip: React.FC<{ on: boolean; onClick: () => void; label?: string; className?: string; children: React.ReactNode }> = ({ on, onClick, label, className, children }) => (
  <button type="button" aria-pressed={on} aria-label={label} onClick={onClick} className={cn(CHIP, on && ON, className)}>
    {children}
  </button>
);
const sign = (id: 'repeat-start' | 'repeat-end' | 'final-bar' | 'segno' | 'coda') => <MusicSymbol id={id} size={1.3} decorative />;

export interface BarsBox {
  /** What the page's chart needs to be picked from. */
  pick: NonNullable<ChordChartProps['pick']>;
  /** The tools of what is picked, for the foot of the page. */
  pad: React.ReactNode;
  picked: boolean;
  /** Tools longer than a phone leaves room for: they scroll in the foot, which gives way to the picked bar. */
  long: boolean;
  /** Tools taller than a phone on its side has under the picked bar (styles/song-editing.css). */
  tall: boolean;
  /** "section:bar", as the chart names its bars. */
  at: string | null;
  /** Picks a bar (a new section's first one). `signs`: at what is written on it, `time`: the time round it is played. */
  open: (at: At, tools?: 'signs', time?: number) => void;
  stop: () => void;
  remove: () => void;
  /** The chart taken away and not saved yet: it can come back. */
  removed: SongChart | null;
}

export function useBars({ chart, stored: saved, song, words, songKey, shown, wide, ofChord, beside, onChange }: { chart: SongChart | null; /** The song's saved chart. */ stored: SongChart | null; /** For the rhythm and the phrases: the tempo to play at, the score to take bars from. */ song?: BarMusicProps['song']; words: string; songKey: string | null; shown: boolean; wide: boolean; /** Under the bar's chords: what each of them can take. */ ofChord?: (chord: string, alone?: boolean) => React.ReactNode; /** A phone on its side: that goes in their row. */ beside?: boolean; /** `typing`: letters typed in one go are one step ('first': the first in this place). */ onChange: (next: SongChart | null, typing?: boolean | 'first') => void }): BarsBox {
  const t = useT();
  const nameOf = useMusicSymbolName();
  const [at, setAt] = React.useState<At | null>(null);
  const [mode, setMode] = React.useState<Mode>('chords');
  /** Which time round a sign is for; 0: every one. */
  const [time, setTime] = React.useState(0);
  const [typed, setTyped] = React.useState('');
  const [bad, setBad] = React.useState(false);
  /** On a narrow pane the four D.S. and D.C. are behind one button. */
  const [back, setBack] = React.useState(false);
  const field = React.useRef<HTMLInputElement>(null);
  /** Beside Done: what the phrase says comes next. */
  const [lineAt, setLineAt] = React.useState<HTMLElement | null>(null);
  // Taken away by hand: it can come back also when Undo's steps are gone (another tab).
  const [gone, setGone] = React.useState<SongChart | null>(null);
  React.useEffect(() => {
    if (chart) setGone(null);
  }, [chart]);

  const sec = shown && at ? chart?.sections[at[0]] : undefined;
  const whole = !!sec && at![1] < 0;
  const bar = sec && !whole ? sec.bars[at![1]] : undefined;
  // Undo may have taken away what was picked.
  const here = sec && (whole || bar) ? at : null;
  const key = here?.join(':') ?? '';
  const stored = bar ? asTyped(bar.chords) : '';
  // Typed chords are in the chart as they are typed: nothing waits for a button, or goes with a tap elsewhere.
  const wrote = React.useRef<string | null>(null);
  const first = React.useRef<ChartBar | undefined>(undefined);
  React.useEffect(() => {
    first.current = bar;
    wrote.current = null;
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (wrote.current === stored) return;
    setTyped(stored);
    setBad(false);
  }, [key, stored]);
  React.useEffect(() => {
    if (!shown) setAt(null);
  }, [shown]);

  const pickAt = (to: At | null) => {
    setBack(false);
    setAt(to);
    setTime(0);
    if (to && mode === 'bar' && to[1] >= 0) setMode('chords');
  };
  const open: BarsBox['open'] = (to, tools, round = 0) => {
    pickAt(to);
    if (tools) setMode(tools);
    else if (mode === 'signs') setMode('chords');
    if (chart && round && timesPlayed(chart, to) > 1) setTime(round);
  };
  const put = (next: SongChart | null, to: At | null = here, typing: boolean | 'first' = false) => {
    // No sections left: the song has no chart, not an empty one.
    if (!next?.sections.length) setGone(chart);
    onChange(next?.sections.length ? next : null, typing);
    setAt(next?.sections.length ? to : null);
  };

  // ── In view, over its own tools ──
  React.useEffect(() => {
    if (!key) return;
    const body = document.querySelector('[data-editor-body]');
    // Taller than the room over the tools (a phone on its side): its foot, where the chord is.
    const show = () => {
      const bar = body?.querySelector<HTMLElement>('[data-picked]');
      bar?.scrollIntoView?.({ block: bar.offsetHeight > body!.clientHeight ? 'end' : 'nearest' });
    };
    show();
    if (!body || typeof ResizeObserver === 'undefined') return;
    // The tools and the keyboard take the room after they open.
    const ro = new ResizeObserver(show);
    ro.observe(body);
    return () => ro.disconnect();
  }, [key, mode]);
  // Its chords ready to be written over: selected once they are in the field (the value comes a moment after the bar).
  const over = React.useRef(false);
  // With a keyboard on the desk each bar opens so.
  React.useEffect(() => {
    if (!bar || mode !== 'chords' || !wide || !window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) return;
    field.current?.focus({ preventScroll: true });
    over.current = true;
  }, [key, mode, wide]); // eslint-disable-line react-hooks/exhaustive-deps
  // Enter goes on to the next bar.
  const [went, goOn] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    if (went) over.current = true;
  }, [went]);
  React.useEffect(() => {
    if (!over.current || typed !== stored) return;
    over.current = false;
    field.current?.select();
  }, [key, mode, wide, went, typed, stored]);

  // ── Names, for the page and for who hears it ──
  const secName = (i: number) => {
    const l = chart?.sections[i]?.label;
    return l ? (l.length > 2 ? sectionLabel(l, t) : l) : t('Untitled section');
  };
  const roads: [RoadKey, string, React.ReactNode][] = [
    ['start', t('Repeat from here'), sign('repeat-start')],
    ['end', t('Repeat to here'), sign('repeat-end')],
    ['one', t('1st ending'), null],
    ['two', t('2nd ending'), null],
    ['last', t('Last bar'), sign('final-bar')],
  ];
  const jumps: [RoadKey, string, React.ReactNode][] = [
    ['segno', t('Segno'), sign('segno')],
    ['coda', t('Coda'), sign('coda')],
    ['fine', 'Fine', null],
  ];
  const backs = (['ds-al-coda', 'ds-al-fine', 'dc-al-coda', 'dc-al-fine'] as const).map((k): [RoadKey, string, React.ReactNode] => [k, JUMPS[k]!, null]);
  /** What the band wrote there: "Stop", "2nd: Build". */
  const cues = (x: { cue?: string; times?: Record<number, string> }) => [...(x.cue ? [signText(x.cue, t)] : []), ...Object.entries(x.times ?? {}).map(([n, w]) => `${nthTime(Number(n), t)}: ${signText(w, t)}`)];
  const spoken = (b: ChartBar) =>
    [
      b.chords.map((c) => (chordTokenSymbol(c) ? nameOf(chordTokenSymbol(c)!) : chordLabel(c))).join(' '),
      ...[...roads, ...jumps, ...backs].filter(([k]) => onBar(b, k)).map(([, l]) => l),
      ...marksOf(b).flatMap((m) => (m.id === 'comment' ? [m.text ?? ''] : m.id === 'repeat-times' ? [`${m.n}×`] : [])),
      ...(b.fermata ? [nameOf('fermata')] : []),
      ...cues(b),
    ]
      .filter(Boolean)
      .join(', ');

  const button = (to: At, label: string): ChartPick => {
    const on = !!here && here[0] === to[0] && here[1] === to[1];
    const go = () => pickAt(on ? null : to);
    return {
      role: 'button',
      tabIndex: 0,
      'aria-label': label,
      'aria-pressed': on,
      ...(on ? { 'data-picked': true as const } : {}),
      onClick: go,
      onKeyDown: (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        go();
      },
    };
  };
  const pick: BarsBox['pick'] = {
    bar: (cell) => {
      const [s, b] = cell.split(':').map(Number);
      const x = chart?.sections[s]?.bars[b];
      return button([s, b], `${t('Bar {n}', { n: b + 1 })}, ${secName(s)}: ${x ? spoken(x) : ''}`);
    },
    section: (i) => button([i, -1], [t('Whole section: {name}', { name: secName(i) }), ...cues(chart?.sections[i] ?? {})].join(', ')),
  };

  // ── The tools ──
  const stop = () => setAt(null);
  const done = (
    <PillButton size="md" variant="outline" fullWidth={false} onClick={stop}>
      {t('Done')}
    </PillButton>
  );
  let pad: React.ReactNode = null;
  if (chart && here && sec) {
    const [s, b] = here;
    const act = (label: string, icon: React.ReactNode, go: () => void, off = false) => <IconButton label={label} size="sm" variant="outline" icon={icon} disabled={off} onClick={go} />;
    const plays = timesPlayed(chart, here);
    const round = time <= plays && plays > 1 ? time : 0;
    /** Played more than once: for every time, or for one. */
    const rounds = plays > 1 && (
      <Row data-which-time label={t('Which time')}>
        {[0, ...Array.from({ length: plays }, (_, i) => i + 1)].map((n) => (
          <Chip key={n} on={round === n} onClick={() => setTime(n)}>
            {n ? nthTime(n, t) : t('Every time')}
          </Chip>
        ))}
      </Row>
    );
    const title = (text: string) => <p data-bar-name className="flex-1 min-w-[88px] line-clamp-2 [overflow-wrap:anywhere] bw-label-sm text-muted-foreground"><NoteText text={text} /></p>;
    if (whole && mode === 'signs') {
      pad = (
        <div data-bars-pad="signs" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
            {title(t('Whole section'))}
            <Segments value="signs" onChange={(m) => m === 'part' && setMode('chords')} tabs={[['part', t('Section')], ['signs', t('Signs', { context: 'band' })]]} />
          </div>
          {rounds}
          <SignPad
            key={`${key}:${round}`}
            whole
            t={signAtTime(sec, round)}
            road={t('For that, use the buttons above.')}
            onSet={(x) => put({ ...chart, sections: chart.sections.map((y, i) => (i === s ? withCue(y, round, x) : y)) })}
            onHold={() => {}}
            onDone={stop}
          />
        </div>
      );
    } else if (whole) {
      const plays = sectionPlays(sec.bars);
      pad = (
        <div data-bars-pad="section" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {title(t('Whole section'))}
            <Segments value="part" onChange={(m) => m === 'signs' && setMode('signs')} tabs={[['part', t('Section')], ['signs', t('Signs', { context: 'band' })]]} />
            <span role="group" aria-label={secName(s)} className="flex gap-2">
              {act(t('Move the section up'), <ChevronUp />, () => put(moveSection(chart, s, -1), [s - 1, -1]), !s)}
              {act(t('Move the section down'), <ChevronDown />, () => put(moveSection(chart, s, 1), [s + 1, -1]), s === chart.sections.length - 1)}
              {act(t('Copy the section'), <Copy />, () => put(copySection(chart, s), [s + 1, -1]))}
              {act(t('Delete the section'), <Trash2 />, () => put(dropSection(chart, s), null))}
            </span>
          </div>
          {plays != null && (
            <Row label={t('How many times')}>
              {[...new Set([1, 2, 3, 4, plays])].map((n) => (
                <Chip key={n} on={plays === n} onClick={() => put({ ...chart, sections: chart.sections.map((x, i) => (i === s ? { ...x, bars: setPlays(x.bars, n) } : x)) })}>
                  {n === 1 ? (
                    t('Once')
                  ) : (
                    <>
                      <MusicSymbol id="repeat-end" size={1.1} decorative />
                      {n}×
                    </>
                  )}
                </Chip>
              ))}
            </Row>
          )}
          <SectionName
            key={key}
            value={sec.label ?? ''}
            onName={(x) => put(nameSection(chart, s, x), here, true)}
            done={done}
          />
        </div>
      );
    } else if (bar) {
      const modes: [Mode, string][] = [['chords', t('Chords')], ['signs', t('Signs', { context: 'band' })], ['phrase', t('Phrase')], ['road', t('Repeats', { context: 'bars' })], ...(wide ? [] : ([['bar', t('Bar')]] as [Mode, string][]))];
      const now = wide && mode === 'bar' ? 'chords' : mode;
      // The rhythm is opened from the chords' row, and is part of it.
      const tab = now === 'rhythm' ? 'chords' : now;
      const works = (
        <>
          <PillButton size={wide ? 'sm' : 'md'} variant="outline" fullWidth={false} icon={<Plus className="w-4 h-4" />} onClick={() => { put(addBar(chart, s, b), [s, b + 1]); setMode('chords'); }}>
            {t('Bar after')}
          </PillButton>
          {act(t('Copy the bar'), <Copy />, () => put(addBar(chart, s, b, true), [s, b + 1]))}
          {act(t('Delete the bar'), <Trash2 />, () => put(dropBar(chart, s, b), sec.bars.length > 1 ? [s, Math.min(b, sec.bars.length - 2)] : null))}
        </>
      );
      const change = (f: (x: ChartBar) => ChartBar) => put(editBar(chart, s, b, f));
      const head = (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          {title(`${t('Bar {n}', { n: b + 1 })} · ${secName(s)}`)}
          {wide && <span className="flex items-center gap-2">{works}</span>}
          <span role="group" aria-label={t('What to change')} className={cn('flex bg-card p-1', wide ? 'rounded-full' : 'w-full flex-wrap gap-y-2 rounded-[22px]')}>
            {modes.map(([m, l]) => (
              <button key={m} type="button" aria-pressed={tab === m} onClick={() => setMode(m)} className={cn('relative min-h-9 px-3 rounded-full bw-label-sm whitespace-nowrap after:absolute after:-inset-1 after:content-[""]', !wide && 'flex-auto', tab === m ? 'bg-surface-inverse text-surface-inverse-foreground' : 'text-muted-foreground')}>
                {l}
              </button>
            ))}
          </span>
        </div>
      );
      if (now === 'bar')
        pad = (
          <div data-bars-pad="bar" className="flex flex-col gap-3">
            {head}
            <div data-done-row className="flex items-center gap-2">
              {works}
              <span className="ml-auto">{done}</span>
            </div>
          </div>
        );
      else if (now === 'phrase' || now === 'rhythm') {
        const Pad = now === 'phrase' ? PhrasePad : RhythmPad;
        pad = (
          <div data-bars-pad={now} className="flex flex-col gap-3 min-h-0">
            {head}
            <div data-pad-scroll className={cn('flex flex-col gap-3 -mx-4 px-4 py-0.5 overflow-y-auto overflow-x-hidden overscroll-contain', wide ? 'max-h-[max(180px,calc(100dvh-360px))]' : 'min-h-[120px]')}>
              <Pad chart={chart} at={[s, b]} wide={wide} song={song} change={(f, j) => put(editBar(chart, s, j ?? b, f))} onPhrase={() => setMode('phrase')} lineAt={wide ? null : lineAt} />
            </div>
            <div data-done-row className="flex items-center justify-between gap-3">
              <div ref={setLineAt} className="flex-1 min-w-0" />
              {done}
            </div>
          </div>
        );
      } else if (now === 'signs')
        pad = (
          <div data-bars-pad="signs" className="flex flex-col gap-3">
            {head}
            {rounds}
            <SignPad
              key={`${key}:${round}`}
              whole={false}
              t={signAtTime(bar, round)}
              hold={bar.fermata}
              road={t('That’s a repeat: it’s under Repeats.')}
              onSet={(x) => change((y) => withCue(y, round, x))}
              onHold={() => change((y) => ({ ...y, fermata: y.fermata ? undefined : true }))}
              onDone={stop}
            />
          </div>
        );
      else if (now === 'road') {
        const issue = roadIssue(chart, t);
        const bars = playOut(chart).reduce((n, p) => n + p.bars.length, 0);
        // Older jumps with no button of their own ("D.C.", "D.S. al 2nd ending"): here only to be taken off.
        const other = marksOf(bar).find((m) => ['dc', 'ds', 'dc-al-ending', 'ds-al-ending'].includes(m.id));
        const goesBack = backs.find(([k]) => onBar(bar, k));
        const road = ([k, l, i]: [RoadKey, string, React.ReactNode], place = '') => (
          <Chip
            key={k}
            on={onBar(bar, k)}
            className={cn(SIGN, !onBar(bar, k) && 'border-border', place)}
            onClick={() => {
              setBack(false);
              change((x) => toggleRoad(x, k));
            }}
          >
            {i}
            {l}
          </Chip>
        );
        pad = (
          <div data-bars-pad="road" className="flex flex-col gap-3">
            {head}
            {/* All of them in view: they go to the next line, never off the edge. */}
            <div className="flex flex-wrap gap-2">
              <div role="group" aria-label={t('Repeats', { context: 'bars' })} className="contents">
                {roads.map((x) => road(x))}
              </div>
              <div role="group" aria-label={t('Jumps')} className="contents">
                {other && (
                  <Chip on label={nameOf(other.id, { n: other.n })} onClick={() => change((x) => toggleRoad(x, other.id as RoadKey))}>
                    <MusicSymbol id={other.id} n={other.n} decorative />
                  </Chip>
                )}
                {jumps.map((x) => road(x))}
                <button
                  type="button"
                  aria-expanded={back}
                  aria-label={goesBack ? `${t('Go back in the song')}: ${goesBack[1]}` : t('Go back in the song')}
                  onClick={() => setBack(!back)}
                  className={cn(CHIP, SIGN, goesBack ? ON : 'border-border', '@min-[720px]:hidden')}
                >
                  {goesBack?.[1] ?? 'D.S. / D.C.'}
                  <ChevronDown className={cn('w-4 h-4 transition-transform', back && 'rotate-180')} aria-hidden />
                </button>
                {backs.map((x) => road(x, back ? '' : 'hidden @min-[720px]:inline-flex'))}
              </div>
            </div>
            {counts(chart, s, b) && (
              <Row label={t('How many times')}>
                {[...new Set([2, 3, 4, 5, timesOn(bar)])].map((n) => (
                  <Chip key={n} on={timesOn(bar) === n} onClick={() => change((x) => setTimes(x, n))}>
                    {n}×
                  </Chip>
                ))}
              </Row>
            )}
            <div data-done-row className="flex items-center gap-3">
              <p role="status" className="flex-1 min-w-0 bw-body-sm text-muted-foreground line-clamp-3">
                {issue ?? (bars === 1
                  ? t('Plays {count} bar: {order}', { count: 1, order: orderOf(chart, (l) => (l ? (l.length > 2 ? sectionLabel(l, t) : l) : t('Start', { context: 'song' }))) })
                  : t('Plays {count} bars: {order}', { count: bars, order: orderOf(chart, (l) => (l ? (l.length > 2 ? sectionLabel(l, t) : l) : t('Start', { context: 'song' }))) }))}
              </p>
              {done}
            </div>
          </div>
        );
      } else {
        const before = s > 0 || b > 0;
        const shapes = ofChord ? [...new Set(bar.chords)].filter((c) => !chordTokenSymbol(c)) : [];
        const chips = tokensOf(chart, words, songKey);
        const set = (chords: string[]) => {
          wrote.current = null;
          setTyped(asTyped(chords));
          setBad(false);
          if (chords.join(' ') !== bar.chords.join(' ')) put(setBarChords(chart, s, b, chords));
        };
        const read = (x: string) => typedChords(x, first.current ?? bar, before);
        const write = (x: string) => {
          setTyped(x);
          setBad(false);
          const next = read(x);
          if (!next || next.join(' ') === bar.chords.join(' ')) return;
          const go = wrote.current === null ? 'first' : true;
          wrote.current = asTyped(next);
          put(setBarChords(chart, s, b, next), here, go);
        };
        const next = nextBar(chart, s, b);
        pad = (
          <div data-bars-pad="chords" className="flex flex-col gap-3">
            {head}
            <div data-chord-row className={beside ? 'flex items-center gap-3' : 'contents'}>
              <Row label={t('Chord of the bar')} beside={beside && shapes.length > 0}>
                <RhythmButton rhythm={bar.rhythm} onClick={() => setMode('rhythm')} />
                {chips.map((c) => (
                  <Chip key={c} on={bar.chords.length === 1 && barText(bar.chords) === barText([c])} onClick={() => set([c])}>
                    <ChordToken token={c} />
                  </Chip>
                ))}
                {before && (
                  <Chip on={bar.chords.join() === EMPTY} label={nameOf('repeat-bar')} onClick={() => set([EMPTY])}>
                    <MusicSymbol id="repeat-bar" size={1.2} decorative />
                  </Chip>
                )}
              </Row>
              {shapes.length > 0 && <SideRow className={beside ? 'shrink-0 max-w-1/2' : '-mx-4 px-4'}>{shapes.map((c) => <React.Fragment key={c}>{ofChord!(c, shapes.length === 1)}</React.Fragment>)}</SideRow>}
            </div>
            <form
              data-done-row
              className="flex items-start gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (typed.trim() && !read(typed)) return setBad(true);
                if (!next) return stop();
                setAt(next);
                goOn();
              }}
            >
              <PillField
                ref={field}
                className="flex-1 min-w-0"
                label={t('Chords in this bar')}
                hideLabel
                value={typed}
                onChange={(e) => write(e.target.value)}
                onBlur={() => {
                  if (!typed.trim()) setTyped(stored);
                  else if (!read(typed)) setBad(true);
                }}
                onFocus={(e) => e.currentTarget.select()}
                placeholder={t('e.g. C G')}
                error={bad ? t('Up to {n} chords, like C G/B.', { n: MAX_CHORDS }) : undefined}
                // The first letter may stay small; a capital M would be another chord.
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
                enterKeyHint={next ? 'next' : 'done'}
              />
              <span className="mt-1">{done}</span>
            </form>
          </div>
        );
      }
    }
  }
  return { pick, pad, picked: !!here, tall: !wide && !!here && (mode === 'signs' || (here[1] >= 0 && (mode === 'phrase' || mode === 'rhythm'))), long: !wide && !!here && here[1] >= 0 && (mode === 'phrase' || mode === 'rhythm'), at: here ? `${here[0]}:${Math.max(0, here[1])}` : null, open, stop, removed: chart ? null : (gone ?? asSongChart(saved)), remove: () => put(null, null) };
}

/** The chords to tap: the chart's own as they are stored, then those over the words. */
function tokensOf(chart: SongChart, words: string, songKey: string | null): string[] {
  const out: string[] = [];
  const has = new Set<string>();
  const add = (c: string | null) => {
    if (!c || chordTokenSymbol(c) || has.has(chordLabel(c))) return;
    has.add(chordLabel(c));
    out.push(c);
  };
  for (const s of chart.sections) for (const b of s.bars) b.chords.forEach(add);
  for (const c of chartChords(chart).length ? songChords(words) : [songKey ?? '', ...songChords(words)]) add(toToken(c));
  return out;
}

/** A section's name, on the chart as it is typed. */
const SectionName: React.FC<{ value: string; onName: (x: string) => void; done: React.ReactNode }> = ({ value, onName, done }) => {
  const t = useT();
  const [name, setName] = React.useState(value);
  React.useEffect(() => setName((x) => (x.trim() === value.trim() ? x : value)), [value]);
  return (
    <form
      data-done-row
      className="flex items-start gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
      }}
    >
      <PillField
        className="flex-1 min-w-0"
        label={t('Section name')}
        hideLabel
        placeholder={t('Section name')}
        maxLength={24}
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          if (e.target.value.trim() !== value.trim()) onName(e.target.value.trim());
        }}
        autoComplete="off"
        enterKeyHint="done"
      />
      <span className="mt-1">{done}</span>
    </form>
  );
};
