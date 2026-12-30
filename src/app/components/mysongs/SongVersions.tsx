import React from 'react';
import { ActionAbout, BottomAction } from '@/app/components/bw/BottomAction';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton } from '@/app/components/bw/Form';
import { Toggle } from '@/app/components/bw/Toggle';
import { Check, ChevronDown, ChevronRight, Clock, Lock, Users } from '@/app/components/icons';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { cn } from '@/app/components/ui/utils';
import { showAppToast } from '@/lib/appToast';
import { t, useT } from '@/lib/i18n';
import { bandAsk, clashOf, type BandAsk } from '@/lib/mySongs/bandAsk';
import { shareVersion } from '@/lib/mySongs/shareVersion';
import { dropSharing, sendOrKeep } from '@/lib/offline/keptActions';
import { useOnline } from '@/lib/offline/useOnline';
import { keepOnlyMine, mayAskAgain } from '@/lib/mySongs/onlyMine';
import { sharedFields, type SongFields } from '@/lib/mySongs/versions';
import { readRepertoire } from '@/lib/offline/repertoire';
import type { BandWithMembers } from '@/lib/services/bands';
import { bringSongs, type SongLink } from '@/lib/services/mySongs';
import { getSong, type Song } from '@/lib/services/songs';
import { readLayerAhead } from '@/lib/services/personalLayer';
import { userMessage } from '@/lib/userError';
import { bothChanged, versionWords } from './PartValue';

/** The version on screen, in the line under its title: a tap shows the others. */
export const VersionLabel: React.FC<{ name: string; onOpen: () => void; /** Under the menu, which has its own. */ covered?: boolean }> = ({ name, onOpen, covered }) => {
  const t = useT();
  return (
    <button
      type="button"
      data-testid="version-label"
      aria-haspopup="dialog"
      tabIndex={covered ? -1 : undefined}
      onClick={onOpen}
      className="relative inline-flex items-center gap-1 max-w-full text-left text-foreground font-semibold cursor-pointer active:opacity-70 after:absolute after:-inset-x-2 after:top-1/2 after:-translate-y-1/2 after:h-11 after:content-['']"
    >
      <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
      <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden />
      <span className="sr-only">, {t('Versions')}</span>
    </button>
  );
};

/** A song read whole: from the server, or the copy kept on this device. */
export const readWhole = async (song: Song, userId: string | null | undefined): Promise<Song | null> => {
  const { data } = await getSong(song.id).catch(() => ({ data: null }));
  if (data) return data;
  const kept = await readRepertoire(userId, song.band_id).catch(() => null);
  return kept?.songs.find((s) => s.id === song.id) ?? null;
};

/**
 * Mine, made from a band's song: private, whole, ready to open. It opens in place, so what I wrote on it and my key
 * are read before, not after. No `song` and no `error`: it is made, and couldn't be read now; My songs has it.
 */
export const makeMyVersion = async (song: Song): Promise<{ song: Song | null; error: string | null }> => {
  const made = await bringSongs(song.band_id, { songIds: [song.id] });
  if (!made.data) return { song: null, error: userMessage(made.error, t('Couldn’t make your version. Try again.')) };
  const link = made.links?.find((l) => l.source_song_id === song.id);
  // The server leaves out one that was just taken off the band.
  if (made.links && !link) return { song: null, error: t('Couldn’t make your version. Try again.') };
  const read = () => getSong(link!.song_id).catch(() => ({ data: null }));
  const [mine] = link ? await Promise.all([read().then(async (r) => r.data ?? (await read()).data), readLayerAhead(link.song_id)]) : [null];
  showAppToast(t('Your version is in My songs'), 'success');
  return { song: mine, error: null };
};

/** `theirId`: the band's song it was compared with. */
export type VersionAsk = BandAsk & { theirId: string };

/** What mine could change in each band that has this song: what's different, and who decides. */
export const asksOf = (mine: Song, theirs: { song: Song; whole: SongFields | null }[], links: SongLink[], bands: BandWithMembers[]): VersionAsk[] =>
  theirs.flatMap(({ song, whole }) => {
    const band = bands.find((b) => b.id === song.band_id);
    const link = links.find((l) => l.song_id === mine.id && l.band_id === song.band_id) ?? null;
    const ask = band && song.status !== 'suggested' && bandAsk(mine, link, whole, band);
    return ask ? { ...ask, theirId: song.id } : [];
  });

