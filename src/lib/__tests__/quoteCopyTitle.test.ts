import { describe, expect, it } from 'vitest';
import sql352 from '../../../supabase/migrations/352_change_accepted_quote.sql?raw';
import { loadAllDictionaries } from '@/test/dictionaries';
import { withoutCopy } from '@/lib/quoteCopyTitle';

describe('a copy’s title without "(copy)"', () => {
  it('in every language the app writes it, here and in 352', async () => {
    const said = ['{name} (copy)', ...Object.values(await loadAllDictionaries()).map((d) => d['{name} (copy)'])];
    const sql = (sql352.split('regexp_replace(p_title')[1] ?? '').split('\n')[0].match(/[a-zó]+/g) ?? [];
    for (const s of said) {
      expect(withoutCopy(s.replace('{name}', 'Whitfield Anniversary'))).toBe('Whitfield Anniversary');
      expect(sql).toContain(/\((.*)\)/.exec(s)![1].toLowerCase());
    }
    expect(withoutCopy('Whitfield (live)')).toBe('Whitfield (live)');
  });
});
