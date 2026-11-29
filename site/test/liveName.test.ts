/**
 * U2.3 on the site: the app's mode has one name, "Live", and bandwith.fun says
 * it too, in English, Italian and Spanish. No page, content file, demo,
 * manifest or dictionary entry calls it "Stage mode" / "Live mode" (or the old
 * translations, "Modalità palco", "Modo escenario"…), and the brand word
 * "Live" stays untranslated. The /features/stage/ URL is an id, not copy, and
 * keeps its slug; the stage manager and the physical stage (rider, stage plot)
 * keep their names.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import path from 'path';
import { it as IT } from '../src/i18n/dict/it';
import { es as ES } from '../src/i18n/dict/es';
import { CHANNELS } from '../src/content/features';

const SITE = path.resolve(__dirname, '..');
// Generated /it/ and /es/ stubs, build output and the tests themselves are not copy.
const SKIP = new Set(['node_modules', 'dist', 'it', 'es', 'test', 'public']);

const files = (dir: string, top = true): string[] =>
  readdirSync(dir).flatMap((name) => {
    const f = path.join(dir, name);
    if (statSync(f).isDirectory()) return top && SKIP.has(name) ? [] : files(f, false);
    return /\.(ts|html|json|md)$/.test(name) ? [f] : [];
  });

const COPY = [...files(SITE), path.join(SITE, 'public/site.webmanifest')];

const OLD_NAMES =
  /(?<![-\w])(?:stage mode|live mode|modalità (?:palco|live|stage)|modo (?:escenario|en vivo|live|palco))(?![-\w])/i;

describe('The site calls the mode Live', () => {
  it('no page, content file, demo or manifest says "Stage mode" or "Live mode"', () => {
    expect(COPY.length).toBeGreaterThan(20);
    const hits: string[] = [];
    for (const f of COPY) {
      readFileSync(f, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (/(?<![-\w])(?:stage mode|live mode)(?![-\w])/i.test(line)) hits.push(`${path.relative(SITE, f)}:${i + 1}`);
        });
    }
    expect(hits).toEqual([]);
  });

  it('no Italian or Spanish key or translation uses an old name', () => {
    const hits: string[] = [];
    for (const [lang, dict] of Object.entries({ it: IT, es: ES })) {
      for (const [key, value] of Object.entries(dict)) {
        if (OLD_NAMES.test(key) || OLD_NAMES.test(value)) hits.push(`${lang}: ${key} → ${value}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('the feature is named Live, and "Live" stays untranslated', () => {
    const stage = CHANNELS.find((c) => c.slug === 'stage')!;
    expect(stage.name).toBe('Live');
    for (const dict of [IT, ES]) {
      expect(dict['Live']).toBe('Live');
      expect(dict['CH 07 · Live']).toBe('CH 07 · Live');
      expect(dict['Live · BandWith']).toBe('Live · BandWith');
    }
  });
});
