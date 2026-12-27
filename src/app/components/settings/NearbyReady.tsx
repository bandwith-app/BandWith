import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, Download } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { BwSheet } from '@/app/components/bw/Screen';
import { useOnline } from '@/lib/offline/useOnline';
import { haptic } from '@/lib/haptics';
import { dateName, localDecimal, useT } from '@/lib/i18n';
import { localToday } from '@/lib/audioPrefetch';
import { parseLocalDate } from '@/lib/dates';
import { connectionNow } from '@/lib/connection';
import { linksText, packSizeMb } from '@/lib/livePack';
import { readChoice } from '@/lib/livePackConsent';
import { LIVE_PACK_CHANGED } from '@/lib/livePackStore';
import { downloadDate, missingSize, nothingMissing, readinessOf, type NearbyDate, type Readiness } from '@/lib/offline/nearbyReady';
import { SAVED_AUDIO_CHANGED } from '@/lib/savedAudioEvent';
import { deviceFullSince } from '@/lib/deviceRoom';
import { useAlive } from '@/lib/useAlive';

type T = ReturnType<typeof useT>;

const dayText = (date: string, t: T): string => {
  if (date === localToday()) return t('Today');
  const next = new Date();
  next.setDate(next.getDate() + 1);
  if (date === localToday(next)) return t('Tomorrow');
  return dateName(parseLocalDate(date), { weekday: 'short', day: 'numeric', month: 'short' });
};

const stateText = (r: Readiness, t: T): string => [stateOnly(r, t), linksText(r.links, t)].filter(Boolean).join('. ');

const stateOnly = (r: Readiness, t: T): string => {
  switch (r.state) {
    case 'ready':
      return t('Ready with no signal');
    case 'ready_songs':
      return t('Songs and scores ready. Your own files open only online here');
    case 'songs':
      return t('Songs not downloaded yet');
    case 'files':
      return t('Some files are missing');
    case 'recordings':
      return r.missing.length === 1 ? t('1 recording missing') : t('{n} recordings missing', { n: r.missing.length });
    case 'no_setlist':
      return t('No setlist yet');
    case 'empty':
      return t('No songs in the setlist yet');
  }
};

