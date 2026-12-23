/**
 * What a contract's gig and quote said when its text was written, kept on this device: the server has no place for
 * it. Unlike a form's draft it doesn't expire: a contract is often written months before its gig. The account is
 * last in the key, so a deleted account's go with it; sign-out clears them all.
 */
import type { WrittenOver } from '@/lib/contractFacts';

/** What the device could not store. */
const unstored = new Map<string, WrittenOver>();
const keyOf = (userId: string | undefined, bandId: string, contractId: string) => `bw:contract-over:v1:${bandId}:${contractId}:${userId ?? 'none'}`;

/** Null too when it was written for another gig than the contract's. */
export function readOver(userId: string | undefined, bandId: string, contract: { id: string; event_id?: string | null }): WrittenOver | null {
  const key = keyOf(userId, bandId, contract.id);
  try {
    const over = unstored.get(key) ?? (JSON.parse(localStorage.getItem(key) ?? 'null') as WrittenOver | null);
    return over && typeof over === 'object' && (over.gig ?? null) === (contract.event_id ?? null) ? over : null;
  } catch {
    return null;
  }
}

export function keepOver(userId: string | undefined, bandId: string, contractId: string, over: WrittenOver): void {
  const key = keyOf(userId, bandId, contractId);
  try {
    localStorage.setItem(key, JSON.stringify(over));
    unstored.delete(key);
  } catch {
    unstored.set(key, over);
  }
}

export function dropOver(userId: string | undefined, bandId: string, contractId: string): void {
  const key = keyOf(userId, bandId, contractId);
  unstored.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    /* storage blocked */
  }
}
