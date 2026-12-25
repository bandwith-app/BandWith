import React from 'react';
import { ChevronRight } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { oneFrame } from './EventSpots';
import { MemberRow, type ResolvedMember } from './parts';

/**
 * Who is coming, in one line (2.0): "5 of 5 going". Names only for who said
 * no or has not answered; everybody else is behind the line, with their role.
 */
export const AttendanceLine: React.FC<{
  members: ResolvedMember[];
  going: number;
  total: number;
  onOpen: () => void;
  /** Admins: change who is in it. */
  onEdit?: () => void;
  editLabel?: string;
  /** Rows shown before "+ 3 more". */
  max?: number;
  /** The notification's place for who said no is the sheet, next to Find a sub. */
  declinedInSheet?: boolean;
}> = ({ members, going, total, onOpen, onEdit, editLabel, max = 6, declinedInSheet }) => {
  const t = useT();
  const missing = members.filter((m) => m.status !== 'confirmed');
  const shown = missing.slice(0, max);
  return (
    <div data-testid="attendance-line" className="bg-card rounded-[16px] flex flex-col">
      <div className="flex items-center gap-1 pr-2">
        <button type="button" onClick={onOpen} className="flex-1 min-w-0 min-h-14 pl-4 py-2 flex items-center gap-2 text-left cursor-pointer">
          <span className="bw-h3 min-w-0 [overflow-wrap:anywhere]">{t('{done} of {total} going', { done: going, total })}</span>
          <span className="sr-only">{t('Open lineup details')}</span>
          <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
        {onEdit && (
          <button type="button" onClick={onEdit} aria-label={editLabel} className="shrink-0 min-h-11 px-2 bw-button-sm text-muted-foreground hover:text-foreground cursor-pointer">
            {t('EDIT')}
          </button>
        )}
      </div>
      {shown.length > 0 && (
        <button type="button" onClick={onOpen} {...oneFrame} className="mx-4 border-t border-border py-4 flex flex-col gap-4 text-left cursor-pointer">
          {shown.map((m, i) => (
            <MemberRow key={m.userId || i} member={m} spotted={!(declinedInSheet && m.status === 'declined')} />
          ))}
          {missing.length > shown.length && (
            <span className="bw-label-xs text-muted-foreground pl-14">{t('+ {count} MORE', { count: missing.length - shown.length })}</span>
          )}
        </button>
      )}
    </div>
  );
};
