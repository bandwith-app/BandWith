/**
 * Release 12-18: with the new Live (switch live-v2 on, StageCountIn's `v2`),
 * a song "Played with a backing track" is counted in like any other: Play is
 * there and the track starts lined up with bar 1. The handbook (en, it) and
 * one Academy table row (6 languages) still said it gets no count-in and has
 * no Count in button.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import switches from '../academy/content/switches.json';

const read = (p: string) => readFileSync(p, 'utf8');
const files = (dir: string, ext: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(ext))
    .map((f) => `${dir}/${f}`);

const STALE: Record<string, RegExp[]> = {
  'docs/handbook/en': [/song gets no count-in/, /has no <b class="ui">Count in<\/b> button/],
  'docs/handbook/it': [/non ha count-in/, /non ha il pulsante <b class="ui">Count in<\/b>/],
  'academy/content': [/gets no count-in on stage/],
  'academy/content/i18n/it': [/non ha conteggio sul palco/],
  'academy/content/i18n/es': [/no tiene cuenta de entrada en el escenario/],
  'academy/content/i18n/fr': [/n’a pas de décompte sur scène/],
  'academy/content/i18n/de': [/auf der Bühne nicht eingezählt/],
  'academy/content/i18n/pt': [/não tem contagem no palco/],
};

describe('backing-track songs are counted in (new Live)', () => {
  it('the new Live is on, so this is the behavior everyone has', () => {
    expect(switches['live-v2']).toBe(true);
  });

  it('no guide or handbook page says otherwise', () => {
    const left: string[] = [];
    for (const [dir, res] of Object.entries(STALE))
      for (const f of files(dir, dir.startsWith('docs') ? '.html' : '.ts'))
        for (const re of res) if (re.test(read(f))) left.push(`${f}: ${re}`);
    expect(left).toEqual([]);
  });
});
