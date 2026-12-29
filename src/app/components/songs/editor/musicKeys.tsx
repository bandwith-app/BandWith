/** What the bar's Rhythm and Phrase panels share: the figures on their keys, and the sound of a tap. */
import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { playThroughSilentSwitch } from '@/lib/playbackSession';

/** A note as it is written, for its button. `len`: ticks, 12 to the quarter. */
export const Glyph: React.FC<{ len: number }> = ({ len }) => (
  <svg viewBox="0 0 16 24" className="h-6 w-4 overflow-visible" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
    <ellipse cx="6" cy="19" rx={len === 48 ? 5 : 4.2} ry="3.1" transform="rotate(-20 6 19)" fill={len <= 12 ? 'currentColor' : 'none'} />
    {len < 48 && <path d="M10 18V3" />}{len <= 6 && <path d="M10 3c.4 3.4 4.6 4 3.6 8.6" />}{len === 3 && <path d="M10 7.6c.4 3.4 4.6 4 3.6 8.6" />}
  </svg>
);
export const Dot = () => <span aria-hidden className="ml-0.5 -mb-3 w-1 h-1 rounded-full bg-current" />;
export const RestSign = () => <svg viewBox="0 0 12 24" className="h-6 w-3" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden><path d="M4 3l4.5 5.4L5 12l4.4 5C5.6 15.6 3.4 18 7 21.5" /></svg>;

/**
 * One key of the tools, 44 px. Off, it keeps the focus (aria-disabled, never
 * `disabled`): the shortcuts go on working.
 */
export const Key: React.FC<{ label: string; on?: boolean; off?: boolean; onClick: () => void; children: React.ReactNode; className?: string }> = ({ label, on, off, onClick, children, className }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    aria-pressed={on}
    aria-disabled={off || undefined}
    onClick={off ? undefined : onClick}
    className={cn('h-11 min-w-0 rounded-full border-[1.5px] border-foreground inline-flex items-center justify-center text-[20px] leading-none aria-disabled:opacity-35', on && 'bg-foreground text-background', className)}
  >
    {children}
  </button>
);
/** As many keys to a row as fit, each at least 44 px, 6 px from the next: seven on most phones, five on the smallest. */
export const KEYS = 'grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1.5';

let ac: AudioContext | null = null;
/** Plays notes (`m`: the key of a piano; none, a drum) from a tap. Returns what stops them. */
export const sound = (list: { t: number; d: number; m?: number; g?: number }[], low: boolean) => {
  playThroughSilentSwitch();
  try { ac ??= new AudioContext(); void ac.resume(); } catch { return () => {}; }
  const out = ac.createGain(); out.connect(ac.destination); const at = ac.currentTime + 0.06;
  for (const n of list) {
    const o = ac.createOscillator(), e = ac.createGain();
    o.type = n.m == null ? 'square' : 'triangle';
    o.frequency.value = n.m == null ? 190 : 440 * 2 ** ((n.m - (low ? 12 : 0) - 69) / 12);
    const d = n.m == null ? 0.07 : Math.max(0.09, n.d * 0.96);
    e.gain.setValueAtTime(0, at + n.t); e.gain.linearRampToValueAtTime(n.g ?? 0.24, at + n.t + 0.012); e.gain.exponentialRampToValueAtTime(0.03, at + n.t + d); e.gain.linearRampToValueAtTime(0, at + n.t + d + 0.03);
    o.connect(e).connect(out); o.start(at + n.t); o.stop(at + n.t + d + 0.05);
  }
  return () => { out.gain.value = 0; out.disconnect(); };
};
