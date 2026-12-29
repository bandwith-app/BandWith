import React from 'react';
import { ActionAbout, BottomAction } from '@/app/components/bw/BottomAction';
import { BwSheet, IconButton } from '@/app/components/bw/Screen';
import { FormError, PillButton, Selector } from '@/app/components/bw/Form';
import { ArrowLeft, ChevronRight } from '@/app/components/icons';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { useBand } from '@/lib/BandContext';
import { dateName, useT } from '@/lib/i18n';
import { showAppToast } from '@/lib/appToast';
import { userMessage } from '@/lib/userError';
import type { Song } from '@/lib/services/songs';
import { withdrawSongSuggestion } from '@/lib/services/songSuggestions';
import { mySongsChanged, proposeSong, stateOfLink, takeBandSong, type SongLink } from '@/lib/services/mySongs';
import { recordingStopped } from '@/lib/mySongs/files';
import { mayAskAgain } from '@/lib/mySongs/onlyMine';
import { changesFor, newsFrom, samePart, type SongFields, type SongPart } from '@/lib/mySongs/versions';
import { asBandMarks, sameMarks, tidy, touchedMarks } from '@/lib/songPage/bandMarks';
import { PartValue, partLabel, isLong, shortValue } from './PartValue';
import { bandStateText, mainLink, ORDER, StateIcon, stateText } from './state';

const day = (iso?: string | null) => (iso ? dateName(new Date(iso), { day: 'numeric', month: 'short' }) : '');

/** My song's line on its page: where it stands, and the way to suggest it. */
export const SongStateRow: React.FC<{ song: Song; links: SongLink[]; onOpen: () => void; canPropose: boolean }> = ({ song, links, onOpen, canPropose }) => {
  const t = useT();
  const { bands } = useBand();
  const main = mainLink(links, song);
  // What a tap leads to, when there is something to do.
  const next =
    links.length > 1 ? t('{count} bands', { count: links.length })
    : !main ? t('Suggest')
    : main.state === 'news' ? t('See')
    : main.state === 'mine' ? (bands.find((b) => b.id === main.link.band_id)?.user_role === 'admin' ? t('Update') : t('Suggest'))
    : null;
  const text = main ? stateText(main.state, main.link.band_name, t) : t('Only you see this song');
  const body = (
    // Large text: the band's name keeps its line, what a tap leads to goes under it.
    <span className="bw-body-md flex-[1_1_9em] min-w-0 flex items-center gap-3">
      <StateIcon state={main?.state ?? null} className="w-5 h-5 shrink-0" />
      <span className="flex-1 min-w-0 flex flex-col">
        <span className="[overflow-wrap:anywhere]">{text}</span>
        {recordingStopped(song, links) && <span className="bw-body-sm text-muted-foreground">{t('The band’s recording is no longer available')}</span>}
      </span>
    </span>
  );
  const look = 'w-full min-h-11 px-4 py-1 rounded-[20px] bg-card text-card-foreground flex flex-wrap items-center gap-x-3 text-left';
  if (!canPropose && !main) return <div className={look}>{body}</div>;
  return (
    <button type="button" onClick={onOpen} aria-haspopup="dialog" className={look} data-testid="my-song-state">
      {body}
      <span className="shrink-0 ml-auto inline-flex items-center gap-3 bw-label-sm">
        {next}
        <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
      </span>
    </button>
  );
};

/**
 * One song and my bands. With several, a line for each: where the song stands there and the one
 * thing to do; that opens the band's own page of the sheet, with what differs. With one, just that.
 */
