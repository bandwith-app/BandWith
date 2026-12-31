import React from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { LIST_TITLE } from '@/app/components/home/HomeLabel';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton, PillWords } from '@/app/components/bw/Form';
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
import { listSongSuggestions, reviewSongSuggestion } from '@/lib/services/songSuggestions';
import type { SongSuggestion } from '@/lib/songSuggestions';
import { authorName } from '@/lib/formerMember';
import { listWords } from '@/lib/listWords';
import { PractiseForSheet } from './PractiseForSheet';
import { useOptionalBand } from '@/lib/BandContext';
import { useBandFlag } from '@/lib/flags';
import { lockGate } from '@/lib/liveLock';
import { isKeepable } from '@/lib/offline/keptActions';
import { answeredHere } from '@/app/hooks/useAnsweredHere';
import { tickWords } from '@/lib/tickWords';
import { userMessage } from '@/lib/userError';
import { newUuid } from '@/lib/uuid';

export interface Asked {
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
export const ROW = 'w-full min-h-14 px-3 py-2 rounded-2xl text-left flex items-center gap-3 hover:bg-foreground/[0.04] active:bg-foreground/[0.08]';

/**
 * Song options › "Ask to practice": the whole band or some of it, with a few words. The song goes in
 * their To practice (Home, the Repertoire, the song's own page) with a notification that opens it.
 * Asked already: who practiced it and who hasn't yet.
 * A member suggested it (371): the same sheet with the whole band and their words already in, to send or not now.
 * `ideas`: theirs, when they are at hand; else they are read as it opens.
 */
export const AskToPractiseSheet: React.FC<{ open: boolean; song: Asked; onClose: () => void; ideas?: SongSuggestion[] }> = ({ open, song, onClose, ideas: given }) => {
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
  const [busy, setBusy] = React.useState<null | 'send' | 'no'>(null);
  const [ideas, setIdeas] = React.useState<SongSuggestion[]>([]);
  /** Picked or written here: an idea that is read later doesn't write over it. */
  const touched = React.useRef(false);
  /** As the sheet offered it: anything else was picked or written here, and closing asks first. */
  const [offered, setOffered] = React.useState<{ words: string; picked: Set<string> }>({ words: '', picked: new Set() });
  /** Their words come before the names. Not when somebody is writing already: the field would move under them. */
  const [first, setFirst] = React.useState(false);
  const givenNow = React.useRef(given);
  givenNow.current = given;
  /** As they are on the screen now: the people, the ideas, and whether they were read since it opened. */
  const now = React.useRef<{ people: Person[]; ideas: SongSuggestion[]; ready: boolean; busy: boolean }>({ people: [], ideas: [], ready: false, busy: false });
  now.current.busy = !!busy;
  /** The ideas waiting on the song. What was picked or written here stays. False: nothing new. */
  const take = React.useCallback((next: SongSuggestion[]) => {
    const was = now.current.ideas;
    if (was.length === next.length && next.every((s) => was.some((w) => w.id === s.id))) return false;
    now.current.ideas = next;
    setIdeas(next);
    if (touched.current) return true;
    setFirst(next.length > 0);
    const as = { picked: new Set(next.length ? now.current.people.map((p) => p.id) : []), words: [...new Set(next.map((s) => s.message?.trim()).filter(Boolean))].join(' · ').slice(0, 300) };
    setOffered(as);
    setPicked(as.picked);
    setWords(as.words);
    return true;
  }, []);
  /** Null: couldn't be read. */
  const readIdeas = React.useCallback(
    () => listSongSuggestions(song.band_id, { status: 'pending', songId: song.id }).then(({ data }) => data?.filter((s) => s.kind === 'practice' && !answeredHere(userId).includes(s.id)) ?? null, () => null),
    [song.band_id, song.id, userId],
  );
  /** Null: couldn't be read. */
  const read = React.useCallback(
    () => getBandMembersForChat(song.band_id).then(({ data, error }) => (error || !data ? null : (data as Person[])), () => null),
    [song.band_id],
  );
  React.useEffect(() => {
    if (!open) return;
    setPicked(new Set());
    setWords('');
    setOffered({ words: '', picked: new Set() });
    setBusy(null);
    setIdeas([]);
    now.current = { people: [], ideas: [], ready: false, busy: false };
    touched.current = false;
    setFirst(false);
    let alive = true;
    // No signal: the band as this device has it.
    const kept = (): Person[] =>
      (known.current?.id === song.band_id ? known.current?.members ?? [] : []).flatMap((m) => (m.user_id && m.user_id !== userId ? [{ ...m.profile, id: m.user_id, instrument: m.instrument }] : []));
    // Who practiced since this page was opened.
    bandNotesChanged(song.band_id);
    const waiting = givenNow.current ? Promise.resolve(null) : readIdeas();
    const here = read().then((all) => {
      const band = all ?? kept();
      if (alive) {
        now.current.people = band;
        setPeople(band);
      }
    });
    void Promise.all([here, waiting]).then(([, asked]) => {
      if (!alive) return;
      take(givenNow.current ?? asked ?? []);
      now.current.ready = true;
    });
    return () => {
      alive = false;
    };
  }, [open, song.band_id, song.id, userId, read, readIdeas, take]);
  const changed = () => showAppToast(t('The suggestions changed meanwhile. Check before you send.'));
  // Another idea on the song, one taken back or answered by somebody else, while it is open.
  const givenIds = given?.map((s) => s.id).join();
  React.useEffect(() => {
    if (open && now.current.ready && !now.current.busy && givenNow.current && take(givenNow.current)) changed();
  }, [givenIds]); // eslint-disable-line react-hooks/exhaustive-deps

  const mine = notes.filter((n) => isAsk(n) && !n.onlyMe && n.songId === song.id);
  const list = people ?? [];
  const answer = (id: string) => {
    const a = mine.flatMap((n) => n.assignees).filter((x) => x.userId === id);
    return a.length ? (a.every((x) => x.practisedAt) ? 'done' : 'waiting') : null;
  };
  const all = list.length > 0 && picked.size === list.length;
  const pick = (next: Set<string>) => {
    touched.current = true;
    setPicked(next);
  };
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    pick(next);
  };
  const chosen = list.filter((p) => picked.has(p.id));
  const dirty = words.trim() !== offered.words.trim() || picked.size !== offered.picked.size || [...picked].some((id) => !offered.picked.has(id));
  const about = !chosen.length ? t('Choose who') : all ? t('To the whole band') : chosen.length === 1 ? t('To {name}', { name: personName(chosen[0], '') }) : t('To {count} people', { count: chosen.length });

