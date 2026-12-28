import { afterAll, beforeAll, beforeEach } from 'vitest';

/** jsdom has no canvas: one that records the text of every page, and where. */
export interface DrawnText {
  text: string;
  x: number;
  y: number;
  page: number;
}

export function recordPdfText(): { runs: () => DrawnText[]; texts: () => string[]; pages: () => number } {
  let runs: DrawnText[] = [];
  let made = 0;
  let restore = () => {};
  beforeAll(() => {
    const proto = HTMLCanvasElement.prototype as unknown as Record<string, unknown>;
    const was = { getContext: proto.getContext, toDataURL: proto.toDataURL };
    proto.getContext = () => {
      const page = ++made;
      const ctx: Record<string, unknown> = {
        font: '10px sans-serif',
        measureText: (s: string) => ({ width: String(s).length * (Number(/(\d+)px/.exec(String(ctx.font))?.[1]) || 10) * 0.5 }),
        fillText: (s: string, x: number, y: number) => void runs.push({ text: String(s), x, y, page }),
      };
      return new Proxy(ctx, { get: (o, k) => (k in o ? o[k as string] : () => undefined), set: (o, k, v) => ((o[k as string] = v), true) });
    };
    proto.toDataURL = () => 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
    restore = () => void Object.assign(proto, was);
  });
  afterAll(() => restore());
  beforeEach(() => {
    runs = [];
    made = 0;
  });
  // A quote drawn twice (F7): the pages kept are the ones with a footer.
  const kept = () => new Set(runs.filter((r) => /^Page \d+ of \d+$/.test(r.text)).map((r) => r.page));
  const shown = () => runs.filter((r) => kept().has(r.page));
  return { runs: shown, texts: () => shown().map((r) => r.text), pages: () => kept().size };
}
