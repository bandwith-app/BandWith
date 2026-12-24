/**
 * The links that left this browser with a sheet of yours: one of them opened
 * here again is your own, and the strip for somebody else's stays away
 * (desk.ts). Kept as a short mark that can't be turned back into the sheet, the
 * last 20 of each tool, and only here. On another phone nobody can tell, so the
 * strip's words are true for its author too.
 */
import { storageGet, storageSet } from '../../core/storage';
import type { Tool } from '../../content/site';

const LAST = 20, key = (tool: Tool) => `bw-sent-${tool}`;

/** 53 bits of the code: one chance in millions of billions that two sheets share it. */
function mark(code: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < code.length; i++) { const c = code.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const marks = (tool: Tool): string[] => { try { const x: unknown = JSON.parse(storageGet(key(tool)) ?? '[]'); return Array.isArray(x) ? x.filter((y): y is string => typeof y === 'string') : []; } catch { return []; } };

export const sentBefore = (tool: Tool, code: string) => marks(tool).includes(mark(code));
export function sentNow(tool: Tool, code: string) {
  const m = mark(code);
  storageSet(key(tool), JSON.stringify([m, ...marks(tool).filter((x) => x !== m)].slice(0, LAST)));
}
