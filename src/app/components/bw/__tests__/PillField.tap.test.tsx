/** Dec 22: the pill of a field is its touch target (52 px): the line of text in it is only 22 px tall. */
import React from 'react';
import { it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PillField } from '../Form';

it('a tap on the pill, beside the text, goes in the field', () => {
  render(<PillField label="Client" value="" onChange={() => {}} />);
  const input = screen.getByLabelText('Client');
  fireEvent.click(input.parentElement!);
  expect(document.activeElement).toBe(input);
});
