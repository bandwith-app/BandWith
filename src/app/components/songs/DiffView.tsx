import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { diffHunks, type DiffLine } from '@/lib/songSuggestions';

/** What changes between two texts, line by line (suggestions, versions of a song). */
export const DiffView: React.FC<{ diff: DiffLine[] }> = ({ diff }) => {
  const t = useT();
  const hunks = diffHunks(diff, 2);
  if (!diff.some((d) => d.op !== 'same')) {
    return <p className="bw-body-sm text-muted-foreground">{t('No differences from the current version.')}</p>;
  }
  return (
    <div className="rounded-[24px] bg-card text-card-foreground p-3 font-mono text-[14px] leading-6 overflow-x-auto" aria-label={t('Changes')}>
      {hunks.map((h, i) =>
        h === null ? (
          <div key={`gap-${i}`} className="px-2 text-muted-foreground select-none" aria-hidden>
            ⋯
          </div>
        ) : (
          <div
            key={i}
            className={cn(
              'flex gap-2 px-2 rounded-lg whitespace-pre-wrap [overflow-wrap:anywhere]',
              h.op === 'add' && 'bg-accent/25',
              h.op === 'del' && 'text-muted-foreground line-through decoration-1',
            )}
          >
            <span className="w-3 shrink-0 select-none" aria-label={h.op === 'add' ? t('Added') : h.op === 'del' ? t('Removed') : undefined}>
              {h.op === 'add' ? '+' : h.op === 'del' ? '−' : ' '}
            </span>
            <span className="min-w-0">{h.text || ' '}</span>
          </div>
        ),
      )}
    </div>
  );
};
