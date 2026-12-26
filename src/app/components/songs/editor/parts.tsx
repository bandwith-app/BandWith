import React from 'react';
import { ChevronRight, Trash2 } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { IconButton } from '@/app/components/bw/Screen';
import { cn } from '@/app/components/ui/utils';

/** A part of Details, under its name. */
export const Group: React.FC<{ title: string; id?: string; children: React.ReactNode }> = ({ title, id, children }) => (
  <section data-editor-step={id} aria-label={title} className="flex flex-col gap-4 scroll-mt-4">
    <h2 className="bw-h3">{title}</h2>
    {children}
  </section>
);

/** Opens something: a file to pick, a window. */
export const OpenRow: React.FC<{ icon?: React.ReactNode; label: string; hint: string; onClick: () => void; disabled?: boolean }> = ({ icon, label, hint, onClick, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="w-full min-h-14 flex items-center gap-3 px-4 py-2 rounded-[16px] bg-card text-card-foreground text-left active:scale-[0.99] transition-transform disabled:opacity-60"
  >
    {icon && <span className="shrink-0 flex [&>svg]:w-5 [&>svg]:h-5">{icon}</span>}
    <span className="flex-1 min-w-0 flex flex-col gap-0.5">
      <span className="bw-body-lg">{label}</span>
      <span className="bw-body-sm text-muted-foreground">{hint}</span>
    </span>
    <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
  </button>
);

/** How wide a row of tools goes out at an edge with more behind it. */
const FADE = 32;

/**
 * Tools on one line, more than fit: the line fades where it goes on, so it is
 * seen that it goes on. `className` gives its place.
 */
export const SideRow: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, children, ...rest }) => {
  const row = React.useRef<HTMLDivElement>(null);
  const [more, setMore] = React.useState('');
  const look = React.useCallback(() => {
    const el = row.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setMore(left ? (right ? 'both' : 'left') : right ? 'right' : '');
  }, []);
  // What is in it changes with the song and with what is picked.
  React.useEffect(look);
  // The one in use comes whole into view, clear of the fades.
  const [on, setOn] = React.useState('');
  React.useEffect(() => setOn(row.current?.querySelector('[aria-pressed="true"]')?.textContent ?? ''));
  React.useEffect(() => {
    const el = row.current;
    const chip = on && el?.querySelector('[aria-pressed="true"]');
    if (!el || !chip || el.scrollWidth <= el.clientWidth) return;
    const [a, b] = [el.getBoundingClientRect(), chip.getBoundingClientRect()];
    if (b.left - a.left >= (el.scrollLeft > 4 ? FADE : 0) && a.right - b.right >= FADE) return;
    el.scrollTo?.({ left: el.scrollLeft + b.left - a.left - (a.width - b.width) / 2 });
  }, [on]);
  React.useEffect(() => {
    if (!row.current || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(look);
    ro.observe(row.current);
    return () => ro.disconnect();
  }, [look]);
  const fade = more && `linear-gradient(to right, ${more === 'right' ? '#000' : 'transparent'}, #000 ${FADE}px, #000 calc(100% - ${FADE}px), ${more === 'left' ? '#000' : 'transparent'})`;
  return (
    <div {...rest} ref={row} data-more={more || undefined} onScroll={look} className={cn('flex gap-2 overflow-x-auto scrollbar-hide', className)} style={fade ? { WebkitMaskImage: fade, maskImage: fade } : undefined}>
      {children}
    </div>
  );
};

/** Something the song has: its name, what it is for, what can be done with it, and the bin that takes it out of the draft. */
export const HasRow: React.FC<{
  icon: React.ReactNode;
  name: string;
  use: string;
  act?: { text: string; label: string; onClick: () => void };
  onRemove: () => void;
  removeLabel: string;
  testId?: string;
}> = ({ icon, name, use, act, onRemove, removeLabel, testId }) => (
  <div className="flex items-center gap-3 pl-4 pr-2 py-2 min-h-14 rounded-[16px] bg-card text-card-foreground" data-testid={testId}>
    <span className="shrink-0 flex [&>svg]:w-5 [&>svg]:h-5" aria-hidden>
      {icon}
    </span>
    <span className="flex-1 min-w-0 flex flex-col justify-center gap-0.5">
      <span className="bw-body-lg line-clamp-2 [overflow-wrap:anywhere]">{name}</span>
      <span className="bw-body-sm text-muted-foreground line-clamp-2 [overflow-wrap:anywhere]">{use}</span>
    </span>
    <span className="shrink-0 flex items-center">
      {act && (
        <PillButton size="sm" variant="outline" fullWidth={false} aria-label={act.label} onClick={act.onClick}>
          {act.text}
        </PillButton>
      )}
      <IconButton label={removeLabel} icon={<Trash2 />} variant="ghost" size="sm" onClick={onRemove} />
    </span>
  </div>
);

/** Something worth knowing about the words, with what to do about it. */
export const EditorNote: React.FC<{ icon?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }> = ({ icon, action, children, className }) => (
  <div role="status" className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 rounded-[16px] bg-card text-card-foreground [&>svg]:w-5 [&>svg]:h-5 [&>svg]:shrink-0', className)}>
    {icon}
    <p className="flex-1 min-w-[14ch] bw-body-md [text-wrap:balance]">{children}</p>
    {action}
  </div>
);
