import React from 'react';
import { AboveButton } from './AboveButton';
import { PillButton, type PillButtonProps } from './Form';

export interface BottomActionProps extends Omit<PillButtonProps, 'children' | 'size' | 'about' | 'aria-label' | 'aria-describedby'> {
  /** What a tap does, in one or two words ("Reply"). */
  words: string;
  /** What it is about, in one line above the button: only when the page doesn't say it. */
  about?: string | null;
}

/** The line over a row of buttons: what the main one is about, as BottomAction says it over its own. */
export const ActionAbout: React.FC<{ id?: string; children: React.ReactNode }> = ({ id, children }) => (
  <AboveButton>
    <p data-bottom-about id={id} className="bw-body-md font-medium first-letter:uppercase text-center text-balance [overflow-wrap:anywhere]">
      {children}
    </p>
  </AboveButton>
);

/**
 * The page's one main action, in the bar at its bottom (2.0): one or two large words; what it is
 * about is said over it, never in the button, whole on its lines. With large text that line goes in the page (AboveButton).
 */
export const BottomAction: React.FC<BottomActionProps> = ({ words, about, loading, disabled, ...rest }) => {
  const id = React.useId();
  return (
    <div className="w-full flex flex-col gap-2" data-bottom-action>
      {about && <ActionAbout id={id}>{about}</ActionAbout>}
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
