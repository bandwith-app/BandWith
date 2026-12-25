import React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton, Selector } from '@/app/components/bw/Form';
import { Check, ChevronRight } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useBand } from '@/lib/BandContext';
import { intlLocale, useT } from '@/lib/i18n';
import { showAppToast } from '@/lib/appToast';
import { userMessage } from '@/lib/userError';
import type { Song } from '@/lib/services/songs';
import { mySongsChanged, proposeSong, stateOfLink, takeBandSong, type SongLink } from '@/lib/services/mySongs';
import { changesFor, newsFrom, type SongFields, type SongPart } from '@/lib/mySongs/versions';
import { PartValue, partLabel, isLong, shortValue } from './PartValue';
import { bandStateText, mainLink, ORDER, StateIcon, stateText } from './state';

const day = (iso?: string | null) => (iso ? new Intl.DateTimeFormat(intlLocale(), { day: 'numeric', month: 'short' }).format(new Date(iso)) : '');

/** My song's line on its page: where it stands, and the way to propose it. */
export const SongStateRow: React.FC<{ song: Song; links: SongLink[]; onOpen: () => void; canPropose: boolean }> = ({ song, links, onOpen, canPropose }) => {
  const t = useT();
  const main = mainLink(links, song);
  const text = main ? stateText(main.state, main.link.band_name, t) : t('Only you see this song');
  const body = (
    <>
      <StateIcon state={main?.state ?? null} className="w-5 h-5 shrink-0" />
      <span className="flex-1 min-w-0 bw-body-md truncate">{text}</span>
    </>
  );
  const look = 'w-full min-h-11 px-4 py-1 rounded-[20px] bg-card text-card-foreground flex items-center gap-3 text-left';
  if (!canPropose && !main) return <div className={look}>{body}</div>;
  return (
    <button type="button" onClick={onOpen} aria-haspopup="dialog" className={look} data-testid="my-song-state">
      {body}
      <span className="shrink-0 bw-label-sm">{links.length > 1 ? t('{count} bands', { count: links.length }) : main?.state === 'news' ? t('See') : main ? null : t('Propose')}</span>
      <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
    </button>
  );
};