export const SongBandsSheet: React.FC<{
  open: boolean;
  song: Song;
  links: SongLink[];
  onClose: () => void;
  onSaved: (song: Song) => void;
  onOpenInBand: (bandId: string, songId: string) => void;
  /** Opened about this band. */
  about?: string | null;
}> = ({ open, song, links, onClose, onSaved, onOpenInBand, about = null }) => {
  const t = useT();
  const { bands } = useBand();
  /** The band looked at; null: the list of them. */
  const [bandId, setBandId] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState('');
  /** Parts both of us changed: whose stays. */
  const [whose, setWhose] = React.useState<Partial<Record<SongPart, 'mine' | 'theirs'>>>({});
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const linkOf = (id: string) => links.find((l) => l.band_id === id) ?? null;
  // The one that needs me first; the bands without it last.
  const rows = [
    ...bands.map((b) => ({ id: b.id, name: b.name, admin: b.user_role === 'admin', link: linkOf(b.id) })),
    ...links.filter((l) => !bands.some((b) => b.id === l.band_id)).map((l) => ({ id: l.band_id, name: l.band_name, admin: false, link: l as SongLink | null })),
  ]
    .map((r) => ({ ...r, state: r.link ? stateOfLink(r.link, song) : null }))
    .sort((a, b) => (a.state ? ORDER.indexOf(a.state) : ORDER.length) - (b.state ? ORDER.indexOf(b.state) : ORDER.length));
  const go = (id: string | null) => {
    setBandId(id);
    setMessage('');
    setWhose({});
    setError(null);
  };
  // In one band only, its own page at once: the line on the song was about it.
  const first = about ?? (links.length === 1 ? links[0].band_id : null);
  React.useEffect(() => {
    if (open) go(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- where it opens, not where it goes
  }, [open]);
  const at = rows.length === 1 ? rows[0] : rows.find((r) => r.id === bandId) ?? null;
  const link = at?.link ?? null;
  const state = at?.state ?? null;
  const fields = song as SongFields;
  const mine = link?.song ? changesFor(link.base, fields, link.song) : [];
  const news = link?.song ? newsFrom(link.base, fields, link.song) : [];
  /** Signs on the words of mine that the band doesn't have: a proposal leaves them here. */
  const signs = asBandMarks(song.band_marks)?.signs;
  const signsStay = !!link?.song && !!signs?.length && !sameMarks({ signs }, { signs: asBandMarks(link.song.band_marks)?.signs });
  /** I touched them since I took it: mine stay, all of them. */
  const mineStay = !!link?.song && !!tidy({ ...asBandMarks(song.band_marks), bars: undefined }) && touchedMarks(asBandMarks((link.base as { band_marks?: unknown }).band_marks), asBandMarks(song.band_marks), samePart(link.base, fields, 'words'));
  const canSend = !!at && (!state || state === 'mine' || state === 'declined' || state === 'refused' || state === 'gone');

  /** One call at a time; what goes wrong is said here. */
  const run = async <T,>(ask: Promise<{ data: T | null; error: Error | null }>, wrong: string): Promise<T | null> => {
    setBusy(true);
    setError(null);
    const { data, error: e } = await ask;
    setBusy(false);
    if (e || !data) setError(userMessage(e, wrong));
    return e ? null : data;
  };
  const stale = () => {
    mySongsChanged();
    setError(t('The song changed while you were looking. Check it again.'));
  };
  const send = async () => {
    if (!at || busy) return;
    // No longer only mine, from the tap: the app may close before the answer comes, and the band has it.
    mayAskAgain(song.id);
    const data = await run(proposeSong(song.id, at.id, message, link?.song ?? null), t('Couldn’t send it. Try again.'));
    if (!data) return;
    if (data.status === 'conflict') return stale();
    if (data.status === 'linked') return setError(t('{band} already has a song with this title. Look at what’s different, then send yours.', { band: at.name }));
    showAppToast(data.status === 'added' ? t('{band} has your version now.', { band: at.name }) : t('Sent to {band}’s admins.', { band: at.name }), 'success');
    onClose();
  };
  const unanswered = news.filter((c) => c.clash && !whose[c.part]);
  const taken = news.filter((c) => (c.clash ? whose[c.part] === 'theirs' : true)).map((c) => c.part);
  const take = async (parts: SongPart[]) => {
    if (!link?.song || busy) return;
    const data = await run(takeBandSong(song.id, link.band_id, parts, link.song), t('Couldn’t save the song. Try again.'));
    if (!data) return;
    if (data.status === 'conflict') return stale();
    if (data.song) onSaved(data.song);
    onClose();
  };
  const withdraw = async () => {
    if (!at || !link?.proposal || busy) return;
    setBusy(true);
    setError(null);
    const { error: e } = await withdrawSongSuggestion(link.proposal.id);
    setBusy(false);
    // Answered meanwhile: the list says how.
    mySongsChanged();
    if (e) return setError(userMessage(e, t('Couldn’t withdraw it. Try again.')));
    showAppToast(t('{band}’s admins no longer see it.', { band: at.name }), 'success');
    onClose();
  };

  type BandRow = (typeof rows)[number];
  const sendLabel = (r: BandRow) => (r.admin ? (r.link?.song ? t('Update') : t('Add')) : t('Suggest'));
  /** What the line's button does. The band has it as mine: to its song; else to the page about it. */
  const action = (r: BandRow): { label: string; run: () => void } | null =>
    r.state === 'left'
      ? null
      : r.state === 'accepted' || r.state === 'same'
        ? { label: t('Open the song'), run: () => onOpenInBand(r.id, r.link!.source_song_id!) }
        : { label: r.state === 'news' || r.state === 'waiting' ? t('See') : sendLabel(r), run: () => go(r.id) };

  const footer = !at ? null : state === 'news' ? (
    <div className="flex flex-col gap-2">
    {unanswered.length > 0 && <ActionAbout>{t('Choose first: {part}', { part: partLabel(unanswered[0].part, t) })}</ActionAbout>}
    <div className="flex flex-wrap items-center gap-2 [&>*]:flex-[1_1_13rem]">
      <PillButton spoken={news.length === 1 ? t('Take their change') : t('Take their changes')} onClick={() => void take(taken)} loading={busy} disabled={unanswered.length > 0} className="!flex-[2_1_13rem]">
        {t('Take')}
      </PillButton>
      <PillButton variant="ghost" size="md" onClick={() => void take([])} disabled={busy}>{t('Keep mine', { context: 'version' })}</PillButton>
    </div>
    </div>
  ) : state === 'accepted' || state === 'same' ? (
    <PillButton variant="outline" onClick={() => onOpenInBand(at.id, link!.source_song_id!)}>{t('Open it in {band}', { band: at.name })}</PillButton>
  ) : state === 'waiting' ? (
    <PillButton variant="outline" onClick={() => void withdraw()} loading={busy}>{t('Withdraw suggestion')}</PillButton>
  ) : state === 'left' ? null : (
    <BottomAction tells words={sendLabel(at)} about={at.name} spoken={at.admin ? (link?.song ? t('Update {band}’s song', { band: at.name }) : t('Add to {band}', { band: at.name })) : t('Suggest to {band}', { band: at.name })} onClick={() => void send()} loading={busy} disabled={!canSend} />
  );
  const title = at
    ? at.name
    : links.length > 1
      ? t('In {count} bands', { count: links.length })
      : rows.length > 0 && rows.every((r) => r.admin)
        ? t('Add to a band')
        : t('Suggest to a band');
  const changes = state === 'news' ? news : canSend && link ? mine : [];

  return (
    <BwSheet
      open={open}
      onClose={() => !busy && onClose()}
      leaveGuard={{ dirty: open && !!message.trim(), busy: !!busy }}
      overline={song.title}
      title={title}
      tone="light"
      zIndex={160}
      portal
      footer={footer ?? undefined}
      headerAction={at && rows.length > 1 ? <IconButton label={t('All my bands')} icon={<ArrowLeft />} variant="outline" size="sm" onClick={() => !busy && go(null)} /> : undefined}
    >
      <div className="flex flex-col gap-5" data-testid="song-bands-sheet">
        {!rows.length && <p className="bw-body-md text-muted-foreground">{t('When you play in a band, you can suggest it from here.')}</p>}
        {!at && rows.length > 0 && (
          <ul aria-label={t('Your bands')} className="flex flex-col">
            {rows.map((r) => {
              const act = action(r);
              return (
                <li key={r.id} className="min-h-16 py-2 flex items-center gap-3 border-b border-border last:border-0">
                  <StateIcon state={r.state} className="w-5 h-5 shrink-0" />
                  <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <span className={ROW_TITLE}>{r.name}</span>
                    <span className="bw-body-sm text-muted-foreground">{r.state ? bandStateText(r.state, t) : t('Not there yet')}</span>
                  </span>
                  {act && (
                    <PillButton size="sm" variant="outline" fullWidth={false} onClick={act.run} aria-label={`${act.label} · ${r.name}`} className="relative shrink-0">
                      {act.label}
                    </PillButton>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {at && (
          <p className="flex items-center gap-3 bw-body-md">
            <StateIcon state={state} className="w-5 h-5 shrink-0" />
            <span className="flex-1 min-w-0">{state ? bandStateText(state, t) : t('Not there yet')}</span>
          </p>
        )}
        {state === 'accepted' && link && (
          <p className="bw-body-md">
            {link.proposal?.reviewer
              ? t('{name} accepted it on {date}. The whole band now plays it your way.', { name: link.proposal.reviewer, date: day(link.proposal.reviewed_at) })
              : t('The whole band now plays it your way.')}
          </p>
        )}
        {state === 'waiting' && link?.proposal && <p className="bw-body-md">{t('Sent on {date}. You can keep changing yours.', { date: day(link.proposal.created_at) })}</p>}
        {(state === 'declined' || state === 'refused') && link?.proposal?.reason && <p className="bw-body-md">{link.proposal.reason}</p>}
        {changes.length > 0 && link?.song && (
          <section className="flex flex-col gap-1">
            <h3 className="bw-label-sm text-muted-foreground">{state === 'news' ? t('What they changed') : t('What you changed')}</h3>
            <ul className="flex flex-col">
              {changes.map((c) => (
                <li key={c.part} className="min-h-11 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border last:border-0">
                  <span className="bw-label-md">{partLabel(c.part, t)}</span>
                  {state === 'news' && c.clash ? (
                    <span className="flex flex-wrap gap-2" role="group" aria-label={partLabel(c.part, t)}>
                      <Selector size="md" selected={whose[c.part] === 'mine'} onClick={() => setWhose((x) => ({ ...x, [c.part]: 'mine' }))}>
                        {isLong(c.part) ? t('Mine') : t('Mine · {value}', { value: shortValue(fields, c.part) })}
                      </Selector>
                      <Selector size="md" selected={whose[c.part] === 'theirs'} onClick={() => setWhose((x) => ({ ...x, [c.part]: 'theirs' }))}>
                        {isLong(c.part) ? t('The band’s') : t('The band’s · {value}', { value: shortValue(link.song!, c.part) })}
                      </Selector>
                    </span>
                  ) : state === 'news' ? <PartValue part={c.part} from={fields} to={link.song!} /> : <PartValue part={c.part} from={link.song!} to={fields} />}
                </li>
              ))}
              {state !== 'news' && signsStay && <li className="min-h-11 py-2 flex items-center bw-body-sm text-muted-foreground" data-signs-stay>{t('Your signs stay in your song')}</li>}
              {state === 'news' && mineStay && <li className="min-h-11 py-2 flex items-center bw-body-sm text-muted-foreground" data-signs-stay>{t('Your own signs stay')}</li>}
            </ul>
          </section>
        )}
        {canSend && !at?.admin && (
          <label className="flex flex-col gap-1 px-4 py-3 rounded-[20px] bg-field border border-border focus-within:border-foreground">
            <span className="bw-label-sm text-muted-foreground">{t('Message (optional)')}</span>
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={2} maxLength={1000} className="w-full bg-transparent outline-none bw-body-lg resize-none" />
          </label>
        )}
        {error && <FormError>{error}</FormError>}
      </div>
    </BwSheet>
  );
};
