import React from 'react';
import { ArrowDown, ArrowLeftRight, ArrowUp, Plus, RotateCcw, Trash2 } from '@/app/components/icons';
import { IconButton, PillButton, SegmentedTabs } from '@/app/components/bw';
import { useT } from '@/lib/i18n';
import {
  addAfter,
  leftToCheck,
  movePitch,
  offBy,
  removeNote,
  setAccidental,
  setChord,
  setLength,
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
import type { Bar } from '@/lib/scorePhoto/score';
import { toMusicXml } from '@/lib/scorePhoto/toMusicXml';
import { DottedNote, EighthNote, FlatSign, HalfNote, NaturalSign, QuarterNote, RestSign, SharpSign, SixteenthNote, TieSign, WholeNote } from './noteIcons';
import { NotesPicture } from './NotesPicture';
import { PhotoStrip, type PageImage } from './PhotoStrip';
import { ScanShell } from './ScanShell';
import { noteName, partName, reasonText } from './texts';

const oneBar = (s: CheckState, part: number, bar: number) => toMusicXml(s.score, { only: part, from: bar, to: bar + 1 });

/** "Bar 12 · Trumpet" (the instrument only when there are several). */
const barTitle = (s: CheckState, part: number, bar: number, t: ReturnType<typeof useT>) =>
  s.score.parts.length > 1 ? t('Bar {number} · {part}', { number: bar + 1, part: partName(s.score.parts[part], part, t) }) : t('Bar {number}', { number: bar + 1 });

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
        {item.other && (
          <SegmentedTabs
            label={t('The two readings')}
            value={item.swapped ? 'b' : 'a'}
            onChange={() => dispatch({ type: 'other', part, bar })}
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
  if (!b) return null;
  // Undo, or taking a note out, may leave the choice behind the end.
  const at: NoteAt = b[picked.voice].length ? { voice: picked.voice, index: Math.min(picked.index, b[picked.voice].length - 1) } : { voice: 'notes', index: 0 };
  const n = parseNote(b[at.voice][at.index] ?? '');
  const to = (next: Bar) => dispatch({ type: 'edit', part, bar, to: next });
  const place = state.score.places[bar] ?? null;
  const title = barTitle(state, part, bar, t);
  const top = n?.pitches[n.pitches.length - 1];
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
      footer={<PillButton onClick={onDone}>{t('Bar done')}</PillButton>}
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
          <Key label={t('Dotted')} on={!!n?.dots} disabled={!plain} onClick={() => to(toggleDot(b, at))}>
            <DottedNote />
          </Key>
        </div>
        <div className="flex gap-1.5" role="group" aria-label={t('This note')}>
          <Key label={t('Triplet')} on={!!n?.group} disabled={!plain} onClick={() => to(toggleTriplet(b, at))}>
            <span className="bw-body-lg font-semibold">3</span>
          </Key>
          <Key label={t('Tied to the next note')} on={!!n?.tied} disabled={n?.kind !== 'note'} onClick={() => to(toggleTie(b, at))}>
            <TieSign />
          </Key>
          <Key label={t('Rest')} on={n?.kind === 'rest' || n?.kind === 'bar-rest'} disabled={!n || n.kind === 'grace'} onClick={() => to(toggleRest(b, at))}>
            <RestSign />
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
        <Chords bar={b} onChange={to} />
        <div className="flex flex-wrap gap-2 pt-1">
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
    </ScanShell>
  );
};

/** The bar's chord symbols: what is printed above it. Kept when the field is left, so undo takes back a word, not a letter. */
const Chords: React.FC<{ bar: Bar; onChange: (b: Bar) => void }> = ({ bar, onChange }) => {
  const t = useT();
  const symbols = bar.chords.map((c) => c.slice(0, c.lastIndexOf('@')));
  return (
    <div className="flex gap-1.5 overflow-x-auto" role="group" aria-label={t('Chords')}>
      {[...symbols, ''].map((symbol, i) => (
        <input
          key={`${i}:${symbol}`}
          defaultValue={symbol}
          placeholder={symbols.length ? t('Add a chord') : t('Chord')}
          aria-label={symbol ? t('Chord {number}', { number: i + 1 }) : t('Add a chord')}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          maxLength={24}
          onBlur={(e) => {
            if (e.target.value.trim() !== symbol) onChange(setChord(bar, i, e.target.value));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          className="h-11 min-w-[104px] flex-1 rounded-[14px] bg-card text-card-foreground px-3 bw-body-lg outline-none focus-visible:outline-2 focus-visible:outline-foreground"
        />
      ))}
    </div>
  );
};
