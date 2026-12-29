/** Eighth walk A2: the wheel of an empty time opens where it is told, and only Select takes it. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { getLocalePref, setLocalePref } from '@/lib/i18n';
import { TimePicker } from '../TimePicker';

const was = getLocalePref();
afterEach(async () => {
  cleanup();
  await act(async () => { await setLocalePref(was); });
});

describe('TimePicker opensOn', () => {
  it('Select takes the time it opened on', () => {
    const onChange = vi.fn();
    render(<TimePicker id="c" value="" allowEmpty emptyLabel="Add" opensOn="23:30" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Select / }));
    expect(onChange).toHaveBeenCalledWith('23:30');
  });
});

describe('TimePicker quick buttons', () => {
  const quick = ['23:00', '23:30', '00:00', '01:00'];
  const open = (props: Record<string, unknown>) => {
    const onChange = vi.fn();
    render(<TimePicker id="c" value="" allowEmpty emptyLabel="Add" onChange={onChange} {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /Add|Aggiungi/ }));
    return onChange;
  };

  it('the ones it is given, and one after midnight saves as written', () => {
    const onChange = open({ opensOn: '23:30', quickTimes: quick });
    for (const name of ['11 PM', '11:30 PM', '12 AM', '1 AM']) expect(screen.getByRole('button', { name })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '6 PM' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '1 AM' }));
    expect(onChange).toHaveBeenCalledWith('01:00');
  });

  it('on a 24-hour clock', async () => {
    await act(async () => { await setLocalePref('it'); });
    open({ opensOn: '23:30', quickTimes: quick });
    for (const name of quick) expect(screen.getByRole('button', { name })).toBeTruthy();
  });

  it('none given: the show times, as before', () => {
    open({});
    for (const name of ['6 PM', '7 PM', '7:30 PM', '8:30 PM']) expect(screen.getByRole('button', { name })).toBeTruthy();
  });
});
