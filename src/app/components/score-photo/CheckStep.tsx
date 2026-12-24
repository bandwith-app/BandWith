import React from 'react';
import { ArrowDown, ArrowLeftRight, ArrowUp, Plus, RotateCcw, Trash2 } from '@/app/components/icons';
import { IconButton, PillButton, SegmentedTabs } from '@/app/components/bw';
import { SelectPill } from '@/app/components/bw/SelectPill';
import { useT } from '@/lib/i18n';
import {
  addAfter,
  chordBeats,
  isNewLine,
  leftToCheck,
  movePitch,
  offBy,
  removeNote,
  setAccidental,
  setChord,
  setLength,
  stackNote,
  stillOdd,
  toggleDot,
  toggleRest,
  toggleTie,
  toggleTriplet,
  type CheckAction,
  type CheckState,
  type NoteAt,
} from '@/lib/scorePhoto/edit';
import { beatTicks, parseNote, type LengthLetter } from '@/lib/scorePhoto/notes';
import { barNumber, type Bar } from '@/lib/scorePhoto/score';
import { toMusicXml } from '@/lib/scorePhoto/toMusicXml';
import { DottedNote, EighthNote, FlatSign, HalfNote, NaturalSign, QuarterNote, RestSign, SharpSign, SixteenthNote, SixtyFourthNote, StackedNotes, ThirtySecondNote, TieSign, WholeNote } from './noteIcons';
import { SignsSheet, WordsSheet } from './BarSheets';
import { LateInput } from './LateInput';
import { NotesPicture } from './NotesPicture';
import { PhotoStrip, type PageImage } from './PhotoStrip';
import { ScanShell } from './ScanShell';
import { barName, beatName, noteName, partName, reasonText, spokenPitch } from './texts';

const oneBar = (s: CheckState, part: number, bar: number) => toMusicXml(s.score, { only: part, from: bar, to: bar + 1 });

/** "Bar 12 · Trumpet" (the instrument only when there are several). */
const barTitle = (s: CheckState, part: number, bar: number, t: ReturnType<typeof useT>) =>
  [barName(barNumber(s.score, bar), t), ...(s.score.parts.length > 1 ? [partName(s.score.parts[part], part, t)] : [])].join(' · ');

const UndoButton: React.FC<{ state: CheckState; dispatch: (a: CheckAction) => void }> = ({ state, dispatch }) => {
  const t = useT();
  return <IconButton size="sm" label={t('Undo')} icon={<RotateCcw />} disabled={!state.past.length} onClick={() => dispatch({ type: 'undo' })} />;
};

/** One doubtful bar at a time: the photo, what was read, and two answers. */
export const CheckStep: React.FC<{
  songTitle: string;
  state: CheckState;
  dispatch: (a: CheckAction) => void;
  pageOf: (page: number) => PageImage | null;
  /** So many doubts that a better photo is quicker than checking. */
  poor: boolean;
  onFix: (part: number, bar: number) => void;
  onPages: () => void;
  onBack: () => void;
}> = ({ songTitle, state, dispatch, pageOf, poor, onFix, onPages, onBack }) => {
  const t = useT();
  const left = leftToCheck(state);
  const item = state.items.find((i) => !i.done);
  const [told, setTold] = React.useState(false);
  if (!item) return null;
  const { part, bar } = item;
  const b = state.score.parts[part].bars[bar];
  const place = state.score.places[bar] ?? null;
  const title = barTitle(state, part, bar, t);
  return (
    <ScanShell
      step="check"
      overline={left === 1 ? t('1 bar to check') : t('{count} bars to check', { count: left })}
      title={songTitle}
      onBack={onBack}
      actions={<UndoButton state={state} dispatch={dispatch} />}
      picture={<PhotoStrip key={bar} page={place ? pageOf(place.page) : null} place={place} label={t('{bar} in your photo', { bar: title })} />}
      footer={
        <div className="flex gap-2">
          <PillButton variant="outline" onClick={() => onFix(part, bar)}>
            {t('Fix the note')}
          </PillButton>
          <PillButton data-right onClick={() => dispatch({ type: 'right', part, bar })}>
            {t('It’s right')}
          </PillButton>
        </div>
      }
    >
      <div className="h-full flex flex-col gap-3" data-check-bar={`${part}:${bar}`}>
        {poor && !told && (
          <div role="status" className="rounded-[16px] bg-card text-card-foreground p-3 flex flex-col gap-2">
            <p className="bw-body-md">{t('Many bars need a look. A sharper photo, closer to the page, is quicker than fixing them all.')}</p>
            <div className="flex gap-2">
              <PillButton size="sm" variant="outline" onClick={onPages}>
                {t('Take it again')}
              </PillButton>
              <PillButton size="sm" variant="outline" onClick={() => setTold(true)}>
                {t('Check anyway')}
              </PillButton>
            </div>
          </div>
        )}
        <div className="shrink-0 flex flex-col gap-0.5">
          <h3 className="bw-body-lg font-semibold">{title}</h3>
          <p className="bw-body-md text-muted-foreground" data-reason>
            {item.reasons.map((r) => reasonText(r, b, t)).join(' ')}
          </p>
        </div>
        <NotesPicture one className="flex-1" xml={oneBar(state, part, bar)} label={t('{bar} as read', { bar: title })} />
        {item.reasons.includes('line') && (
          <SelectPill className="shrink-0" size="md" aria-label={t('Which instrument plays this line?')} value={part} data-line onChange={(e) => dispatch({ type: 'line', part, bar, to: Number(e.target.value) })}>
            {state.score.parts.map((p, i) => (
              <option key={i} value={i}>
                {partName(p, i, t)}
              </option>
            ))}
            {!isNewLine(state.score, part, bar) && <option value={-1}>{item.line ? t('{name}, a new part', { name: item.line }) : t('A new part')}</option>}
          </SelectPill>
        )}
        {item.other && (
          <SegmentedTabs
            label={t('The two readings')}
            value={item.swapped ? 'b' : 'a'}
            onChange={(to) => to !== (item.swapped ? 'b' : 'a') && dispatch({ type: 'other', part, bar })}
            tabs={[
              { value: 'a', label: t('First reading') },
              { value: 'b', label: t('Second reading') },
            ]}
            className="shrink-0"
          />
        )}
      </div>
    </ScanShell>
  );
};

