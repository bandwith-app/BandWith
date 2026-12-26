import React from 'react';
import { PillButton } from '@/app/components/bw/Form';
import { FullScreenSheet } from '@/app/components/bw/Sheets';
import { Check } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { keyOf, missing, partName, startOf, type Page, type Run, type Start } from '@/lib/pages/paper';
import { sectionLabel } from '@/lib/songFormat';
import { watchSize } from '@/lib/watchSize';
import { PageSheet } from './PageSheet';
import type { PageFiles } from './usePageFiles';

/** A little above the finger: the name and the chords printed over the first bar belong to it. */
const ABOVE = 22;
/** One press of an arrow key moves a start this much of the page. */
const NUDGE = 0.01;
const round = (y: number) => Math.round(Math.max(0, Math.min(1, y)) * 1e4) / 1e4;

/** A part as it is called on the screen: "Chorus 2" when there are more, "Part 3" with no name. */
export function usePartNames(run: Run): (s: number) => string {
  const t = useT();
  return React.useCallback(
    (s: number) => {
      const { name, n } = partName(run, s);
      return name ? [sectionLabel(name, t), n].filter(Boolean).join(' ') : t('Part {n}', { n: n ?? s + 1 });
    },
    [run, t],
  );
}

/** Here the check says "it has its place", so the one being shown (black) has none until the tap: not a Selector, whose check says "chosen". */
const PartChip: React.FC<{ on: boolean; placed: boolean; onClick: () => void; children: React.ReactNode }> = ({ on, placed, onClick, children }) => {
  const t = useT();
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'relative h-9 px-4 inline-flex items-center gap-1.5 rounded-full bw-label-sm whitespace-nowrap active:scale-[var(--press-scale,0.97)] transition-transform after:absolute after:inset-x-0 after:-inset-y-1',
        on ? 'bg-surface-inverse text-surface-inverse-foreground' : 'border border-foreground/25 text-foreground',
      )}
    >
      {placed && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden />}
      {children}
      {placed && <span className="sr-only">{t('Done')}</span>}
    </button>
  );
};

/** Shows once where each part of the song starts on its pages: a tap for each, and the next one is asked. */
export const PlaceStarts: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  pages: readonly Page[];
  files: PageFiles;
  run: Run;
  starts: readonly Start[];
  onChange: (starts: Start[]) => void;
}> = ({ open, onClose, title, pages, files, run, starts, onChange }) => {
  const t = useT();
  const name = usePartNames(run);
  const [on, setOn] = React.useState<number | null>(null);
  const first = React.useRef(starts);
  first.current = starts;
  React.useEffect(() => {
    if (open) setOn(missing(run, first.current)[0] ?? null);
  }, [open, run]);
  const own = (s: number) => starts.find((x) => x.s === keyOf(run, s));

  const chips = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    chips.current?.querySelector('[data-on="true"]')?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, [on]);
  const list = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(0);
  React.useLayoutEffect(() => (open ? watchSize(list.current, () => setWidth(list.current?.clientWidth ?? 0)) : undefined), [open]);

  const put = (page: string, y: number, next: boolean) => {
    if (on === null) return;
    const key = keyOf(run, on);
    const all = [...starts.filter((x) => x.s !== key), { s: key, p: page, y: round(y) }];
    onChange(all);
    if (!next) return;
    const left = missing(run, all);
    setOn(left.find((s) => s > on) ?? left[0] ?? null);
  };
  const same = on !== null && !own(on) && startOf(run, starts, on);

  return (
    <FullScreenSheet
      open={open}
      onClose={onClose}
      title={t('Where each part starts')}
      overline={title}
      zIndex={170}
      top={
        // A phone on its side: one row, the pages need the height.
        <div className="flex flex-col gap-2 pb-3 [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:items-center">
          <div ref={chips} role="group" aria-label={t('Parts of the song')} className="min-w-0 [@media(max-height:500px)]:flex-1 flex gap-2 px-4 py-1 overflow-x-auto scrollbar-hide">
            {run.names.map((_, s) => (
              <span key={s} data-on={on === s} className="shrink-0">
                <PartChip on={on === s} placed={!!startOf(run, starts, s)} onClick={() => setOn(s)}>
                  {name(s)}
                </PartChip>
              </span>
            ))}
          </div>
          <p role="status" className="px-4 min-h-[2lh] bw-body-lg [@media(max-height:500px)]:w-2/5 [@media(max-height:500px)]:flex [@media(max-height:500px)]:items-center">
            {on === null
              ? t('All set: the pages follow Play. Tap a part to move it.')
              : same
                ? t('{part} is read in the same place. Tap the page if it’s written again.', { part: name(on) })
                : t('Tap where {part} begins.', { part: name(on) })}
          </p>
        </div>
      }
      footer={<PillButton onClick={onClose}>{t('Done')}</PillButton>}
    >
      <div ref={list} className="flex flex-col gap-2 w-full max-w-[760px] mx-auto pb-6">
        {width > 0 &&
          pages.map((p, i) => {
            const label = t('Page {n} of {total}', { n: i + 1, total: pages.length });
            return (
              <div
                key={p.id}
                role="button"
                tabIndex={0}
                aria-disabled={on === null}
                aria-label={on === null ? label : `${label}. ${t('Tap where {part} begins.', { part: name(on) })}`}
                className={on === null ? '' : 'cursor-pointer'}
                onClick={(e) => {
                  const r = e.currentTarget.querySelector('[data-paper-page]')?.getBoundingClientRect();
                  if (r?.height) put(p.id, (e.clientY - r.top - ABOVE) / r.height, true);
                }}
                onKeyDown={(e) => {
                  const mark = on === null ? undefined : own(on);
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    // At the top of the page; the arrows move it from there.
                    put(p.id, p.box?.[1] ?? 0, false);
                  } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && mark?.p === p.id) {
                    e.preventDefault();
                    put(p.id, mark.y + (e.key === 'ArrowDown' ? NUDGE : -NUDGE), false);
                  }
                }}
              >
                <PageSheet page={p} files={files} width={width} label={label}>
                  {run.names.map((_, s) => {
                    const at = own(s);
                    return (
                      at?.p === p.id && (
                        <span
                          key={s}
                          data-start={at.s}
                          aria-hidden
                          className="absolute flex justify-end pointer-events-none"
                          style={{ left: `${(p.box?.[0] ?? 0) * 100}%`, width: `${(p.box?.[2] ?? 1) * 100}%`, top: `${at.y * 100}%`, borderTop: `2px solid ${on === s ? '#000' : 'rgba(0,0,0,.5)'}` }}
                        >
                          <span className="px-2 py-0.5 rounded-bl-[8px] bg-black text-white bw-label-sm normal-case">{name(s)}</span>
                        </span>
                      )
                    );
                  })}
                </PageSheet>
              </div>
            );
          })}
      </div>
    </FullScreenSheet>
  );
};
