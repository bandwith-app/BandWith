/**
 * B9 (walk of Dec 27): the field said "7 PM" and the wheel 17, 18, 19. The wheel reads the clock the app writes:
 * 1 to 12 with AM and PM in English and where the device's region does, 24 hours elsewhere.
 */
import React, { useState } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react';
import { TimePicker } from '../TimePicker';
import { clockLabel } from '@/lib/clock';
import { getLocalePref, setLocalePref } from '@/lib/i18n';

const picked = vi.fn();
const Field = ({ start }: { start: string }) => {
  const [v, setV] = useState(start);
  return <TimePicker value={v} onChange={(x) => { picked(x); setV(x); }} />;
};
const open = (start: string) => {
  render(<Field start={start} />);
  fireEvent.click(screen.getByRole('button'));
};
const last = () => picked.mock.calls.slice(-1)[0]?.[0];

const was = getLocalePref();
afterEach(async () => {
  cleanup();
  picked.mockClear();
  vi.restoreAllMocks();
  await act(async () => { await setLocalePref(was); });
});

describe('B9: the time wheel', () => {
  it('English: 7 with PM on; the other half moves the time twelve hours', () => {
    open('19:30');
    const hours = screen.getByRole('spinbutton', { name: 'Hours' });
    expect(hours.getAttribute('aria-valuetext')).toBe('7');
    expect(hours.textContent).not.toMatch(/19|20|21/);
    const half = screen.getByRole('radiogroup', { name: 'AM or PM' });
    expect(within(half).getByRole('radio', { name: 'PM' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(within(half).getByRole('radio', { name: 'AM' }));
    expect(last()).toBe('07:30');
  });

  it('noon and midnight are 12, and the hours pass from one half to the other', () => {
    open('11:00');
    const hours = screen.getByRole('spinbutton', { name: 'Hours' });
    fireEvent.keyDown(hours, { key: 'ArrowDown' });
    expect(last()).toBe('12:00');
    expect(hours.getAttribute('aria-valuetext')).toBe('12');
    fireEvent.click(screen.getByRole('radio', { name: 'AM' }));
    expect(last()).toBe('00:00');
    expect(hours.getAttribute('aria-valuetext')).toBe('12');
  });

  it('German: 24 hours, no AM or PM', async () => {
    await act(async () => { await setLocalePref('de'); });
    open('19:30');
    expect(screen.getAllByRole('spinbutton')[0].getAttribute('aria-valuetext')).toBe('19');
    expect(screen.queryByRole('radio', { name: 'PM' })).toBeNull();
  });

  it('Spanish on a US phone: AM and PM, in the wheel and in every time', async () => {
    await act(async () => { await setLocalePref('es'); });
    expect(clockLabel('19:30')).toBe('19:30');
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['es-US']);
    expect(clockLabel('19:30')).toBe('7:30 PM');
    open('19:30');
    expect(screen.getByRole('radio', { name: 'PM' }).getAttribute('aria-checked')).toBe('true');
  });
});
