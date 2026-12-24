import React from 'react';
import { BwSheet, FormSheet, PillButton, PillField, Toggle } from '@/app/components/bw';
import { SelectPill } from '@/app/components/bw/SelectPill';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { setSign, wordsOf, setWords, type CheckAction, type CheckState, type NoteAt } from '@/lib/scorePhoto/edit';
import { CLEFS } from '@/lib/scorePhoto/format';
import { parseVoice } from '@/lib/scorePhoto/notes';
import { hasMark, markValue, type Bar } from '@/lib/scorePhoto/score';
import { LateInput } from './LateInput';
import { clefName, keyName, noteName } from './texts';

const METERS = ['2/4', '3/4', '4/4', '5/4', '6/4', '2/2', '3/2', '3/8', '6/8', '7/8', '9/8', '12/8'];
const KEYS = Array.from({ length: 15 }, (_, i) => i - 7);
const ENDINGS = ['1', '2', '3', '4', '1,2', '1,2,3'];
const PLACES = ['segno', 'coda'];
/** As printed on paper, in every language. */
const JUMPS: Record<string, string> = {
  'to-coda': 'To Coda', fine: 'Fine', dc: 'D.C.', 'dc-fine': 'D.C. al Fine', 'dc-coda': 'D.C. al Coda', ds: 'D.S.', 'ds-fine': 'D.S. al Fine', 'ds-coda': 'D.S. al Coda',
};
const withCurrent = (list: string[], now: string | null) => (!now || list.includes(now) ? list : [now, ...list]);
const FIELD = 'h-11 w-full min-w-0 rounded-full bg-field border border-border px-4 bw-body-md text-foreground outline-none focus:border-foreground';

const Row: React.FC<{ label: string; wide?: boolean; children: React.ReactNode }> = ({ label, wide, children }) => (
  <label className="flex items-center gap-3 min-h-11">
    <span className="flex-1 min-w-0 bw-body-md">{label}</span>
    <span className={cn('shrink-0 flex justify-end', wide ? 'w-[74%] max-w-[320px]' : 'w-[52%] max-w-[240px]')}>{children}</span>
  </label>
);

interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** "Bar 12", over the title. */
  over: string;
  state: CheckState;
  part: number;
  bar: number;
  dispatch: (a: CheckAction) => void;
}

