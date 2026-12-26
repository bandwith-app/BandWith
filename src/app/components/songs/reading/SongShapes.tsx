import React from 'react';
import { ChordDiagram, ChordTapContext, shapeInWords, shapeOf, ShapesRow } from '@/app/components/ui/ChordShapes';
import { ChordToken } from '@/app/components/ui/MusicSymbol';
import { useTranspose } from '@/app/components/ui/Transpose';
import { useSystemBack } from '@/lib/backStack';
import { useT } from '@/lib/i18n';
import type { SongContent, SongView } from '@/lib/songFormat';
import { chordsUsed } from '@/lib/songPage/shapes';
import { usePencilInHand } from '@/lib/songPage/pencilInHand';
import { useBandMarks, useGuitarChords } from '@/lib/songPage/prefs';
import { transposeChord } from '@/lib/transpose';

const CARD_W = 132;
const CARD_H = 172;

/**
 * Chord shapes for who reads (Repertoire 2.0, block 15): every chord of the
 * song, when the band shows them in it or this person wants them on every song
 * ("Guitar chords" in My setup), and one alone with a tap on its name, over
 * the words or in the chart. The row stands only with the chords over the words. Moved to another key they are the app's own:
 * a shape drawn by hand can't move.
 */
export const SongShapes: React.FC<{ content: SongContent; view: SongView | null | undefined; /** Two columns: they stand at the right of the words. */ beside: boolean; /** The song plays, or a finger writes on it: a tap on a chord is a tap on the page. */ off: boolean; children: React.ReactNode }> = ({ content, view, beside, off: busy, children }) => {
  const t = useT();
  const pencil = usePencilInHand();
  const off = busy || pencil;
  const { semitones, flats } = useTranspose();
  const marksOn = useBandMarks();
  const mine = useGuitarChords();
  const here = view === 'chords';
  const taps = here || view === 'structure';
  const own = semitones ? undefined : content.marks?.shapes;
  const chords = React.useMemo(() => (here ? [...new Set(chordsUsed(content).map((c) => transposeChord(c, semitones, flats)))] : []), [here, content, semitones, flats]);
  const shown = here && (mine || (marksOn && !!content.marks?.showShapes));
  const root = React.useRef<HTMLDivElement>(null);
  const [one, setOne] = React.useState<{ chord: string; x: number; y: number } | null>(null);
  const close = React.useCallback(() => setOne(null), []);
  React.useEffect(close, [close, view, off, semitones, content.lyrics]);
  useSystemBack(!!one, close);
  React.useEffect(() => {
    if (!one) return;
    const out = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !root.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('keydown', out);
    document.addEventListener('click', out);
    return () => {
      document.removeEventListener('keydown', out);
      document.removeEventListener('click', out);
    };
  }, [one, close]);
  const tap = React.useCallback((chord: string, el: Element) => {
    const o = root.current?.getBoundingClientRect();
    if (!o) return;
    const r = el.getBoundingClientRect();
    const scroller = root.current!.closest('[data-song-body]')?.getBoundingClientRect();
    // Over the chord, not under the finger; under its word (or its bar) when there's no room above.
    const under = el.closest('[data-bar]') ? 12 : 40;
    const over = r.top - CARD_H - 8 > (scroller?.top ?? 0);
    const at = { chord, x: Math.round(Math.max(0, Math.min(r.left - o.left - 12, o.width - CARD_W))), y: Math.round(over ? r.top - o.top - CARD_H - 8 : r.bottom - o.top + under) };
    setOne((was) => (was?.chord === chord && was.x === at.x && was.y === at.y ? null : at));
  }, []);
  const shape = one ? shapeOf(one.chord, own) : undefined;
  const row = shown && chords.length > 0;
  return (
    <ChordTapContext.Provider value={taps && !off ? tap : null}>
      <div
        ref={root}
        data-shapes-beside={(row && beside) || undefined}
        className={row && beside ? 'relative flex items-start gap-6' : 'relative'}
        // A tap anywhere puts the shape away, and does nothing else.
        onClickCapture={(e) => {
          if (!one || (e.target as Element).closest?.('[data-tap-chord]')) return;
          e.stopPropagation();
          close();
        }}
      >
        <div className={row && beside ? 'flex-1 min-w-0' : undefined}>{children}</div>
        {row && (
          <ShapesRow
            chords={chords}
            own={own}
            size={beside ? 72 : 64}
            className={beside ? 'w-[104px] shrink-0 flex-col flex-nowrap items-center sticky top-2 max-h-[calc(100dvh-16rem)] overflow-y-auto overscroll-contain py-2 border-l border-border' : 'pt-8'}
          />
        )}
        {one && (
          <div data-one-shape role="status" className="absolute z-30 rounded-[16px] border-[1.5px] border-foreground bg-card text-card-foreground flex flex-col items-center justify-center gap-2 px-3 py-3" style={{ left: one.x, top: one.y, width: CARD_W, minHeight: CARD_H }}>
            <span aria-hidden className="bw-body-lg font-bold">
              <ChordToken token={one.chord} />
            </span>
            {shape ? <ChordDiagram shape={shape} size={92} label={shapeInWords(t, one.chord, shape)} /> : <span className="bw-body-sm text-muted-foreground text-center">{t('No shape for this chord yet')}</span>}
          </div>
        )}
      </div>
    </ChordTapContext.Provider>
  );
};
