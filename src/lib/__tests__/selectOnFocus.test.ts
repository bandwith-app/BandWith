import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installSelectOnFocus } from '../selectOnFocus';

// Tapping into a field that already holds a value selects the whole value,
// so typing replaces it (owner, Dec 15: "this should work for the whole app").
function field(html: string): HTMLInputElement {
  document.body.innerHTML = html;
  return document.body.querySelector('input, textarea') as HTMLInputElement;
}

function tap(el: HTMLElement) {
  el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  el.focus();
  el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
  vi.runAllTimers();
}

function selected(el: HTMLInputElement | HTMLTextAreaElement) {
  return [el.selectionStart, el.selectionEnd];
}

describe('select on focus', () => {
  beforeAll(() => installSelectOnFocus());
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    (document.activeElement as HTMLElement | null)?.blur();
    document.body.innerHTML = '';
  });

  it.each(['text', 'tel', 'url', 'search'])('selects the whole value of a %s field on tap', type => {
    const el = field(`<input type="${type}" value="Brooklyn Bowl">`);
    tap(el);
    expect(selected(el)).toEqual([0, 'Brooklyn Bowl'.length]);
  });

  it.each([
    ['number', '1250'],
    ['email', 'booking@example.com'],
  ])('selects a %s field (select() is the only selection API there)', (type, value) => {
    const el = field(`<input type="${type}" value="${value}">`);
    const spy = vi.spyOn(el, 'select');
    tap(el);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('keeps the caret where the user put it in an empty field', () => {
    const el = field('<input type="text" value="">');
    const spy = vi.spyOn(el, 'select');
    tap(el);
    expect(spy).not.toHaveBeenCalled();
  });

  it('cancels the mouseup that would drop the selection to a caret', () => {
    const el = field('<input type="text" value="Asbury Park">');
    el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    el.focus();
    const up = new MouseEvent('mouseup', { bubbles: true, cancelable: true });
    el.dispatchEvent(up);
    expect(up.defaultPrevented).toBe(true);
    vi.runAllTimers();
    // A second click inside the focused field places the caret normally.
    const second = new MouseEvent('mouseup', { bubbles: true, cancelable: true });
    el.dispatchEvent(second);
    expect(second.defaultPrevented).toBe(false);
  });

  it('leaves programmatic focus alone (a field refocused by code keeps its caret)', () => {
    const el = field('<input type="text" value="Hoboken">');
    const spy = vi.spyOn(el, 'select');
    el.focus();
    vi.runAllTimers();
    expect(spy).not.toHaveBeenCalled();
  });

  it('never selects passwords, textareas or read-only fields', () => {
    for (const html of [
      '<input type="password" value="secret123">',
      '<textarea>Verse 1 lyrics</textarea>',
      '<input type="text" readonly value="Locked">',
      '<input type="checkbox" value="on">',
    ]) {
      const el = field(html);
      const spy = vi.spyOn(el, 'select');
      tap(el);
      expect(spy, html).not.toHaveBeenCalled();
    }
  });

  it('honours the opt-out on the field or any ancestor', () => {
    for (const html of [
      '<input type="text" data-select-on-focus="off" value="Hey band">',
      '<div data-select-on-focus="off"><input type="text" value="Hey band"></div>',
    ]) {
      const el = field(html);
      const spy = vi.spyOn(el, 'select');
      tap(el);
      expect(spy, html).not.toHaveBeenCalled();
    }
  });

  it('does not undo typing that started before the deferred select', () => {
    const el = field('<input type="text" value="Newark">');
    el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    el.focus();
    // The user typed right away: value changed, caret at the end.
    el.value = 'N';
    el.setSelectionRange(1, 1);
    vi.runAllTimers();
    expect(selected(el)).toEqual([1, 1]);
  });

  it('installs once even when called twice', () => {
    installSelectOnFocus();
    const el = field('<input type="text" value="Jersey City">');
    const spy = vi.spyOn(el, 'select');
    tap(el);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(1);
  });
});
