import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { AboveButton } from './AboveButton';
import { PillButton, type PillButtonProps } from './Form';

export interface BottomActionProps extends Omit<PillButtonProps, 'children' | 'size' | 'about' | 'aria-label' | 'aria-describedby'> {
  /** What a tap does, in one or two words ("Reply"). */
  words: string;
  /** What it is about, in one line above the button: only when the page doesn't say it. */
  about?: string | null;
  /** The tap sends something, tells or adds for somebody: who it reaches stays beside the button at every text size. */
  tells?: boolean;
}

const startsWithAddress = (words: React.ReactNode) => typeof words === 'string' && /^\S+@\S/.test(words);

/** The line over a row of buttons: what the main one is about, as BottomAction says it over its own. */
export const ActionAbout: React.FC<{ id?: string; stay?: boolean; children: React.ReactNode }> = ({ id, stay, children }) => (
  <AboveButton stay={stay}>
    {/* An email address stays as it was typed: "Sam@…" is not theirs (A17). */}
    <p data-bottom-about id={id} className={cn('bw-body-md font-medium text-center text-balance [overflow-wrap:anywhere]', !startsWithAddress(children) && 'first-letter:uppercase')}>
      {children}
    </p>
  </AboveButton>
);

/**
 * The page's one main action, in the bar at its bottom (2.0): one or two large words; what it is
 * about is said over it, never in the button, whole on its lines. With large text that line goes in the page (AboveButton),
 * except when the tap reaches somebody (`tells`).
 */
export const BottomAction: React.FC<BottomActionProps> = ({ words, about, tells, loading, disabled, ...rest }) => {
  const id = React.useId();
  return (
    <div className="w-full flex flex-col gap-2" data-bottom-action>
      {about && <ActionAbout id={id} stay={tells}>{about}</ActionAbout>}
      <PillButton
        {...rest}
        size="main"
        loading={loading}
        disabled={disabled || loading}
        aria-describedby={about ? id : undefined}
      >
        {words}
      </PillButton>
    </div>
  );
};
