// Tenth walk H4: with the phone's text at 200% the example of an empty Duration box read "3:" over "30".
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/textScale', async (orig) => ({ ...(await orig<typeof import('@/lib/textScale')>()), useLargeText: () => true }));
import { HintField } from '../HintField';

const FS = 'node:fs';

afterEach(cleanup);
const hint = (text: string) => render(<HintField hint={text}><input placeholder={text} /></HintField>).container.querySelector<HTMLElement>('[data-field-hint]')!;

it('an example that is a number stays on one line; words take as many as they need', () => {
  expect(hint('3:30').style.whiteSpace).toBe('nowrap');
  cleanup();
  expect(hint('Client full name').style.whiteSpace).toBe('');
});

// Tenth walk J3: a filled field gave up its example's lines as it lost the focus, and what was under it moved
// away from the finger: the first tap on the date did nothing.
describe('a field that has been typed in', () => {
  it('keeps its height after the focus leaves', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
    render(<HintField hint="Where the quote goes"><input aria-label="Client email" placeholder="Where the quote goes" /></HintField>);
    const input = screen.getByLabelText('Client email');
    const box = input.parentElement!;
    expect(box.hasAttribute('data-hint-touched')).toBe(false);
    fireEvent.focusIn(input);
    fireEvent.focusOut(input);
    expect(box.hasAttribute('data-hint-touched')).toBe(true);
    // The one rule that takes the lines back leaves a touched field alone.
    expect(readFileSync('src/styles/large-text.css', 'utf8')).toContain('[data-hint-field]:not([data-hint-touched]) > input:not(:placeholder-shown, :focus) ~ [data-field-hint] {\n    display: none;');
  });
});
