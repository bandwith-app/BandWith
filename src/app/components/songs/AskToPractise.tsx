import React from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { LIST_TITLE } from '@/app/components/home/HomeLabel';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillField } from '@/app/components/bw/Form';
import type { SheetAction } from '@/app/components/bw/Sheets';
import { Check, Music, Send } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useT } from '@/lib/i18n';
import { instrumentText } from '@/lib/instruments';
import { personName } from '@/lib/personName';
import { showAppToast } from '@/lib/appToast';
import { getBandMembersForChat } from '@/lib/services/bands';
import { saveNote } from '@/lib/services/rehearsalNotes';
import { bandNotesChanged, useBandNotes } from '@/app/components/event/useBandNotes';
import { isAsk, type RehearsalNote } from '@/lib/rehearsalNotes';
import { useOptionalBand } from '@/lib/BandContext';
import { useBandFlag } from '@/lib/flags';
import { lockGate } from '@/lib/liveLock';
import { isKeepable } from '@/lib/offline/keptActions';
import { tickWords } from '@/lib/tickWords';
import { userMessage } from '@/lib/userError';

interface Asked {
  id: string;
  band_id: string;
  title: string;
  status?: string | null;
}
type Person = { id: string; full_name?: string; email?: string; instrument?: string };

const TickBox: React.FC<{ on: boolean }> = ({ on }) => (
  <span aria-hidden className={cn('w-6 h-6 shrink-0 rounded-[8px] border-2 flex items-center justify-center', on ? 'bg-foreground border-foreground text-background' : 'border-foreground/40')}>
    {on && <Check className="w-4 h-4" />}
  </span>
);
const ROW = 'w-full min-h-14 px-3 py-2 rounded-2xl text-left flex items-center gap-3 hover:bg-foreground/[0.04] active:bg-foreground/[0.08]';

/**
 * Song options › "Ask to practice": the whole band or some of it, with a few words. The song goes in
 * their To practice (Home, the Repertoire, the song's own page) with a notification that opens it.
 * Asked already: who practiced it and who hasn't yet.
 */
