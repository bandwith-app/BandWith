import React from 'react';
import { Play } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { useT } from '@/lib/i18n';
import { cleanLabel } from '@/lib/followTempo';
import { lyricsLineText } from '@/lib/personalNotes';
import { sectionLabel } from '@/lib/songFormat';
import type { SongPlay } from './useSongPlay';

/**
 * "Play from a point", without holding anything: the song's parts in the order they are played,
 * each with its lines, or its bars when the chart or the score is what is read.
 */
export const PlayPointSheet: React.FC<{ open: boolean; onClose: () => void; play: SongPlay; title: string; byBars: boolean }> = ({ open, onClose, play, title, byBars }) => {
  const t = useT();
  const ctx = play.follow.ctx;
  const go = (bar: number) => {
    play.playBar(bar);
    onClose();
  };
  return (
    <BwSheet open={open && !!ctx} onClose={onClose} overline={title} title={t('Play from a point')} zIndex={110}>
      <div data-play-points className="dark text-foreground flex flex-col gap-5 pb-2">
        {open &&
          ctx?.timeline.sections.map((sec, k) => {
            const name = sec.label ? sectionLabel(cleanLabel(sec.label) ?? sec.label, t) : t('Bar {n}', { n: sec.start + 1 });
            const lines = byBars ? [] : ctx.ownLines[k];
            return (
              <section key={k} aria-label={name} className="flex flex-col gap-1">
                <button type="button" onClick={() => go(sec.start)} className="min-h-12 -mx-2 px-2 rounded-[12px] flex items-center gap-3 text-left">
                  <Play className="w-4 h-4 shrink-0" aria-hidden />
                  <span className="bw-label-md">{name}</span>
                </button>
                {lines.length > 0
                  ? lines.map((i) => {
                      const text = lyricsLineText(ctx.lines[i].text);
                      return text ? (
                        <button key={i} type="button" onClick={() => go(Math.min(ctx.timeline.bars.length - 1, Math.floor(ctx.timeline.lines[i] + 1e-9)))} className="min-h-11 -mx-2 pl-9 pr-2 rounded-[12px] flex items-center text-left bw-body-md text-muted-foreground">
                          {text}
                        </button>
                      ) : null;
                    })
                  : (byBars || !ctx.lines.length) && (
                      <div className="flex flex-wrap gap-2 pl-7">
                        {Array.from({ length: sec.length }, (_, n) => (
                          <button key={n} type="button" aria-label={t('{section} · Bar {n}', { section: name, n: n + 1 })} onClick={() => go(sec.start + n)} className="w-11 h-11 rounded-[12px] border border-border bw-num bw-label-sm">
                            {n + 1}
                          </button>
                        ))}
                      </div>
                    )}
              </section>
            );
          })}
      </div>
    </BwSheet>
  );
};
