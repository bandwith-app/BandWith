// From "Ready for Live" to the row to fix: in view and focused, also when the row is still being read.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { landOn } from '../landOn';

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
