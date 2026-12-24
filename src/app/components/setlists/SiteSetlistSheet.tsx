/**
 * A setlist made on the website, for a person who already has an account (the
 * new ones get it in the onboarding): one sheet, "Your setlist is here".
 * "Not now" is an answer, and Songs & setlists offers it again
 * (SiteSetlistCard). Closing the sheet any other way is for now only: it comes
 * back at the next start, once.
 */
import React, { useEffect, useRef, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { ConfirmSheet } from '@/app/components/bw/Sheets';
import { PillButton, FormError } from '@/app/components/bw/Form';
import { Check, ListMusic } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { showAppToast } from '@/lib/appToast';
import { useT } from '@/lib/i18n';
import { useOnline } from '@/lib/offline/useOnline';
import {
  SITE_SETLIST_EVENT,
  SITE_SETLIST_OPEN_EVENT,
  addedSiteSetlists,
  clearSiteSetlist,
  closeSiteSetlistForNow,
  offeredSiteSetlist,
  putOffSiteSetlist,
  siteEncoreSets,
  siteSongCount,
  type WaitingSiteSetlist,
} from '@/lib/siteSetlist';
import {
  applySiteSetlist,
  findAddedSiteSetlist,
  previewSiteSetlist,
  siteSetlistName,
  siteUndoAlone,
  undoSiteSetlist,
  type AddedFound,
  type SiteApplyResult,
  type SitePreview,
  type SiteUndone,
} from '@/lib/services/siteSetlistApply';

/** The list waiting on this device for this account, as it is now. */
function useWaitingSiteSetlist(userId: string): WaitingSiteSetlist | null {
  const [, setChanges] = useState(0);
  useEffect(() => {
    const read = () => setChanges((n) => n + 1);
    read();
    window.addEventListener(SITE_SETLIST_EVENT, read);
    return () => window.removeEventListener(SITE_SETLIST_EVENT, read);
  }, []);
  return offeredSiteSetlist(userId);
}

/** Closed in this run of the app: not opened by itself again until the next one. */
const closedNow = new Set<string>();

/** Past this, a band's name is written above and the button says "this band". */
const LONG_NAME = 22;

type Translate = ReturnType<typeof useT>;
const songsLabel = (t: Translate, count: number) => (count === 1 ? t('{count} song', { count }) : t('{count} songs', { count }));

/** Songs & setlists: the calm way back to a list put off. */
export const SiteSetlistCard: React.FC<{ userId: string; bandId: string | null }> = ({ userId, bandId }) => {
  const t = useT();
  const entry = useWaitingSiteSetlist(userId);
  const [removing, setRemoving] = useState(false);
  if (!entry) return null;
  const count = siteSongCount(entry.list, bandId ? entry.progress[bandId]?.include : undefined);
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3 rounded-[16px] bg-card min-w-0" data-testid="site-setlist-card">
      <ListMusic className="w-5 h-5 shrink-0" aria-hidden />
      <div className="flex-1 min-w-[10rem] flex flex-col gap-0.5">
        <p className="bw-body-lg font-medium [overflow-wrap:anywhere]">{siteSetlistName(entry.list)}</p>
        <p className="bw-body-sm text-muted-foreground">
          {t('Setlist from the website')} · {songsLabel(t, count)}
        </p>
      </div>
      <div className="flex gap-2 ml-auto">
        <PillButton size="sm" variant="ghost" fullWidth={false} className="min-h-11" onClick={() => setRemoving(true)}>
          {t('Remove')}
        </PillButton>
        <PillButton size="sm" variant="outline" fullWidth={false} className="min-h-11" onClick={() => window.dispatchEvent(new Event(SITE_SETLIST_OPEN_EVENT))}>
          {t('Add')}
        </PillButton>
      </div>
      <ConfirmSheet
        open={removing}
        title={t('Remove this setlist?')}
        body={t('It’s only kept on this device. Your songs and setlists don’t change.')}
        confirmLabel={t('Remove')}
        onConfirm={() => clearSiteSetlist(entry.id)}
        onCancel={() => setRemoving(false)}
      />
    </div>
  );
};

export interface SiteSetlistSheetProps {
  userId: string;
  bands: { id: string; name: string; user_role?: string | null }[];
  currentBandId: string | null;
  /** Something else comes first (an invite). */
  hidden: boolean;
  onCreateBand: () => void;
  onOpenSetlist: (bandId: string, setlistId: string) => void;
}

