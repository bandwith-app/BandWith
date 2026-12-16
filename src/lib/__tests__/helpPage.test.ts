// @vitest-environment node
import { describe, expect, it } from 'vitest';

/**
 * UX audit 12-15 · A-16: the in-app help page (Settings › Help & support ›
 * Contact & FAQ) gives the address every other page gives, and the way an
 * email is confirmed today (a 6-digit code), in every language.
 */
const NODE_FS = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (path: string, enc: 'utf8') => string };
const { process } = globalThis as unknown as { process: { cwd(): string } };
const page = readFileSync(`${process.cwd()}/public/legal/help.html`, 'utf8');
const sections = page.split(/<main lang="/).slice(1).map((s) => ({ lang: s.slice(0, 2), html: s }));

describe('legal/help.html', () => {
  it('has six languages', () => {
    expect(sections.map((s) => s.lang)).toEqual(['en', 'it', 'es', 'fr', 'de', 'pt']);
  });
  for (const { lang, html } of sections) {
    it(`${lang}: writes to ciao@bandwith.fun and confirms with the 6-digit code`, () => {
      expect(html).toContain('mailto:ciao@bandwith.fun');
      expect(html).not.toMatch(/gianlucaboccia/);
      expect(html).toMatch(/6/);
      expect(html).not.toMatch(/link (in|of) the email|link dell’email|enlace del email|lien de l’email|Link in der E-Mail|link do email/);
    });
  }
});