const Key: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; on?: boolean }> = ({ label, on, children, ...rest }) => (
  <button type="button" aria-label={label} title={label} aria-pressed={on} className="bw-scan-key active:scale-[var(--press-scale,0.97)] transition-transform" {...rest}>
    {children}
  </button>
);

/** Small corrections to one bar: pick a note, change it. The bar is drawn again at every tap. */
export const EditStep: React.FC<{
  state: CheckState;
  dispatch: (a: CheckAction) => void;
  part: number;
  bar: number;
  pageOf: (page: number) => PageImage | null;
  /** Done with this bar: it counts as checked. */
  onDone: () => void;
  onBack: () => void;
}> = ({ state, dispatch, part, bar, pageOf, onDone, onBack }) => {
  const t = useT();
  const b = state.score.parts[part]?.bars[bar];
  const [picked, setPicked] = React.useState<NoteAt>({ voice: 'notes', index: 0 });
  const [sheet, setSheet] = React.useState<'signs' | 'words' | null>(null);
  /** A text over the bar that is no chord: the bar isn't done with it. */
  const [badChord, setBadChord] = React.useState(false);
  if (!b) return null;
  // Undo, or taking a note out, may leave the choice behind the end.
  const near: NoteAt = b[picked.voice].length ? { voice: picked.voice, index: Math.min(picked.index, b[picked.voice].length - 1) } : { voice: 'notes', index: 0 };
  const n = parseNote(b[near.voice][near.index] ?? '');
  const chord = n && n.pitches.length > 1 ? n.pitches : null;
  const at: NoteAt = chord && picked.pitch !== undefined && picked.pitch < chord.length ? { ...near, pitch: picked.pitch } : near;
  const to = (next: Bar) => dispatch({ type: 'edit', part, bar, to: next });
  const place = state.score.places[bar] ?? null;
  const title = barTitle(state, part, bar, t);
  /** What the pitch keys show: the chosen note of a chord, else the top one. */
  const top = n?.pitches[at.pitch ?? n.pitches.length - 1];
  const plain = n && n.kind !== 'grace' && n.kind !== 'bar-rest';

  const off = offBy(b);
  const beats = Math.round((Math.abs(off) / beatTicks(b.time)) * 100) / 100;
  const sum =
    off === 0 ? null : off > 0 ? (beats === 1 ? t('1 beat too many') : t('{count} beats too many', { count: beats })) : beats === 1 ? t('1 beat missing') : t('{count} beats missing', { count: beats });
  const odd = stillOdd(state, part, bar).filter((r) => r !== 'length');
  const note = sum ?? (odd.length ? reasonText(odd[0], b, t) : null);

  const lengths: [LengthLetter, string, React.ReactNode][] = [
    ['w', t('Whole note'), <WholeNote key="w" />],
    ['h', t('Half note'), <HalfNote key="h" />],
    ['q', t('Quarter note'), <QuarterNote key="q" />],
    ['e', t('Eighth note'), <EighthNote key="e" />],
    ['s', t('Sixteenth note'), <SixteenthNote key="s" />],
    ['t', t('Thirty-second note'), <ThirtySecondNote key="t" />],
    ['x', t('Sixty-fourth note'), <SixtyFourthNote key="x" />],
  ];
  return (
    <ScanShell
      step="edit"
      look="edit"
      overline={t('Edit')}
      title={title}
      onBack={onBack}
      backLabel={t('Back to checking')}
      actions={<UndoButton state={state} dispatch={dispatch} />}
      picture={<PhotoStrip key={bar} page={place ? pageOf(place.page) : null} place={place} label={t('{bar} in your photo', { bar: title })} />}
      footer={<PillButton onClick={() => !badChord && onDone()}>{t('Bar done')}</PillButton>}
    >
      <div className="min-h-full flex flex-col gap-2" data-edit-bar={`${part}:${bar}`}>
        <NotesPicture
          one
          className="bw-scan-notes flex-1 min-h-[110px]"
          xml={oneBar(state, part, bar)}
          label={t('{bar} as read', { bar: title })}
          selected={at}
          onNote={setPicked}
          noteLabel={(x) => noteName(b, x, t)}
        />
        <p className="bw-body-sm text-muted-foreground text-center min-h-[1.4em]" role="status" data-bar-note={note ? 'odd' : 'name'}>
          {note ?? noteName(b, at, t)}
        </p>
        {chord && (
          <div className="flex gap-1.5 overflow-x-auto shrink-0" role="radiogroup" aria-label={t('Notes of the chord')}>
            {[undefined, ...chord.keys()].map((k) => (
              <button
                key={k ?? 'all'}
                type="button"
                role="radio"
                aria-checked={at.pitch === k}
                data-chord-note={k ?? 'all'}
                className="bw-scan-key bw-body-md font-medium px-3 whitespace-nowrap"
                onClick={() => setPicked({ voice: at.voice, index: at.index, pitch: k })}
              >
                {k === undefined ? t('Whole chord') : spokenPitch(chord[k], t)}
              </button>
            ))}
          </div>
        )}
        <div className="flex gap-1.5" role="group" aria-label={t('Pitch')}>
          <Key label={t('One step down')} disabled={!top} onClick={() => to(movePitch(b, at, -1))}>
            <ArrowDown />
          </Key>
          <Key label={t('One step up')} disabled={!top} onClick={() => to(movePitch(b, at, 1))}>
            <ArrowUp />
          </Key>
          <Key label={t('Flat')} on={!!top && top.alter < 0} disabled={!top} onClick={() => to(setAccidental(b, at, -1))}>
            <FlatSign />
          </Key>
          <Key label={t('Natural')} on={!!top && top.alter === 0} disabled={!top} onClick={() => to(setAccidental(b, at, 0))}>
            <NaturalSign />
          </Key>
          <Key label={t('Sharp')} on={!!top && top.alter > 0} disabled={!top} onClick={() => to(setAccidental(b, at, 1))}>
            <SharpSign />
          </Key>
        </div>
        <div className="flex gap-1.5" role="group" aria-label={t('Length')}>
          {lengths.map(([l, label, icon]) => (
            <Key key={l} label={label} on={!!plain && n.length === l} disabled={!n || n.kind === 'grace'} onClick={() => to(setLength(b, at, l))}>
              {icon}
            </Key>
          ))}
        </div>
        <div className="flex gap-1.5" role="group" aria-label={t('This note')}>
          <Key label={t('Dotted')} on={!!n?.dots} disabled={!plain} onClick={() => to(toggleDot(b, at))}>
            <DottedNote />
          </Key>
          <Key label={t('Triplet')} on={!!n?.group} disabled={!plain} onClick={() => to(toggleTriplet(b, at))}>
            <span className="bw-body-lg font-semibold">3</span>
          </Key>
          <Key label={t('Tied to the next note')} on={!!n?.tied} disabled={n?.kind !== 'note'} onClick={() => to(toggleTie(b, at))}>
            <TieSign />
          </Key>
          <Key label={t('Rest')} on={n?.kind === 'rest' || n?.kind === 'bar-rest'} disabled={!n || n.kind === 'grace'} onClick={() => to(toggleRest(b, at))}>
            <RestSign />
          </Key>
          <Key label={t('Add a note to the chord')} disabled={n?.kind !== 'note'} onClick={() => to(stackNote(b, at))}>
            <StackedNotes />
          </Key>
          <Key
            label={t('Add a note after')}
            disabled={!n}
            onClick={() => {
              to(addAfter(b, at));
              setPicked({ voice: at.voice, index: at.index + 1 });
            }}
          >
            <span className="flex items-center gap-0.5">
              <QuarterNote size={18} />
              <Plus size={14} />
            </span>
          </Key>
          <Key label={t('Delete the note')} disabled={!n || n.kind === 'bar-rest'} onClick={() => to(removeNote(b, at))}>
            <Trash2 size={20} />
          </Key>
        </div>
        <Chords bar={b} onChange={to} onBad={setBadChord} />
        <div className="flex flex-wrap gap-2 pt-1">
          <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => setSheet('signs')}>
            {t('Signs')}
          </PillButton>
          <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => setSheet('words')}>
            {t('Words')}
          </PillButton>
          {bar === 0 && (
            <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => dispatch({ type: 'add-bar', after: -1 })}>
              {t('Add a bar before')}
            </PillButton>
          )}
          <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => dispatch({ type: 'add-bar', after: bar })}>
            {t('Add a bar after')}
          </PillButton>
          <PillButton
            size="sm"
            variant="outline"
            fullWidth={false}
            disabled={state.score.places.length <= 1}
            onClick={() => {
              dispatch({ type: 'remove-bar', bar });
              onBack();
            }}
          >
            {t('Delete this bar')}
          </PillButton>
          {state.items.some((i) => i.part === part && i.bar === bar && i.other) && (
            <PillButton size="sm" variant="outline" fullWidth={false} icon={<ArrowLeftRight className="w-4 h-4" />} onClick={() => dispatch({ type: 'other', part, bar })}>
              {t('Other reading')}
            </PillButton>
          )}
        </div>
      </div>
      <SignsSheet open={sheet === 'signs'} onClose={() => setSheet(null)} over={title} state={state} part={part} bar={bar} dispatch={dispatch} at={at} />
      <WordsSheet open={sheet === 'words'} onClose={() => setSheet(null)} over={title} state={state} part={part} bar={bar} dispatch={dispatch} />
    </ScanShell>
  );
};

