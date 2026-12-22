import React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton, PillField, Selector } from '@/app/components/bw';
import { BookOpen, CheckCircle2, Send, StickyNote } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { useOptionalAuth } from '@/lib/AuthContext';
import { userMessage } from '@/lib/userError';
import { useUnsavedGuard } from '@/lib/unsavedGuard';
import { correctionKind, diffLines } from '@/lib/songSuggestions';
import {
  closeSuggestChange,
  suggestSongChange,
  useSuggestChangeTarget,
} from '@/lib/services/songSuggestions';
import { useVoiceSafeText, VoicePartsKept } from './VoiceSafeText';
import { KeyField } from './KeyField';
import { BpmField } from './BpmField';
import { DurationField } from './DurationField';
import { detailsChanges, encodeDetailsMessage } from '@/lib/songDetailsSuggestion';
import { detailsLines } from './SongDetailsChange';

/**
 * A member suggests a change to a band song (108): a correction to the lyrics
 * or chords (the same text as the song, chords inline), the key, tempo or
 * length (song editor, 12-15: sent as a note saying what changes; the admin
 * sets it in Song info), or a note for the whole band. The admin reviews it; the band's song stays the same for
 * everyone until then. Mounted once (AuthenticatedApp) and opened with
 * openSuggestChange(song).
 *
 * Every tab filled goes together ("Send 2 changes", Dec 20 feedback case 58),
 * each as its own suggestion. Closing with something written asks first:
 * send it, keep it as a draft on this device (back when the sheet opens on
 * the song again) or discard it.
 */
type Mode = 'text' | 'note' | 'details';
const MODES: Mode[] = ['text', 'details', 'note'];
/**
 * A draft keeps only the tabs that were filled, each with the song's values
 * it was written against: if the song changed since, that tab is dropped
 * (sending it would undo someone else's change). Per account and song.
 */
interface Draft {
  v: 2;
  /** Lyrics and chords, and the lyrics they were edited from. */
  text?: { value: string; base: string };
  /** Key, tempo and length, and the song's values then. */
  details?: { key: string; bpm: string; duration?: number; base: string; message: string };
  note?: string;
  message: string;
}
const draftKey = (userId: string, songId: string) => `bw:suggest-draft:${userId}:${songId}`;
const readDraft = (k: string): Draft | null => {
  try {
    const raw = localStorage.getItem(k);
    const d = raw ? (JSON.parse(raw) as Draft) : null;
    return d && d.v === 2 ? d : null;
  } catch {
    return null;
  }
};
const writeDraft = (k: string, d: Draft | null) => {
  try {
    if (d) localStorage.setItem(k, JSON.stringify(d));
    else localStorage.removeItem(k);
  } catch {
    /* private mode: the draft is not kept */
  }
};
/** The song's key, tempo and length as a draft compares them. */
const detailsBase = (s: { key?: string | null; bpm?: number | null; duration_seconds?: number | null }) =>
  JSON.stringify([s.key || '', s.bpm ?? null, s.duration_seconds ?? null]);
