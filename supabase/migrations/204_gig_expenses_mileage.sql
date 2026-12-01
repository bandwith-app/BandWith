-- ============================================================================
-- 204: gig expenses with mileage (plan docs/plans/rider-stage-finance.md, F2)
-- ----------------------------------------------------------------------------
-- A gig's expenses are ledger rows (transactions, 005) with type 'expense'
-- and the gig's event_id, as the Finance card already writes them. The app
-- now adds them from the gig ("+ Expense") and takes them out of the gig's
-- band fund: fee − musicians − expenses.
--
-- New, for a mileage expense (category 'TRAVEL'):
--   distance       how far, in distance_unit (one decimal)
--   distance_unit  'mi' or 'km' (the band's units; US bands drive miles)
--   distance_rate  the rate per unit used, as of the expense date
--                  (the IRS business rate for US bands, prefilled by the app
--                  from a dated table; the band's own rate otherwise)
-- amount stays the money that counts (distance × rate, rounded to cents):
-- old apps and the ledger read only amount and keep working.
--
-- RLS unchanged (071): only admins of the band read and write transactions.
-- As in 171/203, an explicit column grant keeps the new columns
-- readable/writable for authenticated if transactions moves to column
-- grants; nothing to anon (100/101).
--
-- Also: an index for "the expenses of this gig" (the gig screen asks per
-- event_id).
--
-- Additive, idempotent: safe to run more than once. Not applied by the app;
-- applied at release time.
-- ============================================================================

BEGIN;

ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS distance numeric(8,1);
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS distance_unit text;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS distance_rate numeric(6,3);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transactions_distance_shape') THEN
    ALTER TABLE public.transactions ADD CONSTRAINT transactions_distance_shape CHECK (
      (distance IS NULL AND distance_unit IS NULL AND distance_rate IS NULL)
      OR (
        -- NULL is not false in a CHECK: each one must be there.
        distance IS NOT NULL AND distance_unit IS NOT NULL AND distance_rate IS NOT NULL
        AND distance > 0 AND distance <= 20000
        AND distance_unit IN ('mi', 'km')
        AND distance_rate >= 0 AND distance_rate <= 20
      )
    );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS transactions_event_id_idx
  ON public.transactions (event_id)
  WHERE event_id IS NOT NULL;

GRANT SELECT (distance, distance_unit, distance_rate),
      INSERT (distance, distance_unit, distance_rate),
      UPDATE (distance, distance_unit, distance_rate)
  ON public.transactions TO authenticated;

COMMIT;
