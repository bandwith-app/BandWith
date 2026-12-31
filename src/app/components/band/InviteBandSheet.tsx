import React from 'react';
import { Check, Copy, Link, Loader2, Mail, RefreshCw, Send, X } from '@/app/components/icons';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { PillButton } from '@/app/components/bw/Form';
import { BwSheet, Card } from '@/app/components/bw/Screen';
import { ConfirmSheet } from '@/app/components/bw/Sheets';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { HubGroup, HubRow } from '@/app/components/band/hub/HubGroup';
import { bandLinkMessage, getBandLink, newBandLink, turnOffBandLink, type BandLink } from '@/lib/services/bandLink';
import { bandLinkUrl, InviteError } from '@/lib/services/invitations';
import { canShareText, copyText, shareText } from '@/lib/shareText';
import { dateName, useT } from '@/lib/i18n';

/** `undefined` while it is read, null on a server without links, 'failed' when it couldn't be read. */
export type BandLinkRead = BandLink | null | undefined | 'failed';

/** The band's link, read once Members opens, so the sheet opens with it. */
export function useBandLink(bandId: string | undefined, on: boolean): [BandLinkRead, (l: BandLinkRead) => void, () => Promise<BandLinkRead>] {
  const [read, setRead] = React.useState<{ band?: string; link: BandLinkRead }>({ link: undefined });
  const now = React.useRef(bandId);
  now.current = bandId;
  const load = React.useCallback(async (): Promise<BandLinkRead> => {
    if (!bandId) return undefined;
    const link: BandLinkRead = await getBandLink(bandId).catch(() => 'failed' as const);
    if (now.current === bandId) setRead({ band: bandId, link });
    return link;
  }, [bandId]);
  React.useEffect(() => {
    if (on) void load();
  }, [on, load]);
  const set = React.useCallback((link: BandLinkRead) => setRead({ band: bandId, link }), [bandId]);
  return [read.band === bandId ? read.link : undefined, set, load];
}

