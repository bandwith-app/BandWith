import React from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { PillWords } from '@/app/components/bw/Form';
import { BwSheet } from '@/app/components/bw/Screen';
import { LIST_TITLE } from '@/app/components/home/HomeLabel';
import { Send } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { bandNotesChanged, useBandNotes } from '@/app/components/event/useBandNotes';
import { useOptionalAuth } from '@/lib/AuthContext';
import { showAppToast } from '@/lib/appToast';
import { useT } from '@/lib/i18n';
import { lockGate } from '@/lib/liveLock';
import { isKeepable } from '@/lib/offline/keptActions';
import type { RehearsalNote } from '@/lib/rehearsalNotes';
import { saveNote } from '@/lib/services/rehearsalNotes';
import { listSongSuggestions, suggestSongChange } from '@/lib/services/songSuggestions';
import { tickWords } from '@/lib/tickWords';
import { userMessage } from '@/lib/userError';
import { newUuid } from '@/lib/uuid';
import { ROW, type Asked } from './AskToPractise';

const Dot: React.FC<{ on: boolean }> = ({ on }) => (
  <span aria-hidden className={cn('w-6 h-6 shrink-0 rounded-full border-2 flex items-center justify-center', on ? 'border-foreground' : 'border-foreground/40')}>
    {on && <span className="w-3 h-3 rounded-full bg-foreground" />}
  </span>
);

/**
 * Song options › "Ask to practice" for who isn't an admin (371): only for me, and it goes in my To practice with
 * nobody told; or an idea for the band, which an admin sends.
 */
export const PractiseForSheet: React.FC<{ open: boolean; song: Asked; onClose: () => void }> = ({ open, song, onClose }) => {
  const t = useT();
  const userId = useOptionalAuth()?.user?.id;
  const { notes, add } = useBandNotes(song.band_id, userId, open);
  const [band, setBand] = React.useState(false);
  const [words, setWords] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  /** An idea of mine on this song is with the admins already. */
  const [waiting, setWaiting] = React.useState(false);
  const rows = React.useRef<Array<HTMLButtonElement | null>>([]);
  React.useEffect(() => {
    if (!open || !userId) return;
    setBand(false);
    setWords('');
    setWaiting(false);
    let alive = true;
    void listSongSuggestions(song.band_id, { status: 'pending', createdBy: userId, songId: song.id }).then(({ data }) => alive && setWaiting(!!data?.some((s) => s.kind === 'practice')), () => {});
    return () => {
      alive = false;
    };
  }, [open, song.band_id, song.id, userId]);
  const kept = notes.some((n) => n.onlyMe && n.songId === song.id && n.assignees.some((a) => a.userId === userId && !a.practisedAt));

  const forMe = async () => {
    const now = new Date();
    const note: RehearsalNote = {
      id: newUuid(), bandId: song.band_id, eventId: '', date: now.toISOString().slice(0, 10), sessionId: null, songId: song.id, songTitle: song.title,
      preset: words.trim() ? null : 'review', section: null, body: words.trim() || null, scope: 'members', status: 'open', markedAtS: null, createdBy: userId!, okBy: null, okAt: null,
      createdAt: now.toISOString(), assignees: [{ userId: userId!, practisedAt: null }], onlyMe: true,
    };
    const { error, status } = await saveNote(note, [], { isNew: true }).catch((e: unknown): Awaited<ReturnType<typeof saveNote>> => ({ error: e }));
    if (!error) bandNotesChanged(song.band_id);
    // No signal, or no answer: it is in To practice on this device, and is saved by itself later.
    else if (!((isKeepable(error) || status === 0 || status === 503) && (await add(note)))) return showAppToast(userMessage(error, t('Not saved. Try again.')), 'error');
    showAppToast(t('It’s in your To practice.'), 'success');
    onClose();
  };
  const forBand = async () => {
    const { error, queued } = await suggestSongChange({ bandId: song.band_id, songId: song.id, kind: 'practice', message: words });
    if (error) return showAppToast(userMessage(error, t('Could not send the suggestion.')), 'error');
    showAppToast(queued ? t('Saved on this device. It goes to the admins when you’re back online.') : t('Sent to the admins'), 'success');
    onClose();
  };
  const go = async () => {
    if (busy || !userId || lockGate()) return;
    setBusy(true);
    await (band ? forBand() : forMe());
    setBusy(false);
  };

  const row = (forAll: boolean, title: string, sub: string) => (
    <button
      ref={(el) => {
        rows.current[Number(forAll)] = el;
      }}
      type="button"
      role="radio"
      aria-checked={band === forAll}
      tabIndex={band === forAll ? 0 : -1}
      onClick={() => setBand(forAll)}
      onKeyDown={(e) => {
        if (!/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return;
        e.preventDefault();
        setBand(!forAll);
        rows.current[Number(!forAll)]?.focus();
      }}
      className={ROW}
    >
      <Dot on={band === forAll} />
      <span className={cn('flex-1 min-w-0 flex flex-col', tickWords(band === forAll))}>
        <span className={LIST_TITLE}>{title}</span>
        <span className="bw-body-sm text-muted-foreground">{sub}</span>
      </span>
    </button>
  );
  return (
    <BwSheet
      open={open}
      onClose={() => !busy && onClose()}
      leaveGuard={{ dirty: !!words.trim() && !busy, busy }}
      overline={song.title}
      title={t('Who is it for?')}
      tone="light"
      zIndex={160}
      portal
      closesAnywhere
      className="bw-sheet-roomy"
      footer={
        band ? (
          <BottomAction tells words={t('Send')} about={t('To the admins')} icon={<Send className="w-4 h-4" />} onClick={() => void go()} loading={busy} />
        ) : (
          <BottomAction words={t('Add')} about={t('It goes in your To practice')} onClick={() => void go()} loading={busy} />
        )
      }
    >
      <div className="flex flex-col gap-5">
        <div role="radiogroup" aria-label={t('Who is it for?')} className="flex flex-col gap-1 -mx-2">
          {row(false, t('Only me'), kept ? t('Already in your To practice. Adding it again starts over.') : t('Nobody else sees it'))}
          {row(true, t('The band'), waiting ? t('You suggested it already. Sending again takes its place.') : t('An admin decides and sends it'))}
        </div>
        <PillWords label={t('A few words (optional)')} value={words} onWords={setWords} maxLength={300} placeholder={t('e.g. Listen to the ending')} />
      </div>
    </BwSheet>
  );
};
