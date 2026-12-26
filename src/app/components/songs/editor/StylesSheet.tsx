import React from 'react';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { PillButton, PillField } from '@/app/components/bw/Form';
import { BwSheet } from '@/app/components/bw/Screen';
import { useMemberNames, useVoiceAssignment, voiceClass, voicePartLabel } from '@/app/components/ui/VoiceParts';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { useOnlyMine } from '@/lib/songBand';
import { STYLE_NAME_MAX, type StyleNames } from '@/lib/songPage/bandMarks';
import { inkVar, type Ink, type Inks } from '@/lib/songPage/inks';
import { VOICE_TAGS, type VoiceTag } from '@/lib/voiceParts';
import { OpenRow } from './parts';
import { Swatches } from './Swatches';

/** The names as they are kept: only the ones that say something else than the app does. */
const named = (all: Record<VoiceTag, string>, own: (v: VoiceTag) => string): StyleNames | undefined => {
  const out = Object.fromEntries(VOICE_TAGS.flatMap((v) => (all[v].trim() && all[v].trim() !== own(v) ? [[v, all[v].trim()]] : []))) as StyleNames;
  return Object.keys(out).length ? out : undefined;
};

/** What this song's four styles are called, and who sings them. What is typed is kept when the sheet closes. */
export const StylesSheet: React.FC<{ names: StyleNames | null; inks?: Inks; onSet: (to: { names?: StyleNames; inks?: Inks }) => void; onClose: () => void }> = ({ names, inks, onSet, onClose }) => {
  const t = useT();
  const mine = useOnlyMine();
  const assignment = useVoiceAssignment();
  const people = useMemberNames();
  const own = (v: VoiceTag) => voicePartLabel(v, t);
  const [typed, setTyped] = React.useState(() => Object.fromEntries(VOICE_TAGS.map((v) => [v, names?.[v] ?? ''])) as Record<VoiceTag, string>);
  const [painted, setPainted] = React.useState<Inks>(() => ({ ...inks }));
  const close = () => {
    const next = named(typed, own);
    const renamed = JSON.stringify(next ?? {}) !== JSON.stringify(named({ v2: '', bv: '', all: '', sp: '', ...names }, own) ?? {});
    const recolored = VOICE_TAGS.some((v) => painted[v] !== inks?.[v]);
    if (renamed || recolored) onSet({ names: renamed ? next : (names ?? undefined), inks: recolored ? painted : inks });
    onClose();
  };
  const singers = (v: VoiceTag) => (v === 'all' ? [] : (assignment?.parts?.[v] ?? []).flatMap((id) => people.get(id) ?? []));
  return (
    <BwSheet tone="light" open onClose={close} zIndex={120} title={t('Styles')} footer={<PillButton onClick={close}>{t('Done')}</PillButton>}>
      <div className="flex flex-col gap-5">
        <div className="flex items-start gap-3">
          <p className="flex-1 min-w-0 bw-body-md text-muted-foreground">{mine ? t('Call them what you need: a voice, a name, a reminder.') : t('Call them what the band needs: a voice, a name, a reminder. Everyone sees them.')}</p>
          <AcademyHelpButton article="mark-voice-parts" size="sm" />
        </div>
        {VOICE_TAGS.map((v) => {
          const who = singers(v);
          return (
            <div key={v} data-style={v} className="flex flex-col items-start gap-2">
              {/* As it reads in the song. */}
              <span aria-hidden className={cn('text-[17px] leading-[1.5] [overflow-wrap:anywhere]', voiceClass(v))} style={painted[v] && ({ [`--voice-${v}`]: inkVar(painted[v]) } as React.CSSProperties)}>
                {typed[v].trim() || own(v)}
              </span>
              <PillField
                label={t('Name of {style}', { style: own(v) })}
                hideLabel
                value={typed[v]}
                maxLength={STYLE_NAME_MAX}
                placeholder={own(v)}
                onChange={(e) => setTyped((all) => ({ ...all, [v]: e.target.value }))}
                hint={who.length ? t('Sung by {names}', { names: who.join(', ') }) : undefined}
                autoComplete="off"
                enterKeyHint="done"
              />
              <Swatches label={t('Color of {style}', { style: typed[v].trim() || own(v) })} value={painted[v]} onPick={(ink?: Ink) => setPainted((all) => ({ ...all, [v]: ink }))} className="-ml-2" />
            </div>
          );
        })}
        {!mine && assignment?.onAssign && (
          <OpenRow
            label={t('Who sings what')}
            hint={t('Each voice, and the person who sings it')}
            onClick={() => {
              close();
              assignment.onAssign!();
            }}
          />
        )}
      </div>
    </BwSheet>
  );
};
