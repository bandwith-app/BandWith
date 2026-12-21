import React from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { Copy, Download, Share2 } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { Toggle } from '@/app/components/bw/Toggle';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { usePosture } from '@/lib/posture';
import { showAppToast } from '@/lib/appToast';
import { downloadBlobOnWeb, shareFile } from '@/lib/nativeFiles';
import { SHARE_CARD_SIZE, type ShareCardFormat } from '@/lib/shareCard';
import { paintShareCard, renderShareCard, shareCardFileName } from '@/lib/shareCardRender';
import {
  PUBLIC_TITLE_MAX,
  defaultShowVenue,
  publicGigFields,
  publicGigShortUrl,
  publicGigUrl,
  savePublicGig,
  type PublicGig,
  type PublicGigPatch,
  type PublicGigRead,
  type PublicGigSource,
} from '@/lib/publicGig';

export interface ShareGigSheetProps {
  open: boolean;
  onClose: () => void;
  eventId: string;
  /** events.event_type: a wedding, a private or a corporate gig starts with the venue off. */
  eventType?: string | null;
  /** The gig's public fields, and nothing else of it. */
  source: PublicGigSource;
  isAdmin: boolean;
  /** The gig's link; null while it loads. */
  read: PublicGigRead | null;
  onLinkChange: (link: PublicGig) => void;
  zIndex?: number;
}

/**
 * "Share this gig": the card as it will be posted (Feed or Story), and for
 * admins what is public about the gig: its public title, the venue, and the
 * public page behind the link. Members share what the admins made public.
 */
