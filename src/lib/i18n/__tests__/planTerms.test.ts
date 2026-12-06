/**
 * Paid plans L8: the plan screen and prompts speak like the rest of the app in
 * every language. One word for "plan" (the one Settings shows), and in
 * Portuguese the same form of address (você) as every other screen.
 */
import { describe, it, expect } from 'vitest';
import { loadAllDictionaries } from '@/test/dictionaries';

const DICTIONARIES = await loadAllDictionaries();

// The screens and helpers of the plans, as text.
const PLAN_SOURCES = import.meta.glob(
  [
    '/src/app/components/plans/*.tsx',
    '/src/lib/{planText,bandleader,founding,trial,checkout,storePurchase,planLimit}.ts',
    '/src/app/views/AnalyticsView.tsx',
    '/src/app/views/BandMembersView.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>;

/** Every string literal in the first argument of a t() call (ternaries included). */
function keysOf(text: string): string[] {
  const out: string[] = [];
  for (let i = text.indexOf('t('); i !== -1; i = text.indexOf('t(', i + 2)) {
    if (/[\w.]/.test(text[i - 1] ?? ' ')) continue;
    let depth = 0;
    let j = i + 1;
    for (; j < text.length; j++) {
      if (text[j] === '(') depth++;
      else if (text[j] === ')' && --depth === 0) break;
    }
    const first = text.slice(i + 2, j).split(/,\s*\{/)[0];
    for (const m of first.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)) out.push((m[1] ?? m[2]).replace(/\\(.)/g, '$1'));
  }
  return out;
}

const PLAN_KEYS = [...new Set(Object.values(PLAN_SOURCES).flatMap(keysOf))].filter((k) => /[a-z] [a-z]/i.test(k));
const valuesIn = (locale: keyof typeof DICTIONARIES) => PLAN_KEYS.map((k) => [k, DICTIONARIES[locale]?.[k] ?? ''] as const).filter(([, v]) => v);

describe('plan strings in every language', () => {
  it('finds the plan screens', () => {
    expect(PLAN_KEYS.length).toBeGreaterThan(60);
    expect(PLAN_KEYS).toContain('See your plan');
  });

  it('the Settings row names the plan as the strings do', () => {
    expect([DICTIONARIES.de.Plan, DICTIONARIES.fr.Plan]).toEqual(['Tarif', 'Formule']);
  });

  it('de: the plan is a Tarif, never a Plan', () => {
    expect(valuesIn('de').filter(([, v]) => /\bPlan\b|-Plan\b|Plan-/.test(v)).map(([k]) => k)).toEqual([]);
  });

  it('fr: the plan is a formule, never a forfait', () => {
    expect(valuesIn('fr').filter(([, v]) => /forfait/i.test(v)).map(([k]) => k)).toEqual([]);
  });

  it('pt: você, as on every other screen', () => {
    const tu = /\b(tua|teu|tuas|teus|tens|podes|experimenta|escolhe|gere|a verificar)\b/i;
    expect(valuesIn('pt').filter(([, v]) => tu.test(v)).map(([k]) => k)).toEqual([]);
  });
});
