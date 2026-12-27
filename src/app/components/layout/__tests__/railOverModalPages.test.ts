import { describe, expect, it } from 'vitest';

/**
 * On the iPhone Duo a page's Close and Back are in the side rail, outside the page, also when the page is a dialog
 * with aria-modal. A screen reader keeps to such a dialog, but not for what is drawn above it: WebKit leaves out only
 * what has a z-index no higher than the dialog's (AccessibilityObject::ignoredFromModalPresence). Seen on iOS 27.2,
 * Dec 27: the rail's Close is read, the page behind and what lies under the dialog are not. So the rail stays above
 * every modal page that gives it its buttons, or their Close can't be reached with VoiceOver.
 */
const CODE = import.meta.glob<string>(['/src/app/**/*.tsx', '!/src/app/**/__tests__/**'], { query: '?raw', import: 'default', eager: true });
const RAIL = Number(CODE['/src/app/components/layout/DuoRail.tsx'].match(/'bw-duo-rail fixed z-\[(\d+)\]/)?.[1]);
/** Opening tags with aria-modal, with the z-index in them (the highest where there is a choice). */
const modals = (code: string) => (code.match(/<[\w.]+\b(?:[^<>]|=>|<(?=\s))*aria-modal=(?:"true"|\{)(?:[^<>]|=>|<(?=\s))*>/g) ?? []).map((tag) => Math.max(0, ...[...tag.matchAll(/\bz-\[?(\d+)\]?/g)].map((m) => Number(m[1]))));

/** Above the rail elsewhere, but not while the rail is there. */
const NOT_WITH_THE_RAIL: Record<string, RegExp> = {
  '/src/app/components/academy/AcademySheet.tsx': /\$\{rail \? 'z-\[185\]' : 'z-\[200\]'\}/,
};

describe('the Duo’s rail over a page that is a dialog', () => {
  const pages = Object.entries(CODE).filter(([, code]) => /<(?:HeaderAction|NavBackButton|RailHeaderActions)\b|\buseRailAction\(|\buseRailBack\(/.test(code) && /aria-modal/.test(code));

  it('is above every one that gives it its Close or Back, so a screen reader finds them', () => {
    expect(RAIL).toBe(190);
    expect(pages.map(([path]) => path)).toEqual(expect.arrayContaining(['/src/app/components/quotes/QuoteShareModal.tsx', '/src/app/components/dashboard/StageMode.tsx', '/src/app/components/event/rider/RiderStage.tsx']));
    const over = pages.flatMap(([path, code]) => {
      if (NOT_WITH_THE_RAIL[path]?.test(code)) return [];
      return modals(code).filter((z) => z >= RAIL).map((z) => `${path} z ${z}`);
    });
    expect(over).toEqual([]);
  });

  it('sees the z-index of a page', () => {
    expect(modals(CODE['/src/app/components/quotes/QuoteShareModal.tsx'])).toContain(120);
  });
});
