import { afterEach, describe, expect, it } from 'vitest';

/**
 * Seen in the pictures of 2.1, tablet and computer: Track opened as a column over the song editor, which has the whole
 * window, and cut the buttons under its edge. A page opened from the editor has the editor's room.
 */
const FS = 'node:fs';
const css = async (): Promise<string> => {
  const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
  const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
  return readFileSync(`${cwd}/src/styles/song-editing.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
};
/** Every rule that gives a page the window up to the menu. */
const wholeRoom = async () => [...(await css()).matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /width:\s*auto\s*!important/.test(m[2]) && /left:\s*var\(--bw-nav-left/.test(m[2])).map((m) => m[1].trim());

afterEach(() => {
  document.documentElement.removeAttribute('data-bw-wide');
  document.body.innerHTML = '';
});

describe('a page opened from the song editor', () => {
  it('has all of the editor’s room, and what was open under the editor keeps its own', async () => {
    document.documentElement.setAttribute('data-bw-wide', '');
    document.body.innerHTML = '<div id="gig" class="bw-pane-detail"></div><div id="editor" class="bw-pane-detail" data-editor-room></div><div id="track" class="bw-pane-detail"></div>';
    const rules = await wholeRoom();
    const whole = (id: string) => rules.some((r) => document.getElementById(id)!.matches(r));
    expect([whole('gig'), whole('editor'), whole('track')]).toEqual([false, true, true]);
  });
});
