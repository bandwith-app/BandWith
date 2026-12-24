import React from 'react';
import { Capacitor } from '@capacitor/core';
import { AlertTriangle, ArrowDown, ArrowUp, Camera, FileMusic, Image as ImageIcon, Loader2, Trash2 } from '@/app/components/icons';
import { FormError, IconButton, PillButton } from '@/app/components/bw';
import { DotCheckbox } from '@/app/components/ui/DotCheckbox';
import { useT } from '@/lib/i18n';
import { MAX_PAGES_PER_JOB } from '@/lib/scorePhoto/format';
import { ScanShell } from './ScanShell';
import { problemText } from './texts';

export interface PageView {
  id: string;
  url: string;
  width: number;
  height: number;
  problems: string[];
}

/** A computer has no page camera worth using: only the files. */
export const hasPageCamera = () => Capacitor.isNativePlatform() || (typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches);

/** The pages, in order, and the word that the music may be used. */
export const PagesStep: React.FC<{
  songTitle: string;
  pages: PageView[];
  opening: number;
  rights: boolean;
  error: string | null;
  /** The pages kept on the device couldn't be opened: nothing can be added over them. */
  locked: boolean;
  onRights: (v: boolean) => void;
  onFiles: (files: File[]) => void;
  onOpen: (id: string) => void;
  onMove: (id: string, by: 1 | -1) => void;
  onRemove: (id: string) => void;
  onRead: () => void;
  onBack: () => void;
  /** Demo only: a made-up page, without a camera. */
  onSample?: () => void;
}> = ({ songTitle, pages, opening, rights, error, locked, onRights, onFiles, onOpen, onMove, onRemove, onRead, onBack, onSample }) => {
  const t = useT();
  const camera = React.useRef<HTMLInputElement | null>(null);
  const library = React.useRef<HTMLInputElement | null>(null);
  const full = locked || pages.length + opening >= MAX_PAGES_PER_JOB;
  const withCamera = hasPageCamera();
  const picked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])].slice(0, MAX_PAGES_PER_JOB - pages.length);
    e.target.value = '';
    if (files.length) onFiles(files);
  };
  return (
    <ScanShell
      step="pages"
      title={t('Photos of the score')}
      overline={songTitle}
      onBack={onBack}
      footer={
        <div className="flex flex-col gap-3">
          <button
            type="button"
            role="checkbox"
            aria-checked={rights}
            data-rights
            onClick={() => onRights(!rights)}
            className="flex items-start gap-3 text-left min-h-11 rounded-[14px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            <DotCheckbox checked={rights} inactiveColor="var(--color-muted-foreground)" />
            <span className="bw-body-sm flex-1">
              {t('I may use this music with my band: I wrote it, it’s in the public domain, or I have the rights holder’s permission.')}
            </span>
          </button>
          <p className="bw-body-sm text-muted-foreground">{t('Tapping Read sends the photos to Claude, an AI service by Anthropic, to read them. Anthropic normally deletes them within 30 days.')}</p>
          {error && <FormError>{error}</FormError>}
          <PillButton onClick={onRead} disabled={!pages.length || !rights || opening > 0}>
            {pages.length > 1 ? t('Read {count} pages', { count: pages.length }) : t('Read the page')}
          </PillButton>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {pages.length === 0 && (
          <div className="flex flex-col gap-2">
            <p className="bw-body-lg">{t('Turn a paper score into notes your band can use.')}</p>
            <ul className="bw-body-md text-muted-foreground flex flex-col gap-1">
              <li>{t('Lay the page flat, in good light.')}</li>
              <li>{t('Hold the phone right above it, the whole page in the picture.')}</li>
              <li>{t('Printed music reads best. Handwriting needs more checking.')}</li>
            </ul>
          </div>
        )}
        {pages.length > 0 && (
          <ol className="flex flex-col gap-2">
            {pages.map((p, i) => {
              const name = t('Page {number}', { number: i + 1 });
              return (
                <li key={p.id} data-scan-page={i + 1} className="flex items-center gap-3 rounded-[20px] bg-card text-card-foreground p-3">
                  <button type="button" onClick={() => onOpen(p.id)} aria-label={t('Change the corners of page {number}', { number: i + 1 })} className="shrink-0 rounded-[8px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground">
                    <img src={p.url} alt="" className="w-16 h-[88px] object-cover object-top rounded-[8px]" />
                  </button>
                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <p className="bw-body-lg font-medium">{name}</p>
                    {p.problems.map((x) => (
                      <p key={x} className="bw-body-sm flex items-start gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                        {problemText(x, t)}
                      </p>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {pages.length > 1 && (
                      <span className="flex flex-col gap-1.5">
                        <IconButton size="sm" variant="ghost" label={t('Move page {number} up', { number: i + 1 })} icon={<ArrowUp />} disabled={i === 0} onClick={() => onMove(p.id, -1)} />
                        <IconButton size="sm" variant="ghost" label={t('Move page {number} down', { number: i + 1 })} icon={<ArrowDown />} disabled={i === pages.length - 1} onClick={() => onMove(p.id, 1)} />
                      </span>
                    )}
                    <IconButton size="sm" variant="ghost" label={t('Remove page {number}', { number: i + 1 })} icon={<Trash2 />} onClick={() => onRemove(p.id)} />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {opening > 0 && (
          <p role="status" className="bw-body-md flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
            {t('Straightening the photos…')}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {withCamera && (
            <PillButton size="md" fullWidth={false} variant={pages.length ? 'outline' : 'primary'} icon={<Camera className="w-[18px] h-[18px]" />} disabled={full} onClick={() => camera.current?.click()}>
              {pages.length ? t('Next page') : t('Take a photo')}
            </PillButton>
          )}
          <PillButton size="md" fullWidth={false} variant="outline" icon={<ImageIcon className="w-[18px] h-[18px]" />} disabled={full} onClick={() => library.current?.click()}>
            {t('Choose photos')}
          </PillButton>
          {onSample && (
            <PillButton size="md" fullWidth={false} variant="outline" icon={<FileMusic className="w-[18px] h-[18px]" />} disabled={full} onClick={onSample}>
              {t('Use a sample page')}
            </PillButton>
          )}
        </div>
        <p className="bw-body-sm text-muted-foreground">
          {t('BandWith keeps the photos only on this device and deletes them when you’re done, or after two days. Slurs, dynamics and accents aren’t read yet.')}
        </p>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label={t('Take a photo')} data-scan-camera onChange={picked} />
      <input ref={library} type="file" accept="image/*" multiple hidden aria-label={t('Choose photos')} data-scan-library onChange={picked} />
    </ScanShell>
  );
};
