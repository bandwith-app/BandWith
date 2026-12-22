import React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton, PillField, Selector } from '@/app/components/bw';
import { BookOpen, CheckCircle2, Send, StickyNote } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { userMessage } from '@/lib/userError';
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
 */
export const SuggestSongChangeSheet: React.FC = () => {
  const t = useT();
  const song = useSuggestChangeTarget();
  const [mode, setMode] = React.useState<'text' | 'note' | 'details'>('text');
  const [key, setKey] = React.useState('');
  const [bpm, setBpm] = React.useState('');
  const [duration, setDuration] = React.useState<number | undefined>(undefined);
  const [text, setText] = React.useState('');
  // The box shows the words without the part markers; the parts stay with their lines.
  const textField = useVoiceSafeText(text, setText);
  const [note, setNote] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // 'queued': no signal, kept on this phone and sent when back online.
  const [sent, setSent] = React.useState<false | 'sent' | 'queued'>(false);
  const sentTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  React.useEffect(() => {
    if (!song) return;
    setMode(song.start ?? 'text');
    setText(song.lyrics || '');
    setNote(song.note ?? '');
    setKey(song.key || '');
    setBpm(song.bpm ? String(song.bpm) : '');
    setDuration(song.duration_seconds && song.duration_seconds > 0 ? song.duration_seconds : undefined);
    setMessage('');
    setError(null);
    setSent(false);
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
  const canSend = mode === 'text' ? !!kind : mode === 'details' ? !!details : note.trim().length > 0;
  // Dec 20 feedback 23: something typed (a correction, new values, a note or
  // a message) and every way out asks first; untouched, it closes at once.
  const dirty = !!song && !sent && (!!kind || !!details || note !== (song.note ?? '') || message.trim() !== '');

  const close = () => {
    if (busy) return;
    clearTimeout(sentTimer.current);
    closeSuggestChange();
  };

  const send = async () => {
    if (!song || !canSend || busy) return;
    setBusy(true);
    setError(null);
    const { error: e, queued } =
      mode === 'text'
        ? await suggestSongChange({ bandId: song.band_id, songId: song.id, kind: kind!, lyrics: text, message })
        : await suggestSongChange({ bandId: song.band_id, songId: song.id, kind: 'note', note: mode === 'details' ? detailsText : note, ...(mode === 'details' && details ? { message: encodeDetailsMessage(details, message) } : {}) });
    setBusy(false);
    if (e) {
      setError(userMessage(e, t('Could not send the suggestion.')));
      return;
    }
    setSent(queued ? 'queued' : 'sent');
    sentTimer.current = setTimeout(() => closeSuggestChange(), queued ? 2600 : 1600);
  };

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
      leaveGuard={{ dirty, busy }}
      footer={
        sent ? (
          <p className="flex items-center justify-center gap-2 bw-label-md min-h-14 text-center" role="status">
            <CheckCircle2 className="w-5 h-5 shrink-0" />{' '}
            {sent === 'queued' ? t('Saved on this phone. It goes to the admin when you’re back online.') : t('Sent to the admin')}
          </p>
        ) : (
          <PillButton icon={<Send className="w-4 h-4" />} onClick={send} disabled={!canSend} loading={busy}>
            {t('Send suggestion')}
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
            {t('Lyrics or chords')}
          </Selector>
          <Selector size="md" selected={mode === 'details'} onClick={() => setMode('details')}>
            {t('Key, tempo or length')}
          </Selector>
          <Selector size="md" selected={mode === 'note'} onClick={() => setMode('note')}>
            {t('Note for the band')}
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
              value={message}
              onChange={(e) => setMessage(e.target.value)}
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
    </BwSheet>
  );
};
