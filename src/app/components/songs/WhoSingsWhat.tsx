import { lockGate } from '@/lib/liveLock';
import React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { FormError, IconButton, PillButton, PillField } from '@/app/components/bw';
import { Check, Plus, X } from '@/app/components/icons';
import { PERSON_NAME } from '@/app/components/home/HomeLabel';
import { cn } from '@/app/components/ui/utils';
import { useSongBand } from '@/lib/songBand';
import { useSheetTone } from '@/lib/onStage';
import { useT } from '@/lib/i18n';
import { accountEpoch, onDeviceAccountChange } from '@/lib/deviceAccount';
import { userMessage } from '@/lib/userError';
import { leftWord } from '@/lib/lineupAbsent';
import { normalizeLyrics } from '@/lib/songFormat';
import {
  ASSIGNABLE_PARTS,
  effectiveVocalParts,
  instrumentVoicePart,
  lineKey,
  parseVocalParts,
  singersOf,
  songVoiceParts,
  stripVoiceMarkers,
  whoSingsLine,
  withSingers,
  type AssignablePart,
  type Singer,
  type VocalParts,
  type VoicePart,
  vocalPartsFit,
} from '@/lib/voiceParts';
import { isChordToken } from '@/lib/lyrics';
import { useFlag } from '@/lib/appFlags';
import { fetchSetlistVocalParts, fetchSongVocalParts, saveSetlistVocalParts, saveSongVocalParts } from '@/lib/services/vocalParts';
import { singerColor, useMemberNames, voiceLabelClass, voicePartLabel, VoiceAssignmentProvider } from '@/app/components/ui/VoiceParts';

/**
 * "Who sings what" (plan §5.2, migration 172): each voice part of a song
 * assigned to band members, per song, with a per-setlist override for one
 * gig (a deputy sings the backing tonight). Members read it in the legend;
 * admins change it here.
 */

// ── A small shared cache: the reader, Stage and the floor wedge read the same rows ──
const cache = new Map<string, VocalParts | null>();
const listeners = new Set<() => void>();
// Another account on the device reads its own.
onDeviceAccountChange(() => cache.clear());
const put = (key: string, v: VocalParts | null) => {
  // The same as before: the words aren't drawn again for it.
  if (cache.has(key) && JSON.stringify(cache.get(key)) === JSON.stringify(v)) return;
  cache.set(key, v);
  listeners.forEach((l) => l());
};
/** Which read or save each value came from, in the order they were asked: a late, older answer never replaces a newer one. */
const order = new Map<string, number>();
let asks = 0;
const putInOrder = (key: string, v: VocalParts | null, asked = ++asks) => {
  if (asked < (order.get(key) ?? 0)) return;
  order.set(key, asked);
  put(key, v);
};
/** A read with no answer by now is a failed one: Try again shows, and a late answer still counts. */
const ANSWER_MS = 12_000;
function useCacheTick() {
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    listeners.add(force);
    return () => {
      listeners.delete(force);
    };
  }, []);
}

/**
 * The song's and (on a gig) the setlist row's assignment, asked at every opening:
 * what was read before shows at once, and the answer replaces it (another admin may have changed it since).
 * `held`: what the setlist song came with (the live pack with no signal),
 * read until the fetch answers. With no signal it never does, and the parts
 * fell back to each member's instrument: a singer on Backing for this song
 * read "Lead · you".
 */
