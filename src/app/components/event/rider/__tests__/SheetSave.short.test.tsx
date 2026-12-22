import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SheetSaveFooter } from '../SheetSave';

// Case 257 on a phone held sideways: after a failed save the two buttons, one
// over the other, left a single line of the typed text in view.
describe('SheetSaveFooter, save failed', () => {
  it('puts Try again and Save side by side on a short screen, Try again first', () => {
    render(<SheetSaveFooter saving={false} failed onSave={() => {}} />);
    const [again, save] = screen.getAllByRole('button');
    expect(again).toHaveTextContent('Try again');
    expect(save).toHaveTextContent('SAVE');
    expect(again.parentElement).toBe(save.parentElement);
    expect(again.parentElement?.className).toContain('[@media(max-height:520px)]:flex-row');
  });
});
