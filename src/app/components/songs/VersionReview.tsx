import React from 'react';
import { useKeptReason } from '@/lib/keptReason';
import { ActionAbout, BottomAction } from '@/app/components/bw/BottomAction';
import { BwSheet, Card, ScreenHeader } from '@/app/components/bw/Screen';
import { FormError, PillButton, Selector } from '@/app/components/bw/Form';
import { Toggle } from '@/app/components/bw';
import { AlertTriangle } from '@/app/components/icons';
import { PartValue, isLong, longSummary, partLabel, shortValue } from '@/app/components/mysongs/PartValue';
import { useT } from '@/lib/i18n';
import { authorName } from '@/lib/formerMember';
import { showAppToast } from '@/lib/appToast';
import { userMessage } from '@/lib/userError';
import { type SongSuggestion } from '@/lib/songSuggestions';
import { reviewSongVersion } from '@/lib/services/mySongs';
import { lineTimesNotSaved } from '@/lib/services/suggestedLineTimes';
import { retapLabel } from '@/lib/lineTimingCarry';
import { PART_FIELDS, SONG_PARTS, samePart, type SongFields, type SongPart } from '@/lib/mySongs/versions';
import { SongDiff } from './SongDiff';
import { ChartPair, canDraw } from './ChartPair';
import { stripVoiceMarkers, voicesLost } from '@/lib/voiceParts';

/**
 * A member's own version of a band's song, for the admins: only the parts that
 * differ, each to take or leave. A part the band changed meanwhile has no
 * answer until the admin gives one, so nothing newer is ever written over.
 * Nothing is taken unseen: words and charts are drawn, and a chart that can't
 * be is left out unless the admin says so.
 */
