import React from 'react';
import { MusicSymbol } from '@/app/components/ui/MusicSymbol';
import { sectionLabel } from '@/lib/songFormat';
import { useT } from '@/lib/i18n';
import { dress, ROOM, type Linked, type Over } from '@/lib/songPage/score';
import { ScoreSheet, scoreZoom, type Box, type NoteBox } from './ScoreSheet';
import { NoteText } from '@/app/components/ui/Accidentals';

/** The filler the engraver keeps a row's place with: one "m" at this size, in px. */
const CHAR = 18;

/**
 * One part on the song's own structure (score.ts): the notes are the file's; the repeats, the
 * chords, the parts of the song and the band's signs are the chart's, drawn with its own icons.
 */
export const DressedScore: React.FC<{
  xml: string;
  linked: Linked;
  part: string;
  size: number;
  semitones: number;
  /** Every bar in the order it is played, for who doesn't read repeat signs. */
  full: boolean;
  /** The bars are the song's: they light, and a hold plays from there. */
  follows: boolean;
  /** For screen readers, with how many bars are drawn. */
  label: (bars: number) => string;
  muted: string;
  /** Mine, over all of it: `cells`, the bar each measure is. */
  mine?: (boxes: Box[], host: HTMLElement, notes: NoteBox[], cells: string[]) => React.ReactNode;
  /** The file no longer has this part. */
  gone: React.ReactNode;
}> = ({ xml, linked, part, size, semitones, full, follows, label, muted, mine, gone }) => {
  const zoom = scoreZoom(size);
  const sheet = React.useMemo(
    () => dress(xml, linked, part, { full, signs: true, room: (px) => 'm'.repeat(Math.max(1, Math.round(px / (CHAR * zoom)) - 1)) }),
    [xml, linked, part, full, zoom],
  );
  const over = sheet?.over;
  const cells = sheet?.cells;
  const marks = React.useCallback(
    (boxes: Box[], host: HTMLElement, notes: NoteBox[]) => (
      <>
        {over && <Marks boxes={boxes} host={host} over={over} />}
        {cells && mine?.(boxes, host, notes, cells)}
      </>
    ),
    [over, cells, mine],
  );
  if (!sheet) return <>{gone}</>;
  return <ScoreSheet page xml={sheet.xml} cells={follows ? sheet.cells : undefined} size={size} semitones={semitones} label={label(sheet.cells.length)} muted={muted} over={marks} />;
};

interface Put {
  i: number;
  line: number;
  over: Over;
  at: 'a' | 'z';
  x: number;
  y: number;
  right: number;
}

/** What stands over a bar, where the engraver kept it a place. */
const Marks: React.FC<{ boxes: Box[]; host: HTMLElement; over: Map<number, Over> }> = ({ boxes, host, over }) => {
  const tr = useT();
  const [puts, setPuts] = React.useState<Put[]>([]);
  const row = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const o = host.getBoundingClientRect();
    const next: Put[] = [];
    host.querySelectorAll<SVGTextElement>('svg text').forEach((el) => {
      const m = el.textContent?.match(new RegExp(`${ROOM}(\\d+)([az])`));
      if (!m) return;
      const r = el.getBoundingClientRect();
      const i = Number(m[1]);
      const b = boxes.find((x) => x.measure === i);
      const v = over.get(i);
      el.style.visibility = 'hidden';
      if (b && v) next.push({ i, line: 0, over: v, at: m[2] as 'a' | 'z', x: Math.min(Math.max(r.left - o.left, b.left + 4), b.left + b.width), y: r.top - o.top + r.height / 2, right: b.left + b.width });
    });
    // Several lines over one bar: from the top.
    next.sort((a, b) => a.i - b.i || a.y - b.y).forEach((p, k) => {
      const q = next[k - 1];
      p.line = p.at === 'a' && q?.i === p.i && q.at === 'a' ? q.line + 1 : 0;
    });
    setPuts(next);
  }, [boxes, over, host]);
  // A row near the edge slides left until it fits; over a chord's name, a beam or the frame of a lit bar, a little higher.
  React.useLayoutEffect(() => {
    const here = row.current;
    if (!here) return;
    here.querySelectorAll<HTMLElement>('[data-bar-mark=a]').forEach((e) => {
      e.style.transform = 'translateY(-50%)';
      const past = e.offsetLeft + e.offsetWidth - here.clientWidth;
      if (past > 0) e.style.transform += ` translateX(${-Math.min(past, e.offsetLeft)}px)`;
    });
    const names = [...host.querySelectorAll('svg text'), ...host.querySelectorAll('.vf-beam, .vf-stem, .vf-notehead')].filter((x) => getComputedStyle(x).visibility !== 'hidden').map((x) => x.getBoundingClientRect());
    const top = here.getBoundingClientRect().top;
    const frames = new Map<string, number>();
    const all = [...here.querySelectorAll<HTMLElement>('[data-bar-mark]')].map((e) => ({ e, of: e.dataset.of! }));
    for (const { e, of } of all) {
      e.style.marginTop = '';
      const r = e.getBoundingClientRect();
      const frame = e.dataset.barMark === 'a' ? boxes.find((b) => `${b.measure}` === of) : undefined;
      if (frame) frames.set(of, Math.max(frames.get(of) ?? 0, r.bottom - top - frame.top));
    }
    for (const { e, of } of all) {
      const r = e.getBoundingClientRect();
      const up = Math.max(0, e.dataset.barMark === 'a' ? (frames.get(of) ?? 0) : 0, ...names.filter((n) => n.left < r.right && n.right > r.left && n.top + 3 < r.bottom && n.bottom > r.top).map((n) => r.bottom - n.top - 3));
      if (up && up < 28) e.style.marginTop = `${-up}px`;
    }
  }, [puts, host, boxes]);
  return (
    <div ref={row} data-measured data-marks className="absolute inset-0 pointer-events-none">
      {puts.map(({ i, line, over: v, at, x, y, right }) =>
        at === 'a' ? (
          <span key={`${i}a${line}`} data-bar-mark="a" data-of={i} className="absolute flex items-center gap-2 whitespace-nowrap" style={{ left: x, top: y + (v.cues.length > 1 ? (line - (v.cues.length - 1)) * 4 : 0) }}>
            {!line && v.label && <span className="bw-label-md uppercase text-muted-foreground"><NoteText text={v.label.length > 2 ? sectionLabel(v.label, tr) : v.label} /></span>}
            {!line && v.symbols.map((s) => <MusicSymbol key={s} id={s} size={1.4} page />)}
            {v.cues[line] && (
              <span data-cue className="rounded-[4px] border-[1.5px] border-current bg-background px-1 text-[12px] leading-[15px] font-bold">
                {v.cues[line]}
              </span>
            )}
          </span>
        ) : (
          <span key={`${i}z`} data-bar-mark="z" data-of={i} className="absolute flex items-center gap-1 whitespace-nowrap bw-label-sm normal-case font-bold" style={{ right: `calc(100% - ${right}px)`, top: y, transform: 'translateY(-50%)' }}>
            {v.toCoda && (
              <span role="img" aria-label={tr('To coda')} className="flex items-center gap-1">
                {tr('To', { context: 'coda' })} <MusicSymbol id="coda" size={1.4} page decorative />
              </span>
            )}
            {v.end.join(' ')}
          </span>
        ),
      )}
    </div>
  );
};
