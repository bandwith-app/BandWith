import { createIcon, IconComponent } from './IconBase';

/* ═══════════════════════════════════════════════════════════════════════════
   BandWith Dot Icons — construction kit
   The icons are drawn with the same two elements as the BandWith mark:

   • Pill  — a round-capped stroke (the "bar" of the mark)
   • Dot   — a zero-length round-capped stroke, so its diameter always equals
             the stroke weight (the "dot" of the mark)

   Rules
   1. 24×24 box, live area 2–22, weight 2 (follows `strokeWidth`).
   2. Separate elements never touch: keep ≥ 1.5 clear between caps.
   3. Outlines (boxes, documents, triangles) open at the corners, like the mark.
   4. Round outlines are rings of dots; small solid parts are discs.
   5. Glyph marks (chevrons, checks, arrowheads) stay one continuous stroke,
      so they read instantly at 16px.
   ═══════════════════════════════════════════════════════════════════════════ */

export * from './geometry';

export interface DotSpec {
  /** Pills and dots (stroke only, never filled). */
  d?: string;
  /** Pills drawn heavier (`boldScale` × weight): mic capsule, pencil body, pause bars. */
  bold?: string;
  boldScale?: number;
  /** Solid discs [cx, cy, r]; the stroke adds half the weight to r. */
  solid?: [number, number, number][];
  /** Shapes that are always filled (play triangle, bolt…). */
  fill?: string;
  /** Closed outline that is filled only when the icon gets `fill-current`. */
  shape?: string;
  transform?: string;
  /** When the group is scaled, pass the scale so the weight stays constant. */
  strokeScale?: number;
}

const renderSpec = (spec: DotSpec, sw: number | string, key?: number) => {
  const w = Number(sw);
  return (
    <g key={key} transform={spec.transform} strokeWidth={spec.strokeScale ? w / spec.strokeScale : undefined}>
      {spec.shape && <path d={spec.shape} />}
      {spec.fill && <path d={spec.fill} fill="currentColor" />}
      {spec.d && <path d={spec.d} fill="none" />}
      {spec.bold && (
        <path d={spec.bold} fill="none" strokeWidth={(w * (spec.boldScale ?? 2)) / (spec.strokeScale ?? 1)} />
      )}
      {spec.solid?.map(([cx, cy, r], i) => (
        <circle key={i} cx={cx} cy={cy} r={r} fill="currentColor" />
      ))}
    </g>
  );
};

/** Build an icon from one or more DotSpecs. */
export const dotIcon = (name: string, spec: DotSpec | DotSpec[]): IconComponent =>
  createIcon(name, (sw) =>
    Array.isArray(spec) ? <>{spec.map((s, i) => renderSpec(s, sw, i))}</> : renderSpec(spec, sw),
  );

/* Shared parts */

/** Document outline with a cut corner (top right), open corners. */
export const DOC = 'M5 5.5V18.5M8 21.5H16M19 18.5V9.5M8 2.5H12M15.5 3L18.5 6';

/** Cloud outline, open at the bottom, plus the bottom pill. */
export const CLOUD = 'M8 18.9A7 7 0 1 1 15.71 10H17.5A4.5 4.5 0 0 1 19.5 18.5M11.5 19H16';
