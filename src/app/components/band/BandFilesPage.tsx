import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLeavesWithList } from '@/app/nav/useLeavesWithList';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { PillButton } from '@/app/components/bw';
import { FormError, PillField } from '@/app/components/bw/Form';
import { BwSheet, ScreenHeader } from '@/app/components/bw/Screen';
import { ConfirmSheet } from '@/app/components/bw/Sheets';
import { LoadFailed, StaleCopyNote } from '@/app/components/bw/LoadFailed';
import { useErrorInView } from '@/app/components/bw/useErrorInView';
import { SaveStatus } from '@/app/components/bw/SaveStatus';
import { FileText, Flag, Pencil, Plus, Trash2 } from '@/app/components/icons';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { dateName, useT } from '@/lib/i18n';
import { openReport, type Person } from '@/lib/moderation';
import { personName } from '@/lib/personName';
import { lastSyncedAt } from '@/lib/lastSynced';
import { RefusedError, useSaveAction } from '@/lib/saveAction';
import { useSystemBack } from '@/lib/backStack';
import { raiseAsPanesArrive } from '@/lib/raiseLayer';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useOptionalBand } from '@/lib/BandContext';
import { useOnline } from '@/lib/offline/useOnline';
import { showAppToast } from '@/lib/appToast';
import { closeBandFiles, useBandFilesPage } from '@/lib/bandFilesPage';
import { openSongResource } from '@/lib/services/songFiles';
import {
  BAND_FILE_ACCEPT,
  bandFileProblem,
  deleteBandFile,
  fileSizeLabel,
  listBandFiles,
  renameBandFile,
  uploadBandFile,
  withDeviceChanges,
  type BandFile,
} from '@/lib/services/bandFiles';
import { spot, useSpotRead } from '@/lib/spotlight';
import { EmptyState } from '@/app/components/ui/EmptyState';
import { pickerAccept } from '@/lib/filePick';

/**
 * The band's files (audit 12-15 D-20): the venue's load-in PDF, a stage plot,
 * the W-9, press photos. Every member opens them; admins add, rename and
 * delete. Subs never see this page's files (migration 255). The list stays
 * readable offline (the last one seen); opening a file needs internet. A
 * `bw-pane-detail` like To practice: full screen on a phone and the closed
 * Duo, the trailing page on the open Duo and iPad.
 */
export const BandFilesPage: React.FC = () => {
  const page = useBandFilesPage();
  useSystemBack(!!page, () => {
    closeBandFiles();
    return true;
  });
  useLeavesWithList(!!page, closeBandFiles, { ownRow: true, typed: true });
  return createPortal(<AnimatePresence>{page && <FilesScreen key="band-files" bandId={page.bandId} />}</AnimatePresence>, document.body);
};

// One screen per band and user: a list read or upload still answering for
// the band left behind lands on a screen that is gone (re-review 11).
export const FilesScreen: React.FC<{ bandId?: string | null }> = ({ bandId: forBand }) => {
  const userId = useOptionalAuth()?.user?.id ?? null;
  const selected = useOptionalBand()?.selectedBand?.id ?? null;
  const bandId = forBand ?? selected;
  return <BandFilesScreen key={`${bandId ?? ''}:${userId ?? ''}`} bandId={forBand} />;
};

