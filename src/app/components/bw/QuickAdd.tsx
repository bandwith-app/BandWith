/**
 * The two pieces every short list is filled with (owner, Dec 22): one field that adds and stays
 * ready for the next, and a closed Details row for everything the app already filled in.
 */
import React from 'react';
import { ChevronDown } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { PillField } from './Form';

type Tone = 'default' | 'sheet';

interface QuickAddFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'onPaste' | 'value'> {
  label: string;
  value: string;
  onValue: (value: string) => void;
  /** Enter (Done on the phone's keyboard). */
  onAdd: () => void;
  /** Several lines pasted: the whole text. One line is typed into the field as usual. */
  onPasteList?: (text: string) => void;
  /** Under the field: what it takes, then what was just added. Read aloud when it changes. */
  hint?: string;
  tone?: Tone;
}

/**
 * One field: type, Enter, and it is empty and still in focus for the next one (the caller empties
 * it at once, and puts the text back if it couldn't be saved: the next one is never typed over).
 */
export const QuickAddField = React.forwardRef<HTMLInputElement, QuickAddFieldProps>(
  ({ value, onValue, onAdd, onPasteList, hint, tone = 'default', onKeyDown, ...rest }, ref) => {
    const hintId = React.useId();
    return (
      <div className="flex flex-col gap-2">
        <PillField
          ref={ref}
          tone={tone}
          value={value}
          autoComplete="off"
          enterKeyHint="done"
          aria-describedby={hint ? hintId : undefined}
          onChange={(e) => onValue(e.target.value)}
          onKeyDown={(e) => {
            onKeyDown?.(e);
            // An Enter that only confirms a word being composed (Japanese, Chinese) adds nothing.
            if (e.key !== 'Enter' || e.defaultPrevented || e.nativeEvent.isComposing) return;
            e.preventDefault();
            onAdd();
          }}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text');
            if (!onPasteList || text.split(/[\r\n]+/).filter((l) => l.trim()).length < 2) return;
            e.preventDefault();
            onPasteList(text);
          }}
          {...rest}
        />
        <p id={hintId} role="status" className={cn('bw-body-sm [overflow-wrap:anywhere]', tone === 'sheet' ? 'text-sheet-foreground/70' : 'text-muted-foreground')}>
          {hint}
        </p>
      </div>
    );
  },
);
QuickAddField.displayName = 'QuickAddField';

/** Closed: one line saying what the app filled in. Open: the fields, to change it. */
export const DetailsRow: React.FC<{
  label: string;
  /** What is in there now ("The band · Microphones · Van"). */
  summary?: string;
  open: boolean;
  onToggle: () => void;
  tone?: Tone;
  children: React.ReactNode;
}> = ({ label, summary, open, onToggle, tone = 'default', children }) => {
  const id = React.useId();
  const sheet = tone === 'sheet';
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={onToggle}
        className={cn('w-full min-h-14 flex items-center gap-3 px-4 py-3 rounded-[24px] text-left', sheet ? 'bg-sheet-foreground/[0.08]' : 'bg-card')}
      >
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="bw-label-md">{label}</span>
          {!open && summary && (
            <span className={cn('bw-body-sm line-clamp-4 [overflow-wrap:anywhere]', sheet ? 'text-sheet-foreground/70' : 'text-muted-foreground')}>{summary}</span>
          )}
        </span>
        <ChevronDown className={cn('w-5 h-5 shrink-0 transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div id={id} className="flex flex-col gap-6">
          {children}
        </div>
      )}
    </>
  );
};
