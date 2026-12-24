import React from 'react';
import { ActionSheet, useConfirm } from '@/app/components/bw';
import { Clock, Trash2 } from '@/app/components/icons';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useOptionalBand } from '@/lib/BandContext';
import { useT } from '@/lib/i18n';
import { isDemoMode } from '@/lib/supabase';
import { checkPages } from '@/lib/scorePhoto/checks';
import { closeReading, readPages, ReadError, waitingPage, type PageState, type ReadProblem } from '@/lib/scorePhoto/client';
import { draftBox, type Job } from '@/lib/scorePhoto/draft';
import { checkReducer, leftToCheck, startCheck, type CheckAction, type CheckState } from '@/lib/scorePhoto/edit';
import { cornersOf, openPhoto, preparePage, type PreparedPage } from '@/lib/scorePhoto/pagePicture';
import { toMusicXml } from '@/lib/scorePhoto/toMusicXml';
import { CheckStep, EditStep } from './CheckStep';
import { wholePicture } from '@/lib/scorePhoto/pagePhoto';
import { CropStep, type PageCut } from './CropStep';
import { hasPageCamera, PagesStep, type PageView } from './PagesStep';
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
  /** Keeps the unfinished work of two songs with the same title apart. */
  songId?: string;
  /** The band whose pages are counted. The band on screen when it isn't said. */
  bandId?: string;
  onCancel: () => void;
  /** Runs only after the person went through every doubtful bar. While it runs the button waits; when it throws, nothing is lost. */
  onAccept: (r: ScorePhotoResult) => Promise<void>;
}

interface Page extends PageView {
  jpeg: Blob;
}

type Step = { at: 'loading' } | { at: 'pages' } | { at: 'crop'; n: number; file: Blob; replaces: string | null; start?: PageCut } | { at: 'reading' } | { at: 'check' } | { at: 'edit'; part: number; bar: number };

/** Above this share of doubtful bars a better photo is quicker than checking them all. */
const POOR_SHARE = 0.4;

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `p${Date.now()}${Math.random()}`);

/**
 * From photos of a paper score to checked notes: take the pages, straighten
 * them, have them read twice, look at every bar in doubt, accept. What comes
 * out is MusicXML; nobody else sees anything before.
 */
