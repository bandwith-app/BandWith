/**
 * "W-9 on file" per musician and deputy (plan F7, migration 213): a yes /
 * no the band's admins keep for the year-end pack of a US band. Admins
 * only: the table is read behind RLS and written through
 * bw_set_w9_on_file, which refuses anyone else. A database before 213 has
 * neither: `missing` is true and the pack shows no W-9 column.
 */
import { supabase } from '@/lib/supabase';
import { payeeKey, type PayeeKind } from '@/lib/moneyExports';

const isMissing = (err: { code?: string; message?: string } | null): boolean =>
  !!err &&
  (err.code === '42P01' || err.code === 'PGRST205' || err.code === 'PGRST202' || err.code === '42883' ||
    /could not find the (function|table)|does not exist/i.test(err.message || ''));

export interface W9Flags {
  /** payeeKey(kind, id) of everyone whose W-9 is on file. */
  onFile: Set<string>;
  missing: boolean;
  error: Error | null;
}

export async function getW9Flags(bandId: string): Promise<W9Flags> {
  try {
    const { data, error } = await supabase.from('band_payee_tax').select('payee_kind, payee_id, w9_on_file').eq('band_id', bandId);
    if (error) {
      return isMissing(error)
        ? { onFile: new Set(), missing: true, error: null }
        : { onFile: new Set(), missing: false, error: new Error(error.message || 'Could not load the W-9 flags') };
    }
    const onFile = new Set<string>();
    for (const r of (data || []) as { payee_kind?: string; payee_id?: string; w9_on_file?: boolean }[]) {
      if (r.w9_on_file && r.payee_id && (r.payee_kind === 'member' || r.payee_kind === 'deputy')) onFile.add(payeeKey(r.payee_kind, r.payee_id));
    }
    return { onFile, missing: false, error: null };
  } catch (e) {
    return { onFile: new Set(), missing: false, error: e instanceof Error ? e : new Error('Could not load the W-9 flags') };
  }
}

/** Ticks or unticks "W-9 on file". Returns the value now saved. */
export async function setW9OnFile(bandId: string, kind: PayeeKind, payeeId: string, on: boolean): Promise<{ data: boolean | null; error: Error | null }> {
  try {
    const { data, error } = await supabase.rpc('bw_set_w9_on_file', { p_band_id: bandId, p_kind: kind, p_payee_id: payeeId, p_on: on });
    if (error) return { data: null, error: new Error(error.message || 'Could not save') };
    return { data: data === true, error: null };
  } catch (e) {
    return { data: null, error: e instanceof Error ? e : new Error('Could not save') };
  }
}
