import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/app/components/ui/utils';
import { usePosture } from '@/lib/posture';
import { useLockOk } from '@/lib/liveLockLayer';

/**
 * Laptop pose layout (Figma "Duo · 11 Laptop pose"): when the phone stands
 * half folded with a horizontal fold, `display` fills the upright top half
 * and `deck` the flat bottom half. The 44pt band at the fold stays empty and
 * each half scrolls on its own.
 *
 * Rules the content should follow:
 * - Display: glanceable, no primary control; hero cards run edge to edge
 *   (wrap text in `.bw-fold-pad` to keep it clear of the system column).
 *   Type is one step bigger there (index.css).
 * - Deck: every control, sheet and menu; navigation on its bottom edge.
 *
 * Outside Laptop pose (or with it switched off in Settings › iPhone Duo) this
 * renders nothing, so callers keep their normal screen underneath. Entering
 * the pose never navigates: the normal screen stays mounted below.
 */
export interface FoldSplitProps {
  display: React.ReactNode;
  deck: React.ReactNode;
  /** `stage`: dark (OLED black) Display for Stage / Floor wedge, above Stage mode. */
  variant?: 'default' | 'stage';
  displayLabel?: string;
  deckLabel?: string;
  className?: string;
  /**
   * Stacking order. Default 70: over the page, under the floating tab bar
   * (80), full-screen layers (100+), sheets (184+) and the Duo rail (190).
   * A mode shown over a modal layer passes a value just above that layer.
   * The stage variant defaults to 125, above Stage mode (120).
   */
  zIndex?: number;
}

export const FoldSplit: React.FC<FoldSplitProps> = ({
  display,
  deck,
  variant = 'default',
  displayLabel = 'Display',
  deckLabel = 'Deck',
  className,
  zIndex,
}) => {
  const lockOk = useLockOk();
  const { posture, fold } = usePosture();
  const active = posture === 'tabletop' && !!fold && fold.orientation === 'horizontal';
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [scope, setScope] = useState<WizardScope | null>(null);
  // Mount next to the caller's own layers: inside #root for callers in the
  // app tree, on <body> for callers already portaled there. (#root no longer
  // sets -webkit-overflow-scrolling, which made it its own stacking context
  // in iOS WebKit, so both hosts now stack by z-index alone.)
  useLayoutEffect(() => {
    if (!active) return;
    const anchor = anchorRef.current;
    const root = document.getElementById('root');
    setHost(anchor && root && root.contains(anchor) ? root : document.body);
  }, [active]);
  // The portal leaves the caller's wizard: carry its colour scope along, or
  // var(--wizard-accent) in the halves falls back to :root (the rehearsal blue).
  // Read on every render, since the wizard's accent follows its event type.
  useLayoutEffect(() => {
    if (!active) return;
    const next = readWizardScope(anchorRef.current);
    setScope(prev => (sameScope(prev, next) ? prev : next));
  });
  if (!active || typeof document === 'undefined') return null;
  const stage = variant === 'stage';
  return (
    <>
      <span ref={anchorRef} hidden />
      {host &&
        createPortal(
          <div {...lockOk}
            className={cn('bw-fold-split', stage && 'bw-fold-split--stage dark', className)}
            data-variant={variant}
            data-wizard-type={scope?.type}
            style={foldStyle(zIndex, scope)}
          >
            <section className="bw-fold-display" aria-label={displayLabel}>
              {display}
            </section>
            <div className="bw-fold-band" aria-hidden="true" />
            <section className="bw-fold-deck" aria-label={deckLabel}>
              {deck}
            </section>
          </div>,
          host,
        )}
    </>
  );
};

interface WizardScope {
  type: string;
  accent: string;
  accentFg: string;
}

function readWizardScope(anchor: HTMLElement | null): WizardScope | null {
  const el = anchor?.closest<HTMLElement>('[data-wizard-type]');
  if (!el) return null;
  return {
    type: el.getAttribute('data-wizard-type') ?? '',
    accent: el.style.getPropertyValue('--wizard-accent'),
    accentFg: el.style.getPropertyValue('--wizard-accent-fg'),
  };
}

function sameScope(a: WizardScope | null, b: WizardScope | null): boolean {
  if (!a || !b) return a === b;
  return a.type === b.type && a.accent === b.accent && a.accentFg === b.accentFg;
}

function foldStyle(zIndex: number | undefined, scope: WizardScope | null): React.CSSProperties | undefined {
  const style: Record<string, string | number> = {};
  if (zIndex !== undefined) style.zIndex = zIndex;
  if (scope?.accent) style['--wizard-accent'] = scope.accent;
  if (scope?.accentFg) style['--wizard-accent-fg'] = scope.accentFg;
  return Object.keys(style).length ? (style as React.CSSProperties) : undefined;
}

/** True while Laptop pose is on screen (posture settled, preference on). */
export function useLaptopPose(): boolean {
  const { posture, fold } = usePosture();
  return posture === 'tabletop' && !!fold && fold.orientation === 'horizontal';
}

export default FoldSplit;
