import React, { useCallback, useEffect, useState } from 'react';
import { RowText } from '@/app/components/settings/rows';
import { Capacitor } from '@capacitor/core';
import { useFlag } from '@/lib/appFlags';
import { canTellWifi } from '@/lib/connection';
import { NearbyReady } from './NearbyReady';
import { RefusedLiveChanges } from './RefusedLiveChanges';
import { Download, Music2, Trash2, Wifi } from '@/app/components/icons';
import { PillButton, Toggle } from '@/app/components/bw';
import { cn } from '@/app/components/ui/utils';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { localDecimal, useT } from '@/lib/i18n';
import { packFileList, packSizeMb, type LivePack } from '@/lib/livePack';
import { LIVE_PACK_CHANGED, deleteAllPacks, listPacks } from '@/lib/livePackStore';
import { packFilesSize } from '@/lib/livePackFiles';
import { scoresSpace } from '@/lib/score/store';
import { LIVE_PACK_CHOICE_EVENT, readChoice, setAutomatic, setWifiOnly, type LivePackChoice } from '@/lib/livePackConsent';
import { SAVED_AUDIO_CHANGED } from '@/lib/savedAudioEvent';
import { removeAllSavedAudio, savedAudioSpace } from '@/lib/regiaAudio';
import { RejectedNotesForUser } from '@/app/components/dashboard/RehearsalNotes';
import { useAlive } from '@/lib/useAlive';
import type { NearbyDate } from '@/lib/offline/nearbyReady';

const CARD = 'bg-card text-card-foreground rounded-[24px]';
const ROW = 'p-4 flex items-center gap-3 w-full text-left';

const Tile: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span aria-hidden className="size-10 rounded-full bg-foreground/[0.08] flex items-center justify-center text-foreground shrink-0 [&>svg]:size-[18px]">
    {children}
  </span>
);

/** Bytes this device keeps for the packs: the setlists themselves plus my files. */
export async function packsSpace(packs: LivePack[]): Promise<number> {
  let bytes = 0;
  for (const p of packs) {
    try {
      bytes += new TextEncoder().encode(JSON.stringify(p)).length;
    } catch {
      /* not measurable */
    }
  }
  const files = packs.flatMap((p) => packFileList(p));
  return bytes + (await packFilesSize(files).catch(() => 0));
}

/** The song recordings saved on this device (a song's Files, a setlist), and taking them all off. */
export const SavedRecordings: React.FC<{ userId?: string }> = ({ userId }) => {
  const t = useT();
  const [kept, setKept] = useState<{ count: number; bytes: number; made?: number } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const alive = useAlive();
  useEffect(() => {
    if (!userId) return;
    const load = () => void savedAudioSpace().then((v) => alive.current && setKept(v));
    load();
    window.addEventListener(SAVED_AUDIO_CHANGED, load);
    return () => window.removeEventListener(SAVED_AUDIO_CHANGED, load);
  }, [userId, alive]);

  const deleteAll = async () => {
    setDeleting(true);
    await removeAllSavedAudio();
    if (!alive.current) return;
    setDeleting(false);
    setConfirming(false);
  };
  const size = kept ? localDecimal(packSizeMb(kept.bytes)) : '';

  return (
    <div className={cn(CARD, 'p-4 flex flex-col gap-3')}>
      <div className="flex items-center gap-3">
        <Tile>
          <Music2 />
        </Tile>
        <RowText
          title={t('Recordings')}
          hint={
            !kept
              ? undefined
              : kept.count === 0
                ? t('None yet. Save a song from its Options, under Files, or all the songs of a setlist from the setlist.')
                : kept.count === 1
                  ? t('1 recording · {size} MB', { size })
                  : t('{n} recordings · {size} MB', { n: kept.count, size })
          }
        />
      </div>
      {!!kept?.made && <p className="bw-body-sm text-muted-foreground">{t('Made from your backing tracks (another key, click): {size} MB', { size: localDecimal(packSizeMb(kept.made)) })}</p>}
      {kept && (kept.count > 0 || !!kept.made) &&
        (confirming ? (
          <div className="flex flex-col gap-2" role="group" aria-label={t('Delete all saved recordings?')}>
            <p className="bw-body-md">{t('Delete all saved recordings?')}</p>
            <p className="bw-body-sm text-muted-foreground">{t('Only from this device: they stay in the band’s songs.')}</p>
            <div className="flex flex-wrap gap-2">
              <PillButton variant="danger" size="md" fullWidth={false} onClick={() => void deleteAll()} disabled={deleting}>
                {t('Delete all')}
              </PillButton>
              <PillButton variant="ghost" size="md" fullWidth={false} onClick={() => setConfirming(false)} disabled={deleting}>
                {t('Cancel')}
              </PillButton>
            </div>
          </div>
        ) : (
          <PillButton variant="outline" size="md" fullWidth={false} onClick={() => setConfirming(true)}>
            {t('Delete recordings')}
          </PillButton>
        ))}
    </div>
  );
};

/**
 * Settings → Offline & live (plan §3.3): the answer given on the consent
 * sheet, changeable anytime. Automatic follows the account (every device);
 * Wi-Fi only and what is kept are this device's.
 */
