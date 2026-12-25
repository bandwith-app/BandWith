/**
 * App 2.0 · Calendar: a filter as one pill that names what is shown ("All
 * types", "Gigs") and opens its choices.
 */
import React, { useId, useRef, useState } from 'react';
import { Check, ChevronDown } from '@/app/components/icons';
import { AnchoredMenu } from '@/app/components/bw/AnchoredMenu';
import { cn } from '@/app/components/ui/utils';
import { useSystemBack } from '@/lib/backStack';

export interface FilterChoice {
  id: string;
  label: string;
  icon?: React.ReactNode;
}

export const FilterMenu: React.FC<{
  /** "Filter by type". */
  label: string;
  choices: FilterChoice[];
  value: string;
  /** Something other than everything is shown: the pill is filled. */
  active: boolean;
  /** How many events the choice in force shows. */
  count?: number;
  onPick: (id: string) => void;
}> = ({ label, choices, value, active, count, onPick }) => {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  useSystemBack(open, close);
  const now = choices.find((c) => c.id === value) ?? choices[0];
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };
  return (
    <div role="group" aria-label={label} className="min-w-0">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${label}: ${now.label}`}
        onClick={() => setOpen(true)}
        className={cn(
          "relative h-9 px-3.5 rounded-full inline-flex items-center gap-1.5 bw-label-sm whitespace-nowrap min-w-0 max-w-[60vw] cursor-pointer active:scale-[var(--press-scale,0.97)] transition-transform after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
          active ? 'bg-surface-inverse text-surface-inverse-foreground' : 'border border-foreground/25 text-foreground',
        )}
      >
        {now.icon}
        <span className="truncate min-w-0">{now.label}</span>
        <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden />
      </button>
      {open && (
        <AnchoredMenu id={id} anchor={button.current} onClose={close} className="min-w-[200px] max-w-[calc(100vw-32px)] p-1 rounded-[16px] bg-popover text-popover-foreground shadow-lg border border-border">
          <div onKeyDown={move}>
            {choices.map((c) => {
              const on = c.id === now.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  autoFocus={on}
                  onClick={() => {
                    onPick(c.id);
                    close();
                  }}
                  className="w-full min-h-11 px-3 rounded-[12px] flex items-center gap-2.5 text-left bw-body-md cursor-pointer hover:bg-muted focus-visible:bg-muted outline-none"
                >
                  <Check className={cn('w-4 h-4 shrink-0', !on && 'invisible')} aria-hidden />
                  {c.icon}
                  <span className="flex-1 min-w-0 truncate">{c.label}</span>
                  {on && count != null && <span className="bw-label-sm text-muted-foreground">{count}</span>}
                </button>
              );
            })}
          </div>
        </AnchoredMenu>
      )}
    </div>
  );
};
