// A button that names someone says it in plain words where the name doesn't fit, never cut at both ends.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NamedLabel } from '../NamedLabel';

const named = 'Reply to Northwind Conferences';
const plain = 'Reply to the client';
/** The button is `button` px wide, a letter is 10 px. */
const measured = (button: number) => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(button);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(button);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return { width: this.tagName === 'BUTTON' ? button : (this.textContent ?? '').length * 10 } as DOMRect;
  });
};
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const button = () => render(<button type="button"><span><NamedLabel named={named} plain={plain} /></span></button>);

describe('NamedLabel', () => {
  it('names them where there is room', () => {
    measured(400);
    button();
    expect(screen.getByRole('button').textContent).toBe(named);
  });
  it('says it in plain words where the name does not fit', () => {
    measured(200);
    button();
    expect(screen.getByRole('button').textContent).toBe(plain);
  });
});
