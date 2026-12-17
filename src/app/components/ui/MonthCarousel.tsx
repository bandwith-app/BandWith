import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { motion, useMotionValue, animate, type AnimationPlaybackControls, type PanInfo } from 'motion/react';
import { cn } from './utils';

/**
 * A month grid you swipe sideways, with the month before and after peeking 1:1
 * under the finger (the Calendar tab's carousel, shared with the date pickers so
 * every calendar in the app moves the same way). The parent owns the month on
 * screen as an offset from a base month; arrows call `animateTo` on the ref.
 *
 * - A swipe past 20% of the width, or a flick, turns the month; less springs back.
 * - Focus or scrollIntoView on a day can't slide the track (overflow: clip).
 * - A tap that ends a drag does not reach the day under the finger.
 * - The month is the new one as soon as a move starts (not when its slide
 *   ends), so a swipe or an arrow during a slide counts from there instead of
 *   being lost (e2e/specs/month-swipe.spec.ts).
 * - A swipe over before the next frame (a phone dropping frames) still turns
 *   the month: motion only starts a drag on the frame after a move, so it
 *   would take that swipe for a tap.
 * - A quick second swipe right after a drag still counts: it can start on the
 *   month peeking in (those panels take a press, not a tap on a day), and it
 *   is counted after the drag even when motion has not reported that drag's
 *   end yet.
 * - Vertical scrolling passes through (touch-action: pan-y), so it works inside
 *   scrolling sheets.
 */

export interface MonthCarouselHandle {
  /** Moves to `target`, taking over any slide still running (false if there is no width yet). */
  animateTo: (target: number) => boolean;
}

export interface MonthCarouselProps {
  /** The month on screen, as an offset from the parent's base month. */
  offset: number;
  onOffsetChange: (offset: number) => void;
  /** One month's grid; `active` is the month on screen (the others only peek). */
  renderMonth: (offset: number, active: boolean) => React.ReactNode;
  /** Fixed track height; without it the track takes the height of the month on screen. */
  height?: number | string;
  className?: string;
  /** Called when a swipe turns the month (not for arrows or outside changes). */
  onSwipe?: (target: number) => void;
}

const EASE = [0.25, 1, 0.5, 1] as const;
const FALLBACK_WIDTH = 360;
/** Share of the width a swipe must cover to turn the month. */
const TURN_SHARE = 0.2;
/** A flick: px per second. */
const FLICK = 250;
/** A flick still has to move this far (px), so a tap's jitter never turns. */
const FLICK_MIN_PX = 24;