export const AskToPractiseSheet: React.FC<{ open: boolean; song: Asked; onClose: () => void }> = ({ open, song, onClose }) => {
  const t = useT();
  const userId = useOptionalAuth()?.user?.id;
  const { notes, add } = useBandNotes(song.band_id, userId, open);
  const band = useOptionalBand()?.selectedBand as { id?: string; members?: Array<{ user_id?: string; instrument?: string; profile?: Omit<Person, 'id' | 'instrument'> }> } | null | undefined;
  const known = React.useRef(band);
  known.current = band;
  /** null: not read yet. */
  const [people, setPeople] = React.useState<Person[] | null>(null);
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [words, setWords] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  /** Null: couldn't be read. */
  const read = React.useCallback(
    () => getBandMembersForChat(song.band_id).then(({ data, error }) => (error || !data ? null : (data as Person[])), () => null),
    [song.band_id],
  );
  React.useEffect(() => {
    if (!open) return;
    setPicked(new Set());
    setWords('');
    let alive = true;
    // No signal: the band as this device has it.
    const kept = (): Person[] =>
      (known.current?.id === song.band_id ? known.current?.members ?? [] : []).flatMap((m) => (m.user_id && m.user_id !== userId ? [{ ...m.profile, id: m.user_id, instrument: m.instrument }] : []));
    // Who practiced since this page was opened.
    bandNotesChanged(song.band_id);
    void read().then((all) => alive && setPeople(all ?? kept()));
    return () => {
      alive = false;
    };
  }, [open, song.band_id, userId, read]);

  const mine = notes.filter((n) => isAsk(n) && n.songId === song.id);
  const list = people ?? [];
  const answer = (id: string) => {
    const a = mine.flatMap((n) => n.assignees).filter((x) => x.userId === id);
    return a.length ? (a.every((x) => x.practisedAt) ? 'done' : 'waiting') : null;
  };
  const all = list.length > 0 && picked.size === list.length;
  const toggle = (id: string) =>
    setPicked((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const chosen = list.filter((p) => picked.has(p.id));
  const about = !chosen.length ? t('Choose who') : all ? t('To the whole band') : chosen.length === 1 ? t('To {name}', { name: personName(chosen[0], '') }) : t('To {count} people', { count: chosen.length });

  const send = async () => {
    if (busy || !chosen.length || !userId || lockGate()) return;
    setBusy(true);
    const now = new Date();
    const note: RehearsalNote = {
      id: crypto.randomUUID(), bandId: song.band_id, eventId: '', date: now.toISOString().slice(0, 10), sessionId: null, songId: song.id, songTitle: song.title,
      // A note says something: with no words, the plain "Review", never shown (noteHeadline).
      preset: words.trim() ? null : 'review', section: null, body: words.trim() || null, scope: 'members', status: 'open', markedAtS: null, createdBy: userId, okBy: null, okAt: null,
      createdAt: now.toISOString(), assignees: chosen.map((p) => ({ userId: p.id, practisedAt: null })),
    };
    const { error, status, people: went } = await saveNote(note, [], { isNew: true }).catch((e: unknown): Awaited<ReturnType<typeof saveNote>> => ({ error: e }));
    setBusy(false);
    const got = went ? chosen.filter((p) => went.includes(p.id)) : chosen;
    const to = got.length === 1 ? personName(got[0], '') : null;
    if (!error) {
      bandNotesChanged(song.band_id);
      showAppToast(to ? t('Sent to {name}.', { name: to }) : t('Sent to {count} people.', { count: got.length }), 'success');
      onClose();
      return;
    }
    // No signal, or no answer: kept here, and it goes by itself. The same id: never sent twice.
    if ((isKeepable(error) || status === 0 || status === 503) && (await add(note))) {
      showAppToast(t('Saved on this device. They’re told when you’re back online.'), 'success');
      onClose();
      return;
    }
    showAppToast(userMessage(error, t('Not sent. Try again.')), 'error');
    // Refused: maybe the people picked are no longer in the band. They are read again.
    void read().then((now) => {
      if (!now) return;
      setPeople(now);
      setPicked((was) => new Set([...was].filter((id) => now.some((p) => p.id === id))));
    });
  };

  return (
    <BwSheet
      open={open}
      onClose={() => !busy && onClose()}
      overline={song.title}
      title={t('Ask to practice')}
      tone="light"
      zIndex={160}
      portal
      footer={<BottomAction tells words={t('Send')} about={about} icon={<Send className="w-4 h-4" />} onClick={() => void send()} disabled={!chosen.length} loading={busy} />}
    >
      <div className="flex flex-col gap-5">
        <p className="bw-body-md text-muted-foreground">{t('They get a notification that opens the song. It stays in their To practice until they mark it practiced.')}</p>
        {!people && <p className="bw-body-md text-muted-foreground" role="status">{t('Loading…')}</p>}
        {people?.length === 0 && <p className="bw-body-md">{t('Nobody else is in the band yet.')}</p>}
        {list.length > 0 && (
        <ul className="flex flex-col gap-1 -mx-2" aria-label={t('Who')}>
          <li>
            <button type="button" role="checkbox" aria-checked={all} onClick={() => setPicked(all ? new Set() : new Set(list.map((p) => p.id)))} className={ROW}>
              <TickBox on={all} />
              <span className={cn(LIST_TITLE, 'flex-1 min-w-0', tickWords(all))}>{t('The whole band')}</span>
            </button>
          </li>
          {list.map((p) => {
            const on = picked.has(p.id);
            const said = answer(p.id);
            return (
              <li key={p.id}>
                <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(p.id)} className={ROW}>
                  <TickBox on={on} />
                  <span className={cn('flex-1 min-w-0 flex flex-col', tickWords(on || !!said))}>
                    <span className={LIST_TITLE}>{personName(p, '')}</span>
                    {p.instrument && <span className="bw-body-sm text-muted-foreground">{instrumentText(p.instrument)}</span>}
                  </span>
                  {said && (
                    <span className="shrink-0 flex items-center gap-1.5 bw-label-sm">
                      {said === 'done' && <Check className="w-4 h-4" aria-hidden />}
                      {said === 'done' ? t('Practiced') : t('Not yet')}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        )}
        <PillField label={t('A few words (optional)')} value={words} onChange={(e) => setWords(e.target.value)} maxLength={300} placeholder={t('e.g. Listen to the ending')} />
      </div>
    </BwSheet>
  );
};

/** The row for Song options, and its sheet. */
export function useAskToPractise(song: Asked | null | undefined, on: boolean): { row: SheetAction[]; sheet: React.ReactNode } {
  const t = useT();
  const userId = useOptionalAuth()?.user?.id;
  const [open, setOpen] = React.useState(false);
  const band = useOptionalBand()?.selectedBand as { id?: string; members?: Array<{ user_id?: string }> } | null | undefined;
  const flag = useBandFlag(song?.band_id ?? null, 'rehearsal_notes');
  // Only suggested yet, or put away: the band doesn't play it.
  const can = on && flag && !!song && song.status !== 'suggested' && song.status !== 'archived';
  const { notes } = useBandNotes(song?.band_id, userId, can);
  if (!song || !can) return { row: [], sheet: null };
  // Who left the band since isn't counted.
  const here = band?.id === song.band_id && band?.members?.length ? new Set(band.members.map((m) => m.user_id)) : null;
  const asked = notes.filter((n) => isAsk(n) && n.songId === song.id).flatMap((n) => n.assignees).filter((a) => !here || here.has(a.userId));
  const done = asked.filter((a) => a.practisedAt).length;
  return {
    row: [{
      key: 'ask-practise',
      label: t('Ask to practice'),
      hint: asked.length ? t('{done} of {count} practiced it', { done, count: asked.length }) : t('The whole band, or only some'),
      icon: <Music />,
      more: true,
      onSelect: () => {
        if (!lockGate(() => setOpen(true))) setOpen(true);
      },
    }],
    sheet: <AskToPractiseSheet open={open} song={song} onClose={() => setOpen(false)} />,
  };
}
