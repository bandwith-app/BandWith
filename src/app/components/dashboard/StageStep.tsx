import React, { useEffect, useState } from 'react';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { cn } from '@/app/components/ui/utils';
import { HoldButton } from './HoldButton';

/** While a song plays, Previous and Next are held this long. */
export const STEP_HOLD_MS = 500;
/** Long enough to reach the words with a screen reader, where its press can't be told from a short one. */
const TOLD_MS = 4000;

/**
 * A tap too short on a held step: the words say how, for a moment, and are themselves a button that changes song with
 * one tap (away from where the finger was, so a stray second tap doesn't reach it).
 */
export function useStepHint(held: boolean, at?: string | number) {
  const [told, setTold] = useState<{ n: number; step: () => void; label: string } | null>(null);
  useEffect(() => {
    if (!told) return;
    const id = window.setTimeout(() => setTold(null), TOLD_MS);
    return () => window.clearTimeout(id);
  }, [told]);
  // The song played no longer, or another one is up: what it offered is gone.
  useEffect(() => setTold(null), [held, at]);
  return {
    told:
      held && told
        ? {
            label: told.label,
            press: () => {
              setTold(null);
              haptic.medium();
              told.step();
            },
          }
        : null,
    tell: (step: () => void, label: string) => setTold((x) => ({ n: (x?.n ?? 0) + 1, step, label })),
  };
}

/** Over the bar (its parent is positioned): nothing moves for it. */
export const StepHint: React.FC<{ show: ReturnType<typeof useStepHint>['told'] }> = ({ show }) => {
  const t = useT();
  // Nothing at all until then: an empty announcement region would be one more on a screen that has its own.
  if (!show) return null;
  return (
    <div role="status" className="absolute inset-x-0 bottom-full z-20 flex justify-center px-2 pb-2 pointer-events-none">
      <button
        type="button"
        data-step-hint
        onClick={show.press}
        aria-label={`${t('Hold to change song')} · ${show.label}`}
        className="pointer-events-auto max-w-full min-h-11 rounded-[20px] bg-white text-black px-4 py-2 bw-button-sm text-center text-balance shadow-[0_0_0_4px_#000]"
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        {t('Hold to change song')}
      </button>
    </div>
  );
};

/**
 * Previous or Next in Live. `held`: a song plays, so a finger or a mouse holds it (the fill shows how far); a screen
 * reader's click and the keyboard act at once. Otherwise a tap, as on any button.
 */
export const StepButton: React.FC<{
  label: string;
  held: boolean;
  /** The song looked at: a hold under way is over when it changes by itself. */
  at?: string | number;
  disabled?: boolean;
  onStep: () => void;
  onShortPress: (step: () => void, label: string) => void;
  className?: string;
  style?: React.CSSProperties;
  fillClassName?: string;
  children: React.ReactNode;
}> = ({ label, held, at, disabled, onStep, onShortPress, className, style, fillClassName, children }) => (
  <HoldButton
    label={label}
    tap={!held}
    holdMs={STEP_HOLD_MS}
    keysAreClicks
    resetOn={at}
    disabled={disabled}
    onHold={onStep}
    onShortPress={() => onShortPress(onStep, label)}
    feel={held ? haptic.medium : haptic.tap}
    className={cn(className, held && 'select-none')}
    style={style}
    fillClassName={fillClassName}
  >
    {children}
  </HoldButton>
);
