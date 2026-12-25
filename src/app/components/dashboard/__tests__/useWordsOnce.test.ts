import { describe, it, expect, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useWordsOnce } from '../useWordsOnce';
import stageMode from '../StageMode.tsx?raw';

afterEach(cleanup);

describe('“Open the words” in Live', () => {
  it('lasts for this song only, and not when coming back to it', () => {
    const { result, rerender } = renderHook(({ n }) => useWordsOnce(n), { initialProps: { n: 2 } });
    expect(result.current.words).toBe(false);
    act(() => result.current.open());
    expect(result.current.words).toBe(true);
    rerender({ n: 3 });
    expect(result.current.words).toBe(false);
    rerender({ n: 2 });
    expect(result.current.words).toBe(false);
  });

  it('does not write the saved view or Big chords', () => {
    const open = stageMode.slice(stageMode.indexOf('const openWords ='), stageMode.indexOf('return (', stageMode.indexOf('const openWords =')));
    expect(open).toContain('wordsOnce.open');
    expect(open).not.toMatch(/setSongView|setBigChords|setSavedView|setSavedBig/);
  });
});
