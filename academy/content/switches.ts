import type { AreaModule, AreaText, Article } from './types';
import WRITTEN from './switches.json';

/**
 * Docs switches: parts of the Academy and the handbook written ahead of a
 * feature that is still off for everyone. Off, the part is left out of the
 * guide, the static pages and the handbook PDF (docs/handbook/build.py reads
 * the same switches.json). The release that turns the feature on flips its
 * switch to true in the same step and regenerates the handbook PDF
 * (docs/release-checklist.md).
 *
 *   live-v2  the new Live (band flag live_v2): academy/content/liveV2.ts,
 *            academy/content/i18n/<lang>/liveV2.ts, docs/handbook/<lang>/ch-live-v2.html
 *   plans    the paid plans (on at their launch, plan §0.7): academy/content/plans.ts,
 *            academy/content/i18n/<lang>/plans.ts, docs/handbook/<lang>/ch-plans.html
 *            Also on by itself from PLANS_DAY: a phone reads the copy inside its app, and no
 *            new app goes out that day.
 *   scores   digital scores (band flag digital_scores, on when it is on for everyone):
 *            academy/content/scores.ts, academy/content/i18n/<lang>/scores.ts,
 *            docs/handbook/<lang>/ch-scores.html, and the line in the "whats-new" article
 */
export type DocsSwitch = keyof typeof WRITTEN;
export type DocsSwitches = Record<DocsSwitch, boolean>;

/** The day the paid plans start: January 1, 2027, midnight in New York. */
export const PLANS_DAY = Date.parse('2027-01-01T00:00:00-05:00');

/** The switches at a given moment. */
export const switchesAt = (now: number, written: DocsSwitches = WRITTEN): DocsSwitches => ({ ...written, plans: written.plans || now >= PLANS_DAY });

export const DOCS_SWITCHES: DocsSwitches = switchesAt(Date.now());

/** Which area each switched part joins, and its articles. */
export interface SwitchedPart {
  switch: DocsSwitch;
  area: string;
  articles: Article[];
}

/** The English areas with every switched part whose switch is on appended to its area. */
export function applySwitches(modules: AreaModule[], parts: SwitchedPart[], switches: DocsSwitches): AreaModule[] {
  return modules.map((m) => {
    const extra = parts.filter((p) => switches[p.switch] && p.area === m.area.id).flatMap((p) => p.articles);
    return extra.length ? { ...m, articles: [...m.articles, ...extra] } : m;
  });
}

/**
 * A translated area with a switched part's texts added while its switch is on.
 * Off, the area stays exactly as the English (the i18n tests compare them).
 */
export const withTexts = (t: AreaText, sw: DocsSwitch, articles: AreaText['articles'], switches: DocsSwitches = DOCS_SWITCHES): AreaText =>
  switches[sw] ? { ...t, articles: [...t.articles, ...articles] } : t;
