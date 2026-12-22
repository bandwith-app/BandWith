import { useEffect, useRef } from 'react';
import { cn } from '@/app/components/ui/utils';

/**
 * The gig's views on tablets (Overview · Setlist · Rider & stage · Money): one
 * row that scrolls sideways where the column is too narrow for it (the gig
 * beside its chat), with the open one always in view.
 */
export function GigTabs<K extends string>({
  tabs,
  value,
  onChange,
  label,
  className,
}: {
  tabs: [K, string][];
  value: K;
  onChange: (key: K) => void;
  label: string;
  className?: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    // The row alone moves (scrollIntoView could move the page too).
    const show = () => {
      const open = el.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!open) return;
      const r = el.getBoundingClientRect();
      const b = open.getBoundingClientRect();
      if (b.left < r.left + 4) el.scrollLeft -= r.left + 4 - b.left;
      else if (b.right > r.right - 4) el.scrollLeft += b.right - (r.right - 4);
    };
    show();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(show);
    watch.observe(el);
    return () => watch.disconnect();
  }, [value]);
  return (
    <div
      ref={row}
      role="tablist"
      aria-label={label}
      className={cn('self-start flex gap-1 p-1 max-w-full overflow-x-auto [scrollbar-width:none] rounded-full bg-card', className)}
    >
      {tabs.map(([k, name]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={value === k}
          onClick={() => onChange(k)}
          className={cn(
            'h-10 px-5 shrink-0 whitespace-nowrap rounded-full bw-label-sm cursor-pointer transition-colors',
            value === k ? 'bg-black text-white dark:bg-white dark:text-black' : 'text-foreground hover:bg-foreground/[0.06]',
          )}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
