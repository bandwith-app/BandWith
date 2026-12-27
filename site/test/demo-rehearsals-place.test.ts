// @vitest-environment jsdom
/** The place in the rehearsal demo is typed by the visitor: signs in it stay words on the page, never markup. */
import { expect, it } from 'vitest';
import { initRehearsalsPollsDemo } from '../src/ui/demos/rehearsals-polls';
import { markup } from '../src/content/demos/rehearsals-polls';

const TYPED = 'Studio <img data-typed src=x> & "Sons"';

HTMLElement.prototype.scrollTo = () => {}; // jsdom has none

it('signs typed in the place show as they were typed, on both phones and in the log', () => {
  document.body.innerHTML = `<main>${markup()}</main>`;
  const root = document.querySelector('main')!;
  initRehearsalsPollsDemo(root, true);
  const tap = (act: string) => root.querySelector<HTMLElement>(`[data-rp-phone="leo"] [data-act="${act}"]`)!.click();
  tap('details'); // the dates, with Lock in beside each
  tap('lock');
  const place = () => root.querySelector<HTMLInputElement>('[data-place]')!;
  place().value = TYPED;
  place().dispatchEvent(new Event('input', { bubbles: true }));
  tap('lock');
  tap('lock');
  expect(place().value).toBe(TYPED);
  tap('confirm');
  expect(root.querySelector('[data-typed]')).toBeNull();
  expect(root.querySelector('[data-rp-phone="leo"]')!.textContent).toContain(TYPED);
  expect(root.querySelector('[data-rp-phone="sara"]')!.textContent).toContain(TYPED);
  expect(root.querySelector('[data-rp-log]')!.textContent).toContain(TYPED);
});
