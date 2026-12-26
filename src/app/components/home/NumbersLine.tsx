import React from 'react';
import { cn } from '@/app/components/ui/utils';

/**
 * 2.0: Home's numbers on one line, under what needs doing. Each one opens its
 * own place, as its card did (gigs, rehearsals, quotes, Analytics or My money).
 * Not read: "—", never 0.
 */
export interface HomeNumber {
  key: string;
  value: string | number;
  /** Under the number: "Gigs". */
  label: string;
  /** In full, for screen readers: "Confirmed gigs". */
  name: string;
  tone: 'gig' | 'rehearsal' | 'quote' | 'muted';
  onOpen?: () => void;
}

const DOT: Record<HomeNumber['tone'], string> = {
  gig: 'bg-accent-gig',
  rehearsal: 'bg-accent-rehearsal',
  quote: 'bg-accent-quote',
  muted: 'bg-muted-foreground/60',
};

export const NumbersLine: React.FC<{ numbers: HomeNumber[]; title: string; children?: React.ReactNode }> = ({ numbers, title, children }) => (
  <section className="flex flex-col gap-3" aria-label={title} data-testid="home-numbers">
    <ul className="flex flex-wrap rounded-[24px] bg-card text-card-foreground overflow-hidden px-2">
      {numbers.map((n) => {
        // What is read is in the name, in its order (WCAG 2.5.3): "3 Gigs".
        const name = `${n.name}: ${n.value} ${n.label}`;
        const body = (
          <>
            <span className="[font-family:var(--font-display)] font-bold text-[19px] leading-[1.1] tracking-[-0.02em] tabular-nums whitespace-nowrap">{n.value}</span>
            {/* A space for text readers (none on screen: flex): "3 Gigs", as in the name. */}
            {' '}
            <span className="flex items-center gap-1 bw-label-xs text-muted-foreground whitespace-nowrap">
              <span aria-hidden className={cn('w-1.5 h-1.5 rounded-full shrink-0', DOT[n.tone])} />
              {n.label}
            </span>
          </>
        );
        const cls = 'w-full h-full min-h-[64px] px-2 py-3 flex flex-col items-start justify-center gap-1 text-left rounded-[16px]';
        return (
          <li key={n.key} className="flex-[1_1_auto]">
            {n.onOpen ? (
              <button
                type="button"
                onClick={n.onOpen}
                aria-label={name}
                className={cn(cls, 'transition-colors hover:bg-foreground/[0.04] active:bg-foreground/[0.08] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground')}
              >
                {body}
              </button>
            ) : (
              <span className={cls} aria-label={name}>{body}</span>
            )}
          </li>
        );
      })}
    </ul>
    {children}
  </section>
);
