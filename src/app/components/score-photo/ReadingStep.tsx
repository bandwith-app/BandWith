import React from 'react';
import { AlertTriangle, Check, Loader2 } from '@/app/components/icons';
import { FormError, PillButton } from '@/app/components/bw';
import { useT } from '@/lib/i18n';
import type { PageState } from '@/lib/scorePhoto/client';
import { ScanShell } from './ScanShell';
import type { PageView } from './PagesStep';

/** How far each page is. The server goes on by itself: closing the app loses nothing. */
export const ReadingStep: React.FC<{
  songTitle: string;
  pages: PageView[];
  states: PageState[];
  error: string | null;
  running: boolean;
  onRetry: () => void;
  onPages: () => void;
  onBack: () => void;
}> = ({ songTitle, pages, states, error, running, onRetry, onPages, onBack }) => {
  const t = useT();
  const noMusic = (s: PageState | undefined) => s?.state === 'done' && !s.first?.isMusic;
  /** Trying again can help: three tries on the same photo can't. */
  const failed = !running && states.some((s) => s.state === 'failed' && s.canRetry);
  const worn = states.some((s) => s.state === 'failed' && !s.canRetry);
  const wrong = states.some(noMusic);
  const done = states.filter((s) => s.state === 'done').length;
  return (
    <ScanShell
      step="reading"
      title={t('Reading the notes')}
      overline={songTitle}
      onBack={onBack}
      footer={
        !running ? (
          <div className="flex flex-col gap-2">
            {error && <FormError>{error}</FormError>}
            {(failed || error) && <PillButton onClick={onRetry}>{t('Try again')}</PillButton>}
            <PillButton variant={failed || error ? 'outline' : 'primary'} onClick={onPages}>
              {t('Back to the photos')}
            </PillButton>
          </div>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4">
        <p className="bw-body-lg" role="status">
          {running
            ? pages.length > 1
              ? t('{done} of {count} pages read. Each page is read twice, to catch mistakes.', { done, count: pages.length })
              : t('The page is read twice, to catch mistakes. This takes a minute or two.')
            : wrong || worn
              ? t('Take the photo again, or remove the page.')
              : t('Not every page could be read.')}
        </p>
        <ol className="flex flex-col gap-2">
          {pages.map((p, i) => {
            const s = states[i];
            return (
              <li key={p.id} className="flex items-center gap-3 rounded-[20px] bg-card text-card-foreground p-3" data-reading-state={noMusic(s) ? 'no-music' : (s?.state ?? 'waiting')}>
                <img src={p.url} alt="" className="w-12 h-16 object-cover object-top rounded-[8px] shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block bw-body-lg font-medium">{t('Page {number}', { number: i + 1 })}</span>
                  <span className="block bw-body-sm text-muted-foreground">
                    {noMusic(s)
                      ? t('No staff music found on this page.')
                      : s?.state === 'done'
                        ? t('Done')
                        : s?.state === 'failed'
                          ? t('Couldn’t be read')
                          : s?.state === 'reading'
                            ? t('Reading…')
                            : running
                              ? t('Sending…')
                              : t('Waiting')}
                  </span>
                </span>
                {noMusic(s) || s?.state === 'failed' ? (
                  <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden />
                ) : s?.state === 'done' ? (
                  <Check className="w-5 h-5 shrink-0" aria-hidden />
                ) : running ? (
                  <Loader2 className="w-5 h-5 shrink-0 animate-spin" aria-hidden />
                ) : null}
              </li>
            );
          })}
        </ol>
        {running && states.every((s) => s.state !== 'waiting') && <p className="bw-body-sm text-muted-foreground">{t('You can leave this page and come back later: the reading goes on.')}</p>}
      </div>
    </ScanShell>
  );
};
