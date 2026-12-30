import React from 'react';
import { ChevronRight } from '@/app/components/icons';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';

/**
 * A card of facts on the page of one thing: what each one is, small, over what it says. A fact that can be
 * changed or opened is a button with an arrow; the others are words.
 */
export const FactRows: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ul className="shrink-0 flex flex-col rounded-[24px] overflow-hidden bg-card text-card-foreground divide-y divide-border">{children}</ul>
);

export const FactRow: React.FC<{ icon: React.ReactNode; label: string; value: React.ReactNode; onClick?: () => void; /** Its own button at the end of the line. */ trailing?: React.ReactNode }> = ({ icon, label, value, onClick, trailing }) => {
  const inside = (
    <>
      <span aria-hidden className="[.bw-large-text_&]:hidden w-11 h-11 rounded-full flex items-center justify-center shrink-0 bg-background/60 dark:bg-black/25 [&>svg]:w-5 [&>svg]:h-5">
        {icon}
      </span>
      <span className="flex-1 min-w-[8rem] flex flex-col gap-1">
        <span className="bw-label-sm text-muted-foreground">{label}</span>
        <span className={`${ROW_TITLE} [overflow-wrap:anywhere]`}>{value}</span>
      </span>
      {trailing}
      {onClick && <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />}
    </>
  );
  const box = 'w-full min-w-0 min-h-[64px] flex items-center gap-3 px-4 py-3 text-left';
  return (
    <li>
      {onClick ? (
        <button type="button" onClick={onClick} className={`${box} cursor-pointer transition-colors hover:bg-foreground/[0.04] active:bg-foreground/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`}>
          {inside}
        </button>
      ) : (
        <div className={`${box} flex-wrap`}>{inside}</div>
      )}
    </li>
  );
};