/** The song's versions: mine and each band's own. A tap opens one; at most one thing to do with them. */
export const VersionsSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  /** Mine first, then the bands' by name. `shown`: the one on the page, whole. */
  versions: Song[];
  mine: Song | null;
  shown: Song;
  bands: BandWithMembers[];
  links: SongLink[];
  userId?: string | null;
  onPick: (song: Song) => void;
  onUpdate: (asks: VersionAsk[]) => void;
  /** We both changed the same thing: to the page of that band where one is picked. */
  onClash: (bandId: string) => void;
}> = ({ open, onClose, versions, mine, shown, bands, links, userId, onPick, onUpdate, onClash }) => {
  const t = useT();
  const [whole, setWhole] = React.useState<Record<string, Song | null>>({});
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const isMine = (s: Song) => s.id === mine?.id;
  const ids = versions.map((s) => s.id).join();
  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setWhole({});
    let alive = true;
    for (const s of versions)
      if (s.id !== shown.id && s.id !== mine?.id) void readWhole(s, userId).then((x) => alive && setWhole((w) => ({ ...w, [s.id]: x })));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once each time it opens
  }, [open, ids, shown.id]);
  const full = (s: Song): Song | null | undefined => (s.id === shown.id ? shown : isMine(s) ? mine : whole[s.id]);
  const nameOf = (s: Song) => bands.find((b) => b.id === s.band_id)?.name ?? '';
  // Told from mine; with none of mine, from the one on screen.
  const from = mine ? (shown.id === mine.id ? shown : mine) : shown;
  // One that waits for their answer isn't sent again from here: its row says it waits.
  const asks = mine ? asksOf(from, versions.filter((s) => !isMine(s)).map((s) => ({ song: s, whole: full(s) ?? null })), links, bands).filter((a) => !a.waiting) : [];
  const waits = (s: Song) => links.some((l) => l.song_id === mine?.id && l.band_id === s.band_id && l.proposal?.status === 'pending');
  /** Before the button is drawn busy, a second tap is already nothing. */
  const making = React.useRef(false);
  const make = async () => {
    if (making.current) return;
    making.current = true;
    setBusy(true);
    setError(null);
    const made = await makeMyVersion(shown);
    making.current = false;
    setBusy(false);
    if (made.song) onPick(made.song);
    else if (made.error) setError(made.error);
    else onClose();
  };
  const one = asks.length === 1 ? asks[0] : null;
  const footer = !mine ? (
    shown.status === 'suggested' ? undefined : <PillButton onClick={() => void make()} loading={busy}>{t('Make mine')}</PillButton>
  ) : asks.length ? (
    <BottomAction tells words={asks.some((a) => a.admin) ? t('Update') : t('Suggest')} about={asks.map((a) => a.name).join(', ')} spoken={one ? (one.admin ? t('Update {band}', { band: one.name }) : t('Suggest to {band}', { band: one.name })) : asks.some((a) => a.admin) ? t('Update the bands') : t('Suggest to the bands')} onClick={() => onUpdate(asks)} />
  ) : undefined;
  return (
    <BwSheet open={open} onClose={() => !busy && onClose()} overline={shown.title} title={t('Versions')} tone="light" zIndex={160} portal footer={footer}>
      <div className="flex flex-col gap-4 pb-2" data-testid="versions-sheet">
        <ul className="flex flex-col divide-y divide-border">
          {versions.map((s) => {
            const here = s.id === shown.id;
            const read = full(s);
            const words = s.id === from.id || !read ? '' : versionWords(read, from, t);
            const clash = mine && !isMine(s) ? clashOf(from, links.find((l) => l.song_id === mine.id && l.band_id === s.band_id)) : [];
            return (
              <li key={s.id}>
                <button type="button" aria-current={here ? 'true' : undefined} disabled={!read || busy} onClick={() => (here ? onClose() : read && onPick(read))} className="w-full min-h-16 py-3 flex items-center gap-3 text-left active:opacity-70">
                  {isMine(s) ? <Lock className="w-5 h-5 shrink-0" aria-hidden /> : <Users className="w-5 h-5 shrink-0" aria-hidden />}
                  <span className="flex-1 min-w-0 flex flex-col gap-1">
                    <span className={cn(ROW_TITLE, '[overflow-wrap:anywhere]')}>{isMine(s) ? t('My version') : nameOf(s)}</span>
                    <span className="bw-body-sm text-muted-foreground">{isMine(s) ? t('Only you play this one') : t('Everyone in {band} plays this one', { band: nameOf(s) })}</span>
                    {s.id !== from.id && (
                      <span className="bw-body-sm font-semibold">
                        {read === undefined ? t('Loading…') : read === null ? t('Not on this device. Open it with signal.') : words || (mine ? t('Same as yours') : t('Same as {band}', { band: nameOf(shown) }))}
                      </span>
                    )}
                    {!isMine(s) && waits(s) && (
                      <span className="flex items-center gap-1.5 bw-body-sm">
                        <Clock className="w-4 h-4 shrink-0" aria-hidden />
                        {t('Waiting for an answer')}
                      </span>
                    )}
                  </span>
                  {here ? <Check className="w-5 h-5 shrink-0" aria-hidden /> : <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />}
                </button>
                {/* Why there is no button for this band, and where to pick. */}
                {clash.length > 0 && (
                  <button type="button" data-testid="version-clash" disabled={busy} onClick={() => onClash(s.band_id)} className="mb-3 w-full min-h-11 px-4 py-2 rounded-[16px] bg-foreground/[0.08] flex items-center gap-3 text-left active:opacity-70">
                    <span className="flex-1 min-w-0 bw-body-sm font-semibold [overflow-wrap:anywhere]">{bothChanged(clash, t)}</span>
                    <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {error && <FormError>{error}</FormError>}
      </div>
    </BwSheet>
  );
};

/**
 * Mine changed: does the band that plays this song get it too? One band: the button is about it. More: a switch
 * each, all off. Closing it leaves them as they are; "Only my version" also stops asking for this song.
 * Where I'm an admin it goes straight in, elsewhere the admins are asked. With no signal the answer stays on
 * this device and goes once after it, if the band's song is still the one compared here (shareVersion.ts).
 */
export const UpdateBandsSheet: React.FC<{ mine: Song | null; asks: VersionAsk[]; /** Right after Save: it says that too. */ saved?: boolean; onClose: () => void }> = ({ mine, asks, saved = false, onClose }) => {
  const t = useT();
  const open = !!mine && asks.length > 0;
  const online = useOnline();
  const [on, setOn] = React.useState<Set<string>>(new Set());
  const [done, setDone] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!open) return;
    setOn(new Set());
    setDone(new Set());
    setError(null);
  }, [open, asks]);
  const rows = asks.filter((a) => !done.has(a.bandId));
  // (Of the bands asked about: one that got it already, and one left to retry, keep the switches.)
  const single = asks.length === 1;
  const picked = single ? rows : rows.filter((a) => on.has(a.bandId));
  const words = rows.map((a) => (mine ? versionWords(mine, a.now, t, a.parts) : ''));
  /** The same everywhere: said once, before the bands. */
  const same = words.every((w) => w === words[0]) ? words[0] : null;

  const sendOne = async (a: VersionAsk): Promise<'sent' | 'kept' | { wrong: string }> => {
    const what = { songId: mine!.id, theirId: a.theirId, bandId: a.bandId, band: a.name, title: mine!.title, admin: a.admin, seen: a.now, mine: sharedFields(mine!), ...(a.proposal ? { proposal: a.proposal } : {}) };
    try {
      const out = await sendOrKeep('share_version', what, () => shareVersion(what), undefined, { landed: (x) => x === 'sent' });
      if ('kept' in out) return 'kept';
      return out.sent === 'sent' ? 'sent' : { wrong: t('The song changed while you were looking. Check it again.') };
    } catch (e) {
      return { wrong: userMessage(e, t('Couldn’t send it. Try again.')) };
    }
  };
  const send = async () => {
    if (busy || !picked.length) return;
    // From the tap: the app may close before the answer comes.
    mayAskAgain(mine!.id);
    setBusy(true);
    setError(null);
    let waits = false;
    for (const a of picked) {
      const out = await sendOne(a);
      if (typeof out === 'object') {
        setBusy(false);
        return setError(`${a.name}: ${out.wrong}`);
      }
      waits ||= out === 'kept';
      setDone((d) => new Set(d).add(a.bandId));
    }
    setBusy(false);
    const [a] = picked;
    showAppToast(waits ? t('Saved on this device, sent when you’re back online.') : picked.length > 1 ? t('Done for {count} bands.', { count: picked.length }) : a.admin ? t('{band} has your version now.', { band: a.name }) : t('Sent to {band}’s admins.', { band: a.name }), 'success');
    onClose();
  };
  const updates = picked.filter((a) => a.admin);
  // Bands of both kinds: one button for both, told over it.
  const verb = updates.length && updates.length < picked.length ? t('Send') : (picked.length ? updates.length : rows.some((a) => a.admin)) ? t('Update') : t('Suggest');
  const spoken =
    !picked.length ? undefined
    : updates.length && updates.length < picked.length ? t('Update and suggest')
    : updates.length > 1 ? t('Update {count} bands', { count: updates.length })
    : updates.length ? t('Update {band}', { band: updates[0].name })
    : single ? t('Suggest to {band}', { band: picked[0].name })
    : t('Suggest');
  const about = !picked.length ? t('Choose a band') : updates.length && updates.length < picked.length ? t('Update and suggest') : single ? picked[0].name : null;
  const title = rows.some((a) => a.admin) ? (single ? t('Update the band too?') : t('Update the bands too?')) : single ? t('Suggest it to the band too?') : t('Suggest it to the bands too?');
  const onlyMine = () => {
    if (mine) {
      keepOnlyMine(mine.id);
      // Not a band's either, if it was said before and hasn't gone.
      void dropSharing(mine.id);
    }
    onClose();
  };
  return (
    <BwSheet
      open={open}
      onClose={() => !busy && onClose()}
      overline={mine?.title}
      title={title}
      tone="light"
      zIndex={165}
      portal
      footer={
        <div className="flex flex-col gap-2">
          {about && <ActionAbout stay>{about}</ActionAbout>}
          <div className="flex flex-wrap items-center gap-2 [&>*]:flex-[1_1_13rem]">
            <PillButton spoken={spoken} onClick={() => void send()} loading={busy} disabled={!picked.length} className="!flex-[2_1_13rem]">{verb}</PillButton>
            <PillButton variant="ghost" size="md" onClick={onlyMine} disabled={busy}>{t('Only my version')}</PillButton>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3 pb-2" data-testid="update-bands-sheet">
        {saved && (
          <p className="flex items-center gap-2 bw-body-md">
            <Check className="w-5 h-5 shrink-0" aria-hidden />
            {t('Your version is saved.')}
          </p>
        )}
        {same && <p className="bw-body-md">{t('In yours: {what}', { what: same })}</p>}
        {single && rows[0] && (
          <p className="bw-body-sm text-muted-foreground">
            {rows[0].admin ? t('Everyone in {band} will play it this way.', { band: rows[0].name }) : t('The admins decide')}
            {rows[0].waiting && ` · ${t('It replaces the one they have')}`}
          </p>
        )}
        {!single && <ul className="flex flex-col divide-y divide-border">
          {rows.map((a, i) => (
            <li key={a.bandId}>
              <label className="min-h-16 py-3 flex items-center gap-4 cursor-pointer">
                <span className="flex-1 min-w-0 flex flex-col gap-1">
                  <span className={cn(ROW_TITLE, '[overflow-wrap:anywhere]')}>{a.name}</span>
                  <span className="bw-body-sm text-muted-foreground">
                    {a.admin ? t('Update now') : t('Suggest it to the admins')}
                    {a.waiting && ` · ${t('It replaces the one they have')}`}
                  </span>
                  {!same && <span className="bw-body-sm">{t('In yours: {what}', { what: words[i] })}</span>}
                </span>
                <Toggle
                  aria-label={a.name}
                  checked={on.has(a.bandId)}
                  disabled={busy}
                  onCheckedChange={(yes) =>
                    setOn((was) => {
                      const next = new Set(was);
                      if (yes) next.add(a.bandId);
                      else next.delete(a.bandId);
                      return next;
                    })
                  }
                />
              </label>
            </li>
          ))}
        </ul>}
        {!online && <p className="bw-body-sm text-muted-foreground">{t('No connection. It’s sent when you’re back online.')}</p>}
        {error && <FormError>{error}</FormError>}
      </div>
    </BwSheet>
  );
};
