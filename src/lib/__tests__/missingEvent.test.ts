import { describe, expect, it } from 'vitest';
import { missingEventWords, missingWhy } from '@/lib/missingEvent';

const t = (s: string, v?: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k] ?? ''));
const words = (over: Partial<Parameters<typeof missingEventWords>[0]> = {}) =>
  missingEventWords({ why: 'unknown', rehearsal: false, name: '“Jazz Club Night”', day: 'Sat, Nov 28', ...over }, t);

describe('an event the server gives no row for', () => {
  it('a quote is not said to be deleted', () => {
    expect(missingWhy({ cancelled: false, deleted: false, hidden: true })).toBe('quote');
    expect(words({ why: 'quote' }).title).toBe('Not confirmed yet');
    expect(words({ why: 'quote' }).message).not.toMatch(/delet/);
    expect(words({ why: 'quote', day: null }).message).toContain("“Jazz Club Night” isn't confirmed");
  });
  it('deleted only when the notice says so; else only that it is not on the calendar', () => {
    expect(missingWhy({ cancelled: true, deleted: true, hidden: null })).toBe('deleted');
    expect(words({ why: 'deleted' }).message).toContain('was deleted by an admin');
    expect(missingWhy({ cancelled: false, deleted: false, hidden: false })).toBe('unknown');
    expect(missingWhy({ cancelled: false, deleted: false, hidden: null })).toBe('unknown');
    expect(words().message).not.toMatch(/delet|confirm/);
  });
  it('cancelled, with its notice: it says so', () => {
    expect(missingWhy({ cancelled: true, deleted: false, hidden: true })).toBe('cancelled');
    expect(words({ why: 'cancelled' }).title).toBe('Gig canceled');
    expect(words({ why: 'cancelled', rehearsal: true }).title).toBe('Rehearsal canceled');
  });
});
