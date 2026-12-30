import React, { useEffect, useId, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { haptic } from '@/lib/haptics';
import { cn } from '@/app/components/ui/utils';

const MONO: React.CSSProperties = { fontFamily: 'var(--font-mono)' };
/** Stop needs a hold this long (no song cut off by a stray tap on stage). */
const HOLD_MS = 700;
/**
 * A press no finger, mouse or pen made: a screen reader or a switch pressing as a pointer of no kind and no size, or, in
 * the Android app, as a "mouse" with no pressure (a browser may say no pressure for a real click: in doubt it is one, and
 * no single real tap or click ever acts on what is held).
 */
const virtualPress = (e: React.PointerEvent) => {
  const n = e.nativeEvent;
  if (n.width === 0 && n.height === 0 && n.pointerType !== 'touch' && n.pointerType !== 'mouse' && n.pointerType !== 'pen') return true;
  const androidApp = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  return androidApp && n.width === 1 && n.height === 1 && n.pressure === 0 && n.detail === 0 && n.pointerType === 'mouse';
};
/** How long a button says how it works. */
const TOLD_MS = 2000;

/**
 * A button that acts only once held down for `holdMs`, by a finger or a key: a tap, or a pedal's Space, is harmless. A click
 * with no press behind it (`detail` 0: a screen reader's, Voice Control's, Switch Control's) acts; some of those
 * press as a finger does, so what is held here has a way with a tap too (Stop: in Options).
 */
export const HoldButton: React.FC<{
  label: string;
  hint?: string;
  /** Said by a screen reader after the name, never shown. */
  about?: string;
  onHold: () => void;
  /** Now a tap is enough. */
  tap?: boolean;
  /** A press too short to act says how it works: `hint`, for a moment, in the button itself (never over the song's words). */
  tells?: boolean;
  /** The room those words take (default: two lines, on one where the bar is wide). */
  toldClassName?: string;
  /** The words are over the button and what is on its left, for the moment: nothing moves, whatever they are as wide as. (A phone in large text: the button takes what they need.) Its class says the color and the shape. */
  still?: string;
  'data-count-stop'?: string;
  /** How long it is held. */
  holdMs?: number;
  /** A hold under way ends when this changes (the song it was about moved on). */
  resetOn?: string | number;
  /** Enter and Space act at once, as on any button: only a finger or a mouse holds. */
  keysAreClicks?: boolean;
  /** A press too short to act. */
  onShortPress?: () => void;
  /** Felt as it acts. */
  feel?: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  /** The hold's progress fill (default: light, for dark buttons). */
  fillClassName?: string;
}> = ({
  label,
  hint,
  about,
  onHold,
  disabled,
  children,
  className,
  style,
  fillClassName,
  holdMs = HOLD_MS,
  resetOn,
  keysAreClicks,
  onShortPress,
  feel = haptic.medium,
  tap,
  tells,
  toldClassName = '-mx-1.5 w-[8.9em] @min-[440px]:mx-0 @min-[440px]:w-auto',
  still,
  'data-count-stop': countStop,
}) => {
  const aboutId = useId();
  const timer = useRef<number | undefined>(undefined);
  /** When a finger or a mouse last pressed it: some browsers give the click of a tap `detail` 0 too. */
  const pressed = useRef(-Infinity);
  /** What holds it now (this finger, this key), and since when by its own event: on a busy phone the lift comes before the timer has its turn. */
  const held = useRef<{ by: number | string; at: number } | null>(null);
  const changed = useRef(-Infinity);
  /** A hold has just acted under the pointer: the click its lift makes is nothing more (what a tap does may have changed). */
  const acted = useRef(false);
  const swallow = useRef(-Infinity);
  /** The press under way was a screen reader's or a switch's: its click acts, nothing is held. */
  const virtual = useRef(false);
  const [holding, setHolding] = useState(false);
  const [told, setTold] = useState(false);
  const cancel = () => {
    window.clearTimeout(timer.current);
    held.current = null;
    setHolding(false);
  };
  useEffect(() => {
    // Not under a finger: a browser takes what goes away from under it for the finger leaving, and the hold would be lost.
    if (!told || holding) return;
    const id = window.setTimeout(() => setTold(false), TOLD_MS);
    return () => window.clearTimeout(id);
  }, [told, holding]);
  // What it holds for has changed under the finger, or it is off now.
  useEffect(
    () => () => {
      cancel();
      setTold(false);
      changed.current = performance.now();
    },
    [label, disabled, resetOn],
  );
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const act = () => {
    acted.current = typeof held.current?.by === 'number';
    cancel();
    setTold(false);
    feel();
    onHold();
  };
  const start = (by: number | string, at: number) => {
    // (Two at once, a finger and a key: one hold.)
    window.clearTimeout(timer.current);
    held.current = null;
    if (disabled || tap) return;
    held.current = { by, at: Math.max(at, changed.current) };
    setHolding(true);
    timer.current = window.setTimeout(act, holdMs);
  };
  const lift = (by: number | string, at: number) => {
    const h = held.current;
    if (h && h.by === by && at - h.at >= holdMs && !disabled && !tap) return act();
    if (h && h.by === by) {
      if (tells) setTold(true);
      onShortPress?.();
    }
    cancel();
  };
  const fill = (
    <span
      aria-hidden
      className={cn('absolute inset-y-0 left-0 pointer-events-none', fillClassName ?? 'bg-white/25')}
      style={{ width: holding ? '100%' : '0%', transition: holding ? `width ${holdMs}ms linear` : 'none' }}
    />
  );
  return (
    <button
      type="button"
      disabled={disabled}
      style={style}
      data-count-stop={countStop}
      aria-label={hint ? `${label} · ${hint}` : label}
      aria-describedby={about ? aboutId : undefined}
      title={hint}
      onClick={(e) => {
        if (virtual.current) {
          virtual.current = false;
          return act();
        }
        if (e.detail !== 0 && performance.now() < swallow.current) return;
        if (!tap && (e.detail !== 0 || performance.now() - pressed.current < holdMs)) return;
        act();
      }}
      onPointerDown={(e) => {
        acted.current = false;
        swallow.current = -Infinity;
        pressed.current = performance.now();
        virtual.current = virtualPress(e);
        if (virtual.current) return;
        start(e.pointerId, e.nativeEvent.timeStamp);
      }}
      onPointerUp={(e) => {
        if (virtual.current) return;
        pressed.current = performance.now();
        lift(e.pointerId, e.nativeEvent.timeStamp);
        if (acted.current) swallow.current = performance.now() + 400;
        acted.current = false;
      }}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onBlur={cancel}
      // (Neither ends in a click of the browser's: that would act at once, and again for a key still held, as the one
      // that pressed Play when the focus came here. Where a tap is enough, a new press is the click.)
      onKeyDown={(e) => {
        if (keysAreClicks) return;
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        if (e.repeat) return;
        if (tap) e.currentTarget.click();
        else start(e.key, e.nativeEvent.timeStamp);
      }}
      onKeyUp={(e) => {
        if (keysAreClicks) return;
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        lift(e.key, e.nativeEvent.timeStamp);
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={cn('relative overflow-hidden touch-none', className, still && told && 'overflow-visible z-10 @max-[440px]:[.bw-large-text_&]:overflow-hidden @max-[440px]:[.bw-large-text_&]:z-auto')}
    >
      {about && (
        <span id={aboutId} className="sr-only">
          {about}
        </span>
      )}
      <span className={cn('contents', still && told && 'hidden @max-[440px]:[.bw-large-text_&]:contents')}>{fill}</span>
      <span className={cn('relative flex items-center justify-center gap-2', still && told && 'static @max-[440px]:[.bw-large-text_&]:relative')}>
        {told ? (
          // Two lines in every language.
          <>
            {still && <span aria-hidden className="flex items-center gap-2 invisible @max-[440px]:[.bw-large-text_&]:hidden">{children}</span>}
            {still ? (
              <span className={cn('absolute overflow-hidden inset-y-0 right-0 min-w-full w-max max-w-[146px] [.bw-large-text_&]:max-w-none shadow-[-8px_0_0_#000] px-3 flex items-center justify-center @max-[440px]:[.bw-large-text_&]:static @max-[440px]:[.bw-large-text_&]:overflow-visible @max-[440px]:[.bw-large-text_&]:w-auto @max-[440px]:[.bw-large-text_&]:shadow-none @max-[440px]:[.bw-large-text_&]:px-0 @max-[440px]:[.bw-large-text_&]:bg-transparent', still)}>
                {/* Over the button's own, so it fills here too. (A phone in large text: they are in the button, and its own is seen.) */}
                <span className="contents @max-[440px]:[.bw-large-text_&]:hidden">{fill}</span>
                <span data-told className={cn('relative bw-label-xs text-center text-balance [overflow-wrap:anywhere]', '[.bw-large-text_&]:max-w-[10.2em] @max-[440px]:[.bw-large-text_&]:-mx-1.5 @max-[440px]:[.bw-large-text_&]:w-[8.9em]')} style={MONO}>{hint}</span>
              </span>
            ) : (
              <span data-told className={cn('bw-label-xs text-center text-balance', toldClassName)} style={MONO}>{hint}</span>
            )}
          </>
        ) : (
          children
        )}
      </span>
    </button>
  );
};
