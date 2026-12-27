/** 2.0: the main button of a page or a sheet has one or two large words, the same size everywhere. */
import React from 'react';
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { PillButton } from '../Form';

afterEach(cleanup);

const large = () => /text-\[18px\]/.test(screen.getByRole('button').className);

it('the lime button as wide as its page is large; one beside it, or a small one, is not', () => {
  const { rerender } = render(<PillButton>Save</PillButton>);
  expect(large()).toBe(true);
  rerender(<PillButton variant="outline">Cancel</PillButton>);
  expect(large()).toBe(false);
  rerender(<PillButton size="md">Answer</PillButton>);
  expect(large()).toBe(false);
  rerender(<PillButton fullWidth={false}>Share</PillButton>);
  expect(large()).toBe(false);
});

it('it shows the verb; a screen reader has the sentence, always with the words that are seen', () => {
  const { rerender } = render(<PillButton spoken="Save changes">Save</PillButton>);
  const button = screen.getByRole('button', { name: 'Save changes' });
  expect(button.textContent).toBe('Save');
  rerender(<PillButton spoken="Mark as paid">Mark paid</PillButton>);
  expect(screen.getByRole('button').getAttribute('aria-label')).toBe('Mark paid: Mark as paid');
  rerender(<PillButton>Save</PillButton>);
  expect(screen.getByRole('button').hasAttribute('aria-label')).toBe(false);
});

it('beside another button it keeps its share of the row: the word is measured in the room it really has', () => {
  render(<div className="flex"><PillButton variant="outline">Abbrechen</PillButton><PillButton>Erstellen</PillButton></div>);
  expect(screen.getByRole('button', { name: 'Erstellen' }).className).toMatch(/\bmin-w-0\b/);
  expect(screen.getByText('Erstellen').className).toContain('[overflow-wrap:break-word]');
});
