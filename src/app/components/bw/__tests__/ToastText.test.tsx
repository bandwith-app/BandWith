/**
 * Case 311 (review of afc1c9806): the same words twice in a row must reach a
 * screen reader twice. A live region announces a change to its content, so
 * each toast needs its own text node, even with the same words.
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { ToastText, toastIdOf } from '../ToastText';

describe('ToastText', () => {
  it('the same words in a new toast replace the node (announced again)', () => {
    const first = { message: 'Saved', type: 'success' };
    const second = { message: 'Saved', type: 'success' };
    const { container, rerender } = render(<div role="status"><ToastText toast={first} /></div>);
    const before = container.querySelector('span');
    rerender(<div role="status"><ToastText toast={second} /></div>);
    const after = container.querySelector('span');
    expect(after?.textContent).toBe('Saved');
    expect(after).not.toBe(before);
    expect(container.querySelectorAll('span')).toHaveLength(1);
  });

  it('the same toast re-rendered keeps its node (not read twice)', () => {
    const toast = { message: 'Saved', type: 'success' };
    const { container, rerender } = render(<div role="status"><ToastText toast={toast} /></div>);
    const before = container.querySelector('span');
    rerender(<div role="status"><ToastText toast={toast} /></div>);
    expect(container.querySelector('span')).toBe(before);
    expect(toastIdOf(toast)).toBe(toastIdOf(toast));
  });
});
