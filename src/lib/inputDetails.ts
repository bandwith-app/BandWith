/**
 * Pro input list (plan R2, migration 205): per-channel stand, 48 V and a
 * short note, kept in their own column (event_stage.input_details) keyed by
 * channel id. The channels themselves never get new keys, so an older app
 * that rewrites `inputs` cannot lose them.
 *
 * Only what differs from the sensible default is stored: a kick gets a short
 * stand, a snare a clip, a condenser 48 V, and so on, until the band says
 * otherwise.
 */
import type { InputChannel } from './stagePlot';

export type MicStand = 'tall' | 'short' | 'clip' | 'none';
export const MIC_STANDS: MicStand[] = ['tall', 'short', 'clip', 'none'];

/** What is stored for a channel (only the fields that differ from the default). */
export interface InputDetail {
  stand?: MicStand;
  phantom?: boolean;
  notes?: string;
}
export type InputDetails = Record<string, InputDetail>;

/** The channel's details with the defaults filled in. */
export interface EffectiveDetail {
  stand: MicStand;
  phantom: boolean;
  notes: string;
}

export const NOTES_MAX = 60;
const MAX_CHANNELS = 96;

const isDi = (c: Pick<InputChannel, 'kind' | 'mic'>) => c.kind === 'di' || /^di\b/i.test(c.mic.trim());

/** The stand a channel usually gets on a stage. */
export function defaultStand(c: Pick<InputChannel, 'source' | 'mic' | 'kind'>): MicStand {
  if (isDi(c)) return 'none';
  const s = c.source.toLowerCase();
  if (/\b(snare|sn|tom|toms|rack|floor|hi-?hat|hh)\b/.test(s)) return 'clip';
  if (/\b(kick|bd|bass ?drum|kik)\b/.test(s)) return 'short';
  if (/\b(amp|cab|guitar|gtr|bass|leslie)\b/.test(s)) return 'short';
  return 'tall';
}

// Condensers that are common on stage, plus anything that says so.
const CONDENSER =
  /\b(c ?(414|451|214|1000|535)|km ?1[0-9]{2}|kms ?1[0-9]{2}|ksm ?(9|32|44|137|141)|sm ?(81|137)|beta ?(87a?|91a?|98\w*)|e ?(614|914|965)|nt ?[1-5]a?|u ?8[79]|tlm ?\d*|at ?(20[2-5]0|40[0-9]{2})|dpa|40(11|61|66|88|99)|mk ?4|condenser)\b/i;
// Active DIs need phantom; passive ones (and a plain "DI") do not.
const ACTIVE_DI = /\b(j48|ar-?133|type ?85|pro ?48|active)\b/i;

/** True when the channel needs 48 V from the desk. */
export function needsPhantom(c: Pick<InputChannel, 'mic' | 'kind'>): boolean {
  return isDi(c) ? ACTIVE_DI.test(c.mic) : CONDENSER.test(c.mic);
}

/** Stand, 48 V and notes for a channel: what the band set, else the defaults. */
export function detailOf(c: InputChannel, details: InputDetails | undefined): EffectiveDetail {
  const d = details?.[c.id] ?? {};
  return {
    stand: d.stand ?? defaultStand(c),
    phantom: d.phantom ?? needsPhantom(c),
    notes: d.notes ?? '',
  };
}

const asDetail = (v: unknown): InputDetail | null => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const out: InputDetail = {};
  if (MIC_STANDS.includes(o.stand as MicStand)) out.stand = o.stand as MicStand;
  if (typeof o.phantom === 'boolean') out.phantom = o.phantom;
  if (typeof o.notes === 'string' && o.notes.trim()) out.notes = o.notes.trim().slice(0, NOTES_MAX);
  return Object.keys(out).length ? out : null;
};

/**
 * Sanitised details from the database (or the rider page). With `ids`, only
 * channels that still exist are kept.
 */
export function asInputDetails(raw: unknown, ids?: string[]): InputDetails {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const keep = ids ? new Set(ids) : null;
  const out: InputDetails = {};
  let n = 0;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= MAX_CHANNELS) break;
    if (!id || id.length > 40 || (keep && !keep.has(id))) continue;
    const d = asDetail(v);
    if (d) {
      out[id] = d;
      n++;
    }
  }
  return out;
}

/** Details after changing one channel; values equal to the default are dropped. */
export function withInputDetail(details: InputDetails | undefined, c: InputChannel, patch: InputDetail): InputDetails {
  const merged: InputDetail = { ...(details?.[c.id] ?? {}), ...patch };
  const next: InputDetail = {};
  if (merged.stand && merged.stand !== defaultStand(c)) next.stand = merged.stand;
  if (typeof merged.phantom === 'boolean' && merged.phantom !== needsPhantom(c)) next.phantom = merged.phantom;
  const notes = (merged.notes ?? '').trim().slice(0, NOTES_MAX);
  if (notes) next.notes = notes;
  const out = { ...(details ?? {}) };
  if (Object.keys(next).length) out[c.id] = next;
  else delete out[c.id];
  return out;
}

export interface CsvLabels {
  ch: string;
  source: string;
  mic: string;
  stand: string;
  phantom: string;
  who: string;
  notes: string;
  yes: string;
  stands: Record<MicStand, string>;
}

export const CSV_LABELS_EN: CsvLabels = {
  ch: 'Ch',
  source: 'Source',
  mic: 'Mic / DI',
  stand: 'Stand',
  phantom: '48V',
  who: 'Who',
  notes: 'Notes',
  yes: 'Yes',
  stands: { tall: 'Tall', short: 'Short', clip: 'Clip', none: '' },
};

const cell = (v: string | number): string => {
  let s = String(v);
  // A spreadsheet would run these as formulas.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * The input list as CSV for the console / a spreadsheet: one row per channel,
 * CRLF line ends and a BOM so Excel reads UTF-8.
 */
export function inputListCsv(inputs: InputChannel[], details: InputDetails | undefined, labels: CsvLabels = CSV_LABELS_EN): string {
  const rows = [[labels.ch, labels.source, labels.mic, labels.stand, labels.phantom, labels.who, labels.notes]];
  inputs.forEach((c, i) => {
    const d = detailOf(c, details);
    rows.push([String(i + 1), c.source, c.mic, labels.stands[d.stand], d.phantom ? labels.yes : '', c.who, d.notes]);
  });
  return `﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