export const OfflineLiveSection: React.FC<{ userId?: string; /** The dates of the next 7 days, to say which are ready with no signal. */ nearby?: NearbyDate[] }> = ({ userId, nearby = [] }) => {
  const t = useT();
  // Switched off (app_flags live_pack, docs/flags.md): nothing is downloaded
  // ahead, but what is on the device stays: its space and "Delete all" remain.
  const livePackOn = useFlag('live_pack');
  const [choice, setChoice] = useState<LivePackChoice>(() => readChoice(userId));
  // `scores`: the digital scores among the bytes, there also with no setlist kept.
  const [kept, setKept] = useState<{ count: number; bytes: number; scores: number } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // "Delete all" said something stayed (a setlist or a file): told, and it can be tried again.
  const [notAllGone, setNotAllGone] = useState(false);

  const alive = useAlive();
  const load = useCallback(async () => {
    if (!userId) return;
    const packs = await listPacks(userId).catch(() => [] as LivePack[]);
    const [bytes, scores] = await Promise.all([packsSpace(packs), scoresSpace(userId).catch(() => 0)]);
    if (alive.current) setKept({ count: packs.length, bytes: bytes + scores, scores });
  }, [userId]);

  useEffect(() => {
    void load();
    const onChoice = () => setChoice(readChoice(userId));
    window.addEventListener(LIVE_PACK_CHOICE_EVENT, onChoice);
    window.addEventListener(LIVE_PACK_CHANGED, load);
    return () => {
      window.removeEventListener(LIVE_PACK_CHOICE_EVENT, onChoice);
      window.removeEventListener(LIVE_PACK_CHANGED, load);
    };
  }, [userId, load]);

  const deleteAll = async () => {
    if (!userId) return;
    setDeleting(true);
    const ok = await deleteAllPacks(userId).then(
      () => true,
      () => false,
    );
    setNotAllGone(!ok);
    setDeleting(false);
    setConfirming(false);
    void load();
  };

  const space =
    kept && kept.count > 0
      ? kept.count === 1
        ? t('1 setlist · {size} MB', { size: localDecimal(packSizeMb(kept.bytes)) })
        : t('{n} setlists · {size} MB', { n: kept.count, size: localDecimal(packSizeMb(kept.bytes)) })
      : kept?.scores
        ? t('Digital scores · {size} MB', { size: localDecimal(packSizeMb(kept.scores)) })
        : t('Nothing kept on this device');
  const scoresOnly = !!kept && !kept.count && kept.scores > 0;
  const deleteTitle = scoresOnly ? t('Delete the digital scores kept on this device?') : t('Delete all offline setlists?');

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3 px-1">
        <p className="bw-body-sm text-muted-foreground flex-1 min-w-0">
          {livePackOn
            ? t('Lyrics, chords, structures and your own notes for your next gigs, on this device for when there is no signal. This download has no fees or contracts.')
            : t('Downloading setlists ahead is paused for now. What is already on this device stays readable offline until 24 hours after its gig, or until you delete it.')}
        </p>
        <AcademyHelpButton article="offline-and-live-settings" size="sm" />
      </div>
      <RefusedLiveChanges userId={userId} />
      {livePackOn && <NearbyReady dates={nearby} userId={userId} />}

      {livePackOn && (
      <div className={cn(CARD, ROW)}>
        <Tile>
          <Download />
        </Tile>
        <RowText title={t('Automatic download')} hint={t('Every setlist of your next 7 days with its files, updated by itself')} />
        <Toggle
          checked={choice.auto}
          disabled={!userId}
          onCheckedChange={(on: boolean) => userId && setAutomatic(userId, on)}
          aria-label={t('Automatic download')}
        />
      </div>
      )}

      {/* Switched off too: it still decides when kept setlists are brought up to date (the tidy-up). */}
      <div className={cn(CARD, ROW)}>
        <Tile>
          <Wifi />
        </Tile>
        <RowText
          title={t('Wi-Fi only')}
          hint={
            livePackOn
              ? Capacitor.isNativePlatform()
                ? t('Automatic downloads wait for Wi-Fi on this device')
                : t('In a browser nothing is downloaded ahead of time. When you may not be on Wi-Fi, “Download what’s missing” asks you first.')
              : canTellWifi()
                ? t('Updates to what is kept wait for Wi-Fi on this device')
                : t('This device can’t tell if you’re on Wi-Fi: updates to what is kept don’t wait for it.')
          }
        />
        <Toggle
          checked={choice.wifiOnly}
          disabled={!userId}
          onCheckedChange={(on: boolean) => userId && setWifiOnly(userId, on)}
          aria-label={t('Wi-Fi only')}
        />
      </div>

      <div className={cn(CARD, 'p-4 flex flex-col gap-3')}>
        <div className="flex items-center gap-3">
          <Tile>
            <Trash2 />
          </Tile>
          <RowText title={t('Space used')} hint={kept && !notAllGone ? space : undefined} />
        </div>
        {notAllGone && (
          <p role="alert" className="bw-body-sm text-destructive">
            {t('Some offline files could not be deleted. Try again.')}
          </p>
        )}
        {kept && (kept.count > 0 || scoresOnly || notAllGone) &&
          (confirming ? (
            <div className="flex flex-col gap-2" role="group" aria-label={deleteTitle}>
              <p className="bw-body-md">{deleteTitle}</p>
              <p className="bw-body-sm text-muted-foreground">
                {scoresOnly ? t('They download again when you open the song with signal.') : t('They download again when you open the gig with signal.')}
              </p>
              <div className="flex flex-wrap gap-2">
                <PillButton variant="danger" size="md" fullWidth={false} onClick={deleteAll} disabled={deleting}>
                  {t('Delete all')}
                </PillButton>
                <PillButton variant="ghost" size="md" fullWidth={false} onClick={() => setConfirming(false)} disabled={deleting}>
                  {t('Cancel')}
                </PillButton>
              </div>
            </div>
          ) : (
            <PillButton variant="outline" size="md" fullWidth={false} onClick={() => setConfirming(true)}>
              {t('Delete all')}
            </PillButton>
          ))}
      </div>

      <SavedRecordings userId={userId} />

      {/* Rehearsal notes the server refused, whatever rehearsal they were for (#296). */}
      <RejectedNotesForUser userId={userId} />
    </div>
  );
};