  /** The ideas waiting, read again before they are answered: an author whose idea isn't among them would never hear. No signal: those on the screen. */
  const moved = async () => {
    const fresh = await Promise.race([readIdeas(), new Promise<null>((r) => window.setTimeout(() => r(null), 4000))]);
    if (!fresh || !take(fresh)) return false;
    setBusy(null);
    changed();
    return true;
  };
  const send = async () => {
    if (busy || !chosen.length || !userId || lockGate()) return;
    setBusy('send');
    if (await moved()) return;
    const at = new Date();
    const note: RehearsalNote = {
      id: newUuid(), bandId: song.band_id, eventId: '', date: at.toISOString().slice(0, 10), sessionId: null, songId: song.id, songTitle: song.title,
      // A note says something: with no words, the plain "Review", never shown (noteHeadline).
      preset: words.trim() ? null : 'review', section: null, body: words.trim() || null, scope: 'members', status: 'open', markedAtS: null, createdBy: userId, okBy: null, okAt: null,
      createdAt: at.toISOString(), assignees: chosen.map((p) => ({ userId: p.id, practisedAt: null })),
      ...(ideas.length ? { ideas: ideas.map((s) => s.id) } : {}),
    };
    const { error, status, people: went } = await saveNote(note, [], { isNew: true }).catch((e: unknown): Awaited<ReturnType<typeof saveNote>> => ({ error: e }));
    const got = went ? chosen.filter((p) => went.includes(p.id)) : chosen;
    const to = got.length === 1 ? personName(got[0], '') : null;
    if (!error) {
      bandNotesChanged(song.band_id);
      setBusy(null);
      showAppToast(to ? t('Sent to {name}.', { name: to }) : t('Sent to {count} people.', { count: got.length }), 'success');
      onClose();
      return;
    }
    // No signal, or no answer: kept here, and it goes by itself. The same id: never sent twice.
    // Busy until then: the ideas leave the list as the ask is kept, and that is no news to tell.
    if ((isKeepable(error) || status === 0 || status === 503) && (await add(note))) {
      setBusy(null);
      showAppToast(t('Saved on this device. They’re told when you’re back online.'), 'success');
      onClose();
      return;
    }
    setBusy(null);
    showAppToast(userMessage(error, t('Not sent. Try again.')), 'error');
    // Refused: maybe the people picked are no longer in the band. They are read again.
    void read().then((band) => {
      if (!band) return;
      now.current.people = band;
      setPeople(band);
      setPicked((was) => new Set([...was].filter((id) => band.some((p) => p.id === id))));
    });
  };

  const names = (of: SongSuggestion[]) => listWords([...new Set(of.map((s) => authorName(s.created_by, s.author, t('Member'), t('Former member'))))]);
  const by = names(ideas);
  const notNow = async () => {
    if (busy || lockGate()) return;
    setBusy('no');
    if (await moved()) return;
    const told: SongSuggestion[] = [];
    let left = ideas;
    let failed: unknown = null;
    for (const s of ideas) {
      const { error } = await reviewSongSuggestion(s, 'reject');
      // Answered or taken back meanwhile (55000): nothing left to say to that one.
      if (error && (error as { code?: string }).code !== '55000') {
        failed = error;
        continue;
      }
      if (!error) told.push(s);
      left = left.filter((x) => x !== s);
    }
    setBusy(null);
    now.current.ideas = left;
    setIdeas(left);
    if (failed) return showAppToast(userMessage(failed, t('Could not save the review.')), 'error');
    showAppToast(told.length > 1 ? t('{names} will see your answer.', { names: names(told) }) : told.length ? t('{name} will see your answer.', { name: names(told) }) : t('This suggestion isn’t waiting any more.'), told.length ? 'success' : 'info');
    onClose();
  };