export const ScorePhotoFlow: React.FC<ScorePhotoFlowProps> = ({ songTitle, songId, bandId: givenBand, onCancel, onAccept }) => {
  const t = useT();
  const owner = useOptionalAuth()?.user?.id ?? 'demo';
  const band = useOptionalBand()?.selectedBand?.id;
  const bandId = givenBand ?? band ?? '';

  const [step, setStep] = React.useState<Step>({ at: 'loading' });
  const [pages, setPages] = React.useState<Page[]>([]);
  const [opening, setOpening] = React.useState(0);
  const [rights, setRights] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [jobs, setJobs] = React.useState<Job[]>([]);
  /** How far each page is, by its id: a page that stays keeps what was read from it. */
  const [read, setRead] = React.useState<Record<string, PageState>>({});
  const [running, setRunning] = React.useState(false);
  const [check, setCheck] = React.useState<CheckState | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [leaving, setLeaving] = React.useState(false);
  /** The kept pages couldn't be opened: nothing may take their place. */
  const [locked, setLocked] = React.useState(false);
  const [confirmSheet, confirm] = useConfirm();

  // The song and the band don't change while the flow is open.
  const [box] = React.useState(() => draftBox(owner, bandId, songId ?? songTitle));
  const startedAt = React.useRef(Date.now());
  /** The photos as taken, for moving the corners again. Only while this page is open. */
  const originals = React.useRef(new Map<string, { file: Blob; cut: PageCut }>());
  const urls = React.useRef(new Set<string>());
  const stop = React.useRef<AbortController | null>(null);
  const over = React.useRef(false);
  /** The camera or file picker behind "Take again". */
  const retake = React.useRef<HTMLInputElement | null>(null);
  const cropped = React.useRef(0);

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

  const resume = React.useRef<(p: Page[], jobs: Job[], had: Record<string, PageState>) => void>(() => undefined);
  React.useEffect(() => {
    let live = true;
    void (async () => {
      let found = await box.load();
      if (found.state === 'error') found = await box.load();
      if (!live) return;
      if (found.state === 'error') {
        setLocked(true);
        setError(t('The pages you kept couldn’t be opened. Close this and try again.'));
      }
      if (found.state !== 'found' || !found.draft.pages.length) return setStep({ at: 'pages' });
      const d = found.draft;
      startedAt.current = d.startedAt;
      const was = d.pages.map((p): Page => {
        const jpeg = new Blob([p.jpeg], { type: 'image/jpeg' });
        return { id: p.id, jpeg, url: urlOf(jpeg), width: p.width, height: p.height, problems: p.problems };
      });
      const had = Object.fromEntries(Object.entries(d.results).map(([id, x]): [string, PageState] => [id, { state: 'done', canRetry: true, ...x }]));
      setPages(was);
      setRights(d.rights);
      setJobs(d.jobs);
      setRead(had);
      if (d.check) {
        setCheck({ ...d.check, past: [] });
        setStep({ at: 'check' });
      } // Only pages the person already sent: one added since waits for their tap.
      else if (was.some((p) => !had[p.id]) && was.every((p) => had[p.id] || d.jobs.some((j) => j.pages.includes(p.id)))) resume.current(was, d.jobs, had);
      else setStep({ at: 'pages' });
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----------------------------------------------------------- keeping it --

  /** The last change that isn't on the device yet. */
  const unsaved = React.useRef<(() => Promise<void>) | null>(null);
  const saving = React.useRef<Promise<void>>(Promise.resolve());
  const bytes = React.useRef(new WeakMap<Blob, Promise<ArrayBuffer>>());
  const held = React.useRef(false);
  const flush = React.useCallback(() => {
    const work = unsaved.current;
    unsaved.current = null;
    if (work) saving.current = saving.current.then(work, work);
    return saving.current;
  }, []);

  React.useEffect(() => {
    if (step.at === 'loading' || over.current) return;
    if (pages.length) held.current = true;
    unsaved.current = async () => {
      // Nothing here was ever held: what may be on the device isn't ours to delete.
      if (!pages.length) return held.current ? box.drop() : undefined;
      const all = await Promise.all(
        pages.map(async (p) => {
          if (!bytes.current.has(p.jpeg)) bytes.current.set(p.jpeg, bytesOf(p.jpeg));
          return { id: p.id, jpeg: await bytes.current.get(p.jpeg)!, width: p.width, height: p.height, problems: p.problems };
        }),
      );
      // Accepted or discarded meanwhile: nothing comes back.
      if (over.current) return;
      await box.save({
        startedAt: startedAt.current,
        pages: all,
        rights,
        jobs,
        results: Object.fromEntries(pages.flatMap((p) => (read[p.id]?.state === 'done' ? [[p.id, { first: read[p.id].first, second: read[p.id].second }]] : []))),
        check: check && { score: check.score, items: check.items },
      });
    };
    const timer = setTimeout(() => void flush(), 400);
    return () => clearTimeout(timer);
  }, [step.at, pages, rights, jobs, read, check, box, flush]);

  // Closed, or the app goes to the background: at once.
  React.useEffect(() => {
    const away = () => {
      if (document.visibilityState === 'hidden') void flush();
    };
    document.addEventListener('visibilitychange', away);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', away);
      window.removeEventListener('pagehide', flush);
      if (!over.current) void flush();
    };
  }, [flush]);

  // ---------------------------------------------------------------- pages --

  /**
   * Other pages, or another order: another score, so the checking starts over.
   * What was read from the pages that stay is kept. Asks when there is work to lose.
   */
  const mayChange = async () => {
    if (!check) return true;
    if (check.past.length || check.items.some((i) => i.done)) {
      const yes = await confirm({
        title: t('Check the bars again?'),
        body: t('With other pages the checking starts over. What was read from the pages you keep stays.'),
        confirmLabel: t('Change the pages'),
      });
      if (!yes) return false;
    }
    setCheck(null);
    return true;
  };
  const forget = (id: string) => {
    originals.current.delete(id);
    // Nothing of that job is wanted any more: the server can let go of it.
    const stays = new Set(pages.filter((p) => p.id !== id).map((p) => p.id));
    for (const j of jobs) if (!j.pages.some((x) => stays.has(x))) void closeReading(j.id, false);
    setJobs((was) => was.filter((j) => j.pages.some((x) => stays.has(x))));
    setRead(({ [id]: _, ...rest }) => rest);
  };

  /** A new page at the end, or in the place of another one: always with an id of its own, nothing was read from it yet. */
  const put = (file: Blob, p: PreparedPage, cut: PageCut, replaces: string | null) => {
    const page: Page = { id: newId(), jpeg: p.jpeg, url: urlOf(p.jpeg), width: p.width, height: p.height, problems: p.look.problems };
    if (replaces) forget(replaces);
    originals.current.set(page.id, { file, cut });
    setPages((was) => (replaces && was.some((x) => x.id === replaces) ? was.map((x) => (x.id === replaces ? page : x)) : [...was, page]));
  };
  const crop = (file: Blob, replaces: string | null, start?: PageCut) => setStep({ at: 'crop', n: ++cropped.current, file, replaces, start });

  const onFiles = async (files: File[]) => {
    setError(null);
    if (files.length === 1) return crop(files[0], null);
    if (!(await mayChange())) return;
    // Several at once: straightened one after the other, each can still be opened.
    setOpening((n) => n + files.length);
    let bad = 0;
    for (const file of files) {
      try {
        const photo = await openPhoto(file);
        const cut = { quad: cornersOf(photo).quad, turns: 0 };
        const page = await preparePage(photo, cut.quad);
        if (over.current) return;
        put(file, page, cut, null);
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

  const finish = (these: Page[], all: Record<string, PageState>) => {
    const done = these.map((p) => all[p.id]);
    if (!done.length || done.some((s) => s?.state !== 'done' || !s.first?.isMusic)) return;
    setCheck(startCheck(checkPages(done.map((s) => s.first!), done.map((s) => s.second), these)));
    setStep({ at: 'check' });
  };

  const readAll = async (these: Page[], known: Job[], had: Record<string, PageState>) => {
    stop.current?.abort();
    const control = new AbortController();
    const live = () => !control.signal.aborted;
    stop.current = control;
    setError(null);
    setRunning(true);
    setStep({ at: 'reading' });
    let all = had;
    const got = (s: Record<string, PageState>) => {
      if (!live()) return;
      all = { ...all, ...s };
      setRead(all);
    };
    // Pages already read are not read again; the others go on where they were sent, or go in a new job.
    const wanted = these.filter((p) => all[p.id]?.state !== 'done');
    const jobOf = (id: string) => known.find((j) => j.pages.includes(id)) ?? null;
    const groups = new Map<Job | null, Page[]>();
    for (const p of wanted) groups.set(jobOf(p.id), [...(groups.get(jobOf(p.id)) ?? []), p]);
    let problem: ReadProblem | null = null;
    await Promise.all(
      [...groups].map(async ([job, group]) => {
        try {
          got(
            await readPages({
              bandId,
              job,
              pages: group,
              signal: control.signal,
              onJob: (now) => live() && setJobs((was) => [...was.filter((j) => j.id !== job?.id), now]),
              onProgress: got,
              every: isDemoMode ? 400 : undefined,
            }),
          );
        } catch (e) {
          problem ??= e instanceof ReadError ? e.problem : 'failed';
        }
      }),
    );
    if (!live()) return;
    setRunning(false);
    if (problem) setError(readProblemText(problem, t));
    else finish(these, all);
  };
  resume.current = (p, j, had) => void readAll(p, j, had);

  // -------------------------------------------------------------- leaving --

  const end = (accepted: boolean) => {
    over.current = true;
    stop.current?.abort();
    unsaved.current = null;
    for (const j of jobs) void closeReading(j.id, accepted);
    return box.drop();
  };
  const back = () => {
    // The score is on its way to the band: leaving now would say it isn't.
    if (busy) return;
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
      await flush();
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
        locked={locked}
        onRights={setRights}
        onFiles={(f) => void onFiles(f)}
        onOpen={(id) => {
          // After a restart only the straightened page is left: its corners are its own.
          const page = pages.find((p) => p.id === id);
          const taken = originals.current.get(id) ?? (page && { file: page.jpeg, cut: { quad: wholePicture(page.width, page.height), turns: 0 } });
          if (taken) crop(taken.file, id, taken.cut);
        }}
        onMove={async (id, by) => {
          if (!(await mayChange())) return;
          setPages((was) => {
            const i = was.findIndex((p) => p.id === id);
            const to = i + by;
            if (i < 0 || to < 0 || to >= was.length) return was;
            const next = [...was];
            [next[i], next[to]] = [next[to], next[i]];
            return next;
          });
        }}
        onRemove={async (id) => {
          if (!(await mayChange())) return;
          forget(id);
          setPages((was) => was.filter((p) => p.id !== id));
        }}
        onRead={() => (check ? setStep({ at: 'check' }) : void readAll(pages, jobs, read))}
        onBack={back}
        onSample={isDemoMode ? () => void sample() : undefined}
      />
    );
  else if (step.at === 'crop')
    screen = (
      <CropStep
        key={step.n}
        file={step.file}
        start={step.start}
        onKeep={() => setStep({ at: 'pages' })}
        onUse={async (p, cut) => {
          if (!(await mayChange())) return;
          put(step.file, p, cut, step.replaces);
          setStep({ at: 'pages' });
        }}
        onRetake={() => retake.current?.click()}
        onCancel={() => setStep({ at: 'pages' })}
      />
    );
  else if (step.at === 'reading')
    screen = (
      <ReadingStep
        songTitle={songTitle}
        pages={pages}
        states={pages.map((p) => read[p.id] ?? waitingPage())}
        error={error}
        running={running}
        onRetry={() => void readAll(pages, jobs, read)}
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
      {/* "Take again" keeps the page's place, and the page itself until the new photo is used. */}
      <input
        ref={retake}
        type="file"
        accept="image/*"
        {...(hasPageCamera() ? { capture: 'environment' as const } : {})}
        hidden
        aria-label={t('Take again')}
        data-scan-retake
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) crop(file, step.at === 'crop' ? step.replaces : null);
        }}
      />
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
