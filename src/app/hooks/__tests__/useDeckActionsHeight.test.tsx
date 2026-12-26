import { describe, it, expect, vi, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import { useDeckActionsHeight, DECK_ACTIONS_VAR } from '../useDeckActionsHeight';

/**
 * Block 7 low (b): on the Deck, a field is scrolled clear of the pinned action
 * bar by `scroll-padding-bottom`, which assumed an 80px bar. With the price-list
 * notice above the buttons the bar is taller, so a field could stop under it.
 * The bar's real height now sets the room.
 */
let observed: (() => void) | null = null;
class RO {
  constructor(cb: () => void) { observed = cb; }
  observe() {}
  disconnect() { observed = null; }
}

function Bar({ h }: { h: number }) {
  const ref = useDeckActionsHeight();
  return (
    <div className="bw-fold-deck" data-testid="deck">
      <div className="bw-deck-actions">
        <div ref={(el) => { if (el) el.getBoundingClientRect = () => ({ height: h } as DOMRect); ref(el); }}>actions</div>
      </div>
    </div>
  );
}

afterEach(() => vi.unstubAllGlobals());

// The stylesheet as written (CSS imports are stubbed in the test runner).
const FS = 'node:fs';
const readCss = async (): Promise<string> => {
  const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
  const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
  return readFileSync(`${cwd}/src/styles/index.css`, 'utf8');
};

describe('the Deck keeps a field clear of the whole action bar (block 7 low b)', () => {
  it('sets the bar height plus 24px on the Deck, follows it, and clears it on unmount', () => {
    vi.stubGlobal('ResizeObserver', RO);
    // It answers in the coming frame (lib/watchSize): here, at once.
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { f(0); return 0; });
    let h = 56;
    const { getByTestId, unmount } = render(<Bar h={h} />);
    const deck = getByTestId('deck');
    expect(deck.style.getPropertyValue(DECK_ACTIONS_VAR)).toBe('80px');
    // The notice shows above the buttons: the bar grows.
    h = 140;
    (deck.querySelector('.bw-deck-actions > div') as HTMLElement).getBoundingClientRect = () => ({ height: h } as DOMRect);
    observed?.();
    expect(deck.style.getPropertyValue(DECK_ACTIONS_VAR)).toBe('164px');
    unmount();
    expect(deck.style.getPropertyValue(DECK_ACTIONS_VAR)).toBe('');
  });

  it('the scroll padding reads that height (80px when nothing measured it)', async () => {
    const css = await readCss();
    const rules = css.match(/scroll-padding-bottom: calc\([^;]*deck-actions[^;]*\);/g) ?? [];
    expect(rules.length).toBe(2);
    for (const r of rules) expect(r).toContain(`var(${DECK_ACTIONS_VAR}, 80px)`);
  });
});
