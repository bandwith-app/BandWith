import React from 'react';
import { ActionSheet, useConfirm } from '@/app/components/bw';
import { Clock, Trash2 } from '@/app/components/icons';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useOptionalBand } from '@/lib/BandContext';
import { useT } from '@/lib/i18n';
import { isDemoMode } from '@/lib/supabase';
import { checkPages } from '@/lib/scorePhoto/checks';
import { closeReading, readPages, ReadError, waitingPage, type PageState } from '@/lib/scorePhoto/client';
import { dropDraft, loadDraft, saveDraft, type Draft, type PageResult } from '@/lib/scorePhoto/draft';
import { checkReducer, leftToCheck, startCheck, type CheckAction, type CheckState } from '@/lib/scorePhoto/edit';
import { cornersOf, openPhoto, preparePage, type PreparedPage } from '@/lib/scorePhoto/pagePicture';
import { toMusicXml } from '@/lib/scorePhoto/toMusicXml';
import { CheckStep, EditStep } from './CheckStep';
import { CropStep } from './CropStep';
import { PagesStep, type PageView } from './PagesStep';
import type { PageImage } from './PhotoStrip';
import { ReadingStep } from './ReadingStep';
import { ReviewStep } from './ReviewStep';
import { readProblemText } from './texts';

export interface ScorePhotoResult {
  /** MusicXML 4.0, partwise, one part per staff. */
  xml: string;
  /** The title printed on the page, when there is one. */
  title: string | null;
  pages: number;
  /** The bars the person was asked about. Part and bar count from 0, in the order of the file; `reason` is one of DoubtReason. */
  doubts: { part: number; bar: number; reason: string }[];
}

export interface ScorePhotoFlowProps {
  songTitle: string;
  /** The band whose pages are counted. The band on screen when it isn't said. */
  bandId?: string;
  onCancel: () => void;
  /** Runs only after the person went through every doubtful bar. While it runs the button waits; when it throws, nothing is lost. */
  onAccept: (r: ScorePhotoResult) => Promise<void>;
}

interface Page extends PageView {
  jpeg: Blob;
}

type Step = { at: 'loading' } | { at: 'pages' } | { at: 'crop'; file: Blob; replaces: string | null; retake: 'camera' | 'library' } | { at: 'reading' } | { at: 'check' } | { at: 'edit'; part: number; bar: number };

/** Above this share of doubtful bars a better photo is quicker than checking them all. */
const POOR_SHARE = 0.4;

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `p${Date.now()}${Math.random()}`);

/**
 * From photos of a paper score to checked notes: take the pages, straighten
 * them, have them read twice, look at every bar in doubt, accept. What comes
 * out is MusicXML; nobody else sees anything before.
 */
