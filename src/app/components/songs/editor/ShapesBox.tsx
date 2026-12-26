import React from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus } from '@/app/components/icons';
import { BwSheet, IconButton } from '@/app/components/bw/Screen';
import { PillButton, Selector } from '@/app/components/bw/Form';
import { Toggle } from '@/app/components/bw';
import { ChordToken } from '@/app/components/ui/MusicSymbol';
import { ChordDiagram, shapeOf, type ShapeMap } from '@/app/components/ui/ChordShapes';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { chordLabel } from '@/lib/ireal';
import { drawing, fretsOf, shapesFor, writeShape } from '@/lib/songPage/shapes';

/**
 * Chord shapes for guitar (Repertoire 2.0, block 15): one card for each chord
 * of the song. The arrows go through the shapes the app knows, the pencil
 * draws another. The app's first one is never saved: it is what is shown anyway.
 */
export const ShapesBox: React.FC<{
  chords: string[];
  own: ShapeMap;
  shown: boolean;
  onShown: (on: boolean) => void;
  onChange: (own: ShapeMap) => void;
  /** Opened from this chord: its strings at once. */
  first?: string | null;
}> = ({ chords, own, shown, onShown, onChange, first }) => {
  const t = useT();
  const [at, setAt] = React.useState<string | null>(first ?? null);
  const box = React.useRef<HTMLDivElement>(null);
  // Its strings closed, its card is in sight.
  React.useEffect(() => {
    if (first) [...(box.current?.querySelectorAll<HTMLElement>('[data-chord-card]') ?? [])].find((x) => x.dataset.chordCard === first)?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as it opens
  }, []);
  const put = (c: string, shape?: string) => {
    // The one it has: no change to save, nor to undo.
    if ((shape ?? shapesFor(c)[0]) === shapeOf(c, own)) return;
    const { [c]: _was, ...rest } = own;
    onChange(!shape || shape === shapesFor(c)[0] ? rest : { ...rest, [c]: shape });
  };
  return (
    <div ref={box} data-shapes-box className="flex flex-col gap-5">
      <label className="flex items-center gap-3 min-h-14 px-4 py-3 rounded-[16px] bg-card text-card-foreground cursor-pointer">
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="bw-body-lg">{t('Show them in the song')}</span>
          <span className="bw-body-sm text-muted-foreground">{t('With the chords, on every screen. For guitar.')}</span>
        </span>
        <Toggle aria-label={t('Show the shapes in the song')} checked={shown} onCheckedChange={onShown} />
      </label>
      {chords.length ? (
        <ul className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(148px,1fr))]">
          {chords.map((c) => {
            const known = shapesFor(c);
            const now = shapeOf(c, own);
            const mine = !!now && !known.includes(now);
            const all = mine ? [...known, now] : known;
            const n = now ? all.indexOf(now) : -1;
            const chord = chordLabel(c);
            const step = (by: number) => put(c, all[(n + by + all.length) % all.length]);
            return (
              <li key={c} data-chord-card={c} className="rounded-[20px] bg-card text-card-foreground px-2 pt-4 pb-2 flex flex-col items-center gap-3">
                <span className="bw-h3 normal-case">
                  <ChordToken token={c} />
                </span>
                {now ? (
                  <span className="min-h-[92px] flex items-center justify-center">
                    <ChordDiagram shape={now} size={84} />
                  </span>
                ) : (
                  <button type="button" aria-label={t('Draw {chord}', { chord })} onClick={() => setAt(c)} className="min-h-[92px] w-[84px] flex items-center justify-center rounded-[12px] border-[1.5px] border-dashed border-foreground/40">
                    <Plus className="w-6 h-6" aria-hidden />
                  </button>
                )}
                <div className="self-stretch -mx-2 flex items-center justify-between">
                  {all.length > 1 ? <IconButton label={t('Shape before, {chord}', { chord })} size="sm" variant="ghost" icon={<ChevronLeft />} onClick={() => step(-1)} /> : <span className="w-9" />}
                  <button type="button" onClick={() => setAt(c)} aria-label={t('Draw {chord} by hand', { chord })} className="min-h-11 min-w-11 inline-flex items-center justify-center gap-1 whitespace-nowrap bw-body-sm text-muted-foreground">
                    {mine ? t('Yours', { context: 'shape' }) : all.length > 1 ? `${n + 1}/${all.length}` : t('Draw', { context: 'verb' })}
                    <Pencil className="w-3 h-3" aria-hidden />
                  </button>
                  {all.length > 1 ? <IconButton label={t('Next shape, {chord}', { chord })} size="sm" variant="ghost" icon={<ChevronRight />} onClick={() => step(1)} /> : <span className="w-9" />}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="bw-body-lg text-muted-foreground">{t('Put the chords on the words, or make the chart. Their shapes show here.')}</p>
      )}
      <Fretboard
        chord={at}
        shape={at ? shapeOf(at, own) : undefined}
        app={!!at && shapesFor(at).length > 0}
        onClose={() => setAt(null)}
        onSet={(s) => {
          put(at!, s);
          setAt(null);
        }}
      />
    </div>
  );
};

/** On a phone the way in is the chord itself: the shape it has, and its strings one tap away. `beside`: in the row of the chords, no taller than they are; with others there (`alone` false), by its name. */
export const ShapeButton: React.FC<{ chord: string; own?: ShapeMap; onDraw: (chord: string) => void; beside?: boolean; alone?: boolean }> = ({ chord, own, onDraw, beside, alone = true }) => {
  const t = useT();
  const shape = shapeOf(chord, own);
  if (beside)
    return (
      <button type="button" data-draw-shape={chord} aria-label={alone ? undefined : t('Draw {chord} by hand', { chord })} onClick={() => onDraw(chord)} className="h-11 shrink-0 pl-2 pr-3 rounded-[14px] bg-card text-card-foreground inline-flex items-center gap-2 whitespace-nowrap">
        {shape ? <ChordDiagram shape={shape} size={32} /> : <Plus className="w-5 h-5" aria-hidden />}
        {alone ? <span className="bw-body-md">{t('Draw its shape')}</span> : <span className="bw-label-md normal-case"><ChordToken token={chord} /></span>}
        <Pencil className="w-4 h-4 shrink-0" aria-hidden />
      </button>
    );
  return (
    <button type="button" data-draw-shape={chord} onClick={() => onDraw(chord)} className="min-h-14 pl-2 pr-4 py-1.5 rounded-[14px] bg-card text-card-foreground inline-flex items-center gap-3 text-left self-start shrink-0 max-w-full">
      <span className="w-9 shrink-0 flex items-center justify-center">{shape ? <ChordDiagram shape={shape} size={36} /> : <Plus className="w-5 h-5" aria-hidden />}</span>
      <span className="bw-h3 normal-case shrink-0">
        <ChordToken token={chord} />
      </span>
      {/* Big text on a phone: the pencil says it, and Color stays beside it. */}
      <span className="min-w-0 bw-body-md [.bw-large-text_&]:sr-only">{t('Draw its shape')}</span>
      <Pencil className="w-4 h-4 shrink-0" aria-hidden />
    </button>
  );
};

const PITCH = ['E', 'A', 'D', 'G', 'B', 'E'];
const FROM = [1, 3, 5, 7, 9];

/** Tap where the fingers go; over a string, open or not played. */
const Fretboard: React.FC<{ chord: string | null; shape?: string; app: boolean; onClose: () => void; onSet: (shape?: string) => void }> = ({ chord, shape, app, onClose, onSet }) => {
  const t = useT();
  const [frets, setFrets] = React.useState<(number | null)[]>([]);
  const [from, setFrom] = React.useState(1);
  React.useEffect(() => {
    if (!chord) return;
    setFrets(shape ? fretsOf(shape) : Array(6).fill(null));
    setFrom(shape ? drawing(shape).from : 1);
    // Only what it opens on: the shape doesn't change while it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chord]);
  const set = (s: number, v: number | null) => setFrets((all) => all.map((x, i) => (i === s ? v : x)));
  const on = frets.filter((x) => x != null).length;
  // A finger on a fret that isn't in sight now would be written without being seen.
  const away = frets.filter((x) => !!x && (x < from || x > from + 4)).length;
  return (
    <BwSheet
      tone="light"
      open={!!chord}
      onClose={onClose}
      overline={t('For guitar')}
      // Em, not EM: the titles' capitals would name another chord.
      title={chord ? <span className="normal-case">{chordLabel(chord)}</span> : ''}
      footer={
        <div className="flex gap-3">
          {app && (
            <PillButton variant="outline" onClick={() => onSet(undefined)}>
              {t('The app’s shape')}
            </PillButton>
          )}
          <PillButton aria-disabled={on < 2} className={cn(on < 2 && 'opacity-40')} onClick={() => on >= 2 && onSet(writeShape(frets))}>
            {t('Use this')}
          </PillButton>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="bw-body-md text-muted-foreground">{t('Tap where the fingers go. Tap over a string for open or not played.')}</p>
        {/* Side by side only where every string keeps a finger's width. */}
        <div className="flex flex-wrap gap-x-5 gap-y-3 items-start">
          <div data-fretboard className="grid grid-cols-6 flex-1 min-w-[min(100%,276px)] max-w-[360px]">
            {frets.map((x, s) => (
              <button
                key={`h${s}`}
                type="button"
                aria-label={t('String {n}, {note}: {how}', { n: 6 - s, note: PITCH[s], how: x == null ? t('not played') : x ? t('fret {n}', { n: x }) : t('open', { context: 'string' }) })}
                onClick={() => set(s, x == null ? 0 : x === 0 ? null : 0)}
                className="h-11 flex items-center justify-center"
              >
                <svg viewBox="0 0 16 16" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                  {x == null ? <path d="M3 3L13 13M13 3L3 13" /> : x === 0 ? <circle cx={8} cy={8} r={5.5} /> : null}
                </svg>
              </button>
            ))}
            {[0, 1, 2, 3, 4].flatMap((i) =>
              frets.map((x, s) => {
                const r = from + i;
                return (
                  <button
                    key={`${i}:${s}`}
                    type="button"
                    aria-label={t('Fret {n}, string {s}', { n: r, s: 6 - s })}
                    aria-pressed={x === r}
                    onClick={() => set(s, x === r ? 0 : r)}
                    className={cn('relative h-11 flex items-center justify-center border-b border-foreground/60', !i && (from === 1 ? 'border-t-4 border-t-foreground' : 'border-t'))}
                  >
                    <span aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-foreground/60" />
                    {x === r && <span className="relative w-8 h-8 rounded-full bg-foreground" />}
                  </button>
                );
              }),
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:flex-col sm:items-start sm:pt-11">
            <span className="bw-body-sm text-muted-foreground">{t('From fret')}</span>
            <div role="group" aria-label={t('From fret')} className="flex flex-wrap gap-2 sm:max-w-[120px]">
              {FROM.map((n) => (
                <Selector key={n} size="md" selected={from === n} onClick={() => setFrom(n)}>
                  {String(n)}
                </Selector>
              ))}
              {!FROM.includes(from) && (
                <Selector size="md" selected onClick={() => setFrom(from)}>
                  {String(from)}
                </Selector>
              )}
            </div>
          </div>
        </div>
        {away > 0 && <p className="bw-body-sm text-muted-foreground">{t('A finger is on another fret: choose where it starts to see it.')}</p>}
      </div>
    </BwSheet>
  );
};