export const ShareGigSheet: React.FC<ShareGigSheetProps> = ({ open, onClose, eventId, eventType, source, isAdmin, read, onLinkChange, zIndex = 110 }) => {
  const t = useT();
  const link = read?.state === 'ready' ? read.link : null;
  const linkable = read?.state === 'ready';
  const [format, setFormat] = React.useState<ShareCardFormat>('feed');
  const [title, setTitle] = React.useState('');
  const [showVenue, setShowVenue] = React.useState(() => defaultShowVenue(eventType));
  const [busy, setBusy] = React.useState<null | 'save' | 'share'>(null);
  // The card is painted on whichever canvas is on screen: a new pose or a turn of the device
  // (Laptop's Display, the card beside its settings on a phone on its side) puts up a new, blank one.
  const [canvas, setCanvas] = React.useState<HTMLCanvasElement | null>(null);
  const posture = usePosture().posture;
  const [file, setFile] = React.useState<Blob | null>(null);

  // What is saved wins over the defaults, each time the sheet opens or the link arrives.
  const loaded = read !== null;
  React.useEffect(() => {
    if (!open || !loaded) return;
    setTitle(link?.title ?? '');
    setShowVenue(link ? link.showVenue : defaultShowVenue(eventType));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the sheet opens or the link is first read
  }, [open, loaded]);

  const isPublic = !!link?.isPublic;
  const fields = React.useMemo(
    () => publicGigFields(source, { title, showVenue, code: isPublic ? link?.code : null }),
    [source, title, showVenue, isPublic, link?.code],
  );
  const card = fields.card;
  const cardKey = JSON.stringify(card);

  // The preview is the card itself; the file is made ahead, so Share answers the tap at once.
  React.useEffect(() => {
    if (!open) return;
    let live = true;
    setFile(null);
    const timer = setTimeout(() => {
      if (canvas) void paintShareCard(canvas, format, card).catch(() => false);
      renderShareCard(format, card)
        .then((blob) => live && setFile(blob))
        .catch(() => undefined);
    }, 120);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cardKey stands for card
  }, [open, format, cardKey, canvas]);

  // One save after the other. Only a switch's own save holds the switches: the
  // title's save starts on the field's blur, under the finger that taps one.
  const saving = React.useRef<Promise<unknown>>(Promise.resolve());
  const save = (patch: PublicGigPatch, holdsSwitches = true): Promise<PublicGig | null> => {
    if (!isAdmin || !linkable) return Promise.resolve(null);
    if (holdsSwitches) setBusy('save');
    const run = saving.current.then(async () => {
      try {
        const next = await savePublicGig(eventId, { title, showVenue, ...patch });
        onLinkChange(next);
        return next;
      } catch {
        showAppToast(t('Couldn’t save. Try again.'), 'error');
        return null;
      } finally {
        if (holdsSwitches) setBusy(null);
      }
    });
    saving.current = run;
    return run;
  };

  // Saved with the gig even before it has a public link (Dec 20 feedback 108):
  // the row is made private, and the title is there when the sheet opens again.
  const setVenue = (on: boolean) => {
    setShowVenue(on);
    if (linkable) void save({ showVenue: on }).then((r) => r ?? setShowVenue(!on));
  };
  const titleChanged = linkable && (link?.title ?? '') !== title.trim();
  const saveTitle = () => {
    if (titleChanged) void save({ title }, false);
  };
  // Closed with the title still in the field (X, swipe, Back): it is saved too.
  const close = () => {
    if (isAdmin && titleChanged && busy !== 'save') void save({ title }, false);
    onClose();
  };
  // Public gig just turned on here: its link line comes into view, with the switch above it.
  // "Copy link" joins the buttons at that moment, and on a phone the switch went under them (12-06).
  const turnedOnRef = React.useRef(false);
  const linkLineRef = React.useRef<HTMLParagraphElement | null>(null);
  const setPublic = (on: boolean) => {
    turnedOnRef.current = on;
    void save({ isPublic: on });
  };
  const linkShown = isPublic && !!link;
  React.useEffect(() => {
    if (!linkShown || !turnedOnRef.current) return;
    turnedOnRef.current = false;
    const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    linkLineRef.current?.scrollIntoView?.({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  }, [linkShown]);

  const copy = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  };
  const copyLink = async () => {
    if (!link) return;
    const ok = await copy(publicGigUrl(link.code));
    showAppToast(ok ? t('Link copied') : t('Couldn’t copy the link. Try again.'), ok ? 'success' : 'error');
  };

  const fileName = shareCardFileName(card.title, format);
  const share = async () => {
    setBusy('share');
    try {
      // Instagram takes the image and drops the text: the link waits in the clipboard for the link sticker.
      const copied = isPublic && link ? await copy(publicGigUrl(link.code)) : false;
      const blob = file ?? (await renderShareCard(format, card));
      const result = await shareFile(blob, fileName, { title: card.title, text: fields.caption, dialogTitle: t('Share this gig') });
      if (result === 'downloaded') showAppToast(t('Image saved'), 'success');
      else if (result === 'shared' && copied) showAppToast(t('Link copied: paste it in your post, or add it to a Story with the link sticker'), 'info');
    } catch {
      showAppToast(t('Couldn’t share the card. Try again.'), 'error');
    } finally {
      setBusy(null);
    }
  };
  const download = async () => {
    try {
      downloadBlobOnWeb(file ?? (await renderShareCard(format, card)), fileName);
    } catch {
      showAppToast(t('Couldn’t share the card. Try again.'), 'error');
    }
  };

  const size = SHARE_CARD_SIZE[format];
  const web = !Capacitor.isNativePlatform();
  // Laptop pose: the card stands on the Display, its settings and buttons lie on the Deck.
  const onDeck = posture === 'tabletop';
  // A phone or a closed Duo on its side: the card on the left, its settings beside it.
  const beside = useShortWide() && !onDeck;
  const oneRow = beside || onDeck;
  const bodyRef = React.useRef<HTMLDivElement | null>(null);
  const place = useSheetPlace(bodyRef, open, `${beside}-${onDeck}`);
  const cardLabel = t('Card preview: {title}, {when}', { title: card.title, when: card.when });

  const cardCanvas = (
    <canvas
      ref={setCanvas}
      width={size.width}
      height={size.height}
      role="img"
      aria-label={cardLabel}
      data-format={format}
      className={cn(
        'block mx-auto rounded-[16px] border border-foreground/10 bg-[#0A0A0A]',
        onDeck ? 'h-full w-auto max-w-full' : 'h-auto max-w-full',
      )}
      style={{
        width: 'auto',
        // Beside its settings the card takes the height the sheet can give (less the format chips
        // under it), and no more: it is never cut.
        maxHeight: onDeck ? '100%' : beside ? (place ? `${Math.max(120, Math.min(place.room - FORMATS_UNDER, 360))}px` : 'clamp(120px, 30dvh, 200px)') : 'clamp(160px, 36dvh, 400px)',
        aspectRatio: `${size.width} / ${size.height}`,
      }}
    />
  );

  const formats = (
    <div className="flex gap-2" role="group" aria-label={t('Card format')}>
      <Selector size="md" selected={format === 'feed'} onClick={() => setFormat('feed')}>
        {t('Feed')}
      </Selector>
      <Selector size="md" selected={format === 'story'} onClick={() => setFormat('story')}>
        {t('Story')}
      </Selector>
    </div>
  );

  const titleField = isAdmin && (
    <PillField
      label={t('Public title')}
      value={title}
      onChange={(e) => setTitle(e.target.value)}
      onBlur={saveTitle}
      placeholder={source.title}
      maxLength={PUBLIC_TITLE_MAX}
    />
  );

  const switches = isAdmin && (source.venue || linkable) && (
    <div className="flex flex-col gap-4">
      {source.venue && (
        <label className="flex items-center justify-between gap-4">
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="bw-body font-medium">{t('Show venue')}</span>
            <span className="bw-body-sm text-muted-foreground">
              {showVenue ? source.venue : source.city ? t('Only the town: {city}', { city: source.city }) : t('The venue stays off the card')}
            </span>
          </span>
          <Toggle checked={showVenue} onCheckedChange={setVenue} aria-label={t('Show venue')} disabled={busy === 'save'} />
        </label>
      )}

      {linkable && (
        <label className="flex items-center justify-between gap-4">
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="bw-body font-medium">{t('Public gig')}</span>
            <span className="bw-body-sm text-muted-foreground">
              {isPublic
                ? t('Anyone with the link sees the title, the date, the start time, the place and your band’s name. Nothing else.')
                : t('Off: the card has no link and members can’t share it. On: the gig gets its own page with Add to calendar.')}
            </span>
          </span>
          <Toggle checked={isPublic} onCheckedChange={setPublic} aria-label={t('Public gig')} disabled={busy === 'save'} />
        </label>
      )}
    </div>
  );

  const linkLine = isPublic && link && (
    <p ref={linkLineRef} className="bw-body-sm text-muted-foreground break-all" data-testid="public-gig-link">
      {publicGigShortUrl(link.code)}
    </p>
  );

  return (
    <>
      <BwSheet
        open={open}
        onClose={close}
        closeLabel={t('Close')}
        zIndex={zIndex}
        overline={source.title}
        title={t('Share this gig')}
        className="bw-sheet-roomy"
        footer={
          // The sheet is dark in both themes: its buttons take the dark palette too (an outline in the
          // light theme's ink was lost on it). Where the sheet is short and wide: one row, so the
          // card and the settings keep their room.
          <div className={cn('dark flex gap-2', oneRow ? 'flex-row' : 'flex-col')}>
            <PillButton
              variant="primary"
              icon={<Share2 className="w-[18px] h-[18px]" />}
              onClick={share}
              loading={busy === 'share'}
              disabled={!loaded}
              className={oneRow ? 'h-11 flex-1' : undefined}
            >
              {t('Share')}
            </PillButton>
            {(web || (isPublic && link)) && (
              <div className={cn('flex gap-2', oneRow && 'flex-1')}>
                {web && (
                  <PillButton variant="outline" size="md" icon={<Download className="w-4 h-4" />} onClick={download} disabled={!loaded}>
                    {t('Download image')}
                  </PillButton>
                )}
                {isPublic && link && (
                  <PillButton variant="outline" size="md" icon={<Copy className="w-4 h-4" />} onClick={copyLink}>
                    {t('Copy link')}
                  </PillButton>
                )}
              </div>
            )}
          </div>
        }
      >
        {onDeck ? (
          // Laptop pose: the card is on the Display (below); the Deck holds everything else at once,
          // in two columns, with nothing to scroll for.
          <div ref={bodyRef} className="dark grid grid-cols-2 items-start gap-x-6 gap-y-4">
            <span className="sr-only">{cardLabel}</span>
            <div className="flex flex-col gap-4 min-w-0">
              {formats}
              {titleField}
              {linkLine}
            </div>
            {switches && <div className="min-w-0">{switches}</div>}
          </div>
        ) : beside ? (
          // Short and wide: the card stays on the left, whole, with its format under it, while the
          // settings have the whole right column (the switches show without scrolling).
          <div ref={bodyRef} className="dark grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-6">
            <div className="sticky top-0 flex min-w-0 flex-col items-center gap-3">
              {cardCanvas}
              {formats}
            </div>
            <div className="flex flex-col gap-4 min-w-0">
              {titleField}
              {switches}
              {linkLine}
            </div>
          </div>
        ) : (
          <div ref={bodyRef} className="dark flex flex-col gap-5">
            {formats}
            {cardCanvas}
            {(titleField || switches) && (
              <div className="flex flex-col gap-4">
                {titleField}
                {switches}
              </div>
            )}
            {linkLine}
          </div>
        )}
      </BwSheet>
      {/* Laptop pose: the card on the upright half, as large as it gets, above the sheet's own layer. */}
      {open && onDeck && typeof document !== 'undefined' &&
        createPortal(
          <div
            className="bw-share-display dark fixed inset-x-0 top-0 flex items-center justify-center bg-sheet text-sheet-foreground"
            style={{
              // Down to the Deck: the fold's band is dark too, one piece with the sheet under it.
              height: 'var(--bw-deck-top, 50dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 12px)',
              paddingBottom: 'calc(var(--bw-deck-top, 50dvh) - var(--bw-display-h, 50dvh) + 16px)',
              paddingLeft: 16,
              paddingRight: 16,
              zIndex: (place?.z ?? zIndex) - 1,
            }}
          >
            {cardCanvas}
          </div>,
          document.body,
        )}
    </>
  );
};

/**
 * A short, wide place for the sheet: a phone or a closed Duo on its side
 * (under 520 pt tall).
 */
function useShortWide(): boolean {
  const query = '(max-height: 520px) and (min-width: 600px)';
  const read = () => typeof window !== 'undefined' && !!window.matchMedia?.(query)?.matches;
  const [short, setShort] = React.useState(read);
  React.useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return;
    const on = () => setShort(m.matches);
    on();
    m.addEventListener?.('change', on);
    return () => m.removeEventListener?.('change', on);
  }, []);
  return short;
}

