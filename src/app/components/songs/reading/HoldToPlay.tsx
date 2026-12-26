import React from 'react';
import { HOLD_MS, openBarSheet, usePersonalScope } from '@/app/components/songs/PersonalLayer';
import { haptic } from '@/lib/haptics';
import { isPinching } from '@/lib/songPage/usePinch';
import { touchedCell } from '@/lib/songPage/drawnCell';

const SLOP_PX = 10;

/**
 * A bar held on the chart or the score, a part of the song's structure, a row of chords: "Play from
 * here". The sung lines have their own hold (PersonalLayer's PickableLine), with the same choice in it.
 */
export const HoldToPlay: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const scope = usePersonalScope();
  const press = React.useRef<{ timer: number; x: number; y: number } | null>(null);
  const end = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  React.useEffect(() => end, []);
  const open = (target: EventTarget | null): boolean => {
    if (!scope?.song || !scope.playFrom || scope.picking || !(target instanceof Element) || target.closest('[data-line-hold]')) return false;
    const part = target.closest('[data-structure-section]')?.getAttribute('data-structure-section');
    const play = scope.playFrom({
      cell: touchedCell(target),
      line: target.closest('[data-line]')?.getAttribute('data-line') ?? undefined,
      section: part != null ? Number(part) : undefined,
    });
    if (!play) return false;
    haptic.medium();
    openBarSheet(scope.song, play);
    return true;
  };
  const openRef = React.useRef(open);
  openRef.current = open;
  return (
    <div
      className="[&_[data-cell]]:select-none [&_[data-cell]]:[-webkit-touch-callout:none]"
      onPointerDown={(e) => {
        end();
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const target = e.target;
        press.current = { x: e.clientX, y: e.clientY, timer: window.setTimeout(() => !isPinching() && openRef.current(target), HOLD_MS) };
      }}
      onPointerMove={(e) => {
        if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > SLOP_PX) end();
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onPointerLeave={end}
      onContextMenu={(e) => {
        // Right click, or the system's own long press: the same choice.
        const was = press.current;
        end();
        if (openRef.current(e.target)) e.preventDefault();
        else press.current = was;
      }}
    >
      {children}
    </div>
  );
};