export const MonthCarousel = forwardRef<MonthCarouselHandle, MonthCarouselProps>(function MonthCarousel(
  { offset, onOffsetChange, renderMonth, height, className, onSwipe },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  widthRef.current = width;
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  const x = useMotionValue(0);
  const busyRef = useRef(false);
  const slideRef = useRef<AnimationPlaybackControls | null>(null);
  const draggedRef = useRef(false);
  // This press became a drag (set on its pointerdown, cleared by onDragStart).
  const pressDraggedRef = useRef(false);
  // A drag is over but motion has not reported its end yet (it waits for the
  // next render): a quick swipe in that gap waits here for the drag's verdict.
  const dragOpenRef = useRef(false);
  const queuedStepRef = useRef<0 | 1 | -1>(0);
  const releasePressRef = useRef<(() => void) | null>(null);

  useEffect(() => () => releasePressRef.current?.(), []);

  // The track follows the width (rotation, Duo postures, a sheet growing).
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = el.offsetWidth;
      if (w > 0 && w !== widthRef.current) {
        widthRef.current = w;
        setWidth(w);
        x.set(-offsetRef.current * w);
      }
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [x]);

  // A month chosen from outside (a picked date, "Today", the Planner) jumps there.
  useLayoutEffect(() => {
    if (busyRef.current || width <= 0) return;
    x.set(-offset * width);
  }, [offset, width, x]);

  // The new month is committed at once and the track slides there from where
  // it is. A slide still running is taken over, never waited for: waiting
  // dropped a second swipe or tap made during the slide (CI, Dec 16).
  const animateTo = useCallback(
    (target: number, duration = 0.24) => {
      const w = widthRef.current;
      if (w <= 0) return false;
      slideRef.current?.stop();
      busyRef.current = true;
      offsetRef.current = target;
      onOffsetChange(target);
      slideRef.current = animate(x, -target * w, {
        duration,
        ease: EASE,
        onComplete: () => {
          busyRef.current = false;
          slideRef.current = null;
        },
      });
      return true;
    },
    [x, onOffsetChange],
  );

  useImperativeHandle(ref, () => ({ animateTo: (target: number) => animateTo(target) }), [animateTo]);

  /** Turns one month forward (1) or back (-1) from the month committed now. */
  const turn = (step: 1 | -1) => {
    const target = offsetRef.current + step;
    onSwipe?.(target);
    animateTo(target, 0.22);
  };

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    setTimeout(() => {
      draggedRef.current = false;
    }, 0);
    dragOpenRef.current = false;
    const queued = queuedStepRef.current;
    queuedStepRef.current = 0;
    const w = widthRef.current;
    if (w <= 0) return;
    const resting = -offsetRef.current * w;
    const displacement = x.get() - resting;
    const threshold = w * TURN_SHARE;
    if (displacement < -threshold || info.velocity.x < -FLICK) turn(1);
    else if (displacement > threshold || info.velocity.x > FLICK) turn(-1);
    else if (!queued) animate(x, resting, { duration: 0.2, ease: EASE });
    // A swipe that came and went before this drag was reported counts after it.
    if (queued) turn(queued);
  };

  // A press that motion never turned into a drag: the whole swipe came and
  // went between two frames (motion took it for a tap), or it was a tap that
  // stopped a slide partway. Read from the pointer itself, after motion's own
  // pointerup (its window listener was added first, on its pointerdown).
  const handlePointerDown = (e: React.PointerEvent) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    releasePressRef.current?.();
    pressDraggedRef.current = false;
    const start = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    const release = () => {
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', release);
      if (releasePressRef.current === release) releasePressRef.current = null;
    };
    const end = (ev: PointerEvent) => {
      release();
      // A real drag is decided by handleDragEnd.
      if (pressDraggedRef.current) return;
      const w = widthRef.current;
      if (w <= 0) return;
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      const dt = Math.max(1, ev.timeStamp - start.t);
      const sideways = Math.abs(dx) > Math.abs(dy);
      const far = Math.abs(dx) > w * TURN_SHARE;
      const flick = Math.abs(dx) >= FLICK_MIN_PX && (Math.abs(dx) / dt) * 1000 > FLICK;
      if (sideways && (far || flick)) {
        // The click that ends this swipe must not reach the day under it.
        draggedRef.current = true;
        setTimeout(() => {
          if (!dragOpenRef.current) draggedRef.current = false;
        }, 0);
        // The drag before it is not reported yet: count this swipe after it,
        // or its verdict would be read against a month already turned.
        if (dragOpenRef.current) queuedStepRef.current = dx < 0 ? 1 : -1;
        else turn(dx < 0 ? 1 : -1);
      } else if (!dragOpenRef.current && Math.abs(x.get() + offsetRef.current * w) > 0.5) {
        // The press stopped a slide partway: finish it.
        animateTo(offsetRef.current, 0.2);
      }
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', release);
    releasePressRef.current = release;
  };

  const w = width || FALLBACK_WIDTH;
  return (
    <div
      ref={containerRef}
      data-bw-month-carousel=""
      // overflow-clip (not hidden): focus or scrollIntoView on a day can't
      // scroll the track sideways and misalign the weekday columns.
      className={cn('overflow-clip relative w-full touch-pan-y select-none', className)}
      style={height !== undefined ? { height, transition: 'height 0.2s ease' } : undefined}
    >
      <motion.div
        style={{ x }}
        drag="x"
        dragConstraints={{ left: -(offset + 1) * w, right: -(offset - 1) * w }}
        dragElastic={0.25}
        onDragStart={() => {
          draggedRef.current = true;
          pressDraggedRef.current = true;
          dragOpenRef.current = true;
          // The finger takes the track from a slide still running; the month
          // was already committed when that slide started.
          slideRef.current?.stop();
          slideRef.current = null;
          busyRef.current = false;
        }}
        onDragEnd={handleDragEnd}
        onPointerDown={handlePointerDown}
        onClickCapture={e => {
          if (!draggedRef.current) return;
          e.preventDefault();
          e.stopPropagation();
        }}
        className={cn('w-full relative cursor-grab active:cursor-grabbing', height !== undefined && 'h-full')}
      >
        {[offset - 1, offset, offset + 1].map(o => {
          const active = o === offset;
          return (
            <div
              key={o}
              data-month-offset={o}
              // The month on screen stays in the flow (relative), so without a
              // fixed height the track is exactly as tall as it.
              style={{
                position: active && height === undefined ? 'relative' : 'absolute',
                left: `${o * w}px`,
                top: 0,
                width: width > 0 ? width : '100%',
              }}
              data-month-active={active ? '' : undefined}
              // A month off screen takes no tap on its days, but the panel
              // itself still takes a press: right after a swipe the track sits
              // shifted, and a quick second swipe that starts on this panel
              // must reach the track, not fall through to the frame.
              className={cn('px-[2px]', !active && '[&_*]:pointer-events-none')}
            >
              {active ? (
                renderMonth(o, active)
              ) : (
                // Off screen: no Tab stop and no screen reader for its days
                // (audit 12-17, 05 #4). inert on the content, not the panel,
                // so a press on the panel still reaches the track. React 18
                // sets `inert` only as a string attribute.
                <div aria-hidden {...({ inert: '' } as Record<string, unknown>)}>
                  {renderMonth(o, active)}
                </div>
              )}
            </div>
          );
        })}
      </motion.div>
    </div>
  );
});
