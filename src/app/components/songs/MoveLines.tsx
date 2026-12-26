/**
 * Lyrics timing: every line lights a touch too early or too late (another
 * recording of the song, a longer intro, a slow finger): I move them all
 * together, while the track plays and shows the line Live would light.
 * Nothing is written until Save.
 */
import React from 'react';
import { haptic } from '@/lib/haptics';
import { intlLocale, useT } from '@/lib/i18n';
import { LINE_LEAD_MS } from '@/lib/playhead';
import { MOVE_LIMIT_MS } from '@/lib/syncLinesDraft';

const STEPS = [-500, -100, 100, 500];

const seconds = (ms: number) => (Math.abs(ms) / 1000).toLocaleString(intlLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const MoveLines: React.FC<{
  /** Each line's words, and where it starts now (ms into the track), in singing order. `until`: two voices at once, where it goes off. */
  lines: { text: string; ms: number; until?: number }[];
  /** Moved so far, ms: minus is earlier. */
  shift: number;
  onShift: (ms: number) => void;
  /** The track's position, ms. */
  position: () => number;
  playing: boolean;
  /** The track's position when it last said so: redraws a paused track that was moved. */
  now: number;
}> = ({ lines, shift, onShift, position, playing, now }) => {
  const t = useT();
  // Lit as Live lights it: a touch before the line is sung.
  const litAt = (ms: number) => {
    let i = -1;
    lines.forEach((l, k) => {
      if (l.ms - LINE_LEAD_MS <= ms) i = k;
    });
    // The other voice's line before it, not over yet.
    const held = i > 0 && ms < (lines[i - 1].until ?? 0);
    return held ? `${i - 1},${i}` : String(i);
  };
  const [lit, setLit] = React.useState('-1');
  const words = lit.split(',').flatMap((i) => lines[Number(i)] ?? []);
  const read = React.useRef(() => {});
  read.current = () => setLit(litAt(position()));
  React.useEffect(() => read.current(), [now, lines, playing]);
  React.useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const loop = () => {
      read.current();
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  // The first line can't start before the track does.
  const least = Math.max(-MOVE_LIMIT_MS, shift - Math.max(0, lines[0]?.ms ?? 0));
  const move = (by: number) => {
    haptic.tap();
    onShift(shift + by);
  };
  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-card text-card-foreground px-4 py-4" aria-label={t('Move all lines')} data-move-lines>
      <p className="bw-label-md">{t('Move all lines')}</p>
      <p className="bw-body-sm text-muted-foreground">{t('Do the lines light too early or too late? Play the track and move them all together.')}</p>
      <div className="flex flex-col gap-1 border-l-2 border-foreground pl-3 min-h-12 justify-center">
        <span className="bw-label-sm text-muted-foreground">{t('Lit in Live now')}</span>
        <span className="bw-body [overflow-wrap:anywhere] flex flex-col" data-move-lit>
          {words.length ? words.map((l, i) => <span key={i}>{l.text}</span>) : '…'}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2">
        {(['earlier', 'later'] as const).map((way) => (
          <div key={way} className="flex flex-col gap-1.5 min-w-0">
            <span className="bw-label-sm text-muted-foreground">{way === 'earlier' ? t('Earlier') : t('Later')}</span>
            <div className="flex flex-wrap gap-2">
              {STEPS.filter((s) => (way === 'earlier' ? s < 0 : s > 0)).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => move(s)}
                  disabled={s < 0 ? shift + s < least : shift + s > MOVE_LIMIT_MS}
                  aria-label={s < 0 ? t('All lines {s} s earlier', { s: seconds(s) }) : t('All lines {s} s later', { s: seconds(s) })}
                  className="flex-1 min-w-[64px] min-h-11 px-2 rounded-full border border-border text-foreground bw-label-sm active:bg-foreground active:text-background disabled:opacity-30"
                >
                  {seconds(s)} s
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p role="status" className="bw-body-sm text-muted-foreground" data-move-shift>
        {shift === 0 ? t('Not moved.') : shift < 0 ? t('{s} s earlier than before. Save to keep it.', { s: seconds(shift) }) : t('{s} s later than before. Save to keep it.', { s: seconds(shift) })}
      </p>
    </section>
  );
};
