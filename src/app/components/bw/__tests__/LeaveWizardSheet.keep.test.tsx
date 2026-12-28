/** Walk 2: New gig and New rehearsal offered only the X to go on editing; the quote had "Keep editing". */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LeaveWizardSheet } from '../LeaveWizardSheet';

afterEach(cleanup);

it.each(['gig', 'rehearsal'])('the draft question for a %s has the three choices', (what) => {
  const onKeepEditing = vi.fn();
  render(<LeaveWizardSheet open what={what} onSaveDraft={() => {}} onDiscard={() => {}} onKeepEditing={onKeepEditing} />);
  expect(screen.getByRole('button', { name: 'Save draft' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Discard' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(onKeepEditing).toHaveBeenCalled();
});
