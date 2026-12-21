import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Block 6 review 5, L2: the guide names the plan's "client events" as the app does.
const read = (p: string) => readFileSync(path.resolve(__dirname, '../..', p), 'utf8');
const pages: [string, string, RegExp][] = [
  ['academy/content/i18n/es/business.ts', 'eventos con clientes disponibles', /eventos de clientes? disponibles/],
  ['academy/content/i18n/it/business.ts', 'eventi con clienti disponibili', /eventi client[ei] disponibili/],
  ['academy/content/i18n/pt/business.ts', 'eventos com clientes no plano', /eventos de clientes? no plano/],
  ['docs/handbook/it/ch-business.html', 'eventi con clienti disponibili', /eventi client[ei] disponibili/],
  ['academy/content/i18n/de/business.ts', 'es sei denn, die Band hat in diesem Monat', /außer die Band hat/],
];

describe('the contract email note, in the app’s words', () => {
  it.each(pages)('%s', (file, expected, old) => {
    const text = read(file);
    expect(text).toContain(expected);
    expect(text).not.toMatch(old);
  });
});
