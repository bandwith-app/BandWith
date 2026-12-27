/**
 * The handbook quotes app labels with their {placeholder}. In the PDF each one
 * is a word or an example number, never the braces (docs/handbook/slots.py,
 * the Academy's words in academy/content/slots.json).
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const fill = (html: string, lang: string) => execFileSync('python3', ['docs/handbook/slots.py', lang], { input: html, encoding: 'utf8', maxBuffer: 64e6 });

describe('placeholders in the handbook', () => {
  it('a label keeps its English word, the text around it has the edition\'s', () => {
    expect(fill('<b class="ui">Actions for {name}</b>, poi “Personal · {name}”, <code>{v2}</code>', 'it')).toBe(
      '<b class="ui">Actions for <span class="ph">name</span></b>, poi “Personal · <span class="ph">nome</span>”, <code>{v2}</code>',
    );
  });

  it.each(['en', 'it'])('no braces are left in the %s edition', (lang) => {
    for (const f of readdirSync(`docs/handbook/${lang}`).filter((x) => x.endsWith('.html'))) {
      const read = fill(readFileSync(`docs/handbook/${lang}/${f}`, 'utf8'), lang).replace(/<code\b.*?<\/code>/gs, '');
      expect(read.match(/\{[^}]*\}/g) ?? [], `${lang}/${f}`).toEqual([]);
    }
  });
  it('the PDF is built from the filled chapters', () => expect(readFileSync('docs/handbook/build.py', 'utf8')).toMatch(/process\(slots\.fill\(/));
});
