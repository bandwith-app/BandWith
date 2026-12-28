/**
 * Walk 2-I: the four sign-in emails in the person's language. Supabase renders
 * them (Go templates pasted in its dashboard) from .Data.language, which the app
 * keeps on the account. Here the choice each template makes is followed by hand:
 * only that one form is used, so the test can read what each language gets.
 */
import { describe, expect, it, vi } from 'vitest';
import { signUp, supabase } from '../supabase';
import { setLocalePref } from '../i18n';

const HTML = import.meta.glob('../../../supabase/email-templates/*.html', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const SUBJECTS = Object.values(
  import.meta.glob('../../../supabase/email-templates/sign-in-subjects.txt', { query: '?raw', import: 'default', eager: true }) as Record<string, string>,
)[0];

const NAMES = ['confirm-signup', 'magic-link', 'reset-password', 'change-email'] as const;
const LANGS = ['it', 'es', 'fr', 'de', 'pt'] as const;
const PICK = '{{$l := printf "%.2s" (print .Data.language)';
const CHOICE = /\{\{if eq \$l "it"\}\}([\s\S]*?)\{\{else\}\}([\s\S]*?)\{\{end\}\}/g;

const template = (name: string) => Object.entries(HTML).find(([file]) => file.endsWith(`/${name}.html`))![1];

/** What Supabase writes for an account whose language is `lang` (none: ''). */
function rendered(source: string, lang: string): string {
  expect(source.startsWith(PICK)).toBe(true);
  return source
    .replace(/^\{\{\$l := [^}]*?-?\}\}\n?/, '')
    .replace(CHOICE, (_m, first: string, english: string) => {
      const parts = `{{if eq $l "it"}}${first}`.split(/\{\{(?:else )?if eq \$l "([a-z]{2})"\}\}/).slice(1);
      const at = parts.indexOf(lang.slice(0, 2));
      return at < 0 ? english : parts[at + 1];
    });
}

const words = (html: string) =>
  [...html.replace(/<style>[\s\S]*?<\/style>/, '').matchAll(/>([^<]+)</g)]
    .map((m) => m[1].replace(/&[a-zA-Z]+;|&#\w+;|\{\{[^}]*\}\}/g, '').trim())
    .filter((s) => /[A-Za-z]{2}/.test(s));

describe('the sign-in emails in the account’s language', () => {
  it.each(NAMES)('%s: a choice the template can make, for every sentence', (name) => {
    const source = template(name);
    const english = rendered(source, '');
    expect(english).toContain('<html lang="en"');
    for (const lang of LANGS) {
      const html = rendered(source, lang);
      expect(html, `${name} ${lang}`).not.toMatch(/\{\{(?:if|else|end|\$l)/);
      expect(html).toContain(`<html lang="${lang}"`);
      // The same page: the same tags, links and values.
      const count = (s: string, re: RegExp) => [...s.matchAll(re)].map((m) => m[0]).sort();
      expect(count(html, /<\/?[a-z][a-z0-9]*/g)).toEqual(count(english, /<\/?[a-z][a-z0-9]*/g));
      expect(new Set(count(html, /\{\{ \.\w+ \}\}/g))).toEqual(new Set(count(english, /\{\{ \.\w+ \}\}/g)));
      // Names that are the same everywhere; nothing else stays as in English.
      const left = words(html).filter((s) => words(english).includes(s) && !/^(Android|iPhone|Privacy|E-Mail|Sign in|BandWith|Date)/.test(s));
      expect(left, `${name} ${lang}`).toEqual([]);
    }
    // Another language, or a value with its region, or anything else: never an error.
    expect(rendered(source, 'nl')).toBe(english);
    expect(rendered(source, 'it-IT')).toBe(rendered(source, 'it'));
  });

  it('the subjects to paste make the same choice', () => {
    for (const name of NAMES) {
      const line = new RegExp(`^${name}\\.html\\n(.+)$`, 'm').exec(SUBJECTS)![1];
      expect(line.startsWith(PICK)).toBe(true);
      for (const lang of ['', ...LANGS]) expect(rendered(line, lang)).not.toMatch(/\{\{(?:if|else|end|\$l)/);
    }
    const confirm = /^confirm-signup\.html\n(.+)$/m.exec(SUBJECTS)![1];
    expect(rendered(confirm, '')).toBe('Your BandWith code is {{ .Token }}');
    expect(rendered(confirm, 'de')).toBe('Dein BandWith-Code ist {{ .Token }}');
  });
});

describe('sign-up keeps the app’s language on the account', () => {
  it('is in the metadata Supabase reads', async () => {
    await setLocalePref('es');
    const call = vi.spyOn(supabase.auth, 'signUp').mockResolvedValue({ data: { user: null, session: null }, error: null } as never);
    await signUp('leo@example.com', 'pw-123456', { full_name: 'Leo' });
    const args = call.mock.calls[0][0] as unknown as { options: { data: Record<string, string> } };
    call.mockRestore();
    await setLocalePref('system');
    expect(args.options.data).toMatchObject({ full_name: 'Leo', language: 'es' });
  });
});