export const VersionReview: React.FC<{ s: SongSuggestion; song: SongFields; onBack: () => void; onDone: () => void; userId?: string }> = ({ s, song: loaded, onBack, onDone, userId }) => {
  const t = useT();
  const [now, setNow] = React.useState<SongFields>(loaded);
  React.useEffect(() => setNow(loaded), [loaded]);
  const base = s.original as SongFields;
  const theirs = React.useMemo(() => ({ ...now, ...(s.proposed as SongFields) }), [now, s.proposed]);
  const differ = SONG_PARTS.filter((p) => PART_FIELDS[p].some((f) => f in s.proposed) && !samePart(now, theirs, p));
  const clash = (p: SongPart) => !samePart({ ...now, ...base }, now, p);
  // What needs an answer comes first.
  const parts = [...differ.filter(clash), ...differ.filter((p) => !clash(p))];
  const [take, setTake] = React.useState<Partial<Record<SongPart, boolean>>>({});
  const [undrawn, setUndrawn] = React.useState(false);
  const chartSeen = !undrawn && canDraw(theirs.chord_chart) && canDraw(now.chord_chart);
  const answer = (p: SongPart): boolean | undefined => take[p] ?? (clash(p) ? undefined : p !== 'chart' || chartSeen);
  // Who sings what stays the band's (327): where a changed line can't keep it, the admin knows before saying yes.
  const unsung = React.useMemo(() => voicesLost(now.lyrics, stripVoiceMarkers(theirs.lyrics)), [now, theirs]);
  const open = parts.filter((p) => answer(p) === undefined);
  const taken = parts.filter((p) => answer(p));
  const [declining, setDeclining] = React.useState(false);
  const [reason, setReason, dropReason] = useKeptReason('suggestion-reason', userId, s.id);
  const [busy, setBusy] = React.useState<'accept' | 'reject' | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const name = authorName(s.created_by, s.author, t('Member'), t('Former member'));

  const run = async (decision: 'accept' | 'reject') => {
    if (busy) return;
    setBusy(decision);
    setError(null);
    const sent = s.proposed as Record<string, unknown>;
    const to = Object.fromEntries(taken.flatMap((p) => PART_FIELDS[p]).filter((f) => f in sent).map((f) => [f, sent[f]])) as SongFields;
    const { data, error: e, times } = await reviewSongVersion(s.id, decision, { parts: taken, reason, seen: now, ...(s.song_id ? { song: { id: s.song_id, title: s.song_title, to } } : {}) });
    setBusy(null);
    if (e || !data) return setError(userMessage(e, t('Could not save the review.')));
    if (data.conflict) {
      // Another admin saved the song meanwhile: compared again with what it is now.
      setNow({ ...now, ...data.current });
      setTake({});
      return setError(t('The song changed while you were looking. Check it again.'));
    }
    dropReason();
    const unsaved = lineTimesNotSaved(times);
    const again = times?.state === 'saved' && times.lines.length ? ` ${retapLabel(times.lines, t)}` : '';
    if (unsaved) showAppToast(unsaved.text, unsaved.type);
    else showAppToast(decision === 'accept' ? t('The band now has {name}’s version.', { name }) + again : t('{name} will see your answer.', { name }), 'success');
    onDone();
  };

  return (
    <>
      <ScreenHeader pane onBack={onBack} overline={t('{name}’s version', { name })} title={s.song_title || t('Song')} titleSize="h1" />
      <div className="flex-1 flex flex-col gap-3 px-4 pt-2 pb-6 w-full" data-testid="version-review">
        {s.message && <p className="bw-body-lg pb-1 [overflow-wrap:anywhere]">“{s.message}”</p>}
        {parts.length === 0 && <p className="bw-body-md text-muted-foreground">{t('The band’s song is already like this.')}</p>}
        {parts.map((p) => {
          const label = partLabel(p, t);
          const asked = clash(p);
          return (
            <Card key={p} className="gap-3">
              <div className="min-h-8 flex items-center gap-3">
                <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <span className="bw-label-md">{label}</span>
                  {!asked && <PartValue part={p} from={now} to={theirs} />}
                </span>
                {!asked && <Toggle checked={!!answer(p)} onCheckedChange={(v) => setTake((x) => ({ ...x, [p]: v }))} aria-label={t('Take it: {part}', { part: label })} />}
              </div>
              {asked && (
                <>
                  <p className="flex items-start gap-2 bw-body-sm">
                    <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
                    {t('The band changed this meanwhile. Which one stays?')}
                  </p>
                  <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
                    <Selector size="md" selected={answer(p) === false} onClick={() => setTake((x) => ({ ...x, [p]: false }))}>
                      {isLong(p) ? t('The band’s') : t('The band’s · {value}', { value: shortValue(now, p) })}
                    </Selector>
                    <Selector size="md" selected={answer(p) === true} onClick={() => setTake((x) => ({ ...x, [p]: true }))}>
                      {isLong(p) ? t('{name}’s', { name }) : t('{name}’s · {value}', { name, value: shortValue(theirs, p) })}
                    </Selector>
                  </div>
                  {isLong(p) && <span className="bw-body-sm text-muted-foreground">{longSummary(now, theirs, p, t)}</span>}
                </>
              )}
              {p === 'words' && answer(p) !== false && (
                <>
                  <div className="-mx-1">
                    <SongDiff from={now.lyrics} to={theirs.lyrics} />
                  </div>
                  {unsung > 0 && (
                    <p className="flex items-start gap-2 bw-body-sm">
                      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
                      {unsung === 1 ? t('Who sings what changes on 1 line. Mark it again after you accept.') : t('Who sings what changes on {count} lines. Mark it again after you accept.', { count: unsung })}
                    </p>
                  )}
                </>
              )}
              {p === 'chart' && <ChartPair band={now.chord_chart} theirs={theirs.chord_chart} name={name} drawn={chartSeen} onFail={() => setUndrawn(true)} />}
              {(p === 'note' || p === 'name') && <p className="bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere]">{shortValue(theirs, p)}</p>}
            </Card>
          );
        })}
      </div>
      {/* Side by side where there is room, as for the other suggestions. */}
      <div className="bw-answer-bar px-4 pt-3 bg-background flex flex-wrap items-center gap-2 [&>*]:flex-[1_1_13rem]" data-testid="version-answer">
        {error && <FormError className="!basis-full">{error}</FormError>}
        <div className="!basis-full">
          <ActionAbout>
            {open.length > 0 ? t('Choose first: {part}', { part: partLabel(open[0], t) }) : taken.length === 1 ? t('1 change') : t('{count} changes', { count: taken.length })}
          </ActionAbout>
        </div>
        <PillButton spoken={open.length > 0 ? undefined : taken.length === 1 ? t('Accept 1 change') : t('Accept {count} changes', { count: taken.length })} onClick={() => void run('accept')} loading={busy === 'accept'} disabled={!!busy || open.length > 0 || taken.length === 0} className="!flex-[2_1_13rem]">
          {t('Accept')}
        </PillButton>
        <PillButton variant="ghost" size="md" onClick={() => setDeclining(true)} disabled={!!busy}>
          {t('Not this time')}
        </PillButton>
      </div>
      <BwSheet
        open={declining}
        onClose={() => !busy && setDeclining(false)}
        leaveGuard={{ dirty: declining && !!reason.trim(), busy: !!busy, onDiscard: () => setReason('') }}
        overline={s.song_title}
        title={t('Not this time')}
        tone="light"
        zIndex={170}
        portal
        footer={<BottomAction tells words={t('Send')} about={t('To {name}', { name })} spoken={t('Send to {name}', { name })} onClick={() => void run('reject')} loading={busy === 'reject'} />}
      >
        <label className="flex flex-col gap-1 px-4 py-3 rounded-[20px] bg-field border border-border focus-within:border-foreground">
          <span className="bw-label-sm text-muted-foreground">{t('Reason (optional, {name} will see it)', { name })}</span>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={1000} className="w-full bg-transparent outline-none bw-body-lg resize-none" />
        </label>
      </BwSheet>
    </>
  );
};
