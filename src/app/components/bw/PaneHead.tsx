import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { keepHyphenatedWhole, useRoomToPin } from './Screen';
import { useWordFit, WORD_FIT_STEPS } from './useWordFit';

/**
 * The head of what is open beside a list on two columns: a song, a setlist, a person, a gig's gear, an item,
 * a kit, a contract. One for all of them: the name at 32 px on the line of the list's own Back, its facts
 * under it, its buttons at the end of that line. 83 px with a name of one line; a longer name takes the lines
 * it needs. It stays while the page scrolls, as a song's always did.
 */
export const PaneHead: React.FC<{
  title: string;
  /** What it is, in one line: it starts where the name does. */
  facts?: React.ReactNode;
  /** A face, a day in dots: 60 px at most, as tall as the two lines. */
  leading?: React.ReactNode;
  /** 44 px buttons, 8 px apart. */
  actions?: React.ReactNode;
  /** The name and its facts, for a page that measures them (a song's). */
  nameRef?: React.Ref<HTMLDivElement>;
  factsRef?: React.Ref<HTMLDivElement>;
  className?: string;
}> = ({ title, facts, leading, actions, nameRef, factsRef, className }) => {
  const { headerRef, room } = useRoomToPin(true);
  const titleRef = React.useRef<HTMLHeadingElement>(null);
  const size = useWordFit(titleRef, WORD_FIT_STEPS.h1);
  return (
    <header
      ref={headerRef}
      data-pane-head
      className={cn('shrink-0 w-full px-4 pb-2 flex items-start gap-x-4 gap-y-2 bg-background', room && 'sticky top-0 z-20', className)}
      style={{ paddingTop: 'calc(var(--safe-top, 0px) + 12px)' }}
    >
      {leading && <div className="shrink-0 min-h-[60px] flex items-center">{leading}</div>}
      <div ref={nameRef} data-song-name={nameRef ? '' : undefined} data-pane-name className="flex-1 min-w-0 flex flex-col gap-1">
        <div className="min-h-11 flex items-center">
          <h1 ref={titleRef} className="bw-h1 min-w-0 [overflow-wrap:anywhere]" style={size ? { fontSize: size } : undefined}>
            {keepHyphenatedWhole(title)}
          </h1>
        </div>
        {facts && (
          <div ref={factsRef} className="bw-label-sm text-muted-foreground min-w-0">
            {facts}
          </div>
        )}
      </div>
      {actions && <div data-pane-actions className="shrink-0 flex gap-2">{actions}</div>}
    </header>
  );
};