const day = (iso: string | null) => (iso ? dateName(new Date(iso), { day: 'numeric', month: 'long' }) : '');
/** What fits on a line of it: people read the address, not the token. */
const shortLink = (token: string) => bandLinkUrl(token).replace(/^https?:\/\//, '');

/**
 * "Invite the band" (349): one link for everyone, shared where the band already talks. Whoever taps it asks to come in and an
 * admin says yes. One person by email stays, one row below.
 */
export const InviteBandSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  bandId: string;
  bandName: string;
  /** The admin sharing it, by first name: who lets people in. */
  adminName: string | null;
  link: BandLinkRead;
  onLink: (l: BandLinkRead) => void;
  reload: () => Promise<BandLinkRead>;
  onByEmail: () => void;
}> = ({ open, onClose, bandId, bandName, adminName, link, onLink, reload, onByEmail }) => {
  const t = useT();
  const [busy, setBusy] = React.useState<'new' | 'off' | 'read' | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [said, setSaid] = React.useState<'shared' | 'copied' | 'renewed' | null>(null);
  const [asking, setAsking] = React.useState<'new' | 'off' | null>(null);
  const top = React.useRef<HTMLDivElement>(null);
  // The rows that change the link are at the bottom of the sheet: what they did is said at its top.
  React.useEffect(() => {
    if (said || error) top.current?.scrollIntoView?.({ block: 'start' });
  }, [said, error]);

  const make = React.useCallback(async (old: string | null, renewed: boolean) => {
    setBusy('new');
    setError(null);
    setSaid(null);
    try {
      onLink(await newBandLink(bandId, old));
      if (renewed) setSaid('renewed');
    } catch (e) {
      setError(e instanceof InviteError && e.code === 'network' ? t('No connection. Try again when you’re back online.') : t('We couldn’t make the link. Try again.'));
    } finally {
      setBusy(null);
      setAsking(null);
    }
  }, [bandId, onLink, t]);

  // The first time there is nothing to decide: the link is there when the sheet opens. One turned off stays off.
  const none = link !== null && typeof link === 'object' && link.state === 'none';
  const tried = React.useRef(false);
  React.useEffect(() => {
    if (!open) {
      tried.current = false;
      setError(null);
      setSaid(null);
      setAsking(null);
    } else if (none && !tried.current) {
      tried.current = true;
      void make(null, false);
    }
  }, [open, none, make]);

  const again = async () => {
    setBusy('read');
    setError(null);
    await reload();
    setBusy(null);
  };

  const turnOff = async () => {
    setBusy('off');
    setError(null);
    setSaid(null);
    try {
      onLink(await turnOffBandLink(bandId));
      setAsking(null);
    } catch {
      setAsking(null);
      setError(t('We couldn’t turn the link off. It still works. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const at = link && typeof link === 'object' ? link : null;
  const token = at?.state === 'on' ? at.token : null;
  const message = token ? bandLinkMessage(bandName, token, adminName) : '';
  const shares = canShareText();
  const send = async (how: 'share' | 'copy') => {
    if (!token) return;
    setError(null);
    const done = how === 'share' ? await shareText(t('BandWith invite'), message) : await copyText(message);
    if (done === 'failed') setError(t('Couldn’t copy the invite link. Try again.'));
    else if (done !== 'closed') setSaid(done);
  };

  const words = !at ? null : at.state === 'on' ? (shares ? t('Share') : t('Copy')) : at.state === 'none' ? null : t('New link');

  return (
    <>
      <BwSheet
        tone="light"
        open={open}
        onClose={onClose}
        overline={bandName}
        title={t('Invite the band')}
        zIndex={102}
        footer={words && (
          <BottomAction
            words={words}
            icon={at?.state === 'on' ? (shares ? <Send className="w-4 h-4 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />) : <RefreshCw className="w-4 h-4 shrink-0" />}
            loading={busy === 'new'}
            onClick={() => void (at?.state === 'on' ? send('share') : make(at?.token ?? null, false))}
          />
        )}
      >
        <div ref={top} className="flex flex-col gap-5 scroll-mt-4" data-testid="band-link">
          {/* What the last tap did, at the top: it is what the person looks for. */}
          {said && (
            <p role="status" className="flex items-center gap-3 p-4 rounded-[16px] bg-card bw-body-md">
              <Check className="w-5 h-5 shrink-0 text-success" aria-hidden />
              <span>
                {said === 'renewed'
                  ? t('New link ready. The old one no longer works.')
                  : said === 'copied'
                    ? t('Copied. Paste it in your band’s chat.')
                    : t('You get a notification when someone asks to join.')}
              </span>
            </p>
          )}

          {link === undefined || at?.state === 'none' ? (
            !error && (
              <p role="status" className="flex items-center gap-3 py-6 bw-body-lg text-muted-foreground">
                <Loader2 className="w-5 h-5 shrink-0 animate-spin" aria-hidden />
                {t('Making the band’s link…')}
              </p>
            )
          ) : link === 'failed' ? (
            <LoadFailed message={t('Couldn’t load the band’s link.')} onRetry={() => void again()} retrying={busy === 'read'} noSignal={t('No signal. The link comes back with it.')} />
          ) : at?.state === 'on' && token ? (
            <>
              {!said && <p className="bw-body-lg text-pretty">{t('One link for everyone, no emails needed. Each person asks to join and you let them in.')}</p>}
              <Card className="gap-3">
                <p className="bw-label-sm text-muted-foreground">{t('What they get')}</p>
                {/* The link has its own line below. */}
                <p className="bw-body-md whitespace-pre-line [overflow-wrap:anywhere]" data-testid="band-link-message">{message.split('\n').filter((l) => l !== bandLinkUrl(token)).join('\n')}</p>
                <p className="flex items-center gap-2 min-w-0 bw-body-sm">
                  <Link className="w-4 h-4 shrink-0" aria-hidden />
                  <span className={error ? 'min-w-0 break-all select-all' : 'truncate'} data-testid="band-link-url">{shortLink(token)}</span>
                </p>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <span className="bw-label-sm text-muted-foreground">{t('Works until {date}', { date: day(at.expiresAt) })}</span>
                  {shares && (
                    <PillButton variant="outline" size="sm" fullWidth={false} icon={said === 'copied' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} onClick={() => void send('copy')}>
                      {said === 'copied' ? t('Copied') : t('Copy')}
                    </PillButton>
                  )}
                </div>
              </Card>
            </>
          ) : at ? (
            <div className="flex flex-col gap-2 py-2">
              <h3 className="bw-h3">{at.state === 'off' ? t('The link is off') : t('The link has expired')}</h3>
              <p className="bw-body-lg text-muted-foreground">
                {at.state === 'off'
                  ? t('Nobody can ask to join with it. Make a new one when you want to invite again.')
                  : t('It stopped working on {date}. Make a new one and share it again.', { date: day(at.expiresAt) })}
              </p>
            </div>
          ) : null}

          {at?.state === 'on' && at.full && (
            <p role="status" className="bw-body-md font-medium">{t('No more people can ask with this link today. A new link starts again.')}</p>
          )}

          {error && (
            <LoadFailed message={error} onRetry={at?.state === 'none' ? () => void make(null, false) : undefined} retrying={busy === 'new'} />
          )}

          <HubGroup title={t('More')}>
            <HubRow icon={<Mail />} title={t('One person by email')} line={t('Also to add another admin')} onClick={onByEmail} />
            {at?.state === 'on' && (
              <>
                <HubRow icon={<RefreshCw />} title={t('Make a new link')} line={t('The old one stops working')} onClick={() => setAsking('new')} />
                <HubRow icon={<X />} title={t('Turn off the link')} line={t('Nobody else can ask to join with it')} onClick={() => setAsking('off')} />
              </>
            )}
          </HubGroup>
        </div>
      </BwSheet>
      <ConfirmSheet
        open={asking === 'new'}
        title={t('Make a new link?')}
        body={t('The one you already shared stops working. Who has asked to join stays on the list.')}
        confirmLabel={t('New link')}
        busy={busy === 'new'}
        onConfirm={() => void make(at?.token ?? null, true)}
        onCancel={() => busy !== 'new' && setAsking(null)}
      />
      <ConfirmSheet
        open={asking === 'off'}
        title={t('Turn off the link?')}
        body={t('Whoever opens it sees that it no longer works. Who has asked to join stays on the list.')}
        confirmLabel={t('Turn off')}
        busy={busy === 'off'}
        onConfirm={() => void turnOff()}
        onCancel={() => busy !== 'off' && setAsking(null)}
      />
    </>
  );
};