  const wordsField = (
    <PillWords label={t('A few words (optional)')} value={words} onWords={(next) => {
      touched.current = true;
      setWords(next);
    }} maxLength={300} placeholder={t('e.g. Listen to the ending')} />
  );
  return (
    <BwSheet
      open={open}
      onClose={() => !busy && onClose()}
      leaveGuard={{ dirty, busy: !!busy }}
      overline={song.title}
      title={t('Ask to practice')}
      tone="light"
      zIndex={160}
      portal
      closesAnywhere
      className="bw-sheet-roomy"
      footer={
        <div className="w-full flex flex-col gap-2">
          <BottomAction tells words={t('Send')} about={about} icon={<Send className="w-4 h-4" />} onClick={() => void send()} disabled={!chosen.length || !!busy} loading={busy === 'send'} />
          {ideas.length > 0 && <PillButton size="md" variant="outline" onClick={() => void notNow()} disabled={!!busy} loading={busy === 'no'}>{t('Not now')}</PillButton>}
        </div>
      }
    >
      <div className="@container flex flex-col gap-5">
        {ideas.length > 0 && (
          <p className="bw-body-lg break-words" data-idea>
            {ideas.length > 1 ? t('{names} suggest the band practices it.', { names: by }) : t('{name} suggests the band practices it.', { name: by })}
          </p>
        )}
        {/* What they say comes first: it is what goes to everybody. */}
        {/* A phone on its side, or larger text, has room for one thing: who. How it works comes under it. */}
        {first ? wordsField : <p className="bw-body-md text-muted-foreground [@media(max-height:520px)]:order-1 [.bw-large-text_&]:order-1">{t('They get a notification that opens the song. It stays in their To practice until they mark it practiced.')}</p>}
        {!people && <p className="bw-body-md text-muted-foreground" role="status">{t('Loading…')}</p>}
        {people?.length === 0 && <p className="bw-body-md">{t('Nobody else is in the band yet.')}</p>}
        {list.length > 0 && (
        // Side by side where there is room: on the half folded Duo two of them showed at a time.
        <ul className="grid grid-cols-1 @min-[560px]:grid-cols-2 gap-1 -mx-2" aria-label={t('Who')}>
          <li className="col-span-full">
            <button type="button" role="checkbox" aria-checked={all} onClick={() => pick(all ? new Set() : new Set(list.map((p) => p.id)))} className={ROW}>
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
                  <span className={cn('flex-1 min-w-0 flex flex-col', tickWords(on))}>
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
        {!first && wordsField}
      </div>
    </BwSheet>
  );
};

/** The row for Song options, and its sheet. Who isn't an admin: for themselves, or an idea for the band. */
export function useAskToPractise(song: Asked | null | undefined, isAdmin: boolean): { row: SheetAction[]; sheet: React.ReactNode } {
  const t = useT();
  const userId = useOptionalAuth()?.user?.id;
  const [open, setOpen] = React.useState(false);
  const band = useOptionalBand()?.selectedBand as { id?: string; members?: Array<{ user_id?: string }> } | null | undefined;
  const flag = useBandFlag(song?.band_id ?? null, 'rehearsal_notes');
  // Only suggested yet, or put away: the band doesn't play it.
  const can = flag && !!song && song.status !== 'suggested' && song.status !== 'archived';
  const { notes } = useBandNotes(song?.band_id, userId, can);
  if (!song || !can) return { row: [], sheet: null };
  const asks = notes.filter((n) => isAsk(n) && n.songId === song.id);
  // Who left the band since isn't counted.
  const here = band?.id === song.band_id && band?.members?.length ? new Set(band.members.map((m) => m.user_id)) : null;
  const asked = asks.filter((n) => !n.onlyMe).flatMap((n) => n.assignees).filter((a) => !here || here.has(a.userId));
  const done = asked.filter((a) => a.practisedAt).length;
  const kept = !isAdmin && asks.some((n) => n.assignees.some((a) => a.userId === userId && !a.practisedAt));
  const hint = kept ? t('In your To practice') : !isAdmin ? t('Only for you, or for the band') : asked.length ? t('{done} of {count} practiced it', { done, count: asked.length }) : t('The whole band, or only some');
  return {
    row: [{
      key: 'ask-practise',
      label: t('Ask to practice'),
      hint,
      icon: <Music />,
      more: true,
      onSelect: () => {
        if (!lockGate(() => setOpen(true))) setOpen(true);
      },
    }],
    sheet: isAdmin ? <AskToPractiseSheet open={open} song={song} onClose={() => setOpen(false)} /> : <PractiseForSheet open={open} song={song} onClose={() => setOpen(false)} />,
  };
}
