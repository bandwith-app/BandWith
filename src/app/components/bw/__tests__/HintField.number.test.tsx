// Tenth walk H4: with the phone's text at 200% the example of an empty Duration box read "3:" over "30".
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

vi.mock('@/lib/textScale', async (orig) => ({ ...(await orig<typeof import('@/lib/textScale')>()), useLargeText: () => true }));
import { HintField } from '../HintField';

afterEach(cleanup);
const hint = (text: string) => render(<HintField hint={text}><input placeholder={text} /></HintField>).container.querySelector<HTMLElement>('[data-field-hint]')!;

it('an example that is a number stays on one line; words take as many as they need', () => {
  expect(hint('3:30').style.whiteSpace).toBe('nowrap');
  cleanup();
  expect(hint('Client full name').style.whiteSpace).toBe('');
});
