/** Bars, sections, sound and lyrics on one ruler, over every step of the Track page. */
import React from 'react';
import { Minus, Plus } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { sectionLabel } from '@/lib/songFormat';
import { barLength } from '@/lib/track/grid';
import { bpmNumber, temposOf } from '@/lib/track/plan';
import { PEAKS_PER_S } from '@/lib/track/sound';
import type { Track } from './useTrack';

/** How wide a bar is, px. */
const ZOOMS = [14, 26, 60, 130];
const WAVE = 64;

export const TrackTimeline: React.FC<{ track: Track }> = ({ track }) => {
  const t = useT();
  const { sound, plan, meter, num, starts, all, lines, now, playing, sel, tab, len, hasFile } = track;
  const ear = track.ear?.kind === 'sections' ? track.ear.at : null;
  const [zoom, setZoom] = React.useState(1);
  const [drag, setDrag] = React.useState<number | null>(null);
  const grabbed = React.useRef(0);
  const box = React.useRef<HTMLDivElement>(null);
  /** Pixels a second. */
  const px = (ZOOMS[zoom] * 1000) / barLength(plan.bpm, meter);
  const x = (ms: number) => (ms / 1000) * px;
  const at = (tick: number) => x(track.msAt(tick));
  const width = x(sound.ms);
  const every = [1, 2, 4, 8, 16].find((n) => n * ZOOMS[zoom] > 40) ?? 16;
  const words = tab === 'lyrics' && !track.ear;
  /** A song with no file has no wave: its room goes. */
  const wave = hasFile ? WAVE : 0;

  const drawn = React.useMemo(() => {
    const per = Math.max(1, Math.round((PEAKS_PER_S * 3) / px));
    const out: string[] = [];
    for (let i = 0; i < sound.peaks.length; i += per) {
      let v = 0;
      for (let k = i; k < i + per; k++) v = Math.max(v, sound.peaks[k] ?? 0);
      const h = Math.max(1, v * WAVE);
      out.push(`M${((i / PEAKS_PER_S) * px).toFixed(1)} ${((WAVE - h) / 2).toFixed(1)}v${h.toFixed(1)}`);
    }
    return out.join('');
  }, [sound, px]);

  // The bar being played stays in sight.
  React.useEffect(() => {
    const s = box.current;
    if (!s) return;
    const p = x(now);
    if (p < s.scrollLeft + 8 || p > s.scrollLeft + s.clientWidth * (playing ? 0.8 : 0.95)) s.scrollLeft = p - s.clientWidth * 0.2;
  }, [now, px]); // eslint-disable-line react-hooks/exhaustive-deps -- only when it moves

  const canMove1 = tab === 'tempo' && !track.ear && hasFile;
  const wordsTop = 66 + wave + 10;
  return (
    <div className="shrink-0 relative border-y border-border bg-card text-card-foreground">
      <div ref={box} data-timeline tabIndex={0} aria-label={t('The song, bar by bar')} className="overflow-x-auto overflow-y-hidden">
        <div
          className="relative"
          style={{ width: Math.max(width, 1), height: 78 + wave + (words ? 48 : 0), minWidth: '100%' }}
          onClick={(e) => track.seek(Math.min(sound.ms, ((e.clientX - e.currentTarget.getBoundingClientRect().left) / px) * 1000))}
        >
          {Array.from({ length: Math.ceil(len / every) + 1 }, (_, i) => i * every).map((b) => (
            <span key={b} aria-hidden className="absolute top-0 bottom-0 border-l border-border pl-1 pt-1 bw-label-xs text-muted-foreground tabular-nums" style={{ left: at(b * num) }}>
              {b + 1}
            </span>
          ))}
          {!ear && plan.sections.map((s, k) => {
            const left = at(starts[k] * num);
            const right = at((starts[k] + s.bars) * num);
            return (
              <button
                key={k}
                type="button"
                tabIndex={-1}
                data-block={k}
                aria-label={sectionLabel(s.name, t)}
                onClick={(e) => {
                  e.stopPropagation();
                  track.pick(k);
                }}
                className={cn('absolute top-6 h-8 rounded-[8px] px-2 text-left bw-label-sm truncate border', k === sel ? 'bg-foreground text-background border-foreground' : 'bg-background text-foreground border-border')}
                style={{ left: left + 1, width: Math.max(6, right - left - 2) }}
              >
                {right - left > 34 ? sectionLabel(s.name, t) : ''}
              </button>
            );
          })}
          {ear?.map((b, i) => (
            <span key={i} className="absolute top-6 h-8 px-2 rounded-[8px] bg-foreground text-background flex items-center bw-label-sm" style={{ left: at(b * num) + 1 }}>
              {sectionLabel(track.ear?.names?.[i] ?? '', t)}
            </span>
          ))}
          {hasFile && (
            <svg aria-hidden className="absolute left-0 top-[66px] text-foreground/45" width={width} height={WAVE}>
              <path d={drawn} stroke="currentColor" strokeWidth={Math.min(2, px / 14 + 0.6)} />
            </svg>
          )}
          {words && all.map((l, j) => {
            const next = all[j + 1];
            const left = at(l.tick);
            const right = next ? at(next.tick) : left + 160;
            const lit = now > 0 && track.msAt(l.tick) <= now + 40 && (!next || track.msAt(next.tick) > now + 40);
            return (
              <span
                key={l.i}
                aria-hidden
                className={cn('absolute h-9 rounded-[8px] px-2 flex items-center bw-body-sm border border-border overflow-hidden', lit ? 'bg-accent text-accent-foreground' : 'bg-background text-foreground')}
                style={{ top: wordsTop, left: left + 1, width: Math.max(4, right - left - 2) }}
              >
                <span className="truncate">{right - left > 30 ? lines[l.i]?.text || t('Chords') : ''}</span>
              </span>
            );
          })}
          {tab === 'tempo' && !track.ear && temposOf(plan, meter).slice(1).map((c) => (
            <span key={c.bar} aria-hidden data-flag className="absolute top-14 bottom-0 border-l-2 border-foreground pointer-events-none z-10" style={{ left: x(c.ms) }}>
              <span className="absolute left-0 top-1 h-6 px-2 rounded-r-[8px] bg-foreground text-background flex items-center bw-label-md tabular-nums">{bpmNumber(Math.round(c.bpm))}</span>
            </span>
          ))}
          {canMove1 && (
            <button
              type="button"
              data-one
              aria-label={t('The 1. The arrow keys move it')}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                const by = e.key === 'ArrowRight' ? 10 : e.key === 'ArrowLeft' ? -10 : 0;
                if (!by) return;
                e.preventDefault();
                track.bar1Ref.current?.(plan.bar1 + by);
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                grabbed.current = e.clientX - x(plan.bar1);
                setDrag(plan.bar1);
              }}
              onPointerMove={(e) => {
                if (drag != null) setDrag(Math.max(0, ((e.clientX - grabbed.current) / px) * 1000));
              }}
              onPointerUp={() => {
                if (drag != null && drag !== plan.bar1) track.bar1Ref.current?.(drag);
                setDrag(null);
              }}
              onPointerCancel={() => setDrag(null)}
              className="absolute top-14 bottom-0 w-11 touch-none cursor-ew-resize z-20"
              style={{ left: x(drag ?? plan.bar1) }}
            >
              <span className="absolute left-0 top-0 bottom-0 w-0.5 bg-foreground" />
              <span className="absolute left-0 bottom-0 w-7 h-7 rounded-r-[8px] bg-foreground text-background flex items-center justify-center bw-label-md">1</span>
            </button>
          )}
          <span aria-hidden className="absolute top-0 bottom-0 w-0.5 bg-[color:var(--destructive)] pointer-events-none z-10" style={{ left: x(now) }} />
        </div>
      </div>
      {hasFile && (
        <div className="absolute right-2 flex gap-1 z-20" style={{ bottom: words ? 58 : 10 }}>
          <IconButton label={t('Zoom out')} size="sm" icon={<Minus />} className="bg-background" disabled={!zoom} onClick={() => setZoom(zoom - 1)} />
          <IconButton label={t('Zoom in')} size="sm" icon={<Plus />} className="bg-background" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom(zoom + 1)} />
        </div>
      )}
    </div>
  );
};