export const ScorePhotoFlow: React.FC<ScorePhotoFlowProps> = ({ songTitle, bandId: givenBand, onCancel, onAccept }) => {
  const t = useT();
  const owner = useOptionalAuth()?.user?.id ?? 'demo';
  const band = useOptionalBand()?.selectedBand?.id;
  const bandId = givenBand ?? band ?? '';

  const [step, setStep] = React.useState<Step>({ at: 'loading' });
  const [pages, setPages] = React.useState<Page[]>([]);
  const [opening, setOpening] = React.useState(0);
  const [rights, setRights] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [jobId, setJobId] = React.useState<string | null>(null);
  const [states, setStates] = React.useState<PageState[]>([]);
  const [running, setRunning] = React.useState(false);
  const [check, setCheck] = React.useState<CheckState | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [leaving, setLeaving] = React.useState(false);
  const [confirmSheet, confirm] = useConfirm();

  const startedAt = React.useRef(Date.now());
  /** The photos as taken, for moving the corners again. Only while this page is open. */
  const originals = React.useRef(new Map<string, Blob>());
  const urls = React.useRef(new Set<string>());
  const stop = React.useRef<AbortController | null>(null);
  const over = React.useRef(false);

  const urlOf = (jpeg: Blob) => {
    const url = URL.createObjectURL(jpeg);
    urls.current.add(url);
    return url;
  };
  React.useEffect(() => {
    const all = urls.current;
    return () => {
      stop.current?.abort();
      all.forEach((u) => URL.revokeObjectURL(u));
      all.clear();
    };
  }, []);

  // ---------------------------------------------------------- picking up --

  const resume = React.useRef<(p: Page[], job: string | null) => void>(() => undefined);
  React.useEffect(() => {
    let live = true;
    void loadDraft(owner, bandId, songTitle).then((d) => {
      if (!live) return;
      if (!d || !d.pages.length) return setStep({ at: 'pages' });
      startedAt.current = d.startedAt;
      const was = d.pages.map((p): Page => {
        const jpeg = new Blob([p.jpeg], { type: 'image/jpeg' });
        return { id: p.id, jpeg, url: urlOf(jpeg), width: p.width, height: p.height, problems: p.problems };
      });
      setPages(was);
      setRights(d.rights);
      setJobId(d.jobId);
      setStates(was.map((_, i) => (d.results[i]?.first ? { state: 'done', canRetry: true, ...d.results[i]! } : waitingPage())));
      if (d.check) {
        setCheck({ ...d.check, past: [] });
        setStep({ at: 'check' });
      } else if (d.jobId) {
        setStep({ at: 'reading' });
        resume.current(was, d.jobId);
      } else setStep({ at: 'pages' });
    });
    return () => {
      live = false;
    };
    // The song and the band don't change while the flow is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----------------------------------------------------------- keeping it --

  React.useEffect(() => {
    if (step.at === 'loading' || over.current) return;
    let live = true;
    const timer = setTimeout(() => {
      void (async () => {
        if (!pages.length) return dropDraft(owner);
        const draft: Draft = {
          bandId,
          songTitle,
          startedAt: startedAt.current,
          pages: await Promise.all(pages.map(async (p) => ({ id: p.id, jpeg: await bytesOf(p.jpeg), width: p.width, height: p.height, problems: p.problems }))),
          rights,
          jobId,
          results: states.map((s): PageResult | null => (s.state === 'done' ? { first: s.first, second: s.second } : null)),
          check: check && { score: check.score, items: check.items },
        };
        // Accepted or discarded meanwhile: nothing comes back.
        if (live && !over.current) await saveDraft(owner, draft);
      })();
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [step.at, pages, rights, jobId, states, check, owner, bandId, songTitle]);

  // ---------------------------------------------------------------- pages --

  /** Other pages than those that were read: the reading starts over. */
  const forgetReading = () => {
    stop.current?.abort();
    if (jobId) void closeReading(jobId, false);
    setJobId(null);
    setStates([]);
    setCheck(null);
    setRunning(false);
    setError(null);
  };

  const put = (file: Blob, p: PreparedPage, replaces: string | null) => {
    const page: Page = { id: replaces ?? newId(), jpeg: p.jpeg, url: urlOf(p.jpeg), width: p.width, height: p.height, problems: p.look.problems };
    originals.current.set(page.id, file);
    setPages((was) => (replaces ? was.map((x) => (x.id === replaces ? page : x)) : [...was, page]));
  };

  const onFiles = async (files: File[]) => {
    setError(null);
    forgetReading();
    if (files.length === 1) return setStep({ at: 'crop', file: files[0], replaces: null, retake: 'camera' });
    // Several at once: straightened one after the other, each can still be opened.
    setOpening((n) => n + files.length);
    let bad = 0;
    for (const file of files) {
      try {
        const photo = await openPhoto(file);
        const page = await preparePage(photo, cornersOf(photo).quad);
        if (over.current) return;
        put(file, page, null);
      } catch {
        bad++;
      } finally {
        setOpening((n) => n - 1);
      }
    }
    if (bad) setError(bad === 1 ? t('1 picture couldn’t be opened. Choose a JPEG or PNG photo.') : t('{count} pictures couldn’t be opened. Choose JPEG or PNG photos.', { count: bad }));
  };

  const sample = async () => {
    // Said again for the bundler: the demo's page never ships.
    if (!import.meta.env.DEV) return;
    const { demoPageFile } = await import('@/lib/demo/demoScorePhoto');
    await onFiles([await demoPageFile()]);
  };

  // -------------------------------------------------------------- reading --

  const finish = (all: PageState[]) => {
    if (!all.length || all.some((s) => s.state !== 'done' || !s.first?.isMusic)) return;
    const next = startCheck(checkPages(all.map((s) => s.first!), all.map((s) => s.second), pagesNow.current));
    setCheck(next);
    setStep({ at: 'check' });
  };
  const pagesNow = React.useRef<Page[]>(pages);
  pagesNow.current = pages;

  const read = async (these: Page[], job: string | null) => {
    pagesNow.current = these;
    stop.current?.abort();
    const control = new AbortController();
    stop.current = control;
    setError(null);
    setRunning(true);
    setStep({ at: 'reading' });
    try {
      const all = await readPages({
        bandId,
        jobId: job,
        pages: these,
        signal: control.signal,
        onJob: (id) => !control.signal.aborted && setJobId(id),
        onProgress: (s) => !control.signal.aborted && setStates(s),
        every: isDemoMode ? 400 : undefined,
      });
      if (control.signal.aborted) return;
      setStates(all);
      finish(all);
    } catch (e) {
      if (control.signal.aborted) return;
      setError(readProblemText(e instanceof ReadError ? e.problem : 'failed', t));
      if (e instanceof ReadError && e.problem === 'gone') setJobId(null);
    } finally {
      if (!control.signal.aborted) setRunning(false);
    }
  };
  resume.current = (p, job) => void read(p, job);

  // -------------------------------------------------------------- leaving --

  const end = (accepted: boolean) => {
    over.current = true;
    stop.current?.abort();
    if (jobId) void closeReading(jobId, accepted);
    return dropDraft(owner);
  };
  const back = () => {
    if (!pages.length) return onCancel();
    setLeaving(true);
  };
  const discard = async () => {
    const yes = await confirm({
      title: t('Delete the photos?'),
      body: t('The photos and what was read from them are deleted. This can’t be undone.'),
      confirmLabel: t('Delete'),
      destructive: true,
    });
    if (!yes) return;
    await end(false);
    onCancel();
  };

  const accept = async () => {
    if (!check || leftToCheck(check) || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onAccept({
        xml: toMusicXml(check.score),
        title: check.score.title,
        pages: pages.length,
        doubts: check.items.map((i) => ({ part: i.part, bar: i.bar, reason: i.reasons[0] })),
      });
      await end(true);
    } catch {
      setError(t('It didn’t save. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  // ------------------------------------------------------------- on screen --

  const dispatch = (a: CheckAction) => setCheck((s) => (s ? checkReducer(s, a) : s));
  const pageOf = (page: number): PageImage | null => pages[page] ?? null;
  const toPages = () => {
    setError(null);
    setStep({ at: 'pages' });
  };

  let screen: React.ReactNode = null;
  if (step.at === 'pages')
    screen = (
      <PagesStep
        songTitle={songTitle}
        pages={pages}
        opening={opening}
        rights={rights}
        error={error}
        onRights={setRights}
        onFiles={(f) => void onFiles(f)}
        onOpen={(id) => {
          // After a restart only the straightened page is left: its corners are its own.
          const file = originals.current.get(id) ?? pages.find((p) => p.id === id)?.jpeg;
          if (file) setStep({ at: 'crop', file, replaces: id, retake: 'camera' });
        }}
        onMove={(id, by) => {
          forgetReading();
          setPages((was) => {
            const i = was.findIndex((p) => p.id === id);
            const to = i + by;
            if (i < 0 || to < 0 || to >= was.length) return was;
            const next = [...was];
            [next[i], next[to]] = [next[to], next[i]];
            return next;
          });
        }}
        onRemove={(id) => {
          forgetReading();
          originals.current.delete(id);
          setPages((was) => was.filter((p) => p.id !== id));
        }}
        onRead={() => (check ? setStep({ at: 'check' }) : void read(pages, jobId))}
        onBack={back}
        onSample={isDemoMode ? () => void sample() : undefined}
      />
    );
  else if (step.at === 'crop')
    screen = (
      <CropStep
        key={step.replaces ?? 'new'}
        file={step.file}
        onUse={(p) => {
          forgetReading();
          put(step.file, p, step.replaces);
          setStep({ at: 'pages' });
        }}
        onRetake={() => {
          if (step.replaces) {
            const id = step.replaces;
            forgetReading();
            originals.current.delete(id);
            setPages((was) => was.filter((p) => p.id !== id));
          }
          setStep({ at: 'pages' });
        }}
        onCancel={() => setStep({ at: 'pages' })}
      />
    );
  else if (step.at === 'reading')
    screen = (
      <ReadingStep
        songTitle={songTitle}
        pages={pages}
        states={states}
        error={error}
        running={running}
        onRetry={() => void read(pages, jobId)}
        onPages={toPages}
        onBack={back}
      />
    );
  else if (step.at === 'edit' && check)
    screen = (
      <EditStep
        key={`${step.part}:${step.bar}`}
        state={check}
        dispatch={dispatch}
        part={step.part}
        bar={step.bar}
        pageOf={pageOf}
        onDone={() => {
          dispatch({ type: 'right', part: step.part, bar: step.bar });
          setStep({ at: 'check' });
        }}
        onBack={() => setStep({ at: 'check' })}
      />
    );
  else if (step.at === 'check' && check && leftToCheck(check))
    screen = (
      <CheckStep
        songTitle={songTitle}
        state={check}
        dispatch={dispatch}
        pageOf={pageOf}
        poor={check.items.length > check.score.places.length * check.score.parts.length * POOR_SHARE}
        onFix={(part, bar) => setStep({ at: 'edit', part, bar })}
        onPages={toPages}
        onBack={back}
      />
    );
  else if (step.at === 'check' && check)
    screen = (
      <ReviewStep
        songTitle={songTitle}
        state={check}
        dispatch={dispatch}
        busy={busy}
        error={error}
        onFix={(part, bar) => setStep({ at: 'edit', part, bar })}
        onAccept={() => void accept()}
        onBack={back}
      />
    );

  return (
    <>
      {screen}
      <ActionSheet
        open={leaving}
        onClose={() => setLeaving(false)}
        title={t('Stop here?')}
        zIndex={170}
        actions={[
          { key: 'later', label: t('Finish later'), hint: t('Your pages stay on this device for two days.'), icon: <Clock />, onSelect: onCancel },
          { key: 'discard', label: t('Delete the photos'), icon: <Trash2 />, danger: true, onSelect: () => void discard() },
        ]}
      />
      {confirmSheet}
    </>
  );
};

/** FileReader, not Blob.arrayBuffer(): older Android WebViews don't have it. */
const bytesOf = (blob: Blob) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new Error('Could not read the picture'));
    reader.readAsArrayBuffer(blob);
  });

export default ScorePhotoFlow;
