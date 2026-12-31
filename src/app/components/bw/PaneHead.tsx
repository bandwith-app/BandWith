import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { usePosture } from '@/lib/posture';
import { HeadName, keepHyphenatedWhole, NavBackButton, useCollapsingHeader, useRoomToPin } from './Screen';
import { useWordFit, WORD_FIT_STEPS } from './useWordFit';

/** Set on a page over its list (one column): the head has its Back, on its own row with the buttons. */
export const PaneBack = React.createContext<(() => void) | null>(null);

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
  /** A large leading (a day in dots): on a narrow page the name goes under it, the buttons stay beside it. */
  stacks?: boolean;
  /**
   * A head too tall to stay (a day in dots over a long name), on a page over its list: as the page scrolls
   * only Back and the name at its size stay, as on the list's own header.
   */
  collapses?: boolean;
}> = ({ title, facts, leading, actions, stacks, collapses, nameRef, factsRef, className }) => {
  const back = React.useContext(PaneBack);
  // As a laptop the Duo keeps the whole head on its Display (.bw-fold-form).
  const tabletop = usePosture().posture === 'tabletop';
  const collapse = !!collapses && !!back && !tabletop;
  const { headerRef, room } = useRoomToPin(!collapse);
  const { rowRef, titleRef, collapsed } = useCollapsingHeader(collapse);
  const size = useWordFit(titleRef, WORD_FIT_STEPS.h1);
  const buttons = actions && <div data-pane-actions className={cn('shrink-0 flex gap-2', stacks && '@max-[500px]:ml-auto')}>{actions}</div>;
  const named = (
    <>
      {leading && <div className="shrink-0 min-h-[60px] flex items-center">{leading}</div>}
      <div ref={nameRef} data-song-name={nameRef ? '' : undefined} data-pane-name className={cn('flex-1 min-w-0 flex flex-col gap-1', stacks && '@max-[500px]:order-last @max-[500px]:basis-full')}>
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
    </>
  );
  if (collapse) {
    // `contents`: the row sticks to the top of the page while what is under it scrolls away.
    return (
      <header data-pane-head data-collapsed={collapsed} className="contents">
        <div ref={rowRef} className="bw-head-row shrink-0 w-full sticky top-0 z-20 flex items-center gap-3 px-4 pb-2 bg-background" style={{ paddingTop: 'calc(var(--safe-top, 0px) + 12px)' }}>
          <NavBackButton onClick={back!} pane />
          <HeadName shown={collapsed}>{title}</HeadName>
          {buttons}
        </div>
        <div className={cn('shrink-0 w-full px-4 pt-2 pb-2 flex flex-wrap items-start gap-x-4 gap-y-2', stacks && '@container', className)}>{named}</div>
      </header>
    );
  }
  return (
    <header
      ref={headerRef}
      data-pane-head
      className={cn('shrink-0 w-full px-4 pb-2 flex items-start gap-x-4 gap-y-2 bg-background', (back || stacks) && 'flex-wrap', stacks && '@container', room && 'sticky top-0 z-20', className)}
      style={{ paddingTop: 'calc(var(--safe-top, 0px) + 12px)' }}
    >
      {back && (
        <div className="basis-full flex items-center justify-between gap-3">
          <NavBackButton onClick={back} pane />
          {buttons}
        </div>
      )}
      {named}
      {!back && buttons}
    </header>
  );
};
