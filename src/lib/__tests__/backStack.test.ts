import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { backDepth, handleBackFromStack, onEscapeKey, runBack, setAppBack, useSystemBack } from '../backStack';

const escape = (init: KeyboardEventInit = {}) => new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, ...init });

describe('backStack', () => {
  let unregister: (() => void) | null = null;
  afterEach(() => {
    unregister?.();
    unregister = null;
  });

  it('asks the most recently opened layer first', () => {
    const parent = vi.fn(() => true);
    const sheet = vi.fn(() => true);
    const a = renderHook(() => useSystemBack(true, parent));
    const b = renderHook(() => useSystemBack(true, sheet));
    expect(handleBackFromStack()).toBe(true);
    expect(sheet).toHaveBeenCalledTimes(1);
    expect(parent).not.toHaveBeenCalled();
    b.unmount();
    expect(handleBackFromStack()).toBe(true);
    expect(parent).toHaveBeenCalledTimes(1);
    a.unmount();
    expect(handleBackFromStack()).toBe(false);
  });

  it('a floor still means "registered since" after a handler beneath it went away (review M2)', () => {
    const below = vi.fn(() => true);
    const below2 = vi.fn(() => true);
    const a = renderHook(() => useSystemBack(true, below));
    const b = renderHook(() => useSystemBack(true, below2));
    const floor = backDepth(); // a page opens here
    const section = vi.fn(() => true);
    const c = renderHook(() => useSystemBack(true, section));
    a.unmount(); // a handler beneath it leaves later (an exit animation)
    expect(handleBackFromStack(floor)).toBe(true);
    expect(section).toHaveBeenCalledTimes(1);
    c.unmount();
    expect(handleBackFromStack(floor)).toBe(false);
    expect(below2).not.toHaveBeenCalled();
    b.unmount();
  });

  it('registers only while active and passes a press on when the handler returns false', () => {
    const parent = vi.fn(() => true);
    const inactive = vi.fn(() => true);
    const declines = vi.fn(() => false);
    const a = renderHook(() => useSystemBack(true, parent));
    const b = renderHook(() => useSystemBack(false, inactive));
    const c = renderHook(() => useSystemBack(true, declines));
    expect(handleBackFromStack()).toBe(true);
    expect(declines).toHaveBeenCalledTimes(1);
    expect(inactive).not.toHaveBeenCalled();
    expect(parent).toHaveBeenCalledTimes(1);
    [a, b, c].forEach((h) => h.unmount());
  });

  it('runs the app chain when the app is mounted, else the stack', () => {
    const sheet = vi.fn(() => true);
    const h = renderHook(() => useSystemBack(true, sheet));
    expect(runBack('key')).toBe(true);
    expect(sheet).toHaveBeenCalledTimes(1);
    const app = vi.fn(() => false);
    unregister = setAppBack(app);
    expect(runBack('web')).toBe(false);
    expect(app).toHaveBeenCalledWith('web');
    h.unmount();
  });

  it('Escape closes the top layer once and claims the key', () => {
    const sheet = vi.fn(() => true);
    const h = renderHook(() => useSystemBack(true, sheet));
    const e = escape();
    onEscapeKey(e);
    expect(sheet).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
    h.unmount();
  });

  it('Escape leaves alone keys a field or menu already used, other keys and IME composition', () => {
    const app = vi.fn(() => true);
    unregister = setAppBack(app);
    const used = escape();
    used.preventDefault();
    onEscapeKey(used);
    onEscapeKey(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    onEscapeKey(escape({ isComposing: true }));
    // Escape typed in a text field stays with the field.
    const field = document.createElement('textarea');
    document.body.appendChild(field);
    field.dispatchEvent(escape({ bubbles: true }));
    field.remove();
    expect(app).not.toHaveBeenCalled();
  });

  it('Escape in a field: words in it, it only leaves the field, and the next one closes; empty in a sheet, it closes at once', () => {
    const app = vi.fn(() => true);
    unregister = setAppBack(app);
    // Heard once: the window has the listener too.
    const press = (el: Element) => el.dispatchEvent(escape({ bubbles: true }));
    const sheet = document.createElement('div');
    sheet.className = 'bw-sheet';
    sheet.innerHTML = '<input><input type="checkbox"><textarea></textarea>';
    const page = document.createElement('input');
    document.body.append(sheet, page);
    const [field, box, words] = sheet.children as unknown as HTMLInputElement[];
    words.value = 'Bring the spare snare';
    words.focus();
    press(words);
    expect(app).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(document.body);
    press(document.body);
    expect(app).toHaveBeenCalledTimes(1);
    field.focus();
    press(field);
    expect(app).toHaveBeenCalledTimes(2);
    press(box);
    expect(app).toHaveBeenCalledTimes(3);
    // On a page (a search, the chat's box) an empty field is only left.
    page.focus();
    press(page);
    expect(app).toHaveBeenCalledTimes(3);
    sheet.remove();
    page.remove();
  });

  it('Escape with nothing to close keeps the key unclaimed', () => {
    unregister = setAppBack(() => false);
    const e = escape();
    onEscapeKey(e);
    expect(e.defaultPrevented).toBe(false);
  });

  it('the window listener routes Escape through the chain', () => {
    const app = vi.fn(() => true);
    unregister = setAppBack(app);
    window.dispatchEvent(escape());
    expect(app).toHaveBeenCalledWith('key');
  });
});
