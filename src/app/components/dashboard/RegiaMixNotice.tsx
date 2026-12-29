/**
 * Beside Play, on the device that plays the gig: a file in another key, or with its click, that isn't made yet or
 * couldn't be; and the click on the right, one tap from stereo. A song that
 * sounds is never cut: what changed starts at its next Play. The file as it is plays only when asked for here.
 */
import React from 'react';
import type { RegiaMix, StageRegia } from '@/app/components/event/useStageRegia';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';

const mixSays = (m: RegiaMix, t: ReturnType<typeof useT>) =>
  m.state === 'preparing'
    ? m.key
      ? t('Preparing “{title}” in {key}…', { title: m.title, key: m.to ?? m.key })
      : t('Preparing the click for “{title}”…', { title: m.title })
    : m.state === 'unsupported'
      ? t('This device can’t change a track’s key.')
      : m.state === 'long'
        ? t('“{title}” is too long to change its key on this device.', { title: m.title })
        : t('“{title}” couldn’t be prepared.', { title: m.title });

const BUTTON = 'min-h-11 px-4 rounded-full border border-white/40 text-white bw-label-xs whitespace-nowrap';

export const RegiaMixNotice: React.FC<{ regia: StageRegia; className?: string }> = ({ regia, className }) => {
  const t = useT();
  const m = regia.mix;
  if (!m && !regia.over && !regia.stereo && !regia.nextPlay) return null;
  const tap = (act: () => void) => () => {
    haptic.tap();
    act();
  };
  return (
    <div data-regia-mix className={`flex flex-wrap items-center gap-2 ${className ?? ''}`}>
      {m && (
        <>
          <p role={m.state === 'preparing' ? 'status' : 'alert'} className="flex-1 min-w-[14ch] bw-body-sm text-white [overflow-wrap:anywhere]">
            {mixSays(m, t)}
            {m.state === 'preparing' && regia.kept && (
              <>
                {' '}
                {/* A new one at every tap, so each tap is seen. */}
                <span key={regia.keptAsks} data-kept-line className="animate-in fade-in duration-700">
                  {regia.keptPlays ? t('It plays as soon as it’s ready.') : t('Tap Play when it’s ready.')}
                </span>
              </>
            )}
          </p>
          {m.state === 'failed' && (
            <button type="button" className={BUTTON} onClick={tap(() => regia.retryMix())}>
              {t('Try again')}
            </button>
          )}
          <button type="button" className={BUTTON} onClick={tap(() => regia.playAsItIs())}>
            {m.key ? t('Play in {key}', { key: m.key }) : t('Play without the click')}
          </button>
        </>
      )}
      {!m && regia.over && (
        <p role="status" className="bw-body-sm text-white [overflow-wrap:anywhere]">
          {regia.over.why === 'ready'
            ? t('{title} is ready. Tap Play.', { title: regia.over.title })
            : `${t('“{title}” is already under way: its track isn’t playing.', { title: regia.over.title })}${regia.over.canRestart ? ` ${t('Start the song again to hear it.')}` : ''}`}
        </p>
      )}
      {!m && regia.nextPlay && (
        <p role="status" className="bw-body-sm text-white">
          {regia.nextPlay === 'stereo' ? t('Stereo from the next Play.') : t('The change starts at the next Play.')}
        </p>
      )}
      {!m && regia.stereo && (
        <button type="button" className={BUTTON} aria-label={t('Click on the right. Tap for stereo.')} onClick={tap(() => regia.stereo?.())}>
          {t('Click on the right')}
        </button>
      )}
    </div>
  );
};
