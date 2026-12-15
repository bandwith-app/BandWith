import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { FileText } from 'lucide-react';
import { Selector } from '../Form';

// The Contract / Rider chips put their icon on a line of its own above the label:
// an svg is display:block, and inside the label's truncating span it broke the line
// (Academy shot contracts-new-for-gig, 12-14). The icon sits beside the label.
afterEach(cleanup);

describe('Selector with an icon', () => {
  it('puts the icon beside the label, outside the truncating text', () => {
    render(<Selector size="md" selected={false} onClick={() => {}} icon={<FileText className="w-4 h-4" data-testid="ic" />}>Contract</Selector>);
    const chip = screen.getByRole('button', { name: 'Contract' });
    const icon = screen.getByTestId('ic');
    const label = screen.getByText('Contract');
    expect(label.className).toContain('truncate');
    expect(label.contains(icon)).toBe(false);
    expect(icon.parentElement).toBe(chip);
    expect(icon.getAttribute('class')).toContain('shrink-0');
  });

});
