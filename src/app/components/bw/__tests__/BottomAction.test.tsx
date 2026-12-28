// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AboveButtonHome, AboveButtonSlot } from '../AboveButton';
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

it('with the phone’s text enlarged the line scrolls with the page, the button stays, still described by it', () => {
  document.body.classList.add('bw-large-text');
  try {
    render(
      <AboveButtonHome>
        <main><AboveButtonSlot /></main>
        <footer><BottomAction words="Reply" about="Northwind Conferences" /></footer>
      </AboveButtonHome>,
    );
    expect(screen.getByRole('main').textContent).toBe('Northwind Conferences');
    expect(screen.getByRole('contentinfo').textContent).toBe('Reply');
    expect(document.getElementById(screen.getByRole('button').getAttribute('aria-describedby')!)?.textContent).toBe('Northwind Conferences');
  } finally {
    document.body.classList.remove('bw-large-text');
  }
});

it('a tap that reaches somebody keeps who it reaches beside the button, whatever the text size', () => {
  document.body.classList.add('bw-large-text');
  try {
    render(
      <AboveButtonHome>
        <main><AboveButtonSlot /></main>
        <footer><BottomAction tells words="Send" about="By email to Rachel" /></footer>
      </AboveButtonHome>,
    );
    expect(screen.getByRole('main').textContent).toBe('');
    expect(screen.getByRole('contentinfo').textContent).toBe('By email to RachelSend');
  } finally {
    document.body.classList.remove('bw-large-text');
  }
});

// People walk 12-27, A17: "Sam@example.com" over the button, where sam@example.com was typed.
it('an email address keeps the letters it was typed with; words still start with a capital', () => {
  const { rerender } = render(<BottomAction words="Invite" about="sam@example.com" />);
  expect(screen.getByText('sam@example.com').className).not.toContain('first-letter:uppercase');
  rerender(<BottomAction words="Invite" about="by email to Sam" />);
  expect(screen.getByText('by email to Sam').className).toContain('first-letter:uppercase');
});
