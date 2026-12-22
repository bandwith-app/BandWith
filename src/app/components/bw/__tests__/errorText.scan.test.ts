import { describe, it, expect } from 'vitest';
import { DARK_ONLY_SURFACES, ERROR_SURFACES, NOT_FOR_ERRORS } from '@/test/errorSurfaces';

/**
 * 12-21 (owner feedback follow-up): the light theme's red was written on the
 * dark sheets, black in both themes, at 3.4:1. `text-destructive` now takes the
 * red of the surface it is on, so one class is right everywhere. These keep it
 * the only way to write an error, and keep every background known to the rule.
 */
const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**', '!/src/test/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const hits = (re: RegExp) =>
  Object.entries(SOURCES).flatMap(([file, text]) =>
    text.split('\n').flatMap((line, i) => (re.test(line) ? [`${file}:${i + 1} ${line.trim().slice(0, 90)}`] : [])));

describe('error text', () => {
  it('uses text-destructive: no fixed red, no fill red, no faded red', () => {
    expect(hits(/text-destructive-solid|text-destructive\/\d|(?<!bg-red-100 )\btext-(red|rose)-\d|text-\[#(C41414|E02A2A|FF8080|FF6B6B)|text-\[(color:)?var\(--(sheet-)?destructive(-solid)?\)|text-sheet-destructive/)).toEqual([]);
  });

  it('every opaque background is one the red knows, or one no error is written on', () => {
    const known = new Set<string>([...ERROR_SURFACES, ...NOT_FOR_ERRORS]);
    // Not Tailwind's own non-color utilities, and not the tints (`/10`).
    const other = /^bg-(gradient|linear|radial|conic|cover|contain|center|top|bottom|left|right|no-repeat|repeat|fixed|local|scroll|clip|origin|blend|none|zinc|red|green|blue|gray|amber|yellow|orange|emerald|slate)/;
    const found = new Set(
      Object.values(SOURCES).flatMap((text) => [...text.matchAll(/(?<=["'`\s:])bg-[a-z][a-z-]*(?=["'`\s])/g)].map((m) => m[0])),
    );
    expect([...found].filter((c) => !known.has(c) && !other.test(c))).toEqual([]);
  });

  it('a background for the dark theme only is one the red knows too', () => {
    // Outside the shadcn primitives; colors of the bar, the toast and faint veils hold no error.
    const unknown = Object.entries(SOURCES)
      .filter(([file]) => !/components\/ui\//.test(file))
      .flatMap(([file, text]) => [...text.matchAll(/dark:bg-[^\s'"`]+/g)].map((m) => `${file} ${m[0]}`))
      .filter((h) => !DARK_ONLY_SURFACES.some((d) => h.endsWith(` ${d}`)) && !/dark:bg-(\[#1[eE]1[eE]1[eE]\]|\[#1c1c1c\]\/\[0\.86\]|zinc-\d+\/?\d*|black\/\d+)$/.test(h));
    expect(unknown).toEqual([]);
  });

  it('is never the server\'s own words: they go through userMessage (188, 316)', () => {
    // Each of these prints a message its service already wrote and translated.
    const WORDED = [
      /residencyErrorText\(/, /instanceof (InviteError|UserError)/, /=== 'InviteError'/, /OFFLINE_SAVE_FAILED/,
      // contracts.ts, taskTemplates.ts and eventTasks.ts word every error (asError).
      /views\/ContractsView\.tsx/, /views\/TaskTemplatesView\.tsx/, /services\/eventTasks\.ts/, /rider\/useEventStage\.ts/,
      /err\.refused \? err\.message/, /closed \? error\.message/,
      /JoinRequestsPrompt\.tsx:\d+ onToast\?\.\(e\.message, 'info'\)/, // narrowed to InviteError on the line above
      /useGigExpenses\.ts:\d+ setError\(err \? err\.message : null\)/, // never shown
    ];
    // The screens; the services' own results are theirs to word or the screen's to replace.
    const screens = (h: string) => h.startsWith('/src/app/');
    const raw = hits(/(set\w*(Error|Err)|showAppToast|on(Show)?Toast|setSaveToast|setFlash)(\?\.)?\(.*\b(\w*[eE]rr(or)?|e)\??\.message|\b(error|message): \w*[eE]rr(or)?\??\.message|isSharesLocked\(err\) \?.*err\.message/);
    expect(raw.filter(screens).filter((h) => !WORDED.some((ok) => ok.test(h)))).toEqual([]);
  });
});
