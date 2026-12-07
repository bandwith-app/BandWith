import React from 'react';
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
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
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
      const canvas = canvasRef.current;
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
  }, [open, format, cardKey]);

  const save = async (patch: PublicGigPatch): Promise<PublicGig | null> => {
    if (!isAdmin || !linkable) return null;
    setBusy('save');
    try {
      const next = await savePublicGig(eventId, { title, showVenue, ...patch });
      onLinkChange(next);
      return next;
    } catch {
      showAppToast(t('Couldn’t save. Try again.'), 'error');
      return null;
    } finally {
      setBusy(null);
    }
  };

  const setVenue = (on: boolean) => {
    setShowVenue(on);
    if (link) void save({ showVenue: on }).then((r) => r ?? setShowVenue(!on));
  };
  const saveTitle = () => {
    if (link && (link.title ?? '') !== title.trim()) void save({ title });
  };
  const setPublic = (on: boolean) => void save({ isPublic: on });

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
  const shortWide = useShortWide();

  return (
    <BwSheet
      open={open}
      onClose={onClose}
      closeLabel={t('Close')}
      zIndex={zIndex}
      overline={source.title}
      title={t('Share this gig')}
      footer={
        // The sheet is dark in both themes: its buttons take the dark palette too (an outline in the
        // light theme's ink was lost on it). Where the sheet is short and wide: one row, so the
        // card keeps its room.
        <div className={cn('dark flex gap-2', shortWide ? 'flex-row' : 'flex-col')}>
          <PillButton
            variant="primary"
            icon={<Share2 className="w-[18px] h-[18px]" />}
            onClick={share}
            loading={busy === 'share'}
            disabled={!loaded}
            className={shortWide ? 'h-11 flex-1' : undefined}
          >
            {t('Share')}
          </PillButton>
          {(web || (isPublic && link)) && (
            <div className={cn('flex gap-2', shortWide && 'flex-1')}>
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
      {/* Where the sheet is short and wide the card stays on the left and its settings sit beside it. */}
      <div className={cn('dark gap-5', shortWide ? 'grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-6' : 'flex flex-col')}>
        {/* Beside the settings the card stays in view while they scroll. */}
        <div className={cn('flex flex-col gap-5 min-w-0', shortWide && 'sticky top-0')}>
          <div className={cn('flex gap-2', shortWide && 'justify-center')} role="group" aria-label={t('Card format')}>
            <Selector size="md" selected={format === 'feed'} onClick={() => setFormat('feed')}>
              {t('Feed')}
            </Selector>
            <Selector size="md" selected={format === 'story'} onClick={() => setFormat('story')}>
              {t('Story')}
            </Selector>
          </div>

          <canvas
            ref={canvasRef}
            width={size.width}
            height={size.height}
            role="img"
            aria-label={t('Card preview: {title}, {when}', { title: card.title, when: card.when })}
            data-format={format}
            className="block mx-auto h-auto max-w-full rounded-[16px] border border-foreground/10 bg-[#0A0A0A]"
            style={{ width: 'auto', maxHeight: shortWide ? 'clamp(150px, 32dvh, 200px)' : 'clamp(160px, 36dvh, 400px)', aspectRatio: `${size.width} / ${size.height}` }}
          />
        </div>

        {(isAdmin || (isPublic && link)) && (
          <div className="flex flex-col gap-5 min-w-0">
            {isAdmin && (
              <div className="flex flex-col gap-4">
                <PillField
                  label={t('Public title')}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onBlur={saveTitle}
                  placeholder={source.title}
                  maxLength={PUBLIC_TITLE_MAX}
                />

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
            )}

            {isPublic && link && (
              <p className="bw-body-sm text-muted-foreground break-all" data-testid="public-gig-link">
                {publicGigShortUrl(link.code)}
              </p>
            )}
          </div>
        )}
      </div>
    </BwSheet>
  );
};

/**
 * A short, wide place for the sheet: a phone or a closed Duo on its side
 * (under 520 pt tall), or the Duo's Deck in Laptop pose (the lower half).
 */
function useShortWide(): boolean {
  const onDeck = usePosture().posture === 'tabletop';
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
  return onDeck || short;
}
