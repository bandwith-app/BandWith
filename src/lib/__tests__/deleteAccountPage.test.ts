// @vitest-environment node
import { describe, expect, it } from 'vitest';

/**
 * Google Play (12-07): the store asks for a web page where people can ask to
 * delete their account without installing the app, naming the app, the steps,
 * what is deleted and what is kept for how long. Privacy and Help link to it.
 */
const NODE_FS = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (path: string, enc: 'utf8') => string };
const { process } = globalThis as unknown as { process: { cwd(): string } };
const read = (p: string) => readFileSync(`${process.cwd()}/${p}`, 'utf8');

describe('legal/delete-account.html', () => {
  const page = read('public/legal/delete-account.html');
  it('names the app, the in-app steps, a way without the app, and what is kept', () => {
    expect(page).toMatch(/<h1>Delete your BandWith account<\/h1>/);
    expect(page).toContain('Band › You &amp; settings › Privacy &amp; account');
    expect(page).toContain('mailto:ciao@bandwith.fun');
    expect(page).toMatch(/id="what-is-deleted"/);
    expect(page).toMatch(/id="what-is-kept"[\s\S]*Backups are overwritten within 30 days/);
    expect(page).not.toMatch(/iPhone|iPad|\biOS\b/);
  });
  it('is linked from Privacy (EN, IT, ES) and Help', () => {
    for (const p of ['privacy.html', 'privacy-it.html', 'privacy-es.html']) expect(read(`public/legal/${p}`)).toContain('href="delete-account.html"');
    expect(read('public/legal/help.html').match(/href="delete-account.html"/g)?.length).toBe(3);
  });
});
