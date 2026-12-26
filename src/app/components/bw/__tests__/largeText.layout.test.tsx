/**
 * The phone's text at its largest (12-26): a field's example as large as its label, only the button at the
 * bottom of a sheet, the big date's words the size they have at the normal text.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { AboveButton } from '../AboveButton';
import { PillButton, PillField } from '../Form';
import { FormRow, RowInput } from '../FormRow';
import { BwSheet } from '../Screen';
import { SuggestInput } from '../SuggestInput';
import { BigDate } from '@/app/components/strong/BigDate';
import { installWholeWords } from '@/lib/wholeWords';

const large = () => document.body.classList.add('bw-large-text');
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => {
  cleanup();
  document.body.removeAttribute('class');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a field’s example', () => {
  const fields = () => (
    <>
      <PillField label="Tour name" value="" onChange={() => {}} placeholder="Winter dates" />
      <FormRow label="Client" htmlFor="client" cue="type">
        <RowInput id="client" value="" onChange={() => {}} placeholder="Client full name" />
      </FormRow>
      <SuggestInput aria-label="Mic" value="" onValueChange={() => {}} suggestion="SM58" />
    </>
  );
  const drawn = () => [...document.querySelectorAll('[data-field-hint]')].map((x) => [x.textContent, x.getAttribute('aria-hidden')]);

  it('at the normal size it is the field’s own', () => {
    render(fields());
    expect(drawn()).toEqual([]);
  });
  it('with large text it is drawn on as many lines as it needs, read once, and the field keeps its name', () => {
    large();
    render(fields());
    expect(drawn()).toEqual([['Winter dates', 'true'], ['Client full name', 'true'], ['SM58', 'true']]);
    expect(screen.getByLabelText('Client').getAttribute('placeholder')).toBe('Client full name');
    // Beside its field: css hides it as soon as something is typed.
    expect(screen.getByLabelText('Client').nextElementSibling!.hasAttribute('data-field-hint')).toBe(true);
  });
});

describe('what a sheet says over its button', () => {
  const sheet = () =>
    render(
      <BwSheet open onClose={() => {}} title="Preview" footer={<><AboveButton><p>Emails the client</p></AboveButton><PillButton>Send</PillButton></>}>
        <p>The page</p>
      </BwSheet>,
    );
  const scroller = () => screen.getByText('The page').parentElement!;

  it('at the normal size it is beside the button', () => {
    sheet();
    expect(within(scroller()).queryByText('Emails the client')).toBeNull();
  });
  it('with large text it scrolls with the page, the button stays', () => {
    large();
    sheet();
    expect(within(scroller()).getByText('Emails the client')).toBeTruthy();
    expect(within(scroller()).queryByRole('button', { name: 'Send' })).toBeNull();
    expect(screen.getAllByText('Emails the client')).toHaveLength(1);
  });
});

describe('the big date’s words', () => {
  /** Letters 0.6 em wide in a 60 px line; the size they are drawn at is `--big-word`, whatever the phone's text (large-text.css). */
  const inASmallBox = () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(60);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 60, top: 0, bottom: 90, width: 60, height: 90 } as DOMRect);
    const none = { borderLeftWidth: '0px', borderRightWidth: '0px', paddingLeft: '0px', paddingRight: '0px' } as CSSStyleDeclaration;
    vi.spyOn(window, 'getComputedStyle').mockReturnValue(none);
    let on: HTMLElement;
    vi.spyOn(Range.prototype, 'selectNodeContents').mockImplementation((n) => { on = n as HTMLElement; });
    Range.prototype.getClientRects = (() => {
      const px = parseFloat(on.style.getPropertyValue('--big-word'));
      const w = 3 * 0.6 * px;
      return [{ left: 0, right: w, top: 0, width: w, height: px }];
    }) as unknown as typeof Range.prototype.getClientRects;
  };
  const size = () => {
    const words = render(<BigDate date="2026-11-21" />).container.querySelector<HTMLElement>('[data-big-words]')!;
    return [words.style.getPropertyValue('--big-word'), words.style.fontSize];
  };

  it('are as large with the phone’s text enlarged as without', () => {
    inASmallBox();
    const normal = size();
    // 3 letters: 79 px at 44, 65 at 36, 50 at 28.
    expect(normal).toEqual(['28px', '']);
    cleanup();
    large();
    expect(size()).toEqual(normal);
  });
  it('nobody else makes them smaller', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(50);
    const looked = vi.spyOn(document, 'querySelectorAll');
    render(<BigDate date="2026-11-21" />);
    const stop = installWholeWords(2);
    const titles = String(looked.mock.calls[0][0]);
    expect(document.querySelector('[data-big-words]')!.matches(titles)).toBe(false);
    stop();
  });
});
