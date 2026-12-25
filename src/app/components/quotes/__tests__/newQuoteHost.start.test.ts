import { describe, expect, it, vi } from 'vitest';
import { newQuoteEditorProps } from '../newQuoteHost';

describe('a new quote that starts from the gig form', () => {
  const host = () => ({ date: '2026-11-20', tasks: undefined, setOpen: vi.fn(), setDate: vi.fn(), setTasks: vi.fn(), setStart: vi.fn(), save: vi.fn(async () => true) });
  it('opens with what was typed there, its own day first', () => {
    const p = newQuoteEditorProps({ ...host(), start: { eventDate: '2026-11-28', venueName: 'Pier 17 Loft' } } as never);
    expect(p.initialData).toEqual({ eventDate: '2026-11-28', venueName: 'Pier 17 Loft' });
  });
  it('forgets it when it closes: the next quote starts empty', () => {
    const h = { ...host(), start: { venueName: 'Pier 17 Loft' } };
    newQuoteEditorProps(h as never).onClose();
    expect(h.setStart).toHaveBeenCalledWith(null);
  });
});
