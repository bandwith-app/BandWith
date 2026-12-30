import React, { useState } from 'react';
import { BwSheet, PillButton } from '@/app/components/bw';
import { useT } from '@/lib/i18n';
import { openExternal } from '@/lib/nativeFiles';
import { reviewPages, type ReviewPage } from '@/lib/storeReview';

/** The stores' own names, the same in every language. */
const NAME: Record<ReviewPage['store'], string> = { ios: 'App Store', android: 'Google Play' };

/**
 * "Leave a review" on the Band page: the store's own write-a-review page. On a computer, where either
 * store may be theirs, a sheet with both.
 */
export function useLeaveReview(): { line: string; open: () => void; sheet: React.ReactNode } {
  const t = useT();
  const pages = reviewPages();
  const [choosing, setChoosing] = useState(false);
  const go = (page: ReviewPage) => {
    setChoosing(false);
    void openExternal(page.url);
  };
  return {
    // The stores' names alone: the iPhone app never shows Google's (guideline 2.3.10).
    line: pages.map((p) => NAME[p.store]).join(' · '),
    open: () => (pages.length > 1 ? setChoosing(true) : go(pages[0])),
    sheet: pages.length > 1 && (
      // Over the page open beside the Band list, as the band switcher is.
      <BwSheet open={choosing} onClose={() => setChoosing(false)} zIndex={135} tone="light" title={t('Leave a review')}>
        <div className="flex flex-col gap-2">
          {pages.map((p) => (
            <PillButton key={p.store} variant="outline" onClick={() => go(p)}>
              {NAME[p.store]}
            </PillButton>
          ))}
        </div>
      </BwSheet>
    ),
  };
}