function useStoredParts(
  songId: string | undefined,
  rowId: string | undefined,
  enabled: boolean,
  held?: { song?: unknown; setlist?: unknown },
  /** Unknown until it answers, also when it was read before (the sheet: Save replaces it). */
  fresh = false,
) {
  useCacheTick();
  const [read, setRead] = React.useState<ReadonlySet<string>>(() => new Set());
  const [failed, setFailed] = React.useState(false);
  const [tries, setTries] = React.useState(0);
  React.useEffect(() => {
    if (!enabled) return;
    setFailed(false);
    // An answer for an account that has left the device is dropped, a failed one too.
    const asked = accountEpoch();
    // A read can fail after the screen is gone: nothing to tell then.
    let gone = false;
    const ask = (key: string, id: string, fetchParts: (ids: string[]) => Promise<Record<string, VocalParts | null>>) => {
      const mine = ++asks;
      void fetchParts([id]).then((r) => {
        if (asked !== accountEpoch()) return;
        if (id in r) {
          putInOrder(key, r[id], mine);
          if (!gone) setRead((k) => new Set(k).add(key));
        } else if (!gone) setFailed(true);
      });
    };
    if (songId) ask(`s:${songId}`, songId, fetchSongVocalParts);
    if (rowId) ask(`r:${rowId}`, rowId, fetchSetlistVocalParts);
    const slow = fresh ? setTimeout(() => setFailed(true), ANSWER_MS) : undefined;
    return () => {
      gone = true;
      clearTimeout(slow);
    };
  }, [songId, rowId, enabled, tries, fresh]);
  const heldSong = React.useMemo(() => parseVocalParts(held?.song), [held?.song]);
  const heldSetlist = React.useMemo(() => parseVocalParts(held?.setlist), [held?.setlist]);
  // Fetched (or just saved here) wins, also when it says "nobody assigned".
  // A read that failed (offline, an error) with nothing from the pack: not "nobody sings".
  const unknown =
    enabled &&
    (fresh
      ? (!!songId && !read.has(`s:${songId}`)) || (!!rowId && !read.has(`r:${rowId}`))
      : (!!songId && !cache.has(`s:${songId}`) && held?.song === undefined) || (!!rowId && !cache.has(`r:${rowId}`) && held?.setlist === undefined));
  return {
    unread: unknown && failed,
    loading: unknown && !failed,
    // Every value is asked again, so every one is waited for again.
    retry: () => {
      setRead(new Set());
      setTries((n) => n + 1);
    },
    song: songId ? (cache.has(`s:${songId}`) ? cache.get(`s:${songId}`) ?? null : heldSong) : null,
    setlist: rowId ? (cache.has(`r:${rowId}`) ? cache.get(`r:${rowId}`) ?? null : heldSetlist) : null,
  };
}

/** For tests: forget what was fetched. */
export const clearVocalPartsCache = () => {
  cache.clear();
  listeners.forEach((l) => l());
};

export interface VoiceAssignmentScopeProps {
  songId?: string;
  /** setlist_songs.id on a gig: the override for this gig. */
  setlistSongId?: string;
  songTitle?: string;
  lyrics?: string | null;
  /** In the editor `lyrics` is the draft: the song's words as saved, whose lines keep their singers. */
  savedLyrics?: string | null;
  /**
   * The assignment the setlist song came with (songs.vocal_parts and, on a
   * gig, setlist_songs.vocal_parts, as livePack.songFromRow reads them): used
   * until it is fetched, so with no signal it comes from the live pack.
   */
  songParts?: unknown;
  setlistParts?: unknown;
  /** The song page, opened from a gig: singers of that night are said to be. */
  gig?: boolean;
  /** Live: a song with no voice marks and no singers shows nothing about voices. */
  live?: boolean;
  children: React.ReactNode;
}

/**
 * Gives the lyrics inside it the song's "who sings what" (my part, names in
 * the legend) and, for admins, the sheet to change it.
 */
export const VoiceAssignmentScope: React.FC<VoiceAssignmentScopeProps> = ({ songId, setlistSongId, songTitle, lyrics, savedLyrics, songParts, setlistParts, gig, live, children }) => {
  const band = useSongBand();
  const used = React.useMemo(() => songVoiceParts(normalizeLyrics(lyrics)), [lyrics]);
  // Off with the kill switch (docs/flags.md): nothing fetched, no sheet.
  const voicesOn = useFlag('voice_parts');
  // A song with no part marks can still have singers, its lines given to them by name (case 53).
  const enabled = voicesOn && !!songId;
  const held = React.useMemo(() => ({ song: songParts, setlist: setlistSongId ? setlistParts : undefined }), [songParts, setlistParts, setlistSongId]);
  const stored = useStoredParts(songId, setlistSongId, enabled, held);
  // The song it was opened on, kept: a practiced setlist goes to its next song under the sheet.
  const [open, setOpen] = React.useState<AssignTarget | null>(null);
  // On a private song nobody else sings: nothing to hand out.
  const isAdmin = !!band?.isAdmin && !band.mine;
  const value = React.useMemo(
    () => ({ parts: effectiveVocalParts(stored.song, stored.setlist), onAssign: isAdmin && enabled && songId ? function assign() { if (!lockGate(assign)) setOpen({ songId, setlistSongId, songTitle, lyrics, savedLyrics, parts: used }); } : undefined, live, forGig: gig && !!stored.setlist }),
    [stored.song, stored.setlist, isAdmin, enabled, live, gig, songId, setlistSongId, songTitle, lyrics, savedLyrics, used],
  );
  return (
    <VoiceAssignmentProvider value={enabled ? value : null}>
      {children}
      {open && enabled && <AssignSheet {...open} onClose={() => setOpen(null)} />}
    </VoiceAssignmentProvider>
  );
};

