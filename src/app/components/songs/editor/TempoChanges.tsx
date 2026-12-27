import React from 'react';
import { FileMusic, Pencil, Plus, Trash2, Upload } from '@/app/components/icons';
import { PillButton, PillField } from '@/app/components/bw';
import { IconButton } from '@/app/components/bw/Screen';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { clockFileText, clockFromClick, clockFromMidi, type ClockFile } from '@/lib/clockFiles';
import { changesText, joins, leastChange, minutes, shortChanges, tempoLines, withChange, withLine, withoutLine, withoutShort, type TempoLine } from '@/lib/songClock';
import { parseDurationText } from '@/lib/songFields';
import { listenPlan } from '@/lib/songSound';
import { MAX_BPM, MIN_BPM } from '@/lib/tempo';
import { ListenButton, Small } from './TempoCard';
import type { SongClock } from './useSongClock';
import type { SongSound } from './useSongSound';

/** How many lines are shown before "Show all". */
const FEW = 6;

/** Where the recording speeds up or slows down, in a few lines; what the app found, corrected by hand, or read from the click track. */
export const TempoChanges: React.FC<{ clock: SongClock; sound: SongSound; onRead: (file: Extract<ClockFile, { time: unknown }>) => void }> = ({ clock, sound, onRead }) => {
  const t = useT();
  const { lines, time, bpm } = clock;
  /** The line being changed: its index, or a new one. */
  const [open, setOpen] = React.useState<number | 'new' | null>(null);
  const [all, setAll] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [note, setNote] = React.useState<string | null>(null);
  const set = (segments: typeof time.segments) => clock.setTime({ ...time, segments, source: segments.length ? time.source : 'tap' });

  const edited = (i: number, at: number, value: number) => withLine(time.segments, lines, i, { ...(i && at !== lines[i].at ? { at } : {}), ...(value !== lines[i].bpm ? { bpm: value } : {}) });
  const added = (at: number, value: number) => withChange(time.segments, lines, bpm ?? value, at, value);
  /** A first tempo that doesn't last is taken for a band finding its feet: by hand, the song would be counted in at the next one. */
  const tooSoon = (i: number | null, at: number, value: number): string | undefined => {
    const bar1 = time.bar1 ?? 0;
    const change = i === 0 ? lines[1]?.at : at;
    /** With the change from there: the tempo the song is counted in at, where it isn't the one it opens with. */
    const lost = (from: number) => {
      const map = i === 0 ? withLine(time.segments, lines, 1, { at: from }) : null;
      const segments = map ? withLine(map, tempoLines(map, bar1), 0, { bpm: value }) : i == null ? added(from, value) : edited(i, from, value);
      const first = tempoLines(segments, bar1)[0];
      return segments[first.own[0]].at >= from ? first.bpm : null;
    };
    const counted = change == null ? null : lost(change);
    if (change == null || counted == null) return undefined;
    let from = Math.ceil(change / 1000);
    while (from < change / 1000 + 90 && lost(from * 1000) != null) from++;
    return t('Too soon after the start: the song would be counted in at {bpm}. Put the change at {time} or later.', { bpm: counted, time: minutes(from * 1000) });
  };
  /** A tempo the list would join to the one beside it is not a change: said before it is written. */
  const tooNear = (i: number | null, at: number, value: number): string | undefined => {
    if (i != null && value === lines[i].bpm) return i && at !== lines[i].at ? tooSoon(i, at, value) : undefined;
    const start = i === 0 ? lines[0].at : at;
    const others = lines.filter((_, k) => k !== i);
    const before = i === 0 ? undefined : (others.filter((l) => l.at < at).pop() ?? (bpm != null ? { at: 0, bpm } : undefined));
    const after = others.find((l) => l.at > start);
    const side = (v: number) => joins(i == null ? added(at, v) : edited(i, at, v), time.bar1 ?? 0, start, v, { before: before?.bpm, after: after?.bpm });
    const is = side(value);
    if (!is) return tooSoon(i, at, value);
    const n = leastChange((is === 'before' ? before : after)?.bpm ?? value, (v) => side(v) === is);
    return is === 'after' && after
      ? t('From {time} it already goes at {bpm}. A change needs at least {n} BPM more or less.', { time: minutes(after.at), bpm: after.bpm, n })
      : t('That is already the tempo there. A change needs at least {n} BPM more or less.', { n });
  };

  const picker = React.useRef<HTMLInputElement>(null);
  const kind = React.useRef<'click' | 'midi'>('click');
  const [clockAccept, setClockAccept] = React.useState('audio/*');
  const pick = (k: 'click' | 'midi') => {
    kind.current = k;
    setClockAccept(k === 'click' ? 'audio/*' : '.mid,.midi,audio/midi,audio/x-midi');
    // With the kinds it takes.
    window.setTimeout(() => picker.current?.click());
  };
  const read = async (file: File) => {
    setNote(null);
    setBusy(kind.current === 'click' ? t('Finding the clicks…') : t('Reading the tempo track…'));
    const got = await (kind.current === 'click' ? clockFromClick(file, bpm) : clockFromMidi(file, clock.meter));
    setBusy(null);
    if ('problem' in got) return setNote(clockFileText(got.problem, t));
    haptic.confirm();
    onRead(got);
  };

  const shown = all ? lines : lines.slice(0, FEW);
  // Too short for a line, and the click follows them: never out of reach.
  const short = shortChanges(time.segments, lines, time.bar1 ?? 0);
  return (
    <div className="flex flex-col gap-3">
      {lines.length > 1 ? (
        <ul className="flex flex-col rounded-[16px] bg-card text-card-foreground px-4" data-tempo-lines>
          {shown.map((l, i) => (
            <li key={`${l.from}-${l.at}`} className="border-t border-border first:border-t-0">
              {open === i ? (
                <ChangeForm
                  at={i ? l.at : null}
                  bpm={l.bpm}
                  limits={[lines[i - 1]?.at ?? -1, lines[i + 1]?.at ?? Infinity]}
                  tooNear={(at, value) => tooNear(i, at, value)}
                  onCancel={() => setOpen(null)}
                  onDone={(at, value) => {
                    setOpen(null);
                    if (value === l.bpm && (!i || at === l.at)) return;
                    const segments = edited(i, at, value);
                    // The song's BPM is the one it starts with.
                    if (!i && value !== l.bpm) clock.use(value, { ...time, segments });
                    else set(segments);
                  }}
                />
              ) : (
                <LineRow
                  line={l}
                  first={i === 0}
                  onEdit={() => setOpen(i)}
                  onRemove={
                    i
                      ? () => {
                          haptic.tap();
                          set(withoutLine(time.segments, lines, i));
                          setOpen(null);
                        }
                      : undefined
                  }
                />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Small>{lines.length ? (short.length ? changesText(lines, t) : t('Steady: the same tempo all through.')) : clock.hearable ? t('None yet. Find the tempo and the app writes them here.') : t('None: the song goes at one tempo.')}</Small>
      )}
      {short.length > 0 && (
        <ul className="flex flex-col" data-short-changes>
          {(all ? short : short.slice(0, FEW)).map((c) => (
            <li key={c.from} className="flex items-center gap-2 min-h-11 px-4">
              <span className="flex-1 min-w-0 bw-body-md">{t('Short change at {time}: {bpm} BPM', { time: minutes(c.at), bpm: c.bpm })}</span>
              <IconButton
                label={t('Remove: {name}', { name: t('Short change at {time}: {bpm} BPM', { time: minutes(c.at), bpm: c.bpm }) })}
                icon={<Trash2 />}
                variant="ghost"
                onClick={() => {
                  haptic.tap();
                  setOpen(null);
                  set(withoutShort(time.segments, lines, c, time.bar1 ?? 0));
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {(lines.length > FEW || short.length > FEW) && (
        <PillButton size="md" variant="outline" fullWidth={false} className="self-start" onClick={() => setAll(!all)}>
          {all ? t('Show fewer') : t('Show all {n}', { n: lines.length + short.length })}
        </PillButton>
      )}
      {open === 'new' && (
        <div className="rounded-[16px] bg-card text-card-foreground px-4">
          <ChangeForm
            at={Math.round(sound.at() ?? 0)}
            bpm={null}
            limits={[-1, Infinity]}
            tooNear={(at, value) => tooNear(null, at, value)}
            onCancel={() => setOpen(null)}
            onDone={(at, value) => {
              set(added(at, value));
              setOpen(null);
            }}
          />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {open !== 'new' && bpm != null && clock.source != null && (
          <PillButton size="md" variant="outline" fullWidth={false} icon={<Plus className="w-4 h-4" />} onClick={() => setOpen('new')}>
            {t('Add a change')}
          </PillButton>
        )}
        {lines.length > 1 && clock.hearable && lines[1] && (
          <ListenButton sound={sound} name="changes" label={t('Hear the change')} plan={(d) => listenPlan(clock.beats, Math.max(0, lines[1].at - 4000), d)} />
        )}
      </div>
      {clock.source != null && (
        <div className="flex flex-col gap-3 pt-2">
          <Small>{t('Made with a click? Its click track or its MIDI file gives the exact tempo. Export it from the same start as the recording: it stays on this device.')}</Small>
          <div className="flex flex-wrap gap-2">
            <PillButton size="md" variant="outline" fullWidth={false} disabled={!!busy} icon={<Upload className="w-4 h-4" />} onClick={() => pick('click')}>
              {t('Click track')}
            </PillButton>
            <PillButton size="md" variant="outline" fullWidth={false} disabled={!!busy} icon={<FileMusic className="w-4 h-4" />} onClick={() => pick('midi')}>
              {t('MIDI file')}
            </PillButton>
          </div>
          <input
            ref={picker}
            type="file"
            accept={clockAccept}
            hidden
            data-clock-file
            aria-label={clockAccept === 'audio/*' ? t('Click track file') : t('MIDI file')}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void read(f);
            }}
          />
        </div>
      )}
      {(busy || note) && (
        <p role="status" className="bw-body-md">
          {busy ?? note}
        </p>
      )}
    </div>
  );
};

const LineRow: React.FC<{ line: TempoLine; first: boolean; onEdit: () => void; onRemove?: () => void }> = ({ line, first, onEdit, onRemove }) => {
  const t = useT();
  const when = first ? t('From the start') : t('From {time}', { time: minutes(line.at) });
  return (
    <div className="flex items-center gap-2 min-h-14 py-1">
      <span className="flex-1 min-w-0 bw-body-lg">
        {when}: <span className="font-semibold whitespace-nowrap">{line.bpm}</span>
      </span>
      <IconButton label={t('Change: {name}', { name: `${when}, ${line.bpm} BPM` })} icon={<Pencil />} variant="ghost" onClick={onEdit} />
      {onRemove ? <IconButton label={t('Remove: {name}', { name: `${when}, ${line.bpm} BPM` })} icon={<Trash2 />} variant="ghost" onClick={onRemove} /> : <span className="w-11 shrink-0" aria-hidden />}
    </div>
  );
};

/** When it changes, and to what. */
const ChangeForm: React.FC<{ at: number | null; bpm: number | null; limits: [number, number]; tooNear: (at: number, bpm: number) => string | undefined; onDone: (at: number, bpm: number) => void; onCancel: () => void }> = ({ at, bpm, limits, tooNear, onDone, onCancel }) => {
  const t = useT();
  const [from, setFrom] = React.useState(at ? minutes(at) : '');
  const [value, setValue] = React.useState(bpm ? String(bpm) : '');
  const [asked, setAsked] = React.useState(false);
  const nearId = React.useId();
  const seconds = parseDurationText(from);
  // Not touched: to the thousandth, as it was.
  const ms = at == null ? 0 : from === minutes(at) ? at : typeof seconds === 'number' ? seconds * 1000 : null;
  const n = Number(value);
  const okBpm = n >= MIN_BPM && n <= MAX_BPM;
  const okAt = at == null || (ms != null && ms > Math.max(0, limits[0]) && ms < limits[1]);
  const near = asked && okAt && okBpm ? tooNear(ms ?? 0, n) : undefined;
  const done = () => {
    setAsked(true);
    if (okAt && okBpm && !tooNear(ms ?? 0, n)) onDone(ms ?? 0, n);
  };
  return (
    <form
      className="flex flex-col gap-3 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        done();
      }}
    >
      <div className="flex flex-wrap gap-3 items-start">
        {at != null && <PillField className="flex-1 min-w-[8rem]" label={t('From minute')} aria-label={t('From minute (minutes:seconds)')} value={from} placeholder="1:32" inputMode="numeric" autoFocus onChange={(e) => setFrom(e.target.value)} error={asked && !okAt ? t('Write a time like 1:32, between the lines around it.') : undefined} />}
        <PillField className="flex-1 min-w-[6rem]" label="BPM" value={value} placeholder="120" inputMode="numeric" autoFocus={at == null} onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 3))} error={asked && !okBpm ? t('Between {a} and {b}.', { a: MIN_BPM, b: MAX_BPM }) : undefined} aria-invalid={!!near || (asked && !okBpm) || undefined} aria-describedby={near ? nearId : undefined} />
      </div>
      {near && (
        <p id={nearId} role="alert" className="text-destructive text-[14px] leading-[1.4]">
          {near}
        </p>
      )}
      <span className="flex gap-2">
        <PillButton type="submit" size="md" variant="dark" fullWidth={false}>
          {t('Done')}
        </PillButton>
        <PillButton size="md" variant="outline" fullWidth={false} onClick={onCancel}>
          {t('Cancel')}
        </PillButton>
      </span>
    </form>
  );
};
