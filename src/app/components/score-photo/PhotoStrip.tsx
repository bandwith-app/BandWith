import React from 'react';
import { Maximize, Minimize } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw';
import { useT } from '@/lib/i18n';
import type { BarPlace } from '@/lib/scorePhoto/score';

export interface PageImage {
  url: string;
  width: number;
  height: number;
}

/** The part of the page to show, in shares of it. */
interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clampShare = (v: number) => Math.min(1, Math.max(0, v));

/** The bar with a bit of its neighbors, so the eye finds it on the paper; the whole line when only that is known. */
export function regionOf(place: BarPlace | null, line: boolean): Region {
  if (!place) return { x: 0, y: 0, w: 1, h: 1 };
  const top = clampShare(place.top - 0.008);
  const bottom = clampShare(place.bottom + 0.008);
  if (line || !place.exact) return { x: 0, y: top, w: 1, h: bottom - top };
  const more = Math.max(0.03, (place.right - place.left) * 0.22);
  const x = clampShare(place.left - more);
  return { x, y: top, w: clampShare(place.right + more) - x, h: bottom - top };
}

/** The photo at the doubtful bar: large, the bar bright, what is around it dimmed. */
export const PhotoStrip: React.FC<{ page: PageImage | null; place: BarPlace | null; label: string }> = ({ page, place, label }) => {
  const t = useT();
  const box = React.useRef<HTMLDivElement | null>(null);
  const [size, setSize] = React.useState({ w: 0, h: 0 });
  const [line, setLine] = React.useState(false);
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

  const r = regionOf(place, line);
  const shown = page && size.w > 0 && size.h > 0;
  // Never larger than twice the photo's own pixels: more only shows the grain.
  const k = shown ? Math.min(size.w / (r.w * page.width), size.h / (r.h * page.height), 2) : 1;
  const W = shown ? page.width * k : 0;
  const H = shown ? page.height * k : 0;
  const left = size.w / 2 - (r.x + r.w / 2) * W;
  const top = size.h / 2 - (r.y + r.h / 2) * H;
  return (
    <div ref={box} data-photo-strip role="img" aria-label={label} className="relative flex-1 min-h-[96px] w-full overflow-hidden rounded-[20px] bg-black/80">
      {shown && (
        <>
          <img src={page.url} alt="" draggable={false} className="absolute max-w-none select-none" style={{ width: W, height: H, left, top }} />
          {place && (
            <span
              aria-hidden
              data-photo-bar
              className="absolute rounded-[10px] outline outline-2 outline-[color:var(--accent)]"
              style={{
                left: left + (place.exact ? place.left : 0) * W,
                top: top + place.top * H,
                width: (place.exact ? place.right - place.left : 1) * W,
                height: (place.bottom - place.top) * H,
                boxShadow: '0 0 0 4000px rgb(0 0 0 / 0.38)',
              }}
            />
          )}
        </>
      )}
      {place?.exact && (
        <IconButton
          size="sm"
          variant="filled"
          label={line ? t('Show only this bar') : t('Show the whole line')}
          icon={line ? <Minimize /> : <Maximize />}
          onClick={() => setLine((v) => !v)}
          className="absolute bottom-2 right-2"
        />
      )}
    </div>
  );
};
