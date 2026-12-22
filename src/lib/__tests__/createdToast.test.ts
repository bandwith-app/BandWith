import { describe, it, expect, vi } from 'vitest';
import { createdToast } from '../createdToast';

const t = (s: string, vars?: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (_, k) => String(vars?.[k] ?? `{${k}}`));

describe('createdToast', () => {
  it('a new gig says "Gig created" and Open opens it', () => {
    const open = vi.fn();
    const toast = createdToast(t, 'gig', open);
    expect(toast.message).toBe('Gig created');
    expect(toast.action?.label).toBe('OPEN');
    toast.action?.onClick();
    expect(open).toHaveBeenCalledTimes(1);
  });

  // Dec 20 feedback 113: every new thing can be opened at once.
  it('113: a rehearsal says "Rehearsal created", with Open', () => {
    const open = vi.fn();
    const toast = createdToast(t, 'rehearsal', open);
    expect(toast.message).toBe('Rehearsal created');
    toast.action?.onClick();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('113: a quote names its number, with Open', () => {
    const open = vi.fn();
    const toast = createdToast(t, 'quote', open, { number: 'Q-2026-0004' });
    expect(toast.message).toBe('Quote Q-2026-0004 saved');
    expect(toast.action?.label).toBe('OPEN');
  });

  it('113: other kinds say "Event created" (no exclamation mark), with Open when given', () => {
    expect(createdToast(t, 'other', () => {}).message).toBe('Event created');
    expect(createdToast(t, 'other', () => {}).action?.label).toBe('OPEN');
    expect(createdToast(t, 'other')).toEqual({ message: 'Event created', type: 'success' });
  });
});
