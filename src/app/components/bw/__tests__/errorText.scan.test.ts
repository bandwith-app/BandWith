import { describe, it, expect } from 'vitest';
import { ERROR_SURFACES, NOT_FOR_ERRORS } from '@/test/errorSurfaces';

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
    expect(hits(/text-destructive-solid|text-destructive\/\d|(?<!bg-red-100 )\btext-red-\d|text-\[(color:)?var\(--(sheet-)?destructive(-solid)?\)|text-sheet-destructive/)).toEqual([]);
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

  it('is never the server\'s own words: they go through userMessage (188, 316)', () => {
    // These print messages their service already wrote and translated.
    const WORDED = /ContractsView|TaskTemplatesView|useGigExpenses|residencyErrorText|instanceof (InviteError|UserError)|=== 'InviteError'|useEventStage|eventTasks\.ts|OFFLINE_SAVE_FAILED/;
    const raw = hits(/(set\w*(Error|Err)|showAppToast|onToast|setSaveToast|setFlash)\(.*\b(e|err|error|upErr|\w+\.error)\??\.message|isSharesLocked\(err\) \?.*err\.message/);
    expect(raw.filter((h) => !WORDED.test(h))).toEqual([]);
  });
});
