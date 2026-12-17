/**
 * "No invitations found": the way to start your own band carries our arrow
 * icon, not a "→" glyph in the label (owner rule 12-15: our icons, always;
 * iOS can draw a bare arrow glyph as an emoji).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import JoinerNoInvites from '../JoinerNoInvites';

describe('JoinerNoInvites: create your own band', () => {
  it('draws the arrow as an icon and keeps the label plain text', () => {
    const onCreateBand = vi.fn();
    render(<JoinerNoInvites email="ivo@example.com" onBack={vi.fn()} onCreateBand={onCreateBand} />);
    const button = screen.getByRole('button', { name: /create your own band/i });
    expect(button.textContent).not.toMatch(/[→↗]/);
    expect(button.querySelector('svg')).not.toBeNull();
    fireEvent.click(button);
    expect(onCreateBand).toHaveBeenCalledTimes(1);
  });
});