interface AssignTarget {
  songId: string;
  setlistSongId?: string;
  songTitle?: string;
  lyrics?: string | null;
  savedLyrics?: string | null;
  parts: VoicePart[];
}

/** The sheet on the assignment as stored now: never on a live pack's copy or an earlier read, older than what Save would replace. */
const AssignSheet: React.FC<AssignTarget & { onClose: () => void }> = ({ songId, setlistSongId, onClose, ...rest }) => {
  const stored = useStoredParts(songId, setlistSongId, true, undefined, true);
  return (
    <WhoSingsWhatSheet
      {...rest}
      song={stored.song}
      setlist={setlistSongId ? stored.setlist : undefined}
      unread={stored.unread}
      loading={stored.loading}
      onRetry={stored.retry}
      onClose={onClose}
      onSave={async (next, scope) => {
        // Open when the lock came: nothing is saved until the unlock.
        if (lockGate()) return new Error('locked');
        if (scope === 'gig' && setlistSongId) {
          const { error } = await saveSetlistVocalParts(setlistSongId, next);
          if (!error) putInOrder(`r:${setlistSongId}`, next);
          return error;
        }
        const { error } = await saveSongVocalParts(songId, next);
        if (!error) putInOrder(`s:${songId}`, next);
        return error;
      }}
    />
  );
};

/** Singers and lines in one form, to tell whether they changed. */
const sameAs = (singers: Singer[], lines?: Record<string, string> | null) =>
  JSON.stringify([singers.map((x) => [x.id, x.label ?? '', [...x.parts].sort()]), Object.entries(lines ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))]);

/** What to save: null when nobody sings anything here (as before). */
const clean = (v: VocalParts): VocalParts | null => (Object.keys(v).length ? v : null);

/** The song's lines to give to singers: words only, each text once (the same words, the same singer). */
function sungLines(lyrics: string | null | undefined): { key: string; text: string }[] {
  const out: { key: string; text: string }[] = [];
  for (const raw of normalizeLyrics(lyrics).split('\n')) {
    const text = stripVoiceMarkers(raw)
      .replace(/\[([^\]\s]{1,16})\]/g, (all, c: string) => (isChordToken(c) ? '' : all))
      .replace(/\s+/g, ' ')
      .trim();
    if (!text || /^#{1,6}\s/.test(raw.trim()) || /^\[[^\]]+\]$/.test(raw.trim())) continue;
    const key = lineKey(raw);
    if (key && !out.some((l) => l.key === key)) out.push({ key, text });
  }
  return out;
}

