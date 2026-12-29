/**
 * Where the invite cards sit on two panes (Dec 20 feedback 202/203/205, review
 * M3 and L2): every card carries the one class, which is raised over the gig
 * beside Home (z 90) and never over a sheet or an open chat (z 80).
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

let read: (path: string) => string;
let css = '';
beforeAll(async () => {
  const FS = 'node:fs';
  const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
  const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
  read = (path) => readFileSync(`${cwd}/${path}`, 'utf8');
  css = read('src/styles/index.css').replace(/\/\*[\s\S]*?\*\//g, '');
});

/** Is a `.bw-tab-float` card raised over the gig with `page` on screen beside it? */
const raised = (page: string) => {
  document.documentElement.setAttribute('data-bw-two-pane', '');
  document.body.innerHTML = `<div class="bw-event-detail"></div><section class="bw-tab-float"></section>${page}`;
  const rules = [...css.matchAll(/([^{}]+)\{\s*z-index:\s*91;\s*\}/g)].map((m) => m[1].trim());
  return rules.some((selector) => !!document.querySelector('.bw-tab-float')?.matches(selector));
};

afterEach(() => {
  document.documentElement.removeAttribute('data-bw-two-pane');
  document.body.innerHTML = '';
});

describe('the invite cards on two panes', () => {
  it('every card that comes by itself carries bw-tab-float', () => {
    const cards = (file: string) =>
      [...read(`src/app/components/notifications/${file}.tsx`).matchAll(/["`]([^"`]*bw-pane-float[^"`]*)["`]/g)].map((m) => m[1]);
    // InviteCard is the pending invite's and the link notice's; asked for, it is in front of everything (InviteCard.tsx).
    const all = [...cards('InviteCard'), ...cards('JoinRequestsPrompt')];
    expect(all).toHaveLength(2);
    for (const c of all) expect(c).toContain('bw-tab-float');
  });

  it('are raised over the gig', () => {
    expect(raised('')).toBe(true);
  });

  it('stay under a sheet', () => {
    expect(raised('<div class="bw-sheet" role="dialog"></div>')).toBe(false);
  });

  it('stay under an open chat', () => {
    expect(raised('<div class="bw-pane-detail bw-chat-detail"></div>')).toBe(false);
  });
});
