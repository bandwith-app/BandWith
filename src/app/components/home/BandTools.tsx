import React from 'react';
import { PillButton } from '@/app/components/bw/Form';
import { AlertCircle, ChevronRight, Plus } from '@/app/components/icons';
import { haptic } from '@/lib/haptics';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { HomeLabel, ROW_TITLE } from './HomeLabel';

/**
 * Home's "Band tools": what the band runs on (songs, members, gear,
 * to-dos, contracts). One card of rows, like Your turn and Coming up.
 *
 * - With something in it: the live line ("19 songs · 1 learning"), with a mark
 *   when something is broken, late or missing.
 * - Empty: what it is for, and for admins "Set up" (the row's own tap).
 * - Not read (offline, a failed read): the name only. Never "Set up" on a guess.
 */
export interface BandTool {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  /** 'empty' only when the count was read and it is zero. */
  state: 'filled' | 'empty' | 'unknown';
  /** The live line when filled; what the tool is for when empty. */
  line?: string;
  /** What is broken, late or missing, in words ("1 in repair"): said with its mark. */
  attention?: string;
  onOpen: () => void;
}

interface BandToolsProps {
  title: string;
  tools: BandTool[];
  /** Admins set the band up; members only read. */
  canSetUp: boolean;
  /** While the band is new: why to set these up. */
  intro?: boolean;
  /** "1 of 4 set up". */
  progress?: { done: number; total: number } | null;
  onSeeAll?: () => void;
  /** 2.0, a phone, the band set up: one tile per tool, still one tap each; their live lines are under "See all". */
  compact?: boolean;
  /** The outlined "New song" under the tools. */
  newSong?: { label: string; onClick: () => void };
}

/** The last tile fills its row: no hole at the end of the grid. */
const LAST_SPAN: Record<number, string> = { 0: '', 1: 'col-span-3', 2: 'col-span-2' };

export const BandTools: React.FC<BandToolsProps> = ({ title, tools, canSetUp, intro, progress, onSeeAll, compact, newSong }) => {
  const t = useT();
  return (
    <section className="@container flex flex-col gap-3" aria-label={title} data-testid="band-tools">
      <HomeLabel
        link={onSeeAll ? { label: t('See all'), onClick: onSeeAll } : undefined}
      >
        {title}
      </HomeLabel>
      {intro && (
        <div className="-mt-2 flex flex-col gap-1.5 text-muted-foreground">
          <p className="bw-body-sm">{t('Set these up once. Every gig and rehearsal uses them.')}</p>
          {progress && <p className="bw-label-sm text-foreground">{t('{done} of {total} set up', { done: progress.done, total: progress.total })}</p>}
        </div>
      )}
      {compact ? (
        <ul className={cn('grid gap-px rounded-[24px] overflow-hidden bg-border', tools.length === 4 ? 'grid-cols-2' : 'grid-cols-3')} data-testid="band-tool-tiles">
          {tools.map((tool, i) => {
            const Icon = tool.icon;
            return (
              <li key={tool.key} className={cn('flex bg-card', tools.length !== 4 && i === tools.length - 1 && LAST_SPAN[tools.length % 3])}>
                <button
                  type="button"
                  onClick={tool.onOpen}
                  // What the tile shows first, so the name holds it (WCAG 2.5.3).
                  aria-label={[[tool.label, tool.attention].filter(Boolean).join(': '), tool.line].filter(Boolean).join(tool.attention ? '. ' : ': ')}
                  className="relative w-full min-w-0 min-h-[84px] flex flex-col items-start justify-between gap-3 p-4 @max-[300px]:px-2.5 text-left text-foreground cursor-pointer transition-colors hover:bg-foreground/[0.04] active:bg-foreground/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <Icon className="w-5 h-5" aria-hidden />
                  {tool.attention && <AlertCircle aria-hidden data-attention className="absolute top-[18px] right-4 w-4 h-4" />}
                  <span className="max-w-full flex flex-col gap-1 bw-label-xs [overflow-wrap:anywhere]">
                    <span>{tool.label}</span>
                    {/* A space in the text too: read without it, the two are one word ("Gear1 in repair"). */}
                    {tool.attention && ' '}
                    {tool.attention && <span className="text-muted-foreground">{tool.attention}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
      <>
      {/* gap-px over the border colour: hairlines that work on one column and on two. */}
      <ul className="grid grid-cols-1 @min-[600px]:grid-cols-2 gap-px rounded-[24px] overflow-hidden bg-border">
        {tools.map((tool, i) => {
          const Icon = tool.icon;
          const setUp = canSetUp && tool.state === 'empty';
          return (
            <li key={tool.key} className={cn('flex bg-card', tools.length % 2 === 1 && i === tools.length - 1 && '@min-[600px]:col-span-2')}>
              <button
                type="button"
                onClick={tool.onOpen}
                className="w-full min-w-0 min-h-[72px] flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-left text-foreground cursor-pointer transition-colors hover:bg-foreground/[0.04] active:bg-foreground/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span aria-hidden className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 bg-background/60 dark:bg-black/25">
                  <Icon className="w-5 h-5" aria-hidden />
                </span>
                {/* Narrow screens, long words or large text: the pill goes under the words, not over them. */}
                <span className="flex-1 basis-[8.5rem] min-w-0 flex flex-col gap-1">
                  <span className={ROW_TITLE}>{tool.label}</span>
                  {tool.line && (
                    <span className={cn('flex items-baseline gap-2', tool.state === 'filled' ? 'bw-label-sm' : 'bw-body-sm', tool.attention ? 'text-foreground' : 'text-muted-foreground')}>
                      {tool.attention && <AlertCircle aria-hidden data-attention className="w-4 h-4 shrink-0 -my-0.5 translate-y-[3px]" />}
                      <span className="min-w-0 break-words">{tool.line}</span>
                    </span>
                  )}
                </span>
                {setUp ? (
                  <span className="ml-auto shrink-0 min-h-11 px-4 rounded-full border-[1.5px] border-foreground/40 bw-label-sm whitespace-nowrap flex items-center">
                    {t('Set up', { context: 'button' })}
                  </span>
                ) : (
                  <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
                )}
              </button>
            </li>
          );
        })}
      </ul>
      </>
      )}
      {newSong && (
        <PillButton variant="outline" size="md" icon={<Plus className="w-4 h-4" />} onClick={() => { haptic.tap(); newSong.onClick(); }}>
          {newSong.label}
        </PillButton>
      )}
    </section>
  );
};
