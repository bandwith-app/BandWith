/**
 * 284: after a restore or a move the "Tell …" sheet says what happened; no
 * notice may cover it (it covered the sentence on phones).
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { useNoNoticeOverTell, type RehearsalTell } from '../rehearsalTell';

const tell = (what: RehearsalTell['what']) => ({ what }) as RehearsalTell;
const run = (sheet: RehearsalTell | null, type: 'success' | 'error' | 'info') => {
  const clear = vi.fn();
  const { result } = renderHook(() => useNoNoticeOverTell(sheet, { message: 'Rehearsal date restored', type }, clear));
  return { hidden: result.current, cleared: clear.mock.calls };
};

describe('no notice over a "Tell …" sheet', () => {
  it.each(['restored', 'moved'] as const)('%s: a success notice goes', (what) => {
    expect(run(tell(what), 'success')).toEqual({ hidden: true, cleared: [[null]] });
  });

  it('an error waits behind the sheet, and is still there after it', () => {
    expect(run(tell('restored'), 'error')).toEqual({ hidden: true, cleared: [] });
  });

  it.each(['invite', 'skipped', 'poll'] as const)('%s: notices show as before (Undo stays)', (what) => {
    expect(run(tell(what), 'success')).toEqual({ hidden: false, cleared: [] });
  });

  it('no sheet: notices show', () => {
    expect(run(null, 'success')).toEqual({ hidden: false, cleared: [] });
  });
});
