/** Eighth walk A2: the wheel of an empty time opens where it is told, and only Select takes it. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TimePicker } from '../TimePicker';

afterEach(cleanup);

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