/** The format chips under the card, where the card stands beside its settings: a 36 pt chip and the 12 pt gap. */
const FORMATS_UNDER = 48;

const px = (v: string) => Number.parseFloat(v) || 0;

/**
 * Where the sheet's content is: `room`, the height its scrolling part can
 * reach at most (the sheet's own limit less its header and buttons, whatever
 * the content), and `z`, the sheet's layer. Read from the sheet itself, so a
 * rule that sizes it (index.css) is all there is to keep in step.
 */
function useSheetPlace(inside: React.RefObject<HTMLElement | null>, open: boolean, layout: string): { room: number; z: number } | null {
  const [place, setPlace] = React.useState<{ room: number; z: number } | null>(null);
  React.useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const scroller = inside.current?.parentElement;
      const sheet = scroller?.closest<HTMLElement>('[role="dialog"]');
      if (!scroller || !sheet) return;
      const style = getComputedStyle(sheet);
      const pad = getComputedStyle(scroller);
      const chrome = Array.from(sheet.children).reduce((h, c) => (c === scroller ? h : h + (c as HTMLElement).offsetHeight), 0);
      const limit = px(style.maxHeight) || window.innerHeight * 0.88;
      const next = { room: Math.floor(limit - chrome - px(pad.paddingTop) - px(pad.paddingBottom)), z: Number.parseInt(style.zIndex, 10) || 0 };
      setPlace((was) => (was && was.room === next.room && was.z === next.z ? was : next));
    };
    measure();
    // Once more when the sheet has settled (fonts, the header's own rule).
    const timer = window.setTimeout(measure, 300);
    window.addEventListener('resize', measure);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', measure);
    };
  }, [inside, open, layout]);
  return open ? place : null;
}