/** Everything on a bar that isn't a note: meter, key, clef, repeats, jumps, tempo. Every change counts at once and can be undone. */
export const SignsSheet: React.FC<SheetProps & { at: NoteAt }> = ({ open, onClose, over, state, part, bar, dispatch, at }) => {
  const t = useT();
  const b = state.score.parts[part].bars[bar];
  const to = (next: Bar) => dispatch({ type: 'edit', part, bar, to: next });
  /** One of several signs that take each other's place. */
  const pick = (names: string[], mark: string) => {
    const without = names.reduce((x, name) => setSign(x, name, null), b);
    to(mark ? setSign(without, mark, mark) : without);
  };
  const tempo = /^(?:([whqes]\.?)=)?(\d+)$/.exec(markValue(b, 'tempo') ?? '');
  const unit = tempo?.[1] ?? 'q';
  const setTempo = (u: string, n: string) => {
    const value = Number(n);
    if (!n) to(setSign(b, 'tempo', null));
    else if (value >= 20 && value <= 400) to(setSign(b, 'tempo', `tempo:${u}=${Math.round(value)}`));
  };
  const ending = markValue(b, 'ending');
  // The hold stands over a note of the upper voice; grace notes aren't counted.
  const upper = parseVoice(b.notes);
  const place = upper.slice(0, at.index + 1).filter((n) => n.kind !== 'grace').length;
  const hold = b.marks.find((m) => m === 'fermata' || m.startsWith('fermata:'));
  const held = !!hold && (Number(hold.slice(8)) || upper.filter((n) => n.kind !== 'grace').length) === place;
  const none = t('None', { context: 'sign' });
  return (
    <BwSheet open={open} onClose={onClose} tone="light" zIndex={170} overline={over} title={t('Signs')} footer={<PillButton onClick={onClose}>{t('Done')}</PillButton>}>
      <div className="flex flex-col gap-2" data-signs>
        <p className="bw-body-sm text-muted-foreground">{t('Meter, key and clef count from this bar to the next change.')}</p>
        <Row label={t('Meter')}>
          <SelectPill className="w-full" value={b.time} data-sign="time" onChange={(e) => dispatch({ type: 'context', part, bar, to: { time: e.target.value } })}>
            {withCurrent(METERS, b.time).map((m) => (
              <option key={m}>{m}</option>
            ))}
          </SelectPill>
        </Row>
        <Row label={t('Key')}>
          <SelectPill className="w-full" value={b.key} data-sign="key" onChange={(e) => dispatch({ type: 'context', part, bar, to: { key: Number(e.target.value) } })}>
            {KEYS.map((k) => (
              <option key={k} value={k}>
                {keyName(k, t)}
              </option>
            ))}
          </SelectPill>
        </Row>
        <Row label={t('Clef')}>
          <SelectPill className="w-full" value={b.clef} data-sign="clef" onChange={(e) => dispatch({ type: 'context', part, bar, to: { clef: e.target.value } })}>
            {CLEFS.map((c) => (
              <option key={c} value={c}>
                {clefName(c, t)}
              </option>
            ))}
          </SelectPill>
        </Row>
        <Row label={t('Repeat starts here')}>
          <Toggle checked={hasMark(b, 'repeat-start')} onCheckedChange={(on) => to(setSign(b, 'repeat-start', on ? 'repeat-start' : null))} data-sign="repeat-start" />
        </Row>
        <Row label={t('Repeat ends here')}>
          <Toggle checked={hasMark(b, 'repeat-end')} onCheckedChange={(on) => to(setSign(b, 'repeat-end', on ? 'repeat-end' : null))} data-sign="repeat-end" />
        </Row>
        <Row label={t('Ending', { context: 'repeat' })}>
          <SelectPill className="w-full" value={ending ?? ''} data-sign="ending" onChange={(e) => to(setSign(b, 'ending', e.target.value ? `ending:${e.target.value}` : null))}>
            <option value="">{none}</option>
            {withCurrent(ENDINGS, ending).map((n) => (
              <option key={n} value={n}>
                {n.split(',').map((x) => `${x}.`).join(' ')}
              </option>
            ))}
          </SelectPill>
        </Row>
        <Row label={t('Place to jump to')}>
          <SelectPill className="w-full" value={PLACES.find((m) => hasMark(b, m)) ?? ''} data-sign="place" onChange={(e) => pick(PLACES, e.target.value)}>
            <option value="">{none}</option>
            <option value="segno">Segno</option>
            <option value="coda">Coda</option>
          </SelectPill>
        </Row>
        <Row label={t('Jump')}>
          <SelectPill className="w-full" value={Object.keys(JUMPS).find((m) => hasMark(b, m)) ?? ''} data-sign="jump" onChange={(e) => pick(Object.keys(JUMPS), e.target.value)}>
            <option value="">{none}</option>
            {Object.entries(JUMPS).map(([mark, words]) => (
              <option key={mark} value={mark}>
                {words}
              </option>
            ))}
          </SelectPill>
        </Row>
        <Row label={t('Letter or section')}>
          <LateInput className={FIELD} value={markValue(b, 'rehearsal') ?? ''} maxLength={12} data-sign="rehearsal" onCommit={(x) => to(setSign(b, 'rehearsal', x ? `rehearsal:${x}` : null))} />
        </Row>
        <Row label={t('Tempo')} wide>
          <span className="flex gap-2 w-full">
            <SelectPill className="flex-1 min-w-0" value={unit} aria-label={t('The note the tempo counts')} data-sign="tempo-note" onChange={(e) => tempo && setTempo(e.target.value, tempo[2])}>
              <option value="q">{t('Quarter note')}</option>
              <option value="q.">{t('Dotted quarter note')}</option>
              <option value="h">{t('Half note')}</option>
              <option value="h.">{t('Dotted half note')}</option>
              <option value="e">{t('Eighth note')}</option>
              {!['q', 'q.', 'h', 'h.', 'e'].includes(unit) && <option value={unit}>{unit}</option>}
            </SelectPill>
            <LateInput className={`${FIELD} !w-[76px] !px-3 text-center`} value={tempo?.[2] ?? ''} inputMode="numeric" maxLength={3} aria-label={t('Tempo')} data-sign="tempo" onCommit={(n) => setTempo(unit, n)} />
          </span>
        </Row>
        <Row label={t('Hold the chosen note')}>
          <Toggle checked={held} disabled={at.voice !== 'notes' || !place} onCheckedChange={(on) => to(setSign(b, 'fermata', on ? `fermata:${place}` : null))} data-sign="fermata" />
        </Row>
      </div>
    </BwSheet>
  );
};

/** The words under a bar: one field for each note, so a word can't slide to the next one. */
export const WordsSheet: React.FC<SheetProps> = ({ open, onClose, over, state, part, bar, dispatch }) => {
  const t = useT();
  const b = state.score.parts[part].bars[bar];
  const was = wordsOf(state.score.parts[part], bar);
  const [words, setWordsNow] = React.useState<string[]>([]);
  // What the bar has when the sheet opens.
  const [opened, setOpened] = React.useState(false);
  if (open !== opened) {
    setOpened(open);
    if (open) setWordsNow(was.map((w) => w.word));
  }
  const dirty = open && was.some((w, i) => w.word !== (words[i] ?? '').trim());
  const save = () => {
    if (dirty) dispatch({ type: 'edit', part, bar, to: setWords(b, words) });
    onClose();
  };
  return (
    <FormSheet open={open} onClose={onClose} tone="light" zIndex={170} overline={over} title={t('Words')} primary={{ label: t('Done'), onClick: save }} leaveGuard={{ dirty, onSave: save }}>
      <div className="flex flex-col gap-4" data-words>
        <p className="bw-body-sm text-muted-foreground">{t('One syllable for each note. End it with a hyphen when the word goes on.')}</p>
        {was.map(({ index }, i) => (
          <PillField
            key={index}
            label={noteName(b, { voice: 'notes', index }, t)}
            value={words[i] ?? ''}
            maxLength={40}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            data-word={i}
            onChange={(e) => setWordsNow((now) => was.map((_, k) => (k === i ? e.target.value : (now[k] ?? ''))))}
          />
        ))}
        {!was.length && <p className="bw-body-md">{t('This bar has no notes to sing.')}</p>}
      </div>
    </FormSheet>
  );
};