/** One song and my bands: what each has, and one thing to do with the picked one. */
export const SongBandsSheet: React.FC<{
  open: boolean;
  song: Song;
  links: SongLink[];
  onClose: () => void;
  onSaved: (song: Song) => void;
  onOpenInBand: (bandId: string, songId: string) => void;
}> = ({ open, song, links, onClose, onSaved, onOpenInBand }) => {
  const t = useT();
  const { bands } = useBand();
  const [picked, setPicked] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState('');
  /** Parts both of us changed: whose stays. */
  const [whose, setWhose] = React.useState<Partial<Record<SongPart, 'mine' | 'theirs'>>>({});
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const linkOf = (id: string) => links.find((l) => l.band_id === id) ?? null;
  // The one that needs me first; the bands without it last.
  const rank = (l: SongLink | null) => (l ? ORDER.indexOf(stateOfLink(l, song)) : ORDER.length);
  const rows = [
    ...bands.map((b) => ({ id: b.id, name: b.name, admin: b.user_role === 'admin', link: linkOf(b.id) })),
    ...links.filter((l) => !bands.some((b) => b.id === l.band_id)).map((l) => ({ id: l.band_id, name: l.band_name, admin: false, link: l as SongLink | null })),
  ].sort((a, b) => rank(a.link) - rank(b.link));
  React.useEffect(() => {
    if (!open) return;
    setPicked(null);
    setMessage('');
    setWhose({});
    setError(null);
  }, [open]);
  const at = rows.find((r) => r.id === picked) ?? (rows.length === 1 || rows[0]?.link ? rows[0] : null);
  const link = at?.link ?? null;
  const state = link ? stateOfLink(link, song) : null;
  const fields = song as SongFields;
  const mine = link?.song ? changesFor(link.base, fields, link.song) : [];
  const news = link?.song ? newsFrom(link.base, fields, link.song) : [];
  const canSend = !!at && (!link || state === 'mine' || state === 'declined' || state === 'gone');

  const send = async () => {
    if (!at || busy) return;
    setBusy(true);
    setError(null);
    const { data, error: e } = await proposeSong(song.id, at.id, message, link?.song ?? null);
    setBusy(false);
    if (e || !data) return setError(userMessage(e, t('Couldn’t send it. Try again.')));
    if (data.status === 'conflict') {
      mySongsChanged();
      return setError(t('The song changed while you were looking. Check it again.'));
    }
    showAppToast(data.status === 'added' ? t('{band} has your version now.', { band: at.name }) : t('Sent to {band}’s admins.', { band: at.name }), 'success');
    onClose();
  };
  const unanswered = news.filter((c) => c.clash && !whose[c.part]);
  const taken = news.filter((c) => (c.clash ? whose[c.part] === 'theirs' : true)).map((c) => c.part);
  const take = async (parts: SongPart[]) => {
    if (!link?.song || busy) return;
    setBusy(true);
    setError(null);
    const { data, error: e } = await takeBandSong(song.id, link.band_id, parts);
    setBusy(false);
    if (e || !data) return setError(userMessage(e, t('Couldn’t save the song. Try again.')));
    onSaved(data);
    onClose();
  };

  const footer =
    state === 'news' ? (
      <div className="flex flex-col gap-2">
        <PillButton onClick={() => void take(taken)} loading={busy} disabled={unanswered.length > 0}>
          {unanswered.length > 0 ? t('Choose the {part} first', { part: partLabel(unanswered[0].part, t).toLowerCase() }) : news.length === 1 ? t('Take their change') : t('Take their changes')}
        </PillButton>
        <PillButton variant="ghost" size="md" onClick={() => void take([])} disabled={busy}>{t('Keep mine')}</PillButton>
      </div>
    ) : (state === 'accepted' || state === 'same') && link?.source_song_id ? (
      <PillButton variant="outline" onClick={() => onOpenInBand(link.band_id, link.source_song_id!)}>{t('Open it in {band}', { band: link.band_name })}</PillButton>
    ) : state === 'waiting' || state === 'left' ? null : (
      <PillButton onClick={() => void send()} loading={busy} disabled={!canSend}>
        {!at ? t('Choose a band') : at.admin ? (link?.song ? t('Update {band}’s song', { band: at.name }) : t('Add to {band}', { band: at.name })) : t('Propose to {band}', { band: at.name })}
      </PillButton>
    );
  const title = links.length > 1
    ? t('In {count} bands', { count: links.length })
    : state === 'accepted' || state === 'same'
      ? t('In the band')
      : state === 'news'
        ? t('What’s new')
        : state === 'waiting'
          ? t('Waiting')
          : at?.admin || (rows.length > 0 && rows.every((r) => r.admin))
            ? t('Add to a band')
            : t('Propose to a band');
  const changes = state === 'news' ? news : canSend && link ? mine : [];

  return (
    <BwSheet open={open} onClose={() => !busy && onClose()} overline={song.title} title={title} tone="light" zIndex={160} portal footer={footer ?? undefined}>
      <div className="flex flex-col gap-5" data-testid="song-bands-sheet">
        {!rows.length && <p className="bw-body-md text-muted-foreground">{t('When you play in a band, you can propose it from here.')}</p>}
        <ul role="radiogroup" aria-label={t('Your bands')} className="flex flex-col gap-2">
          {rows.map((r) => {
            const on = at?.id === r.id;
            const s = r.link ? stateOfLink(r.link, song) : null;
            return (
              <li key={r.id}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setPicked(r.id)}
                  className={cn('w-full min-h-14 px-4 py-2 rounded-[20px] border-2 text-left flex items-center gap-3', on ? 'border-foreground' : 'border-border')}
                >
                  <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <span className="bw-label-md truncate">{r.name}</span>
                    <span className="bw-body-sm text-muted-foreground">
                      {s ? bandStateText(s, t) : t('Not there yet')}
                    </span>
                  </span>
                  {on && <Check className="w-5 h-5 shrink-0" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
        {state === 'accepted' && link && (
          <p className="bw-body-md">
            {link.proposal?.reviewer
              ? t('{name} accepted it on {date}. The whole band now plays it your way.', { name: link.proposal.reviewer, date: day(link.proposal.reviewed_at) })
              : t('The whole band now plays it your way.')}
          </p>
        )}
        {state === 'waiting' && link?.proposal && <p className="bw-body-md">{t('Sent on {date}. You can keep changing yours.', { date: day(link.proposal.created_at) })}</p>}
        {state === 'declined' && link?.proposal?.reason && <p className="bw-body-md">{link.proposal.reason}</p>}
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
