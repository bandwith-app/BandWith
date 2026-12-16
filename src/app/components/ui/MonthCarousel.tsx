import React, { forwardRef, useCallback, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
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

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    setTimeout(() => {
      draggedRef.current = false;
    }, 0);
    const w = widthRef.current;
    if (w <= 0) return;
    const current = offsetRef.current;
    const resting = -current * w;
    const displacement = x.get() - resting;
    const threshold = w * 0.2;
    const flick = 250;
    if (displacement < -threshold || info.velocity.x < -flick) {
      onSwipe?.(current + 1);
      animateTo(current + 1, 0.22);
    } else if (displacement > threshold || info.velocity.x > flick) {
      onSwipe?.(current - 1);
      animateTo(current - 1, 0.22);
    } else {
      animate(x, resting, { duration: 0.2, ease: EASE });
    }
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
          // The finger takes the track from a slide still running; the month
          // was already committed when that slide started.
          slideRef.current?.stop();
          slideRef.current = null;
          busyRef.current = false;
        }}
        onDragEnd={handleDragEnd}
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
              className={cn('px-[2px]', !active && 'pointer-events-none')}
            >
              {renderMonth(o, active)}
            </div>
          );
        })}
      </motion.div>
    </div>
  );
});