export const SuggestSongChangeSheet: React.FC = () => {
  const t = useT();
  const song = useSuggestChangeTarget();
  const userId = useOptionalAuth()?.user?.id ?? 'me';
  const dKey = song ? draftKey(userId, song.id) : null;
  const [mode, setMode] = React.useState<Mode>('text');
  const [key, setKey] = React.useState('');
  const [bpm, setBpm] = React.useState('');
  const [duration, setDuration] = React.useState<number | undefined>(undefined);
  const [text, setText] = React.useState('');
  // The box shows the words without the part markers; the parts stay with their lines.
  const textField = useVoiceSafeText(text, setText);
  const [note, setNote] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [detailsMessage, setDetailsMessage] = React.useState('');
  /** Closing with something written: Send / Keep as a draft / Discard. */
  const [asking, setAsking] = React.useState(false);
  /** The move that asked (a notification, a menu item), run once this sheet is sent, kept or discarded. */
  const leaveTo = React.useRef<{ proceed: () => void; cancel: () => void } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // 'queued': no signal, kept on this phone and sent when back online.
  const [sent, setSent] = React.useState<false | 'sent' | 'queued'>(false);
  const sentTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  React.useEffect(() => {
    if (!song) return;
    // A draft kept on this device comes back as it was left, tab by tab,
    // when the song is still what it was written against.
    const d = readDraft(draftKey(userId, song.id));
    const t1 = d?.text && d.text.base === (song.lyrics || '') ? d.text : null;
    const d1 = d?.details && d.details.base === detailsBase(song) ? d.details : null;
    setMode(song.start ?? 'text');
    setText(t1 ? t1.value : song.lyrics || '');
    setNote(d?.note && !song.note ? d.note : song.note ?? '');
    setKey(d1 ? d1.key : song.key || '');
    setBpm(d1 ? d1.bpm : song.bpm ? String(song.bpm) : '');
    setDuration(d1 ? d1.duration : song.duration_seconds && song.duration_seconds > 0 ? song.duration_seconds : undefined);
    setMessage(t1 ? d?.message ?? '' : '');
    setDetailsMessage(d1?.message ?? '');
    setAsking(false);
    setError(null);
    setSent(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per song opened
  }, [song]);
  React.useEffect(() => () => clearTimeout(sentTimer.current), []);

  const kind = song ? correctionKind(song.lyrics, text) : null;
  // Lines touched: a changed line counts once (removed + added).
  const lines = React.useMemo(() => {
    if (!song || !kind) return 0;
    const d = diffLines(song.lyrics, text);
    return Math.max(d.filter((x) => x.op === 'add').length, d.filter((x) => x.op === 'del').length);
  }, [song, kind, text]);
  // Key, tempo or length: one readable line per value that changes, then the
  // values the admin applies in Song info (src/lib/songDetailsSuggestion.ts).
  const details = React.useMemo(() => (song ? detailsChanges(song, { key, bpm, durationSeconds: duration }) : null), [song, key, bpm, duration]);
  const detailsText = React.useMemo(() => (song && details ? detailsLines(t, song, details) : ''), [song, details, t]);
  // What each tab would send (one suggestion each).
  const filled: Record<Mode, boolean> = { text: !!kind, details: !!details, note: note.trim().length > 0 };
  const count = MODES.filter((m) => filled[m]).length;
  const canSend = count > 0;
  // Something written that closing would lose (a message alone too); a note it opened with is not (23).
  const dirty = !!song && !sent && (filled.text || filled.details || note.trim() !== (song.note ?? '').trim() || !!message.trim() || !!detailsMessage.trim());

  const draft = (): Draft => ({
    v: 2,
    ...(song && filled.text ? { text: { value: text, base: song.lyrics || '' } } : {}),
    ...(song && filled.details ? { details: { key, bpm, duration, base: detailsBase(song), message: detailsMessage } } : {}),
    ...(filled.note ? { note } : {}),
    message: filled.text ? message : '',
  });
  const finish = () => {
    clearTimeout(sentTimer.current);
    setAsking(false);
    closeSuggestChange();
    const to = leaveTo.current;
    leaveTo.current = null;
    to?.proceed();
  };
  const keepEditing = () => {
    setAsking(false);
    leaveTo.current?.cancel();
    leaveTo.current = null;
  };
  // Every other way out asks the same question: the menu, a notification, a reload (23).
  useUnsavedGuard(dirty, (proceed, cancel) => {
    leaveTo.current?.cancel();
    leaveTo.current = { proceed, cancel };
    setAsking(true);
  });
  React.useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [dirty]);
  const close = () => {
    if (busy) return;
    if (dirty) setAsking(true);
    else finish();
  };

  const send = async () => {
    if (!song || !canSend || busy) return;
    setBusy(true);
    setError(null);
    let anyQueued = false;
    // One after the other: a tab sent is emptied, so Try again sends only the rest.
    for (const m of MODES) {
      if (!filled[m]) continue;
      const { error: e, queued } =
        m === 'text'
          ? await suggestSongChange({ bandId: song.band_id, songId: song.id, kind: kind!, lyrics: text, message })
          : m === 'details'
            ? await suggestSongChange({ bandId: song.band_id, songId: song.id, kind: 'note', note: detailsText, ...(details ? { message: encodeDetailsMessage(details, detailsMessage) } : {}) })
            : await suggestSongChange({ bandId: song.band_id, songId: song.id, kind: 'note', note });
      if (e) {
        setBusy(false);
        keepEditing();
        setMode(m);
        // The sheet stays open with what is left to send (the tabs sent are emptied).
        setError(userMessage(e, t('Could not send the suggestion.')));
        return;
      }
      anyQueued ||= !!queued;
      if (m === 'text') {
        setText(song.lyrics || '');
        setMessage('');
      } else if (m === 'details') {
        setKey(song.key || '');
        setBpm(song.bpm ? String(song.bpm) : '');
        setDuration(song.duration_seconds && song.duration_seconds > 0 ? song.duration_seconds : undefined);
        setDetailsMessage('');
      } else setNote('');
    }
    setBusy(false);
    writeDraft(draftKey(userId, song.id), null);
    // Sent on the way to another page: go there.
    if (leaveTo.current) return finish();
    setAsking(false);
    setSent(anyQueued ? 'queued' : 'sent');
    sentTimer.current = setTimeout(() => closeSuggestChange(), anyQueued ? 2600 : 1600);
  };

  const sendLabel = count > 1 ? t('Send {count} changes', { count }) : t('Send suggestion');
  const tabLabel = (label: string, m: Mode) => (filled[m] ? `${label} · 1` : label);

  const status =
    mode !== 'text'
      ? null
      : !kind
        ? t('Change the text above: your version goes to the band admin.')
        : kind === 'chords'
          ? lines === 1 ? t('Chords changed on 1 line') : t('Chords changed on {count} lines', { count: lines })
          : lines === 1 ? t('Lyrics changed on 1 line') : t('Lyrics changed on {count} lines', { count: lines });

  return (
    <BwSheet
      open={!!song}
      onClose={close}
      overline={t('Suggest to the band')}
      title={song?.title || ''}
      closeLabel={t('Close')}
      zIndex={160}
      portal
      footer={
        sent ? (
          <p className="flex items-center justify-center gap-2 bw-label-md min-h-14 text-center" role="status">
            <CheckCircle2 className="w-5 h-5 shrink-0" />{' '}
            {sent === 'queued' ? t('Saved on this phone. It goes to the admin when you’re back online.') : t('Sent to the admin')}
          </p>
        ) : (
          <PillButton icon={<Send className="w-4 h-4" />} onClick={send} disabled={!canSend} loading={busy}>
            {sendLabel}
          </PillButton>
        )
      }
    >
      <div className="dark flex flex-col gap-4">
        <p className="bw-body-sm text-muted-foreground">
          {t('The band’s song stays the same for everyone until the admin accepts your suggestion.')}
        </p>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('What do you want to suggest?')}>
          <Selector size="md" selected={mode === 'text'} onClick={() => setMode('text')}>
            {tabLabel(t('Lyrics or chords'), 'text')}
          </Selector>
          <Selector size="md" selected={mode === 'details'} onClick={() => setMode('details')}>
            {tabLabel(t('Key, tempo or length'), 'details')}
          </Selector>
          <Selector size="md" selected={mode === 'note'} onClick={() => setMode('note')}>
            {tabLabel(t('Note for the band'), 'note')}
          </Selector>
        </div>

        {mode === 'text' ? (
          <>
            <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground transition-[border-color]">
              <span className="flex items-center gap-2 bw-label-sm text-muted-foreground">
                <BookOpen className="w-4 h-4" />
                {t('Lyrics with chords')}
              </span>
              <textarea
                {...textField}
                placeholder={[`# ${t('Verse 1')}`, `[C]${t('First line…')}`].join('\n')}
                rows={10}
                spellCheck={false}
                className="w-full bg-transparent outline-none text-foreground placeholder:text-muted-foreground/60 min-h-[200px] resize-y font-mono text-[15px] leading-6"
              />
              <span className="bw-body-sm text-muted-foreground">{t('Chords go in brackets before the word: [Am]word.')}</span>
              <VoicePartsKept lyrics={text} />
            </label>
            {status && <p className="bw-body-sm text-muted-foreground" aria-live="polite">{status}</p>}
            <PillField
              label={t('Message for the admin (optional)')}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={1000}
              placeholder={t('e.g. The second verse is sung twice')}
            />
          </>
        ) : mode === 'details' ? (
          <>
            <div className="grid grid-cols-3 gap-2 items-start">
              <KeyField label={t('Key')} value={key} onChange={setKey} />
              <BpmField value={bpm} onChange={setBpm} />
              <DurationField seconds={duration} onChange={setDuration} />
            </div>
            {detailsText && <p className="bw-body-sm text-muted-foreground whitespace-pre-line" aria-live="polite">{detailsText}</p>}
            <PillField
              label={t('Message for the admin (optional)')}
              value={detailsMessage}
              onChange={(e) => setDetailsMessage(e.target.value)}
              maxLength={500}
              placeholder={t('e.g. We play it a tone higher since the spring')}
            />
          </>
        ) : (
          <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground transition-[border-color]">
            <span className="flex items-center gap-2 bw-label-sm text-muted-foreground">
              <StickyNote className="w-4 h-4" />
              {t('Note for the whole band')}
            </span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('e.g. We end on the chorus twice')}
              rows={4}
              maxLength={2000}
              className="w-full bg-transparent outline-none bw-body-lg text-foreground placeholder:text-muted-foreground/60 min-h-[96px] resize-none"
            />
          </label>
        )}
        {error && <FormError>{error}</FormError>}
      </div>
      {asking && (
      <BwSheet
        open
        onClose={keepEditing}
        overline={t('Suggest to the band')}
        title={t('Send your suggestion?')}
        closeLabel={t('Keep editing')}
        tone="light"
        zIndex={170}
        portal
        footer={
          <div className="flex flex-col gap-2">
            <PillButton icon={<Send className="w-4 h-4" />} onClick={send} disabled={!canSend} loading={busy}>
              {sendLabel}
            </PillButton>
            <PillButton
              variant="outline"
              disabled={busy}
              onClick={() => {
                if (dKey) writeDraft(dKey, draft());
                finish();
              }}
            >
              {t('Keep as a draft')}
            </PillButton>
            <PillButton
              variant="ghost"
              disabled={busy}
              onClick={() => {
                if (song) writeDraft(draftKey(userId, song.id), null);
                finish();
              }}
            >
              {t('Discard')}
            </PillButton>
          </div>
        }
      >
        <p className="bw-body-md text-muted-foreground">{t('A draft stays on this device: it’s here the next time you suggest a change to this song.')}</p>
      </BwSheet>
      )}
    </BwSheet>
  );
};