const BandFilesScreen: React.FC<{ bandId?: string | null }> = ({ bandId: forBand }) => {
  const t = useT();
  const userId = useOptionalAuth()?.user?.id ?? null;
  const band = useOptionalBand();
  const bandId = forBand ?? band?.selectedBand?.id ?? null;
  const bandName = band?.bands?.find((b) => b.id === bandId)?.name ?? band?.selectedBand?.name;
  const role = band?.bands?.find((b) => b.id === bandId)?.user_role ?? (band?.selectedBand?.id === bandId ? band?.selectedBand?.user_role : undefined);
  const isAdmin = role === 'admin';
  // Who added a file, for "Also block" in its report; none once they left the band.
  const people = band?.bands?.find((b) => b.id === bandId)?.members;
  const addedBy = (f: BandFile): Person | null => {
    const m = f.uploaded_by ? people?.find((x) => x.user_id === f.uploaded_by) : undefined;
    return m ? { id: m.user_id, name: personName(m.profile, t('Member')) } : null;
  };
  const online = useOnline();
  const [files, setFiles] = useState<BandFile[]>([]);
  const [loaded, setLoaded] = useState(false);
  // The last list read failed (Dec 20 feedback 252): a list on screen is a
  // saved copy, and with none the page says it couldn't load, never "No files yet".
  const [cached, setCached] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState<BandFile | null>(null);
  const [newName, setNewName] = useState('');
  const [deleting, setDeleting] = useState<BandFile | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // Which band's list is on screen: a refresh of it that fails (going
  // offline) keeps it, as the cached list may miss files just added
  // (re-review 10); a first load or another band takes the cached list.
  const shown = useRef<string | null>(null);
  // Only the newest list read lands (re-review 13/14): an older one, or one
  // asked before a file was added, would take away what is on screen.
  const reads = useRef(0);
  // What this screen added, renamed and deleted, in order: replayed onto
  // any list answer asked before it (re-review 17/18/19).
  const changes = useRef<Array<(list: BandFile[]) => BandFile[]>>([]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const readList = useCallback(async () => {
    // A read made stale by a file added meanwhile (maybe from a screen
    // closed before) is asked again, so the screen never stays blank; the
    // third answer lands anyway. A newer read here, or this screen closing,
    // ends it (re-review 15).
    // An answer that lands gets this screen's changes made while it was
    // asked (the third may be stale and miss them).
    const since = changes.current.length;
    for (let tries = 1; bandId && alive.current; tries++) {
      const n = ++reads.current;
      const r = await listBandFiles(bandId, userId);
      if (n !== reads.current || !alive.current) return null;
      if (!r.stale || tries >= 3) {
        const later = changes.current.slice(since);
        return later.length ? { ...r, files: later.reduce((list, change) => change(list), r.files) } : r;
      }
    }
    return null;
  }, [bandId, userId]);
  const load = useCallback(async () => {
    if (!bandId) return false;
    const key = `${bandId}:${userId ?? ''}`;
    const r = await readList();
    if (!r) return false;
    if (!r.error || shown.current !== key) setFiles(r.files);
    // A failed refresh keeps the list on screen, with what this device
    // changed since (an upload from a screen closed before; re-review 23).
    else setFiles((x) => withDeviceChanges(bandId, userId, x));
    shown.current = key;
    setCached(r.error !== null);
    setLoaded(true);
    return r.error === null;
  }, [bandId, userId, readList]);
  const retry = async () => {
    setRetrying(true);
    await load();
    if (alive.current) setRetrying(false);
  };
  useEffect(() => {
    void load();
  }, [load, online]);

  // "2 new band files" lights them; one deleted since is said to be gone (never from a saved copy).
  // Read again for each: the page may be open from before they were added.
  useSpotRead('files', loaded && !cached, load, null, bandId);

  // Above an event already open in the trailing pane (open Duo, iPad), and the profile
  // editor that is back there a moment later, with Settings (a notification's Back).
  const probe = useRef<HTMLSpanElement>(null);
  // Reopened while it still slides away (Back to it), it is the same page: over them again.
  const present = useIsPresent();
  useEffect(() => (present ? raiseAsPanesArrive(probe.current) : undefined), [present]);

  const pick = async (list: FileList | null) => {
    // Adding waits for the first list read: its failing answer would
    // otherwise replace a file just added (re-review 12).
    if (!list?.length || !bandId || !userId || !loaded) return;
    setError(null);
    setBusy(true);
    // Every file's problem stays on screen, not only the last one's (re-review 7).
    const problems: string[] = [];
    let reread = false;
    for (const f of Array.from(list)) {
      const problem = bandFileProblem(f, t);
      if (problem) {
        problems.push(`${f.name}: ${problem}`);
        setError(problems.join(' '));
        continue;
      }
      const r = await uploadBandFile(bandId, f, userId);
      if (r.unconfirmed) {
        // Its row may have saved: read the list again rather than invite a second copy.
        reread = true;
        problems.push(t('We couldn’t confirm {name} was added. Check the list before adding it again.', { name: f.name }));
      } else if (r.error || !r.file) problems.push(t('{name} wasn’t added. Check your connection and try again.', { name: f.name }));
      else {
        // Listed once, even if a refresh already shows it (re-review 14).
        // Reads asked before it landed come back stale and are asked again
        // (re-review 16).
        // A row a refresh already shows stays as shown (another admin may
        // have renamed it; re-review 17).
        const added = r.file;
        const add = (list: BandFile[]) => (list.some((f) => f.id === added.id) ? list : [added, ...list]);
        changes.current.push(add);
        setFiles(add);
      }
      if (problems.length) setError(problems.join(' '));
    }
    if (reread) {
      // Only a list the server answered replaces the one on screen; the
      // cached one is older than the files just added.
      const r = await readList();
      if (r?.error === null) {
        setFiles(r.files);
        setCached(false);
      } else if (r) setFiles((x) => withDeviceChanges(bandId, userId, x)); // re-review 24
    }
    // The page closed meanwhile (a notification, Back): what wasn't added is said over the app.
    if (!alive.current && problems.length) showAppToast(problems.join(' '), 'error');
    setBusy(false);
    if (input.current) input.current.value = '';
  };

  const open = async (f: BandFile) => {
    setError(null);
    if (!online) return;
    if (!(await openSongResource(f.ref))) setError(t('{name} didn’t open. Check your connection and try again.', { name: f.name }));
  };

  // Dec 20 feedback 254: a rename that fails says so inside the sheet, by
  // its Save, in words, with Try again (not on the page behind the sheet).
  const writeName = async () => {
    if (!renaming) return;
    const id = renaming.id;
    const name = newName.trim();
    const r = await renameBandFile(id, name, bandId ? { bandId, userId } : undefined);
    // No row changed: no longer an admin, or the file is gone (219).
    if (r.error === 'not allowed') throw new RefusedError(t('Not saved. You can’t change this anymore: ask a band admin.'));
    if (r.error) throw new Error(r.error);
    const rename = (list: BandFile[]) => list.map((f) => (f.id === id ? { ...f, name } : f));
    changes.current.push(rename);
    setFiles(rename);
  };
  const persistName = useSaveAction(writeName, { fallback: t('Not renamed'), saved: false, onSaved: () => setRenaming(null) });
  // Another file: an old "Not renamed" no longer applies (nor once the name is typed again, below).
  const { reset: resetName, refused: renameRefused } = persistName;
  useEffect(() => {
    resetName();
  }, [renaming, resetName]);
  // 219: refused for good: the saved name shows again, read-only.
  useEffect(() => {
    if (renameRefused && renaming) setNewName(renaming.name);
  }, [renameRefused, renaming]);
  const saveName = () => {
    if (!newName.trim()) return;
    void persistName.run();
  };
  // A typed name: every way out asks first (Dec 20 feedback 23).
  const nameDirty = !!renaming && newName !== renaming.name;

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    const r = await deleteBandFile(deleting, userId);
    setBusy(false);
    if (r.error) setError(t('{name} wasn’t deleted. Check your connection and try again.', { name: deleting.name }));
    else {
      // Gone here for good: no later answer brings it back (re-review 18).
      const id = deleting.id;
      const drop = (list: BandFile[]) => list.filter((f) => f.id !== id);
      changes.current.push(drop);
      setFiles(drop);
    }
    setDeleting(null);
  };

  const day = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : dateName(d, { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const errorInView = useErrorInView();
  return (
    <motion.div
      ref={errorInView}
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
      className="bw-pane-detail bw-pane-one bw-fold-form outline-none fixed inset-0 z-[74] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden scroll-pt-28 scroll-pb-32"
      style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
      role="dialog"
      aria-label={t('Band files')}
    >
      <ScreenHeader pane sticky collapseTitle={t('Band files')} onBack={closeBandFiles} overline={bandName} title={t('Band files')} actions={<AcademyHelpButton article="band-files" />} />
      <div className="flex-1 flex flex-col gap-3 px-4 pt-3 w-full" style={{ paddingBottom: isAdmin ? 24 : 'calc(var(--safe-bottom) + 32px)' }}>
        <p className="bw-body-sm text-muted-foreground">
          {isAdmin
            ? t('Files for the whole band: load-in sheets, stage plots, the W-9, press photos. Every member can open them; subs can’t.')
            : t('Files your admins shared with the band.')}
        </p>
        {!online && <p className="bw-body-sm text-muted-foreground">{t('You’re offline. Files open and upload when you’re back online.')}</p>}
        {cached && files.length === 0 && <LoadFailed message={t('Couldn’t load your files')} onRetry={() => void retry()} retrying={retrying} />}
        {cached && online && files.length > 0 && <StaleCopyNote savedAt={lastSyncedAt()} onRetry={() => void retry()} />}
        {error && <FormError>{error}</FormError>}
        {loaded && !cached && files.length === 0 && (
          <EmptyState title={t('No files yet')}>
            {isAdmin ? t('Add the venue’s load-in sheet or your stage plot, and the band has it.') : t('Your admins add them here.')}
          </EmptyState>
        )}
        {files.length > 0 && (
          <ul className="flex flex-col gap-2">
            {files.map((f) => (
              <li key={f.id} {...spot('files', null, f.id)} className="rounded-[20px] bg-card text-card-foreground p-3 flex flex-wrap items-center gap-x-3 min-w-0">
                <button
                  type="button"
                  data-spot-focus
                  onClick={() => void open(f)}
                  disabled={!online}
                  className="flex items-center gap-3 min-w-[min(100%,10rem)] flex-1 min-h-11 text-left disabled:opacity-60"
                  aria-label={t('Open {name}', { name: f.name })}
                >
                  <FileText className="w-6 h-6 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="flex flex-col min-w-0">
                    <span className="bw-body-md font-medium break-words line-clamp-2">{f.name}</span>
                    <span className="bw-label-sm text-muted-foreground">{[fileSizeLabel(f.size), day(f.created_at)].filter(Boolean).join(' · ')}</span>
                  </span>
                </button>
                {(isAdmin || f.uploaded_by !== userId) && (
                  <span className="flex items-center gap-1 shrink-0 ml-auto">
                    {f.uploaded_by !== userId && (
                      <button
                        type="button"
                        className="w-11 h-11 inline-flex items-center justify-center rounded-full"
                        aria-label={t('Report {name}', { name: f.name })}
                        aria-haspopup="dialog"
                        onClick={() => openReport({ kind: 'band_file', id: f.id, person: addedBy(f) })}
                      >
                        <Flag className="w-5 h-5" aria-hidden />
                      </button>
                    )}
                    {isAdmin && (
                    <>
                    <button
                      type="button"
                      className="w-11 h-11 inline-flex items-center justify-center rounded-full disabled:opacity-40"
                      disabled={!online}
                      aria-label={t('Rename {name}', { name: f.name })}
                      onClick={() => {
                        setNewName(f.name);
                        setRenaming(f);
                      }}
                    >
                      <Pencil className="w-5 h-5" aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="w-11 h-11 inline-flex items-center justify-center rounded-full disabled:opacity-40"
                      disabled={!online}
                      aria-label={t('Delete {name}', { name: f.name })}
                      onClick={() => setDeleting(f)}
                    >
                      <Trash2 className="w-5 h-5" aria-hidden />
                    </button>
                    </>
                    )}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {isAdmin && !(cached && files.length === 0) && (
        <div className="bw-sticky-cta sticky bottom-0 z-20 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
          <input ref={input} type="file" multiple accept={pickerAccept(BAND_FILE_ACCEPT)} className="hidden" onChange={(e) => void pick(e.target.files)} data-testid="band-files-input" />
          <PillButton icon={<Plus className="w-[18px] h-[18px]" />} onClick={() => input.current?.click()} disabled={!online || busy || !loaded} loading={busy && !renaming && !deleting}>
            {t('Add files')}
          </PillButton>
        </div>
      )}
      {/* The last file rests above the mini player (12-20 case 26). */}
      <BwSheet
        tone="light"
        open={!!renaming}
        onClose={() => setRenaming(null)}
        title={t('Rename file')}
        zIndex={180}
        leaveGuard={{ dirty: nameDirty, busy: persistName.saving, onSave: newName.trim() ? () => persistName.run() : undefined, saveError: persistName.error }}
        footer={
          <div className="flex flex-col gap-2">
            <SaveStatus save={persistName} />
            {!renameRefused && (
              <PillButton variant="primary" onClick={saveName} idle={!nameDirty && !persistName.unsettled} disabled={!newName.trim() || busy} loading={persistName.saving}>
                {t('Save')}
              </PillButton>
            )}
          </div>
        }
      >
        <PillField label={t('Name')} value={newName} maxLength={200} readOnly={renameRefused} onChange={(e) => { setNewName(e.target.value); resetName(); }} />
      </BwSheet>
      <ConfirmSheet
        open={!!deleting}
        title={t('Delete {name}?', { name: deleting?.name ?? '' })}
        body={t('The band won’t see it any more. This can’t be undone.')}
        confirmLabel={t('Delete')}
        destructive
        busy={busy}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
      />
      <span ref={probe} hidden aria-hidden />
    </motion.div>
  );
};
