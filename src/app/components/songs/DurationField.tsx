import React from 'react';
import { PillField } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';
import { formatDuration, parseDurationText } from '@/lib/songFields';

/*
 * A song's length in one box (song editor redesign, 12-15): "3:30" typed with
 * a colon, a dot or a comma, or "330" on a phone keypad that has no colon
 * (read as 3:30, never 330 seconds). Tidied to m:ss when the box is left.
 */

export interface DurationFieldProps {
  label?: string;
  /** Seconds; undefined = no length. */
  seconds: number | undefined;
  onChange: (seconds: number | undefined) => void;
  /** The onboarding sheet: the field on its dark surface. */
  tone?: 'default' | 'sheet';
  hideLabel?: boolean;
  className?: string;
  id?: string;
}

export const DurationField: React.FC<DurationFieldProps> = ({ label, seconds, onChange, tone = 'default', hideLabel, className, id }) => {
  const t = useT();
  const [text, setText] = React.useState(() => formatDuration(seconds));
  const [bad, setBad] = React.useState(false);
  // A new value from outside (a catalogue pick, a reset): the box shows it.
  const last = React.useRef(seconds);
  // The length before this edit: a wrong one ("3:75") puts it back, never erases it.
  const before = React.useRef(seconds);
  React.useEffect(() => {
    if (seconds !== last.current) {
      last.current = seconds;
      before.current = seconds;
      setText(formatDuration(seconds));
      setBad(false);
    }
  }, [seconds]);
  const send = (next: number | undefined) => {
    last.current = next;
    onChange(next);
  };
  const commit = (value: string) => {
    const parsed = parseDurationText(value);
    if (parsed !== null) send(parsed);
    return parsed;
  };
  return (
    <PillField
      id={id}
      label={label ?? t('Duration')}
      hideLabel={hideLabel}
      tone={tone}
      className={className}
      type="text"
      // The decimal pad has a "." on phones: "3.30" works as well as "330".
      inputMode="decimal"
      autoComplete="off"
      maxLength={6}
      value={text}
      placeholder="3:30"
      data-duration-field
      onChange={(e) => {
        const v = e.target.value.replace(/[^\d:.,]/g, '');
        setText(v);
        setBad(false);
        commit(v);
      }}
      onFocus={() => {
        before.current = last.current;
      }}
      onBlur={() => {
        const parsed = commit(text);
        if (parsed === null) {
          send(before.current);
          setText(formatDuration(before.current));
          setBad(true);
        } else {
          before.current = parsed;
          setText(formatDuration(parsed));
        }
      }}
      error={bad ? t('Type minutes and seconds, like 3:30 or 330.') : undefined}
    />
  );
};
