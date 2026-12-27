// From "Ready for Live" to the row to fix: in view and focused, also when the row is still being read.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { landOn } from '../landOn';

/** The browser's own focus, before the app counts its own: what a screen reader moves. */
const native = HTMLElement.prototype.focus;
const byHand = (el: HTMLElement) => native.call(el);

let body: HTMLElement;
let stop = () => {};
const row = () => body.querySelector<HTMLButtonElement>('[data-row]')!;
const tick = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
};
beforeEach(() => {
  vi.useFakeTimers();
  body = document.createElement('div');
  body.innerHTML = '<button data-other>Other</button><div data-editor-step="timing"><button data-row disabled>Lyrics timing</button></div>';
  document.body.append(body);
  body.querySelector<HTMLElement>('[data-editor-step]')!.scrollIntoView = vi.fn();
});
afterEach(() => {
  stop();
  body.remove();
  vi.useRealTimers();
});

describe('landOn', () => {
  it('a row that can be tapped is in view and focused', async () => {
    row().disabled = false;
    stop = landOn(() => body, 'timing');
    await tick(60);
    expect(body.querySelector<HTMLElement>('[data-editor-step]')!.scrollIntoView).toHaveBeenCalled();
    expect(document.activeElement).toBe(row());
  });

  it('a row still being read gets the focus once it is there', async () => {
    stop = landOn(() => body, 'timing');
    await tick(900);
    expect(document.activeElement).not.toBe(row());
    row().disabled = false;
    await tick(0);
    expect(document.activeElement).toBe(row());
  });

  it('a step that is drawn later is waited for', async () => {
    const step = body.querySelector('[data-editor-step]')!;
    step.remove();
    stop = landOn(() => body, 'timing');
    await tick(500);
    step.querySelector('button')!.disabled = false;
    body.append(step);
    await tick(0);
    expect(document.activeElement).toBe(row());
  });

  describe('what is above the row grows after it has landed (the recording’s picture, its tempo)', () => {
    let above = 0;
    const land = async () => {
      above = 400;
      const step = body.querySelector<HTMLElement>('[data-editor-step]')!;
      // As a page: the row's place is what is above it less how far the page is scrolled.
      step.getBoundingClientRect = () => ({ top: above - body.scrollTop }) as DOMRect;
      step.scrollIntoView = () => void (body.scrollTop = above);
      row().disabled = false;
      stop = landOn(() => body, 'timing');
      await tick(100);
      expect(step.getBoundingClientRect().top).toBe(0);
      return () => step.getBoundingClientRect().top;
    };
    it('it stays in view, also when it grows more than once', async () => {
      const top = await land();
      above = 1400;
      await tick(100);
      expect(top()).toBe(0);
      above = 1600;
      await tick(100);
      expect(top()).toBe(0);
      expect(document.activeElement).toBe(row());
    });
    it('someone who has touched or scrolled the page is left where they are', async () => {
      const top = await land();
      window.dispatchEvent(new Event('pointerdown'));
      above = 1400;
      await tick(200);
      expect(top()).toBe(1000);
      stop();
      const again = await land();
      body.scrollTop = 100;
      await tick(100);
      above = 1400;
      await tick(200);
      expect(again()).toBe(1300);
    });
  });

  describe('a screen reader moves on: no tap, wheel or key', () => {
    /** The step in a column that scrolls by itself (the Duo as a laptop), the body still. */
    const column = () => {
      const step = body.querySelector<HTMLElement>('[data-editor-step]')!;
      const col = document.createElement('div');
      body.append(col);
      col.append(step);
      Object.defineProperty(col, 'scrollHeight', { value: 4000, configurable: true });
      Object.defineProperty(col, 'clientHeight', { value: 500, configurable: true });
      const page = { above: 400 };
      step.getBoundingClientRect = () => ({ top: page.above - col.scrollTop }) as DOMRect;
      step.scrollIntoView = vi.fn(() => void (col.scrollTop = page.above));
      return { step, col, page, top: () => step.getBoundingClientRect().top };
    };
    it('focus on something else, while the row is still off', async () => {
      stop = landOn(() => body, 'timing');
      await tick(100);
      const other = body.querySelector<HTMLButtonElement>('[data-other]')!;
      byHand(other);
      row().disabled = false;
      await tick(100);
      expect(document.activeElement).toBe(other);
    });
    it('and once it has landed: it is not taken back', async () => {
      row().disabled = false;
      stop = landOn(() => body, 'timing');
      await tick(100);
      const other = body.querySelector<HTMLButtonElement>('[data-other]')!;
      byHand(other);
      await tick(500);
      expect(document.activeElement).toBe(other);
    });
    it('focus in the step itself, or as the editor opens, is not going on', async () => {
      stop = landOn(() => body, 'timing');
      body.querySelector<HTMLButtonElement>('[data-other]')!.focus();
      await tick(100);
      row().disabled = false;
      await tick(0);
      expect(document.activeElement).toBe(row());
    });
    it('a scroll while the row is still off is not pulled back', async () => {
      const { col, top } = column();
      stop = landOn(() => body, 'timing');
      await tick(100);
      expect(top()).toBe(0);
      col.scrollTop = 1500;
      body.append(document.createElement('p')); // something else is read
      await tick(100);
      expect(col.scrollTop).toBe(1500);
      row().disabled = false;
      await tick(100);
      expect(col.scrollTop).toBe(1500);
      expect(document.activeElement).not.toBe(row());
    });
    it('a column scrolled after it has landed stays where it was left', async () => {
      const { col, page, top } = column();
      row().disabled = false;
      stop = landOn(() => body, 'timing');
      await tick(100);
      page.above = 1400;
      await tick(100);
      expect(top()).toBe(0);
      col.scrollTop = 200;
      await tick(200);
      expect(col.scrollTop).toBe(200);
    });
    it('a page that got shorter is brought back, not left', async () => {
      const { col, page, top } = column();
      stop = landOn(() => body, 'timing');
      await tick(100);
      col.scrollTop = 300;
      Object.defineProperty(col, 'clientHeight', { value: 3700 });
      page.above = 280;
      body.append(document.createElement('p'));
      await tick(0);
      expect(top()).toBe(0);
    });
    it('a page that grew above the row, its scroll moved along by the browser (a phone on its side), is not a scroll', async () => {
      const { col, page, top } = column();
      stop = landOn(() => body, 'timing');
      await tick(100);
      expect(top()).toBe(0);
      col.scrollTop = 563;
      page.above = 522;
      Object.defineProperty(col, 'scrollHeight', { value: 4122, configurable: true });
      row().disabled = false;
      await tick(100);
      expect(top()).toBe(0);
      expect(document.activeElement).toBe(row());
    });
    it('a page shorter by a hair and then longer, between two looks (a tablet), is not a scroll', async () => {
      const { col, page, top } = column();
      stop = landOn(() => body, 'timing');
      await tick(100);
      col.scrollTop = 397;
      page.above = 525;
      row().disabled = false;
      await tick(100);
      expect(top()).toBe(0);
      expect(document.activeElement).toBe(row());
    });
  });

  it('the keyboard put away by hand stays away: the field doesn’t take the focus again', async () => {
    row().outerHTML = '<textarea data-row></textarea>';
    stop = landOn(() => body, 'timing');
    await tick(100);
    expect(document.activeElement).toBe(row());
    row().blur();
    await tick(500);
    expect(document.activeElement).toBe(document.body);
  });

  // From "Ready for Live": its sheet closes, the editor opens, and on a slow device both move the focus late.
  describe('the app moves the focus itself', () => {
    const other = () => body.querySelector<HTMLButtonElement>('[data-other]')!;
    it('while the row is still off: the row gets it all the same', async () => {
      stop = landOn(() => body, 'timing');
      await tick(100);
      other().focus();
      await tick(300);
      row().disabled = false;
      await tick(100);
      expect(document.activeElement).toBe(row());
    });
    it('after the row had it: the row has it again', async () => {
      row().disabled = false;
      stop = landOn(() => body, 'timing');
      await tick(100);
      other().focus();
      await tick(100);
      expect(document.activeElement).toBe(row());
    });
    it('the row read again, off for a moment, loses it: it has it again', async () => {
      row().disabled = false;
      stop = landOn(() => body, 'timing');
      await tick(100);
      row().blur();
      row().disabled = true;
      await tick(300);
      expect(document.activeElement).not.toBe(row());
      row().disabled = false;
      await tick(100);
      expect(document.activeElement).toBe(row());
    });
    it('to a window that opened over the editor: it stays there', async () => {
      row().disabled = false;
      stop = landOn(() => body, 'timing');
      await tick(100);
      const over = document.createElement('div');
      over.innerHTML = '<button>Keep it</button>';
      document.body.append(over);
      over.querySelector('button')!.focus();
      await tick(500);
      expect(document.activeElement).toBe(over.querySelector('button'));
      over.remove();
    });
  });

  it('never takes the focus from someone who has gone on', async () => {
    stop = landOn(() => body, 'timing');
    await tick(100);
    const other = body.querySelector<HTMLButtonElement>('[data-other]')!;
    other.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    other.focus();
    row().disabled = false;
    await tick(0);
    expect(document.activeElement).toBe(other);
  });

  it('gives up after a while, and when the editor closes', async () => {
    stop = landOn(() => body, 'timing');
    await tick(10_000);
    row().disabled = false;
    await tick(0);
    expect(document.activeElement).not.toBe(row());
    row().disabled = true;
    landOn(() => body, 'timing')();
    row().disabled = false;
    await tick(100);
    expect(document.activeElement).not.toBe(row());
  });
});
