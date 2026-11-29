import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';
import { BookOpen, X } from '@/app/components/icons';
import { PillButton, Selector } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { AcademySheet } from '@/app/components/academy/AcademySheet';
import { useT } from '@/lib/i18n';
import type { AcademyTarget } from '@/lib/academy';
import { useSystemBack } from '@/lib/backStack';
import { useDeviceRegions } from '@/lib/deviceRegions';
import { placeTourCard } from '@/lib/guidedTour';
import { readInsets } from './GuidedTour';
import type { WhatsNewItem } from '@/lib/whatsNew';

/**
 * What's new (Part N, src/lib/whatsNew.ts): a few cards the first time an
 * existing account opens the new version. Same dark card as the guided tour,
 * centred (on the open Duo: on the second page; in Laptop pose: on the
 * Deck). Skip, X, Done or Back on the first card close it for this release:
 * `onClose` marks it seen. Each card can open its Academy guide.
 */
const CARD_W = 360;

export const WhatsNewCards: React.FC<{ items: WhatsNewItem[]; onClose: () => void }> = ({ items, onClose }) => {
  const t = useT();
  const reduce = useReducedMotion();
  const [current, setCurrent] = useState(0);
  const [academy, setAcademy] = useState<AcademyTarget | undefined>(undefined);
  const { division } = useDeviceRegions();
  const cardRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [cardH, setCardH] = useState(240);
  const [, relayout] = useState(0);
  const item = items[current];
  const isLast = current === items.length - 1;
  const visible = academy === undefined;

  const close = useCallback(() => onClose(), [onClose]);

  useSystemBack(visible, () => {
    if (current > 0) setCurrent((n) => n - 1);
    else close();
    return true;
  });

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el || !visible) return;
    const measure = () => setCardH(Math.ceil(el.scrollHeight));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el.firstElementChild ?? el);
    return () => ro.disconnect();
  }, [current, visible]);

  // Postures and rotation move the card's page.
  useEffect(() => {
    const again = () => relayout((n) => n + 1);
    window.addEventListener('resize', again);
    window.addEventListener('bwlayout', again);
    return () => {
      window.removeEventListener('resize', again);
      window.removeEventListener('bwlayout', again);
    };
  }, []);

  // Focus on the card's title, for keyboards and screen readers; back where it was at the end.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => {
      if (before && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (visible) titleRef.current?.focus({ preventScroll: true });
  }, [current, visible]);

  if (!item) return null;
  if (!visible) return <AcademySheet target={academy} onClose={() => setAcademy(undefined)} />;

  const place = placeTourCard({
    viewport: { w: window.innerWidth, h: window.innerHeight },
    insets: readInsets(),
    anchor: null,
    fold: division,
    card: { w: CARD_W, h: cardH },
  });

  return createPortal(
    <div data-whats-new className="fixed inset-0 z-[200]">
      {/* A light scrim: the cards come first, the app is right behind them. */}
      <button type="button" aria-hidden tabIndex={-1} className="absolute inset-0 bg-black/30 cursor-default" onClick={close} />
      <motion.div
        key={current}
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        aria-describedby="whats-new-body"
        initial={reduce ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduce ? 0 : 0.18 }}
        className={cn(
          'dark absolute overflow-y-auto overscroll-contain',
          'bg-sheet text-sheet-foreground rounded-[20px] shadow-[0_12px_32px_rgba(0,0,0,0.24)]',
        )}
        style={{ left: place.x, top: place.y, width: place.w, maxHeight: place.h }}
      >
        <div className="p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <Selector className="bg-accent text-accent-foreground">
              {items.length > 1 ? t('New · {step} of {total}', { step: current + 1, total: items.length }) : t('New')}
            </Selector>
            <button
              type="button"
              onClick={close}
              aria-label={t('Close What’s new')}
              className="-m-1 p-1 rounded-full active:scale-[var(--press-scale,0.97)] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              <span className="flex items-center justify-center w-9 h-9 rounded-full border-[1.5px] border-foreground text-foreground">
                <X className="w-4 h-4" strokeWidth={2} />
              </span>
            </button>
          </div>

          <p className="bw-label-sm text-muted-foreground">{t('What’s new in BandWith')}</p>
          <h2 id="whats-new-title" ref={titleRef} tabIndex={-1} className="bw-h3 text-foreground outline-none">
            {t(item.title)}
          </h2>
          <div id="whats-new-body" className="flex flex-col gap-2">
            {item.body && <p className="bw-body-md text-muted-foreground">{t(item.body)}</p>}
            {item.lines && (
              <ul className="flex flex-col gap-2">
                {item.lines.map((l) => (
                  <li key={l.feature} className="bw-body-md text-muted-foreground">
                    <span className="block font-semibold text-foreground">{t(l.title)}</span>
                    {t(l.text)}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {item.article && (
            <button
              type="button"
              onClick={() => setAcademy({ article: item.article! })}
              className="self-start flex items-center gap-2 min-h-[32px] bw-label-sm text-accent underline underline-offset-4 active:opacity-70"
            >
              <BookOpen className="w-4 h-4" aria-hidden />
              {item.more ? t('See all in the Academy') : t('Learn more in the Academy')}
            </button>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            {isLast ? (
              current > 0 ? (
                <PillButton variant="ghost" size="md" fullWidth={false} className="-ml-4" onClick={() => setCurrent((n) => n - 1)}>
                  {t('Back')}
                </PillButton>
              ) : (
                <span />
              )
            ) : (
              <PillButton variant="ghost" size="md" fullWidth={false} className="-ml-4" onClick={close}>
                {t('Skip')}
              </PillButton>
            )}
            <div className="flex items-center gap-2">
              {!isLast && current > 0 && (
                <PillButton variant="outline" size="md" fullWidth={false} onClick={() => setCurrent((n) => n - 1)}>
                  {t('Back')}
                </PillButton>
              )}
              <PillButton size="md" fullWidth={false} onClick={isLast ? close : () => setCurrent((n) => n + 1)}>
                {isLast ? t('Done') : t('Next')}
              </PillButton>
            </div>
          </div>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
};

export default WhatsNewCards;
