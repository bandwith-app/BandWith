import type React from 'react';
import { useCallback, useMemo, useRef, useState } from 'react';

/**
 * The whole card opens its detail (owner, 11 Dec 2026: "si aprono solo al
 * tap del pulsante, dovrebbero aprirsi al tocco dell'intera card").
 *
 * Spread the result on the card. A tap anywhere on it calls `onOpen`, except:
 * - on a control inside (button, link, field, menu, [data-card-ignore]): it
 *   keeps its own action and never opens the card as well, so an inner
 *   "Open" button calling `onOpen` itself fires once, not twice;
 * - from a layer portalled out of the card (a menu, a sheet): React bubbles
 *   those clicks through the card, the DOM does not;
 * - after the finger moved more than `slop` px (a scroll or a swipe);
 * - a second time within a double tap.
 *
 * Accessibility. A card with no control inside (`asButton`) is the button:
 * role, tab stop, a name, Enter and Space. A card with controls inside is
 * NOT a button (a button holding buttons is "nested-interactive" for screen
 * readers and axe): its own "Open" button, marked `data-card-primary`, is
 * the keyboard and screen-reader way in, and the card shows the focus ring
 * while that button has it. The pressed state (`data-pressed`) shows while
 * the card body is held. Styles: `[data-card-open]` in styles/index.css.
 */

/** What keeps its own action inside a card. */
export const CARD_CONTROLS =
  'a[href],button,input,select,textarea,label,summary,[contenteditable=""],[contenteditable="true"],' +
  '[role="button"],[role="link"],[role="checkbox"],[role="radio"],[role="switch"],[role="menuitem"],' +
  '[role="tab"],[role="slider"],[role="option"],[data-card-ignore]';

export interface CardOpenOptions {
  /** No control inside: the card itself is the button (role, tab stop, keys). */
  asButton?: boolean;
  /** The button's name when `asButton` (else its text is read). */
  label?: string;
  /** Movement that turns a tap into a scroll or a swipe, in px. */
  slop?: number;
}

export interface CardOpenProps {
  'data-card-open'?: '';
  'data-pressed'?: 'true';
  role?: 'button';
  tabIndex?: number;
  'aria-label'?: string;
  onClick?: (e: React.MouseEvent<HTMLElement>) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLElement>) => void;
  onPointerDown?: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerMove?: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerUp?: () => void;
  onPointerCancel?: () => void;
  onPointerLeave?: () => void;
}

const DOUBLE_TAP_MS = 400;

/** The click came from the card's own surface, not a control or a portal. */
export function isCardSurface(card: HTMLElement, target: EventTarget | null): boolean {
  if (!(target instanceof Element) || !card.contains(target)) return false;
  const hit = target.closest(CARD_CONTROLS);
  return !hit || hit === card || !card.contains(hit);
}

export function useCardOpen(onOpen: (() => void) | undefined, { asButton = false, label, slop = 10 }: CardOpenOptions = {}): CardOpenProps {
  const [pressed, setPressed] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const last = useRef(0);
  const cb = useRef(onOpen);
  cb.current = onOpen;

  const open = useCallback(() => {
    const now = Date.now();
    if (now - last.current < DOUBLE_TAP_MS) return;
    last.current = now;
    cb.current?.();
  }, []);

  const release = useCallback(() => {
    start.current = null;
    setPressed(false);
  }, []);

  const enabled = !!onOpen;
  const handlers = useMemo<CardOpenProps>(() => {
    if (!enabled) return {};
    return {
      onClick: (e) => {
        const wasMoved = moved.current;
        moved.current = false;
        if (wasMoved || !isCardSurface(e.currentTarget, e.target)) return;
        open();
      },
      onPointerDown: (e) => {
        moved.current = false;
        if ((e.button !== undefined && e.button > 0) || !isCardSurface(e.currentTarget, e.target)) {
          start.current = null;
          return;
        }
        start.current = { x: e.clientX, y: e.clientY };
        setPressed(true);
      },
      onPointerMove: (e) => {
        const s = start.current;
        if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > slop) {
          moved.current = true;
          release();
        }
      },
      onPointerUp: release,
      onPointerCancel: () => {
        // The browser took the gesture (a scroll): no click must follow.
        if (start.current) moved.current = true;
        release();
      },
      onPointerLeave: release,
      ...(asButton
        ? {
            role: 'button' as const,
            tabIndex: 0,
            ...(label ? { 'aria-label': label } : {}),
            onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                open();
              }
            },
          }
        : {}),
    };
  }, [enabled, asButton, label, slop, open, release]);

  if (!enabled) return {};
  return { 'data-card-open': '', ...(pressed ? { 'data-pressed': 'true' as const } : {}), ...handlers };
}
