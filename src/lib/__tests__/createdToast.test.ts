import { describe, it, expect, vi } from 'vitest';
import { createdToast } from '../createdToast';

const t = (s: string) => s;

describe('createdToast', () => {
  it('a new gig says "Gig created" and Open opens it', () => {
    const open = vi.fn();
    const toast = createdToast(t, 'gig', open);
    expect(toast.message).toBe('Gig created');
    expect(toast.action?.label).toBe('OPEN');
    toast.action?.onClick();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('other kinds keep "Event created!"; with nothing to open there is no button', () => {
    expect(createdToast(t, 'other')).toEqual({ message: 'Event created!', type: 'success' });
  });
});