/** The bar's chord symbols, each with the beat it stands on: what is printed above the staff. */
const Chords: React.FC<{ bar: Bar; onChange: (b: Bar) => void; onBad: (bad: boolean) => void }> = ({ bar, onChange, onBad }) => {
  const t = useT();
  const [wrong, setWrong] = React.useState<number | null>(null);
  const chords = bar.chords.map((c) => ({ symbol: c.slice(0, c.lastIndexOf('@')), beat: Number(c.slice(c.lastIndexOf('@') + 1)) }));
  const beats = chordBeats(bar);
  const say = (i: number | null) => {
    setWrong(i);
    onBad(i !== null);
  };
  const write = (i: number, text: string) => {
    const next = setChord(bar, i, text);
    say(next ? null : i);
    if (next && next !== bar) onChange(next);
    return !!next;
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-1.5 overflow-x-auto" role="group" aria-label={t('Chords')}>
        {[...chords, null].map((c, i) => (
          <span key={i} className="flex gap-1 flex-1 min-w-fit">
            <LateInput
              value={c?.symbol ?? ''}
              onCommit={(text) => write(i, text)}
              placeholder={t('Chord')}
              aria-label={c ? t('Chord {number}', { number: i + 1 }) : t('Add a chord')}
              aria-invalid={wrong === i || undefined}
              aria-describedby={wrong === i ? 'bw-scan-chord-error' : undefined}
              autoCapitalize="characters"
              maxLength={24}
              data-chord={i}
              className="h-11 w-[84px] min-w-[84px] flex-1 rounded-[14px] bg-card text-card-foreground px-3 bw-body-lg outline-none focus-visible:outline-2 focus-visible:outline-foreground aria-[invalid]:outline-2 aria-[invalid]:outline-destructive"
            />
            {c && (
              <SelectPill className="w-[124px] shrink-0" value={c.beat} aria-label={t('Beat of chord {number}', { number: i + 1 })} data-chord-beat={i} onChange={(e) => onChange(setChord(bar, i, c.symbol, Number(e.target.value)) ?? bar)}>
                {(beats.includes(c.beat) ? beats : [c.beat, ...beats]).map((x) => (
                  <option key={x} value={x}>
                    {beatName(x, t)}
                  </option>
                ))}
              </SelectPill>
            )}
          </span>
        ))}
      </div>
      {wrong !== null && (
        <p id="bw-scan-chord-error" role="alert" className="bw-body-sm text-destructive">
          {t('This isn’t a chord symbol. Write it like Bb7 or F#m7, or clear the field.')}
        </p>
      )}
    </div>
  );
};