export const WhoSingsWhatSheet: React.FC<{
  songTitle?: string;
  /** The parts the song uses. */
  parts: VoicePart[];
  /** The song's lyrics: tap a name, then their lines (case 53). */
  lyrics?: string | null;
  /** The song's words as saved, when `lyrics` is a draft that can still be thrown away. */
  savedLyrics?: string | null;
  song: VocalParts | null;
  /** Given on a gig: this setlist's override (null = none yet). */
  setlist?: VocalParts | null;
  onClose: () => void;
  onSave: (next: VocalParts | null, scope: 'song' | 'gig') => Promise<unknown>;
  /** The assignment could not be read: Save is off until it is (never an empty one over the real one). */
  unread?: boolean;
  /** Not read yet, a Try again included: nothing to change or save until it is. */
  loading?: boolean;
  onRetry?: () => void;
}> = ({ songTitle, parts, lyrics, savedLyrics, song, setlist, onClose, onSave, unread, loading, onRetry }) => {
  const known = !unread && !loading;
  const t = useT();
  const names = useMemberNames();
  const band = useSongBand();
  const gigable = setlist !== undefined;
  // From a gig it is about that gig: a sub for one night never changes who usually sings by a tap on Save.
  const [scope, setScope] = React.useState<'song' | 'gig'>(gigable ? 'gig' : 'song');
  // Nothing set yet: start from what the app already shows (each member's instrument).
  const fromInstruments = React.useMemo(() => {
    const out: VocalParts = {};
    for (const m of band?.selectedBand?.members ?? []) {
      if (m.is_active === false || !m.user_id) continue;
      const p = instrumentVoicePart(m.instrument);
      if (!p || p === 'all' || (p !== 'lead' && !parts.includes(p))) continue;
      out[p] = [...(out[p] ?? []), m.user_id];
    }
    return Object.keys(out).length ? out : null;
  }, [band?.selectedBand?.members, parts]);
  const stored = (sc: 'song' | 'gig') => (sc === 'gig' ? setlist ?? song : song);
  const prefilled = !stored(scope) && !!fromInstruments;
  const startFrom = (sc: 'song' | 'gig') => stored(sc) ?? fromInstruments ?? null;
  const [singers, setSingers] = React.useState<Singer[]>(() => singersOf(startFrom(scope)));
  const [lines, setLines] = React.useState<Record<string, string>>(() => ({ ...(startFrom(scope)?.lines ?? {}) }));
  // What the sheet opened on: changed since, every way out asks first (a notification closes the reader under it).
  const [opened, setOpened] = React.useState(() => sameAs(singersOf(startFrom(scope)), startFrom(scope)?.lines));
  const [picked, setPicked] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState<{ id: string | null; label: string } | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const lyricLines = React.useMemo(() => sungLines(lyrics), [lyrics]);
  const addingOne = !!adding?.id || !!adding?.label.trim();
  const shown = sameAs(singers, lines);
  const dirty = known && (shown !== opened || addingOne);
  // The other scope, or the real assignment read while the sheet was open: show that, unless something
  // was changed here. Before the paint, so Save never holds what was there before it.
  const start = startFrom(scope);
  const startKey = sameAs(singersOf(start), start?.lines);
  const seeded = React.useRef({ scope, startKey });
  React.useLayoutEffect(() => {
    const was = seeded.current;
    if (was.scope === scope && (was.startKey === startKey || dirty)) return;
    seeded.current = { scope, startKey };
    setSingers(singersOf(start));
    setLines({ ...(start?.lines ?? {}) });
    setOpened(startKey);
    setPicked(null);
  }, [scope, startKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Closed one render after the save, so a page asked for meanwhile (a notification) sees it saved and opens.
  const [saved, setSaved] = React.useState(false);
  React.useEffect(() => {
    if (saved) onClose();
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const partName = (x: Singer) => x.label || x.parts.map((p) => voicePartLabel(p, t)).join(', ');
  const colorOf = (id: string) => {
    const i = singers.findIndex((x) => x.id === id);
    return i < 0 ? undefined : singerColor(i);
  };
  // A part a line's markers give it: its singers, unless given to someone by name.
  const partOfLine = (key: string) => {
    const raw = normalizeLyrics(lyrics).split('\n').find((l) => lineKey(l) === key) ?? '';
    return whoSingsLine(withSingers(null, singers), raw);
  };
  const togglePart = (id: string, part: AssignablePart) =>
    setSingers((list) => list.map((x) => (x.id === id ? { ...x, parts: x.parts.includes(part) ? x.parts.filter((p) => p !== part) : [...x.parts, part] } : x)));
  const remove = (id: string) => {
    setSingers((list) => list.filter((x) => x.id !== id));
    setLines((l) => Object.fromEntries(Object.entries(l).filter(([, v]) => v !== id)));
    if (picked === id) setPicked(null);
  };
  const addVoice = () => {
    if (!adding?.id) return;
    const id = adding.id;
    const label = adding.label.trim();
    setSingers((list) =>
      list.some((x) => x.id === id)
        ? list.map((x) => (x.id === id ? { ...x, ...(label ? { label } : {}) } : x))
        : [...list, { id, parts: [], ...(label ? { label } : {}) }],
    );
    setPicked(id);
    setAdding(null);
  };
  const giveLine = (key: string) => {
    if (!picked) return;
    setLines((l) => {
      const next = { ...l };
      if (next[key] === picked) delete next[key];
      else next[key] = picked;
      return next;
    });
  };
  const save = async (next: VocalParts | null) => {
    if (!vocalPartsFit(next)) {
      setError(t('Too many singers and lines for one song. Take some lines back and save again.'));
      return false;
    }
    setSaving(true);
    setError(null);
    const e = await onSave(next, scope);
    setSaving(false);
    if (e) {
      setError(userMessage(e, t('Couldn’t save who sings what.')));
      return false;
    }
    setOpened(shown);
    setAdding(null);
    setSaved(true);
    return true;
  };
  const saveShown = async () => {
    // Nothing changed for this gig: it goes on with the usual singers, never with a copy of them.
    if (scope === 'gig' && !setlist && song && !dirty) {
      onClose();
      return true;
    }
    // Lines of words no longer in the song are dropped, not kept for good (16 KB room).
    const live = new Set([...lyricLines, ...sungLines(savedLyrics)].map((l) => l.key));
    const kept = Object.fromEntries(Object.entries(lines).filter(([k]) => live.has(k)));
    return save(clean(withSingers(null, singers, kept)));
  };
  const tone = useSheetTone();
  const chip = (on: boolean) => cn('min-h-11 px-4 rounded-full bw-label-md border border-foreground/30 inline-flex items-center gap-1.5', on && 'bg-foreground text-background border-foreground');
  return (
    <BwSheet
      open
      onClose={onClose}
      overline={songTitle}
      title={t('Who sings what')}
      tone={tone}
      zIndex={165}
      // A voice being added isn't in yet: Save would leave it out, so the question only offers to stay or discard.
      leaveGuard={{ dirty, busy: saving, saveError: error, onSave: addingOne ? undefined : saveShown }}
      headerAction={<AcademyHelpButton article="who-sings-what" size="sm" variant={tone === 'dark' ? 'sheet' : 'outline'} />}
      footer={
        <div className="flex flex-col gap-2">
          {unread && (
            <div className="flex flex-col items-start gap-2">
              <FormError>{t('Couldn’t load who sings what, so saving could replace it. Check your connection.')}</FormError>
              {onRetry && (
                <PillButton size="sm" variant="ghost" onClick={onRetry}>
                  {t('Try again')}
                </PillButton>
              )}
            </div>
          )}
          {error && <FormError>{error}</FormError>}
          <PillButton icon={<Check className="w-4 h-4" />} loading={saving} disabled={!known}
            onClick={() => void saveShown()}>
            {t('Save')}
          </PillButton>
          {known && scope === 'gig' && setlist && (
            <PillButton variant="ghost" disabled={saving} onClick={() => void save(null)}>
              {t('Use the song’s parts')}
            </PillButton>
          )}
        </div>
      }
    >
      <div className={cn(tone === 'dark' && 'dark', 'text-foreground flex flex-col gap-5')}>
        {gigable && (
          <div className="flex gap-2" role="group" aria-label={t('For')}>
            {(['gig', 'song'] as const).map((sc) => (
              <button key={sc} type="button" aria-pressed={scope === sc} onClick={() => setScope(sc)} className={chip(scope === sc)}>
                {sc === 'song' ? t('Every gig') : t('This gig only')}
              </button>
            ))}
          </div>
        )}
        {gigable && (
          <p role="status" className="bw-body-md -mt-2">
            {scope === 'gig'
              ? t('Save changes only this gig. Who usually sings this song stays the same.')
              : setlist
                ? t('Save changes who usually sings this song. This gig keeps its own singers.')
                : t('Save changes who usually sings this song, at every gig.')}
          </p>
        )}
        <p className="bw-body-sm text-muted-foreground">{t('Each singer gets a color. Tap a name, then their lines.')}</p>
        {known && prefilled && <p className="bw-body-sm text-muted-foreground -mt-3">{t('Filled in from each member’s instrument. Change it and save.')}</p>}
        {loading && (
          <p role="status" className="bw-body-md text-muted-foreground">
            {t('Loading…')}
          </p>
        )}
        {known && <div role="group" aria-label={t('Singers')} className="flex flex-col gap-2">
          {singers.map((x, i) => {
            const on = picked === x.id;
            return (
              <div key={x.id} className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={on}
                    data-singer-color={singerColor(i)}
                    onClick={() => setPicked(on ? null : x.id)}
                    className={cn(
                      'flex-1 min-h-12 px-4 rounded-[16px] border text-left inline-flex items-center gap-3',
                      on ? 'border-foreground bg-foreground/10' : 'border-foreground/20',
                    )}
                  >
                    <span className="bw-singer-dot" aria-hidden />
                    <span className={cn(PERSON_NAME, 'text-foreground')}>{names.get(x.id) ?? leftWord(t)}</span>
                    <span className={cn('bw-body-sm text-muted-foreground', !x.label && x.parts.length === 1 && voiceLabelClass(x.parts[0]))}>{partName(x)}</span>
                  </button>
                  <IconButton label={t('Remove {name}', { name: names.get(x.id) ?? t('Former member') })} size="sm" icon={<X />} onClick={() => remove(x.id)} />
                </div>
                {on && (
                  <div className="flex flex-wrap gap-2" role="group" aria-label={t('Part')}>
                    {ASSIGNABLE_PARTS.filter((p) => p === 'lead' || parts.includes(p)).map((p) => (
                      <button key={p} type="button" aria-pressed={x.parts.includes(p)} onClick={() => togglePart(x.id, p)} className={chip(x.parts.includes(p))}>
                        {x.parts.includes(p) && <Check className="w-4 h-4" aria-hidden />}
                        <span className={x.parts.includes(p) ? undefined : voiceLabelClass(p)}>{voicePartLabel(p, t)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {adding ? (
            <div role="group" aria-label={t('New voice')} className="flex flex-col gap-3 rounded-[16px] border border-foreground/20 p-3">
              <div className="flex flex-wrap gap-2">
                {[...names].map(([id, name]) => (
                  <button key={id} type="button" aria-pressed={adding.id === id} onClick={() => setAdding({ ...adding, id })} className={chip(adding.id === id)}>
                    {adding.id === id && <Check className="w-4 h-4" aria-hidden />}
                    {name}
                  </button>
                ))}
              </div>
              <PillField
                label={t('Their part')}
                placeholder={t('Harmony above')}
                value={adding.label}
                maxLength={40}
                onChange={(e) => setAdding({ ...adding, label: e.target.value })}
              />
              <div className="flex gap-2">
                <PillButton variant="dark" fullWidth={false} disabled={!adding.id} onClick={addVoice}>
                  {t('Add')}
                </PillButton>
                <PillButton variant="ghost" fullWidth={false} onClick={() => setAdding(null)}>
                  {t('Cancel')}
                </PillButton>
              </div>
            </div>
          ) : (
            <PillButton variant="outline" fullWidth={false} icon={<Plus className="w-4 h-4" />} onClick={() => setAdding({ id: null, label: '' })}>
              {t('Add a voice')}
            </PillButton>
          )}
        </div>}
        {known && lyricLines.length > 0 && singers.length > 0 && (
          <section className="flex flex-col gap-1" aria-label={t('Lines')}>
            <h3 className="bw-label-sm text-muted-foreground">{picked ? t('Tap {name}’s lines', { name: names.get(picked) ?? '' }) : t('Tap a name above first, then their lines')}</h3>
            {lyricLines.map((l) => {
              const given = lines[l.key];
              const who = given && given !== 'all' ? [given] : given === 'all' ? [] : partOfLine(l.key).ids;
              const label = given === 'all' ? t('Everyone') : who.map((id) => names.get(id)).filter(Boolean).join(', ');
              return (
                <button
                  key={l.key}
                  type="button"
                  aria-label={l.text}
                  aria-description={label || undefined}
                  aria-pressed={!!picked && given === picked}
                  disabled={!picked}
                  onClick={() => giveLine(l.key)}
                  data-singer-color={who.length ? colorOf(who[0]) : undefined}
                  className={cn(
                    'min-h-11 px-3 py-2 rounded-[12px] text-left flex items-baseline gap-2 disabled:opacity-100',
                    picked && given === picked ? 'bg-foreground/15' : 'hover:bg-foreground/5',
                  )}
                >
                  {label ? (
                    <span className="bw-singer-tag" aria-hidden>
                      {label}
                    </span>
                  ) : null}
                  <span className="bw-body-md text-foreground">{l.text}</span>
                </button>
              );
            })}
          </section>
        )}
      </div>
    </BwSheet>
  );
};
