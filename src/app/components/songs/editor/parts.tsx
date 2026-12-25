import React from 'react';
import { ChevronRight, X } from '@/app/components/icons';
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

/** Something the song has: its name, what it is for, and the X that takes it out of the draft. */
export const HasRow: React.FC<{
  icon: React.ReactNode;
  name: string;
  use: string;
  onOpen?: () => void;
  openLabel?: string;
  onRemove: () => void;
  removeLabel: string;
  testId?: string;
}> = ({ icon, name, use, onOpen, openLabel, onRemove, removeLabel, testId }) => {
  const text = (
    <>
      <span className="bw-body-lg truncate">{name}</span>
      <span className="bw-body-sm text-muted-foreground truncate">{use}</span>
    </>
  );
  const box = 'flex-1 min-w-0 min-h-11 flex flex-col justify-center gap-0.5 text-left';
  return (
    <div className="flex items-center gap-3 pl-4 pr-2 py-2 rounded-[16px] bg-card text-card-foreground" data-testid={testId}>
      <span className="shrink-0 flex [&>svg]:w-5 [&>svg]:h-5" aria-hidden>
        {icon}
      </span>
      {onOpen ? (
        <button type="button" onClick={onOpen} aria-label={openLabel} className={box}>
          {text}
        </button>
      ) : (
        <span className={box}>{text}</span>
      )}
      <IconButton label={removeLabel} icon={<X />} variant="ghost" size="sm" onClick={onRemove} />
    </div>
  );
};

/** Something worth knowing about the words, with what to do about it. */
export const EditorNote: React.FC<{ icon?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }> = ({ icon, action, children, className }) => (
  <div role="status" className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 rounded-[16px] bg-card text-card-foreground [&>svg]:w-5 [&>svg]:h-5 [&>svg]:shrink-0', className)}>
    {icon}
    <p className="flex-1 min-w-[14ch] bw-body-md">{children}</p>
    {action}
  </div>
);
