import React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton, PillField, Selector } from '@/app/components/bw';
import { BookOpen, CheckCircle2, Send, StickyNote } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useSheetTone } from '@/lib/onStage';
import { useT } from '@/lib/i18n';
import { useOptionalAuth } from '@/lib/AuthContext';
import { userMessage } from '@/lib/userError';
import { useAskBeforeUnload, useUnsavedGuard } from '@/lib/unsavedGuard';
import { correctionKind, diffLines } from '@/lib/songSuggestions';
import {
  closeSuggestChange,
  suggestSongChange,
  useSuggestChangeTarget,
} from '@/lib/services/songSuggestions';
import { useVoiceSafeText, VoicePartsKept } from './VoiceSafeText';
import { KeyField } from './KeyField';
import { BPM_IN_ROW, BpmField } from './BpmField';
import { DurationField } from './DurationField';
import { detailsChanges, encodeDetailsMessage } from '@/lib/songDetailsSuggestion';
import { detailsLines, SongDetailsChange } from './SongDetailsChange';
import { stripVoiceMarkers } from '@/lib/voiceParts';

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
 * it was written against: if the song changed since, that tab says so and
 * shows the draft, to use or delete (put back unasked, it would undo someone
 * else's change; it never goes without a word: audit of #725, M4). Per
 * account and song.
 */
interface Draft {
  v: 2;
  /** Lyrics and chords, and the lyrics they were edited from. */
  text?: { value: string; base: string };
  /** Key, tempo and length, and the song's values then. */
  details?: { key: string; bpm: string; duration?: number; base: string; message: string };
  note?: string;
  message: string;
  /** The message of the key, tempo and length tab, written with none of them changed. */
  detailsMessage?: string;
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
/** False: this device didn't keep it (private mode, no room). */
const writeDraft = (k: string, d: Draft | null): boolean => {
  try {
    if (d && (d.text || d.details || d.note || d.message.trim() || d.detailsMessage?.trim())) localStorage.setItem(k, JSON.stringify(d));
    else localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
};
/** The parts of a draft whose song changed since: kept until they are used or deleted. */
type OldDraft = Pick<Draft, 'text' | 'details'> & { message?: string };
const asDraft = ({ text, details, message }: OldDraft): Draft | null =>
  text || details ? { v: 2, ...(text ? { text } : {}), ...(details ? { details } : {}), message: text ? message ?? '' : '' } : null;
/** The song's key, tempo and length as a draft compares them. */
const detailsBase = (s: { key?: string | null; bpm?: number | null; duration_seconds?: number | null }) =>
  JSON.stringify([s.key || '', s.bpm ?? null, s.duration_seconds ?? null]);
/** The stored draft without one of its tabs (sent, or deleted). */
const dropFromDraft = (k: string, m: Mode) => {
  const kept = readDraft(k);
  if (!kept) return;
  const { [m]: _gone, ...rest } = kept;
  void _gone;
  writeDraft(k, m === 'text' ? { ...rest, message: '' } : m === 'details' ? { ...rest, detailsMessage: '' } : rest);
};
type DetailsNow = Parameters<typeof detailsChanges>[0];
/** Some places open the sheet with the words only: nothing to compare a key, tempo or length with. */
const detailsKnown = (s: DetailsNow) => s.key !== undefined || s.bpm !== undefined || s.duration_seconds !== undefined;
/** What the form shows for the song's own key, tempo and length. */
const formOf = (s: DetailsNow) => ({
  key: s.key || '',
  bpm: s.bpm ? String(s.bpm) : '',
  duration: s.duration_seconds && s.duration_seconds > 0 ? s.duration_seconds : undefined,
});
/** A kept draft over the song as it is now: only what the member had changed; the rest is the song's (never an undo of it). */
const overSongNow = (song: DetailsNow, d: NonNullable<Draft['details']>) => {
  const [key, bpm, duration_seconds] = JSON.parse(d.base) as [string, number | null, number | null];
  const was = formOf({ key, bpm, duration_seconds });
  const now = formOf(song);
  return {
    key: d.key !== was.key ? d.key : now.key,
    bpm: d.bpm !== was.bpm ? d.bpm : now.bpm,
    duration: d.duration !== was.duration ? d.duration : now.duration,
  };
};
/** What that changes in the song; null: nothing any more. */
const draftDetails = (song: DetailsNow, d: NonNullable<Draft['details']>) => {
  const v = overSongNow(song, d);
  return detailsChanges(song, { key: v.key, bpm: v.bpm, durationSeconds: v.duration });
};

/** A draft written before the song changed: shown as it is, to go on from it or delete it. */
const OldDraftCard: React.FC<{ onUse: () => void; onDelete: () => void; message?: string; children: React.ReactNode }> = ({ onUse, onDelete, message, children }) => {
  const t = useT();
  return (
    <section className="flex flex-col gap-3 p-4 rounded-[24px] bg-field border border-border" aria-label={t('Your draft')}>
      <p className="bw-label-md">{t('The song changed since you wrote this draft.')}</p>
      <p className="bw-body-sm text-muted-foreground">
        {t('Use it to go on from your version, or delete it and start from the song as it is now. Nothing is sent until you send it.')}
      </p>
      {children}
      {message?.trim() && <p className="bw-body-sm text-muted-foreground whitespace-pre-wrap [overflow-wrap:anywhere]">{message}</p>}
      <div className="flex flex-wrap gap-2 [&>*]:flex-[1_1_10rem]">
        <PillButton size="md" onClick={onUse}>
          {t('Use my draft')}
        </PillButton>
        <PillButton size="md" variant="outline" onClick={onDelete}>
          {t('Delete the draft')}
        </PillButton>
      </div>
    </section>
  );
};

export const SuggestSongChangeSheet: React.FC = () => {
  const t = useT();
  const tone = useSheetTone();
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
  const [old, setOld] = React.useState<OldDraft>({});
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
    // when the song is still what it was written against. When it isn't,
    // that tab shows the draft and asks (`old`).
    const d = readDraft(draftKey(userId, song.id));
    const t1 = d?.text && d.text.base === (song.lyrics || '') ? d.text : null;
    const d1 = d?.details && detailsKnown(song) && d.details.base === detailsBase(song) ? d.details : null;
    const oldText = d?.text && !t1 && d.text.value !== (song.lyrics || '') ? d.text : undefined;
    // Opened where the key, tempo and length aren't at hand: that part waits, unshown, for the song page.
    const oldDetails = d?.details && !d1 && (!detailsKnown(song) || draftDetails(song, d.details)) ? d.details : undefined;
    setOld({ ...(oldText ? { text: oldText, message: d?.message } : {}), ...(oldDetails ? { details: oldDetails } : {}) });
    setMode(song.start ?? (!oldText && oldDetails && detailsKnown(song) ? 'details' : 'text'));
    setText(t1 ? t1.value : song.lyrics || '');
    // Opened with a note (one of my own): added after the one kept as a draft.
    setNote(!d?.note || song.note?.includes(d.note) ? song.note ?? '' : !song.note || d.note.includes(song.note) ? d.note : `${d.note}\n\n${song.note}`);
    setKey(d1 ? d1.key : song.key || '');
    setBpm(d1 ? d1.bpm : song.bpm ? String(song.bpm) : '');
    setDuration(d1 ? d1.duration : song.duration_seconds && song.duration_seconds > 0 ? song.duration_seconds : undefined);
    setMessage(oldText ? '' : d?.message ?? '');
    setDetailsMessage(d1?.message ?? d?.detailsMessage ?? '');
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
    ...asDraft(old),
    ...(song && filled.text ? { text: { value: text, base: song.lyrics || '' } } : {}),
    ...(song && filled.details ? { details: { key, bpm, duration, base: detailsBase(song), message: detailsMessage } } : {}),
    ...(filled.note ? { note } : {}),
    message: old.text ? old.message ?? '' : message,
    ...(!filled.details && detailsMessage.trim() ? { detailsMessage } : {}),
  });
  const takeOld = (m: 'text' | 'details') => {
    if (m === 'text' && old.text) {
      setText(old.text.value);
      setMessage(old.message ?? '');
      setOld(({ details }) => ({ details }));
    } else if (m === 'details' && old.details) {
      if (!song) return;
      const v = overSongNow(song, old.details);
      setKey(v.key);
      setBpm(v.bpm);
      setDuration(v.duration);
      setDetailsMessage(old.details.message);
      setOld(({ text: t0, message: m0 }) => ({ text: t0, message: m0 }));
    }
  };
  const deleteOld = (m: 'text' | 'details') => {
    if (!song) return;
    dropFromDraft(draftKey(userId, song.id), m);
    setOld((o) => (m === 'text' ? { details: o.details } : { text: o.text, message: o.message }));
  };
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
  useAskBeforeUnload(dirty);
  const close = () => {
    if (busy) return;
    if (dirty) return setAsking(true);
    // A kept draft emptied by hand, or put back as the song is: it doesn't come back next time.
    const kept = dKey && !sent ? readDraft(dKey) : null;
    if (dKey && kept) {
      const { note: written, ...rest } = draft();
      writeDraft(dKey, kept.note && written ? { ...rest, note: written } : rest);
    }
    finish();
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
      // Gone from the kept draft too: a later tab may fail, or the app be closed.
      dropFromDraft(draftKey(userId, song.id), m);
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
    // What was sent leaves the draft; a part still to look at stays, and so does a message whose tab had nothing to send.
    writeDraft(draftKey(userId, song.id), {
      v: 2,
      ...asDraft(old),
      message: old.text ? old.message ?? '' : filled.text ? '' : message,
      ...(!filled.details && detailsMessage.trim() ? { detailsMessage } : {}),
    });
    // Sent on the way to another page: go there.
    if (leaveTo.current) return finish();
    setAsking(false);
    setSent(anyQueued ? 'queued' : 'sent');
    sentTimer.current = setTimeout(() => closeSuggestChange(), anyQueued ? 2600 : 1600);
  };

  const sendLabel = count > 1 ? t('Send {count} changes', { count }) : t('Send suggestion');
  const tabLabel = (label: string, m: Mode) => (filled[m] ? `${label} · 1` : m !== 'note' && old[m] ? `${label} · ${t('Draft')}` : label);

  const status =
    mode !== 'text' || old.text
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
      tone={tone}
      zIndex={160}
      portal
      footer={
        sent ? (
          <p className="flex items-center justify-center gap-2 bw-label-md min-h-14 text-center" role="status">
            <CheckCircle2 className="w-5 h-5 shrink-0" />{' '}
            {sent === 'queued' ? t('Saved on this device. It goes to the admin when you’re back online.') : t('Sent to the admin')}
          </p>
        ) : (
          <PillButton icon={<Send className="w-4 h-4" />} onClick={send} disabled={!canSend} loading={busy}>
            {sendLabel}
          </PillButton>
        )
      }
    >
      <div className={cn(tone === 'dark' && 'dark', 'flex flex-col gap-4')}>
        <p className="bw-body-sm text-muted-foreground">
          {t('The band’s song stays the same for everyone until the admin accepts your suggestion.')}
        </p>
        {/* Sent: the form, back to the song as it is, would look like the words had been lost. */}
        {!sent && (
        <>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('What do you want to suggest?')}>
          <Selector size="md" selected={mode === 'text'} onClick={() => setMode('text')}>
            {tabLabel(t('Lyrics or chords'), 'text')}
          </Selector>
          {song && detailsKnown(song) && (
            <Selector size="md" selected={mode === 'details'} onClick={() => setMode('details')}>
              {tabLabel(t('Key, tempo or length'), 'details')}
            </Selector>
          )}
          <Selector size="md" selected={mode === 'note'} onClick={() => setMode('note')}>
            {tabLabel(t('Note for the band'), 'note')}
          </Selector>
        </div>

        {mode === 'text' && old.text && song ? (
          <OldDraftCard onUse={() => takeOld('text')} onDelete={() => deleteOld('text')} message={old.message}>
            <pre className="max-h-[40vh] overflow-y-auto font-mono text-[14px] leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]" tabIndex={0}>
              {stripVoiceMarkers(old.text.value)}
            </pre>
          </OldDraftCard>
        ) : mode === 'details' && old.details && song ? (
          <OldDraftCard onUse={() => takeOld('details')} onDelete={() => deleteOld('details')} message={old.details.message}>
            <SongDetailsChange song={song} proposed={draftDetails(song, old.details) ?? {}} />
          </OldDraftCard>
        ) : mode === 'text' ? (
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
              <BpmField className={BPM_IN_ROW} value={bpm} onChange={setBpm} />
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
        </>
        )}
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
                if (dKey && !writeDraft(dKey, draft())) {
                  keepEditing();
                  setError(t('This device couldn’t keep the draft. Your text is still here: send it, or copy it first.'));
                  return;
                }
                finish();
              }}
            >
              {t('Keep as a draft')}
            </PillButton>
            <PillButton
              variant="ghost"
              disabled={busy}
              onClick={() => {
                if (song) writeDraft(draftKey(userId, song.id), asDraft(old));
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
