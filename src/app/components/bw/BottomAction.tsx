import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { AboveButton } from './AboveButton';
import { PillButton } from './Form';
import { useWordFit } from './useWordFit';

/** Smaller sizes for one word that is wider than the button (a small phone with large text). */
const WORD_STEPS = [16, 14] as const;

export interface BottomActionProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label' | 'aria-describedby'> {
  /** What a tap does, in one or two words ("Reply"). */
  words: string;
  /** What it is about, in one line above the button: only when the page doesn't say it. */
  about?: string | null;
  /** The whole sentence, for a screen reader ("Reply to Northwind Conferences"). */
  spoken?: string;
  icon?: React.ReactNode;
  loading?: boolean;
}

/**
 * The page's one main action, in the bar at its bottom (2.0): one or two large words; what it is
 * about is said over it, never in the button, whole on its lines. With large text that line goes in the page (AboveButton).
 */
export const BottomAction: React.FC<BottomActionProps> = ({ words, about, spoken, icon, loading, disabled, className, ...rest }) => {
  const id = React.useId();
  const text = React.useRef<HTMLSpanElement | null>(null);
  const size = useWordFit(text, WORD_STEPS);
  // The name has the words that are seen (WCAG 2.5.3), so saying them to the phone presses it.
  const name = !spoken || spoken === words ? undefined : spoken.toLocaleLowerCase().includes(words.toLocaleLowerCase()) ? spoken : `${words}: ${spoken}`;
  return (
    <div className="w-full flex flex-col gap-2" data-bottom-action>
      {about && (
        <AboveButton>
        <p data-bottom-about id={id} className="bw-body-md font-medium first-letter:uppercase text-center text-balance [overflow-wrap:anywhere]">
          {about}
        </p>
        </AboveButton>
      )}
      <PillButton
        {...rest}
        size="main"
        loading={loading}
        disabled={disabled || loading}
        icon={icon}
        aria-label={name}
        aria-describedby={about ? id : undefined}
        className={cn('[&_svg]:w-5 [&_svg]:h-5', className)}
      >
        <span ref={text} className="min-w-0 text-center [overflow-wrap:anywhere]" style={size ? { fontSize: size } : undefined}>
          {words}
        </span>
      </PillButton>
    </div>
  );
};
