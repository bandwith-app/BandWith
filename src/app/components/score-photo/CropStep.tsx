import React from 'react';
import { AlertTriangle, Loader2, RotateCw } from '@/app/components/icons';
import { IconButton, PillButton } from '@/app/components/bw';
import { useT } from '@/lib/i18n';
import { isConvex, wholePicture, type Point, type Quad } from '@/lib/scorePhoto/pagePhoto';
import { cornersOf, openPhoto, preparePage, toJpeg, turnPhoto, type OpenPhoto, type PreparedPage } from '@/lib/scorePhoto/pagePicture';
import { ScanShell } from './ScanShell';
import { problemText } from './texts';

const LOUPE = 104;
const LOUPE_ZOOM = 2.4;

/** Where the page was cut out of its photo. */
export interface PageCut {
  quad: Quad;
  /** Quarter turns to the right. */
  turns: number;
}
const sameCut = (a: PageCut, b: PageCut) => a.turns % 4 === b.turns % 4 && a.quad.every((p, i) => p.x === b.quad[i].x && p.y === b.quad[i].y);

/**
 * One photo: the four corners of the page, already found, moved by hand where
 * they are off. Then it is straightened and looked at: too dark, blurred, cut
 * off. That is said here, while the page is still on the music stand.
 */
export const CropStep: React.FC<{
  file: Blob;
  /** The corners and turns it was used with, when this page is already in the score. */
  start?: PageCut;
  onUse: (page: PreparedPage, cut: PageCut) => void;
  /** Looked at and left as it was. */
  onKeep: () => void;
  onRetake: () => void;
  onCancel: () => void;
}> = ({ file, start, onUse, onKeep, onRetake, onCancel }) => {
  const t = useT();
  const [photo, setPhoto] = React.useState<OpenPhoto | null>(null);
  const [quad, setQuad] = React.useState<Quad | null>(null);
  const [found, setFound] = React.useState(true);
  const [url, setUrl] = React.useState<string | null>(null);
  const [unreadable, setUnreadable] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  /** Straightened, but something is wrong with it: said before it is used. */
  const [weak, setWeak] = React.useState<PreparedPage | null>(null);

  const [turns, setTurns] = React.useState(start?.turns ?? 0);
  // Read once: the page can't change while its corners are open.
  const [began] = React.useState(start);

  const show = React.useCallback(async (p: OpenPhoto, live: () => boolean, quad?: Quad) => {
    const corners = quad ? { quad, found: true } : cornersOf(p);
    const jpeg = await toJpeg(p, 0.8);
    if (!live()) return;
    setPhoto(p);
    setQuad(corners.quad);
    setFound(corners.found);
    setUrl(URL.createObjectURL(jpeg));
    setWeak(null);
  }, []);
  React.useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  React.useEffect(() => {
    let live = true;
    openPhoto(file)
      .then((p) => {
        let turned = p;
        for (let i = 0; i < (began?.turns ?? 0) % 4; i++) turned = turnPhoto(turned);
        return show(turned, () => live, began?.quad);
      })
      .catch(() => live && setUnreadable(true));
    return () => {
      live = false;
    };
  }, [file, show, began]);

  const turn = async () => {
    if (!photo) return;
    setBusy(true);
    try {
      await show(turnPhoto(photo), () => true);
      setTurns((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  const use = async () => {
    if (!photo || !quad) return;
    const cut = { quad, turns: turns % 4 };
    if (began && sameCut(began, cut)) return onKeep();
    if (weak) return onUse(weak, cut);
    setBusy(true);
    // The button's spinner shows before the pixels keep the phone busy.
    await new Promise((r) => setTimeout(r, 30));
    try {
      const page = await preparePage(photo, quad);
      if (page.look.problems.length) setWeak(page);
      else onUse(page, cut);
    } catch {
      setUnreadable(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScanShell
      step="crop"
      look="crop"
      title={t('The page’s corners')}
      onBack={onCancel}
      actions={<IconButton size="sm" label={t('Turn the photo')} icon={<RotateCw />} onClick={() => void turn()} disabled={!photo || busy} />}
      picture={
        photo && quad && url ? (
          <Corners
            photo={photo}
            url={url}
            quad={quad}
            onChange={(q) => {
              setQuad(q);
              setWeak(null);
            }}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center text-center">
            {unreadable ? (
              <p role="alert" className="bw-body-md">
                {t('This picture can’t be opened. Choose a JPEG or PNG photo.')}
              </p>
            ) : (
              <Loader2 className="w-6 h-6 animate-spin" aria-label={t('Opening the photo…')} />
            )}
          </div>
        )
      }
      footer={
        <div className="flex gap-2">
          <PillButton variant="outline" onClick={onRetake} disabled={busy}>
            {t('Take again')}
          </PillButton>
          <PillButton onClick={() => void use()} loading={busy} disabled={!photo || unreadable}>
            {weak ? t('Use it anyway') : t('Use this page')}
          </PillButton>
        </div>
      }
    >
      {weak ? (
        <ul role="alert" className="flex flex-col gap-1.5">
          {weak.look.problems.map((p) => (
            <li key={p} className="flex items-start gap-2 bw-body-md">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
              {problemText(p, t)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="bw-body-md text-muted-foreground">
          {found ? t('Move a corner if it isn’t on the edge of the paper.') : t('Put the corners on the edges of the paper, or leave them if the page fills the picture.')}
        </p>
      )}
    </ScanShell>
  );
};

const Corners: React.FC<{ photo: OpenPhoto; url: string; quad: Quad; onChange: (q: Quad) => void }> = ({ photo, url, quad, onChange }) => {
  const t = useT();
  const box = React.useRef<HTMLDivElement | null>(null);
  const [size, setSize] = React.useState({ w: 0, h: 0 });
  const [held, setHeld] = React.useState<number | null>(null);
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  // Room around the photo, so a corner on its edge can still be held.
  const k = Math.max(0.0001, Math.min((size.w - 32) / photo.width, (size.h - 32) / photo.height));
  const W = photo.width * k;
  const H = photo.height * k;
  const left = (size.w - W) / 2;
  const top = (size.h - H) / 2;

  const move = (i: number, to: Point) => {
    const next = quad.map((p, n) => (n === i ? { x: Math.min(photo.width, Math.max(0, to.x)), y: Math.min(photo.height, Math.max(0, to.y)) } : p)) as Quad;
    // A corner never crosses the others.
    if (isConvex(next)) onChange(next);
  };
  const names = [t('Top left corner'), t('Top right corner'), t('Bottom right corner'), t('Bottom left corner')];
  const at = quad.map((p) => ({ x: p.x * k, y: p.y * k }));
  const path = `M0 0H${W}V${H}H0ZM${at.map((p) => `${p.x} ${p.y}`).join('L')}Z`;
  const whole = wholePicture(photo.width, photo.height);
  return (
    <div ref={box} className="relative flex-1 min-h-[180px] touch-none select-none" data-corners={quad.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' ')}>
      {size.w > 0 && (
        <div className="absolute" style={{ left, top, width: W, height: H }}>
          <img src={url} alt={t('Your photo')} draggable={false} className="w-full h-full rounded-[4px]" />
          <svg aria-hidden className="absolute inset-0 overflow-visible" width={W} height={H}>
            <path d={path} fill="rgb(0 0 0 / 0.5)" fillRule="evenodd" />
            <polygon points={at.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="var(--accent)" strokeWidth={2.5} />
          </svg>
          {at.map((p, i) => (
            <button
              key={names[i]}
              type="button"
              aria-label={names[i]}
              data-corner={i}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                setHeld(i);
              }}
              onPointerMove={(e) => {
                if (held !== i) return;
                const r = e.currentTarget.parentElement!.getBoundingClientRect();
                move(i, { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k });
              }}
              onPointerUp={() => setHeld(null)}
              onPointerCancel={() => setHeld(null)}
              onKeyDown={(e) => {
                const by = (e.shiftKey ? 10 : 1) * Math.max(1, Math.round(2 / k));
                const d = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[e.key];
                if (!d) return;
                e.preventDefault();
                move(i, { x: quad[i].x + d[0], y: quad[i].y + d[1] });
              }}
              className="absolute w-12 h-12 -ml-6 -mt-6 flex items-center justify-center touch-none rounded-full focus-visible:outline-2 focus-visible:outline-foreground"
              style={{ left: p.x, top: p.y }}
            >
              <span className="w-6 h-6 rounded-full bg-accent border-2 border-black" />
            </button>
          ))}
        </div>
      )}
      {held !== null && (
        <span
          aria-hidden
          className="absolute rounded-full border-2 border-black outline outline-2 outline-[color:var(--accent)] bg-black pointer-events-none overflow-hidden"
          style={{
            width: LOUPE,
            height: LOUPE,
            top: 0,
            // Away from the finger.
            [quad[held].x < whole[1].x / 2 ? 'right' : 'left']: 0,
            backgroundImage: `url(${url})`,
            backgroundRepeat: 'no-repeat',
            backgroundSize: `${W * LOUPE_ZOOM}px ${H * LOUPE_ZOOM}px`,
            backgroundPosition: `${LOUPE / 2 - quad[held].x * k * LOUPE_ZOOM}px ${LOUPE / 2 - quad[held].y * k * LOUPE_ZOOM}px`,
          }}
        >
          <span className="absolute left-1/2 top-1/2 w-2.5 h-2.5 -ml-[5px] -mt-[5px] rounded-full border-2 border-accent" />
        </span>
      )}
    </div>
  );
};
