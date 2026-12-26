/** 12-26: a Save with nothing changed looked three ways (lime, outline, faded). One way: there, faded, said, and it saves nothing. */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PillButton } from '../Form';

describe('PillButton, nothing changed yet', () => {
  it('stays in its place and its colour, faded, said to a screen reader, and a tap does nothing', () => {
    const save = vi.fn();
    render(<PillButton idle onClick={save}>Save</PillButton>);
    const b = screen.getByRole('button', { name: 'Save' });
    expect(b.getAttribute('aria-disabled')).toBe('true');
    // Still reached with the keyboard, unlike a disabled one.
    expect((b as HTMLButtonElement).disabled).toBe(false);
    expect(b.className).toContain('bg-accent');
    expect(b.className).toContain('opacity-40');
    fireEvent.click(b);
    expect(save).not.toHaveBeenCalled();
  });

  it('a form’s Save sends nothing either', () => {
    const submit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const form = (idle: boolean) => (
      <form onSubmit={submit}>
        <PillButton type="submit" idle={idle}>Save</PillButton>
      </form>
    );
    const { rerender } = render(form(true));
    fireEvent.click(screen.getByRole('button'));
    expect(submit).not.toHaveBeenCalled();
    rerender(form(false));
    expect(screen.getByRole('button').getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(screen.getByRole('button'));
    expect(submit).toHaveBeenCalledTimes(1);
  });
});