type Done = Extract<SiteApplyResult, { ok: true }>;

export const SiteSetlistSheet: React.FC<SiteSetlistSheetProps> = ({ userId, bands, currentBandId, hidden, onCreateBand, onOpenSetlist }) => {
  const t = useT();
  const entry = useWaitingSiteSetlist(userId);
  const online = useOnline();
  const admin = bands.filter((b) => b.user_role === 'admin');
  const [asked, setAsked] = useState(false);
  const [creating, setCreating] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [undone, setUndone] = useState<SiteUndone | null>(null);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [restore, setRestore] = useState(false);
  const [preview, setPreview] = useState<(SitePreview & { of: string }) | null>(null);
  const [added, setAdded] = useState<{ of: string; found: AddedFound | null; added: string[]; error?: Error } | null>(null);
  const [again, setAgain] = useState(0);
  /** "Add to another band": the bands that have this list already, left out of the choice. */
  const [another, setAnother] = useState<string[] | null>(null);
  const [alone, setAlone] = useState<{ of: string; yes: boolean } | null>(null);
  const choices = useRef<(HTMLButtonElement | null)[]>([]);

  // With no signal it can't be added: it doesn't open by itself, over a gig maybe. Open already, it stays.
  const [startedOnline] = useState(online);
  const auto = startedOnline && !!entry && !entry.later.includes(userId) && !closedNow.has(entry.id);

  // The same link as a setlist already added to one of these bands.
  const memberIds = bands.map((b) => b.id);
  const before = entry ? addedSiteSetlists(entry.hash).filter((r) => memberIds.includes(r.b)) : [];
  const addedOf = `${entry?.id}:${before.map((r) => r.s).join()}:${again}`;
  const check = added?.of === addedOf ? added : null;
  const already = !done && !undone && !another ? (check?.found ?? null) : null;
  const checking = !done && !undone && !another && before.length > 0 && !(check && !check.error);
  const others = already ? admin.filter((b) => !check!.added.includes(b.id)) : [];
  const choosable = another ? admin.filter((b) => !another.includes(b.id)) : admin;
  const bandId = [picked, currentBandId].find((id) => id && choosable.some((b) => b.id === id)) ?? choosable[0]?.id ?? null;
  const band = choosable.find((b) => b.id === bandId);
  const open = !hidden && (!!done || !!undone || (!!entry && (asked || auto) && !(creating && !band)));

  const of = `${entry?.id}:${bandId}:${again}`;
  const counts = preview?.of === of ? preview : null;

  useEffect(() => {
    const ask = () => {
      setCreating(false);
      setError(null);
      setAsked(true);
    };
    window.addEventListener(SITE_SETLIST_OPEN_EVENT, ask);
    return () => window.removeEventListener(SITE_SETLIST_OPEN_EVENT, ask);
  }, []);

  useEffect(() => {
    if (!open || !online || !entry || done || undone || !before.length) return;
    let alive = true;
    void findAddedSiteSetlist(entry, memberIds).then((r) => {
      if (alive) setAdded({ ...r, of: addedOf });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per list and try
  }, [open, online, addedOf]);

  useEffect(() => {
    if (!open || !online || !entry || !bandId || done || undone) return;
    let alive = true;
    void previewSiteSetlist(bandId, entry).then((p) => {
      if (alive) setPreview({ ...p, of });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per list, band and try
  }, [open, online, of, done, undone]);

  const reset = () => {
    setDone(null);
    setUndone(null);
    setAsked(false);
    setError(null);
    setRestore(false);
    setAnother(null);
  };

  /** The restore tick is for the band it was given for. */
  const choose = (id: string) => {
    setError(null);
    setRestore(false);
    setPicked(id);
  };

  // What Undo will do, known before it is offered.
  const doneOf = done ? `${done.bandId}:${done.setlistId}` : '';
  useEffect(() => {
    if (!online || !done?.createdIds.length) return;
    let alive = true;
    void siteUndoAlone(done.bandId).then((yes) => {
      if (alive) setAlone({ of: doneOf, yes });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per save
  }, [doneOf, online]);
  const aloneNow = alone?.of === doneOf ? alone.yes : null;
  const undoRemoves = !done
    ? ''
    : !done.createdIds.length
      ? t('Undo removes the setlist.')
      : aloneNow === null
        ? ''
        : aloneNow
          ? t('Undo removes the setlist and the new songs you haven’t used since.')
          : t('Undo removes only the setlist. The new songs stay in the repertoire.');
  const undoSays = undoRemoves && done?.restoredIds.length ? `${undoRemoves} ${t('Restored songs go back to the archive.')}` : undoRemoves;

  /** The X, a tap outside, Back: for now, not an answer. The list is never thrown away here. */
  const close = () => {
    if (working.current) return;
    if (entry && !done && !undone) {
      closedNow.add(entry.id);
      if (!asked) closeSiteSetlistForNow(userId);
    }
    reset();
  };

  const notNow = () => {
    if (working.current) return;
    putOffSiteSetlist(userId);
    reset();
  };

  const add = async () => {
    if (!bandId || working.current) return;
    working.current = true;
    setBusy(true);
    setError(null);
    const result = await applySiteSetlist(bandId, restore ? { restore } : {});
    working.current = false;
    setBusy(false);
    if (result.ok) {
      setDone(result);
      return;
    }
    const restored = !result.restored
      ? ''
      : result.restored === 1
        ? t('1 archived song is back in the repertoire')
        : t('{count} archived songs are back in the repertoire', { count: result.restored });
    setError(
      [result.emptyLeft
        ? result.songsAdded
          ? t('Your songs were added and an empty setlist “{name}” was left. Try again to fill it.', { name: result.emptyLeft })
          : t('An empty setlist “{name}” was left. Try again to fill it.', { name: result.emptyLeft })
        : result.songsAdded
          ? t('Your new songs were added, but the setlist wasn’t saved. Try again.')
          : result.offline
            ? t('No connection. Nothing was added.')
            : t('We couldn’t add your setlist. Try again.'),
        restored && `${restored}.`].filter(Boolean).join(' '),
    );
  };

  const undo = async () => {
    if (!done || working.current) return;
    working.current = true;
    setBusy(true);
    setError(null);
    const out = await undoSiteSetlist(done, userId, { keepSongs: !!done.createdIds.length && !aloneNow });
    working.current = false;
    setBusy(false);
    if (out.error) {
      setError(
        out.untouched
          ? t('We couldn’t check what’s in use, so nothing was removed. Try again.')
          : t('We couldn’t undo it all. Try again.'),
      );
      return;
    }
    // Put off, not asked about again by itself.
    if (entry) closedNow.add(entry.id);
    if (!out.keptSetlist && !out.keptSongs && !out.songsStay) {
      reset();
      showAppToast(t('Removed. Your setlist is still waiting in Songs & setlists.'), 'info');
      return;
    }
    setDone(null);
    setUndone(out);
  };

  if (!entry && !done && !undone) return null;

  const line = 'bw-body-sm text-sheet-foreground/80';
  const doneBand = done ? (bands.find((b) => b.id === done.bandId)?.name ?? '') : '';
  const named = done ? doneBand : (band?.name ?? '');
  const long = named.length > LONG_NAME;
  const progress = entry && bandId ? entry.progress[bandId] : undefined;
  const total = entry ? (counts?.total ?? siteSongCount(entry.list, progress?.include)) : 0;
  const name = done ? done.name : already ? already.name : entry ? siteSetlistName(entry.list) : '';
  const encores = entry ? siteEncoreSets(entry.list, progress?.include ? new Set(progress.include) : undefined) : [];
  const title = undone
    ? t('Partly undone')
    : done
      ? long
        ? t('Added')
        : t('Added to {band}', { band: doneBand })
      : already
        ? t('Already added')
        : t('Your setlist is here');
  const newSongs = done
    ? !done.createdIds.length
      ? t('No new songs: they were all in your repertoire')
      : done.createdIds.length === 1
        ? t('{count} new song in your repertoire', { count: 1 })
        : t('{count} new songs in your repertoire', { count: done.createdIds.length })
    : '';
  const kept = undone
    ? [
        undone.keptSetlist
          ? t('The setlist stays: it was changed, or a gig or rehearsal uses it.')
          : t('The setlist was removed.'),
        ...(undone.keptSongs
          ? [undone.keptSongs === 1 ? t('1 song kept: it’s already in use.') : t('{count} songs kept: they’re already in use.', { count: undone.keptSongs })]
          : []),
        ...(undone.songsStay ? [t('The new songs stay in the repertoire.')] : []),
      ]
    : [];
  const announce = undone ? [title, ...kept].join('. ') : done ? `${t('Added to {band}', { band: doneBand })}. ${newSongs}` : '';

  return (
    <BwSheet
      open={open}
      onClose={close}
      zIndex={170}
      overline={t('Setlist from the website')}
      title={title}
      footer={
        <div className="flex flex-col gap-2">
          {error && <FormError>{error}</FormError>}
          {done && !undone && (undoSays || !online) && (
            <p className="bw-body-sm text-sheet-foreground/80 text-center">{online ? undoSays : t('Undo needs internet: you’re offline.')}</p>
          )}
          {undone ? (
            <PillButton onClick={close}>{t('Done')}</PillButton>
          ) : done || already ? (
            <>
              <PillButton
                disabled={busy}
                onClick={() => {
                  const to = done ?? already!;
                  close();
                  onOpenSetlist(to.bandId, to.setlistId);
                }}
              >
                {t('Open setlist')}
              </PillButton>
              {done && (
                <PillButton variant="ghost" className="text-sheet-foreground" loading={busy} disabled={!undoSays || !online} onClick={() => void undo()}>
                  {t('Undo')}
                </PillButton>
              )}
              {others.length > 0 && (
                <PillButton
                  variant="ghost"
                  className="text-sheet-foreground"
                  onClick={() => {
                    setRestore(false);
                    setAnother(check!.added);
                  }}
                >
                  {t('Add to another band')}
                </PillButton>
              )}
            </>
          ) : (
            <>
              {checking ? null : band ? (
                <PillButton loading={busy} disabled={!online} onClick={() => void add()}>
                  {long ? t('Add to this band') : t('Add to {band}', { band: band.name })}
                </PillButton>
              ) : (
                <PillButton
                  onClick={() => {
                    setCreating(true);
                    onCreateBand();
                  }}
                >
                  {t('Create a band')}
                </PillButton>
              )}
              <PillButton variant="ghost" className="text-sheet-foreground" disabled={busy} onClick={notNow}>
                {t('Not now')}
              </PillButton>
            </>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Always there, so what is put in it is read out. */}
        <p role="status" className="sr-only">{announce}</p>

        {!undone && (
          <div className="flex items-center gap-3 px-4 py-3 rounded-[16px] bg-sheet-foreground/[0.08] min-w-0">
            {done || already ? <Check className="w-5 h-5 shrink-0" aria-hidden /> : <ListMusic className="w-5 h-5 shrink-0" aria-hidden />}
            <div className="flex-1 min-w-0 flex flex-col gap-0.5">
              <p className="bw-body-lg font-medium [overflow-wrap:anywhere]">{name}</p>
              {!already && <p className={line}>{done ? newSongs : songsLabel(t, total)}</p>}
              {!!done?.restoredIds.length && (
                <p className={line}>
                  {done.restoredIds.length === 1
                    ? t('1 archived song is back in the repertoire')
                    : t('{count} archived songs are back in the repertoire', { count: done.restoredIds.length })}
                </p>
              )}
            </div>
          </div>
        )}

        {kept.map((text) => (
          <p key={text} className="bw-body-md">{text}</p>
        ))}

        {done && long && <p className="bw-body-md line-clamp-3 [overflow-wrap:anywhere]">{doneBand}</p>}

        {already && (
          <p className="bw-body-md [overflow-wrap:anywhere]">
            {t('You already added this setlist to {band}.', { band: bands.find((b) => b.id === already.bandId)?.name ?? '' })}
          </p>
        )}

        {!online && !done && !undone && !already && !checking && (
          <p role="status" className="bw-body-md">{t('You’re offline. This setlist stays on this device: add it when you’re back online.')}</p>
        )}

        {!online && checking && <p role="status" className={line}>{t('Couldn’t check your repertoire.')}</p>}
        {online && checking && !check?.error && <p role="status" className={line}>{t('Checking your repertoire…')}</p>}

        {!done && !undone && !already && !checking && !band && (
          <p className="bw-body-md">{t('You need a band where you’re an admin to add it.')}</p>
        )}

        {!done && !undone && !already && !checking && band && (
          <>
            {choosable.length === 1 && long && <p className="bw-body-md line-clamp-3 [overflow-wrap:anywhere]">{band.name}</p>}
            {choosable.length > 1 && (
              <div
                role="radiogroup"
                aria-label={t('Band')}
                className="flex flex-col gap-2"
                onKeyDown={(e) => {
                  const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
                  if (!step || busy) return;
                  e.preventDefault();
                  const next = (choosable.findIndex((b) => b.id === bandId) + step + choosable.length) % choosable.length;
                  choose(choosable[next].id);
                  choices.current[next]?.focus();
                }}
              >
                {choosable.map((b, i) => (
                  <button
                    key={b.id}
                    ref={(el) => {
                      choices.current[i] = el;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={b.id === bandId}
                    tabIndex={b.id === bandId ? 0 : -1}
                    disabled={busy}
                    onClick={() => b.id !== bandId && choose(b.id)}
                    className={cn(
                      'w-full min-h-12 flex items-center gap-3 px-4 py-2 rounded-[16px] text-left border',
                      b.id === bandId ? 'border-sheet-foreground' : 'border-sheet-foreground/20',
                    )}
                  >
                    <span className="flex-1 min-w-0 bw-body-md line-clamp-2 [overflow-wrap:anywhere]">{b.name}</span>
                    {b.id === bandId && <Check className="w-5 h-5 shrink-0" aria-hidden />}
                  </button>
                ))}
              </div>
            )}

            {online && <div className="flex flex-col gap-1">
              {counts?.error ? (
                <div className="flex flex-wrap items-center gap-3">
                  <p role="alert" className={cn(line, 'flex-1 min-w-0')}>{t('Couldn’t check your repertoire.')}</p>
                  <PillButton size="sm" variant="ghost" fullWidth={false} className="min-h-11 text-sheet-foreground" onClick={() => setAgain((n) => n + 1)}>
                    {t('Try again')}
                  </PillButton>
                </div>
              ) : (
                <div role="status" className="flex flex-col gap-1">
                  {!counts ? (
                    <p className={line}>{t('Checking your repertoire…')}</p>
                  ) : (
                    <>
                      {counts.added > 0 && (
                        <p className="bw-body-md">
                          {counts.added === 1 ? t('{count} new song', { count: 1 }) : t('{count} new songs', { count: counts.added })}
                        </p>
                      )}
                      {counts.known > 0 && (
                        <p className={line}>
                          {counts.known < counts.total
                            ? t('{count} already in your repertoire', { count: counts.known })
                            : counts.total === 1
                              ? t('This song is already in your repertoire')
                              : t('All {count} songs are already in your repertoire', { count: counts.total })}
                        </p>
                      )}
                      {counts.suggested > 0 && (
                        <p className={line}>
                          {counts.suggested === 1
                            ? t('1 song is still a suggestion, to approve in Songs.')
                            : t('{count} songs are still suggestions, to approve in Songs.', { count: counts.suggested })}
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
              {!!counts?.archived && (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={restore}
                  disabled={busy}
                  onClick={() => setRestore((v) => !v)}
                  className="w-full min-h-12 flex items-center gap-3 px-4 py-2 rounded-[16px] text-left border border-sheet-foreground/20"
                >
                  <span className="w-5 h-5 shrink-0 rounded-[6px] border border-sheet-foreground flex items-center justify-center" aria-hidden>
                    {restore && <Check className="w-4 h-4" />}
                  </span>
                  <span className="flex-1 min-w-0 bw-body-md">
                    {counts.archived === 1
                      ? t('Restore 1 archived song to the repertoire')
                      : t('Restore {count} archived songs to the repertoire', { count: counts.archived })}
                  </span>
                </button>
              )}
              {!!counts?.archived && !restore && <p className={line}>{t('Left unchecked, archived songs are in the setlist and stay archived.')}</p>}
              {encores.length > 0 && (
                <p className={line}>
                  {encores.length === 1
                    ? t('The encore becomes Set {n}.', { n: encores[0] })
                    : t('The encores become sets {list}.', { list: encores.join(', ') })}
                </p>
              )}
            </div>}
          </>
        )}
        {online && check?.error && (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className={cn(line, 'flex-1 min-w-0')}>{t('Couldn’t check your repertoire.')}</p>
            <PillButton size="sm" variant="ghost" fullWidth={false} className="min-h-11 text-sheet-foreground" onClick={() => setAgain((n) => n + 1)}>
              {t('Try again')}
            </PillButton>
          </div>
        )}
      </div>
    </BwSheet>
  );
};
