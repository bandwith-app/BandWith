// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BottomAction } from '../BottomAction';

afterEach(cleanup);

describe('the page’s main action: one or two large words, what it is about over it', () => {
  it('the button has only the action; the line above is its description, not its name', () => {
    const tap = vi.fn();
    render(<BottomAction words="Keep it" about="Accepted: Old Mill" onClick={tap} />);
    const button = screen.getByRole('button', { name: 'Keep it' });
    expect(button.textContent).toBe('Keep it');
    expect(document.getElementById(button.getAttribute('aria-describedby')!)?.textContent).toBe('Accepted: Old Mill');
    fireEvent.click(button);
    expect(tap).toHaveBeenCalledOnce();
  });

  it('a screen reader has the whole sentence, always with the words that are seen', () => {
    const { rerender } = render(<BottomAction words="Reply" spoken="Reply to Northwind Conferences" />);
    expect(screen.getByRole('button').getAttribute('aria-label')).toBe('Reply to Northwind Conferences');
    rerender(<BottomAction words="See list" spoken="See what’s open" />);
    expect(screen.getByRole('button').getAttribute('aria-label')).toBe('See list: See what’s open');
    rerender(<BottomAction words="Preview" />);
    expect(screen.getByRole('button').hasAttribute('aria-label')).toBe(false);
    expect(screen.getByRole('button').hasAttribute('aria-describedby')).toBe(false);
  });

  it('while it works it keeps its words and takes no second tap', () => {
    const tap = vi.fn();
    render(<BottomAction words="Preview" loading onClick={tap} />);
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(tap).not.toHaveBeenCalled();
  });
});
