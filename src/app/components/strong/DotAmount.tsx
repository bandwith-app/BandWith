import React from 'react';
import { DotText, drawsInDots } from '@/app/components/bw/DotText';

/**
 * An amount of money that is the first number of its page, in dots: as large as `size` and never
 * wider than its place (a long amount shrinks, whole). A currency with no dots of its own is written
 * in the page's letters (`className`), never with a hole in it.
 */
export const DotAmount: React.FC<{ text: string; size: number; label?: string; className?: string }> = ({ text, size, label, className }) =>
  drawsInDots(text) ? (
    <DotText text={text} size={size} air={1.6} label={label ?? text} />
  ) : (
    <span className={className}>{text}</span>
  );