/** Offline & live (offline, Dec 24, case 4): a row for each near date, ready or what it misses, and one button for all of it. */
export const NearbyReady: React.FC<{ dates: NearbyDate[]; userId?: string }> = ({ dates, userId }) => {
  const t = useT();
  const online = useOnline();
  const id = useId();
  const alive = useAlive();
  const [states, setStates] = useState<Record<string, Readiness>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<false | 'full' | 'other'>(false);
  /** "Wi-Fi only" is on, and this isn't surely Wi-Fi: how much it is, and now or later. */
  const [asking, setAsking] = useState<'cellular' | 'unknown' | null>(null);
  /** How much the button brings down, for the dates it was asked for (null: being asked). */
  const [size, setSize] = useState<{ of: string; is: Awaited<ReturnType<typeof missingSize>> } | null>(null);
  const [waits, setWaits] = useState(false);
  const key = dates.map((d) => `${d.eventId}@${d.date}@${d.setlistId ?? ''}@${d.plays ? 1 : 0}`).join('|');
  /** The dates of the last download asked here: what became of them is said, and the button goes from under the focus. */
  const [asked, setAsked] = useState<string[]>([]);
  const title = useRef<HTMLHeadingElement>(null);
  const datesRef = useRef(dates);
  datesRef.current = dates;

  const look = useCallback(async () => {
    if (!userId) return;
    const read = await Promise.all(datesRef.current.map(async (d) => [d.eventId, await readinessOf(d, userId)] as const));
    if (alive.current) setStates(Object.fromEntries(read));
  }, [userId, alive]);

  useEffect(() => {
    void look();
    const again = () => void look();
    window.addEventListener(LIVE_PACK_CHANGED, again);
    window.addEventListener(SAVED_AUDIO_CHANGED, again);
    return () => {
      window.removeEventListener(LIVE_PACK_CHANGED, again);
      window.removeEventListener(SAVED_AUDIO_CHANGED, again);
    };
  }, [look, key]);

  const left = dates.some((d) => states[d.eventId] && !nothingMissing(states[d.eventId]));
  const over = asked.length > 0 && !busy && !left;
  useEffect(() => {
    const on = document.activeElement;
    if (over && (!on || on === document.body)) title.current?.focus({ preventScroll: true });
  }, [over]);

  const missing = dates.filter((d) => states[d.eventId] && !nothingMissing(states[d.eventId]));
  const missingRef = useRef(missing);
  missingRef.current = missing;
  const weighs = missing.map((d) => `${d.eventId}@${d.setlistId ?? ''}@${states[d.eventId].state}@${states[d.eventId].missing.length}`).join('|');
  useEffect(() => {
    if (!userId || !weighs || !online || busy) return;
    let live = true;
    void missingSize(missingRef.current, userId).catch(() => ({ bytes: 0, unknown: 1 })).then((is) => live && setSize({ of: weighs, is }));
    return () => {
      live = false;
    };
  }, [weighs, userId, online, busy]);

  if (dates.length === 0) return null;
  const now = size?.of === weighs ? size.is : null;
  /** The button is the yes to all of it, on Wi-Fi too: how much it is, is said beside it. */
  const sizeText = !now
    ? t('Checking…')
    : now.unknown === 0
      ? t('About {size} MB.', { size: localDecimal(packSizeMb(now.bytes)) })
      : now.bytes > 0
        ? t('At least {size} MB: some files don’t say their size.', { size: localDecimal(packSizeMb(now.bytes)) })
        : t('These files don’t say their size.');

  const start = () => {
    if (!userId || busy) return;
    haptic.tap();
    setWaits(false);
    const on = connectionNow();
    if (on === 'wifi' || !readChoice(userId).wifiOnly) return void download();
    setAsking(on);
  };
  const wait = () => {
    setAsking(null);
    setWaits(true);
  };
  const download = async () => {
    if (!userId || busy) return;
    setAsking(null);
    setFailed(false);
    let all = true;
    const from = Date.now();
    setAsked(missing.map((d) => d.eventId));
    for (const d of missing) {
      if (!alive.current) return;
      setBusy(d.eventId);
      if (!(await downloadDate(d, userId, t('Unknown Song')))) all = false;
    }
    if (!alive.current) return;
    setBusy(null);
    setFailed(all ? false : deviceFullSince(from) ? 'full' : 'other');
    await look();
  };

  /** For a screen reader: how it goes, then how it ended (what didn't come down is said by the alert). */
  const said = dates
    .filter((d) => (busy ? d.eventId === busy : !failed && asked.includes(d.eventId) && states[d.eventId]))
    .map((d) => `${d.title}: ${busy ? t('Downloading…') : stateText(states[d.eventId], t)}`)
    .join('. ');

  return (
    <section className="bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-4" aria-label={t('Your next 7 days')}>
      <h3 ref={title} tabIndex={-1} className="bw-label-md text-foreground outline-none">{t('Your next 7 days')}</h3>
      <p role="status" className="sr-only">{said}</p>
      <ul className="flex flex-col gap-4">
        {dates.map((d) => {
          const r = states[d.eventId];
          const ready = r?.state === 'ready' || r?.state === 'ready_songs';
          return (
            <li key={d.eventId} className="flex items-start gap-3">
              {ready ? (
                <CheckCircle2 className="w-5 h-5 shrink-0 text-success mt-0.5" aria-hidden />
              ) : (
                <Download className="w-5 h-5 shrink-0 text-muted-foreground mt-0.5" aria-hidden />
              )}
              <span className="flex flex-col gap-1 min-w-0 flex-1">
                <span className="bw-body-md [overflow-wrap:anywhere]">{d.title}</span>
                <span className="bw-body-sm text-muted-foreground">
                  {dayText(d.date, t)} · {busy === d.eventId ? t('Downloading…') : r ? stateText(r, t) : t('Checking…')}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      {failed && !busy && (
        <p role="alert" className="bw-body-sm text-destructive">
          {failed === 'full' ? t('This device is full. Free up some space, then try again.') : t('Some of it couldn’t be downloaded. Try again.')}
        </p>
      )}
      {missing.length > 0 &&
        (online || busy ? (
          <div className="flex flex-col gap-2">
            <PillButton variant="dark" size="md" loading={!!busy} onClick={start} icon={<Download className="w-4 h-4" />} aria-describedby={busy ? undefined : `${id}-size`}>
              {t('Download what’s missing')}
            </PillButton>
            {!busy && (
              <p id={`${id}-size`} className="bw-body-sm text-muted-foreground text-center">
                {sizeText}
              </p>
            )}
          </div>
        ) : (
          <p className="bw-body-sm text-muted-foreground">{t('Connect to the internet to download what’s missing.')}</p>
        ))}
      {waits && !busy && missing.length > 0 && (
        <p role="status" className="bw-body-sm text-muted-foreground">{t('Nothing was downloaded. Come back here when you’re on Wi-Fi.')}</p>
      )}
      <BwSheet
        open={!!asking}
        onClose={wait}
        overline={t('Offline & live')}
        title={asking === 'cellular' ? t('You’re on mobile data. Download now?') : t('Wi-Fi only is on. Download now?')}
        closeLabel={t('Close')}
        zIndex={160}
        portal
        footer={
          <div className="flex flex-col gap-2">
            <PillButton spoken={t('Wait for Wi-Fi')} onClick={wait}>{t('Wait')}</PillButton>
            <PillButton variant="outline" icon={<Download className="w-4 h-4" />} onClick={() => void download()} disabled={!online}>
              {t('Download now')}
            </PillButton>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <p className="bw-label-sm text-muted-foreground">{t('Size')}</p>
            <p className="bw-body-md" aria-live="polite">
              {sizeText}
            </p>
          </div>
          {asking === 'unknown' && <p className="bw-body-sm text-muted-foreground">{t('This device can’t tell if you’re on Wi-Fi.')}</p>}
        </div>
      </BwSheet>
    </section>
  );
};
